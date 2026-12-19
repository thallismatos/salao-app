// Importação de contatos (vCard, CSV, seletor do celular) e detecção/mescla de clientes duplicadas. Sem dependências.
import { telefoneWhatsApp, novoId, tokenSeguro, foneChave } from './domain.js';
export { foneChave };

export const normNome = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** vCard (.vcf): um contato por BEGIN:VCARD, com nome (FN ou N) e o primeiro telefone. */
export function lerVcf(texto) {
  const linhas = String(texto).replace(/\r/g, '').replace(/\n[ \t]/g, '').split('\n');
  const out = [];
  let atual = null;
  for (const l of linhas) {
    if (/^BEGIN:VCARD/i.test(l)) atual = { nome: '', telefone: '' };
    else if (/^END:VCARD/i.test(l)) { if (atual && (atual.nome || atual.telefone)) out.push(atual); atual = null; }
    else if (atual) {
      const i = l.indexOf(':'); if (i < 0) continue;
      const chave = l.slice(0, i).split(';')[0].toUpperCase().replace(/^ITEM\d+\./, ''), valor = l.slice(i + 1).trim();
      if (chave === 'FN' && valor) atual.nome = valor;
      else if (chave === 'N' && !atual.nome) atual.nome = valor.split(';').filter(Boolean).reverse().join(' ').trim();
      else if (chave === 'TEL' && !atual.telefone) atual.telefone = valor;
    }
  }
  return out;
}

const celulas = (linha, sep) => {
  const r = []; let c = '', asp = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (asp) { if (ch === '"') { if (linha[i + 1] === '"') { c += '"'; i++; } else asp = false; } else c += ch; }
    else if (ch === '"') asp = true; else if (ch === sep) { r.push(c.trim()); c = ''; } else c += ch;
  }
  r.push(c.trim()); return r;
};
/** CSV com cabeçalho (Nome/Name, Telefone/Phone/Celular/WhatsApp). Aceita vírgula ou ponto e vírgula. */
export function lerCsvContatos(texto) {
  const linhas = String(texto).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length < 2) return [];
  const sep = (linhas[0].match(/;/g) || []).length > (linhas[0].match(/,/g) || []).length ? ';' : ',';
  const cab = celulas(linhas[0], sep).map(normNome);
  const iNome = cab.findIndex((c) => /^(nome|name|cliente|nome completo|full name|given name)/.test(c));
  const iTel = cab.findIndex((c) => /(telefone|celular|whatsapp|phone|fone|mobile|tel)/.test(c));
  if (iNome < 0 && iTel < 0) return [];
  return linhas.slice(1).map((l) => { const c = celulas(l, sep); return { nome: (c[iNome] || '').trim(), telefone: (c[iTel] || '').trim() }; }).filter((x) => x.nome || x.telefone);
}

/** Decide o que fazer com cada contato: novo, sem nome/telefone, ou já existente (mesmo telefone ou mesmo nome). */
export function classificarImportacao(contatos, clientes) {
  const fones = new Map(), nomes = new Map();
  for (const c of clientes) { const f = foneChave(c.telefone); if (f) fones.set(f, c); nomes.set(normNome(c.nome), c); }
  const vistos = new Set();
  return contatos.map((x) => {
    const nome = String(x.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80), f = foneChave(x.telefone);
    const base = { nome, telefone: f ? `+${telefoneWhatsApp(x.telefone)}` : '' };
    if (!nome) return { ...base, estado: 'sem-nome' };
    const chave = f || normNome(nome);
    if (vistos.has(chave)) return { ...base, estado: 'repetido' };
    vistos.add(chave);
    const igual = (f && fones.get(f)) || nomes.get(normNome(nome));
    if (igual) return { ...base, estado: 'existe', com: igual.nome };
    return { ...base, estado: f ? 'novo' : 'novo-sem-telefone' };
  });
}

/** Cria o registro da cliente importada. SEM consentimento: ela só recebe mensagens depois de autorizar. */
export function novaClienteImportada({ nome, telefone }, hoje) {
  return { id: novoId(), nome, telefone, origem: 'Outro', cadastro: hoje, importada: true, token: tokenSeguro(16), ref: tokenSeguro(6) };
}

/** Grupos de clientes que parecem ser a mesma pessoa (mesmo telefone ou mesmo nome sem acento/maiúsculas). */
export function acharDuplicadas(clientes) {
  const pai = new Map(clientes.map((c) => [c.id, c.id]));
  const raiz = (i) => { while (pai.get(i) !== i) { pai.set(i, pai.get(pai.get(i))); i = pai.get(i); } return i; };
  const junta = (a, b) => pai.set(raiz(a), raiz(b));
  const porFone = new Map(), porNome = new Map();
  for (const c of clientes) {
    const f = foneChave(c.telefone); if (f) { if (porFone.has(f)) junta(c.id, porFone.get(f)); else porFone.set(f, c.id); }
    const n = normNome(c.nome); if (n) { if (porNome.has(n)) junta(c.id, porNome.get(n)); else porNome.set(n, c.id); }
  }
  const grupos = new Map();
  for (const c of clientes) { const r = raiz(c.id); grupos.set(r, [...(grupos.get(r) || []), c]); }
  return [...grupos.values()].filter((g) => g.length > 1);
}

/**
 * Mescla `outra` dentro de `principal`. Devolve a cliente resultante e as alterações a gravar.
 * Histórico, horários e fotos passam para a principal; carimbos/créditos seguem pelos atendimentos.
 */
export function mesclarClientes(principal, outra, { atendimentos = [], agendamentos = [], fotos = [], vendas = [], clientes = [] } = {}) {
  const r = { ...outra, ...principal };
  for (const k of ['telefone', 'aniversario', 'cuidados', 'cuidadosAutorizadoEm', 'pref', 'espera', 'indicadaPor']) if (!principal[k] && outra[k]) r[k] = outra[k];
  r.obs = [principal.obs, outra.obs].filter(Boolean).join(' | ').slice(0, 500) || undefined; if (!r.obs) delete r.obs;
  r.cadastro = [principal.cadastro, outra.cadastro].filter(Boolean).sort()[0] || principal.cadastro;
  r.pacotes = [...(principal.pacotes || []), ...(outra.pacotes || [])]; if (!r.pacotes.length) delete r.pacotes;
  r.pedidos = [...(principal.pedidos || []), ...(outra.pedidos || [])]; if (!r.pedidos.length) delete r.pedidos;
  // consentimento: vale o da principal; se só a outra tinha, mantém. Revogação de qualquer uma prevalece.
  const rev = principal.consentimento?.revogadoEm ? principal.consentimento : outra.consentimento?.revogadoEm ? outra.consentimento : null;
  const cons = rev || principal.consentimento || outra.consentimento;
  if (cons) r.consentimento = cons; else delete r.consentimento;
  delete r.importada;
  const mover = (lista) => lista.filter((x) => x.clienteId === outra.id).map((x) => ({ ...x, clienteId: principal.id }));
  const indicadas = clientes.filter((x) => x.indicadaPor === outra.id && x.id !== principal.id).map((x) => ({ ...x, indicadaPor: principal.id }));
  return { cliente: r, atendimentos: mover(atendimentos), agendamentos: mover(agendamentos), fotos: mover(fotos), vendas: mover(vendas), indicadas, removerId: outra.id };
}
