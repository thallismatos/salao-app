// Armazenamento local (IndexedDB) com marcas para sincronizar com o servidor.
// Cada registro guarda `atualizado` (quando mudou), `apagado` (exclusão) e `sujo` (ainda não enviado).

import { dadosDaRecusa } from '../shared/recusa.js';

export const LOJAS = ['clientes', 'atendimentos', 'gastos', 'agendamentos', 'presentes', 'config', 'produtos', 'fotos', 'vendas', 'recebimentos', 'estornos', 'contratosPacote', 'consumosPacote', 'estornosPacote', 'intencoesRenovacao'];
let nomeBanco = null;
const bancosAbertos = new Map();
const ouvintes = new Set();

export function usarConta(nome) {
  if (nome === nomeBanco) return;
  nomeBanco = nome;
}

export const nomeContaAtual = () => nomeBanco;

export const aoMudar = (fn) => { ouvintes.add(fn); return () => ouvintes.delete(fn); };

// Versão 6: `sujo` passa a ser 1/0. Booleanos não são chaves válidas no IndexedDB, então o índice da versão 5 nunca enxergava as pendências.
// Versão 7: cria as lojas de recebimentos, estornos e pacotes em aparelhos que já estavam na versão 6.
// Toda loja nova em LOJAS exige subir este número, senão o upgrade não roda.
const VERSAO_BANCO = 7;

/** Converte `sujo` booleano (ou ausente) em 1/0 dentro da transação de atualização do banco. */
function normalizarSujo(loja) {
  const req = loja.openCursor();
  req.onsuccess = () => {
    const cursor = req.result;
    if (!cursor) return;
    if (typeof cursor.value.sujo !== 'number') cursor.update({ ...cursor.value, sujo: cursor.value.sujo ? 1 : 0 });
    cursor.continue();
  };
}

/** Recusas gravadas antes da correção ficaram presas na fila: completa os campos que o servidor exige. */
function consertarRecusas(loja) {
  const req = loja.openCursor();
  req.onsuccess = () => {
    const cursor = req.result;
    if (!cursor) return;
    const r = cursor.value;
    if (r.sujo && !r.apagado && r.status === 'Cancelado' && r.clienteId === '' && !r.canceladoPor && !r.cancelamentoConfirmado) {
      cursor.update(dadosDaRecusa(r, 'Salão', r.atualizado));
    }
    cursor.continue();
  };
}

function abrir(nome = nomeBanco) {
  if (!nome) throw new Error('Nenhuma conta aberta');
  if (!bancosAbertos.has(nome)) {
    const promessa = new Promise((ok, erro) => {
      const r = indexedDB.open(nome, VERSAO_BANCO);
      r.onupgradeneeded = (ev) => {
        for (const l of [...LOJAS, 'meta']) {
          const loja = r.result.objectStoreNames.contains(l)
            ? r.transaction.objectStore(l)
            : r.result.createObjectStore(l, { keyPath: 'id' });
          if (l === 'meta') continue;
          if (!loja.indexNames.contains('idx_sujo')) loja.createIndex('idx_sujo', 'sujo', { unique: false });
          if (ev.oldVersion > 0 && ev.oldVersion < 6) normalizarSujo(loja);
          if (ev.oldVersion === 6 && l === 'agendamentos') consertarRecusas(loja);
        }
      };
      r.onblocked = () => console.warn('A atualização do banco local aguarda outra aba do app ser fechada.');
      r.onsuccess = () => {
        const banco = r.result;
        banco.onversionchange = () => { banco.close(); bancosAbertos.delete(nome); };
        ok(banco);
      };
      r.onerror = () => erro(r.error);
    });
    bancosAbertos.set(nome, promessa);
    promessa.catch(() => bancosAbertos.delete(nome));
  }
  return bancosAbertos.get(nome);
}

function transacaoNoBanco(banco, lojas, modo, fn) {
  return new Promise((ok, erro) => {
    const t = banco.transaction(lojas, modo);
    let saida;
    try { saida = fn(t); } catch (e) { t.abort(); erro(e); return; }
    t.oncomplete = () => ok(saida && 'result' in saida ? saida.result : undefined);
    t.onerror = () => erro(t.error);
    t.onabort = () => erro(t.error);
  });
}

async function transacao(lojas, modo, fn, conta = nomeBanco) {
  return transacaoNoBanco(await abrir(conta), lojas, modo, fn);
}

const todos = (loja) => transacao(loja, 'readonly', (t) => t.objectStore(loja).getAll());

/** Registros visíveis (sem os apagados). */
export async function listar(loja) {
  return (await todos(loja)).filter((r) => !r.apagado);
}

