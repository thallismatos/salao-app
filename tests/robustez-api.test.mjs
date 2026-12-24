// Manda dados malformados para todas as rotas da API e exige: nenhum erro 5xx e o servidor continua de pé.
import test from 'node:test';
import { criarServidor } from '../server/server.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

test('API: dados malformados nunca geram erro 5xx nem derrubam o servidor', { timeout: 120_000 }, async () => {
  const srv = criarServidor({ dadosDir: mkdtempSync(join(tmpdir(), 'salao-')), publicDir: fileURLToPath(new URL('../public', import.meta.url)), cadastroAberto: true, silencioso: true, limites: false });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const j = (r) => r.json().catch(() => ({}));
  const post = (p, corpo, token, cru) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: cru ?? JSON.stringify(corpo) });

  const cad = await j(await post('/api/cadastro', { email: 'fuzz@teste.com', senha: 'senha12345', salao: 'Fuzz', aceite: true }));
  const token = cad.token; const slug = cad.usuario.slug;
  await post('/api/sync', { desde: 0, mudancas: [{ tipo: 'clientes', id: 'c1', dados: { id: 'c1', nome: 'Ana', token: 'tok-fuzz-123456', telefone: '(11) 91111-0001' }, atualizado: Date.now(), apagado: false }] }, token);

  const lixo = [
    {}, [], null, 'texto', 0, -1, 1e308, true, { __proto__: { admin: true } }, JSON.parse('{"__proto__":{"admin":true},"constructor":{"prototype":{"x":1}}}'),
    { email: ['a'], senha: { x: 1 }, salao: 123, aceite: 'sim', codigo: [], nome: null, data: {}, hora: [], servico: 5, telefone: {}, valor: 'abc' },
    { email: 'x'.repeat(300000), senha: 'y'.repeat(300000) },
    { email: 'a@b.c\u0000d', senha: '\ud800', salao: '\u202e<script>alert(1)</script>' },
    { desde: 'x', mudancas: 'x' }, { desde: -5, mudancas: [null, 1, 'a', [], {}] },
    { desde: 0, mudancas: [{ tipo: 'clientes', id: { a: 1 }, dados: [], atualizado: 'x' }] },
    { desde: 0, mudancas: [{ tipo: '__proto__', id: 'a', dados: {}, atualizado: 1 }] },
    { desde: 0, mudancas: [{ tipo: 'agendamentos', id: 'a', dados: { data: 'x', hora: 'y', duracao: 'z' }, atualizado: 1 }] },
    { desde: 0, mudancas: [{ tipo: 'clientes', id: 'a'.repeat(5000), dados: { id: 'a' }, atualizado: 1e20 }] },
    { desde: 0, mudancas: [{ tipo: 'clientes', id: 'n1', dados: { id: 'n1', nome: { a: { b: { c: [[[[[[]]]]]] } } } }, atualizado: NaN }] },
  ];
  const privadas = ['/api/aceite', '/api/excluir-conta', '/api/2fa/iniciar', '/api/2fa/ativar', '/api/2fa/desativar', '/api/senha', '/api/sair-todos', '/api/codigo-recuperacao', '/api/equipe', '/api/equipe/1/ativo', '/api/equipe/1/senha', '/api/equipe/1/excluir', '/api/sync'];
  const anonimas = ['/api/cadastro', '/api/entrar', '/api/recuperar', `/api/publico/agendar/${slug}`, '/api/publico/horario/tok/confirmar', '/api/publico/horario/tok/cancelar', '/api/publico/horario/tok/remarcar', '/api/publico/parar/tok', '/api/publico/pedido/tok', '/api/publico/entrar/tok'];
  const leituras = ['/api/eu', '/api/auditoria', '/api/saude', `/api/publico/cartao/tok-fuzz-123456`, '/api/publico/cartao/x', '/api/publico/presente/x', `/api/publico/salao/${slug}`, '/api/publico/salao/%00', `/api/publico/foto/${slug}/..%2f..%2fetc`, `/api/publico/foto/${slug}/abc`, `/api/publico/horarios/${slug}?data=x&servico=%00`, `/api/publico/horario/tok`, '/api/publico/meus-dados/tok', '/api/%', '/api/../../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/src/../server/store.js', '/c/%00', '/g/%', '/m/' + 'a'.repeat(5000)];

  const falhas = []; let total = 0;
  const GRANDE = /x{100000}|y{100000}/; // corpo acima do limite: o servidor responde 413 e fecha a conexão, então o cliente pode ver a conexão cair
  // Repete 1x em conexão nova: a conexão reaproveitada pode ter sido fechada pelo servidor após um 413.
  const checar = async (rotulo, fazer, grande = false) => {
    total++;
    try {
      const r = await fazer().catch((e) => { if (e.cause?.code === 'ECONNRESET') return fazer(); throw e; });
      if (r.status >= 500) falhas.push(`${rotulo} -> ${r.status} ${(await r.text()).slice(0, 120)}`);
      else await r.arrayBuffer();
    } catch (e) {
      if (!grande) falhas.push(`${rotulo} -> falha de conexão: ${e.message} ${e.cause?.code || e.cause?.message || ''}`);
    }
  };
  for (const p of [...privadas, ...anonimas]) for (const [i, corpo] of lixo.entries()) {
    const grande = GRANDE.test(JSON.stringify(corpo) ?? '');
    await checar(`POST ${p} lixo#${i} (logada)`, () => post(p, corpo, token), grande);
    await checar(`POST ${p} lixo#${i} (anônima)`, () => post(p, corpo), grande);
  }
  for (const p of [...privadas, ...anonimas]) {
    await checar(`POST ${p} JSON quebrado`, () => post(p, null, token, '{"a": [1,2,'));
    await checar(`POST ${p} corpo vazio`, () => post(p, null, token, ''));
    await checar(`POST ${p} content-type errado`, () => fetch(base + p, { method: 'POST', headers: { 'content-type': 'text/plain', authorization: 'Bearer ' + token }, body: 'abc' }));
    await checar(`POST ${p} token inválido`, () => post(p, {}, 'x'.repeat(2000)));
  }
  for (const p of leituras) {
    await checar(`GET ${p} (logada)`, () => fetch(base + p, { headers: { authorization: 'Bearer ' + token } }));
    await checar(`GET ${p} (anônima)`, () => fetch(base + p));
  }
  for (const m of ['PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD']) await checar(`${m} /api/sync`, () => fetch(base + '/api/sync', { method: m, headers: { authorization: 'Bearer ' + token } }));
  const vivo = await fetch(base + '/api/saude');
  assert.equal(vivo.status, 200, 'servidor não respondeu depois da bateria');
  await new Promise((r) => srv.close(r));
  assert.deepEqual(falhas, [], `${falhas.length} respostas 5xx/falhas em ${total} requisições:\n` + falhas.slice(0, 25).join('\n'));
  assert.ok(total > 500, 'bateria pequena demais: ' + total);

});
