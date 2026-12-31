import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { abrirBanco } from '../server/store.js';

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


test('sincronização do cliente preserva pedidos pendentes que o servidor já registrou', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  try {
    const base = Date.now();
    const pedidosServidor = [
      { id: 'pedido-1', tipo: 'confirmacao', criadoEm: '2026-12-20T10:00:00.000Z' },
      { id: 'pedido-2', tipo: 'cancelamento', criadoEm: '2026-12-20T11:00:00.000Z' },
    ];

    banco.sincronizar(usuarioId, 0, [{
      tipo: 'clientes', id: 'cliente-1',
      dados: { id: 'cliente-1', nome: 'Ana', pedidos: pedidosServidor },
      atualizado: base, apagado: false,
    }]);

    // O aparelho pode estar com uma cópia antiga e enviar o cliente sem o campo pedidos.
    banco.sincronizar(usuarioId, 0, [{
      tipo: 'clientes', id: 'cliente-1',
      dados: { id: 'cliente-1', nome: 'Ana Maria' },
      atualizado: base + 1, apagado: false,
    }]);

    const salvo = banco.lista(usuarioId, 'clientes').find((c) => c.id === 'cliente-1');
    assert.equal(salvo.nome, 'Ana Maria');
    assert.deepEqual(salvo.pedidos, pedidosServidor);
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});


test('estorno de pacote exige motivo e consumo original existente', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  try {
    const base = Date.now();
    const tentativa = (id, dados) => banco.sincronizar(usuarioId, 0, [{
      tipo: 'estornosPacote', id, dados: { clienteId: 'cliente-1', ...dados },
      atualizado: base + id.length, apagado: false,
    }]);

    assert.throws(
      () => tentativa('estorno-motivo-curto', { consumoId: 'consumo-1', motivo: '  ' }),
      /estorno de pacote inválido/,
    );
    assert.throws(
      () => tentativa('estorno-sem-consumo', { consumoId: 'nao-existe', motivo: 'Correção solicitada' }),
      /consumo original não encontrado/,
    );
    assert.deepEqual(banco.lista(usuarioId, 'estornosPacote'), []);
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});


test('estorno válido de pacote gera trilha de auditoria com motivo e vínculo', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  try {
    const base = Date.now();
    banco.sincronizar(usuarioId, 0, [{
      tipo: 'contratosPacote', id: 'pacote-1',
      dados: { id: 'pacote-1', clienteId: 'cliente-1', total: 4, preco: 200, contratadoEm: '2026-12-29', validade: '2027-12-29' },
      atualizado: base, apagado: false,
    }]);
    banco.sincronizar(usuarioId, 0, [{
      tipo: 'atendimentos', id: 'atendimento-1',
      dados: { id: 'atendimento-1', clienteId: 'cliente-1', pacoteId: 'pacote-1' },
      atualizado: base + 1, apagado: false,
    }]);
    banco.sincronizar(usuarioId, 0, [{
      tipo: 'consumosPacote', id: 'consumo-1',
      dados: { id: 'consumo-1', clienteId: 'cliente-1', pacoteId: 'pacote-1', atendimentoId: 'atendimento-1', tipo: 'consumo' },
      atualizado: base + 1, apagado: false,
    }]);

    const resultado = banco.sincronizar(usuarioId, 0, [{
      tipo: 'estornosPacote', id: 'estorno-1',
      dados: { id: 'estorno-1', clienteId: 'cliente-1', pacoteId: 'pacote-1', consumoId: 'consumo-1', motivo: 'Correção solicitada pela cliente', responsavel: 'Pessoa falsa', registradoEm: '1900-01-01T00:00:00.000Z' },
      atualizado: base + 2, apagado: false,
    }]);

    assert.equal(resultado.aceitos, 1);
    const estornoSalvo = banco.lista(usuarioId, 'estornosPacote')[0];
    assert.equal(estornoSalvo.responsavel, 'dona', 'autoria é derivada pelo servidor');
    assert.notEqual(estornoSalvo.registradoEm, '1900-01-01T00:00:00.000Z', 'timestamp do aparelho não é confiável');
    const evento = banco.auditoriaDe(usuarioId).find((x) => x.evento === 'pacote_consumo_estornado');
    assert.ok(evento, 'estorno deve gerar evento de auditoria');
    const detalhe = JSON.parse(evento.detalhe);
    assert.deepEqual(
      [detalhe.id, detalhe.consumoId, detalhe.motivo, detalhe.responsavel],
      ['estorno-1', 'consumo-1', 'Correção solicitada pela cliente', 'dona'],
    );
    assert.throws(() => banco.sincronizar(usuarioId, 0, [{
      tipo: 'estornosPacote', id: 'estorno-duplicado',
      dados: { id: 'estorno-duplicado', clienteId: 'cliente-1', pacoteId: 'pacote-1', consumoId: 'consumo-1', motivo: 'Segundo estorno' },
      atualizado: base + 3, apagado: false,
    }]), /consumo já estornado/);
    assert.throws(() => banco.sincronizar(usuarioId, 0, [{
      tipo: 'estornosPacote', id: 'estorno-pacote-errado',
      dados: { id: 'estorno-pacote-errado', clienteId: 'cliente-1', pacoteId: 'outro-pacote', consumoId: 'consumo-1', motivo: 'Pacote incorreto' },
      atualizado: base + 4, apagado: false,
    }]), /não pertence ao pacote original/);
    assert.throws(() => banco.sincronizar(usuarioId, 0, [{
      tipo: 'estornosPacote', id: 'estorno-cliente-errado',
      dados: { id: 'estorno-cliente-errado', clienteId: 'outra-cliente', pacoteId: 'pacote-1', consumoId: 'consumo-1', motivo: 'Cliente incorreta' },
      atualizado: base + 5, apagado: false,
    }]), /não pertence à cliente do consumo/);
    assert.throws(() => banco.sincronizar(usuarioId, 0, [{
      tipo: 'estornosPacote', id: 'estorno.com.ponto',
      dados: { id: 'estorno.com.ponto', clienteId: 'cliente-1', pacoteId: 'pacote-1', consumoId: 'consumo-1', motivo: 'ID inválido' },
      atualizado: base + 6, apagado: false,
    }]), /id inválido/);
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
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

test('servidor respeita validade civil e desconta sessões migradas antes de aceitar consumo', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'), { fusoHorario: 'America/Sao_Paulo' });
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  try {
    const partes = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(new Date()).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]));
    const hoje = `${partes.year}-${partes.month}-${partes.day}`;
    const base = Date.now();
    const contrato = {
      id: 'contrato-migrado', clienteId: 'cliente-1', total: 4, usadasMigradas: 3, preco: 200,
      contratadoEm: `${hoje}T10:00:00.000Z`, validade: hoje, validadeEm: `${hoje}T00:00:00.000Z`,
    };
    banco.sincronizar(usuarioId, 0, [{
      tipo: 'contratosPacote', id: contrato.id, dados: contrato, atualizado: base, apagado: false,
    }]);
    const consumo = (id, atualizado) => ({
      tipo: 'consumosPacote', id, dados: {
        id, clienteId: 'cliente-1', pacoteId: contrato.id, atendimentoId: `atendimento-${id}`, tipo: 'conclusao',
      }, atualizado, apagado: false,
    });
    banco.sincronizar(usuarioId, 0, ['consumo-1', 'consumo-2'].map((id, i) => ({
      tipo: 'atendimentos', id: `atendimento-${id}`, atualizado: base + i + 1, apagado: false,
      dados: { id: `atendimento-${id}`, clienteId: 'cliente-1', pacoteId: contrato.id },
    })));
    assert.equal(banco.sincronizar(usuarioId, 0, [consumo('consumo-1', base + 1)]).aceitos, 1);
    assert.throws(() => banco.sincronizar(usuarioId, 0, [consumo('consumo-2', base + 2)]), /pacote sem sessão disponível/);
    assert.equal(banco.lista(usuarioId, 'consumosPacote').length, 1);
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});

