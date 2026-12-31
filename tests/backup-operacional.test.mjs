import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { criarServidor } from '../server/server.js';

test('falha de backup é registrada e uma nova tentativa recupera a rotina', async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'salao-bk-falha-'));
  const bloqueio = join(pasta, 'arquivo');
  writeFileSync(bloqueio, 'não é um diretório');
  const backup = { dir: bloqueio, manter: 2, cadaHoras: 24 };
  const mensagens = [];
  t.mock.method(console, 'log', (linha) => mensagens.push(JSON.parse(linha)));
  let servidor;
  try {
    servidor = criarServidor({ dadosDir: join(pasta, 'dados'), backup, silencioso: false, alertaUrl: '' });
    await new Promise((resolve) => servidor.listen(0, resolve));
    servidor.rotinas();
    assert.ok(mensagens.some((m) => m.nivel === 'alerta' && m.evento.startsWith('falha no backup:')));
    assert.ok(!mensagens.some((m) => m.evento === 'backup_ok'));
    backup.dir = join(pasta, 'backups');
    servidor.rotinas();
    const sucesso = mensagens.find((m) => m.evento === 'backup_ok');
    assert.ok(sucesso);
    const db = new DatabaseSync(join(backup.dir, sucesso.arquivo), { readOnly: true });
    try { assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok'); }
    finally { db.close(); }
  } finally {
    if (servidor?.listening) await new Promise((resolve) => servidor.close(resolve));
    rmSync(pasta, { recursive: true, force: true });
  }
});
