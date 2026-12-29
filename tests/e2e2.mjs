// E2E das telas novas: link do horário, Pix de sinal, fiado/caixa, importação, duplicadas, comanda. Uso: node --no-warnings tests/e2e2.mjs [pastaDeFotos]
import { carregarPlaywright } from './helpers/playwright.mjs';
const { chromium } = await carregarPlaywright();
import { criarServidor } from '../server/server.js';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const fotos = process.argv[2] || join(tmpdir(), 'salao-fotos2');
mkdirSync(fotos, { recursive: true });
const srv = criarServidor({ dadosDir: mkdtempSync(join(tmpdir(), 'salao-')), publicDir: fileURLToPath(new URL('../public', import.meta.url)), cadastroAberto: true, silencioso: true });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch();
const erros = [];
const vigiar = (p) => { p.on('pageerror', (e) => erros.push(String(e))); p.on('console', (m) => m.type() === 'error' && !/status of (400|401|403|404|409|429)/.test(m.text()) && erros.push(m.text())); };
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage(); vigiar(p);
const semRolagem = async (pg, nome) => assert.equal(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'rolagem lateral em ' + nome);
const iso = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('sv-SE');
let alvo = iso(5); if (new Date(`${alvo}T12:00:00`).getDay() === 0) alvo = iso(6);

await p.goto(base + '/');
await p.waitForSelector('#auth-email');
await p.click('text=Criar conta');
await p.fill('#auth-salao', 'Studio da Bia'); await p.fill('#auth-email', 'bia@teste.com'); await p.fill('#auth-senha', 'senha12345');
await p.check('#auth-aceite'); await p.click('button[type=submit]');
await p.waitForSelector('#codigo-texto'); await p.check('#codigo-guardei'); await p.click('text=Pronto, guardei');
await p.waitForSelector('#abas a');

// dados de partida (como se a dona tivesse cadastrado) e sincronização
await p.evaluate(async ({ alvo, hoje }) => {
  const db = await import('/src/db.js'); const sync = await import('/src/sync.js');
  const regras = (await db.listar('config')).find((c) => c.id === 'regras') || { id: 'regras' };
  await db.salvar('config', { ...regras, id: 'regras', salao: 'Studio da Bia', endereco: 'Rua das Flores, 10', whatsapp: '11999990000', online: { ativo: true, inicio: '09:00', fim: '18:00', precos: { 'Esmaltação': 60 }, pix: { chave: 'pix@studio.com', nome: 'Studio da Bia', cidade: 'Santos', sinalPct: 25 } } });
  await db.salvar('clientes', { id: 'cli1', nome: 'Carla Devedora', telefone: '+5511987654321', token: 'tokencarlaaaa2345', origem: 'Instagram', cadastro: hoje, consentimento: { em: new Date().toISOString(), canal: 'salao' } });
  await db.salvar('clientes', { id: 'dup1', nome: 'Duda Teste', telefone: '+5511955554444', token: 'tokendudaaaaa2345', origem: 'Instagram', cadastro: hoje });
  await db.salvar('clientes', { id: 'dup2', nome: 'Duda T.', telefone: '(11) 95555-4444', token: 'tokendudabbbb2345', origem: 'Outro', cadastro: hoje });
  await db.salvar('atendimentos', { id: 'at1', clienteId: 'cli1', data: new Date(Date.now() - 9 * 86400000).toLocaleDateString('sv-SE'), servico: 'Esmaltação', valor: 70, pagamento: 'Fiado', criadoEm: Date.now() });
  await db.salvar('atendimentos', { id: 'at2', clienteId: 'cli1', data: hoje, servico: 'Esmaltação + Nail art', valor: 90, pagamento: 'Dinheiro', itens: [{ servico: 'Esmaltação', valor: 60 }, { servico: 'Nail art', valor: 30 }], criadoEm: Date.now() });
  await db.salvar('agendamentos', { id: 'ag1', clienteId: 'cli1', data: alvo, hora: '10:00', duracao: 60, servico: 'Esmaltação', status: 'Agendado', token: 'tokenhorarioaaaa', valor: 60 });
  await sync.sincronizar();
}, { alvo, hoje: iso(0) });

