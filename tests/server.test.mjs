import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarServidor } from '../server/server.js';

let srv, base;
const chamar = async (metodo, caminho, corpo, token) => {
  const r = await fetch(base + caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  let dados = null;
  try { dados = await r.json(); } catch { /* sem corpo */ }
  return { status: r.status, dados, headers: r.headers };
};
const reg = (tipo, id, dados, atualizado = Date.now(), apagado = false) => ({ tipo, id, dados: { id, ...dados }, atualizado, apagado });

before(async () => {
  srv = criarServidor({ dadosDir: ':memory:', limites: false, silencioso: true });
  await new Promise((ok) => srv.listen(0, ok));
  base = `http://localhost:${srv.address().port}`;
});
after(() => new Promise((ok) => srv.close(ok)));

let tokenA, slugA;

test('cadastro valida e cria conta', async () => {
  assert.equal((await chamar('POST', '/api/cadastro', { email: 'x', senha: '12345678', salao: 'Studio', aceite: true })).status, 400);
  assert.equal((await chamar('POST', '/api/cadastro', { email: 'a@b.com', senha: 'curta', salao: 'Studio', aceite: true })).status, 400);
  const r = await chamar('POST', '/api/cadastro', { email: 'Bia@Exemplo.com', senha: 'senha-segura-1', salao: 'Studio da Bia', aceite: true });
  assert.equal(r.status, 201);
  tokenA = r.dados.token;
  slugA = r.dados.usuario.slug;
  assert.equal(slugA, 'studio-da-bia');
  assert.equal(r.dados.usuario.email, 'bia@exemplo.com');
  assert.equal((await chamar('POST', '/api/cadastro', { email: 'bia@exemplo.com', senha: 'outra-senha-1', salao: 'Outro', aceite: true })).status, 409);
  const segundo = await chamar('POST', '/api/cadastro', { email: 'c@exemplo.com', senha: 'senha-segura-2', salao: 'Studio da Bia', aceite: true });
  assert.notEqual(segundo.dados.usuario.slug, 'studio-da-bia', 'slug repetido ganha sufixo');
});

test('login, sessão e sair', async () => {
  assert.equal((await chamar('POST', '/api/entrar', { email: 'bia@exemplo.com', senha: 'errada-errada' })).status, 401);
  assert.equal((await chamar('POST', '/api/entrar', { email: 'ninguem@exemplo.com', senha: 'qualquer-coisa' })).status, 401);
  const ok = await chamar('POST', '/api/entrar', { email: 'bia@exemplo.com', senha: 'senha-segura-1' });
  assert.equal(ok.status, 200);
  assert.equal((await chamar('GET', '/api/eu', null, ok.dados.token)).dados.salao, 'Studio da Bia');
  assert.equal((await chamar('GET', '/api/eu')).status, 401);
  assert.equal((await chamar('GET', '/api/eu', null, 'token-falso')).status, 401);
  await chamar('POST', '/api/sair', null, ok.dados.token);
  assert.equal((await chamar('GET', '/api/eu', null, ok.dados.token)).status, 401);
});

test('sincronização: envia, recebe e o mais novo vence', async () => {
  const t0 = 1_700_000_000_000;
  let r = await chamar('POST', '/api/sync', { desde: 0, mudancas: [reg('clientes', 'c1', { nome: 'Ana', token: 'abcdefghjk' }, t0)] }, tokenA);
  assert.equal(r.status, 200);
  assert.equal(r.dados.aceitos, 1);
  assert.equal(r.dados.mudancas.length, 1);
  const rev1 = r.dados.rev;

  // edição mais antiga é ignorada; mais nova é aceita
  r = await chamar('POST', '/api/sync', { desde: rev1, mudancas: [reg('clientes', 'c1', { nome: 'Velho' }, t0 - 5)] }, tokenA);
  assert.equal(r.dados.aceitos, 0);
  assert.equal(r.dados.mudancas.length, 0);
  r = await chamar('POST', '/api/sync', { desde: rev1, mudancas: [reg('clientes', 'c1', { nome: 'Ana Lu', token: 'abcdefghjk' }, t0 + 5)] }, tokenA);
  assert.equal(r.dados.aceitos, 1);
  assert.equal(r.dados.mudancas[0].dados.nome, 'Ana Lu');

  // outro aparelho começa do zero e recebe tudo
  r = await chamar('POST', '/api/sync', { desde: 0, mudancas: [] }, tokenA);
  assert.equal(r.dados.mudancas.length, 1);

  // apagar vira marca de exclusão que também sincroniza
  r = await chamar('POST', '/api/sync', { desde: r.dados.rev, mudancas: [reg('clientes', 'c1', { nome: 'Ana Lu' }, t0 + 9, true)] }, tokenA);
  assert.equal(r.dados.mudancas[0].apagado, true);
});

test('sincronização recusa dados ruins e isola contas', async () => {
  const mal = async (m) => (await chamar('POST', '/api/sync', { desde: 0, mudancas: [m] }, tokenA)).status;
  assert.equal(await mal(reg('hackers', 'x', {})), 400);
  assert.equal(await mal(reg('clientes', '../etc', {})), 400);
  assert.equal(await mal(reg('config', 'outra', {})), 400);
  assert.equal(await mal({ tipo: 'clientes', id: 'z', dados: [], atualizado: 5 }), 400);
  assert.equal(await mal(reg('clientes', 'grande', { texto: 'x'.repeat(30_000) })), 400);
  assert.equal((await chamar('POST', '/api/sync', { desde: 'x', mudancas: [] }, tokenA)).status, 400);
  assert.equal((await chamar('POST', '/api/sync', { desde: 0, mudancas: Array.from({ length: 501 }, (_, i) => reg('gastos', `g${i}`, {})) }, tokenA)).status, 400);

  const outra = await chamar('POST', '/api/cadastro', { email: 'outra@exemplo.com', senha: 'senha-segura-3', salao: 'Outro Studio', aceite: true });
  const r = await chamar('POST', '/api/sync', { desde: 0, mudancas: [] }, outra.dados.token);
  assert.equal(r.dados.mudancas.length, 0, 'uma conta nunca vê dados da outra');
});

test('cartão público mostra só o necessário e o QR do salão cria clientes', async () => {
  const t = Date.now() + 1000;
  await chamar('POST', '/api/sync', {
    desde: 0,
    mudancas: [
      reg('config', 'regras', { salao: 'Studio da Bia', whatsapp: '(11) 90000-1111', visitasPremio: 3, premio: 'nail art grátis' }, t),
      reg('clientes', 'p1', { nome: 'Paula Reis', telefone: '(11) 95555-4444', token: 'tokenpaula2345', ref: 'refpau' }, t),
      reg('atendimentos', 'a1', { clienteId: 'p1', data: '2026-12-01', servico: 'Esmaltação', valor: 45, pagamento: 'PIX' }, t),
      reg('atendimentos', 'a2', { clienteId: 'p1', data: '2026-12-08', servico: 'Manutenção', valor: 80, pagamento: 'PIX' }, t),
    ],
  }, tokenA);

  const r = await chamar('GET', '/api/publico/cartao/tokenpaula2345');
  assert.equal(r.status, 200);
  assert.equal(r.dados.nome, 'Paula');
  assert.equal(r.dados.carimbos, 2);
  assert.equal(r.dados.faltam, 1);
  assert.equal(r.dados.whatsapp, '5511900001111');
  const texto = JSON.stringify(r.dados);
  for (const segredo of ['95555', 'tokenpaula', 'Reis', '"valor"']) assert.ok(!texto.includes(segredo), `vazou ${segredo}`);
  assert.equal((await chamar('GET', '/api/publico/cartao/naoexiste123')).status, 404);
  assert.equal((await chamar('GET', '/api/publico/cartao/..%2F..')).status, 404);

  assert.equal((await chamar('GET', `/api/publico/salao/${slugA}`)).dados.visitasPremio, 3);
  assert.equal((await chamar('GET', '/api/publico/salao/nao-existe')).status, 404);

  // cadastro pelo QR do salão
  const entrar = (corpo) => chamar('POST', `/api/publico/entrar/${slugA}`, corpo);
  assert.equal((await entrar({ nome: 'Maria', telefone: '123', consentimento: true })).status, 400);
  assert.equal((await entrar({ nome: 'Maria', telefone: '(11) 96666-7777', consentimento: false })).status, 400);
  const nova = await entrar({ nome: 'Maria Souza', telefone: '(11) 96666-7777', consentimento: true, ref: 'refpau' });
  assert.equal(nova.status, 201);
  assert.match(nova.dados.token, /^[a-z2-9]{16}$/);
  // telefone repetido não devolve o cartão de ninguém
  const repetida = await entrar({ nome: 'Outra', telefone: '11 96666 7777', consentimento: true });
  assert.deepEqual(repetida.dados, { jaTem: true });
  // e o dono do salão recebe a cliente pelo sync, com a indicação registrada
  const sync = await chamar('POST', '/api/sync', { desde: 0, mudancas: [] }, tokenA);
  const maria = sync.dados.mudancas.find((m) => m.tipo === 'clientes' && m.dados.nome === 'Maria Souza');
  assert.equal(maria.dados.indicadaPor, 'p1');
  assert.equal(maria.dados.origem, 'Indicação');
  assert.equal(maria.dados.consentimento.canal, 'qr-salao');
  assert.equal((await chamar('GET', `/api/publico/cartao/${nova.dados.token}`)).dados.nome, 'Maria');
});

test('limite de tentativas de login', async () => {
  const s2 = criarServidor({ dadosDir: ':memory:', limites: true });
  await new Promise((ok) => s2.listen(0, ok));
  const url = `http://localhost:${s2.address().port}/api/entrar`;
  let ultimo;
  for (let i = 0; i < 12; i++) ultimo = (await fetch(url, { method: 'POST', body: JSON.stringify({ email: 'a@b.com', senha: 'xxxxxxxxx' }) })).status;
  assert.equal(ultimo, 429);
  await new Promise((ok) => s2.close(ok));
});

test('arquivos estáticos, rotas públicas e proteção contra caminhos', async () => {
  for (const [rota, tipo] of [['/', 'text/html'], ['/c/abcdefghij', 'text/html'], ['/entrar/studio', 'text/html'], ['/src/domain.js', 'text/javascript'], ['/manifest.webmanifest', 'application/manifest+json']]) {
    const r = await fetch(base + rota);
    assert.equal(r.status, 200, rota);
    assert.match(r.headers.get('content-type'), new RegExp(tipo.replace('+', '\\+')), rota);
  }
  const r = await fetch(base + '/');
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  for (const ruim of ['/..%2Fserver%2Fserver.js', '/%2e%2e/package.json', '/nao-existe.js']) assert.equal((await fetch(base + ruim)).status, 404, ruim);
  assert.equal((await fetch(base + '/data/salao.db')).status, 404);
});

test('recuperação de senha, troca de senha e sair de todos os aparelhos', async () => {
  const c = await chamar('POST', '/api/cadastro', { email: 'rec@exemplo.com', senha: 'senha-antiga-1', salao: 'Studio Rec', aceite: true });
  assert.equal(c.status, 201);
  const codigo = c.dados.codigoRecuperacao;
  assert.match(codigo, /^[A-Z0-9]{5}(-[A-Z0-9]{5}){3}$/);
  const t1 = c.dados.token;
  const t2 = (await chamar('POST', '/api/entrar', { email: 'rec@exemplo.com', senha: 'senha-antiga-1' })).dados.token;

  // código errado e e-mail inexistente dão a mesma resposta
  const e1 = await chamar('POST', '/api/recuperar', { email: 'rec@exemplo.com', codigo: 'AAAAA-BBBBB-CCCCC-DDDDD', novaSenha: 'senha-nova-123' });
  const e2 = await chamar('POST', '/api/recuperar', { email: 'ninguem@exemplo.com', codigo: codigo, novaSenha: 'senha-nova-123' });
  assert.equal(e1.status, 401); assert.equal(e2.status, 401);
  assert.equal(e1.dados.erro, e2.dados.erro);

  // troca de senha mantém só a sessão atual
  assert.equal((await chamar('POST', '/api/senha', { atual: 'errada-123', nova: 'senha-nova-123' }, t1)).status, 401);
  assert.equal((await chamar('POST', '/api/senha', { atual: 'senha-antiga-1', nova: 'curta' }, t1)).status, 400);
  assert.equal((await chamar('POST', '/api/senha', { atual: 'senha-antiga-1', nova: 'senha-nova-123' }, t1)).status, 200);
  assert.equal((await chamar('GET', '/api/eu', null, t1)).status, 200);
  assert.equal((await chamar('GET', '/api/eu', null, t2)).status, 401);

  // recuperar com o código: novo login, sessões antigas caem, código antigo deixa de valer
  const r = await chamar('POST', '/api/recuperar', { email: 'REC@exemplo.com', codigo: codigo.toLowerCase().replaceAll('-', ' '), novaSenha: 'senha-final-123' });
  assert.equal(r.status, 200);
  assert.notEqual(r.dados.codigoRecuperacao, codigo);
  assert.equal((await chamar('GET', '/api/eu', null, t1)).status, 401);
  assert.equal((await chamar('POST', '/api/entrar', { email: 'rec@exemplo.com', senha: 'senha-final-123' })).status, 200);
  assert.equal((await chamar('POST', '/api/recuperar', { email: 'rec@exemplo.com', codigo, novaSenha: 'outra-senha-123' })).status, 401);

  // gerar novo código exige a senha; sair de todos mantém a atual
  const tk = r.dados.token;
  assert.equal((await chamar('POST', '/api/codigo-recuperacao', { senha: 'x' }, tk)).status, 401);
  const n = await chamar('POST', '/api/codigo-recuperacao', { senha: 'senha-final-123' }, tk);
  assert.equal(n.status, 200);
  const t3 = (await chamar('POST', '/api/entrar', { email: 'rec@exemplo.com', senha: 'senha-final-123' })).dados.token;
  assert.equal((await chamar('POST', '/api/sair-todos', {}, tk)).status, 200);
  assert.equal((await chamar('GET', '/api/eu', null, tk)).status, 200);
  assert.equal((await chamar('GET', '/api/eu', null, t3)).status, 401);
});
