// Fluxos novos da etapa 20 na interface real: autorização de mensagens e gift card pago em parte.
// Uso: node --no-warnings tests/consentimento-gift-navegador.e2e.mjs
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
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage();
const erros = [];
p.on('pageerror', (e) => erros.push(String(e)));
let n = 0; const ok = (nome) => { n++; console.log('ok -', nome); };

await p.goto(base + '/');
await p.waitForSelector('#auth-email');
await p.click('text=Criar conta');
await p.fill('#auth-salao', 'Studio Etapa Vinte');
await p.fill('#auth-email', 'e20@teste.com');
await p.fill('#auth-senha', 'senha12345');
await p.check('#auth-aceite');
await p.click('button[type=submit]');
await p.waitForSelector('#codigo-texto');
await p.check('#codigo-guardei'); await p.click('text=Pronto, guardei');
await p.waitForSelector('#abas a');

// ---------- consentimento ----------
await p.evaluate(async () => {
  const db = await import('/src/db.js');
  await db.salvar('clientes', { id: 'semaut', nome: 'Sem Autorizacao', telefone: '11999990001', token: 'tokensemaut2345', origem: 'Indicação', cadastro: '2026-12-01' });
  await db.salvar('clientes', { id: 'comaut', nome: 'Com Autorizacao', telefone: '11999990002', token: 'tokencomaut2345', origem: 'Instagram', cadastro: '2026-12-01', consentimento: { em: new Date().toISOString(), canal: 'salao' } });
  const app = await import('/src/estado.js'); await app.carregar?.();
  await (await import('/src/sync.js')).sincronizar();
});
await p.reload(); await p.waitForSelector('#abas a');
await p.evaluate(() => (location.hash = '#/cliente/semaut'));
await p.waitForSelector('#aviso-importada');
assert.match(await p.locator('#aviso-importada').innerText(), /Sem autorização registrada para mensagens/);
ok('cliente cadastrada sem autorização mostra o aviso na ficha');
await p.evaluate(() => (location.hash = '#/cliente/comaut'));
await p.waitForSelector('#ficha-cliente');
assert.equal(await p.locator('#aviso-importada').count(), 0);
ok('cliente autorizada não mostra o aviso');
await p.evaluate(() => (location.hash = '#/cliente/semaut'));
await p.waitForSelector('#btn-autorizou');
await p.click('#btn-autorizou');
await p.waitForTimeout(500);
assert.equal(await p.locator('#aviso-importada').count(), 0);
const gravada = await p.evaluate(async () => (await (await import('/src/db.js')).listar('clientes')).find((c) => c.id === 'semaut').consentimento);
assert.equal(gravada.canal, 'salao');
ok('ao marcar "Ela autorizou", o consentimento é registrado com data e canal');

