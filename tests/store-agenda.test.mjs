import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirBanco } from '../server/store.js';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

function pastaTemporaria() { return mkdtempSync(join(tmpdir(), 'salao-agenda-')); }
function agendamento(id, hora, extra = {}) {
  return { id, clienteId: `cliente-${id}`, data: '2026-12-21', hora, duracao: 60, status: 'Agendado', ...extra };
}
function semConflito(novo, atuais) {
  const inicio = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const a = inicio(novo.hora), b = a + (novo.duracao || 60);
  return !atuais.some((x) => {
    if (x.id === novo.id || x.data !== novo.data || ['Cancelado', 'Faltou'].includes(x.status)) return false;
    const c = inicio(x.hora), d = c + (x.duracao || 60);
    return a < d && c < b;
  });
}

test('duas conexões SQLite no mesmo arquivo não reservam o mesmo horário', () => {
  const dir = pastaTemporaria();
  const caminho = join(dir, 'salao.db');
  const a = abrirBanco(caminho);
  const usuarioId = a.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const b = abrirBanco(caminho);
  try {
    const primeiro = a.gravarAgendamentoSeLivre(usuarioId, agendamento('a1', '10:00'), (atuais) => semConflito(agendamento('a1', '10:00'), atuais));
    const segundo = b.gravarAgendamentoSeLivre(usuarioId, agendamento('b1', '10:00'), (atuais) => semConflito(agendamento('b1', '10:00'), atuais));
    assert.equal(primeiro, true);
    assert.equal(segundo, false);
    assert.equal(a.lista(usuarioId, 'agendamentos').length, 1);
    assert.equal(b.lista(usuarioId, 'agendamentos').length, 1);
  } finally {
    a.fechar(); b.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});

test('conexões SQLite permitem horários distintos e preservam as duas reservas', () => {
  const dir = pastaTemporaria();
  const caminho = join(dir, 'salao.db');
  const a = abrirBanco(caminho);
  const usuarioId = a.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const b = abrirBanco(caminho);
  try {
    for (const [banco, ag] of [[a, agendamento('a1', '10:00')], [b, agendamento('b1', '12:00')]]) {
      assert.equal(banco.gravarAgendamentoSeLivre(usuarioId, ag, (atuais) => semConflito(ag, atuais)), true);
    }
    assert.deepEqual(a.lista(usuarioId, 'agendamentos').map((x) => x.hora).sort(), ['10:00', '12:00']);
  } finally {
    a.fechar(); b.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});

test('falha na validação transacional não deixa gravação parcial', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  try {
    assert.throws(() => banco.gravarAgendamentoSeLivre(usuarioId, agendamento('a1', '10:00'), () => { throw new Error('falha simulada'); }), /falha simulada/);
    assert.deepEqual(banco.lista(usuarioId, 'agendamentos'), []);
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});

test('remarcação transacional ignora o próprio registro ao verificar conflito', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  try {
    const original = agendamento('a1', '10:00');
    assert.equal(banco.gravarAgendamentoSeLivre(usuarioId, original, (atuais) => semConflito(original, atuais)), true);
    const remarcado = { ...original, hora: '11:00' };
    assert.equal(banco.gravarAgendamentoSeLivre(usuarioId, remarcado, (atuais) => semConflito(remarcado, atuais)), true);
    assert.equal(banco.lista(usuarioId, 'agendamentos')[0].hora, '11:00');
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});

test('duas conexões sincronizam revisões sem perder a atualização mais recente', () => {
  const dir = pastaTemporaria();
  const caminho = join(dir, 'salao.db');
  const a = abrirBanco(caminho);
  const usuarioId = a.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const b = abrirBanco(caminho);
  try {
    const base = Date.now();
    const primeira = { tipo: 'agendamentos', id: 'ag1', atualizado: base, apagado: false, dados: agendamento('ag1', '10:00') };
    const segunda = { ...primeira, atualizado: base + 10, dados: agendamento('ag1', '11:00') };
    assert.equal(a.sincronizar(usuarioId, 0, [primeira]).aceitos, 1);
    assert.equal(b.sincronizar(usuarioId, 0, [segunda]).aceitos, 1);
    assert.equal(a.lista(usuarioId, 'agendamentos')[0].hora, '11:00');
    const retorno = b.sincronizar(usuarioId, 0, []);
    assert.ok(retorno.rev >= 2);
    assert.equal(retorno.mudancas.at(-1).dados.hora, '11:00');
  } finally {
    a.fechar(); b.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});

test('sincronização rejeita sobreposição de agenda sem autorização explícita e reverte o lote', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  try {
    const base = Date.now();
    const primeiro = agendamento('a1', '10:00');
    banco.sincronizar(usuarioId, 0, [{ tipo: 'agendamentos', id: primeiro.id, dados: primeiro, atualizado: base, apagado: false }]);
    const segundo = agendamento('b1', '10:30');
    assert.throws(() => banco.sincronizar(usuarioId, 0, [
      { tipo: 'clientes', id: 'c1', dados: { id: 'c1', nome: 'Teste' }, atualizado: base + 1, apagado: false },
      { tipo: 'agendamentos', id: segundo.id, dados: segundo, atualizado: base + 2, apagado: false },
    ]), (erro) => erro.codigo === 'CONFLITO_AGENDA' && /Conflito de agenda/.test(erro.message) && erro.extra?.conflito?.id === 'b1' && erro.extra.conflito.hora === '10:30');
    assert.equal(banco.lista(usuarioId, 'agendamentos').length, 1);
    assert.equal(banco.lista(usuarioId, 'clientes').length, 0, 'o lote inteiro deve sofrer rollback');
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});

test('sincronização aceita conflito intencional uma única vez e não persiste a autorização', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  try {
    const base = Date.now();
    const primeiro = agendamento('a1', '10:00');
    banco.sincronizar(usuarioId, 0, [{ tipo: 'agendamentos', id: primeiro.id, dados: primeiro, atualizado: base, apagado: false }]);
    const segundo = { ...agendamento('b1', '10:30'), conflitoAutorizado: true };
    const resultado = banco.sincronizar(usuarioId, 0, [{ tipo: 'agendamentos', id: segundo.id, dados: segundo, atualizado: base + 1, apagado: false }]);
    assert.equal(resultado.aceitos, 1);
    const salvo = banco.lista(usuarioId, 'agendamentos').find((a) => a.id === 'b1');
    assert.equal(salvo.hora, '10:30');
    assert.equal(Object.hasOwn(salvo, 'conflitoAutorizado'), false);
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});

test('sincronização não considera conflito entre profissionais diferentes', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  try {
    const base = Date.now();
    const primeiro = agendamento('a1', '10:00', { profissionalId: 'p1' });
    const segundo = agendamento('b1', '10:30', { profissionalId: 'p2' });
    banco.sincronizar(usuarioId, 0, [
      { tipo: 'agendamentos', id: primeiro.id, dados: primeiro, atualizado: base, apagado: false },
      { tipo: 'agendamentos', id: segundo.id, dados: segundo, atualizado: base + 1, apagado: false },
    ]);
    assert.equal(banco.lista(usuarioId, 'agendamentos').length, 2);
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});

test('sincronização ignora agendamentos cancelados ao detectar sobreposição', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  try {
    const base = Date.now();
    const primeiro = agendamento('a1', '10:00', { status: 'Cancelado', cancelamentoConfirmado: true, cancelamentoMotivo: 'Solicitação da cliente', cancelamentoResponsavel: 'Dona' });
    const segundo = agendamento('b1', '10:30');
    banco.sincronizar(usuarioId, 0, [
      { tipo: 'agendamentos', id: primeiro.id, dados: primeiro, atualizado: base, apagado: false },
      { tipo: 'agendamentos', id: segundo.id, dados: segundo, atualizado: base + 1, apagado: false },
    ]);
    assert.equal(banco.lista(usuarioId, 'agendamentos').length, 2);
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});


test('migrações incrementais completam colunas ausentes em banco legado e são idempotentes', (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'salao-migracao-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const caminho = join(pasta, 'legado.db');
  const legado = new DatabaseSync(caminho);
  legado.exec(`
    CREATE TABLE usuarios (
      id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, senha TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL, salao TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL, codigo TEXT
    );
    CREATE TABLE sessoes (
      hash TEXT PRIMARY KEY, usuario_id INTEGER NOT NULL, expira INTEGER NOT NULL
    );
    CREATE TABLE registros (
      usuario_id INTEGER NOT NULL, tipo TEXT NOT NULL, id TEXT NOT NULL,
      dados TEXT NOT NULL, atualizado INTEGER NOT NULL, rev INTEGER NOT NULL,
      apagado INTEGER NOT NULL DEFAULT 0
    );
  `);
  legado.close();

  const banco = abrirBanco(caminho);
  try {
    const colunas = (tabela) => banco.db.prepare(`PRAGMA table_info(${tabela})`).all().map((c) => c.name);
    assert.deepEqual(
      ['codigo', 'aceite_em', 'aceite_versao', 'totp_segredo', 'totp_ativo', 'totp_reserva', 'totp_ultimo']
        .filter((nome) => colunas('usuarios').includes(nome)),
      ['codigo', 'aceite_em', 'aceite_versao', 'totp_segredo', 'totp_ativo', 'totp_reserva', 'totp_ultimo'],
    );
    assert.ok(colunas('registros').includes('token'));
    assert.ok(colunas('sessoes').includes('funcionario_id'));
  } finally {
    banco.fechar();
  }

  // Uma segunda abertura não deve tentar recriar colunas já migradas.
  const novamente = abrirBanco(caminho);
  novamente.fechar();
});


test('falha inesperada de ALTER TABLE interrompe a inicialização', (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'salao-migracao-falha-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const caminho = join(pasta, 'invalido.db');
  const legado = new DatabaseSync(caminho);
  legado.exec(`
    CREATE TABLE usuarios (
      id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, senha TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL, salao TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL
    );
    CREATE TABLE registros (
      usuario_id INTEGER NOT NULL, tipo TEXT NOT NULL, id TEXT NOT NULL,
      dados TEXT NOT NULL, atualizado INTEGER NOT NULL, rev INTEGER NOT NULL,
      apagado INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE sessoes_base (hash TEXT, usuario_id INTEGER, expira INTEGER);
    CREATE VIEW sessoes AS SELECT hash, usuario_id, expira FROM sessoes_base;
    PRAGMA user_version = 2;
  `);
  legado.close();

  const codigo = `import { abrirBanco } from './server/store.js'; abrirBanco(${JSON.stringify(caminho)});`;
  const resultado = spawnSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', codigo], {
    cwd: process.cwd(), encoding: 'utf8',
  });
  assert.notEqual(resultado.status, 0, 'a inicialização não pode continuar após falha de schema');
  assert.match(resultado.stderr, /view/i, 'o erro original do SQLite deve permanecer visível');
});
