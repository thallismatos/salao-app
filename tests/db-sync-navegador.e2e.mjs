// Testa db.js e sync.js em Chromium real (IndexedDB de verdade) contra o servidor real.
// Uso: node --no-warnings tests/db-sync-navegador.e2e.mjs
import { carregarPlaywright } from './helpers/playwright.mjs';
import { criarServidor } from '../server/server.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const { chromium } = await carregarPlaywright();
const srv = criarServidor({ dadosDir: mkdtempSync(join(tmpdir(), 'salao-')), publicDir: fileURLToPath(new URL('../public', import.meta.url)), cadastroAberto: true, silencioso: true });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch();
const ctx = await browser.newContext();
const p = await ctx.newPage();
const errosPagina = [];
p.on('pageerror', (e) => errosPagina.push(String(e)));
await p.goto(base + '/manifest.webmanifest');

let n = 0;
const teste = async (nome, fn) => { await fn(); n++; console.log('ok -', nome); };

await teste('migra banco v5 com sujo booleano (bug da etapa 18) e enxerga as pendências', async () => {
  const r = await p.evaluate(async () => {
    const { LOJAS } = await import('/src/db.js');
    const bd = await new Promise((ok, no) => {
      const q = indexedDB.open('salao-migracao', 5);
      q.onupgradeneeded = () => {
        for (const l of [...LOJAS, 'meta']) {
          const loja = q.result.createObjectStore(l, { keyPath: 'id' });
          if (l !== 'meta') loja.createIndex('idx_sujo', 'sujo', { unique: false });
        }
      };
      q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
    });
    await new Promise((ok) => {
      const t = bd.transaction(['clientes', 'gastos'], 'readwrite');
      t.objectStore('clientes').put({ id: 'c1', nome: 'Ana', atualizado: 10, apagado: false, sujo: true });
      t.objectStore('clientes').put({ id: 'c2', nome: 'Bia', atualizado: 11, apagado: false, sujo: false });
      t.objectStore('gastos').put({ id: 'g1', atualizado: 12, apagado: false, sujo: true });
      t.oncomplete = ok;
    });
    bd.close();
    const db = await import('/src/db.js');
    db.usarConta('salao-migracao');
    const lote = await db.lotePendente();
    const versao = (await indexedDB.databases()).find((d) => d.name === 'salao-migracao').version;
    return { pend: lote.mudancas.map((m) => `${m.tipo}:${m.id}`).sort(), mais: lote.mais, versao };
  });
  assert.deepEqual(r.pend, ['clientes:c1', 'gastos:g1']);
  assert.equal(r.mais, false);
  assert.equal(r.versao, 7);
});

await teste('lote respeita limite de quantidade e continua depois de confirmar', async () => {
  const r = await p.evaluate(async () => {
    const db = await import('/src/db.js');
    db.usarConta('salao-lotes');
    for (let i = 0; i < 5; i++) await db.salvar('clientes', { id: 'c' + i, nome: 'Cliente ' + i });
    const rodadas = [];
    for (let k = 0; k < 10; k++) {
      const { mudancas, mais } = await db.lotePendente({ limite: 2 });
      if (!mudancas.length) break;
      rodadas.push([mudancas.length, mais]);
      await db.marcarEnviados(mudancas);
    }
    return { rodadas, restante: (await db.lotePendente()).mudancas.length };
  });
  assert.deepEqual(r.rodadas, [[2, true], [2, true], [1, false]]);
  assert.equal(r.restante, 0);
});

await teste('lote respeita limite de bytes UTF-8 (acentos contam 2 bytes)', async () => {
  const r = await p.evaluate(async () => {
    const db = await import('/src/db.js');
    db.usarConta('salao-bytes');
    const texto = 'ç'.repeat(300); // 300 caracteres = 600 bytes
    for (let i = 0; i < 3; i++) await db.salvar('clientes', { id: 'b' + i, obs: texto });
    const { mudancas, mais } = await db.lotePendente({ maxBytes: 1000 });
    return { qtd: mudancas.length, mais };
  });
  assert.equal(r.qtd, 1);
  assert.equal(r.mais, true);
});