// ---------- gift card pago em parte ----------
await p.evaluate(async () => {
  const db = await import('/src/db.js');
  await db.salvar('presentes', { id: 'gift40', codigo: 'GIFT40', token: 'tokengift40abcdef', valor: 40, para: 'Com Autorizacao', criadoEm: new Date().toLocaleDateString('sv-SE'), validade: '2030-01-01', pagamento: 'PIX' });
  await (await import('/src/sync.js')).sincronizar();
});
await p.reload(); await p.waitForSelector('#abas a');
async function abrirAtendimento() {
  await p.evaluate(() => (location.hash = '#/atender'));
  await p.waitForSelector('#cli');
  await p.selectOption('#cli', 'comaut');
  await p.fill('#valor-atendimento', '100,00');
  await p.selectOption('#pag', 'Gift card');
  await p.waitForSelector('#gift');
  await p.selectOption('#gift', 'gift40');
}
await abrirAtendimento();
// Uma sincronização sem mudanças não pode redesenhar a tela nem apagar o formulário em edição.
await p.evaluate(async () => (await import('/src/sync.js')).sincronizar());
assert.equal(await p.inputValue('#cli'), 'comaut');
assert.equal(await p.inputValue('#valor-atendimento'), '100,00');
assert.equal(await p.inputValue('#pag'), 'Gift card');
assert.equal(await p.inputValue('#gift'), 'gift40');
await p.waitForSelector('#bloco-restante', { state: 'visible' });
ok('gift card de R$ 40 num atendimento de R$ 100 pergunta como o restante foi pago');
await p.click('button[type=submit]');
await p.waitForTimeout(400);
assert.match(await p.locator('[role=alert]').first().innerText(), /Escolha como a cliente pagou o restante/);
const semRegistro = await p.evaluate(async () => (await (await import('/src/db.js')).listar('atendimentos')).length);
assert.equal(semRegistro, 0);
ok('não deixa registrar sem escolher a forma do restante');
await p.selectOption('#pag-restante', 'PIX');
await p.click('button[type=submit]');
await p.waitForTimeout(800);
const at = await p.evaluate(async () => (await (await import('/src/db.js')).listar('atendimentos'))[0]);
assert.equal(at.pagamento, 'Gift card');
assert.equal(at.giftValor, 40);
assert.equal(at.pagamentoRestante, 'PIX');
ok('atendimento registrado com gift R$ 40 + restante em PIX');

// caixa do dia na tela
await p.evaluate(() => (location.hash = '#/caixa'));
await p.waitForSelector('#cx-copiar');
const textoCaixa = await p.locator('#app').innerText();
assert.match(textoCaixa, /PIX\s*R\$\s?100,00/); // R$ 60 do restante do atendimento + R$ 40 da venda do gift card
assert.match(textoCaixa, /Pago antes com gift card ou pacote: R\$\s?40,00/);
assert.match(textoCaixa, /Entradas: R\$\s?100,00/);
assert.doesNotMatch(textoCaixa, /Falta informar como foi pago/);
ok('caixa soma em PIX os R$ 60 do restante e os R$ 40 do gift vendido, e mostra R$ 40 pagos antes');

// registro antigo: gift parcial sem forma do restante aparece como pendência
await p.evaluate(async () => {
  const db = await import('/src/db.js');
  const hoje = new Date().toLocaleDateString('sv-SE');
  await db.salvar('atendimentos', { id: 'antigo1', clienteId: 'comaut', servico: 'Esmaltação', valor: 100, data: hoje, pagamento: 'Gift card', giftId: 'gift40', giftValor: 40 });
});
await p.reload(); await p.waitForSelector('#abas a');
await p.evaluate(() => (location.hash = '#/caixa'));
await p.waitForSelector('#cx-sem-forma');
assert.match(await p.locator('#cx-sem-forma').innerText(), /R\$\s?60,00/);
ok('atendimento antigo de gift parcial sem forma vira pendência visível no caixa');

// cobrança de fiado e envio do cartão só com autorização
await p.evaluate(async () => {
  const db = await import('/src/db.js');
  const hoje = new Date().toLocaleDateString('sv-SE');
  await db.salvar('clientes', { id: 'semzap', nome: 'Nunca Autorizou', telefone: '11999990003', token: 'tokensemzap23456', origem: 'Indicação', cadastro: hoje });
  for (const [id, clienteId] of [['fiado1', 'semzap'], ['fiado2', 'comaut']]) await db.salvar('atendimentos', { id, clienteId, servico: 'Esmaltação', valor: 50, data: hoje, pagamento: 'Fiado' });
});
await p.reload(); await p.waitForSelector('#abas a');
await p.evaluate(() => (location.hash = '#/caixa'));
await p.waitForSelector('#a-receber li');
assert.equal(await p.locator('#a-receber li', { hasText: 'Nunca Autorizou' }).locator('a').count(), 0);
assert.match(await p.locator('#a-receber li', { hasText: 'Nunca Autorizou' }).innerText(), /Sem autorização registrada/);
assert.equal(await p.locator('#a-receber li', { hasText: 'Com Autorizacao' }).locator('a').count(), 1);
ok('cobrança de fiado só oferece WhatsApp a quem autorizou, e explica o motivo');
for (const [id, esperado] of [['semzap', 0], ['comaut', 1]]) {
  await p.evaluate((c) => (location.hash = `#/cliente/${c}`), id);
  await p.waitForSelector('text=Cartão da cliente');
  assert.equal(await p.locator('text=Enviar por WhatsApp').count(), esperado);
}
ok('envio do cartão pelo WhatsApp só aparece para quem autorizou');

