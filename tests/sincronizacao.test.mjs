import test from 'node:test';
import assert from 'node:assert/strict';
import { criarHandlerSincronizacao } from '../server/sincronizacao.js';

const requisicao = (method = 'POST') => ({ method, headers: {} });
const resposta = () => ({ status: null, dados: null });

function montar(overrides = {}) {
  const chamadas = [];
  const ctx = {
    banco: {
      sincronizar: (...args) => { chamadas.push(['sincronizar', ...args]); return { rev: 4, aceitos: 1, mudancas: [], resumo: { clientes: { novo: 1, alterado: 0, apagado: 1 } } }; },
      auditar: (...args) => chamadas.push(['auditar', ...args]),
    },
    usuarioLogado: () => ({ id: 'conta-1', func: null }),
    limitar: (...args) => chamadas.push(['limitar', ...args]),
    corpoJson: async () => ({ desde: 0, mudancas: [] }),
    ErroHttp: class ErroHttp extends Error { constructor(status, message) { super(message); this.status = status; } },
    expirarPedidos: (id) => chamadas.push(['expirar', id]),
    PERMISSAO_FUNCIONARIA: { leitura: ['clientes'] },
    ipMascarado: (ip) => `mascarado:${ip}`,
    json: (res, status, dados) => { res.status = status; res.dados = dados; },
    ...overrides,
  };
  return { tratar: criarHandlerSincronizacao(ctx), chamadas, ctx };
}

test('controller de sincronização ignora métodos e caminhos diferentes', async () => {
  const { tratar, chamadas } = montar();
  assert.equal(await tratar(requisicao('GET'), resposta(), new URL('http://local/api/sync'), '127.0.0.1'), false);
  assert.equal(await tratar(requisicao(), resposta(), new URL('http://local/api/outra'), '127.0.0.1'), false);
  assert.equal(chamadas.length, 0);
});

test('controller valida pedido, aplica expiração e remove resumo da resposta', async () => {
  const { tratar, chamadas } = montar();
  const res = resposta();
  assert.equal(await tratar(requisicao(), res, new URL('http://local/api/sync'), '127.0.0.9'), true);
  assert.equal(res.status, 200);
  assert.deepEqual(res.dados, { rev: 4, aceitos: 1, mudancas: [] });
  assert.deepEqual(chamadas[0], ['limitar', 'sync:conta-1', 120, 60_000]);
  assert.deepEqual(chamadas[1], ['expirar', 'conta-1']);
  assert.equal(chamadas.find((c) => c[0] === 'auditar')[2], 'clientes_excluidos');
});

test('controller rejeita formato inválido antes de chamar o banco', async () => {
  const { tratar, chamadas, ctx } = montar({ corpoJson: async () => ({ desde: -1, mudancas: [] }) });
  await assert.rejects(
    tratar(requisicao(), resposta(), new URL('http://local/api/sync'), '127.0.0.1'),
    (erro) => erro.status === 400 && erro.message === 'Pedido de sincronização inválido',
  );
  assert.equal(chamadas.some((c) => c[0] === 'sincronizar'), false);
  assert.equal(typeof ctx.ErroHttp, 'function');
});

test('controller aplica permissões de funcionária e registra exclusões da dona', async () => {
  const func = { id: 'conta-1', func: { nome: 'Ana' } };
  const { tratar, chamadas } = montar({
    usuarioLogado: () => func,
    banco: {
      sincronizar: (...args) => { chamadas.push(['sincronizar', ...args]); return { rev: 5, aceitos: 1, mudancas: [], resumo: { clientes: { novo: 0, alterado: 0, apagado: 1 } } }; },
      auditar: (...args) => chamadas.push(['auditar', ...args]),
    },
  });
  await tratar(requisicao(), resposta(), new URL('http://local/api/sync'), '127.0.0.1');
  const sync = chamadas.find((c) => c[0] === 'sincronizar');
  assert.deepEqual(sync[4], { leitura: ['clientes'] });
  assert.equal(chamadas.some((c) => c[0] === 'auditar' && c[2] === 'equipe_acao'), true);
});

test('controller devolve HTTP 409 para conflito de agenda na sincronização', async () => {
  const erro = Object.assign(new Error('Conflito de agenda'), { codigo: 'CONFLITO_AGENDA', extra: { conflito: { tipo: 'agendamentos', id: 'ag-1', data: '2026-12-22', hora: '10:30' } } });
  const { tratar } = montar({ banco: { sincronizar: () => { throw erro; }, auditar() {} } });
  await assert.rejects(
    tratar(requisicao(), resposta(), new URL('http://local/api/sync'), '127.0.0.1'),
    (falha) => falha.status === 409 && falha.message === 'Conflito de agenda' && falha.extra?.conflito?.id === 'ag-1',
  );
});


test('controller rejeita tentativa de estorno de pacote por funcionária com HTTP 403', async () => {
  let chamouBanco = false;
  const { tratar } = montar({
    usuarioLogado: () => ({ id: 'conta-1', email: 'ana@exemplo.com', func: { nome: 'Ana' } }),
    corpoJson: async () => ({
      desde: 0,
      mudancas: [{ tipo: 'estornosPacote', id: 'e1', atualizado: Date.now(), apagado: false, dados: { consumoId: 'c1', motivo: 'Correção' } }],
    }),
    banco: {
      sincronizar: () => { chamouBanco = true; return {}; },
      auditar() {},
    },
  });
  await assert.rejects(
    tratar(requisicao(), resposta(), new URL('http://local/api/sync'), '127.0.0.1'),
    (erro) => erro.status === 403 && /Só a dona/.test(erro.message),
  );
  assert.equal(chamouBanco, false, 'a tentativa deve ser bloqueada antes de chegar à persistência');
});
