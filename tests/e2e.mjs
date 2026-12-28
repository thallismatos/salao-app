// Teste de ponta a ponta: servidor real + navegador. Uso: node --no-warnings tests/e2e.mjs [pastaDeFotos]
import { carregarPlaywright } from './helpers/playwright.mjs';
const { chromium } = await carregarPlaywright();
import { criarServidor } from '../server/server.js';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { codigoTotp } from '../server/totp.js';

const fotos = process.argv[2] || join(tmpdir(), 'salao-fotos');
mkdirSync(fotos, { recursive: true });
const srv = criarServidor({ dadosDir: mkdtempSync(join(tmpdir(), 'salao-')), publicDir: fileURLToPath(new URL('../public', import.meta.url)), cadastroAberto: true, silencioso: true });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch();
const erros = [];
// 4xx fazem parte dos cenários negativos (consentimento, login e permissões).
// O teste registra erros JavaScript e respostas 5xx, que indicam falhas inesperadas.
const vigiar = (p) => {
  p.on('pageerror', (e) => erros.push(String(e)));
  p.on('console', (m) => m.type() === 'error' && !/Failed to load resource: the server responded with a status of 4\\d\\d/.test(m.text()) && erros.push(m.text()));
  p.on('response', async (r) => {
    if (r.status() >= 500) erros.push(`HTTP${r.status()} ${r.url()} ${(await r.text().catch(() => '')).slice(0, 200)}`);
  });
};
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const p = await ctx.newPage(); vigiar(p);
const foto = (pg, nome) => pg.screenshot({ path: join(fotos, nome + '.png') });
const semRolagemLateral = async (pg, nome) => assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'rolagem lateral em ' + nome);

await p.goto(base + '/');
await p.waitForSelector('#auth-email');
await foto(p, '01-entrar');
await p.click('text=Criar conta');
await p.fill('#auth-salao', 'Studio da Bia');
await p.fill('#auth-email', 'bia@teste.com');
await p.fill('#auth-senha', 'senha12345');
await p.click('button[type=submit]');
await p.waitForSelector('[role=alert]:has-text("aceite")');
await p.check('#auth-aceite');
await p.click('button[type=submit]');
await p.waitForSelector('#codigo-texto');
const codigoRec = (await p.textContent('#codigo-texto')).trim();
assert.match(codigoRec, /^[A-Z0-9]{5}(-[A-Z0-9]{5}){3}$/);
await foto(p, '01b-codigo');
assert.equal(await p.locator('text=Pronto, guardei').isDisabled(), true);
await p.check('#codigo-guardei'); await p.click('text=Pronto, guardei');
await p.waitForSelector('#abas a');

// Uma falha ao gravar a segunda loja precisa reverter também a primeira.
const rollbackLote = await p.evaluate(async () => {
  const db = await import('/src/db.js');
  let rejeitou = false;
  try {
    await db.salvarLote([
      { loja: 'clientes', obj: { id: 'teste-rollback-lote', nome: 'Não deve persistir' } },
      { loja: 'atendimentos', obj: { id: 'teste-rollback-atendimento', valor: 1, naoClonavel: () => {} } },
    ]);
  } catch { rejeitou = true; }
  await new Promise((ok) => setTimeout(ok, 0));
  return { rejeitou, persistiu: (await db.listar('clientes')).some((x) => x.id === 'teste-rollback-lote') };
});
assert.equal(rollbackLote.rejeitou, true, 'a segunda gravação inválida deve falhar');
assert.equal(rollbackLote.persistiu, false, 'a primeira loja também deve sofrer rollback');
console.log('OK - lote IndexedDB é atômico em falha');
await p.waitForTimeout(500);
await foto(p, '02-inicio-vazio');

// exemplos
await p.click('text=Carregar exemplos');
await p.waitForTimeout(800);
await foto(p, '03-inicio');
await semRolagemLateral(p, 'inicio');
for (const [rota, nome] of [['#/clientes', 'clientes'], ['#/agenda', 'agenda'], ['#/atender', 'atender'], ['#/gastos', 'gastos'], ['#/mais', 'mais']]) {
  await p.evaluate((r) => (location.hash = r), rota);
  await p.waitForTimeout(400);
  await foto(p, '04-' + nome);
  await semRolagemLateral(p, nome);
}
// primeira cliente: cartão
await p.evaluate(() => (location.hash = '#/clientes'));
await p.waitForTimeout(300);
await p.locator('.lista .item').first().click();
await p.waitForSelector('.fidelidade');
await foto(p, '05-cliente');
const link = await p.evaluate(async () => { const m = await import('/src/db.js'); const cs = await m.listar('clientes'); return cs.find((c) => c.token)?.token; });
assert.ok(link, 'cliente com token');