/** Grava uma mudança feita neste aparelho. */
export async function salvar(loja, obj) {
  const r = { ...obj, atualizado: Math.max(Date.now(), (obj.atualizado || 0) + 1), apagado: false, sujo: 1 };
  await transacao(loja, 'readwrite', (t) => t.objectStore(loja).put(r));
  ouvintes.forEach((f) => f());
  return r;
}

/** Grava vários registros em lojas diferentes numa única transação atômica. */
export async function salvarLote(itens) {
  if (!Array.isArray(itens) || !itens.length) throw new Error('Lote de gravação vazio.');
  const chaves = new Set();
  for (const item of itens) {
    if (!item || !LOJAS.includes(item.loja) || !item.obj || typeof item.obj.id !== 'string' || !item.obj.id.trim()) {
      throw new Error('Registro inválido no lote de gravação.');
    }
    const chave = `${item.loja}:${item.obj.id}`;
    if (chaves.has(chave)) throw new Error('Registro duplicado no lote de gravação.');
    chaves.add(chave);
  }
  const lojas = [...new Set(itens.map((item) => item.loja))];
  const agora = Date.now();
  await transacao(lojas, 'readwrite', (t) => {
    for (const { loja, obj } of itens) {
      t.objectStore(loja).put({ ...obj, atualizado: Math.max(agora, (Number(obj.atualizado) || 0) + 1), apagado: obj.apagado === true, sujo: 1 });
    }
  });
  ouvintes.forEach((f) => f());
}

/** Lançamento automático: nasce com data mínima (o que já houver no servidor vence) e não recria o que foi apagado. */
export async function criarAutomatico(loja, obj) {
  if ((await todos(loja)).some((r) => r.id === obj.id)) return null;
  const r = { ...obj, atualizado: 1, apagado: false, sujo: 1 };
  await transacao(loja, 'readwrite', (t) => t.objectStore(loja).put(r));
  ouvintes.forEach((f) => f());
  return r;
}

export async function apagar(loja, id) {
  await transacao(loja, 'readwrite', (t) => t.objectStore(loja).put({ id, apagado: true, atualizado: Date.now(), sujo: 1 }));
  ouvintes.forEach((f) => f());
}

/** Lê apenas um lote de pendências pelo índice, sem carregar toda a base em memória. O limite de tamanho conta bytes UTF-8, como o servidor. */
export async function lotePendente({ limite = 400, maxBytes = 700_000, conta = nomeBanco } = {}) {
  const db = await abrir(conta);
  const mudancas = [];
  const codificador = new TextEncoder();
  let bytes = 0;
  let mais = false;

  for (const tipo of LOJAS) {
    if (mais) break;
    await new Promise((ok, erro) => {
      const tx = db.transaction(tipo, 'readonly');
      const indice = tx.objectStore(tipo).index('idx_sujo');
      const req = indice.openCursor(IDBKeyRange.only(1));
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const r = cursor.value;
        const { sujo, atualizado, apagado, ...dados } = r;
        const mudanca = { tipo, id: r.id, dados: { ...dados, id: r.id }, atualizado, apagado: !!apagado };
        const tamanho = codificador.encode(JSON.stringify(mudanca)).length;
        if (mudancas.length >= limite || (mudancas.length && bytes + tamanho > maxBytes)) {
          mais = true;
          return;
        }
        mudancas.push(mudanca);
        bytes += tamanho;
        cursor.continue();
      };
      tx.oncomplete = () => ok();
      tx.onerror = () => erro(tx.error);
      tx.onabort = () => erro(tx.error || new Error('Não foi possível ler as alterações pendentes'));
    });
  }
  return { mudancas, mais };
}

/** Compatibilidade: devolve todas as pendências para consumidores antigos. */
export async function pendentes() {
  const lote = await lotePendente({ limite: Number.MAX_SAFE_INTEGER, maxBytes: Number.MAX_SAFE_INTEGER });
  return lote.mudancas;
}

/** Marca em transações por loja, preservando edições feitas depois do envio. */
export async function marcarEnviados(enviados, conta = nomeBanco) {
  const banco = await abrir(conta);
  for (const tipo of LOJAS) {
    const grupo = enviados.filter((e) => e.tipo === tipo);
    if (!grupo.length) continue;
    await transacaoNoBanco(banco, tipo, 'readwrite', (t) => {
      const loja = t.objectStore(tipo);
      for (const e of grupo) {
        const req = loja.get(e.id);
        req.onsuccess = () => {
          const atual = req.result;
          if (atual && atual.sujo && atual.atualizado === e.atualizado) {
            const { conflitoAutorizado, ...sincronizado } = atual;
            loja.put({ ...sincronizado, sujo: 0 });
          }
        };
      }
    });
  }
}