// Regressões portadas da linha de integridade concorrente.
test('registros append-only reconhecem repetição idêntica e rejeitam colisão de ID', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const base = Date.now();
  const cliente = { tipo: 'clientes', id: 'c1', atualizado: base, apagado: false, dados: { id: 'c1', nome: 'Ana' } };
  const intencao = (estado, atualizado) => ({
    tipo: 'intencoesRenovacao', id: 'int1', atualizado, apagado: false,
    dados: { id: 'int1', clienteId: 'c1', pacoteId: 'p1', estado, observacao: 'Retorno' },
  });
  try {
    banco.sincronizar(usuarioId, 0, [cliente]);
    const primeira = banco.sincronizar(usuarioId, 0, [intencao('pensando', base + 1)]);
    assert.equal(primeira.aceitos, 1);
    const repetida = banco.sincronizar(usuarioId, primeira.rev, [intencao('pensando', base + 2)]);
    assert.equal(repetida.aceitos, 0, 'reenvio idempotente não representa nova gravação');
    assert.equal(repetida.canonicos.length, 1, 'o registro canônico é devolvido para reconciliação');
    assert.equal(repetida.canonicos[0].dados.estado, 'pensando');
    assert.equal(banco.lista(usuarioId, 'intencoesRenovacao').length, 1);
    assert.throws(
      () => banco.sincronizar(usuarioId, 0, [intencao('vai_renovar', base + 3)]),
      /conflito de idempotência/,
    );
    assert.equal(banco.lista(usuarioId, 'intencoesRenovacao')[0].estado, 'pensando');
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});



test('servidor bloqueia exclusão de cliente com histórico de pacotes', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const agora = Date.now();
  const m = (tipo, id, dados, n = 0) => ({ tipo, id, atualizado: agora + n, apagado: false, dados: { id, ...dados } });
  try {
    banco.sincronizar(usuarioId, 0, [
      m('clientes', 'c1', { nome: 'Ana', pacotes: [{ id: 'leg1', nome: 'Legado', total: 4, usadas: 1, preco: 100, validade: '2027-01-31' }] }),
    ]);
    assert.throws(
      () => banco.sincronizar(usuarioId, 0, [{ ...m('clientes', 'c1', {}, 1), apagado: true }]),
      /histórico de pacotes; exclusão bloqueada/,
    );
    assert.equal(banco.lista(usuarioId, 'clientes').some((x) => x.id === 'c1'), true);
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});


