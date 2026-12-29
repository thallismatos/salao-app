import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { criarServidor } from '../server/server.js';
import { pacoteExpirado } from '../server/store.js';
import { lerConfiguracao } from '../server/config.js';
import { montarPacoteDadosCliente } from '../public/src/exportacao-cliente.js';
import { aceitaMensagens, motivoSemMensagem, caixaDoDia, aReceber, valorLiquido } from '../public/src/domain.js';

async function subir(opcoes = {}) {
  const srv = criarServidor({ dadosDir: ':memory:', limites: false, silencioso: true, ...opcoes });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const chamar = async (metodo, caminho, corpo, token, cab = {}) => {
    const r = await fetch(base + caminho, { method: metodo, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...cab }, body: corpo ? JSON.stringify(corpo) : undefined });
    let dados = null; try { dados = await r.json(); } catch { /* sem corpo */ }
    return { status: r.status, dados, headers: r.headers };
  };
  return { srv, chamar, fechar: () => new Promise((ok) => srv.close(ok)) };
}
const conta = async (c, email = 'a@exemplo.com') => (await c.chamar('POST', '/api/cadastro', { email, senha: 'senha-segura-1', salao: `Salão ${email}`, aceite: true })).dados.token;
const sync = (c, token, mudancas) => c.chamar('POST', '/api/sync', { desde: 0, mudancas }, token);
const TOKEN = 'abcdefghijklmnopqrstuvwxyz234567';
const clienteComToken = (extra = {}, atualizado = Date.now()) => ({ tipo: 'clientes', id: 'c1', atualizado, apagado: false, dados: { id: 'c1', nome: 'Ana Souza', telefone: '(11) 91111-0001', token: TOKEN, ...extra } });

/* ---------- consentimento ---------- */
test('mensagens: só com autorização registrada e não revogada (cadastro manual sem marcar também não conta)', () => {
  const ok = { em: '2026-12-01', canal: 'salao' };
  assert.equal(aceitaMensagens({ nome: 'A', consentimento: ok }), true);
  assert.equal(aceitaMensagens({ nome: 'B' }), false, 'sem registro de autorização');
  assert.equal(aceitaMensagens({ nome: 'C', importada: true }), false);
  assert.equal(aceitaMensagens({ nome: 'D', consentimento: { ...ok, revogadoEm: '2026-12-02' } }), false);
  assert.equal(aceitaMensagens(null), false);
  assert.equal(motivoSemMensagem({ consentimento: ok }), '');
  assert.match(motivoSemMensagem({ nome: 'B' }), /Sem autorização/);
  assert.match(motivoSemMensagem({ consentimento: { ...ok, revogadoEm: 'x' } }), /Pediu para não receber/);
});