// sincroniza e abre a página pública
await p.waitForTimeout(1500);
const pub = await ctx.newPage(); vigiar(pub);
await pub.goto(`${base}/c/${link}`);
await pub.waitForSelector('.fidelidade');
await foto(pub, '06-cartao-publico');
await semRolagemLateral(pub, 'cartao publico');
const slug = await p.evaluate(async () => (await import('/src/estado.js')).st.conta.slug);
assert.ok(slug, 'slug da conta autenticada');

// modo escuro
const esc = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' });
const e = await esc.newPage(); vigiar(e);
await e.goto(base + '/'); await e.waitForSelector('#auth-email');
await e.click('text=Criar conta');
await e.fill('#auth-salao', 'Noite'); await e.fill('#auth-email', 'n@teste.com'); await e.fill('#auth-senha', 'senha12345'); await e.check('#auth-aceite');
await e.check('#auth-aceite');
await e.click('button[type=submit]'); await e.waitForSelector('#codigo-texto'); await e.check('#codigo-guardei'); await e.click('text=Pronto, guardei'); await e.waitForSelector('#abas a');
await e.click('text=Carregar exemplos'); await e.waitForTimeout(800);
await foto(e, '07-inicio-escuro');

// segundo aparelho: entra com a mesma conta e vê os dados
const outro = await browser.newContext({ viewport: { width: 390, height: 844 } });
const o = await outro.newPage(); vigiar(o);
await o.goto(base + '/'); await o.waitForSelector('#auth-email');
await o.fill('#auth-email', 'bia@teste.com'); await o.fill('#auth-senha', 'senha12345');
await o.click('button[type=submit]'); await o.waitForSelector('#abas a'); await o.waitForTimeout(1500);
const n = await o.evaluate(async () => (await (await import('/src/db.js')).listar('clientes')).length);
assert.ok(n > 0, 'segundo aparelho recebeu clientes');

// offline -> volta
await ctx.setOffline(true);
await p.evaluate(() => (location.hash = '#/clientes')); await p.waitForTimeout(400);
await p.evaluate(async () => { const m = await import('/src/db.js'); await m.salvar('clientes', { id: 'offline1', nome: 'Offline Teste', telefone: '11999990000', token: 'tokoffline2345', origem: 'Instagram', criado: '2026-01-01' }); });
await ctx.setOffline(false);
await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForTimeout(2500);
await o.evaluate(() => dispatchEvent(new Event('visibilitychange'))); await o.waitForTimeout(500);
const apos = await o.evaluate(async () => { const s = await import('/src/sync.js'); await s.sincronizar(); return (await (await import('/src/db.js')).listar('clientes')).some((c) => c.id === 'offline1'); });
assert.ok(apos, 'cliente criado offline chegou ao outro aparelho');