// 0) estorno de consumo de pacote pela interface da dona
await p.evaluate(async () => {
  const db = await import('/src/db.js');
  const sync = await import('/src/sync.js');
  const hoje = new Date().toLocaleDateString('sv-SE');
  await db.salvar('contratosPacote', {
    id: 'pac-estorno', clienteId: 'cli1', nome: 'Pacote de teste', total: 4, preco: 200,
    contratadoEm: '2026-12-01', validade: '2027-01-31', validadeEm: '2027-01-31',
  });
  await db.salvar('atendimentos', {
    id: 'at-estorno', clienteId: 'cli1', data: hoje, servico: 'Manicure pacote',
    valor: 50, pagamento: 'Pacote', pacoteId: 'pac-estorno', criadoEm: Date.now(),
  });
  await db.salvar('consumosPacote', {
    id: 'cons-estorno', clienteId: 'cli1', pacoteId: 'pac-estorno',
    atendimentoId: 'at-estorno', tipo: 'conclusao', data: hoje,
  });
  await sync.sincronizar();
});
await p.evaluate(() => (location.hash = '#/cliente/cli1'));
await p.waitForSelector('#pacotes-cliente');
await p.click('#pacotes-cliente >> text=Corrigir consumo');
await p.waitForSelector('dialog[open] textarea');
await p.fill('dialog[open] textarea', 'Consumo lançado incorretamente no histórico.');
p.once('dialog', (dialog) => dialog.accept());
await p.click('dialog[open] button[type=submit]');
await p.waitForSelector('#pacotes-cliente:has-text("Estornada")');
const estornoUi = await p.evaluate(async () => {
  const db = await import('/src/db.js');
  const dominio = await import('/src/domain/clientes.js');
  const [atendimentos, recebimentos, contratos, consumos, estornos] = await Promise.all([
    db.listar('atendimentos'), db.listar('recebimentos'), db.listar('contratosPacote'),
    db.listar('consumosPacote'), db.listar('estornosPacote'),
  ]);
  const pacote = contratos.find((x) => x.id === 'pac-estorno');
  return {
    estornoConfirmado: estornos.some((x) => x.consumoId === 'cons-estorno' && x.sujo === 0),
    saldo: dominio.saldoPacote(pacote, consumos, estornos),
    atendimentoPreservado: atendimentos.find((x) => x.id === 'at-estorno')?.valor === 50,
    recebimentos: recebimentos.length,
  };
});
assert.equal(estornoUi.estornoConfirmado, true);
assert.equal(estornoUi.saldo, 4);
assert.equal(estornoUi.atendimentoPreservado, true);
assert.equal(estornoUi.recebimentos, 0, 'estorno de sessão não cria nem altera recebimentos');