await teste('edição feita durante o envio continua pendente', async () => {
  const r = await p.evaluate(async () => {
    const db = await import('/src/db.js');
    db.usarConta('salao-edicao');
    await db.salvar('clientes', { id: 'x', nome: 'Antes' });
    const { mudancas } = await db.lotePendente();
    await db.salvar('clientes', { id: 'x', nome: 'Depois' });
    await db.marcarEnviados(mudancas);
    const de_novo = await db.lotePendente();
    return { qtd: de_novo.mudancas.length, nome: de_novo.mudancas[0]?.dados.nome };
  });
  assert.equal(r.qtd, 1);
  assert.equal(r.nome, 'Depois');
});

await teste('dado remoto não sobrescreve edição local pendente, mas entra quando mais novo', async () => {
  const r = await p.evaluate(async () => {
    const db = await import('/src/db.js');
    db.usarConta('salao-remoto');
    const local = await db.salvar('clientes', { id: 'r1', nome: 'Local' });
    const aplicouAntigo = await db.aplicarRemotos([{ tipo: 'clientes', id: 'r1', dados: { nome: 'Remoto velho' }, atualizado: local.atualizado - 5, apagado: false }]);
    const aindaPendente = (await db.lotePendente()).mudancas.length;
    const aplicouNovo = await db.aplicarRemotos([{ tipo: 'clientes', id: 'r2', dados: { nome: 'Remoto' }, atualizado: Date.now(), apagado: false }]);
    const lista = (await db.listar('clientes')).map((c) => c.nome).sort();
    return { aplicouAntigo, aindaPendente, aplicouNovo, lista, pendenteDepois: (await db.lotePendente()).mudancas.length };
  });
  assert.equal(r.aplicouAntigo, 0);
  assert.equal(r.aindaPendente, 1);
  assert.equal(r.aplicouNovo, 1);
  assert.deepEqual(r.lista, ['Local', 'Remoto']);
  assert.equal(r.pendenteDepois, 1, 'o que veio do servidor não vira pendência');
});

await teste('descartar pendência rejeitada remove só a cópia local ainda não confirmada', async () => {
  const r = await p.evaluate(async () => {
    const db = await import('/src/db.js');
    db.usarConta('salao-descartar-pendente');
    await db.salvar('estornosPacote', { id: 'est-pendente', consumoId: 'cons1', motivo: 'Correção rejeitada' });
    const antes = (await db.lotePendente()).mudancas.length;
    await db.descartarPendente('estornosPacote', 'est-pendente');
    const depois = (await db.lotePendente()).mudancas.length;
    await db.salvar('estornosPacote', { id: 'est-confirmado', consumoId: 'cons2', motivo: 'Correção válida' });
    const lote = await db.lotePendente();
    await db.marcarEnviados(lote.mudancas);
    let bloqueouConfirmado = false;
    try { await db.descartarPendente('estornosPacote', 'est-confirmado'); }
    catch { bloqueouConfirmado = true; }
    return { antes, depois, bloqueouConfirmado, confirmadoExiste: (await db.listar('estornosPacote')).some((x) => x.id === 'est-confirmado') };
  });
  assert.equal(r.antes, 1);
  assert.equal(r.depois, 0);
  assert.equal(r.bloqueouConfirmado, true);
  assert.equal(r.confirmadoExiste, true, 'registro já enviado não pode ser apagado localmente por esta função');
});