test('servidor preserva pacote legado vinculado a contrato migrado', () => {
  const banco = abrirBanco(':memory:');
  try {
    const uid = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
    const base = Date.now();
    const m = (tipo, id, dados, n) => ({ tipo, id, dados: { id, ...dados }, atualizado: base + n, apagado: false });
    const legado = { id: 'leg1', total: 4, usadas: 0, preco: 100, validade: '2099-01-31' };
    banco.sincronizar(uid, 0, [
      m('clientes', 'c1', { nome: 'Ana', pacotes: [legado] }, 0),
      m('contratosPacote', 'p1', {
        clienteId: 'c1', total: 4, usadasMigradas: 0, preco: 100,
        contratadoEm: '2026-12-01', validade: '2099-01-31', migradoDe: 'leg1',
      }, 1),
    ]);
    assert.throws(() => banco.sincronizar(uid, 0, [
      m('clientes', 'c1', { nome: 'Ana', pacotes: [] }, 2),
    ]), /pacote legado possui histórico ou contrato migrado/);
    assert.deepEqual(banco.lista(uid, 'clientes')[0].pacotes, [legado]);
  } finally { banco.fechar(); }
});

test('contrato consumido não pode ser excluído nem ter identidade ou quantidade alteradas', () => {
  const banco = abrirBanco(':memory:');
  try {
    const uid = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
    const base = Date.now();
    const m = (tipo, id, dados, n) => ({ tipo, id, dados: { id, ...dados }, atualizado: base + n, apagado: false });
    const contrato = {
      clienteId: 'c1', total: 4, usadasMigradas: 1, preco: 200,
      contratadoEm: '2026-12-01', validade: '2099-01-31',
    };
    banco.sincronizar(uid, 0, [
      m('clientes', 'c1', { nome: 'Ana' }, 0),
      m('contratosPacote', 'p1', contrato, 1),
      m('atendimentos', 'at1', { clienteId: 'c1', pacoteId: 'p1' }, 2),
      m('consumosPacote', 'cons1', { clienteId: 'c1', pacoteId: 'p1', atendimentoId: 'at1', tipo: 'conclusao' }, 3),
    ]);
    assert.throws(() => banco.sincronizar(uid, 0, [
      { ...m('contratosPacote', 'p1', contrato, 4), apagado: true },
    ]), /contrato de pacote não pode ser excluído/);
    for (const alteracao of [{ clienteId: 'c2' }, { total: 6 }, { usadasMigradas: 2 }, { preco: 300 }]) {
      assert.throws(() => banco.sincronizar(uid, 0, [
        m('contratosPacote', 'p1', { ...contrato, ...alteracao }, 5),
      ]), /identidade e quantidade do contrato não podem mudar/);
    }
    const [salvo] = banco.lista(uid, 'contratosPacote');
    assert.equal(salvo.clienteId, 'c1');
    assert.equal(salvo.total, 4);
    assert.equal(salvo.usadasMigradas, 1);
    assert.equal(salvo.preco, 200);
  } finally { banco.fechar(); }
});