// Regressão P0: a venda nova cria contrato moderno vinculado ao pacote legado,
// evitando duas opções para a mesma compra na tela de atendimento.
await p.evaluate(() => (location.hash = '#/cliente/cli1'));
await p.waitForSelector('#btn-vender-pacote');
await p.click('#btn-vender-pacote');
await p.locator('dialog[open] input').nth(0).fill('Pacote regressão');
await p.locator('dialog[open] select').nth(0).selectOption('4');
await p.locator('dialog[open] input').nth(1).fill('200,00');
await p.locator('dialog[open] input').nth(2).fill('30');
await p.click('dialog[open] button[type=submit]');
await p.waitForTimeout(350);
const pacoteVendido = await p.evaluate(async () => {
  const db = await import('/src/db.js');
  const cliente = (await db.listar('clientes')).find((x) => x.id === 'cli1');
  const contrato = (await db.listar('contratosPacote')).find((x) => x.nome === 'Pacote regressão');
  return { legado: cliente.pacotes.find((x) => x.nome === 'Pacote regressão'), contrato };
});
assert.ok(pacoteVendido.legado && pacoteVendido.contrato, 'venda deve preservar os dois formatos durante a compatibilidade');
assert.equal(pacoteVendido.contrato.migradoDe, pacoteVendido.legado.id, 'contrato moderno deve identificar o pacote legado correspondente');
assert.equal(await p.evaluate(async () => {
  const db = await import('/src/db.js');
  const [clientes, contratos] = await Promise.all([db.listar('clientes'), db.listar('contratosPacote')]);
  const legado = clientes.find((c) => c.id === 'cli1').pacotes.find((x) => x.nome === 'Pacote regressão');
  return contratos.filter((x) => x.migradoDe === legado.id).length;
}), 1, 'carregamento não deve criar um segundo contrato para a mesma venda');
await p.evaluate(() => (location.hash = '#/atender'));
await p.waitForSelector('#cli');
await p.selectOption('#cli', 'cli1');
await p.selectOption('#pag', 'Pacote');
const opcoesPacote = p.locator('label:has-text("Qual pacote?") select option');
const nomesOpcoesPacote = await opcoesPacote.allTextContents();
assert.equal(nomesOpcoesPacote.filter((nome) => nome.includes('Pacote regressão')).length, 1, 'a compra nova deve aparecer uma única vez, sem duplicar a representação legada');

// A mesma garantia deve sobreviver à reconstrução do estado após recarregar o app.
// Aguarde o envio real ao servidor: o debounce de sincronização local é de 700 ms.
await p.evaluate(async () => { const sync = await import('/src/sync.js'); await sync.sincronizar(); });
const pendenciasVenda = await p.evaluate(async () => {
  const db = await import('/src/db.js');
  const [clientes, contratos] = await Promise.all([db.listar('clientes'), db.listar('contratosPacote')]);
  const legado = clientes.find((c) => c.id === 'cli1').pacotes.find((x) => x.nome === 'Pacote regressão');
  const contrato = contratos.find((x) => x.migradoDe === legado.id);
  return { clienteSujo: clientes.find((c) => c.id === 'cli1').sujo, contratoSujo: contrato.sujo };
});
assert.equal(pendenciasVenda.clienteSujo, 0, 'registro do cliente que contém o pacote legado deve ser confirmado pelo servidor antes do reload');
assert.equal(pendenciasVenda.contratoSujo, 0, 'contrato vinculado deve ser confirmado pelo servidor antes do reload');
await p.reload();
await p.waitForSelector('#cli');
await p.selectOption('#cli', 'cli1');
await p.selectOption('#pag', 'Pacote');
const opcoesAposReload = await p.locator('label:has-text("Qual pacote?") select option').allTextContents();
assert.equal(opcoesAposReload.filter((nome) => nome.includes('Pacote regressão')).length, 1, 'a compra deve continuar aparecendo uma única vez após recarregar os dados');


await p.evaluate(() => (location.hash = '#/caixa'));
await p.waitForSelector('#a-receber');
assert.match(await p.textContent('#a-receber'), /R\$\s?70,00/);
assert.match(await p.textContent('main, body'), /Dinheiro/);
await semRolagem(p, 'caixa');
await p.click('.btn-receber'); await p.selectOption('#rec-forma', 'PIX'); await p.click('#rec-ok');
await p.waitForTimeout(400);
assert.match(await p.textContent('#a-receber'), /Ninguém devendo/);