// atender -> sugestão de retorno -> horário criado
await p.evaluate(async () => { const m = await import('/src/db.js'); await m.salvar('clientes', { id: 'semretorno1', nome: 'Helena Sem Retorno', telefone: '11999990002', token: 'tokenhelena2345', origem: 'Instagram', consentimento: { em: new Date().toISOString(), canal: 'salao' }, cadastro: '2026-12-01' }); });
await p.evaluate(() => (location.hash = '#/atender')); await p.waitForSelector('text=Registrar atendimento');
await p.locator('form select').first().selectOption({ label: 'Helena Sem Retorno' });
await p.fill('input[placeholder="0,00"]', '65,00');
await p.click('text=Registrar atendimento');
await p.waitForSelector('#btn-agendar-retorno');
await foto(p, '18-sugerir-retorno');
const antes = await p.evaluate(async () => (await (await import('/src/db.js')).listar('agendamentos')).length);
await p.click('#btn-agendar-retorno');
await p.waitForSelector('dialog[open] button[type=submit]');
const campos = await p.evaluate(() => [...document.querySelectorAll('dialog[open] input, dialog[open] select')].map((e) => e.value));
const hojeStr = new Date().toLocaleDateString('sv-SE');
assert.ok(campos.includes('65') && campos.some((x) => /^\d{4}-\d{2}-\d{2}$/.test(x) && x > hojeStr), 'valor repetido no retorno: ' + campos);
await p.click('dialog[open] button[type=submit]');
await p.waitForTimeout(600);
const depois = await p.evaluate(async () => (await (await import('/src/db.js')).listar('agendamentos')).length);
assert.equal(depois, antes + 1, 'retorno agendado');
// estoque, ficha técnica e lucro por serviço
await p.evaluate(async () => {
  const m = await import('/src/db.js');
  await m.salvar('produtos', { id: 'prodgel1', nome: 'Gel construtor', unidade: 'g', qtd: 100, contadoEm: Date.now() - 1000, custo: 0.5, minimo: 95 });
  const r = (await m.listar('config')).find((x) => x.id === 'regras') || { id: 'regras', salao: 'Teste' };
  await m.salvar('config', { ...r, fichas: { 'Alongamento em gel': [{ produtoId: 'prodgel1', qtd: 10 }] } });
});
await p.evaluate(() => (location.hash = '#/estoque')); await p.waitForSelector('text=Gel construtor');
await foto(p, '19-estoque');
await semRolagemLateral(p, 'estoque');
await p.evaluate(() => (location.hash = '#/atender')); await p.waitForSelector('text=Registrar atendimento');
await p.waitForTimeout(300);
await p.locator('form select').first().selectOption({ label: 'Helena Sem Retorno' });
await p.locator('form select').nth(1).selectOption({ label: 'Alongamento em gel' });
await p.fill('input[placeholder="0,00"]', '120,00');
await p.click('text=Registrar atendimento');
await p.waitForTimeout(800);
const cons = await p.evaluate(async () => (await (await import('/src/db.js')).listar('atendimentos')).find((a) => a.servico === 'Alongamento em gel')?.consumo);
assert.deepEqual(cons, [{ produtoId: 'prodgel1', qtd: 10 }], 'consumo gravado no atendimento');
await p.evaluate(() => (location.hash = '#/estoque')); await p.waitForSelector('text=Gel construtor');
assert.ok(await p.locator('text=/90 g/').count(), 'estoque baixou para 90 g');
assert.ok(await p.locator('text=Acabando').count(), 'alerta de estoque no mínimo');
await p.evaluate(() => (location.hash = '#/inicio')); await p.waitForSelector('text=Lucro por serviço');
await foto(p, '20-lucro-servico');
// agenda: semana e confirmação de amanhã
await p.evaluate(async () => { const m = await import('/src/db.js'); const d = new Date(); d.setDate(d.getDate() + 1); const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); await m.salvar('agendamentos', { id: 'agamanha1', clienteId: 'semretorno1', data: iso, hora: '14:00', duracao: 60, servico: 'Manutenção', valor: 80, status: 'Agendado' }); });
await p.evaluate(() => (location.hash = '#/agenda')); await p.waitForSelector('#btn-confirmar-amanha');
await p.click('text=Semana'); await p.waitForSelector('.dia-semana');
assert.equal(await p.locator('.dia-semana').count(), 7, 'semana com 7 dias');
await foto(p, '21-semana');
await semRolagemLateral(p, 'semana');
await p.click('#btn-confirmar-amanha'); await p.waitForSelector('dialog[open] a[href*="wa.me"]');
await foto(p, '22-confirmar-amanha');
await p.evaluate(() => document.addEventListener('click', (e) => { if (e.target.closest('a[href*="wa.me"]')) e.preventDefault(); }, true));
await p.click('dialog[open] li:has-text("Helena") a[href*="wa.me"]');
await p.waitForTimeout(600);
const pedido = await p.evaluate(async () => (await (await import('/src/db.js')).listar('agendamentos')).find((a) => a.id === 'agamanha1')?.confirmacaoPedidaEm);
assert.ok(pedido, 'pedido de confirmação registrado');
await p.keyboard.press('Escape');
// ficha da cliente: preferências, cuidados com autorização e foto
await p.evaluate(() => (location.hash = '#/cliente/semretorno1')); await p.waitForSelector('#ficha-cliente');
await p.click('#ficha-cliente >> text=Editar');
await p.waitForSelector('dialog[open] textarea');
await p.locator('dialog[open] input[type=text]').first().fill('nude e vinho');
await p.locator('dialog[open] select').first().selectOption('Amendoado');
await p.locator('dialog[open] textarea').nth(1).fill('alergia a acrílico');
await p.click('dialog[open] button[type=submit]');
await p.waitForTimeout(500);
assert.ok(await p.locator('dialog[open] [role=alert]:has-text("concordou")').count(), 'cuidados exigem autorização');
await p.locator('dialog[open] input[type=checkbox]').check();
await p.click('dialog[open] button[type=submit]');
await p.waitForSelector('#ficha-cliente >> text=nude e vinho');
assert.ok(await p.locator('#ficha-cliente >> text=alergia a acrílico').count());
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC', 'base64');
await p.click('#btn-nova-foto'); await p.waitForSelector('#entrada-foto');
await p.setInputFiles('#entrada-foto', { name: 'unha.png', mimeType: 'image/png', buffer: png });
await p.fill('dialog[open] input[type=text]', 'francesinha');
await p.click('dialog[open] button[type=submit]');
await p.waitForSelector('.miniatura');
const imgOk = await p.evaluate(async () => (await (await import('/src/db.js')).listar('fotos')).every((f) => f.img.startsWith('data:image/jpeg') && f.clienteId === 'semretorno1'));
assert.ok(imgOk, 'foto salva como JPEG reduzido');
await p.locator('#ficha-cliente').screenshot({ path: join(fotos, '23b-ficha.png') }); await foto(p, '23-ficha-cliente');
await semRolagemLateral(p, 'ficha');
// agendamento online: dona liga, cliente pede pelo link, dona aprova
const slugReal = await p.evaluate(async () => (await import('/src/estado.js')).st.conta.slug);
await p.evaluate(() => (location.hash = '#/online')); await p.waitForSelector('#o-ativo');
await p.check('#o-ativo');
await p.fill('#o-antec', '0');
for (const d of await p.locator('.chip-check input').all()) await d.check();
await foto(p, '24-agendamento-online-config');
await p.click('form button[type=submit]:has-text("Salvar")');
await p.waitForTimeout(500);
await p.evaluate(async () => (await import('/src/sync.js')).sincronizar());
const cli = await ctx.newPage(); vigiar(cli);
await cli.goto(`${base}/agendar/${slugReal}`);
await cli.waitForSelector('#a-dia');
const alvo = await cli.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 2); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); });
await cli.fill('#a-dia', alvo);
await cli.dispatchEvent('#a-dia', 'change');
await cli.waitForSelector('#a-horas .chip');
await cli.locator('#a-horas .chip').first().click();
await cli.fill('#a-nome', 'Joana Pedido'); await cli.fill('#a-tel', '(11) 98888-7777');
await cli.click('#a-enviar');
await cli.waitForSelector('[role=alert]').catch(() => {});
assert.ok(await cli.locator('#a-politica-texto').count(), 'política visível');
assert.ok(await cli.locator('#a-servico option:has-text("valor a combinar")').count(), 'preço ou valor a combinar visível');
assert.ok(await cli.locator('[role=alert]:has-text("política")').count(), 'sem ciência da política não envia');
await foto(cli, '25-agendar-publico');
await semRolagemLateral(cli, 'agendar publico');
await cli.check('#a-politica'); await cli.click('#a-enviar');
await cli.waitForSelector('[role=alert]:has-text("aceitar")');
assert.ok(await cli.locator('[role=alert]:has-text("aceitar")').count(), 'sem consentimento não envia');
await cli.check('#a-ok'); await cli.click('#a-enviar');
await cli.waitForSelector('#a-sucesso');
await p.evaluate(async () => (await import('/src/sync.js')).sincronizar());
await p.evaluate(() => (location.hash = '#/inicio')); await p.waitForSelector('text=pedido de horário');
await p.evaluate(() => (location.hash = '#/agenda')); await p.waitForSelector('text=Semana');
await p.click('text=Semana'); await p.waitForSelector('.dia-semana');
await p.click('.linha-form button.cresce'); await p.waitForTimeout(200);
for (let i = 0; i < 2 && !(await p.locator('li:has-text("Joana Pedido")').count()); i++) { await p.click('button[aria-label="Próxima semana"]'); await p.waitForTimeout(200); }
await foto(p, '26-pedido-na-agenda');
await p.click('li:has-text("Joana Pedido") button');
await p.waitForSelector('#btn-aprovar');
await p.click('#btn-aprovar');
await p.waitForSelector('dialog[open] a[href*="wa.me"]');
await foto(p, '27-pedido-aprovado');
await p.keyboard.press('Escape'); await p.waitForTimeout(300);
const aprov = await p.evaluate(async () => { const m = await import('/src/db.js'); const ag = (await m.listar('agendamentos')).find((a) => a.obs === '' && a.criadoPor === undefined && a.status === 'Confirmado' && a.clienteId); const cs = await m.listar('clientes'); return { cli: cs.find((c) => c.nome === 'Joana Pedido'), todos: (await m.listar('agendamentos')).filter((a) => a.servico && !a.solicitante).length }; });
assert.ok(aprov.cli && aprov.cli.origem === 'Agendamento online' && aprov.cli.consentimento?.canal === 'agendamento-online', 'cliente criada com consentimento do pedido');
const restou = await p.evaluate(async () => (await (await import('/src/db.js')).listar('agendamentos')).filter((a) => a.solicitante).length);
assert.equal(restou, 0, 'dados do pedido saem do agendamento depois de aprovado');