/* ---------- caixa com gift card ---------- */
const D = '2026-12-18';
test('pacote: validade em data civil respeita o fuso do salão até o fim do dia', () => {
  assert.equal(pacoteExpirado('2026-12-28', 'America/Sao_Paulo', new Date('2026-12-29T02:00:00.000Z')), false);
  assert.equal(pacoteExpirado('2026-12-28', 'America/Sao_Paulo', new Date('2026-12-29T03:00:00.000Z')), true);
  assert.equal(pacoteExpirado('2026-12-28', 'Pacific/Honolulu', new Date('2026-12-29T05:00:00.000Z')), false);
  assert.equal(pacoteExpirado('2026-12-28T23:59:59-03:00', 'America/Sao_Paulo', new Date('2026-12-29T02:59:59.000Z')), false);
  assert.equal(pacoteExpirado('2026-12-28T23:59:59-03:00', 'America/Sao_Paulo', new Date('2026-12-29T03:00:00.000Z')), true);
});
test('caixa: gift card cobre só parte, o restante entra pela forma escolhida', () => {
  const a = { data: D, valor: 100, pagamento: 'Gift card', giftValor: 40, pagamentoRestante: 'PIX' };
  const cx = caixaDoDia(D, [a]);
  assert.deepEqual(cx.entradas, { PIX: 60 });
  assert.equal(cx.total, 60);
  assert.equal(cx.semEntrada, 40);
  assert.equal(cx.restanteSemForma, 0);
  assert.equal(caixaDoDia(D, [{ ...a, pagamentoRestante: 'Dinheiro' }]).dinheiroEsperado, 60);
});
test('caixa: registro antigo sem forma do restante aparece como pendência, sem chutar PIX', () => {
  const cx = caixaDoDia(D, [{ data: D, valor: 100, pagamento: 'Gift card', giftValor: 40 }]);
  assert.equal(cx.total, 0);
  assert.equal(cx.restanteSemForma, 60);
  assert.equal(cx.semEntrada, 40);
});
test('caixa: gift card que cobre tudo e pacote não geram entrada', () => {
  const cx = caixaDoDia(D, [{ data: D, valor: 100, pagamento: 'Gift card', giftValor: 100 }, { data: D, valor: 80, pagamento: 'Pacote' }]);
  assert.equal(cx.total, 0);
  assert.equal(cx.semEntrada, 180);
  assert.equal(cx.restanteSemForma, 0);
});
test('caixa: restante no fiado vira conta a receber e entra no dia em que for recebido', () => {
  const a = { id: 'a1', data: D, valor: 100, pagamento: 'Gift card', giftValor: 40, pagamentoRestante: 'Fiado' };
  const cx = caixaDoDia(D, [a]);
  assert.equal(cx.total, 0);
  assert.equal(cx.fiadoDoDia, 60);
  assert.equal(cx.semEntrada, 40);
  assert.deepEqual(aReceber([a]).map((x) => valorLiquido(x)), [60]);
  const pago = { ...a, recebidoEm: '2026-12-20', recebidoForma: 'Dinheiro' };
  assert.deepEqual(aReceber([pago]), []);
  assert.deepEqual(caixaDoDia('2026-12-20', [pago]).entradas, { Dinheiro: 60 });
  assert.equal(caixaDoDia(D, [pago]).fiadoDoDia, 0);
});
test('caixa: sinal com recebimento no ledger não é contado duas vezes', () => {
  const ag = { id: 'ag-sinal', sinal: 50, sinalRecebidoEm: new Date(`${D}T12:00:00`).getTime() };
  const recebimento = { id: 'rec-sinal', agendamentoId: ag.id, valor: 50, metodo: 'PIX', data: D };
  assert.deepEqual(caixaDoDia(D, [], [], [ag], [], [], [recebimento]).entradas, { PIX: 50 });
  const estorno = { id: 'est-sinal', recebimentoId: recebimento.id, agendamentoId: ag.id, valor: 50, metodo: 'PIX', data: D };
  assert.deepEqual(caixaDoDia(D, [], [], [ag], [], [], [recebimento], [estorno]).entradas, { PIX: 0 });
});
test('caixa: crédito + gift card + sinal abatem do que falta cobrar', () => {
  const a = { data: D, valor: 100, pagamento: 'Gift card', giftValor: 30, creditoUsado: 20, sinalAbatido: 10, pagamentoRestante: 'Débito' };
  assert.deepEqual(caixaDoDia(D, [a]).entradas, { Débito: 40 });
});
test('caixa: venda de gift card entra pela forma de pagamento; vendas antigas sem forma não mudam o caixa passado', () => {
  const cx = caixaDoDia(D, [], [], [], [], [{ id: 'g1', valor: 150, criadoEm: D, pagamento: 'PIX' }, { id: 'g2', valor: 99, criadoEm: D }, { id: 'g3', valor: 70, criadoEm: '2026-12-01', pagamento: 'PIX' }]);
  assert.deepEqual(cx.entradas, { PIX: 150 });
  assert.equal(cx.total, 150);
});

/* ---------- integridade financeira do atendimento ---------- */
test('servidor: não permite alterar ou excluir atendimento com recebimentos já registrados', async () => {
  const c = await subir();
  const tk = await conta(c);
  const agora = Date.now();
  const atendimento = { tipo: 'atendimentos', id: 'at-fin-1', atualizado: agora, apagado: false, dados: { id: 'at-fin-1', data: D, servico: 'Manicure', valor: 100, pagamento: 'PIX' } };
  const recebimento = { tipo: 'recebimentos', id: 'rec-fin-1', atualizado: agora + 1, apagado: false, dados: { id: 'rec-fin-1', atendimentoId: 'at-fin-1', valor: 100, metodo: 'PIX', data: D } };
  const criado = await sync(c, tk, [atendimento, recebimento]);
  assert.equal(criado.status, 200, JSON.stringify(criado.dados));
  const reduzido = await sync(c, tk, [{ ...atendimento, atualizado: agora + 2, dados: { ...atendimento.dados, valor: 50 } }]);
  assert.notEqual(reduzido.status, 200);
  assert.match(reduzido.dados?.erro || '', /não permite alterar os dados do serviço/);
  const excluido = await sync(c, tk, [{ ...atendimento, atualizado: agora + 3, apagado: true, dados: { id: 'at-fin-1' } }]);
  assert.notEqual(excluido.status, 200);
  assert.match(excluido.dados?.erro || '', /não pode ser excluído/);
  await c.fechar();
});