await p.evaluate(() => (location.hash = '#/conta')); await p.click('#btn-aparelhos'); await p.waitForSelector('#dlg-aparelhos li');
ok('tela de aparelhos conectados abre');

await p.reload(); await p.waitForSelector('#abas a');
await p.evaluate(() => (location.hash = '#/gastos')); await p.click('#btn-fixas');
await p.click('text=Nova despesa fixa');
await p.getByLabel('Descrição').fill('Aluguel'); await p.getByLabel('Valor mensal (R$)').fill('800,00'); await p.getByLabel('Dia do mês').fill('1');
await p.click('dialog[open] button[type=submit]'); await p.waitForTimeout(500); await p.reload(); await p.waitForSelector('#abas a'); await p.waitForTimeout(500);
assert.equal(await p.evaluate(async () => (await (await import('/src/db.js')).listar('gastos')).filter((g) => g.descricao === 'Aluguel').length), 1);
ok('despesa fixa é lançada uma única vez no mês');
await p.evaluate(() => (location.hash = '#/cliente/comaut'));
await p.locator('button.item-botao', { hasText: 'Esmaltação' }).first().click();
await p.waitForSelector('#btn-recibo');
ok('atendimento de cliente autorizada oferece o recibo');
await p.waitForSelector('#btn-recibo[data-link]');
const hrefRecibo = decodeURIComponent(await p.getAttribute('#btn-recibo', 'href'));
await p.locator('#btn-recibo').evaluate((el) => { el.addEventListener('click', (e) => e.preventDefault()); el.click(); });
await p.evaluate(async () => (await import('/src/sync.js')).sincronizar()); await p.waitForTimeout(1500);
const pub = await ctx.newPage();
await pub.goto(base + '/r/' + hrefRecibo.split('/r/')[1]); await pub.waitForSelector('#recibo');
assert.match(await pub.locator('#recibo').innerText(), /Total/);
assert.match(await pub.locator('#recibo-fidelidade').innerText(), /Cartão fidelidade|prêmio/);
assert.equal(await pub.locator('#btn-imprimir').count(), 1); await pub.close();
ok('link do recibo abre a página para a cliente');