test('processos concorrentes não consomem a última sessão do mesmo pacote duas vezes', async () => {
  const dir = pastaTemporaria();
  const caminho = join(dir, 'salao.db');
  const banco = abrirBanco(caminho);
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const agora = Date.now();
  const m = (tipo, id, dados, n = 0) => ({ tipo, id, atualizado: agora + n, apagado: false, dados: { id, ...dados } });
  try {
    banco.sincronizar(usuarioId, 0, [
      m('clientes', 'c1', { nome: 'Ana' }),
      m('contratosPacote', 'p1', { clienteId: 'c1', nome: 'Sessão única', total: 1, preco: 100, contratadoEm: '2026-12-01', validade: '2027-12-31', validadeEm: '2027-12-31' }, 1),
      m('atendimentos', 'at1', { clienteId: 'c1', pacoteId: 'p1', data: '2026-12-29', valor: 100 }, 2),
      m('atendimentos', 'at2', { clienteId: 'c1', pacoteId: 'p1', data: '2026-12-29', valor: 100 }, 3),
    ]);
  } finally {
    banco.fechar();
  }
  const codigo = `
    import { abrirBanco } from './server/store.js';
    const [arquivo, usuarioId, payloadJson] = process.argv.slice(1);
    const m = JSON.parse(payloadJson);
    const banco = abrirBanco(arquivo);
    try {
      banco.sincronizar(Number(usuarioId), 0, [m]);
      process.stdout.write('aceito');
    } catch (erro) {
      process.stderr.write(String(erro.message || erro));
      process.exitCode = 1;
    } finally {
      banco.fechar();
    }
  `;
  const executar = (id, atendimentoId) => new Promise((resolve) => {
    const payload = {
      tipo: 'consumosPacote', id, atualizado: Date.now(), apagado: false,
      dados: { id, clienteId: 'c1', pacoteId: 'p1', atendimentoId, data: '2026-12-29', tipo: 'conclusao' },
    };
    const filho = spawn(process.execPath, ['--input-type=module', '-e', codigo, caminho, String(usuarioId), JSON.stringify(payload)], { cwd: process.cwd() });
    let stdout = '', stderr = '';
    filho.stdout.on('data', (x) => { stdout += x; });
    filho.stderr.on('data', (x) => { stderr += x; });
    filho.on('close', (code) => resolve({ code, stdout, stderr }));
  });
  try {
    const resultados = await Promise.all([executar('cons-concorrente-a', 'at1'), executar('cons-concorrente-b', 'at2')]);
    assert.equal(resultados.filter((x) => x.code === 0).length, 1, JSON.stringify(resultados));
    assert.equal(resultados.filter((x) => x.code !== 0 && /pacote sem sessão disponível/.test(x.stderr)).length, 1, JSON.stringify(resultados));
    const leitura = abrirBanco(caminho);
    try { assert.equal(leitura.lista(usuarioId, 'consumosPacote').length, 1); }
    finally { leitura.fechar(); }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test('processos concorrentes não recebem acima do saldo do atendimento', async () => {
  const dir = pastaTemporaria();
  const caminho = join(dir, 'salao.db');
  const banco = abrirBanco(caminho);
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const agora = Date.now();
  const atendimento = { tipo: 'atendimentos', id: 'at-fin-conc', atualizado: agora, apagado: false, dados: { id: 'at-fin-conc', clienteId: 'c1', data: '2026-12-29', servico: 'Manutenção', valor: 100, pagamento: 'Fiado' } };
  try {
    banco.sincronizar(usuarioId, 0, [atendimento]);
  } finally {
    banco.fechar();
  }
  const codigo = `
    import { abrirBanco } from './server/store.js';
    const [arquivo, usuarioId, payloadJson] = process.argv.slice(1);
    const m = JSON.parse(payloadJson);
    const banco = abrirBanco(arquivo);
    try {
      banco.sincronizar(Number(usuarioId), 0, [m]);
      process.stdout.write('aceito');
    } catch (erro) {
      process.stderr.write(String(erro.message || erro));
      process.exitCode = 1;
    } finally {
      banco.fechar();
    }
  `;
  const executar = (id) => new Promise((resolve) => {
    const payload = {
      tipo: 'recebimentos', id, atualizado: Date.now(), apagado: false,
      dados: { id, atendimentoId: 'at-fin-conc', valor: 60, metodo: 'PIX', data: '2026-12-29', origem: 'caixa' },
    };
    const filho = spawn(process.execPath, ['--input-type=module', '-e', codigo, caminho, String(usuarioId), JSON.stringify(payload)], { cwd: process.cwd() });
    let stdout = '', stderr = '';
    filho.stdout.on('data', (x) => { stdout += x; });
    filho.stderr.on('data', (x) => { stderr += x; });
    filho.on('close', (code) => resolve({ code, stdout, stderr }));
  });
  try {
    const resultados = await Promise.all([executar('rec-concorrente-a'), executar('rec-concorrente-b')]);
    assert.equal(resultados.filter((x) => x.code === 0).length, 1, JSON.stringify(resultados));
    assert.equal(resultados.filter((x) => x.code !== 0 && /recebimento maior que o saldo do atendimento/.test(x.stderr)).length, 1, JSON.stringify(resultados));
    const leitura = abrirBanco(caminho);
    try { assert.equal(leitura.lista(usuarioId, 'recebimentos').length, 1); }
    finally { leitura.fechar(); }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});



test('estorno de pacote é idempotente por conteúdo e rejeita colisão do mesmo ID', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const base = Date.now();
  const contrato = {
    tipo: 'contratosPacote', id: 'pacote-estorno-idem', atualizado: base, apagado: false,
    dados: { id: 'pacote-estorno-idem', clienteId: 'cliente-estorno-idem', total: 4, preco: 200, contratadoEm: '2026-12-01', validade: '2027-12-01' },
  };
  const consumo = {
    tipo: 'consumosPacote', id: 'consumo-estorno-idem', atualizado: base + 1, apagado: false,
    dados: { id: 'consumo-estorno-idem', clienteId: 'cliente-estorno-idem', pacoteId: 'pacote-estorno-idem', atendimentoId: 'at-estorno-idem', tipo: 'conclusao' },
  };
  const estorno = (motivo, atualizado) => ({
    tipo: 'estornosPacote', id: 'estorno-idem', atualizado, apagado: false,
    dados: { id: 'estorno-idem', clienteId: 'cliente-estorno-idem', pacoteId: 'pacote-estorno-idem', consumoId: 'consumo-estorno-idem', motivo },
  });
  try {
    banco.sincronizar(usuarioId, 0, [contrato, {
      tipo: 'atendimentos', id: 'at-estorno-idem', atualizado: base, apagado: false,
      dados: { id: 'at-estorno-idem', clienteId: 'cliente-estorno-idem', pacoteId: 'pacote-estorno-idem' },
    }, consumo]);
    const primeira = banco.sincronizar(usuarioId, 0, [estorno('Correção solicitada pela cliente', base + 2)]);
    assert.equal(primeira.aceitos, 1);

    const repetida = banco.sincronizar(usuarioId, primeira.rev, [estorno('Correção solicitada pela cliente', base + 3)]);
    assert.equal(repetida.aceitos, 0, 'reenvio idêntico não cria outro evento');
    assert.equal(repetida.canonicos.length, 1, 'servidor devolve o estorno canônico para reconciliação');
    assert.equal(repetida.canonicos[0].dados.motivo, 'Correção solicitada pela cliente');
    assert.equal(banco.lista(usuarioId, 'estornosPacote').length, 1);

    assert.throws(
      () => banco.sincronizar(usuarioId, 0, [estorno('Motivo diferente para o mesmo ID', base + 4)]),
      /conflito de idempotência/,
    );
    assert.equal(banco.lista(usuarioId, 'estornosPacote')[0].motivo, 'Correção solicitada pela cliente');
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});


test('servidor impede excluir atendimento com recebimento e reduzir valor abaixo do recebido', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'protecao@exemplo.com', senha: 'hash', slug: 'protecao', salao: 'Proteção' });
  const base = Date.now();
  const atendimento = {
    tipo: 'atendimentos', id: 'at-fin-protegido', atualizado: base, apagado: false,
    dados: { id: 'at-fin-protegido', clienteId: 'c1', data: '2026-12-30', servico: 'Manutenção', valor: 100, pagamento: 'Fiado' },
  };
  try {
    banco.sincronizar(usuarioId, 0, [atendimento]);
    banco.sincronizar(usuarioId, 0, [{
      tipo: 'recebimentos', id: 'rec-protegido', atualizado: base + 1, apagado: false,
      dados: { id: 'rec-protegido', atendimentoId: 'at-fin-protegido', valor: 80, metodo: 'PIX', data: '2026-12-30', origem: 'caixa' },
    }]);

    assert.throws(() => banco.sincronizar(usuarioId, 0, [{
      ...atendimento, atualizado: base + 2, apagado: true,
    }]), /atendimento com recebimentos ou sinal vinculado não pode ser excluído/);

    assert.throws(() => banco.sincronizar(usuarioId, 0, [{
      ...atendimento, atualizado: base + 3,
      dados: { ...atendimento.dados, valor: 10 },
    }]), /atendimento com vínculo financeiro ou de agenda não permite alterar os dados do serviço/);
    assert.equal(banco.lista(usuarioId, 'atendimentos')[0].valor, 100, 'valor original permanece preservado');

    const nota = banco.sincronizar(usuarioId, 0, [{
      ...atendimento, atualizado: base + 4,
      dados: { ...atendimento.dados, nota: 5 },
    }]);
    assert.equal(nota.aceitos, 1, 'edição não financeira legítima permanece disponível');
    assert.equal(banco.lista(usuarioId, 'atendimentos')[0].nota, 5);
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('servidor impede excluir atendimento vinculado à agenda mesmo sem recebimento', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'agenda-vinculo@exemplo.com', senha: 'hash', slug: 'agenda-vinculo', salao: 'Agenda' });
  const base = Date.now();
  const atendimento = {
    tipo: 'atendimentos', id: 'at-agenda-vinculo', atualizado: base + 1, apagado: false,
    dados: { id: 'at-agenda-vinculo', clienteId: 'c1', agendamentoId: 'ag-vinculado', data: '2026-12-30', servico: 'Manutenção', valor: 100, pagamento: 'PIX' },
  };
  try {
    banco.sincronizar(usuarioId, 0, [{
      tipo: 'agendamentos', id: 'ag-vinculado', atualizado: base, apagado: false,
      dados: { id: 'ag-vinculado', clienteId: 'c1', atendimentoId: 'at-agenda-vinculo', data: '2026-12-30', hora: '12:00', duracao: 60, status: 'Concluído' },
    }]);
    banco.sincronizar(usuarioId, 0, [atendimento]);
    assert.throws(() => banco.sincronizar(usuarioId, 0, [{
      ...atendimento, atualizado: base + 2, apagado: true,
    }]), /atendimento vinculado à agenda não pode ser excluído/);
    assert.equal(banco.lista(usuarioId, 'atendimentos').length, 1);
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});


test('recebimento de saldo vinculado à agenda não é tratado como recebimento do sinal', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'saldo-agenda@exemplo.com', senha: 'hash', slug: 'saldo-agenda', salao: 'Saldo' });
  const base = Date.now();
  try {
    banco.sincronizar(usuarioId, 0, [{
      tipo: 'agendamentos', id: 'ag-saldo', atualizado: base, apagado: false,
      dados: { id: 'ag-saldo', clienteId: 'c1', data: '2026-12-30', hora: '12:00', duracao: 60, status: 'Agendado', sinal: 50 },
    }]);
    const resultado = banco.sincronizar(usuarioId, 0, [{
      tipo: 'recebimentos', id: 'rec-saldo-ag', atualizado: base + 1, apagado: false,
      dados: { id: 'rec-saldo-ag', agendamentoId: 'ag-saldo', valor: 80, metodo: 'PIX', data: '2026-12-30', origem: 'saldo-agendamento' },
    }]);
    assert.equal(resultado.aceitos, 1, 'saldo pode superar o valor do sinal sem ser classificado como sinal');
    assert.equal(banco.lista(usuarioId, 'recebimentos')[0].origem, 'saldo-agendamento');
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});


