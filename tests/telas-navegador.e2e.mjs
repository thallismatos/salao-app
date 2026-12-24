// Abre todas as telas do app (dona e funcionária; celular e PC) e todos os módulos, procurando erros de JavaScript,
// tela em branco e rolagem lateral. Uso: node --no-warnings tests/telas-navegador.e2e.mjs
import { carregarPlaywright } from './helpers/playwright.mjs';
import { criarServidor } from '../server/server.js';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const { chromium } = await carregarPlaywright();
const publico = fileURLToPath(new URL('../public', import.meta.url));
const srv = criarServidor({ dadosDir: mkdtempSync(join(tmpdir(), 'salao-')), publicDir: publico, cadastroAberto: true, silencioso: true, limites: false });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch();

// rotas declaradas em app.js
const app = readFileSync(join(publico, 'src/app.js'), 'utf8');
const bloco = app.slice(app.indexOf('const ROTAS = {'), app.indexOf('\n};', app.indexOf('const ROTAS = {')));
const rotas = [...bloco.matchAll(/(?:'([\w-]+)'|\b(\w+)):\s*\[(?:v|tela\()/g)].map((m) => m[1] || m[2]);
const soDona = new Set([...app.match(/const SO_DONA = new Set\(\[([^\]]*)\]/)[1].matchAll(/'([\w-]+)'/g)].map((m) => m[1]));
assert.ok(rotas.length >= 20, 'rotas lidas de app.js: ' + rotas.length);

const erros = [];
const vigiar = (pg, rotulo) => {
  pg.on('pageerror', (e) => erros.push(`[${rotulo}] ${e}`));
  pg.on('console', (m) => m.type() === 'error' && !/status of (400|401|403|404|409|429)/.test(m.text()) && erros.push(`[${rotulo}] console: ${m.text()}`));
};
let verificacoes = 0;
const ok = (cond, msg) => { verificacoes++; assert.ok(cond, msg); };

async function visitar(pg, rotulo, lista, idCliente, ehFunc) {
  for (const r of lista) {
    const alvo = r === 'cliente' ? `#/cliente/${idCliente}` : `#/${r}`;
    await pg.evaluate((h) => (location.hash = h), alvo);
    await pg.waitForTimeout(350);
    const info = await pg.evaluate(() => ({
      filhos: document.getElementById('app').children.length,
      texto: document.getElementById('app').innerText.trim().length,
      lateral: document.documentElement.scrollWidth > innerWidth + 1,
      hash: location.hash,
      titulo: document.getElementById('titulo')?.textContent || '',
    }));
    const esperado = ehFunc && soDona.has(r) ? '#/inicio' : alvo;
    ok(info.hash === esperado, `${rotulo} ${r}: foi parar em ${info.hash}, esperado ${esperado}`);
    ok(info.filhos > 0 && info.texto > 10, `${rotulo} ${r}: tela em branco`);
    ok(!info.lateral, `${rotulo} ${r}: rolagem lateral`);
    ok(info.titulo.length > 0, `${rotulo} ${r}: sem título`);
  }
}

// ---------- dona (celular) ----------
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage(); vigiar(p, 'dona-cel');
await p.goto(base + '/');
await p.waitForSelector('#auth-email');
await p.click('text=Criar conta');
await p.fill('#auth-salao', 'Studio Telas');
await p.fill('#auth-email', 'telas@teste.com');
await p.fill('#auth-senha', 'senha12345');
await p.check('#auth-aceite');
await p.click('button[type=submit]');
await p.waitForSelector('#codigo-texto');
await p.check('#codigo-guardei'); await p.click('text=Pronto, guardei');
await p.waitForSelector('#abas a');
await p.click('text=Carregar exemplos');
await p.waitForTimeout(900);
const idCliente = await p.evaluate(async () => (await (await import('/src/db.js')).listar('clientes'))[0].id);
await visitar(p, 'dona-cel', rotas, idCliente, false);
console.log('ok - dona no celular:', rotas.length, 'telas');

// ---------- dona (PC, menu fixo) ----------
await p.setViewportSize({ width: 1280, height: 800 });
await visitar(p, 'dona-pc', rotas, idCliente, false);
console.log('ok - dona no PC:', rotas.length, 'telas');

// ---------- todos os módulos carregam ----------
const arquivos = [];
const percorrer = (dir, pref) => { for (const i of readdirSync(join(publico, dir), { withFileTypes: true })) { const c = `${pref}/${i.name}`; if (i.isDirectory()) percorrer(`${dir}/${i.name}`, c); else if (i.name.endsWith('.js')) arquivos.push(c); } };
percorrer('src', '/src');
const falhas = await p.evaluate(async (lista) => {
  const f = [];
  for (const a of lista) { try { await import(a); } catch (e) { f.push(`${a}: ${e.message}`); } }
  return f;
}, arquivos.filter((a) => !['/src/publico.js'].includes(a)));
ok(falhas.length === 0, 'módulos que não carregam: ' + falhas.join(' | '));
console.log('ok - módulos carregam:', arquivos.length);

// ---------- funcionária ----------
await p.evaluate(async () => { const s = await import('/src/sync.js'); await s.equipeCriar('Funcionária Teste', 'func@teste.com', 'senha12345'); });
const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
const f = await ctx2.newPage(); vigiar(f, 'func');
await f.goto(base + '/');
await f.waitForSelector('#auth-email');
await f.fill('#auth-email', 'func@teste.com');
await f.fill('#auth-senha', 'senha12345');
await f.click('button[type=submit]');
await f.waitForSelector('#troca-nova', { timeout: 15000 });
// o servidor só libera a sincronização depois da troca da senha inicial
assert.equal(await f.evaluate(async () => (await (await import('/src/db.js')).listar('clientes')).length), 0, 'antes da troca, nada foi sincronizado');
await f.fill('#troca-atual', 'senha12345'); await f.fill('#troca-nova', 'senha-nova-9876');
await f.click('text=Salvar senha');
await f.waitForSelector('#abas a');
for (let i = 0; i < 60; i++) { if (await f.evaluate(async () => (await (await import('/src/db.js')).listar('clientes')).length) > 0) break; await f.waitForTimeout(200); }
const idFunc = await f.evaluate(async () => (await (await import('/src/db.js')).listar('clientes'))[0]?.id);
ok(!!idFunc, 'depois de trocar a senha, a sincronização começa sozinha e a funcionária vê as clientes');
await visitar(f, 'func', rotas, idFunc, true);
console.log('ok - funcionária:', rotas.length, 'telas (rotas só da dona redirecionam)');

assert.deepEqual(erros, [], 'erros no navegador:\n' + erros.join('\n'));
await browser.close();
await new Promise((r) => srv.close(r));
console.log(`TELAS OK (${verificacoes} verificações, 0 erros)`);