await p.reload(); await p.waitForSelector('#abas a');
await p.evaluate(() => (location.hash = '#/servicos')); await p.click('#btn-novo-servico');
await p.getByLabel('Nome do serviço').fill('Corte'); await p.getByLabel('Preço padrão').fill('45,00');
await p.click('dialog[open] button[type=submit]'); await p.waitForSelector('text=R$');
await p.evaluate(() => (location.hash = '#/atender')); await p.waitForSelector('#cli');
assert.equal(await p.locator('option[value="Corte"]').count() > 0, true);
await p.locator('select', { has: p.locator('option[value="Corte"]') }).first().selectOption('Corte');
assert.equal(await p.inputValue('#valor-atendimento'), '45');
ok('preço padrão é preenchido ao escolher o serviço');
await p.evaluate(async () => {
  const db = await import('/src/db.js');
  const sync = await import('/src/sync.js');
  // Isola também no servidor: fixtures anteriores não podem vencer o atalho.
  for (const ag of await db.listar('agendamentos')) {
    if (['Agendado', 'Confirmado', 'Solicitado'].includes(ag.status)) {
      await db.salvar('agendamentos', { ...ag, status: 'Cancelado' });
    }
  }
  await sync.sincronizar();
  const d = new Date();
  const hora = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  await db.salvar('agendamentos', { id: 'hojeag', clienteId: 'comaut', data: d.toLocaleDateString('sv-SE'), hora, duracao: 60, servico: 'Corte', valor: 45, status: 'Agendado' });
  await sync.sincronizar();
});
await p.evaluate(() => (location.hash = '#/inicio')); await p.reload(); await p.click('#btn-atender-agora');
await p.waitForSelector('#valor-atendimento');
await p.waitForFunction(() => document.querySelector('#cli')?.value === 'comaut');
assert.equal(await p.inputValue('#cli'), 'comaut');
ok('Atender agora abre o atendimento já preenchido');
await p.evaluate(() => (location.hash = '#/inicio')); await p.click('#mais-kpis summary');
assert.equal(await p.locator('text=Receita por hora').isVisible(), true);
ok('tela inicial reorganizada abre os indicadores extras');
ok('serviço novo do catálogo aparece no atendimento');

await p.evaluate(() => (location.hash = '#/cliente/comaut'));
await p.click('#linha-tempo summary');
assert.match(await p.locator('#linha-tempo').innerText(), /Esmaltação/);
ok('linha do tempo aparece na ficha');
const png = await p.screenshot({ clip: { x: 0, y: 0, width: 40, height: 40 } });
for (const momento of ['antes', 'depois']) {
  await p.click('#btn-nova-foto'); await p.setInputFiles('#entrada-foto', { name: 'f.png', mimeType: 'image/png', buffer: png });
  await p.selectOption('#foto-momento', momento); if (momento === 'depois') await p.selectOption('#foto-par', { index: 1 });
  await p.click('dialog[open] button[type=submit]'); await p.waitForSelector('dialog[open]', { state: 'detached' });
}
await p.locator('.miniatura').first().click(); await p.waitForSelector('#par-antes-depois');
ok('fotos antes e depois aparecem lado a lado');
await p.locator('dialog[open] button', { hasText: 'Fechar' }).click();

await p.evaluate(async () => { const db = await import('/src/db.js'); const m = new Date().toLocaleDateString('sv-SE').slice(5, 7); const c = (await db.listar('clientes')).find((x) => x.id === 'comaut'); await db.salvar('clientes', { ...c, aniversario: `${m}-15` }); });
await p.reload(); await p.waitForSelector('#abas a');
await p.evaluate(() => (location.hash = '#/cliente/comaut')); await p.click('#btn-mimo-usado');
await p.waitForFunction(() => /Já usado/.test(document.querySelector('#bloco-mimo')?.innerText || ''));
ok('mimo de aniversário pode ser marcado como usado');
p.once('dialog', (d) => d.accept()); await p.locator('.miniatura').first().click(); await p.click('dialog[open] button.perigo'); await p.waitForSelector('.aviso-desfazer');
ok('apagar foto oferece Desfazer');

await p.evaluate(async () => { const db = await import('/src/db.js'); const rg = (await db.listar('config')).find((c) => c.id === 'regras'); await db.salvar('config', { ...rg, profissionais: [{ id: 'p1', nome: 'Ana' }, { id: 'p2', nome: 'Bia P' }] }); const ag = (await db.listar('agendamentos')).find((a) => a.id === 'hojeag'); await db.salvar('agendamentos', { ...ag, profissionalId: 'p1' }); });
await p.reload(); await p.waitForSelector('#abas a'); await p.evaluate(() => (location.hash = '#/agenda')); await p.click('#btn-modo-equipe');
await p.locator('li.arrastavel').first().dragTo(p.locator('section.coluna-prof[data-prof="p2"]'));
await p.waitForFunction(() => document.querySelector('section[data-prof="p2"] li.arrastavel'));
ok('arrastar um horário para outra profissional funciona');
await p.evaluate(() => (location.hash = '#/agenda'));
await p.locator('section.coluna-prof[data-prof="p2"] li.arrastavel').first().dragTo(p.locator('section.coluna-prof[data-prof="p1"]'));
await p.waitForSelector('#btn-avisar-mudanca');
ok('mover horário oferece avisar a cliente autorizada');