// Regressão P0: estorno de recebimento usa ID dentro do contrato do servidor (máx. 40).
await p.waitForSelector('#recebimentos-recentes');
await p.click('#recebimentos-recentes >> text=Estornar');
await p.waitForSelector('dialog[open] input');
await p.locator('dialog[open] input').nth(0).fill('70,00');
await p.locator('dialog[open] input').nth(1).fill('Teste de regressão do estorno de caixa.');
await p.click('dialog[open] button[type=submit]');
await p.waitForTimeout(350);
await p.evaluate(async () => { const sync = await import('/src/sync.js'); await sync.sincronizar(); });
const estornoCaixa = await p.evaluate(async () => {
  const db = await import('/src/db.js');
  const estornos = await db.listar('estornos');
  return estornos.find((x) => x.motivo === 'Teste de regressão do estorno de caixa.');
});
assert.ok(estornoCaixa, 'estorno de caixa deve ser persistido');
assert.ok(estornoCaixa.id.length <= 40, 'ID do estorno deve respeitar ID_OK do servidor');
assert.match(estornoCaixa.id, /^est-rec-[a-z2-9]{10}$/);

await p.fill('#cx-contado', '80,00');
assert.match(await p.textContent('#cx-diff'), /Faltando R\$\s?10,00/);
await p.screenshot({ path: join(fotos, 'caixa.png') });

// 2) link do horário (outra pessoa, sem login)
const pc = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(); vigiar(pc);
await pc.goto(base + '/m/tokenhorarioaaaa');
await pc.waitForSelector('#m-status');
assert.match(await pc.textContent('#m-status'), /Aguardando/);
await semRolagem(pc, 'm');
await pc.click('#m-confirmar'); await pc.waitForSelector('#m-msg:has-text("confirmada")');
assert.match(await pc.textContent('#m-status'), /Confirmado/);
assert.equal(await pc.locator('#m-solicitar-cancelar').count(), 1);
assert.equal(await pc.locator('#m-solicitar-remarcar').count(), 1);
assert.equal(await pc.locator('#m-cancelar').count(), 0);
await pc.screenshot({ path: join(fotos, 'm.png') });
await pc.goto(base + '/m/naoexistenaoexiste'); await pc.waitForSelector('text=Não encontramos');

// o app da dona vê apenas a confirmação feita pela cliente
await p.evaluate(async () => { const s = await import('/src/sync.js'); await s.sincronizar(); });
const ag = await p.evaluate(async () => (await (await import('/src/db.js')).listar('agendamentos')).find((a) => a.id === 'ag1'));
assert.equal(ag.status, 'Confirmado'); assert.equal(ag.confirmadoPor, 'cliente');

// 3) Pix na página pública de agendamento
const pp = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage(); vigiar(pp);
await pp.goto(base + '/agendar/studio-da-bia');
await pp.waitForSelector('#a-dia'); await semRolagem(pp, 'agendar');
assert.match(await pp.textContent('#a-hero'), /Rua das Flores/);
await pp.fill('#a-dia', alvo); await pp.dispatchEvent('#a-dia', 'change');
await pp.waitForSelector('#a-horas .chip'); await pp.click('#a-horas .chip');
await pp.fill('#a-nome', 'Joana Pix'); await pp.fill('#a-tel', '(11) 97777-6666'); await pp.check('#a-ok');
if (await pp.locator('#a-politica').count()) await pp.check('#a-politica');
await pp.click('#a-enviar'); await pp.waitForSelector('#a-pix');
assert.match(await pp.textContent('#a-pix'), /R\$\s?15,00/);
assert.ok(await pp.locator('#a-pix svg').count() > 0, 'QR do Pix');
await pp.screenshot({ path: join(fotos, 'pix.png') });

