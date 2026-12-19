import test from 'node:test';
import assert from 'node:assert/strict';
import { criarRoteador } from '../server/rotas.js';

test('roteador despacha caminho exato apenas para o método correspondente', async () => {
  const router = criarRoteador();
  const chamadas = [];
  router.on('GET', '/api/status', ({ res, contexto }) => chamadas.push([res, contexto]));
  const res = {};
  assert.equal(await router.dispatch({ method: 'GET' }, res, new URL('http://local/api/status'), { contexto: 7 }), true);
  assert.deepEqual(chamadas, [[res, 7]]);
  assert.equal(await router.dispatch({ method: 'POST' }, res, new URL('http://local/api/status')), false);
  assert.equal(await router.dispatch({ method: 'GET' }, res, new URL('http://local/api/status/')), false);
});

test('roteador fornece parâmetros de rotas com expressão regular', async () => {
  const router = criarRoteador();
  let id;
  router.on('DELETE', /^\/api\/clientes\/(\d+)$/, ({ params }) => { id = params[1]; });
  assert.equal(await router.dispatch({ method: 'DELETE' }, {}, new URL('http://local/api/clientes/42')), true);
  assert.equal(id, '42');
});

test('roteador valida registros e propaga erros dos handlers', async () => {
  const router = criarRoteador();
  assert.throws(() => router.on('', '/x', () => {}), TypeError);
  assert.throws(() => router.on('GET', '/x', null), TypeError);
  router.on('GET', '/erro', () => { throw new Error('falha esperada'); });
  await assert.rejects(router.dispatch({ method: 'GET' }, {}, new URL('http://local/erro')), /falha esperada/);
  assert.equal(router.size, 1);
});
