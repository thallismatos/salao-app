import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirBanco } from '../server/store.js';

const CHAVE = '0123456789abcdef'.repeat(4);
const pasta = () => mkdtempSync(join(tmpdir(), 'salao-migracao-'));

function criarBancoLegado(caminho, { totp = false } = {}) {
  const db = new DatabaseSync(caminho);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE usuarios (
      id INTEGER PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      senha TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      salao TEXT NOT NULL,
      rev INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL
      ${totp ? ', totp_segredo TEXT' : ''}
    );
    CREATE TABLE sessoes (
      hash TEXT PRIMARY KEY,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      expira INTEGER NOT NULL
    );
    CREATE TABLE registros (
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      tipo TEXT NOT NULL,
      id TEXT NOT NULL,
      dados TEXT NOT NULL,
      atualizado INTEGER NOT NULL,
      rev INTEGER NOT NULL,
      apagado INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (usuario_id, tipo, id)
    );
    INSERT INTO usuarios (id, email, senha, slug, salao, rev, criado_em)
      VALUES (1, 'dona@exemplo.com', 'hash', 'studio', 'Studio', 4, '2026-01-01');
    INSERT INTO sessoes (hash, usuario_id, expira) VALUES ('sessao-antiga', 1, 4102444800);
    INSERT INTO registros (usuario_id, tipo, id, dados, atualizado, rev, apagado)
      VALUES
      (1, 'config', 'regras', '{"profissionais":[]}', 100, 4, 0),
      (1, 'clientes', 'cliente1', '{"nome":"Ana","token":"token-legado-123"}', 101, 4, 0),
      (1, 'clientes', 'cliente-apagado', '{"nome":"Pessoa que pediu exclusao","token":"token-apagado"}', 102, 4, 1);
  `);
  db.close();
}

function colunas(db, tabela) {
  return db.prepare(`PRAGMA table_info(${tabela})`).all().map((c) => c.name);
}

test('migra esquema legado, preserva dados ativos e aplica as transformações de privacidade', () => {
  const dir = pasta();
  const caminho = join(dir, 'legado.db');
  criarBancoLegado(caminho);
  const banco = abrirBanco(caminho, { chave: CHAVE });
  try {
    const db = new DatabaseSync(caminho);
    try {
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
      for (const coluna of ['codigo', 'aceite_em', 'aceite_versao', 'totp_segredo', 'totp_ativo', 'totp_reserva', 'totp_ultimo']) {
        assert.ok(colunas(db, 'usuarios').includes(coluna), `usuarios.${coluna}`);
      }
      for (const coluna of ['funcionario_id', 'aparelho', 'criada', 'ultimo_uso']) {
        assert.ok(colunas(db, 'sessoes').includes(coluna), `sessoes.${coluna}`);
      }
      assert.ok(colunas(db, 'registros').includes('token'));
      assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_registros_token'").get());
      assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_registros_rev'").get());
      assert.equal(db.prepare('PRAGMA foreign_key_list(sessoes)').all().some((fk) => fk.table === 'usuarios' && fk.from === 'usuario_id'), true);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessoes').get().n, 1);
      assert.equal(db.prepare('SELECT rev FROM usuarios WHERE id=1').get().rev, 5);
      const ativo = db.prepare("SELECT dados, token FROM registros WHERE id='cliente1'").get();
      assert.match(ativo.dados, /^v1:/, 'dados pessoais ativos devem estar cifrados');
      assert.match(ativo.token, /^h1:/, 'token público deve ser armazenado como hash');
      const apagado = db.prepare("SELECT dados, token FROM registros WHERE id='cliente-apagado'").get();
      assert.equal(apagado.dados, '{}');
      assert.equal(apagado.token, null);
    } finally { db.close(); }

    assert.equal(banco.lista(1, 'clientes').find((c) => c.nome === 'Ana').nome, 'Ana');
    assert.equal(banco.registroPorToken('clientes', 'token-legado-123').dados.nome, 'Ana');
    assert.equal(banco.registroPorToken('clientes', 'token-apagado'), null);
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('reabrir o banco não repete migrações nem altera revisões ou dados', () => {
  const dir = pasta();
  const caminho = join(dir, 'idempotente.db');
  criarBancoLegado(caminho);
  const primeiro = abrirBanco(caminho, { chave: CHAVE });
  primeiro.fechar();
  const db = new DatabaseSync(caminho);
  const antes = db.prepare("SELECT dados, token, rev FROM registros WHERE id='cliente1'").get();
  const revAntes = db.prepare('SELECT rev FROM usuarios WHERE id=1').get().rev;
  db.close();

  const segundo = abrirBanco(caminho, { chave: CHAVE });
  try {
    const verificador = new DatabaseSync(caminho);
    try {
      assert.equal(verificador.prepare('PRAGMA user_version').get().user_version, 2);
      assert.deepEqual(verificador.prepare("SELECT dados, token, rev FROM registros WHERE id='cliente1'").get(), antes);
      assert.equal(verificador.prepare('SELECT rev FROM usuarios WHERE id=1').get().rev, revAntes);
    } finally { verificador.close(); }
  } finally {
    segundo.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('migração cifra segredo TOTP legado uma única vez', () => {
  const dir = pasta();
  const caminho = join(dir, 'totp.db');
  criarBancoLegado(caminho, { totp: true });
  const seed = new DatabaseSync(caminho);
  seed.prepare('UPDATE usuarios SET totp_segredo = ? WHERE id = 1').run('JBSWY3DPEHPK3PXP');
  seed.close();

  const primeiro = abrirBanco(caminho, { chave: CHAVE });
  primeiro.fechar();
  const db = new DatabaseSync(caminho);
  const cifrado = db.prepare('SELECT totp_segredo FROM usuarios WHERE id=1').get().totp_segredo;
  db.close();
  assert.match(cifrado, /^v1:/);

  const segundo = abrirBanco(caminho, { chave: CHAVE });
  try {
    const conferir = new DatabaseSync(caminho);
    try { assert.equal(conferir.prepare('SELECT totp_segredo FROM usuarios WHERE id=1').get().totp_segredo, cifrado); }
    finally { conferir.close(); }
  } finally {
    segundo.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('falha durante a etapa versionada não avança user_version parcialmente', () => {
  const dir = pasta();
  const caminho = join(dir, 'falha.db');
  const seed = new DatabaseSync(caminho);
  seed.exec(`
    CREATE TABLE usuarios (
      id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, senha TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL, salao TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL
    );
    CREATE VIEW sessoes AS SELECT 1 AS hash, 1 AS usuario_id, 1 AS expira;
  `);
  seed.close();

  assert.throws(() => abrirBanco(caminho), /view|table/i);
  const conferir = new DatabaseSync(caminho);
  try {
    assert.equal(conferir.prepare('PRAGMA user_version').get().user_version, 0);
    assert.equal(colunas(conferir, 'usuarios').includes('codigo'), false);
    assert.equal(colunas(conferir, 'usuarios').includes('totp_segredo'), false);
  } finally {
    conferir.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
