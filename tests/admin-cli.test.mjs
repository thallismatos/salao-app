import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync, readFileSync, copyFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { abrirBanco } from '../server/store.js';
import { criarCifra } from '../server/cripto.js';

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

test('backup criptografado restaura dados de uma cópia externa simulada', () => {
  const env = ambiente();
  const chave = randomBytes(32).toString('hex');
  const executar = (dados, ...args) => spawnSync(process.execPath, ['--no-warnings', admin, ...args], {
    encoding: 'utf8',
    env: { ...process.env, NODE_ENV: 'test', DATA_DIR: dados, SALAO_CHAVE: chave },
  });
  try {
    const banco = abrirBanco(env.banco, { chave });
    let id;
    try {
      id = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
      banco.sincronizar(id, 0, [{
        tipo: 'clientes', id: 'cliente-1', atualizado: 1, apagado: false,
        dados: { id: 'cliente-1', nome: 'Cliente fictícia de recuperação' },
      }]);
    } finally { banco.fechar(); }

    const backup = join(env.raiz, 'backup.db');
    const copia = executar(env.dados, 'backup', backup);
    assert.equal(copia.status, 0, copia.stderr + copia.stdout);
    const remoto = join(env.raiz, 'remoto-simulado');
    mkdirSync(remoto);
    const externo = join(remoto, 'backup.db');
    copyFileSync(backup, externo);
    assert.equal(readFileSync(externo).includes(Buffer.from('Cliente fictícia de recuperação')), false);

    const destino = join(env.raiz, 'restaurado');
    const restauracao = executar(destino, 'restaurar', externo);
    assert.equal(restauracao.status, 0, restauracao.stderr + restauracao.stdout);
    const restaurado = abrirBanco(join(destino, 'salao.db'), { chave });
    try {
      assert.equal(restaurado.db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
      assert.equal(restaurado.lista(id, 'clientes')[0].nome, 'Cliente fictícia de recuperação');
      const cifrado = restaurado.db.prepare("SELECT dados FROM registros WHERE tipo = 'clientes'").get().dados;
      assert.match(cifrado, /^v1:/);
      assert.throws(() => criarCifra(randomBytes(32).toString('hex')).decifrar(cifrado));
    } finally { restaurado.fechar(); }
  } finally { env.limpar(); }
});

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


test('exportação administrativa contém somente os dados da conta solicitada', () => {
  const env = ambiente();
  try {
    const banco = abrirBanco(env.banco);
    const alvo = banco.criarUsuario({ email: 'alvo@exemplo.com', senha: 'hash', slug: 'alvo', salao: 'Alvo' });
    const outra = banco.criarUsuario({ email: 'outra@exemplo.com', senha: 'hash', slug: 'outra', salao: 'Outra' });
    banco.sincronizar(alvo, 0, [{
      tipo: 'clientes', id: 'cliente-alvo',
      dados: { id: 'cliente-alvo', nome: 'Cliente da conta alvo' },
      atualizado: 1, apagado: false,
    }]);
    banco.sincronizar(outra, 0, [{
      tipo: 'clientes', id: 'cliente-outra',
      dados: { id: 'cliente-outra', nome: 'Dado privado de outra conta' },
      atualizado: 1, apagado: false,
    }]);
    banco.fechar();

    const arquivo = join(env.raiz, 'exportacao.json');
    const resultado = env.executar('exportar', 'alvo@exemplo.com', arquivo);
    assert.equal(resultado.status, 0, resultado.stderr + resultado.stdout);

    const exportado = JSON.parse((readFileSync(arquivo, 'utf8')));
    assert.equal(exportado.conta.email, 'alvo@exemplo.com');
    assert.deepEqual(exportado.registros.map((r) => r.dados.nome), ['Cliente da conta alvo']);
    assert.equal(JSON.stringify(exportado).includes('Dado privado de outra conta'), false);
  } finally {
    env.limpar();
  }
});

test('revogação de sessões atinge a conta escolhida e o modo de incidente encerra todas', () => {
  const env = ambiente();
  try {
    const banco = abrirBanco(env.banco);
    const alvo = banco.criarUsuario({ email: 'alvo@exemplo.com', senha: 'hash', slug: 'alvo', salao: 'Alvo' });
    const outra = banco.criarUsuario({ email: 'outra@exemplo.com', senha: 'hash', slug: 'outra', salao: 'Outra' });
    const expira = Date.now() + 60_000;
    banco.criarSessao('sessao-alvo', alvo, expira);
    banco.criarSessao('sessao-outra', outra, expira);
    banco.fechar();

    const seletiva = env.executar('revogar-sessoes', 'alvo@exemplo.com');
    assert.equal(seletiva.status, 0, seletiva.stderr + seletiva.stdout);
    let leitura = abrirBanco(env.banco);
    assert.equal(leitura.usuarioDaSessao('sessao-alvo'), null);
    assert.ok(leitura.usuarioDaSessao('sessao-outra'));
    leitura.fechar();

    const reaberto = abrirBanco(env.banco);
    reaberto.criarSessao('sessao-incidente', alvo, Date.now() + 60_000);
    reaberto.fechar();
    const global = env.executar('revogar-sessoes');
    assert.equal(global.status, 0, global.stderr + global.stdout);

    leitura = abrirBanco(env.banco);
    try {
      assert.equal(leitura.usuarioDaSessao('sessao-outra'), null);
      assert.equal(leitura.usuarioDaSessao('sessao-incidente'), null);
    } finally {
      leitura.fechar();
    }
  } finally {
    env.limpar();
  }
});

test('comando de criptografia não inicia sem a chave obrigatória', () => {
  const env = ambiente();
  try {
    const usuarioId = criarConta(env.banco);
    const resultado = env.executar('criptografar');
    assert.notEqual(resultado.status, 0);
    assert.match(resultado.stderr, /Defina SALAO_CHAVE antes/);

    const banco = abrirBanco(env.banco);
    try {
      assert.equal(banco.usuarioPorId(usuarioId).email, 'dona@exemplo.com');
    } finally {
      banco.fechar();
    }
  } finally {
    env.limpar();
  }
});


test('teste de restauração valida a cópia sem modificar o banco de origem', () => {
  const env = ambiente();
  try {
    const usuarioId = criarConta(env.banco);
    const resultado = env.executar('testar-restauracao');
    assert.equal(resultado.status, 0, resultado.stderr + resultado.stdout);
    assert.match(resultado.stdout, /Integridade do backup: ok/);
    assert.match(resultado.stdout, /Contas: 1/);
    assert.match(resultado.stdout, /A cópia abre e tem os dados/);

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


test('restauração de backup preserva cópia do banco ativo quando ele está ilegível', () => {
  const env = ambiente();
  try {
    const usuarioId = criarConta(env.banco);
    const backup = join(env.raiz, 'backup-integro.db');
    const criado = env.executar('backup', backup);
    assert.equal(criado.status, 0, criado.stderr + criado.stdout);

    writeFileSync(env.banco, 'banco ativo corrompido — preservar antes de restaurar');
    const resultado = env.executar('restaurar', backup);
    assert.equal(resultado.status, 0, resultado.stderr + resultado.stdout);

    const nomeAnterior = /banco anterior ficou em (.+?)\. Reinicie o servidor/.exec(resultado.stdout)?.[1];
    assert.ok(nomeAnterior, 'deve informar onde guardou o banco ativo ilegível');
    const preservado = join(env.dados, nomeAnterior);
    assert.ok(existsSync(preservado));
    assert.match(readFileSync(preservado, 'utf8'), /banco ativo corrompido/);

    const restaurado = abrirBanco(env.banco);
    try {
      assert.equal(restaurado.usuarioPorId(usuarioId).email, 'dona@exemplo.com');
      assert.equal(restaurado.lista(usuarioId, 'clientes')[0].nome, 'Antes do backup');
    } finally {
      restaurado.fechar();
    }
  } finally {
    env.limpar();
  }
});
