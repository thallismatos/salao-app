import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirBanco } from '../server/store.js';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(raiz, 'scripts/admin.mjs');
const chave = 'a'.repeat(64);

function ambiente(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'salao-admin-extra-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { ...process.env, DATA_DIR: dir, NODE_ENV: 'test' };
}

function executar(env, ...args) {
  return spawnSync(process.execPath, ['--no-warnings', cli, ...args], {
    env, encoding: 'utf8', timeout: 15_000,
  });
}

function criarConta(env) {
  const banco = abrirBanco(path.join(env.DATA_DIR, 'salao.db'));
  const id = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'dona', salao: 'Meu Salão' });
  banco.auditar(id, 'login', '127.0.0.1', 'teste');
  banco.fechar();
}

test('CLI: ajuda e comando desconhecido cobrem os caminhos de fallback', (t) => {
  const env = ambiente(t);
  const ajuda = executar(env);
  assert.equal(ajuda.status, 0);
  assert.match(ajuda.stdout, /Comandos:/);
  const desconhecido = executar(env, 'nao-existe');
  assert.equal(desconhecido.status, 1);
  assert.match(desconhecido.stdout, /Comandos:/);
});

test('gerar-chave produz uma chave de 32 bytes em hexadecimal', (t) => {
  const r = executar(ambiente(t), 'gerar-chave');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout.trim(), /^[a-f0-9]{64}$/);
});

test('auditoria imprime eventos da conta e fecha o banco', (t) => {
  const env = ambiente(t);
  criarConta(env);
  const r = executar(env, 'auditoria', 'dona@exemplo.com', '10');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /login/);
  assert.match(r.stdout, /127\.0\.0\.1/);
});

test('expurgo executa a rotina de retenção administrativa', (t) => {
  const env = ambiente(t);
  criarConta(env);
  const r = executar(env, 'expurgo');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /lapides/);
  assert.match(r.stdout, /audit/);
  assert.match(r.stdout, /sessoes/);
});

test('criptografar abre o banco com a chave definida', (t) => {
  const env = ambiente(t);
  criarConta(env);
  env.SALAO_CHAVE = chave;
  const r = executar(env, 'criptografar');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Dados pessoais criptografados/);
});
