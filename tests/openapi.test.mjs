import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { criarServidor } from '../server/server.js';

const spec = JSON.parse(readFileSync(new URL('../docs/openapi.json', import.meta.url), 'utf8'));

test('operações correspondem às rotas registradas nos handlers', () => {
  const exatas = new Set();
  const padroes = [];
  for (const nome of ['server.js', 'contas-equipe.js', 'sincronizacao.js', 'paginas-publicas.js']) {
    const codigo = readFileSync(new URL(`../server/${nome}`, import.meta.url), 'utf8');
    for (const m of codigo.matchAll(/\.on\('(GET|POST)', '(\/api\/[^']+)'/g)) exatas.add(`${m[1]} ${m[2]}`);
    for (const m of codigo.matchAll(/rota === '((?:GET|POST) \/api\/[^']+)'/g)) exatas.add(m[1]);
    for (const m of codigo.matchAll(/req\.method (?:===|!==) '(GET|POST)' && url\.pathname === '(\/api\/[^']+)'/g)) exatas.add(`${m[1]} ${m[2]}`);
    for (const m of codigo.matchAll(/req\.method !== '(GET|POST)' \|\| url\.pathname !== '(\/api\/[^']+)'/g)) exatas.add(`${m[1]} ${m[2]}`);
    for (const m of codigo.matchAll(/=\s*\/(\^.*?\$)\//g)) if (m[1].includes('api')) padroes.push(new RegExp(m[1]));
  }
  const operacoes = Object.entries(spec.paths).flatMap(([path, methods]) => Object.keys(methods).map((method) => ({
    template: `${method.toUpperCase()} ${path}`,
    exemplo: `${method.toUpperCase()} ${path.replace(/\{(\w+)\}/g, (_, nome) => nome === 'id' ? '1' : 'abcdef23456789ab')}`,
  })));
  for (const op of operacoes) assert.ok(exatas.has(op.exemplo) || padroes.some((r) => r.test(op.exemplo)), op.template);
  for (const rota of exatas) assert.ok(operacoes.some((op) => op.exemplo === rota), rota);
  for (const padrao of padroes) assert.ok(operacoes.some((op) => padrao.test(op.exemplo)), String(padrao));
});

// Valida o subconjunto de JSON Schema usado pelo gerador.
function validar(schema, value, local) {
  if (schema.anyOf) {
    assert.ok(schema.anyOf.some((s) => { try { validar(s, value, local); return true; } catch { return false; } }), local);
    return;
  }
  const tipos = Array.isArray(schema.type) ? schema.type : [schema.type];
  const tipo = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  assert.ok(tipos.includes(tipo) || (tipo === 'number' && Number.isInteger(value) && tipos.includes('integer')), `${local}: ${tipo}`);
  if (value === null) return;
  if (schema.enum) assert.ok(schema.enum.includes(value), local);
  if (typeof value === 'string') {
    if (schema.minLength !== undefined) assert.ok(value.length >= schema.minLength, local);
    if (schema.maxLength !== undefined) assert.ok(value.length <= schema.maxLength, local);
    if (schema.pattern) assert.match(value, new RegExp(schema.pattern), local);
  }
  if (typeof value === 'number' && schema.minimum !== undefined) assert.ok(value >= schema.minimum, local);
  if (Array.isArray(value)) value.forEach((v, i) => validar(schema.items, v, `${local}[${i}]`));
  else if (tipo === 'object') {
    for (const k of schema.required || []) assert.ok(Object.hasOwn(value, k), `${local}.${k}`);
    for (const [k, s] of Object.entries(schema.properties || {})) if (Object.hasOwn(value, k)) validar(s, value[k], `${local}.${k}`);
  }
}

test('especificação gerada está atualizada e exemplos obedecem aos esquemas', () => {
  const r = spawnSync(process.execPath, ['scripts/gerar-openapi.mjs', '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(spec.openapi, '3.1.0');
  const ids = new Set();
  for (const [path, methods] of Object.entries(spec.paths)) for (const [method, op] of Object.entries(methods)) {
    assert.ok(!ids.has(op.operationId), op.operationId);
    ids.add(op.operationId);
    const nomes = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
    for (const nome of nomes) assert.ok(op.parameters?.some((p) => p.in === 'path' && p.name === nome && p.required), `${method} ${path}: ${nome}`);
    const [arquivo, linha] = op['x-source'].split(':');
    assert.ok(Number(linha) > 0 && Number(linha) <= readFileSync(new URL(`../${arquivo}`, import.meta.url), 'utf8').split(/\r?\n/).length);
    for (const media of Object.values(op.requestBody?.content || {})) validar(media.schema, media.example, `${method} ${path} request`);
    for (const [status, res] of Object.entries(op.responses)) for (const media of Object.values(res.content || {})) {
      if (media.example !== undefined) validar(media.schema, media.example, `${method} ${path} ${status}`);
      for (const example of Object.values(media.examples || {})) validar(media.schema, example.value, `${method} ${path} ${status}`);
    }
  }
  assert.ok(ids.size >= 35);
});

test('gerador HTML renderiza todas as operações do contrato', () => {
  const r = spawnSync(process.execPath, ['scripts/renderizar-openapi.mjs'], { encoding: 'utf8', maxBuffer: 8_000_000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^<!doctype html>/);
  for (const methods of Object.values(spec.paths)) for (const op of Object.values(methods)) {
    assert.ok(r.stdout.includes(`<section id="${op.operationId}">`), op.operationId);
  }
  assert.match(r.stdout, /<\/body><\/html>/);
});

test('cada operação documentada responde pelo status descrito no servidor real', async () => {
  const srv = criarServidor({ dadosDir: ':memory:', limites: false, silencioso: true, forcarHttps: false, cadastroAberto: true });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    for (const [path, methods] of Object.entries(spec.paths)) for (const [method, op] of Object.entries(methods)) {
      const url = new URL(path.replace(/\{([^}]+)\}/g, (_, nome) => nome === 'id' ? '1' : 'abcdef23456789ab'), base);
      for (const p of op.parameters || []) if (p.in === 'query') url.searchParams.set(p.name, p.schema.example);
      const r = await fetch(url, { method: method.toUpperCase(), ...(op.requestBody ? { headers: { 'content-type': 'application/json' }, body: '{}' } : {}) });
      const res = op.responses[r.status];
      assert.ok(res, `${method} ${path}: status ${r.status}`);
      const tipo = r.headers.get('content-type')?.split(';')[0];
      assert.ok(res.content?.[tipo], `${method} ${path}: ${tipo}`);
      if (tipo === 'application/json') validar(res.content[tipo].schema, await r.json(), `${method} ${path} ${r.status}`);
    }
    const cadastro = await fetch(base + '/api/cadastro', { method: 'POST', body: JSON.stringify({ email: 'ana@exemplo.com', senha: 'senha-segura-123', salao: 'Studio Ana', aceite: true }) });
    assert.equal(cadastro.status, 201);
    const sessao = await cadastro.json();
    validar(spec.paths['/api/cadastro'].post.responses[201].content['application/json'].schema, sessao, 'cadastro real');
    for (const [path, method, body] of [['/api/eu', 'get'], ['/api/aparelhos', 'get'], ['/api/equipe', 'get'], ['/api/auditoria', 'get'], ['/api/sync', 'post', { desde: 0, mudancas: [] }]]) {
      const r = await fetch(base + path, { method, headers: { authorization: `Bearer ${sessao.token}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
      assert.equal(r.status, 200, path);
      validar(spec.paths[path][method].responses[200].content['application/json'].schema, await r.json(), path);
    }
    const slug = sessao.usuario.slug;
    const chamar = async (path, template, method = 'get', body) => {
      const r = await fetch(base + path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
      const res = spec.paths[template][method].responses[r.status];
      assert.ok(res, `${path}: ${r.status}`);
      const dados = await r.json();
      validar(res.content['application/json'].schema, dados, path);
      return dados;
    };
    await chamar(`/api/publico/salao/${slug}`, '/api/publico/salao/{slug}');
    await chamar(`/api/publico/horarios/${slug}?servico=Corte&data=2026-03-02`, '/api/publico/horarios/{slug}');
    const { token } = await chamar(`/api/publico/entrar/${slug}`, '/api/publico/entrar/{slug}', 'post', { nome: 'Ana Lima', telefone: '11999991234', consentimento: true });
    await chamar(`/api/publico/cartao/${token}`, '/api/publico/cartao/{token}');
    await chamar(`/api/publico/pedido/${token}`, '/api/publico/pedido/{token}', 'post', { tipo: 'acesso', msg: 'Solicito uma cópia.' });
    await chamar(`/api/publico/parar/${token}`, '/api/publico/parar/{token}', 'post', {});
  } finally { await new Promise((resolve) => srv.close(resolve)); }
});
