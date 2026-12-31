// Falta com pacote decidida pela tela: a sessão precisa ser debitada também no servidor.
// Uso: node --no-warnings tests/falta-pacote-navegador.e2e.mjs
import { carregarPlaywright } from './helpers/playwright.mjs';
import { criarServidor } from '../server/server.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const { chromium } = await carregarPlaywright();
const srv = criarServidor({ dadosDir: mkdtempSync(join(tmpdir(), 'salao-')), publicDir: fileURLToPath(new URL('../public', import.meta.url)), cadastroAberto: true, silencioso: true, limites: false });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
try {
  const p = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await p.goto(`http://127.0.0.1:${srv.address().port}/`);
  await p.click('text=Criar conta');
  await p.fill('#auth-salao', 'Studio Falta');
  await p.fill('#auth-email', 'falta@teste.com');
  await p.fill('#auth-senha', 'senha12345');
  await p.check('#auth-aceite');
  await p.click('button[type=submit]');
  await p.check('#codigo-guardei'); await p.click('text=Pronto, guardei');
  await p.waitForSelector('#abas a');
  await p.evaluate(async () => {
    const db = await import('/src/db.js');
    const hoje = new Date().toLocaleDateString('sv-SE');
    await db.salvar('clientes', { id: 'cf', nome: 'Cliente Falta', telefone: '11999990009', token: 'tokenfalta234567', cadastro: hoje });
    await db.salvar('contratosPacote', { id: 'pf', clienteId: 'cf', nome: 'Pacote', total: 4, preco: 200, contratadoEm: hoje, validade: '2099-01-01', validadeEm: '2099-01-01' });
    await db.salvar('agendamentos', { id: 'agf', clienteId: 'cf', data: hoje, hora: '10:00', duracao: 60, servico: 'Esmaltação', valor: 50, status: 'Faltou', pacoteFaltaEstado: 'aguardando_decisao', pacoteFaltaPacoteId: 'pf' });
    await (await import('/src/sync.js')).sincronizar();
  });
  await p.reload(); await p.waitForSelector('#abas a');
  await p.evaluate(() => (location.hash = '#/agenda'));
  await p.locator('#app').getByText('Cliente Falta').first().click();
  await p.click('text=Decidir falta');
  await p.locator('dialog[open] form select').selectOption('Consumir uma sessão');
  await p.locator('dialog[open] form textarea').fill('Não avisou');
  await p.locator('dialog[open] button[type=submit]').click();
  await p.waitForTimeout(500);
  const r = await p.evaluate(async () => {
    const sync = await import('/src/sync.js');
    await sync.sincronizar(); await new Promise((ok) => setTimeout(ok, 1000)); await sync.sincronizar();
    const db = await import('/src/db.js');
    return { estado: sync.estadoSync(), consumos: (await db.listar('consumosPacote')).map((c) => ({ id: c.id, sujo: c.sujo })) };
  });
  assert.equal(r.estado, 'ok', `sincronização: ${JSON.stringify(r)}`);
  assert.deepEqual(r.consumos, [{ id: 'consumo-falta-agf', sujo: 0 }]);
  console.log('FALTA COM PACOTE OK');
} finally {
  await browser.close();
  await new Promise((r) => srv.close(r));
}