/* ---------- servidor: revogação com data no futuro ---------- */
test('revogação da cliente persiste mesmo com data futura e o link não pode reativá-la', async () => {
  const c = await subir();
  const tk = await conta(c);
  const futuro = Date.now() + 5 * 86_400_000; // relógio adiantado em um aparelho
  await sync(c, tk, [clienteComToken({ consentimento: { em: 'x', canal: 'salao' } }, futuro)]);
  const parar = await c.chamar('POST', `/api/publico/parar/${TOKEN}`, {});
  assert.equal(parar.status, 200);
  assert.equal(parar.dados.mensagensAtivas, false);
  const guardado = (await sync(c, tk, [])).dados.mudancas.find((m) => m.id === 'c1');
  assert.ok(guardado.dados.consentimento.revogadoEm, 'a revogação precisa estar gravada no servidor');
  assert.equal((await c.chamar('GET', `/api/publico/cartao/${TOKEN}`)).dados.mensagensAtivas, false);
  // e o aparelho do salão, ainda com a versão antiga, não desfaz a revogação ao sincronizar
  await sync(c, tk, [clienteComToken({ consentimento: { em: 'x', canal: 'salao' }, nome: 'Ana editada' }, futuro + 1000)]);
  const depois = (await sync(c, tk, [])).dados.mudancas.find((m) => m.id === 'c1');
  assert.ok(depois.dados.consentimento.revogadoEm);
  assert.equal(depois.dados.nome, 'Ana editada');
  // O link compartilhável pode revogar, mas não pode conceder novo consentimento.
  const voltar = await c.chamar('POST', `/api/publico/parar/${TOKEN}`, { voltar: true });
  assert.equal(voltar.status, 403);
  assert.equal((await c.chamar('GET', `/api/publico/cartao/${TOKEN}`)).dados.mensagensAtivas, false);
  await c.fechar();
});
test('cartão da cliente sem autorização registrada mostra mensagens desativadas', async () => {
  const c = await subir();
  const tk = await conta(c);
  await sync(c, tk, [clienteComToken()]);
  assert.equal((await c.chamar('GET', `/api/publico/cartao/${TOKEN}`)).dados.mensagensAtivas, false);
  await c.fechar();
});

/* ---------- servidor: token com hash ---------- */
test('token dos links públicos fica só como hash no banco, mesmo com criptografia ligada, e os links seguem funcionando', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'salao-'));
  const chave = 'a1'.repeat(32);
  let c = await subir({ dadosDir: dir, chave });
  const tk = await conta(c);
  await sync(c, tk, [clienteComToken({ consentimento: { em: 'x', canal: 'salao' } })]);
  assert.equal((await c.chamar('GET', `/api/publico/cartao/${TOKEN}`)).status, 200);
  await c.fechar();
  let raw = new DatabaseSync(join(dir, 'salao.db'));
  let linha = raw.prepare("SELECT dados, token FROM registros WHERE id = 'c1'").get();
  assert.notEqual(linha.token, TOKEN);
  assert.ok(linha.token.startsWith('h1:') && !linha.token.includes(TOKEN));
  assert.ok(!linha.dados.includes('Ana'), 'dados continuam cifrados');
  // simula um banco antigo: token em texto puro
  raw.prepare("UPDATE registros SET token = ? WHERE id = 'c1'").run(TOKEN);
  raw.close();
  c = await subir({ dadosDir: dir, chave });
  assert.equal((await c.chamar('GET', `/api/publico/cartao/${TOKEN}`)).status, 200, 'migração converte o token antigo');
  await c.fechar();
  raw = new DatabaseSync(join(dir, 'salao.db'));
  linha = raw.prepare("SELECT token FROM registros WHERE id = 'c1'").get();
  raw.close();
  assert.ok(linha.token.startsWith('h1:') && linha.token !== TOKEN);
});

