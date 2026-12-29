import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirBanco, pacoteExpirado } from '../server/store.js';
import { spawn } from 'node:child_process';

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


test('estorno de pacote deriva vínculos e autoria no servidor e impede duplicidade', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const agora = Date.now();
  const m = (tipo, id, dados, n = 0) => ({ tipo, id, atualizado: agora + n, apagado: false, dados: { id, ...dados } });
  try {
    banco.sincronizar(usuarioId, 0, [
      m('clientes', 'c1', { nome: 'Ana' }),
      m('contratosPacote', 'p1', { clienteId: 'c1', nome: 'Manutenção', total: 4, preco: 200, contratadoEm: '2026-12-01', validade: '2027-01-31', validadeEm: '2027-01-31' }, 1),
      m('atendimentos', 'at1', { clienteId: 'c1', pacoteId: 'p1', data: '2026-12-20', valor: 50 }, 2),
      m('consumosPacote', 'cons1', { clienteId: 'c1', pacoteId: 'p1', atendimentoId: 'at1', tipo: 'conclusao', data: '2026-12-20' }, 3),
    ]);
    assert.throws(
      () => banco.sincronizar(usuarioId, 0, [m('estornosPacote', 'est-invalido', {
        consumoId: 'cons1', pacoteId: 'pacote-adulterado', clienteId: 'cliente-adulterado',
        motivo: 'Consumo registrado incorretamente',
      }, 3)]),
      /não pertence ao pacote/,
    );
    const primeiroEstorno = banco.sincronizar(usuarioId, 0, [
      m('estornosPacote', 'est1', {
        consumoId: 'cons1',
        motivo: 'Consumo registrado incorretamente',
        responsavel: 'Pessoa falsa', registradoEm: '1999-01-01T00:00:00.000Z',
      }, 4),
    ], null, { responsavel: 'dona@exemplo.com' });
    const estorno = banco.lista(usuarioId, 'estornosPacote')[0];
    assert.equal(estorno.pacoteId, 'p1');
    assert.equal(estorno.clienteId, 'c1');
    assert.equal(estorno.responsavel, 'dona@exemplo.com');
    assert.notEqual(estorno.registradoEm, '1999-01-01T00:00:00.000Z');
    const repeticao = banco.sincronizar(usuarioId, primeiroEstorno.rev, [
      m('estornosPacote', 'est1', { consumoId: 'cons1', motivo: 'Reenvio idempotente' }, 5),
    ]);
    assert.equal(repeticao.aceitos, 0, 'reenvio idempotente devolve o canônico sem contabilizar nova gravação');
    const canonico = repeticao.mudancas.find((x) => x.tipo === 'estornosPacote' && x.id === 'est1');
    assert.ok(canonico, 'servidor deve devolver o registro canônico mesmo sem nova gravação');
    assert.deepEqual(canonico.dados, estorno, 'cliente deve receber autoria, data e motivo efetivamente persistidos');
    assert.equal(banco.lista(usuarioId, 'estornosPacote').length, 1, 'repetição não cria outro registro');
    assert.throws(
      () => banco.sincronizar(usuarioId, 0, [m('estornosPacote', 'est1', { consumoId: 'consumo-diferente', motivo: 'Colisão de identificador' }, 6)]),
      /conflito de idempotência/,
      'mesmo ID associado a outro consumo deve ser conflito explícito',
    );
    assert.throws(
      () => banco.sincronizar(usuarioId, 0, [m('estornosPacote', 'est2', { consumoId: 'cons1', motivo: 'Segunda tentativa' }, 4)]),
      /já foi estornado/,
    );
    const evento = banco.auditoriaDe(usuarioId, 20).find((x) => x.evento === 'pacote_consumo_estornado');
    assert.ok(evento);
    assert.equal(JSON.parse(evento.detalhe).responsavel, 'dona@exemplo.com');
    assert.equal(banco.lista(usuarioId, 'estornosPacote').length, 1);
    assert.equal(banco.lista(usuarioId, 'atendimentos').length, 1, 'o atendimento original permanece');
    assert.equal(banco.lista(usuarioId, 'atendimentos')[0].valor, 50, 'o valor do atendimento não muda');
    assert.equal(banco.lista(usuarioId, 'recebimentos').length, 0, 'o estorno de sessão não cria movimentação financeira');
    assert.equal(banco.lista(usuarioId, 'contratosPacote')[0].total, 4, 'o total contratado não muda');
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});

