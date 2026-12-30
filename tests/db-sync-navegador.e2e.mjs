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

await teste('salvarLote grava pacote e contrato atomicamente entre lojas', async () => {
  const resultado = await p.evaluate(async () => {
    const db = await import('/src/db.js');
    db.usarConta('e2e-pacote-atomico');
    await db.salvarLote([
      { loja: 'clientes', obj: { id: 'cliente-atomico', nome: 'Ana', pacotes: [{ id: 'pacote-1' }] } },
      { loja: 'contratosPacote', obj: { id: 'contrato-legado-pacote-1', clienteId: 'cliente-atomico', total: 4, usadasMigradas: 0, preco: 200, migradoDe: 'pacote-1' } },
    ]);
    let falhou = false;
    try {
      await db.salvarLote([
        { loja: 'clientes', obj: { id: 'cliente-parcial', nome: 'Não deve persistir' } },
        { loja: 'contratosPacote', obj: { id: 'contrato-invalido', serializar: () => {} } },
      ]);
    } catch { falhou = true; }
    await db.salvarLote([
      { loja: 'atendimentos', obj: { id: 'atendimento-atomico', clienteId: 'cliente-atomico', pacoteId: 'contrato-legado-pacote-1' } },
      { loja: 'consumosPacote', obj: { id: 'consumo-atomico', clienteId: 'cliente-atomico', pacoteId: 'contrato-legado-pacote-1', atendimentoId: 'atendimento-atomico', tipo: 'conclusao' } },
    ]);
    await db.salvarLote([
      { loja: 'estornosPacote', obj: { id: 'estorno-atomico', clienteId: 'cliente-atomico', pacoteId: 'contrato-legado-pacote-1', consumoId: 'consumo-atomico', motivo: 'Atendimento desfeito' } },
      { loja: 'atendimentos', obj: { id: 'atendimento-atomico', clienteId: 'cliente-atomico', pacoteId: 'contrato-legado-pacote-1', apagado: true } },
    ]);
    return {
      cliente: (await db.listar('clientes')).some((x) => x.id === 'cliente-atomico'),
      contrato: (await db.listar('contratosPacote')).some((x) => x.id === 'contrato-legado-pacote-1'),
      attendanceDeleted: !(await db.listar('atendimentos')).some((x) => x.id === 'atendimento-atomico'),
      estorno: (await db.listar('estornosPacote')).some((x) => x.id === 'estorno-atomico'),
      falhou,
      parcial: (await db.listar('clientes')).some((x) => x.id === 'cliente-parcial'),
    };
  });
  assert.deepEqual(resultado, { cliente: true, contrato: true, attendanceDeleted: true, estorno: true, falhou: true, parcial: false });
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

await teste('registros remotos idênticos não redesenham nem interrompem o restante do lote', async () => {
  const r = await p.evaluate(async () => {
    const db = await import('/src/db.js');
    db.usarConta('salao-normalizacao');
    const primeiro = { tipo: 'clientes', id: 'r-identico', dados: { id: 'r-identico', nome: 'Mesmo' }, atualizado: 1000, apagado: false };
    const inicial = await db.aplicarRemotos([primeiro]);
    const segundo = { tipo: 'clientes', id: 'r-alterado', dados: { id: 'r-alterado', nome: 'Novo' }, atualizado: 1001, apagado: false };
    const repeticao = await db.aplicarRemotos([primeiro, segundo]);
    const lista = (await db.listar('clientes')).map((c) => c.nome).sort();
    return { inicial, repeticao, lista };
  });
  assert.equal(r.inicial, 1);
  assert.equal(r.repeticao, 1, 'só o segundo registro realmente novo é contado');
  assert.deepEqual(r.lista, ['Mesmo', 'Novo'], 'registro idêntico não interrompe o restante do lote');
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