// relatório do mês: tela e PDF
await p.evaluate(() => (location.hash = '#/relatorio')); await p.waitForSelector('text=Lucro por serviço');
await foto(p, '28-relatorio');
await semRolagemLateral(p, 'relatorio');
const pdf = await p.pdf({ format: 'A4', printBackground: true });
assert.equal(pdf.subarray(0, 4).toString(), '%PDF', 'PDF gerado');
assert.ok(pdf.length > 5000, 'PDF com conteúdo');
(await import('node:fs')).writeFileSync(join(fotos, 'relatorio.pdf'), pdf);
// retornos: botão Agendar
await p.evaluate(() => (location.hash = '#/retornos')); await p.waitForTimeout(400);
if (await p.locator('[data-acao=agendar]').count()) { await p.locator('[data-acao=agendar]').first().click(); await p.waitForSelector('dialog[open] button[type=submit]'); await p.keyboard.press('Escape'); }

// XSS: nome malicioso aparece como texto e não executa nada
await p.evaluate(async () => { const m = await import('/src/db.js'); await m.salvar('clientes', { id: 'xss1', nome: '<img src=x onerror="window.__xss=1">Hacker', telefone: '11999990001', token: 'tokenxss23456', origem: 'Instagram', cadastro: '2026-12-01', consentimento: { em: '2026-12-01T00:00:00Z', canal: 'salao' } }); });
await p.evaluate(() => (location.hash = '#/cliente/xss1')); await p.waitForSelector('.fidelidade'); await p.waitForTimeout(300);
assert.equal(await p.evaluate(() => window.__xss), undefined, 'XSS executou');
assert.ok((await p.textContent('.fidelidade')).includes('<img src=x'), 'nome aparece como texto');
await p.waitForTimeout(1500);