test('servidor limita a soma de recebimentos de sinal à origem sinal-agendamento', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'sinal-limite@exemplo.com', senha: 'hash', slug: 'sinal-limite', salao: 'Sinal' });
  const base = Date.now();
  try {
    banco.sincronizar(usuarioId, 0, [{
      tipo: 'agendamentos', id: 'ag-sinal-limite', atualizado: base, apagado: false,
      dados: { id: 'ag-sinal-limite', clienteId: 'c1', data: '2026-12-30', hora: '12:00', duracao: 60, status: 'Agendado', sinal: 50 },
    }]);
    banco.sincronizar(usuarioId, 0, [{
      tipo: 'recebimentos', id: 'rec-sinal-1', atualizado: base + 1, apagado: false,
      dados: { id: 'rec-sinal-1', agendamentoId: 'ag-sinal-limite', valor: 50, metodo: 'PIX', data: '2026-12-30', origem: 'sinal-agendamento' },
    }]);
    assert.throws(() => banco.sincronizar(usuarioId, 0, [{
      tipo: 'recebimentos', id: 'rec-sinal-2', atualizado: base + 2, apagado: false,
      dados: { id: 'rec-sinal-2', agendamentoId: 'ag-sinal-limite', valor: 50, metodo: 'PIX', data: '2026-12-30', origem: 'sinal-agendamento' },
    }]), /recebimento maior que o sinal do agendamento/);
    assert.equal(banco.lista(usuarioId, 'recebimentos').length, 1);
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});