/** Descarta somente uma alteração local rejeitada; nunca cria lápide nem apaga registro já confirmado. */
export async function descartarPendente(loja, id) {
  if (!LOJAS.includes(loja)) throw new Error('Loja inválida');
  const banco = await abrir();
  await new Promise((ok, erro) => {
    const t = banco.transaction(loja, 'readwrite');
    const store = t.objectStore(loja);
    const req = store.get(id);
    req.onsuccess = () => {
      if (!req.result || req.result.sujo !== 1) {
        t.abort();
        erro(new Error('Só é possível descartar uma alteração local ainda pendente'));
        return;
      }
      store.delete(id);
    };
    t.oncomplete = () => ok();
    t.onerror = () => erro(t.error);
    t.onabort = () => erro(t.error || new Error('Não foi possível descartar a pendência'));
  });
  ouvintes.forEach((f) => f());
}

/** Aplica uma página remota em uma transação por loja, sem pisar em edição local mais nova. */
export async function aplicarRemotos(mudancas, conta = nomeBanco, confirmados = [], canonicos = []) {
  const idsConfirmados = new Set(confirmados.map((m) => `${m.tipo}/${m.id}`));
  const idsCanonicos = new Set(canonicos.map((m) => `${m.tipo}/${m.id}`));
  // Canonicais podem ser devolvidos fora da página de mudanças (por exemplo, quando
  // um reenvio idempotente ocorre com a revisão do cliente já atualizada).
  const porChave = new Map(mudancas.map((m) => [`${m.tipo}/${m.id}`, m]));
  for (const m of canonicos) porChave.set(`${m.tipo}/${m.id}`, m);
  const remotas = [...porChave.values()];
  const banco = await abrir(conta);
  let quantidade = 0;
  for (const tipo of LOJAS) {
    const grupo = remotas.filter((m) => m.tipo === tipo);
    if (!grupo.length) continue;
    await transacaoNoBanco(banco, tipo, 'readwrite', (t) => {
      const loja = t.objectStore(tipo);
      for (const m of grupo) {
        const req = loja.get(m.id);
        req.onsuccess = () => {
          const local = req.result;
          const chave = `${m.tipo}/${m.id}`;
          if (local && local.sujo && local.atualizado >= m.atualizado) return;
          if (local && local.atualizado > m.atualizado && !idsCanonicos.has(chave)) return;
          if (local && local.atualizado === m.atualizado && !local.sujo && !idsConfirmados.has(chave) && !idsCanonicos.has(chave)) return;
          // Alterações aceitas podem voltar normalizadas pelo servidor (autoria, vínculos e timestamps).
          // Só regrava e sinaliza recebimento quando o registro efetivamente mudou.
          const novo = { ...m.dados, id: m.id, atualizado: m.atualizado, apagado: !!m.apagado, sujo: 0 };
          const canon = (o) => JSON.stringify(o, (_, v) => (v && typeof v === 'object' && !Array.isArray(v)
            ? Object.fromEntries(Object.entries(v).sort()) : v));
          if (local && canon(local) === canon(novo)) continue;
          loja.put(novo);
          quantidade++;
        };
      }
    });
  }
  return quantidade;
}

/** Compatibilidade com chamadas individuais. */
export async function aplicarRemoto(m) {
  return (await aplicarRemotos([m])) > 0;
}

export async function lerMeta(chave, padrao = null, conta = nomeBanco) {
  const r = await transacao('meta', 'readonly', (t) => t.objectStore('meta').get(chave), conta);
  return r ? r.valor : padrao;
}
export const gravarMeta = (chave, valor, conta = nomeBanco) => transacao('meta', 'readwrite', (t) => t.objectStore('meta').put({ id: chave, valor }), conta);

export async function exportarTudo() {
  const dados = { versao: 2, exportadoEm: new Date().toISOString() };
  for (const l of LOJAS) dados[l] = await listar(l);
  return dados;
}

/** Restaura um backup: tudo entra como edição nova e sobe para a nuvem. */
export async function importarTudo(dados) {
  if (!dados || ![1, 2].includes(dados.versao)) throw new Error('Arquivo de backup inválido');
  for (const l of LOJAS) {
    if (dados[l] === undefined && l !== 'config' && !['agendamentos', 'presentes', 'vendas'].includes(l)) throw new Error('Arquivo de backup inválido');
    for (const o of dados[l] || []) {
      if (!o || typeof o.id !== 'string') throw new Error('Arquivo de backup inválido');
      const { sujo, apagado, atualizado, ...limpo } = o;
      await salvar(l, limpo);
    }
  }
}

/** Apaga os dados guardados neste aparelho (usado ao sair em celular emprestado). */
export async function apagarBancoLocal() {
  if (!nomeBanco) return;
  const nome = nomeBanco;
  try { (await abrir(nome)).close(); } catch { /* já fechado */ }
  bancosAbertos.delete(nome);
  await new Promise((ok) => { const r = indexedDB.deleteDatabase(nome); r.onsuccess = r.onerror = r.onblocked = ok; });
}