/* ---------- configuração de produção ---------- */
test('configuração: valores inválidos são recusados com mensagem clara', () => {
  assert.deepEqual(lerConfiguracao({}).erros, []);
  const boa = lerConfiguracao({ SALAO_CHAVE: 'ab'.repeat(32), FORCE_HTTPS: 'true', TRUST_PROXY: '1' });
  assert.deepEqual([boa.forcarHttps, boa.confiarProxy, boa.erros.length], [true, 1, 0]);
  assert.equal(lerConfiguracao({ FORCE_HTTPS: '1' }).forcarHttps, true);
  assert.equal(lerConfiguracao({ FORCE_HTTPS: 'false' }).forcarHttps, false);
  assert.match(lerConfiguracao({ FORCE_HTTPS: 'talvez' }).erros[0], /FORCE_HTTPS/);
  assert.match(lerConfiguracao({ TRUST_PROXY: 'banana' }).erros[0], /TRUST_PROXY/);
  assert.match(lerConfiguracao({ TRUST_PROXY: '-1' }).erros[0], /TRUST_PROXY/);
  assert.match(lerConfiguracao({ SALAO_CHAVE: 'z'.repeat(40) }).erros[0], /SALAO_CHAVE/);
  assert.match(lerConfiguracao({ SALAO_CHAVE: 'abc' }).erros[0], /64 caracteres/);
});
test('o servidor não inicia com configuração inválida', () => {
  const antes = { ...process.env };
  try {
    process.env.TRUST_PROXY = 'banana';
    assert.throws(() => criarServidor({ dadosDir: ':memory:', silencioso: true }), /Configuração inválida[\s\S]*TRUST_PROXY/);
    delete process.env.TRUST_PROXY;
    process.env.SALAO_CHAVE = 'curta';
    assert.throws(() => criarServidor({ dadosDir: ':memory:', silencioso: true }), /SALAO_CHAVE/);
  } finally {
    for (const k of ['TRUST_PROXY', 'SALAO_CHAVE']) { if (antes[k] === undefined) delete process.env[k]; else process.env[k] = antes[k]; }
  }
});
test('verificar-config reprova valores inválidos (código 1) e aprova configuração correta (código 0)', () => {
  const rodar = (env) => spawnSync(process.execPath, ['--no-warnings', 'scripts/admin.mjs', 'verificar-config'], { env: { PATH: process.env.PATH, DATA_DIR: mkdtempSync(join(tmpdir(), 'salao-')), ...env }, encoding: 'utf8', cwd: fileURLToPath(new URL('..', import.meta.url)) });
  const base = { EMPRESA_NOME: 'Studio', CONTATO_EMAIL: 'a@b.co', BACKUP_DIR: tmpdir() };
  const ruim = rodar({ ...base, SALAO_CHAVE: 'z'.repeat(40), FORCE_HTTPS: 'sim', TRUST_PROXY: 'banana' });
  assert.equal(ruim.status, 1, ruim.stdout);
  assert.match(ruim.stdout, /Valor inválido.*SALAO_CHAVE/);
  assert.match(ruim.stdout, /Valor inválido.*FORCE_HTTPS/);
  assert.match(ruim.stdout, /Valor inválido.*TRUST_PROXY/);
  const bom = rodar({ ...base, SALAO_CHAVE: 'ab'.repeat(32), FORCE_HTTPS: 'true', TRUST_PROXY: '1' });
  assert.equal(bom.status, 0, bom.stdout);
});

/* ---------- teto de memória do controle de requisições ---------- */
test('o controle de requisições por IP tem teto de memória', async () => {
  const c = await subir({ limites: true, confiarProxy: 1, tetoContadores: 30 });
  for (let i = 0; i < 200; i++) await c.chamar('GET', '/api/publico/cartao/abcdefghij', null, null, { 'x-forwarded-for': `10.1.${Math.floor(i / 200)}.${i}` });
  assert.ok(c.srv.contadores.size <= 30, `contadores: ${c.srv.contadores.size}`);
  assert.ok(c.srv.contadores.size > 0);
  await c.fechar();
});

