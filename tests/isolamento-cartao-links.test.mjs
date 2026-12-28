import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { criarServidor } from '../server/server.js';

const servidores = new Set();
after(() => {
  for (const srv of servidores) {
    srv.closeAllConnections();
    srv.close();
  }
});

async function subir() {
  const srv = criarServidor({ dadosDir: ':memory:', limites: false, silencioso: true });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  servidores.add(srv);
  const base = `http://127.0.0.1:${srv.address().port}`;
  const chamar = async (metodo, caminho, corpo, token) => {
    const r = await fetch(base + caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    let dados = null;
    try { dados = await r.json(); } catch { /* resposta sem JSON */ }
    return { status: r.status, dados, headers: r.headers };
  };
  return { srv, chamar, fechar: () => new Promise((ok) => {
    servidores.delete(srv);
    srv.closeAllConnections();
    srv.close(ok);
  }) };
}

const registro = (tipo, id, dados, atualizado = Date.now(), apagado = false) => ({
  tipo, id, dados: { id, ...dados }, atualizado, apagado,
});

async function criarConta(c, email, salao) {
  const r = await c.chamar('POST', '/api/cadastro', { email, senha: 'senha-segura-123', salao, aceite: true });
  assert.equal(r.status, 201, JSON.stringify(r.dados));
  return { token: r.dados.token, slug: r.dados.usuario.slug };
}

async function criarFuncionaria(c, tokenDona, nome, email) {
  const criada = await c.chamar('POST', '/api/equipe', { nome, email, senha: 'senha-inicial-123' }, tokenDona);
  assert.equal(criada.status, 201, JSON.stringify(criada.dados));
  const login = await c.chamar('POST', '/api/entrar', { email, senha: 'senha-inicial-123' });
  assert.equal(login.status, 200);
  const troca = await c.chamar('POST', '/api/senha', { atual: 'senha-inicial-123', nova: 'senha-funcionaria-123' }, login.dados.token);
  assert.equal(troca.status, 200);
  return login.dados.token;
}

async function sincronizar(c, token, mudancas, desde = 0, aceitaParcial = false) {
  return c.chamar('POST', '/api/sync', { desde, mudancas, ...(aceitaParcial ? { aceitaParcial: true } : {}) }, token);
}

test('isolamento entre salões: IDs iguais não cruzam leitura, alteração, exclusão ou sincronização', async () => {
  const c = await subir();
  try {
    const a = await criarConta(c, 'dona-a@teste.com', 'Studio A');
    const b = await criarConta(c, 'dona-b@teste.com', 'Studio B');
    const idCompartilhado = 'cliente-mesmo-id';

    assert.equal((await sincronizar(c, a.token, [
      registro('clientes', idCompartilhado, { nome: 'Cliente exclusiva A', telefone: '11911111111', token: 'tokenclienteA123' }),
      registro('atendimentos', 'atendimento-a', { clienteId: idCompartilhado, servico: 'Serviço A', valor: 70, pagamento: 'PIX' }),
    ])).status, 200);
    assert.equal((await sincronizar(c, b.token, [
      registro('clientes', idCompartilhado, { nome: 'Cliente exclusiva B', telefone: '11922222222', token: 'tokenclienteB123' }),
      registro('atendimentos', 'atendimento-b', { clienteId: idCompartilhado, servico: 'Serviço B', valor: 90, pagamento: 'Dinheiro' }),
    ])).status, 200);

    const leituraA = await sincronizar(c, a.token, []);
    const leituraB = await sincronizar(c, b.token, []);
    assert.equal(leituraA.dados.mudancas.find((m) => m.tipo === 'clientes' && m.id === idCompartilhado).dados.nome, 'Cliente exclusiva A');
    assert.equal(leituraB.dados.mudancas.find((m) => m.tipo === 'clientes' && m.id === idCompartilhado).dados.nome, 'Cliente exclusiva B');
    assert.ok(!JSON.stringify(leituraA.dados).includes('Cliente exclusiva B'));
    assert.ok(!JSON.stringify(leituraB.dados).includes('Cliente exclusiva A'));
    assert.ok(!leituraA.dados.mudancas.some((m) => m.id === 'atendimento-b'));
    assert.ok(!leituraB.dados.mudancas.some((m) => m.id === 'atendimento-a'));

    // Uma alteração/exclusão enviada pela conta A só pode atingir a linha (usuario_id, tipo, id) de A.
    const alteracao = await sincronizar(c, a.token, [
      registro('clientes', idCompartilhado, { nome: 'Cliente A alterada', telefone: '11911111111', token: 'tokenclienteA123' }, Date.now() + 10),
    ]);
    assert.equal(alteracao.status, 200);
    const exclusao = await sincronizar(c, a.token, [
      registro('atendimentos', 'atendimento-a', {}, Date.now() + 20, true),
    ]);
    assert.equal(exclusao.status, 200);

    const depoisA = await sincronizar(c, a.token, []);
    const depoisB = await sincronizar(c, b.token, []);
    assert.equal(depoisA.dados.mudancas.find((m) => m.tipo === 'clientes' && m.id === idCompartilhado).dados.nome, 'Cliente A alterada');
    assert.ok(depoisA.dados.mudancas.some((m) => m.id === 'atendimento-a' && m.apagado));
    assert.equal(depoisB.dados.mudancas.find((m) => m.tipo === 'clientes' && m.id === idCompartilhado).dados.nome, 'Cliente exclusiva B');
    assert.ok(depoisB.dados.mudancas.some((m) => m.id === 'atendimento-b' && !m.apagado));

    // Os endpoints de dados e administração exigem uma sessão da própria conta.
    assert.equal((await c.chamar('GET', '/api/eu', null, a.token)).dados.salao, 'Studio A');
    assert.equal((await c.chamar('GET', '/api/eu', null, b.token)).dados.salao, 'Studio B');
    assert.equal((await c.chamar('GET', '/api/auditoria', null, a.token)).status, 200);
    assert.equal((await c.chamar('GET', '/api/auditoria', null, b.token)).status, 200);
  } finally {
    await c.fechar();
  }
});

test('funcionárias de salões diferentes: isolamento de dados e aplicação de permissões no servidor', async () => {
  const c = await subir();
  try {
    const a = await criarConta(c, 'dona-equipe-a@teste.com', 'Salão Equipe A');
    const b = await criarConta(c, 'dona-equipe-b@teste.com', 'Salão Equipe B');
    const id = 'cliente-compartilhada';
    await sincronizar(c, a.token, [
      registro('clientes', id, { nome: 'Registro do salão A', token: 'tokenEquipeA1234' }),
      registro('config', 'regras', { salao: 'Salão Equipe A', meta: 5000, profissionais: [{ id: 'p1', nome: 'Ana', comissao: 40 }] }),
    ]);
    await sincronizar(c, b.token, [
      registro('clientes', id, { nome: 'Registro do salão B', token: 'tokenEquipeB1234' }),
      registro('config', 'regras', { salao: 'Salão Equipe B', meta: 9000, profissionais: [{ id: 'p2', nome: 'Bia', comissao: 50 }] }),
    ]);

    const funcA = await criarFuncionaria(c, a.token, 'Funcionária A', 'func-a@teste.com');
    const funcB = await criarFuncionaria(c, b.token, 'Funcionária B', 'func-b@teste.com');

    const leituraA = await sincronizar(c, funcA, []);
    const leituraB = await sincronizar(c, funcB, []);
    assert.ok(leituraA.dados.mudancas.some((m) => m.tipo === 'clientes' && m.id === id && m.dados.nome === 'Registro do salão A'));
    assert.ok(leituraB.dados.mudancas.some((m) => m.tipo === 'clientes' && m.id === id && m.dados.nome === 'Registro do salão B'));
    assert.ok(!JSON.stringify(leituraA.dados).includes('Registro do salão B'));
    assert.ok(!JSON.stringify(leituraB.dados).includes('Registro do salão A'));
    const regrasA = leituraA.dados.mudancas.find((m) => m.tipo === 'config' && m.id === 'regras').dados;
    const regrasB = leituraB.dados.mudancas.find((m) => m.tipo === 'config' && m.id === 'regras').dados;
    assert.equal(regrasA.meta, undefined);
    assert.equal(regrasA.profissionais[0].comissao, undefined);
    assert.equal(regrasB.meta, undefined);
    assert.equal(regrasB.profissionais[0].comissao, undefined);

    // Mesmo enviando o identificador de outra conta, a sessão define o tenant no servidor.
    const tentativaA = await sincronizar(c, funcA, [
      registro('clientes', id, { nome: 'Alteração pela funcionária A', usuario_id: 'conta-B' }, Date.now() + 50),
      registro('gastos', 'gasto-invasao', { descricao: 'não permitido', valor: 999 }, Date.now() + 51),
    ], 0, true);
    assert.equal(tentativaA.status, 200);
    assert.equal(tentativaA.dados.recusados, 1, 'gastos não fazem parte das permissões de escrita da funcionária');
    assert.ok(!tentativaA.dados.mudancas.some((m) => m.tipo === 'gastos'));

    const donoA = await sincronizar(c, a.token, []);
    const donoB = await sincronizar(c, b.token, []);
    assert.equal(donoA.dados.mudancas.find((m) => m.tipo === 'clientes' && m.id === id).dados.nome, 'Alteração pela funcionária A');
    assert.equal(donoB.dados.mudancas.find((m) => m.tipo === 'clientes' && m.id === id).dados.nome, 'Registro do salão B');
    assert.ok(!donoA.dados.mudancas.some((m) => m.id === 'gasto-invasao'));

    for (const token of [funcA, funcB]) {
      assert.equal((await c.chamar('GET', '/api/equipe', null, token)).status, 403);
      assert.equal((await c.chamar('GET', '/api/auditoria', null, token)).status, 403);
      assert.equal((await c.chamar('POST', '/api/equipe', { nome: 'Intrusa', email: 'intrusa@teste.com', senha: 'senha-inicial-123' }, token)).status, 403);
    }
  } finally {
    await c.fechar();
  }
});

test('cartão público não expõe saldo de crédito nem valores financeiros individuais', async () => {
  const c = await subir();
  try {
    const dona = await criarConta(c, 'cartao@teste.com', 'Studio Cartão');
    const agora = Date.now();
    const salvo = await sincronizar(c, dona.token, [
      registro('config', 'regras', { salao: 'Studio Cartão', whatsapp: '(21) 90000-0000', visitasPremio: 3, premio: 'Nail art' }, agora),
      registro('clientes', 'cliente-cartao', { nome: 'Maria Souza', telefone: '(21) 98888-7777', token: 'tokencartao12345', credito: 123.45 }, agora),
      registro('atendimentos', 'at-cartao-1', { clienteId: 'cliente-cartao', data: '2026-12-01', servico: 'Manicure', valor: 80, pagamento: 'PIX' }, agora + 1),
    ]);
    assert.equal(salvo.status, 200);
    const r = await c.chamar('GET', '/api/publico/cartao/tokencartao12345');
    assert.equal(r.status, 200);
    assert.equal(r.dados.nome, 'Maria');
    assert.equal(r.dados.carimbos, 1);
    assert.equal(Object.hasOwn(r.dados, 'credito'), false);
    assert.equal(Object.hasOwn(r.dados, 'saldo'), false);
    assert.equal(Object.hasOwn(r.dados, 'valor'), false);
    const texto = JSON.stringify(r.dados);
    for (const dado of ['123.45', '98888', 'Maria Souza', '"valor"', '"credito"', '"saldo"']) {
      assert.ok(!texto.includes(dado), `o cartão público expôs ${dado}`);
    }
  } finally {
    await c.fechar();
  }
});

test('links públicos de horário preservam consulta e confirmação, mas bloqueiam cancelamento e remarcação pela cliente', async () => {
  const c = await subir();
  try {
    const dona = await criarConta(c, 'horarios@teste.com', 'Studio Horários');
    const tokenHorario = 'tokenhorario12345';
    const gravado = await sincronizar(c, dona.token, [
      registro('agendamentos', 'ag-link-1', {
        token: tokenHorario, clienteId: 'cliente-1', data: '2030-05-10', hora: '10:00',
        duracao: 60, status: 'Agendado', servico: 'Manicure', valor: 45, sinal: 0,
      }),
    ]);
    assert.equal(gravado.status, 200);

    const consulta = await c.chamar('GET', `/api/publico/horario/${tokenHorario}`);
    assert.equal(consulta.status, 200);
    assert.equal(consulta.dados.servico, 'Manicure');
    assert.equal(consulta.dados.acoes.cancelar, false);
    assert.equal(consulta.dados.acoes.remarcar, false);
    assert.equal((await c.chamar('GET', `/api/publico/horario/${tokenHorario}/horarios`)).status, 403);
    assert.equal((await c.chamar('POST', `/api/publico/horario/${tokenHorario}/cancelar`, {})).status, 403);
    assert.equal((await c.chamar('POST', `/api/publico/horario/${tokenHorario}/remarcar`, { data: '2030-05-11', hora: '11:00' })).status, 403);

    const confirmar = await c.chamar('POST', `/api/publico/horario/${tokenHorario}/confirmar`, {});
    assert.equal(confirmar.status, 200, JSON.stringify(confirmar.dados));
    assert.equal(confirmar.dados.status, 'Confirmado');
    const depois = await c.chamar('GET', `/api/publico/horario/${tokenHorario}`);
    assert.equal(depois.status, 200);
    assert.equal(depois.dados.status, 'Confirmado');
  } finally {
    await c.fechar();
  }
});
