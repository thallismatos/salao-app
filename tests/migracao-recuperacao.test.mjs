import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirBanco } from '../server/store.js';

const chave = 'b'.repeat(64);
function ambiente(t) {
  const dir = mkdtempSync(join(tmpdir(), 'salao-migracao-recuperacao-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'salao.db');
}

test('migração de privacidade reverte todos os registros quando uma atualização falha', (t) => {
  const caminho = ambiente(t);
  const banco = abrirBanco(caminho);
  const usuarioId = banco.criarUsuario({ email: 'migracao@exemplo.com', senha: 'hash', slug: 'migracao', salao: 'Migração' });
  banco.sincronizar(usuarioId, 0, [
    { tipo: 'clientes', id: 'cliente-1', dados: { id: 'cliente-1', nome: 'Primeira' }, atualizado: 1, apagado: false },
    { tipo: 'clientes', id: 'cliente-2', dados: { id: 'cliente-2', nome: 'Segunda' }, atualizado: 2, apagado: false },
  ]);
  banco.fechar();

  const preparar = new DatabaseSync(caminho);
  preparar.exec(`
    CREATE TRIGGER falhar_segundo_cliente
    BEFORE UPDATE ON registros WHEN OLD.id = 'cliente-2'
    BEGIN SELECT RAISE(ABORT, 'falha simulada na migração de privacidade'); END;
  `);
  const antes = preparar.prepare("SELECT id, dados, token FROM registros WHERE tipo = 'clientes' ORDER BY id").all();
  preparar.close();

  assert.throws(() => abrirBanco(caminho, { chave }), /falha simulada na migração de privacidade/);

  const verificar = new DatabaseSync(caminho);
  try {
    const depois = verificar.prepare("SELECT id, dados, token FROM registros WHERE tipo = 'clientes' ORDER BY id").all();
    assert.deepEqual(depois, antes, 'o primeiro registro não pode ficar cifrado se o segundo falhar');
  } finally {
    verificar.close();
  }
});

test('migração TOTP reverte todos os segredos quando uma atualização falha', (t) => {
  const caminho = ambiente(t);
  const banco = abrirBanco(caminho);
  const primeiro = banco.criarUsuario({ email: 'totp1@exemplo.com', senha: 'hash', slug: 'totp1', salao: 'TOTP 1' });
  const segundo = banco.criarUsuario({ email: 'totp2@exemplo.com', senha: 'hash', slug: 'totp2', salao: 'TOTP 2' });
  banco.fechar();

  const preparar = new DatabaseSync(caminho);
  const gravar = preparar.prepare('UPDATE usuarios SET totp_segredo = ? WHERE id = ?');
  gravar.run('SEGREDO-LEGADO-1', primeiro);
  gravar.run('SEGREDO-LEGADO-2', segundo);
  preparar.exec(`
    CREATE TRIGGER falhar_segundo_totp
    BEFORE UPDATE OF totp_segredo ON usuarios WHEN OLD.id = ${segundo}
    BEGIN SELECT RAISE(ABORT, 'falha simulada na migração TOTP'); END;
  `);
  preparar.close();

  assert.throws(() => abrirBanco(caminho, { chave }), /falha simulada na migração TOTP/);

  const verificar = new DatabaseSync(caminho);
  try {
    const segredos = verificar.prepare('SELECT id, totp_segredo FROM usuarios ORDER BY id').all().map(({ id, totp_segredo }) => ({ id, totp_segredo }));
    assert.deepEqual(segredos, [
      { id: primeiro, totp_segredo: 'SEGREDO-LEGADO-1' },
      { id: segundo, totp_segredo: 'SEGREDO-LEGADO-2' },
    ], 'nenhum segredo pode ficar parcialmente migrado');
  } finally {
    verificar.close();
  }
});