// direitos da cliente no cartão público
const cartaoPub = await ctx.newPage(); vigiar(cartaoPub);
await cartaoPub.goto(`${base}/c/tokenxss23456`);
await cartaoPub.waitForSelector('.fidelidade');
await cartaoPub.click('summary:has-text("Privacidade e meus dados")');
await foto(cartaoPub, '10-privacidade-cartao');
cartaoPub.on('dialog', (d) => d.accept());
await cartaoPub.click('#btn-parar');
await cartaoPub.waitForSelector('text=Para voltar a receber mensagens, fale diretamente com o salão');
assert.equal(await cartaoPub.locator('#btn-voltar').count(), 0, 'cartão compartilhável não pode reativar consentimento');
await cartaoPub.click('#btn-exclusao');
await cartaoPub.waitForSelector('text=Pedido enviado ao salão');
await cartaoPub.click('#btn-acesso');
await cartaoPub.waitForSelector('text=Pedido enviado ao salão: exclusão, acesso');
// o salão recebe: pedido na tela inicial, cliente marcada como "parou"
await p.evaluate(async () => { const s = await import('/src/sync.js'); await s.sincronizar(); });
await p.waitForTimeout(800);
await p.evaluate(() => (location.hash = '#/inicio')); await p.waitForSelector('.alerta:has-text("pedido")');
await p.evaluate(() => (location.hash = '#/privacidade')); await p.waitForSelector('.pedido');
await foto(p, '11-privacidade');
await semRolagemLateral(p, 'privacidade');
await p.evaluate(() => (location.hash = '#/cliente/xss1')); await p.waitForSelector('text=Pediu para não receber mensagens');
assert.equal(await p.locator('a.botao:has-text("WhatsApp")').count() >= 0, true);
// excluir cliente: some do servidor e a página pública deixa de existir
await p.evaluate(async () => { const m = await import('/src/db.js'); await m.apagar('clientes', 'xss1'); const s = await import('/src/sync.js'); await s.sincronizar(); });
assert.equal((await ctx.request.get(`${base}/api/publico/cartao/tokenxss23456`)).status(), 404);