test('consumo por falta não exige nem inventa atendimentoId', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const agora = Date.now();
  const m = (tipo, id, dados, n = 0) => ({ tipo, id, atualizado: agora + n, apagado: false, dados: { id, ...dados } });
  try {
    banco.sincronizar(usuarioId, 0, [
      m('clientes', 'c1', { nome: 'Ana' }),
      m('agendamentos', 'ag1', { clienteId: 'c1', data: '2026-12-20', hora: '10:00', duracao: 60, status: 'Faltou', pacoteFaltaPacoteId: 'p1' }, 1),
      m('contratosPacote', 'p1', { clienteId: 'c1', nome: 'Manutenção', total: 4, preco: 200, contratadoEm: '2026-12-01', validade: '2027-01-31', validadeEm: '2027-01-31' }, 2),
      m('consumosPacote', 'cons-falta', { clienteId: 'c1', pacoteId: 'p1', agendamentoId: 'ag1', tipo: 'falta_decidida', data: '2026-12-20' }, 3),
    ]);
    const consumo = banco.lista(usuarioId, 'consumosPacote').find((x) => x.id === 'cons-falta');
    assert.equal(consumo.tipo, 'falta_decidida');
    assert.equal(consumo.agendamentoId, 'ag1');
    assert.equal(Object.hasOwn(consumo, 'atendimentoId'), false);
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});

test('estorno não atravessa o isolamento entre contas', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const a = banco.criarUsuario({ email: 'a@exemplo.com', senha: 'hash', slug: 'a', salao: 'A' });
  const b = banco.criarUsuario({ email: 'b@exemplo.com', senha: 'hash', slug: 'b', salao: 'B' });
  const agora = Date.now();
  const m = (tipo, id, dados, n = 0) => ({ tipo, id, atualizado: agora + n, apagado: false, dados: { id, ...dados } });
  try {
    banco.sincronizar(a, 0, [
      m('clientes', 'c1', { nome: 'Ana' }),
      m('contratosPacote', 'p1', { clienteId: 'c1', nome: 'Manutenção', total: 4, preco: 200, contratadoEm: '2026-12-01', validade: '2027-01-31', validadeEm: '2027-01-31' }, 1),
      m('atendimentos', 'at1', { clienteId: 'c1', pacoteId: 'p1', data: '2026-12-20', valor: 50 }, 2),
      m('consumosPacote', 'cons1', { clienteId: 'c1', pacoteId: 'p1', atendimentoId: 'at1', tipo: 'conclusao' }, 3),
    ]);
    assert.throws(
      () => banco.sincronizar(b, 0, [m('estornosPacote', 'est-b', { consumoId: 'cons1', motivo: 'Tentativa cruzada' })]),
      /consumo original não encontrado/,
    );
    assert.equal(banco.lista(b, 'estornosPacote').length, 0);
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});