// 4) importar contatos (.vcf) sem duplicar e sem autorização de mensagens
writeFileSync(join(fotos, 'contatos.vcf'), 'BEGIN:VCARD\nFN:Carla Devedora\nTEL:11 98765-4321\nEND:VCARD\nBEGIN:VCARD\nFN:Nova Cliente\nTEL:11 90000-1111\nEND:VCARD\n');
await p.evaluate(() => (location.hash = '#/clientes')); await p.waitForSelector('#btn-importar');
await p.click('#btn-importar'); await p.setInputFiles('#imp-arquivo', join(fotos, 'contatos.vcf'));
await p.waitForSelector('#imp-ok');
assert.match(await p.textContent('#imp-area'), /1 novas de 2/);
await p.click('#imp-ok'); await p.waitForTimeout(500);
const nova = await p.evaluate(async () => (await (await import('/src/db.js')).listar('clientes')).find((c) => c.nome === 'Nova Cliente'));
assert.equal(nova.importada, true); assert.equal(nova.consentimento, undefined);
await p.evaluate((id) => (location.hash = `#/cliente/${id}`), nova.id); await p.waitForSelector('#aviso-importada');
await p.click('#btn-autorizou'); await p.waitForTimeout(400);
assert.equal(await p.locator('#aviso-importada').count(), 0);

// 5) duplicadas
await p.evaluate(() => (location.hash = '#/clientes')); await p.waitForSelector('#btn-duplicadas');
await p.click('#btn-duplicadas'); await p.waitForSelector('.btn-manter');
p.once('dialog', (d) => d.accept());
await p.click('.btn-manter'); await p.waitForTimeout(600);
const restam = await p.evaluate(async () => (await (await import('/src/db.js')).listar('clientes')).filter((c) => /^Duda/.test(c.nome)).length);
assert.equal(restam, 1);

// 6) relatório (cancelamentos, retenção), bloqueio, venda de produto, cor do painel
await p.evaluate(() => (location.hash = '#/relatorio')); await p.waitForSelector('#rel-retencao');
assert.match(await p.textContent('.relatorio'), /Cancelamentos por mês/); await semRolagem(p, 'relatorio');
await p.evaluate(() => (location.hash = '#/cliente/cli1')); await p.waitForSelector('text=Carla Devedora');
await p.evaluate(async () => { const db = await import('/src/db.js'); for (const i of [1, 2, 3]) await db.salvar('agendamentos', { id: `f${i}`, clienteId: 'cli1', data: '2026-11-0' + i, hora: '10:00', duracao: 60, servico: 'Esmaltação', status: 'Faltou' }); });
await p.reload();
await p.waitForSelector('#btn-bloqueio'); await p.click('#btn-bloqueio'); await p.waitForSelector('#bloco-bloqueio:has-text("Bloqueada")');
await p.evaluate(async () => { const db = await import('/src/db.js'); await db.salvar('produtos', { id: 'prod1', nome: 'Esmalte Rosa', unidade: 'un', custo: 6, minimo: 1, qtd: 5, preco: 20, contadoEm: Date.now() - 1000 }); location.hash = '#/estoque'; });
await p.reload();
await p.waitForSelector('text=Esmalte Rosa'); await p.click('text=Esmalte Rosa'); await p.click('dialog[open] >> text=Vender');
await p.waitForSelector('dialog[open] button[type=submit]');
const campos2 = p.locator('dialog[open] input[type=text], dialog[open] input:not([type])');
await campos2.nth(0).fill('2'); await campos2.nth(1).fill('40,00');
await p.click('dialog[open] button[type=submit]'); await p.waitForSelector('#ultimas-vendas');
const est = await p.evaluate(async () => { const m = await import('/src/domain.js'); const db = await import('/src/db.js'); const [pr] = await db.listar('produtos'); return m.estoqueAtual(pr, await db.listar('atendimentos'), await db.listar('vendas')); });
assert.equal(est, 3);
await p.evaluate(() => (location.hash = '#/caixa')); await p.waitForSelector('#cx-data');
assert.match(await p.textContent('.coluna'), /Entradas: R\$\s?200,00/);
await p.click('.aba-menu'); await p.waitForSelector('#opcoes-cor');
await p.click('#opcoes-cor >> text=Rosa'); assert.equal(await p.evaluate(() => document.documentElement.dataset.cor), 'rosa');

assert.deepEqual(erros, [], 'erros de console: ' + erros.join(' | '));
await browser.close(); srv.close();
console.log('E2E2 OK');