await teste('após descartar duplicidade local, sincronização recupera o estorno canônico do servidor', async () => {
  const r = await p.evaluate(async () => {
    const db = await import('/src/db.js');
    const sync = await import('/src/sync.js');
    await sync.encerrarSessao(true);
    await sync.cadastrar('estorno-canonico@teste.com', 'senha12345', 'Salão Estorno Canônico');
    const agora = Date.now();
    await db.salvar('clientes', { id: 'cli-est', nome: 'Cliente Estorno' });
    await db.salvar('agendamentos', {
      id: 'ag-est', clienteId: 'cli-est', data: '2026-12-28', hora: '10:00', duracao: 60,
      status: 'Faltou', pacoteFaltaPacoteId: 'pac-est',
    });
    await db.salvar('contratosPacote', {
      id: 'pac-est', clienteId: 'cli-est', nome: 'Pacote', total: 4, preco: 200,
      contratadoEm: '2026-12-01', validade: '2027-01-31', validadeEm: '2027-01-31',
    });
    await db.salvar('consumosPacote', {
      id: 'cons-est', clienteId: 'cli-est', pacoteId: 'pac-est', agendamentoId: 'ag-est',
      tipo: 'falta_decidida', data: '2026-12-28',
    });
    await sync.sincronizar();
    const desde = await db.lerMeta('rev', 0);
    await sync.api('/api/sync', {
      desde: 0,
      aceitaParcial: true,
      mudancas: [{
        tipo: 'estornosPacote', id: 'est-servidor', atualizado: agora + 10, apagado: false,
        dados: { id: 'est-servidor', consumoId: 'cons-est', motivo: 'Correção confirmada em outro dispositivo' },
      }],
    });
    await db.salvar('estornosPacote', { id: 'est-local', consumoId: 'cons-est', motivo: 'Tentativa local duplicada' });
    await sync.sincronizar();
    const rejeitado = sync.estadoSync();
    const pendente = (await db.listar('estornosPacote')).find((x) => x.id === 'est-local');
    await db.descartarPendente('estornosPacote', 'est-local');
    await db.gravarMeta('rev', 0);
    await sync.sincronizar();
    const estornos = await db.listar('estornosPacote');
    return {
      desdeInicial: desde > 0,
      rejeitado,
      pendenteAntesDoDescarte: pendente?.sujo,
      estadoFinal: sync.estadoSync(),
      idsFinais: estornos.map((x) => x.id),
      canonicoLimpo: estornos.find((x) => x.id === 'est-servidor')?.sujo === 0,
    };
  });
  assert.equal(r.desdeInicial, true);
  assert.equal(r.rejeitado, 'recusado');
  assert.equal(r.pendenteAntesDoDescarte, 1);
  assert.equal(r.estadoFinal, 'ok');
  assert.deepEqual(r.idsFinais, ['est-servidor']);
  assert.equal(r.canonicoLimpo, true);
});

await teste('sincronização substitui autoria e data locais pelos campos canônicos do servidor', async () => {
  const r = await p.evaluate(async () => {
    const db = await import('/src/db.js');
    const sync = await import('/src/sync.js');
    await sync.encerrarSessao(true);
    await sync.cadastrar('estorno-autoria@teste.com', 'senha12345', 'Salão Autoria');
    await db.salvar('clientes', { id: 'cli-aut', nome: 'Cliente Autoria' });
    await db.salvar('agendamentos', {
      id: 'ag-aut', clienteId: 'cli-aut', data: '2026-12-28', hora: '11:00', duracao: 60,
      status: 'Faltou', pacoteFaltaPacoteId: 'pac-aut',
    });
    await db.salvar('contratosPacote', {
      id: 'pac-aut', clienteId: 'cli-aut', nome: 'Pacote', total: 4, preco: 200,
      contratadoEm: '2026-12-01', validade: '2027-01-31', validadeEm: '2027-01-31',
    });
    await db.salvar('consumosPacote', {
      id: 'cons-aut', clienteId: 'cli-aut', pacoteId: 'pac-aut', agendamentoId: 'ag-aut',
      tipo: 'falta_decidida', data: '2026-12-28',
    });
    await sync.sincronizar();
    await db.salvar('estornosPacote', {
      id: 'est-aut', consumoId: 'cons-aut', motivo: 'Correção administrativa',
      responsavel: 'Pessoa adulterada', registradoEm: '1999-01-01T00:00:00.000Z',
    });
    await sync.sincronizar();
    const estorno = (await db.listar('estornosPacote')).find((x) => x.id === 'est-aut');
    // Simula reenvio com o mesmo ID/consumo, mas payload local mais novo e não canônico.
    await db.salvar('estornosPacote', {
      id: 'est-aut', consumoId: 'cons-aut', motivo: 'Tentativa repetida local',
      responsavel: 'Autoria falsa', registradoEm: '1999-01-01T00:00:00.000Z',
    });
    await sync.sincronizar();
    const reconciliado = (await db.listar('estornosPacote')).find((x) => x.id === 'est-aut');
    return {
      estado: sync.estadoSync(),
      responsavel: reconciliado?.responsavel,
      registradoEm: reconciliado?.registradoEm,
      pacoteId: reconciliado?.pacoteId,
      clienteId: reconciliado?.clienteId,
      motivo: reconciliado?.motivo,
      sujo: reconciliado?.sujo,
      motivoInicial: estorno?.motivo,
    };
  });
  assert.equal(r.estado, 'ok');
  assert.equal(r.responsavel, 'estorno-autoria@teste.com');
  assert.notEqual(r.registradoEm, '1999-01-01T00:00:00.000Z');
  assert.equal(r.pacoteId, 'pac-aut');
  assert.equal(r.clienteId, 'cli-aut');
  assert.equal(r.motivo, 'Correção administrativa', 'reenvio idempotente deve restaurar o motivo canônico');
  assert.equal(r.sujo, 0);
});

