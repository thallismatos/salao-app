import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { ErroHttp, MIME, cabecalhos, responder, json, corpoJson } from '../server/http.js';

function respostaFake() {
  return {
    headers: {},
    setHeader(nome, valor) { this.headers[nome] = valor; },
    end(corpo) { this.corpo = corpo; },
  };
}

test('resposta HTTP aplica cabeçalhos de segurança e conteúdo', () => {
  const res = respostaFake();
  res.hsts = true;
  responder(res, 201, 'ok', MIME['.html'], { 'Cache-Control': 'no-cache' });
  assert.equal(res.statusCode, 201);
  assert.equal(res.corpo, 'ok');
  assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(res.headers['X-Frame-Options'], 'DENY');
  assert.match(res.headers['Content-Security-Policy'], /default-src 'self'/);
  assert.match(res.headers['Strict-Transport-Security'], /max-age=/);
  assert.equal(res.headers['Content-Type'], MIME['.html']);
});

test('resposta JSON usa no-store', () => {
  const res = respostaFake();
  json(res, 200, { ok: true });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.deepEqual(JSON.parse(res.corpo), { ok: true });
});

test('corpoJson interpreta JSON e corpo vazio', async () => {
  assert.deepEqual(await corpoJson(Readable.from([Buffer.from('{"nome":"Ana"}')])), { nome: 'Ana' });
  assert.deepEqual(await corpoJson(Readable.from([])), {});
  assert.deepEqual(await corpoJson(Readable.from([Buffer.from('null')])), {});
});

test('corpoJson rejeita JSON inválido e payload acima do limite', async () => {
  await assert.rejects(corpoJson(Readable.from(['{']), 20), (e) => e instanceof ErroHttp && e.status === 400);
  await assert.rejects(corpoJson(Readable.from(['12345']), 4), (e) => e instanceof ErroHttp && e.status === 413);
});