test('recebimento de sinal aceita agendamento criado no mesmo lote de sincronização', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'sinal-lote@exemplo.com', senha: 'hash', slug: 'sinal-lote', salao: 'Sinal lote' });
  const base = Date.now();
  try {
    const resultado = banco.sincronizar(usuarioId, 0, [
      {
        tipo: 'agendamentos', id: 'ag-sinal-lote', atualizado: base, apagado: false,
        dados: { id: 'ag-sinal-lote', clienteId: 'c1', data: '2026-12-30', hora: '12:00', duracao: 60, status: 'Agendado', sinal: 50 },
      },
      {
        tipo: 'recebimentos', id: 'rec-sinal-lote', atualizado: base + 1, apagado: false,
        dados: { id: 'rec-sinal-lote', agendamentoId: 'ag-sinal-lote', valor: 50, metodo: 'PIX', data: '2026-12-30', origem: 'sinal-agendamento' },
      },
    ]);
    assert.equal(resultado.aceitos, 2);
    assert.equal(banco.lista(usuarioId, 'recebimentos').length, 1);
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});


test('servidor preserva vínculo de agenda declarado no atendimento mesmo sem linha ativa da agenda', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'agenda-orfa@exemplo.com', senha: 'hash', slug: 'agenda-orfa', salao: 'Agenda' });
  const base = Date.now();
  const atendimento = {
    tipo: 'atendimentos', id: 'at-agenda-orfa', atualizado: base, apagado: false,
    dados: { id: 'at-agenda-orfa', clienteId: 'c1', agendamentoId: 'ag-inativo', data: '2026-12-30', servico: 'Manutenção', valor: 100, pagamento: 'PIX' },
  };
  try {
    banco.sincronizar(usuarioId, 0, [atendimento]);
    assert.throws(() => banco.sincronizar(usuarioId, 0, [{
      ...atendimento, atualizado: base + 1, apagado: true,
    }]), /atendimento vinculado à agenda não pode ser excluído/);
    assert.equal(banco.lista(usuarioId, 'atendimentos').length, 1);
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});