await teste('colisão de ID não é marcada como sincronizada e preserva o estorno canônico', async () => {
  const r = await p.evaluate(async () => {
    const db = await import('/src/db.js');
    const sync = await import('/src/sync.js');
    // Reutiliza a sessão criada pelo teste anterior para não consumir
    // mais uma tentativa de cadastro no limite compartilhado da suíte E2E.
    await db.salvar('clientes', { id: 'cli-col', nome: 'Cliente Colisão' });
    await db.salvar('agendamentos', {
      id: 'ag-col-1', clienteId: 'cli-col', data: '2026-12-28', hora: '10:00', duracao: 60,
      status: 'Faltou', pacoteFaltaPacoteId: 'pac-col',
    });
    await db.salvar('agendamentos', {
      id: 'ag-col-2', clienteId: 'cli-col', data: '2026-12-29', hora: '10:00', duracao: 60,
      status: 'Faltou', pacoteFaltaPacoteId: 'pac-col',
    });
    await db.salvar('contratosPacote', {
      id: 'pac-col', clienteId: 'cli-col', nome: 'Pacote', total: 4, preco: 200,
      contratadoEm: '2026-12-01', validade: '2027-01-31', validadeEm: '2027-01-31',
    });
    await db.salvar('consumosPacote', {
      id: 'cons-col-1', clienteId: 'cli-col', pacoteId: 'pac-col', agendamentoId: 'ag-col-1',
      tipo: 'falta_decidida', data: '2026-12-28',
    });
    await db.salvar('consumosPacote', {
      id: 'cons-col-2', clienteId: 'cli-col', pacoteId: 'pac-col', agendamentoId: 'ag-col-2',
      tipo: 'falta_decidida', data: '2026-12-29',
    });
    await sync.sincronizar();
    await db.salvar('estornosPacote', {
      id: 'est-colisao', consumoId: 'cons-col-1', motivo: 'Estorno original',
    });
    await sync.sincronizar();
    const original = (await db.listar('estornosPacote')).find((x) => x.id === 'est-colisao');
    await db.salvar('estornosPacote', {
      id: 'est-colisao', consumoId: 'cons-col-2', motivo: 'Colisão de ID',
    });
    await sync.sincronizar();
    const local = (await db.listar('estornosPacote')).find((x) => x.id === 'est-colisao');
    const remoto = await sync.api('/api/sync', { desde: 0, mudancas: [] });
    const canonico = remoto.mudancas.find((x) => x.tipo === 'estornosPacote' && x.id === 'est-colisao');
    return {
      estado: sync.estadoSync(),
      pendente: local?.sujo,
      consumoLocal: local?.consumoId,
      consumoServidor: canonico?.dados.consumoId,
      motivoOriginal: original?.motivo,
      rejeitado: sync.foiRejeitado('estornosPacote', 'est-colisao'),
    };
  });
  assert.equal(r.estado, 'recusado');
  assert.equal(r.pendente, 1, 'a colisão deve continuar pendente, não ser marcada como enviada');
  assert.equal(r.consumoLocal, 'cons-col-2');
  assert.equal(r.consumoServidor, 'cons-col-1', 'servidor preserva o registro canônico original');
  assert.equal(r.motivoOriginal, 'Estorno original');
  assert.equal(r.rejeitado, true);
});

