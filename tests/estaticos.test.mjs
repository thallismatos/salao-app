import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { criarServidor } from '../server/server.js';

test('endereços com codificação inválida respondem 400 (não 500) e caminhos perigosos respondem 404', async () => {
  const srv = criarServidor({ dadosDir: mkdtempSync(join(tmpdir(), 'salao-')), publicDir: fileURLToPath(new URL('../public', import.meta.url)), silencioso: true, limites: false });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    for (const caminho of ['/%', '/g/%', '/m/%E0%A4%A', '/agendar/%zz', '/c/%', '/entrar/%']) {
      assert.equal((await fetch(base + caminho)).status, 400, caminho);
    }
    for (const caminho of ['/%00', '/..%2f..%2fserver/store.js', '/%2e%2e/%2e%2e/etc/passwd', '/src/../server/store.js', '/nao-existe.js']) {
      assert.equal((await fetch(base + caminho)).status, 404, caminho);
    }
    assert.equal((await fetch(base + '/')).status, 200);
    assert.equal((await fetch(base + '/src/app.js')).status, 200);
    assert.equal((await fetch(base + '/api/saude')).status, 200);
  } finally {
    await new Promise((r) => srv.close(r));
  }
});