test('reenvio de recebimento já persistido não duplica o limite do atendimento', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'idempotencia-atendimento@exemplo.com', senha: 'hash', slug: 'idempotencia-atendimento', salao: 'Idempotência' });
  const base = Date.now();
  const atendimento = {
    tipo: 'atendimentos', id: 'at-idempotente', atualizado: base, apagado: false,
    dados: { id: 'at-idempotente', clienteId: 'c1', data: '2026-12-30', servico: 'Manutenção', valor: 100, pagamento: 'Fiado' },
  };
  const recebido = {
    tipo: 'recebimentos', id: 'rec-idempotente', atualizado: base + 1, apagado: false,
    dados: { id: 'rec-idempotente', atendimentoId: 'at-idempotente', valor: 80, metodo: 'PIX', data: '2026-12-30' },
  };
  try {
    banco.sincronizar(usuarioId, 0, [atendimento, recebido]);
    const novo = {
      tipo: 'recebimentos', id: 'rec-saldo-final', atualizado: base + 2, apagado: false,
      dados: { id: 'rec-saldo-final', atendimentoId: 'at-idempotente', valor: 20, metodo: 'PIX', data: '2026-12-30' },
    };
    const resultado = banco.sincronizar(usuarioId, 0, [recebido, novo]);
    assert.equal(resultado.aceitos, 1, 'o recebimento repetido é idempotente e o novo saldo legítimo é aceito');
    assert.equal(banco.lista(usuarioId, 'recebimentos').length, 2);
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('reenvio de sinal já persistido não duplica o limite do agendamento', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'idempotencia-sinal@exemplo.com', senha: 'hash', slug: 'idempotencia-sinal', salao: 'Sinal' });
  const base = Date.now();
  const agendamento = {
    tipo: 'agendamentos', id: 'ag-idempotente', atualizado: base, apagado: false,
    dados: { id: 'ag-idempotente', clienteId: 'c1', data: '2026-12-30', hora: '12:00', duracao: 60, status: 'Agendado', sinal: 50 },
  };
  const recebido = {
    tipo: 'recebimentos', id: 'rec-sinal-idempotente', atualizado: base + 1, apagado: false,
    dados: { id: 'rec-sinal-idempotente', agendamentoId: 'ag-idempotente', valor: 25, metodo: 'PIX', data: '2026-12-30', origem: 'sinal-agendamento' },
  };
  try {
    banco.sincronizar(usuarioId, 0, [agendamento, recebido]);
    const novo = {
      tipo: 'recebimentos', id: 'rec-sinal-saldo', atualizado: base + 2, apagado: false,
      dados: { id: 'rec-sinal-saldo', agendamentoId: 'ag-idempotente', valor: 25, metodo: 'PIX', data: '2026-12-30', origem: 'sinal-agendamento' },
    };
    const resultado = banco.sincronizar(usuarioId, 0, [recebido, novo]);
    assert.equal(resultado.aceitos, 1);
    assert.equal(banco.lista(usuarioId, 'recebimentos').length, 2);
  } finally {
    banco.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('reenvio de estorno persistido não duplica o limite do recebimento', () => {
  const banco = abrirBanco(':memory:');
  const usuarioId = banco.criarUsuario({ email: 'estorno@exemplo.com', senha: 'hash', slug: 'estorno', salao: 'Estorno' });
  const base = Date.now();
  const m = (tipo, id, dados, n) => ({ tipo, id, atualizado: base + n, apagado: false, dados: { id, ...dados } });
  const atendimento = m('atendimentos', 'at1', { clienteId: 'c1', data: '2026-12-30', servico: 'Teste', valor: 100, pagamento: 'Fiado' }, 0);
  const recebimento = m('recebimentos', 'rec1', { atendimentoId: 'at1', valor: 100, metodo: 'PIX', data: '2026-12-30' }, 1);
  const estorno = m('estornos', 'est1', { recebimentoId: 'rec1', atendimentoId: 'at1', valor: 40, data: '2026-12-30', motivo: 'Correção' }, 2);
  const restante = m('estornos', 'est2', { recebimentoId: 'rec1', atendimentoId: 'at1', valor: 60, data: '2026-12-30', motivo: 'Correção final' }, 3);
  try {
    banco.sincronizar(usuarioId, 0, [atendimento, recebimento, estorno]);
    const resultado = banco.sincronizar(usuarioId, 0, [estorno, restante]);
    assert.equal(resultado.aceitos, 1);
    assert.equal(banco.lista(usuarioId, 'estornos').length, 2);
    assert.throws(() => banco.sincronizar(usuarioId, 0, [
      m('estornos', 'est3', { recebimentoId: 'rec1', atendimentoId: 'at1', valor: 1, data: '2026-12-30', motivo: 'Excesso' }, 4),
    ]), /estorno maior que o recebimento original/);
    assert.throws(() => banco.sincronizar(usuarioId, 0, [
      { ...estorno, dados: { ...estorno.dados, valor: 41 } },
    ]), /conflito de idempotência/);
  } finally {
    banco.fechar();
  }
});

function prepararConsumoParaEstorno(banco) {
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const base = Date.now();
  const m = (tipo, id, dados, n) => ({ tipo, id, atualizado: base + n, apagado: false, dados: { id, ...dados } });
  banco.sincronizar(usuarioId, 0, [
    m('clientes', 'c1', { nome: 'Ana' }, 0),
    m('contratosPacote', 'p1', { clienteId: 'c1', total: 4, preco: 200, contratadoEm: '2026-12-01', validade: '2027-12-31' }, 1),
    m('atendimentos', 'at1', { clienteId: 'c1', pacoteId: 'p1', data: '2026-12-20', valor: 50 }, 2),
    m('consumosPacote', 'cons1', { clienteId: 'c1', pacoteId: 'p1', atendimentoId: 'at1', tipo: 'conclusao' }, 3),
  ]);
  return usuarioId;
}

test('consumo de pacote exige vínculos reais e unicidade por atendimento ou falta', () => {
  const banco = abrirBanco(':memory:');
  try {
    const uid = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
    let tempo = Date.now();
    const m = (tipo, id, dados) => ({ tipo, id, dados: { id, ...dados }, atualizado: ++tempo, apagado: false });
    const contrato = (id, clienteId, extras = {}) => m('contratosPacote', id, {
      clienteId, total: 4, preco: 200, contratadoEm: '2026-12-01', validade: '2099-12-31', ...extras,
    });
    const consumo = (id, dados) => m('consumosPacote', id, dados);
    const enviar = (...itens) => banco.sincronizar(uid, 0, itens);
    enviar(
      contrato('p1', 'c1'), contrato('p2', 'c1'), contrato('p3', 'c2'),
      m('atendimentos', 'at1', { clienteId: 'c1', pacoteId: 'p1' }),
      m('atendimentos', 'at2', { clienteId: 'c2', pacoteId: 'p3' }),
      m('atendimentos', 'at3', { clienteId: 'c1' }),
      m('agendamentos', 'ag1', { clienteId: 'c1', status: 'Faltou', pacoteFaltaPacoteId: 'p1' }),
      m('agendamentos', 'ag2', { clienteId: 'c1', status: 'Confirmado', pacoteFaltaPacoteId: 'p1' }),
    );
    const conclusao = (id, clienteId, pacoteId, atendimentoId) => consumo(id, { clienteId, pacoteId, atendimentoId, tipo: 'conclusao' });
    const falta = (id, agendamentoId, pacoteId = 'p1', clienteId = 'c1') => consumo(id, { clienteId, pacoteId, agendamentoId, tipo: 'falta_decidida' });
    assert.throws(() => enviar(conclusao('err1', 'c2', 'p1', 'at2')), /cliente.*contrato/);
    assert.throws(() => enviar(conclusao('err2', 'c1', 'p1', 'fantasma')), /atendimento.*não encontrado/);
    assert.throws(() => enviar(conclusao('err3', 'c1', 'p1', 'at2')), /cliente.*vínculo/);
    assert.throws(() => enviar(conclusao('err4', 'c1', 'p2', 'at1')), /pacote.*atendimento/);
    assert.throws(() => enviar(falta('err5', 'fantasma')), /agendamento.*não encontrado/);
    assert.throws(() => enviar(falta('err6', 'ag2')), /status/);
    assert.throws(() => enviar(falta('err7', 'ag1', 'p2')), /pacote.*status/);
    assert.throws(() => enviar(consumo('err8', { clienteId: 'c1', pacoteId: 'p1', atendimentoId: 'at1', tipo: 'outro' })), /tipo/);
    const primeiro = conclusao('ok1', 'c1', 'p1', 'at1');
    assert.equal(enviar(primeiro).aceitos, 1);
    assert.equal(enviar(primeiro).aceitos, 0);
    assert.throws(() => enviar(conclusao('dup1', 'c1', 'p1', 'at1')), /já consumiu/);
    const semPacoteNoAtendimento = conclusao('ok2', 'c1', 'p1', 'at3');
    assert.throws(() => enviar(semPacoteNoAtendimento, conclusao('dup2', 'c1', 'p2', 'at3')), /já consumiu/);
    assert.equal(enviar(semPacoteNoAtendimento).aceitos, 1);
    const faltaValida = falta('ok-falta', 'ag1');
    assert.equal(enviar(faltaValida).aceitos, 1, 'falta dispensa atendimento fictício');
    assert.equal(enviar(faltaValida).aceitos, 0);
    assert.throws(() => enviar(falta('dup-falta', 'ag1')), /falta já consumiu/);
    assert.equal(banco.lista(uid, 'consumosPacote').length, 3);
  } finally { banco.fechar(); }
});

test('consumo aceita vínculos válidos no mesmo lote e contrato migrado', () => {
  const banco = abrirBanco(':memory:');
  try {
    const uid = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
    let tempo = Date.now();
    const m = (tipo, id, dados) => ({ tipo, id, dados: { id, ...dados }, atualizado: ++tempo, apagado: false });
    const lote = [
      m('contratosPacote', 'p1', { clienteId: 'c1', total: 4, usadasMigradas: 1, preco: 200, contratadoEm: '2026-12-01', validade: '2099-12-31', migradoDe: 'legado' }),
      m('atendimentos', 'at1', { clienteId: 'c1', pacoteId: 'legado' }),
      m('agendamentos', 'ag1', { clienteId: 'c1', status: 'Faltou', pacoteFaltaPacoteId: 'p1' }),
      m('consumosPacote', 'cons1', { clienteId: 'c1', pacoteId: 'p1', atendimentoId: 'at1', tipo: 'conclusao' }),
      m('consumosPacote', 'cons2', { clienteId: 'c1', pacoteId: 'p1', agendamentoId: 'ag1', tipo: 'falta_decidida' }),
    ];
    assert.equal(banco.sincronizar(uid, 0, lote).aceitos, 5);
    assert.equal(banco.sincronizar(uid, 0, lote).aceitos, 0);
  } finally { banco.fechar(); }
});

test('estorno de pacote não atravessa o isolamento entre contas', () => {
  const banco = abrirBanco(':memory:');
  try {
    const dona = prepararConsumoParaEstorno(banco);
    const outra = banco.criarUsuario({ email: 'outra@exemplo.com', senha: 'hash', slug: 'outra', salao: 'Outro' });
    assert.throws(() => banco.sincronizar(outra, 0, [{
      tipo: 'estornosPacote', id: 'est-outra', atualizado: Date.now(), apagado: false,
      dados: { id: 'est-outra', clienteId: 'c1', pacoteId: 'p1', consumoId: 'cons1', motivo: 'Correção indevida' },
    }]), /consumo original não encontrado/);
    assert.equal(banco.lista(outra, 'estornosPacote').length, 0);
    assert.equal(banco.lista(dona, 'consumosPacote').length, 1);
    assert.equal(banco.lista(dona, 'estornosPacote').length, 0);
  } finally {
    banco.fechar();
  }
});

test('processos concorrentes não estornam duas vezes o mesmo consumo', { timeout: 25000 }, async () => {
  const dir = pastaTemporaria();
  const caminho = join(dir, 'salao.db');
  let banco;
  try {
    banco = abrirBanco(caminho);
    const usuarioId = prepararConsumoParaEstorno(banco);
    banco.fechar();
    banco = null;
    const codigo = `
      import { abrirBanco } from './server/store.js';
      const [arquivo, usuario, id] = process.argv.slice(1);
      const banco = abrirBanco(arquivo);
      try {
        banco.sincronizar(Number(usuario), 0, [{
          tipo: 'estornosPacote', id, atualizado: Date.now(), apagado: false,
          dados: { id, clienteId: 'c1', pacoteId: 'p1', consumoId: 'cons1', motivo: 'Correção concorrente' },
        }]);
        process.stdout.write('aceito');
      } catch (erro) {
        process.stderr.write(String(erro.message || erro));
        process.exitCode = 1;
      } finally { banco.fechar(); }
    `;
    const executar = (id) => new Promise((resolve, reject) => {
      const filho = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', codigo, caminho, String(usuarioId), id], { cwd: process.cwd() });
      let stdout = '', stderr = '';
      filho.stdout.on('data', (x) => { stdout += x; });
      filho.stderr.on('data', (x) => { stderr += x; });
      filho.on('error', reject);
      filho.on('close', (code) => resolve({ code, stdout, stderr }));
    });
    const resultados = await Promise.all([executar('est-a'), executar('est-b')]);
    assert.equal(resultados.filter((x) => x.code === 0).length, 1, JSON.stringify(resultados));
    assert.equal(resultados.filter((x) => x.code !== 0 && /já (?:foi )?estornado/.test(x.stderr)).length, 1, JSON.stringify(resultados));
    banco = abrirBanco(caminho);
    assert.equal(banco.lista(usuarioId, 'estornosPacote').length, 1);
  } finally {
    banco?.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
});