await teste('contas diferentes ficam isoladas', async () => {
  const r = await p.evaluate(async () => {
    const db = await import('/src/db.js');
    db.usarConta('salao-conta-a');
    await db.salvar('clientes', { id: 'a1', nome: 'A' });
    const emB = await db.lotePendente({ conta: 'salao-conta-b' });
    const emA = await db.lotePendente({ conta: 'salao-conta-a' });
    return { emA: emA.mudancas.length, emB: emB.mudancas.length };
  });
  assert.deepEqual(r, { emA: 1, emB: 0 });
});

await teste('falha transitória (503 + Retry-After) repete sozinha e conclui', async () => {
  let chamadas = []; 
  await p.route('**/api/sync', (rota) => {
    chamadas.push(Date.now());
    if (chamadas.length === 1) return rota.fulfill({ status: 503, headers: { 'retry-after': '1' }, contentType: 'application/json', body: '{"erro":"indisponível"}' });
    return rota.continue();
  });
  const r = await p.evaluate(async () => {
    const sync = await import('/src/sync.js');
    const db = await import('/src/db.js');
    await sync.cadastrar('retry@teste.com', 'senha12345', 'Salão Retry');
    await db.salvar('clientes', { id: 'rt1', nome: 'Cliente retry' });
    await sync.sincronizar();
    const primeiro = sync.estadoSync();
    for (let i = 0; i < 60 && sync.estadoSync() !== 'ok'; i++) await new Promise((ok) => setTimeout(ok, 100));
    const salvoNoServidor = (await sync.api('/api/sync', { desde: 0, mudancas: [] })).mudancas.some((m) => m.id === 'rt1');
    return { primeiro, final: sync.estadoSync(), salvoNoServidor, pend: (await db.lotePendente()).mudancas.length };
  });
  await p.unroute('**/api/sync');
  assert.equal(r.primeiro, 'erro');
  assert.equal(r.final, 'ok');
  assert.equal(r.salvoNoServidor, true);
  assert.equal(r.pend, 0);
  assert.equal(chamadas.length >= 2, true);
  assert.ok(chamadas[1] - chamadas[0] >= 900, 'respeitou o Retry-After de 1s');
});

await teste('resposta atrasada da conta anterior não é aplicada na conta nova', async () => {
  await p.route('**/api/sync', async (rota) => { await new Promise((ok) => setTimeout(ok, 1200)); await rota.continue(); });
  const r = await p.evaluate(async () => {
    const sync = await import('/src/sync.js');
    const db = await import('/src/db.js');
    await sync.encerrarSessao(true);
    await sync.cadastrar('conta-a@teste.com', 'senha12345', 'Salão A');
    const contaA = `salao-${sync.sessaoAtual().slug}`;
    await db.salvar('clientes', { id: 'so-da-a', nome: 'Só da A' });
    const envio = sync.sincronizar();
    await new Promise((ok) => setTimeout(ok, 300));
    await sync.encerrarSessao(true);
    await sync.cadastrar('conta-b@teste.com', 'senha12345', 'Salão B');
    const contaB = `salao-${sync.sessaoAtual().slug}`;
    await envio;
    await new Promise((ok) => setTimeout(ok, 1500));
    return {
      contaDiferente: contaA !== contaB,
      clientesNaB: (await db.listar('clientes')).length,
      revDaB: await db.lerMeta('rev', 0, contaB),
      pendenteNaA: (await db.lotePendente({ conta: contaA })).mudancas.length,
    };
  });
  await p.unroute('**/api/sync');
  assert.equal(r.contaDiferente, true);
  assert.equal(r.clientesNaB, 0);
  assert.equal(r.revDaB, 0);
  assert.equal(r.pendenteNaA, 1, 'a confirmação da conta A não foi gravada fora de hora; segue pendente (reenvio é idempotente)');
});

assert.deepEqual(errosPagina, [], 'erros de JavaScript na página: ' + errosPagina.join(' | '));
await browser.close();
await new Promise((r) => srv.close(r));
console.log(`DB/SYNC NAVEGADOR OK (${n} testes)`);
