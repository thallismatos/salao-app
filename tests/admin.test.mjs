import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirBanco } from '../server/store.js';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(raiz, 'scripts/admin.mjs');
const chave = 'a'.repeat(64);

function ambiente(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'salao-admin-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { ...process.env, DATA_DIR: dir, NODE_ENV: 'test' };
}

function executar(env, ...args) {
  return spawnSync(process.execPath, ['--no-warnings', cli, ...args], {
    env, encoding: 'utf8', timeout: 15_000,
  });
}

function criarConta(env, email = 'dona@exemplo.com') {
  const banco = abrirBanco(path.join(env.DATA_DIR, 'salao.db'));
  const id = banco.criarUsuario({ email, senha: 'hash', slug: email.split('@')[0], salao: 'Meu Salão' });
  banco.auditar(id, 'login', '127.0.0.1', 'teste');
  banco.criarSessao('sessao-hash', id, Date.now() + 60_000, null, 'Teste');
  banco.fechar();
  return id;
}

test('CLI: ajuda não falha e comando desconhecido retorna erro', (t) => {
  const env = ambiente(t);
  const ajuda = executar(env);
  assert.equal(ajuda.status, 0);
  assert.match(ajuda.stdout, /Comandos:/);
  const desconhecido = executar(env, 'nao-existe');
  assert.equal(desconhecido.status, 1);
  assert.match(desconhecido.stdout, /Comandos:/);
});

test('gerar-chave: produz 32 bytes em hexadecimal', (t) => {
  const r = executar(ambiente(t), 'gerar-chave');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout.trim(), /^[a-f0-9]{64}$/);
});

test('verificar-config: aprova configuração crítica completa e reprova valores inválidos', (t) => {
  const env = ambiente(t);
  Object.assign(env, {
    SALAO_CHAVE: chave,
    FORCE_HTTPS: 'true',
    TRUST_PROXY: '1',
    EMPRESA_NOME: 'Meu Salão',
    CONTATO_EMAIL: 'contato@exemplo.com',
    BACKUP_DIR: path.join(env.DATA_DIR, 'backups'),
  });
  const ok = executar(env, 'verificar-config');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /Itens obrigatórios ok/);

  env.SALAO_CHAVE = 'invalida';
  const falha = executar(env, 'verificar-config');
  assert.equal(falha.status, 1);
  assert.match(falha.stdout, /SALAO_CHAVE/);
});

test('backup e testar-restauracao: geram uma cópia íntegra sem alterar o banco de origem', (t) => {
  const env = ambiente(t);
  criarConta(env);
  const destino = path.join(env.DATA_DIR, 'fora', 'backup.db');
  const backup = executar(env, 'backup', destino);
  assert.equal(backup.status, 0, backup.stderr);
  assert.ok(existsSync(destino));
  assert.match(backup.stdout, /Backup gravado/);

  const teste = executar(env, 'testar-restauracao');
  assert.equal(teste.status, 0, teste.stdout + teste.stderr);
  assert.match(teste.stdout, /Integridade do backup: ok/);
  const banco = abrirBanco(path.join(env.DATA_DIR, 'salao.db'));
  assert.ok(banco.usuarioPorEmail('dona@exemplo.com'));
  banco.fechar();
});

test('revogar-sessoes: encerra sessões de uma conta ou de todas as contas', (t) => {
  const env = ambiente(t);
  criarConta(env);
  const uma = executar(env, 'revogar-sessoes', 'dona@exemplo.com');
  assert.equal(uma.status, 0, uma.stderr);
  assert.match(uma.stdout, /Sessões encerradas para/);
  let banco = abrirBanco(path.join(env.DATA_DIR, 'salao.db'));
  assert.equal(banco.db.prepare('SELECT COUNT(*) AS n FROM sessoes').get().n, 0);
  banco.criarSessao('sessao-2', banco.usuarioPorEmail('dona@exemplo.com').id, Date.now() + 60_000);
  banco.fechar();

  const todas = executar(env, 'revogar-sessoes');
  assert.equal(todas.status, 0, todas.stderr);
  assert.match(todas.stdout, /Todas as sessões/);
  banco = abrirBanco(path.join(env.DATA_DIR, 'salao.db'));
  assert.equal(banco.db.prepare('SELECT COUNT(*) AS n FROM sessoes').get().n, 0);
  banco.fechar();
});

test('exportar e auditoria: exportam dados da conta e listam eventos', (t) => {
  const env = ambiente(t);
  criarConta(env);
  const destino = path.join(env.DATA_DIR, 'conta.json');
  const exportacao = executar(env, 'exportar', 'dona@exemplo.com', destino);
  assert.equal(exportacao.status, 0, exportacao.stderr);
  assert.match(exportacao.stdout, /Dados da conta exportados/);
  assert.equal(JSON.parse(readFileSync(destino, 'utf8')).conta.email, 'dona@exemplo.com');

  const auditoria = executar(env, 'auditoria', 'dona@exemplo.com', '10');
  assert.equal(auditoria.status, 0, auditoria.stderr);
  assert.match(auditoria.stdout, /login/);
});

test('excluir-conta exige confirmação explícita e só então remove a conta', (t) => {
  const env = ambiente(t);
  criarConta(env);
  const semConfirmacao = executar(env, 'excluir-conta', 'dona@exemplo.com');
  assert.equal(semConfirmacao.status, 1);
  assert.match(semConfirmacao.stderr, /--confirmo/);
  let banco = abrirBanco(path.join(env.DATA_DIR, 'salao.db'));
  assert.ok(banco.usuarioPorEmail('dona@exemplo.com'));
  banco.fechar();

  const confirmado = executar(env, 'excluir-conta', 'dona@exemplo.com', '--confirmo');
  assert.equal(confirmado.status, 0, confirmado.stderr);
  banco = abrirBanco(path.join(env.DATA_DIR, 'salao.db'));
  assert.equal(banco.usuarioPorEmail('dona@exemplo.com'), undefined);
  banco.fechar();
});

test('criptografar exige chave e abre o banco com criptografia habilitada', (t) => {
  const env = ambiente(t);
  const semChave = executar(env, 'criptografar');
  assert.equal(semChave.status, 1);
  assert.match(semChave.stderr, /Defina SALAO_CHAVE/);

  env.SALAO_CHAVE = chave;
  criarConta(env);
  const r = executar(env, 'criptografar');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Dados pessoais criptografados/);
});

test('expurgo executa a limpeza de retenção sem erro', (t) => {
  const env = ambiente(t);
  criarConta(env);
  const r = executar(env, 'expurgo');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /lapides/);
});