/* ---------- exportação dos dados da cliente ---------- */
test('token compartilhável não autoriza exportar dados pessoais nem fotografias', async () => {
  const c = await subir();
  const tk = await conta(c);
  const img = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
  await sync(c, tk, [clienteComToken({ consentimento: { em: 'x', canal: 'salao' } }), { tipo: 'fotos', id: 'f1', atualizado: Date.now(), apagado: false, dados: { id: 'f1', clienteId: 'c1', data: '2026-12-10', legenda: 'Antes', img } }]);
  assert.equal((await c.chamar('GET', `/api/publico/meus-dados/${TOKEN}`)).status, 403);
  // Resposta uniforme: não revela se outro token sintaticamente válido existe.
  assert.equal((await c.chamar('GET', '/api/publico/meus-dados/tokeninexistente2')).status, 403);
  assert.equal((await c.chamar('GET', '/api/publico/meus-dados/invalido')).status, 404);
  await c.fechar();
});

test('pacote de exportação inclui dados da ficha e fotos, mas remove credenciais e IDs internos', () => {
  const img = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
  const pacote = montarPacoteDadosCliente({
    cliente: {
      id: 'cliente-interno-1', token: 'token-secreto', ref: 'ref-secreta',
      indicadaPor: 'outra-cliente-id', pedidos: [{ id: 'pedido-interno' }],
      nome: 'Ana Souza', telefone: '+5511999990000', obs: 'Preferência por nude',
      pref: { cor: 'nude' }, cuidados: 'Alergia a acrílico',
      cuidadosAutorizadoEm: '2026-12-15T10:00:00.000Z',
      consentimento: { em: '2026-12-01', canal: 'salao' },
    },
    atendimentos: [{ clienteId: 'cliente-interno-1', data: '2026-12-10', servico: 'Manicure', valor: 42, pagamento: 'PIX', comentario: 'Formato quadrado' }],
    agendamentos: [{ clienteId: 'cliente-interno-1', data: '2026-12-20', hora: '10:00', servico: 'Pedicure', status: 'Concluído', token: 'token-horario' }],
    fotos: [{ id: 'foto-interna', clienteId: 'cliente-interno-1', data: '2026-12-10', legenda: 'Antes', img }],
    contratosPacote: [{ id: 'contrato-interno', clienteId: 'cliente-interno-1', nome: 'Manutenção', total: 4, preco: 200 }],
    consumosPacote: [{ id: 'consumo-interno', clienteId: 'cliente-interno-1', pacoteId: 'contrato-interno', atendimentoId: 'atendimento-interno', data: '2026-12-10', tipo: 'conclusao' }],
    intencoesRenovacao: [{ id: 'renovacao-interna', clienteId: 'cliente-interno-1', pacoteId: 'contrato-interno', estado: 'vai_renovar', registradoEm: '2026-12-10' }],
  });
  assert.equal(pacote.cliente.nome, 'Ana Souza');
  assert.equal(pacote.cliente.cuidados, 'Alergia a acrílico');
  assert.deepEqual(pacote.cliente.pref, { cor: 'nude' });
  assert.equal(pacote.atendimentos.length, 1);
  assert.equal(pacote.agendamentos.length, 1);
  assert.deepEqual(pacote.fotos, [{ data: '2026-12-10', legenda: 'Antes', imagem: img }]);
  assert.deepEqual(pacote.contratos_pacote, [{ nome: 'Manutenção', total: 4, preco: 200 }]);
  assert.deepEqual(pacote.consumos_pacote, [{ data: '2026-12-10', tipo: 'conclusao' }]);
  assert.deepEqual(pacote.intencoes_renovacao, [{ estado: 'vai_renovar', registradoEm: '2026-12-10' }]);
  const texto = JSON.stringify(pacote);
  for (const segredo of ['token-secreto', 'ref-secreta', 'cliente-interno-1', 'outra-cliente-id', 'pedido-interno', 'token-horario', 'foto-interna', 'contrato-interno', 'consumo-interno', 'atendimento-interno', 'renovacao-interna']) {
    assert.ok(!texto.includes(segredo), `não deve exportar ${segredo}`);
  }
});
