import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { abrirBanco } from '../server/store.js';

const admin = fileURLToPath(new URL('../scripts/admin.mjs', import.meta.url));

function ambiente() {
  const raiz = mkdtempSync(join(tmpdir(), 'salao-admin-cli-'));
  const dados = join(raiz, 'data');
  mkdirSync(dados, { recursive: true });
  return {
    raiz,
    dados,
    banco: join(dados, 'salao.db'),
    executar(comando, ...args) {
      return spawnSync(process.execPath, ['--no-warnings', admin, comando, ...args], {
        encoding: 'utf8',
        env: { ...process.env, DATA_DIR: dados, SALAO_CHAVE: '' },
      });
    },
    limpar() { rmSync(raiz, { recursive: true, force: true }); },
  };
}

function criarConta(caminho) {
  const banco = abrirBanco(caminho);
  const id = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  banco.sincronizar(id, 0, [{
    tipo: 'clientes', id: 'cliente-1',
    dados: { id: 'cliente-1', nome: 'Antes do backup' },
    atualizado: 1, apagado: false,
  }]);
  banco.fechar();
  return id;
}

test('backup e restauração preservam a revisão monotônica e restauram os dados do snapshot', () => {
  const env = ambiente();
  try {
    const usuarioId = criarConta(env.banco);
    const backup = join(env.raiz, 'backups', 'snapshot.db');

    const copia = env.executar('backup', backup);
    assert.equal(copia.status, 0, copia.stderr);
    assert.ok(existsSync(backup));

    const banco = abrirBanco(env.banco);
    banco.sincronizar(usuarioId, 0, [{
      tipo: 'clientes', id: 'cliente-1',
      dados: { id: 'cliente-1', nome: 'Depois do backup' },
      atualizado: 2, apagado: false,
    }]);
    const revisaoAtual = banco.usuarioPorId(usuarioId).rev;
    banco.fechar();

    const restauracao = env.executar('restaurar', backup);
    assert.equal(restauracao.status, 0, restauracao.stderr + restauracao.stdout);

    const restaurado = abrirBanco(env.banco);
    try {
      assert.equal(restaurado.lista(usuarioId, 'clientes')[0].nome, 'Antes do backup');
      assert.equal(restaurado.usuarioPorId(usuarioId).rev, revisaoAtual,
        'a restauração não pode fazer os dispositivos perderem a revisão mais recente');
    } finally {
      restaurado.fechar();
    }
  } finally {
    env.limpar();
  }
});

test('backup corrompido é recusado sem alterar o banco ativo', () => {
  const env = ambiente();
  try {
    const usuarioId = criarConta(env.banco);
    const corrompido = join(env.raiz, 'corrompido.db');
    writeFileSync(corrompido, 'isto não é um banco SQLite');

    const resultado = env.executar('restaurar', corrompido);
    assert.notEqual(resultado.status, 0);
    assert.match(resultado.stderr, /Backup inválido ou corrompido/);
    assert.equal(existsSync(env.banco + '.restaurando'), false);

    const banco = abrirBanco(env.banco);
    try {
      assert.equal(banco.usuarioPorId(usuarioId).email, 'dona@exemplo.com');
      assert.equal(banco.lista(usuarioId, 'clientes')[0].nome, 'Antes do backup');
    } finally {
      banco.fechar();
    }
  } finally {
    env.limpar();
  }
});

test('exclusão administrativa exige confirmação explícita', () => {
  const env = ambiente();
  try {
    const usuarioId = criarConta(env.banco);

    const semConfirmacao = env.executar('excluir-conta', 'dona@exemplo.com');
    assert.notEqual(semConfirmacao.status, 0);
    assert.match(semConfirmacao.stderr, /Repita com --confirmo/);

    const banco = abrirBanco(env.banco);
    assert.equal(banco.usuarioPorId(usuarioId).email, 'dona@exemplo.com');
    banco.fechar();

    const confirmada = env.executar('excluir-conta', 'dona@exemplo.com', '--confirmo');
    assert.equal(confirmada.status, 0, confirmada.stderr + confirmada.stdout);

    const depois = abrirBanco(env.banco);
    try {
      assert.equal(depois.usuarioPorId(usuarioId), undefined);
    } finally {
      depois.fechar();
    }
  } finally {
    env.limpar();
  }
});