await p.evaluate(async () => { const db = await import('/src/db.js'); const rg = (await db.listar('config')).find((c) => c.id === 'regras'); await db.salvar('config', { ...rg, meta: 5000 }); });
await p.reload(); await p.waitForSelector('#abas a');
await p.evaluate(() => (location.hash = '#/caixa')); await p.waitForSelector('#fluxo-caixa tbody tr');
assert.equal(await p.locator('#fluxo-caixa tbody tr').count(), 4);
ok('caixa mostra a previsão das próximas 4 semanas');
await p.evaluate(() => (location.hash = '#/inicio')); await p.waitForSelector('#ritmo-meta');
ok('início mostra quanto faturar por dia para bater a meta');

await p.evaluate(() => (location.hash = '#/estoque'));
await p.click('button:has-text("Produto")');
await p.getByLabel('Produto', { exact: true }).fill('Shampoo');
await p.getByLabel('Quantidade em estoque agora').fill('5'); await p.getByLabel(/Preço de venda/).fill('60,00');
await p.click('dialog[open] button[type=submit]'); await p.waitForSelector('dialog[open]', { state: 'detached' });
await p.click('text=Shampoo'); await p.click('button:has-text("Vender")');
await p.getByLabel('Quantidade (un)').fill('1');
assert.equal(await p.locator('dialog[open] select[name=profissionalId]').count(), 0);
await p.click('dialog[open] button[type=submit]'); await p.waitForSelector('dialog[open]', { state: 'detached' });
await p.reload(); await p.waitForSelector('#abas a'); await p.evaluate(() => (location.hash = '#/relatorio'));
await p.waitForFunction(() => /Comissão da equipe/.test(document.body.innerText) && !/Atend\. \+ vendas/i.test(document.body.innerText));
ok('venda de produto não gera comissão');
await p.evaluate(() => { document.querySelector('#menu-conta, #btn-menu, [aria-label="Menu"]')?.click(); });
await p.evaluate(async () => (await import('/src/acess.js')).salvar({ balcao: true }));
assert.equal(await p.evaluate(() => document.documentElement.dataset.balcao), 'sim');
assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('button')).minHeight), '52px');
await p.evaluate(async () => (await import('/src/acess.js')).salvar({ balcao: false }));
ok('modo balcão aumenta os botões e pode ser desligado');

await p.evaluate(async () => { const db = await import('/src/db.js'); const rg = (await db.listar('config')).find((c) => c.id === 'regras'); await db.salvar('config', { ...rg, endereco: 'Rua das Flores, 10', online: { ...(rg.online || {}), ativo: true, dias: [0, 1, 2, 3, 4, 5, 6], inicio: '09:00', fim: '18:00', antecedenciaH: 0 } }); await (await import('/src/sync.js')).sincronizar(); });
const pg = await ctx.newPage();
await pg.goto(base + '/agendar/' + (await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('salao.sessao') || '{}'); return s.usuario?.slug || s.slug; })));
await pg.waitForSelector('#a-hero'); assert.equal(await pg.locator('#a-servicos li').count() > 0, true); assert.equal(await pg.locator('#a-form').count(), 1);
ok('página pública mostra capa, serviços com preço e o formulário');
await pg.close();

assert.deepEqual(erros, [], erros.join(' | '));
await browser.close();
await new Promise((r) => srv.close(r));
console.log(`CONSENTIMENTO/GIFT NAVEGADOR OK (${n} verificações)`);
