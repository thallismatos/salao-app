import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarServidor } from '../server/server.js';
import { abrirBanco } from '../server/store.js';

test('funcionária não recebe meta/comissão nem altera campos só da dona', async () => {
  const srv = criarServidor({ dadosDir: ':memory:', limites: false, silencioso: true });
  await new Promise((ok) => srv.listen(0, ok));
  const chamar = async (caminho, corpo, token) => {
    const r = await fetch(`http://localhost:${srv.address().port}${caminho}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(corpo) });
    return r.json();
  };
  let relogio = Date.now();
  const reg = (tipo, id, dados) => ({ tipo, id, dados: { id, ...dados }, atualizado: ++relogio, apagado: false });
  const sync = (token, mudancas = []) => chamar('/api/sync', { desde: 0, mudancas }, token);
  const achar = (r, id) => r.mudancas.find((m) => m.id === id).dados;
  try {
    const dona = await chamar('/api/cadastro', { email: 'a@exemplo.com', senha: 'senha-segura-1', salao: 'Studio', aceite: true });
    await sync(dona.token, [reg('config', 'regras', { meta: 9999, fixas: [{ id: 'f1', valor: 800 }], profissionais: [{ id: 'p1', nome: 'Ana', comissao: 40 }] }),
      reg('clientes', 'c1', { nome: 'Bia', importada: true }), reg('agendamentos', 'a1', { data: '2030-01-07', hora: '10:00', sinal: 20 })]);
    await chamar('/api/equipe', { nome: 'Joana', email: 'j@exemplo.com', senha: 'senha-inicial-1' }, dona.token);
    const f = await chamar('/api/entrar', { email: 'j@exemplo.com', senha: 'senha-inicial-1' });
    await chamar('/api/senha', { atual: 'senha-inicial-1', nova: 'senha-nova-123' }, f.token);
    const vista = await sync(f.token, [reg('clientes', 'c1', { nome: 'Bia Lima', bloqueioOnline: true }),
      reg('agendamentos', 'a1', { data: '2030-01-07', hora: '10:00', sinal: 0, sinalRecebidoEm: '2030-01-01' }),
      reg('clientes', 'c2', { nome: 'Nova', bloqueioOnline: true })]);
    const regras = achar(vista, 'regras');
    assert.equal(regras.meta, undefined);
    assert.equal(regras.fixas, undefined);
    assert.equal(regras.profissionais[0].comissao, undefined);
    assert.equal(regras.profissionais[0].nome, 'Ana');
    const tudo = await sync(dona.token);
    assert.equal(achar(tudo, 'regras').meta, 9999);
    assert.equal(achar(tudo, 'c1').nome, 'Bia Lima');
    assert.equal(achar(tudo, 'c1').bloqueioOnline, undefined);
    assert.equal(achar(tudo, 'c1').importada, true);
    assert.equal(achar(tudo, 'c2').bloqueioOnline, undefined);
    assert.equal(achar(tudo, 'a1').sinal, 20);
    assert.equal(achar(tudo, 'a1').sinalRecebidoEm, undefined);
  } finally {
    srv.close();
  }
});

test('as regras são reenviadas uma única vez aos aparelhos já sincronizados', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'salao-'));
  const caminho = join(pasta, 'b.db');
  try {
    let banco = abrirBanco(caminho);
    const id = banco.criarUsuario({ email: 'a@exemplo.com', senha: 'x', slug: 's', salao: 'S' });
    banco.sincronizar(id, 0, [{ tipo: 'config', id: 'regras', dados: { id: 'regras', meta: 1 }, atualizado: 1000, apagado: false }]);
    const antes = banco.sincronizar(id, 0, []);
    banco.db.exec('PRAGMA user_version = 0'); // banco anterior à correção
    banco.fechar();
    banco = abrirBanco(caminho);
    const depois = banco.sincronizar(id, antes.rev, []);
    assert.equal(depois.mudancas.length, 1);
    assert.equal(depois.mudancas[0].atualizado, 1001);
    banco.fechar();
    banco = abrirBanco(caminho);
    assert.equal(banco.sincronizar(id, depois.rev, []).mudancas.length, 0);
    banco.fechar();
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test('aparelhos: lista, desconecta outro e comprime respostas grandes', async () => {
  const srv = criarServidor({ dadosDir: ':memory:', limites: false, silencioso: true });
  await new Promise((ok) => srv.listen(0, ok));
  const base = `http://localhost:${srv.address().port}`;
  const chamar = (caminho, corpo, token) => fetch(base + caminho, { method: corpo ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'accept-encoding': 'gzip', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: corpo && JSON.stringify(corpo) });
  try {
    const um = await (await chamar('/api/cadastro', { email: 'a@exemplo.com', senha: 'senha-segura-1', salao: 'Studio', aceite: true })).json();
    const dois = await (await chamar('/api/entrar', { email: 'a@exemplo.com', senha: 'senha-segura-1' })).json();
    const lista = await chamar('/api/aparelhos', null, um.token); const corpo = await lista.json(); assert.equal(lista.status, 200, JSON.stringify(corpo)); const { aparelhos } = corpo;
    assert.equal(aparelhos.length, 2);
    assert.equal((await chamar('/api/aparelhos/sair', { id: aparelhos.find((a) => !a.atual).id }, um.token)).status, 200);
    assert.equal((await chamar('/api/aparelhos', null, dois.token)).status, 401);
    const grande = await chamar('/api/sync', { desde: 0, mudancas: [{ tipo: 'clientes', id: 'c1', dados: { id: 'c1', obs: 'x'.repeat(3000) }, atualizado: 1, apagado: false }] }, um.token);
    assert.equal(grande.headers.get('content-encoding'), 'gzip');
  } finally {
    srv.close();
  }
});

test('previsão de caixa e meta por dia calculam semanas e dias restantes', async () => {
  const { fluxoDeCaixa, ritmoDaMeta } = await import('../public/src/domain.js');
  const f = fluxoDeCaixa('2030-01-07', {
    agendamentos: [{ status: 'Agendado', data: '2030-01-08', valor: 100, sinal: 20, sinalRecebidoEm: '2030-01-01' }, { status: 'Agendado', data: '2030-01-20', valor: 50 }, { status: 'Cancelado', data: '2030-01-09', valor: 999 }],
    gastos: [{ id: 'g1', situacao: 'A pagar', data: '2030-01-05', valor: 30 }, { id: 'g2', situacao: 'Pago', data: '2030-01-08', valor: 500 }],
    fixas: [{ id: 'f1', valor: 200, dia: 10 }], taxaFalta: 0,
  });
  assert.equal(f.semanas.length, 4);
  assert.equal(f.semanas[0].entradas, 80);
  assert.equal(f.semanas[0].saidas, 230);
  assert.equal(f.semanas[1].entradas, 50);
  assert.equal(f.atrasadas, 30);
  const m = ritmoDaMeta(1000, 400, '2030-01-29', [1, 2, 3, 4, 5, 6]);
  assert.equal(m.falta, 600);
  assert.equal(m.diasRestantes, 3);
  assert.equal(m.porDia, 200);
});

test('comissão ignora venda de produto e meta ignora dias de folga', async () => {
  const { comissoesMes, csvComissoes, diasFechadosDoMes } = await import('../public/src/domain.js');
  const regras = { profissionais: [{ id: 'p1', nome: 'Ana', comissao: 10 }], bloqueios: [{ id: 'b1', data: '2030-01-15', motivo: 'Folga' }] };
  const c = comissoesMes('2030-01', [{ data: '2030-01-05', valor: 100, profissionalId: 'p1' }], regras, [{ data: '2030-01-06', valor: 50, profissionalId: 'p1' }, { data: '2030-02-01', valor: 999, profissionalId: 'p1' }]);
  assert.equal(c.linhas[0].receita, 100);
  assert.equal(c.linhas[0].comissao, 10);
  assert.equal(c.linhas[0].atendimentos, 1);
  assert.match(csvComissoes(c, '2030-01'), /Ana;1;100,00;10%;10,00/);
  assert.deepEqual(diasFechadosDoMes(regras, '2030-01-07'), ['2030-01-15']);
});