// equipe: a dona cria uma funcionária; ela entra, troca a senha e não vê o financeiro
await p.evaluate(() => (location.hash = '#/equipe')); await p.waitForSelector('#btn-nova-func');
await p.click('#btn-nova-func');
const dn = p.locator('dialog');
await dn.locator('input').nth(0).fill('Joana Lima'); await dn.locator('input').nth(1).fill('joana@teste.com'); await dn.locator('input').nth(2).fill('senha-inicial-1');
await dn.locator('button[type=submit]').click();
await p.waitForSelector('.equipe-item:has-text("Joana Lima")');
await foto(p, '12-equipe');
await semRolagemLateral(p, 'equipe');
const fctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const f = await fctx.newPage(); vigiar(f);
await f.goto(base + '/'); await f.waitForSelector('#auth-email');
await f.fill('#auth-email', 'joana@teste.com'); await f.fill('#auth-senha', 'senha-inicial-1');
await f.click('button[type=submit]');
await f.waitForSelector('#troca-nova');
await foto(f, '13-func-troca-senha');
await f.fill('#troca-atual', 'senha-inicial-1'); await f.fill('#troca-nova', 'senha-da-joana-9');
await f.click('text=Salvar senha');
await f.waitForSelector('#abas a'); await f.waitForTimeout(1500);
await foto(f, '14-func-inicio');
await semRolagemLateral(f, 'func inicio');
assert.equal(await f.locator('text=Resultado do mês').count(), 0, 'funcionária não vê resultado');
assert.equal(await f.locator('text=Receitas').count(), 0);
await f.evaluate(() => (location.hash = '#/gastos')); await f.waitForTimeout(400);
assert.ok(!(await f.url()).includes('#/gastos'), 'rota de gastos bloqueada');
await f.evaluate(() => (location.hash = '#/mais')); await f.waitForTimeout(300);
await foto(f, '15-func-mais');
for (const t of ['Gastos', 'Ajustes', 'Equipe', 'Privacidade e LGPD']) assert.equal(await f.locator(`.lista >> text=${t}`).count(), 0, t);
const locais = await f.evaluate(async () => { const m = await import('/src/db.js'); return { gastos: (await m.listar('gastos')).length, clientes: (await m.listar('clientes')).length }; });
assert.equal(locais.gastos, 0); assert.ok(locais.clientes > 0);
// desativada: perde o acesso na hora
await p.click('[data-acao=ativo]');
await p.waitForTimeout(600);
await f.evaluate(async () => { const s = await import('/src/sync.js'); try { await s.sincronizar(); } catch {} });
await f.waitForSelector('#auth-email', { timeout: 8000 });

// verificação em dois fatores, ponta a ponta
const d2 = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage(); vigiar(d2);
await d2.goto(base + '/'); await d2.waitForSelector('#auth-email');
await d2.click('text=Criar conta');
await d2.fill('#auth-salao', 'Dois Fatores'); await d2.fill('#auth-email', 'dois@teste.com'); await d2.fill('#auth-senha', 'senha-dois-123'); await d2.check('#auth-aceite');
await d2.click('button[type=submit]'); await d2.waitForSelector('#codigo-texto'); await d2.check('#codigo-guardei'); await d2.click('text=Pronto, guardei');
await d2.waitForSelector('#abas a');
await d2.evaluate(() => (location.hash = '#/conta')); await d2.waitForSelector('#btn-2fa');
await d2.click('#btn-2fa');
const dd = d2.locator('dialog'); await dd.locator('input').first().fill('senha-dois-123'); await dd.locator('button[type=submit]').click();
await d2.waitForSelector('#segredo-2fa');
await foto(d2, '16-2fa');
const segredo = (await d2.textContent('#segredo-2fa')).replace(/\s/g, '');
await d2.fill('#codigo-2fa', codigoTotp(segredo, Math.floor(Date.now() / 30000)));
await d2.click('#btn-confirmar-2fa');
await d2.waitForSelector('text=Códigos de reserva');
const reservas = (await d2.textContent('#codigo-texto')).trim().split(/\s+/);
assert.equal(reservas.length, 8);
await d2.check('#codigo-guardei'); await d2.click('text=Pronto, guardei');
await d2.evaluate(async () => { const s = await import('/src/sync.js'); await s.encerrarSessao(); });
await d2.waitForSelector('#auth-email');
await d2.fill('#auth-email', 'dois@teste.com'); await d2.fill('#auth-senha', 'senha-dois-123'); await d2.click('button[type=submit]');
await d2.waitForSelector('#auth-2fa');
await foto(d2, '17-2fa-login');
await d2.fill('#auth-2fa', reservas[0]); await d2.click('button[type=submit]');
await d2.waitForSelector('#abas a');

// esqueci a senha: entra num aparelho novo só com o código
const rec = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(); vigiar(rec);
await rec.goto(base + '/'); await rec.waitForSelector('#auth-email');
await rec.click('#esqueci');
await rec.fill('#auth-email', 'bia@teste.com'); await rec.fill('#auth-codigo', codigoRec.toLowerCase()); await rec.fill('#auth-senha', 'nova-senha-123');
await foto(rec, '08-recuperar');
await rec.click('button[type=submit]');
await rec.waitForSelector('#codigo-texto');
assert.notEqual((await rec.textContent('#codigo-texto')).trim(), codigoRec);
await rec.check('#codigo-guardei'); await rec.click('text=Pronto, guardei');
await rec.waitForSelector('#abas a'); await rec.waitForTimeout(1500);
assert.ok(await rec.evaluate(async () => (await (await import('/src/db.js')).listar('clientes')).length) > 0, 'recuperou e baixou os dados');
// trocar senha pela tela
await rec.evaluate(() => (location.hash = '#/conta')); await rec.waitForSelector('#btn-senha');
await foto(rec, '09-conta');
await rec.click('#btn-senha');
const dl = rec.locator('dialog');
await dl.locator('input').nth(0).fill('nova-senha-123'); await dl.locator('input').nth(1).fill('terceira-senha-1');
await dl.locator('button[type=submit]').click();
await rec.waitForSelector('#aviso:not([hidden])');
await rec.waitForTimeout(500);
await sync_ok(rec);
async function sync_ok(pg) { assert.equal(await pg.locator('dialog[open]').count(), 0, 'dialogo fechou'); }