test('duas conexões não conseguem estornar simultaneamente o mesmo consumo', async () => {
  const dir = pastaTemporaria();
  const caminho = join(dir, 'salao.db');
  const bancoA = abrirBanco(caminho);
  const usuarioId = bancoA.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const bancoB = abrirBanco(caminho);
  const agora = Date.now();
  const m = (tipo, id, dados, n = 0) => ({ tipo, id, atualizado: agora + n, apagado: false, dados: { id, ...dados } });
  try {
    bancoA.sincronizar(usuarioId, 0, [
      m('clientes', 'c1', { nome: 'Ana' }),
      m('contratosPacote', 'p1', { clienteId: 'c1', nome: 'Manutenção', total: 4, preco: 200, contratadoEm: '2026-12-01', validade: '2027-01-31', validadeEm: '2027-01-31' }, 1),
      m('atendimentos', 'at1', { clienteId: 'c1', pacoteId: 'p1', data: '2026-12-20', valor: 50 }, 2),
      m('consumosPacote', 'cons1', { clienteId: 'c1', pacoteId: 'p1', atendimentoId: 'at1', tipo: 'conclusao' }, 3),
    ]);
    const tentativas = await Promise.allSettled([
      Promise.resolve().then(() => bancoA.sincronizar(usuarioId, 0, [m('estornosPacote', 'est-a', { consumoId: 'cons1', motivo: 'Correção simultânea A' }, 3)])),
      Promise.resolve().then(() => bancoB.sincronizar(usuarioId, 0, [m('estornosPacote', 'est-b', { consumoId: 'cons1', motivo: 'Correção simultânea B' }, 4)])),
    ]);
    assert.equal(tentativas.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal(tentativas.filter((x) => x.status === 'rejected').length, 1);
    assert.equal(bancoA.lista(usuarioId, 'estornosPacote').length, 1);
  } finally {
    bancoA.fechar(); bancoB.fechar(); rmSync(dir, { recursive: true, force: true });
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

test('servidor bloqueia remoção de pacote legado que possui contrato migrado', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const agora = Date.now();
  const m = (tipo, id, dados, n = 0) => ({ tipo, id, atualizado: agora + n, apagado: false, dados: { id, ...dados } });
  try {
    banco.sincronizar(usuarioId, 0, [
      m('clientes', 'c1', { nome: 'Ana', pacotes: [{ id: 'leg1', nome: 'Legado', total: 4, usadas: 0, preco: 100, validade: '2027-01-31' }] }),
      m('contratosPacote', 'contrato-legado-leg1', { clienteId: 'c1', nome: 'Legado', total: 4, usadasMigradas: 0, preco: 100, contratadoEm: '2026-12-01', validade: '2027-01-31', validadeEm: '2027-01-31', migradoDe: 'leg1' }, 1),
    ]);
    assert.throws(
      () => banco.sincronizar(usuarioId, 0, [m('clientes', 'c1', { nome: 'Ana', pacotes: [] }, 2)]),
      /pacote legado possui histórico ou contrato migrado/,
    );
    assert.equal(banco.lista(usuarioId, 'clientes')[0].pacotes.length, 1);
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});

test('contrato moderno não pode ser excluído nem ter identidade alterada após consumo', () => {
  const dir = pastaTemporaria();
  const banco = abrirBanco(join(dir, 'salao.db'));
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const agora = Date.now();
  const m = (tipo, id, dados, n = 0) => ({ tipo, id, atualizado: agora + n, apagado: false, dados: { id, ...dados } });
  const contrato = { clienteId: 'c1', nome: 'Manutenção', total: 4, usadasMigradas: 1, preco: 200, contratadoEm: '2026-12-01', validade: '2027-01-31', validadeEm: '2027-01-31' };
  try {
    banco.sincronizar(usuarioId, 0, [
      m('clientes', 'c1', { nome: 'Ana' }),
      m('contratosPacote', 'p1', contrato, 1),
      m('atendimentos', 'at1', { clienteId: 'c1', pacoteId: 'p1', data: '2026-12-20', valor: 50 }, 2),
      m('consumosPacote', 'cons1', { clienteId: 'c1', pacoteId: 'p1', atendimentoId: 'at1', tipo: 'conclusao', data: '2026-12-20' }, 3),
    ]);
    assert.throws(
      () => banco.sincronizar(usuarioId, 0, [{ ...m('contratosPacote', 'p1', contrato, 3), apagado: true }]),
      /contrato de pacote não pode ser excluído/,
    );
    assert.throws(
      () => banco.sincronizar(usuarioId, 0, [m('contratosPacote', 'p1', { ...contrato, total: 6 }, 4)]),
      /identidade e quantidade do contrato não podem mudar/,
    );
    assert.throws(
      () => banco.sincronizar(usuarioId, 0, [m('contratosPacote', 'p1', { ...contrato, usadasMigradas: 2 }, 5)]),
      /identidade e quantidade do contrato não podem mudar/,
    );
    assert.equal(banco.lista(usuarioId, 'contratosPacote')[0].total, 4);
    assert.equal(banco.lista(usuarioId, 'contratosPacote')[0].usadasMigradas, 1);
  } finally {
    banco.fechar(); rmSync(dir, { recursive: true, force: true });
  }
});


test('processos concorrentes não estornam duas vezes a mesma sessão', async () => {
  const dir = pastaTemporaria();
  const caminho = join(dir, 'salao.db');
  const banco = abrirBanco(caminho);
  const usuarioId = banco.criarUsuario({ email: 'dona@exemplo.com', senha: 'hash', slug: 'studio', salao: 'Studio' });
  const agora = Date.now();
  const m = (tipo, id, dados, n = 0) => ({ tipo, id, atualizado: agora + n, apagado: false, dados: { id, ...dados } });
  try {
    banco.sincronizar(usuarioId, 0, [
      m('clientes', 'c1', { nome: 'Ana' }),
      m('contratosPacote', 'p1', { clienteId: 'c1', nome: 'Manutenção', total: 4, preco: 200, contratadoEm: '2026-12-01', validade: '2027-01-31', validadeEm: '2027-01-31' }, 1),
      m('atendimentos', 'at1', { clienteId: 'c1', pacoteId: 'p1', data: '2026-12-20', valor: 50 }, 2),
      m('consumosPacote', 'cons1', { clienteId: 'c1', pacoteId: 'p1', atendimentoId: 'at1', tipo: 'conclusao' }, 3),
    ]);
  } finally {
    banco.fechar();
  }
  const codigo = `
    import { abrirBanco } from './server/store.js';
    const [arquivo, usuarioId, id] = process.argv.slice(1);
    const banco = abrirBanco(arquivo);
    try {
      banco.sincronizar(Number(usuarioId), 0, [{
        tipo: 'estornosPacote', id, atualizado: Date.now(), apagado: false,
        dados: { id, consumoId: 'cons1', motivo: 'Correção concorrente' },
      }]);
      process.stdout.write('aceito');
    } catch (erro) {
      process.stderr.write(String(erro.message || erro));
      process.exitCode = 1;
    } finally {
      banco.fechar();
    }
  `;
  const executar = (id) => new Promise((resolve) => {
    const filho = spawn(process.execPath, ['--input-type=module', '-e', codigo, caminho, String(usuarioId), id], { cwd: process.cwd() });
    let stdout = '', stderr = '';
    filho.stdout.on('data', (x) => { stdout += x; });
    filho.stderr.on('data', (x) => { stderr += x; });
    filho.on('close', (code) => resolve({ code, stdout, stderr }));
  });
  try {
    const resultados = await Promise.all([executar('est-proc-a'), executar('est-proc-b')]);
    assert.equal(resultados.filter((x) => x.code === 0).length, 1, JSON.stringify(resultados));
    assert.equal(resultados.filter((x) => x.code !== 0 && /já foi estornado/.test(x.stderr)).length, 1, JSON.stringify(resultados));
    const leitura = abrirBanco(caminho);
    try { assert.equal(leitura.lista(usuarioId, 'estornosPacote').length, 1); }
    finally { leitura.fechar(); }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test('validade ISO de pacote segue a data civil no fuso do salão', () => {
  const antesDoFim = new Date('2026-12-30T02:59:59.000Z'); // 23:59:59 em São Paulo
  const depoisDoFim = new Date('2026-12-30T03:00:00.000Z'); // 00:00:00 do dia seguinte
  assert.equal(pacoteExpirado('2026-12-29T23:59:59.000Z', 'America/Sao_Paulo', antesDoFim), false);
  assert.equal(pacoteExpirado('2026-12-29T23:59:59.000Z', 'America/Sao_Paulo', depoisDoFim), true);
  assert.equal(pacoteExpirado('2026-12-30', 'America/Sao_Paulo', antesDoFim), false);
  // O dia UTC pode divergir do dia civil do salão: 02:00Z ainda é o dia anterior em São Paulo.
  assert.equal(pacoteExpirado('2026-12-29T02:00:00.000Z', 'America/Sao_Paulo', new Date('2026-12-29T03:00:00.000Z')), true);
  assert.equal(pacoteExpirado('2026-12-30T02:59:59.000Z', 'America/Sao_Paulo', antesDoFim), false);
});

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
