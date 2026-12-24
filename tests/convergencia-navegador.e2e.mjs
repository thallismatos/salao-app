// Dois aparelhos (contextos isolados do Chromium) fazem operações aleatórias e sincronizam em ordem embaralhada.
// No fim, os dois aparelhos e o servidor precisam ter exatamente os mesmos dados, iguais ao previsto pela regra "a última alteração vence".
// Uso: node --no-warnings tests/convergencia-navegador.e2e.mjs [semente] [operacoes]
import { carregarPlaywright } from './helpers/playwright.mjs';
import { criarServidor } from '../server/server.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const semente = Number(process.argv[2]) || 12345;
const operacoes = Number(process.argv[3]) || 120;
const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rnd = mulberry(semente);

const { chromium } = await carregarPlaywright();
const srv = criarServidor({ dadosDir: mkdtempSync(join(tmpdir(), 'salao-')), publicDir: fileURLToPath(new URL('../public', import.meta.url)), cadastroAberto: true, silencioso: true, limites: false });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch();
const erros = [];
async function aparelho(rotulo) {
  const ctx = await browser.newContext();
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => erros.push(`[${rotulo}] ${e}`));
  await pg.goto(base + '/manifest.webmanifest');
  return pg;
}
const A = await aparelho('A');
const B = await aparelho('B');
await A.evaluate(async () => { const s = await import('/src/sync.js'); await s.cadastrar('conv@teste.com', 'senha12345', 'Salão Convergência'); });
await B.evaluate(async () => { const s = await import('/src/sync.js'); await s.entrar('conv@teste.com', 'senha12345'); });

// leitura do registro cru (inclui apagados), para saber o `atualizado` real de cada escrita
const cru = (pg, loja, id) => pg.evaluate(async ([loja, id]) => {
  const s = await import('/src/sync.js');
  const nome = `salao-${s.sessaoAtual().slug}`;
  const bd = await new Promise((ok, no) => { const q = indexedDB.open(nome); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  const r = await new Promise((ok) => { const q = bd.transaction(loja).objectStore(loja).get(id); q.onsuccess = () => ok(q.result); });
  bd.close();
  return r ? { atualizado: r.atualizado, apagado: !!r.apagado, nome: r.nome ?? null } : null;
}, [loja, id]);

const esperado = new Map(); // id -> { atualizado, apagado, nome }
const ids = [];
const lojas = ['clientes', 'gastos'];
const tipoDe = new Map();
let contagem = { criar: 0, editar: 0, apagar: 0, sync: 0 };
for (let i = 0; i < operacoes; i++) {
  const pg = rnd() < 0.5 ? A : B;
  const r = rnd();
  if (r < 0.30 || !ids.length) {
    const loja = lojas[Math.floor(rnd() * lojas.length)];
    const id = `${loja[0]}${i}-${Math.floor(rnd() * 1e6)}`;
    await pg.evaluate(async ([loja, id, i]) => { const db = await import('/src/db.js'); await db.salvar(loja, { id, nome: `item ${i}` , valor: i }); }, [loja, id, i]);
    ids.push(id); tipoDe.set(id, loja); contagem.criar++;
    const c = await cru(pg, loja, id); esperado.set(id, c);
  } else if (r < 0.55) {
    const id = ids[Math.floor(rnd() * ids.length)];
    const loja = tipoDe.get(id);
    const visivel = await pg.evaluate(async ([loja, id]) => (await (await import('/src/db.js')).listar(loja)).find((x) => x.id === id) || null, [loja, id]);
    if (!visivel) continue; // este aparelho nem sabe que existe: não edita
    await pg.evaluate(async ([loja, v, i]) => { const db = await import('/src/db.js'); const { sujo, atualizado, apagado, ...dados } = v; await db.salvar(loja, { ...dados, nome: `editado ${i}` }); }, [loja, visivel, i]);
    contagem.editar++;
    esperado.set(id, await cru(pg, loja, id));
  } else if (r < 0.65) {
    const id = ids[Math.floor(rnd() * ids.length)];
    const loja = tipoDe.get(id);
    const existe = await pg.evaluate(async ([loja, id]) => !!(await (await import('/src/db.js')).listar(loja)).find((x) => x.id === id), [loja, id]);
    if (!existe) continue;
    await pg.evaluate(async ([loja, id]) => (await import('/src/db.js')).apagar(loja, id), [loja, id]);
    contagem.apagar++;
    esperado.set(id, await cru(pg, loja, id));
  } else {
    await pg.evaluate(async () => (await import('/src/sync.js')).sincronizar());
    contagem.sync++;
  }
}
// estabiliza: A, B, A, B
for (const pg of [A, B, A, B]) await pg.evaluate(async () => (await import('/src/sync.js')).sincronizar());

const estado = (pg) => pg.evaluate(async (lojas) => {
  const db = await import('/src/db.js');
  const o = {};
  for (const l of lojas) for (const r of await db.listar(l)) o[r.id] = r.nome;
  const pend = (await db.lotePendente()).mudancas.length;
  return { dados: o, pend };
}, lojas);
const ea = await estado(A); const eb = await estado(B);
const servidor = await A.evaluate(async () => { const s = await import('/src/sync.js'); const r = await s.api('/api/sync', { desde: 0, mudancas: [] }); const o = {}; for (const m of r.mudancas) if (!m.apagado && ['clientes', 'gastos'].includes(m.tipo)) o[m.id] = m.dados.nome; return o; });
const previsto = {};
for (const [id, c] of esperado) if (c && !c.apagado) previsto[id] = c.nome;

assert.deepEqual(erros, [], 'erros de JavaScript: ' + erros.join(' | '));
assert.equal(ea.pend, 0, 'A terminou com pendências');
assert.equal(eb.pend, 0, 'B terminou com pendências');
assert.deepEqual(ea.dados, eb.dados, 'aparelhos A e B divergiram');
assert.deepEqual(ea.dados, servidor, 'aparelhos divergem do servidor');
assert.deepEqual(ea.dados, previsto, 'resultado diferente do previsto pela regra "última alteração vence"');
await browser.close();
await new Promise((r) => srv.close(r));
console.log(`CONVERGÊNCIA OK (semente ${semente}; ${JSON.stringify(contagem)}; ${Object.keys(previsto).length} registros finais)`);