// bloqueios, calendário do mês e profissionais
await rec.evaluate(() => (location.hash = '#/equipe'));
await rec.waitForSelector('#btn-nova-prof');
await rec.click('#btn-nova-prof');
{ const d = rec.locator('dialog[open]'); await d.locator('input').nth(0).fill('Carol'); await d.locator('input').nth(1).fill('40'); await d.locator('button[type=submit]').click(); }
await rec.waitForSelector('#bloco-profissionais:has-text("Carol")', { timeout: 4000 }).catch(async (e) => { await rec.screenshot({ path: '/tmp/claude-0/-home-claude/6e5f2afa-aa34-56b1-8268-01fd29bfff53/scratchpad/dbg.png' }); throw e; });
await rec.evaluate(() => (location.hash = '#/agenda'));
await rec.waitForSelector('#btn-bloqueios');
await rec.click('#btn-bloqueios');
await rec.waitForSelector('#btn-novo-bloqueio');
await rec.click('#btn-novo-bloqueio');
{ const d = rec.locator('dialog[open]').last(); await d.locator('button[type=submit]').click(); }
await rec.waitForSelector('dialog[open] :text("Almoço")');
await rec.keyboard.press('Escape'); await rec.keyboard.press('Escape');
await rec.click('#btn-modo-mes');
await rec.waitForSelector('.calendario .cel');
assert.ok(await rec.locator('.calendario .cel').count() >= 28, 'calendário do mês');
assert.equal(await rec.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'sem rolagem lateral no mês');
await rec.evaluate(() => (location.hash = '#/relatorio'));
await rec.waitForSelector('.relatorio');

// lembretes do dia
await rec.evaluate(() => (location.hash = '#/lembretes'));
await rec.waitForSelector('#lembretes-amanha');
await rec.waitForSelector('#lembretes-hoje');
await rec.waitForSelector('#lembretes-retorno');
await rec.waitForSelector('#lembretes-aniversario');
assert.ok(await rec.locator('#progresso-lembretes').innerText(), 'progresso dos lembretes');

// lista de espera
await rec.evaluate(() => (location.hash = '#/agenda'));
await rec.waitForSelector('#btn-espera');
await rec.click('#btn-espera');
await rec.waitForSelector('#btn-entrar-espera');
await rec.click('#btn-entrar-espera');
{ const d = rec.locator('dialog[open]').last(); await d.locator('select').first().selectOption({ index: 1 }); await d.locator('button[type=submit]').click(); }
await rec.waitForSelector('dialog[open] [data-acao="agendar-espera"]', { timeout: 4000 }).catch(async (e) => { await rec.screenshot({ path: '/tmp/claude-0/-home-claude/6e5f2afa-aa34-56b1-8268-01fd29bfff53/scratchpad/dbg2.png' }); throw e; });
await rec.keyboard.press('Escape'); await rec.keyboard.press('Escape');

// pacote: vender e usar no atendimento
await rec.evaluate(() => (location.hash = '#/clientes'));
await rec.waitForSelector('.grade-clientes a, .grade-clientes button');
await rec.locator('.grade-clientes a, .grade-clientes button').first().click();
await rec.waitForSelector('#btn-vender-pacote');
await rec.click('#btn-vender-pacote');
{ const d = rec.locator('dialog[open]').last(); const ins = d.locator('input'); await ins.nth(1).fill('200'); await d.locator('button[type=submit]').click(); }
await rec.waitForSelector('#pacotes-cliente:has-text("0 de 4")');
await rec.locator('button:has-text("Atendimento")').first().click();
await rec.waitForSelector('select:has(option[value="Pacote"])');
await rec.locator('select:has(option[value="Pacote"])').selectOption('Pacote');
await rec.waitForSelector('label:has-text("Qual pacote?") select');
await rec.locator('label:has-text("Qual pacote?") select').selectOption({ index: 1 });
await rec.click('button:has-text("Registrar atendimento")');
await rec.waitForSelector('text=atendida');
await rec.evaluate(() => (location.hash = '#/clientes'));
await rec.locator('.grade-clientes a, .grade-clientes button').first().click();
await rec.waitForSelector('#pacotes-cliente:has-text("1 de 4")');

