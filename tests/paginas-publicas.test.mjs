import test from 'node:test';
import assert from 'node:assert/strict';
import { criarHandlerPaginasPublicas } from '../server/paginas-publicas.js';

const resposta = () => ({ status: null, dados: null, encerrada: false });

function montar(overrides = {}) {
  const chamadas = [];
  const ctx = {
    banco: {
      registroPorToken: (...args) => { chamadas.push(['registroPorToken', ...args]); return { usuarioId: 'conta-1', dados: { id: 'cliente-1', nome: 'Ana', consentimento: {} } }; },
      usuarioPorId: () => ({ slug: 'salao-da-ana' }),
      lista: () => [],
    },
    limitar: (...args) => chamadas.push(['limitar', ...args]),
    ErroHttp: class ErroHttp extends Error { constructor(status, message) { super(message); this.status = status; } },
    json: (res, status, dados) => { res.status = status; res.dados = dados; res.encerrada = true; },
    responder: (res, status, dados) => { res.status = status; res.dados = dados; res.encerrada = true; },
    corpoJson: async () => ({}),
    regrasDe: () => ({}),
    hojeNoSalao: () => '2026-12-18',
    agoraNoSalao: () => '10:00',
    fotosPortfolio: () => [],
    expirarPedidos: () => {},
    ipMascarado: (ip) => `mascarado:${ip}`,
    cartaoPublico: () => ({ nome: 'Ana', visitas: 3 }),
    statusPresente: () => ({ saldo: 50, status: 'Ativo' }),
    telefoneWhatsApp: (telefone) => telefone || '',
    opcoesOnline: () => ({ ativo: false }),
    duracaoOnline: () => 60,
    precoOnline: () => 0,
    pixConfigurado: () => false,
    horariosLivres: () => [],
    clienteBloqueada: () => false,
    sinalValor: () => 0,
    acoesDoHorario: () => ({}),
    novoId: () => 'novo-id',
    tokenSeguro: () => 'tokenseguro12345',
    VERSAO_LEGAL: 'v1',
    ...overrides,
  };
  return { tratar: criarHandlerPaginasPublicas(ctx), chamadas, ctx };
}

test('controller público ignora métodos e caminhos que não atende', async () => {
  const { tratar, chamadas } = montar();
  assert.equal(await tratar({ method: 'POST' }, resposta(), new URL('http://local/api/publico/cartao/tokenabc23456'), '127.0.0.1'), false);
  assert.equal(await tratar({ method: 'GET' }, resposta(), new URL('http://local/api/outra'), '127.0.0.1'), false);
  assert.equal(chamadas.length, 0);
});

test('controller público mantém o contrato de consulta do cartão', async () => {
  const { tratar, chamadas } = montar();
  const res = resposta();
  await tratar({ method: 'GET' }, res, new URL('http://local/api/publico/cartao/tokenabc23456'), '127.0.0.1');
  assert.equal(res.status, 200);
  assert.deepEqual(res.dados, { nome: 'Ana', visitas: 3, slug: 'salao-da-ana', mensagensAtivas: true, pedidos: [] });
  assert.deepEqual(chamadas[0], ['limitar', 'pub:127.0.0.1', 90, 60_000]);
  assert.deepEqual(chamadas[1], ['registroPorToken', 'clientes', 'tokenabc23456']);
});


test('token público do cartão não autoriza exportação de dados pessoais', async () => {
  const { tratar } = montar();
  await assert.rejects(
    () => tratar({ method: 'GET' }, resposta(), new URL('http://local/api/publico/meus-dados/tokenabc23456'), '127.0.0.1'),
    { status: 403 },
  );
});

test('token público do cartão não pode reativar consentimento de mensagens', async () => {
  const { tratar } = montar({ corpoJson: async () => ({ voltar: true }) });
  await assert.rejects(
    () => tratar({ method: 'POST' }, resposta(), new URL('http://local/api/publico/parar/tokenabc23456'), '127.0.0.1'),
    { status: 403 },
  );
});