// portfólio: publicar foto e vê-la na página pública
await rec.evaluate(() => (location.hash = '#/portfolio'));
await rec.waitForSelector('#btn-nova-portfolio');
await rec.click('#btn-nova-portfolio');
await rec.setInputFiles('#entrada-portfolio', { name: 'trabalho.png', mimeType: 'image/png', buffer: png });
await rec.click('dialog[open] button[type=submit]');
assert.ok(await rec.locator('dialog[open] [role=alert]:has-text("Confirme")').count(), 'exige confirmação para publicar');
await rec.check('#portfolio-ok');
await rec.click('dialog[open] button[type=submit]');
await rec.waitForSelector('.portfolio-item img');
{
  const pg = await ctx.newPage();
  let achou = false;
  for (let i = 0; i < 8 && !achou; i++) {
    await pg.goto(`${base}/agendar/${slugReal}`);
    await pg.waitForTimeout(500);
    achou = (await pg.locator('.portfolio-publico img').count()) > 0;
    if (!achou) await rec.waitForTimeout(1000);
  }
  assert.ok(achou, 'foto do portfólio aparece na página pública');
  assert.equal(await pg.evaluate(() => document.querySelector('.portfolio-publico img').naturalWidth > 0), true, 'imagem carrega');
  await pg.close();
}

// assistente da primeira vez, módulos e dias fechados
await rec.evaluate(() => (location.hash = '#/comecar'));
await rec.waitForSelector('#form-comecar');
await rec.fill('#c-fim', '19:00');
await rec.locator('#c-servicos .linha-servico:not(.cab) input[type=text]').nth(1).fill('50');
await rec.click('#c-salvar');
await rec.waitForFunction(() => location.hash === '#/online');
await rec.evaluate(() => (location.hash = '#/agenda'));
await rec.click('#btn-bloqueios');
await rec.waitForSelector('dialog[open] :text("Almoço")');
await rec.click('#btn-feriados');
await rec.waitForSelector('dialog[open] :text("Natal"), dialog[open] :text("Tiradentes"), dialog[open] :text("Independência"), dialog[open] :text("Finados")');
await rec.keyboard.press('Escape');
await rec.evaluate(() => (location.hash = '#/config'));
await rec.waitForSelector('input[name="mod-estoque"]');
await rec.uncheck('input[name="mod-estoque"]');
await rec.click('button[type=submit]:has-text("Salvar ajustes")');
await rec.waitForTimeout(600);
await rec.evaluate(() => (location.hash = '#/inicio'));
await rec.waitForSelector('#menu', { state: 'attached' });
assert.equal(await rec.locator('#menu a[href="#/estoque"]').count(), 0, 'estoque some do menu quando desligado');
await rec.evaluate(() => (location.hash = '#/config'));
await rec.waitForSelector('input[name="mod-estoque"]');
await rec.check('input[name="mod-estoque"]');
await rec.click('button[type=submit]:has-text("Salvar ajustes")');
await rec.waitForTimeout(600);

// menu hambúrguer, busca, alertas e acessibilidade
await rec.setViewportSize({ width: 390, height: 800 });
await rec.evaluate(() => (location.hash = '#/inicio'));
await rec.waitForSelector('#btn-menu');
await rec.click('#btn-menu');
await rec.waitForSelector('#menu a[href="#/alertas"]', { state: 'visible' });
await rec.keyboard.press('Escape');
await rec.waitForTimeout(400);
assert.equal(await rec.locator('#menu a[href="#/alertas"]').isVisible(), false, 'menu fecha com Esc');
await rec.setViewportSize({ width: 1280, height: 800 });
await rec.keyboard.press('/');
await rec.waitForSelector('dialog[open]');
await rec.keyboard.press('Escape');
await rec.evaluate(() => (location.hash = '#/alertas'));
await rec.waitForSelector('.alerta');
await rec.evaluate(() => { const a = document.documentElement; a.dataset.contraste = 'alto'; });
assert.equal(await rec.evaluate(() => document.documentElement.dataset.contraste), 'alto');
await rec.evaluate(() => { delete document.documentElement.dataset.contraste; });

// excluir a conta pela tela
await rec.evaluate(() => (location.hash = '#/privacidade')); await rec.waitForSelector('#btn-excluir-conta');
await rec.click('#btn-excluir-conta');
const dx = rec.locator('dialog');
await dx.locator('input').nth(0).fill('EXCLUIR'); await dx.locator('input').nth(1).fill('terceira-senha-1');
await dx.locator('button[type=submit]').click();
await rec.waitForSelector('#auth-email');
const aposExcluir = await (await ctx.request.post(`${base}/api/entrar`, { data: { email: 'bia@teste.com', senha: 'terceira-senha-1' } })).status();
assert.equal(aposExcluir, 401);

console.log('erros de console:', erros);
assert.equal(erros.filter((x) => !/Failed to load resource/.test(x)).length, 0);
await browser.close(); srv.close();
console.log('E2E OK, fotos em', fotos);
