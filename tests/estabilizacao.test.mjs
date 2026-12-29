import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { abrirBanco } from '../server/store.js';
import { dadosDaRecusa } from '../public/src/domain/agenda.js';
import { caixaDoDia } from '../public/src/domain/financeiro.js';

function conta() {
  const banco = abrirBanco(':memory:');
  const uid = banco.criarUsuario({ email: 'a@exemplo.com', senha: 'x', slug: 's', salao: 'S' });
  let t = Date.now();
  const m = (tipo, id, dados) => ({ tipo, id, atualizado: ++t, apagado: false, dados: { id, ...dados } });
  return { banco, uid, m, enviar: (...muds) => banco.sincronizar(uid, 0, muds) };
}

test('pacote: todas as sessões podem ser usadas, sem passar do total nem contar repetido', () => {
  const { banco, m, enviar } = conta();
  enviar(m('contratosPacote', 'p', { clienteId: 'c', total: 4, preco: 200, contratadoEm: '2026-12-24', validade: '2099-01-01' }));
  // O servidor valida o vínculo real: cada consumo precisa apontar para um atendimento existente.
  enviar(...Array.from({ length: 5 }, (_, i) => m('atendimentos', `a${i + 1}`, {
    clienteId: 'c', pacoteId: 'p', data: '2026-12-24', valor: 50,
  })));
  const consumo = (i) => m('consumosPacote', `k${i}`, { clienteId: 'c', pacoteId: 'p', atendimentoId: `a${i}` });
  const primeiro = consumo(1);
  assert.equal(enviar(primeiro, { ...primeiro }).aceitos, 1);
  assert.equal(enviar(consumo(2)).aceitos, 1);
  assert.equal(enviar(primeiro, consumo(3)).aceitos, 1, 'reenvio junto com um novo');
  assert.equal(enviar(consumo(4)).aceitos, 1, 'última sessão');
  assert.throws(() => enviar(consumo(5)), /sem sessão/);
  banco.fechar();
});

test('recusar um pedido feito pelo link é aceito pelo servidor e não trava a fila', () => {
  const { banco, uid, m, enviar } = conta();
  const pedido = { id: 'ag', clienteId: '', data: '2099-01-05', hora: '10:00', duracao: 60, servico: 'Gel', status: 'Solicitado', criadoPor: 'cliente', solicitante: { nome: 'Ana' } };
  banco.gravarDoServidor(uid, 'agendamentos', 'ag', pedido);
  const recusa = { ...m('agendamentos', 'ag', dadosDaRecusa(pedido, 'Dona')), atualizado: Date.now() + 1000 };
  assert.equal(enviar(recusa, m('gastos', 'g', { valor: 5, data: '2026-12-24' })).aceitos, 2);
  const [salvo] = banco.lista(uid, 'agendamentos');
  assert.equal(salvo.status, 'Cancelado');
  assert.equal(salvo.solicitante, undefined);
  banco.fechar();
});

test('caixa: estorno é descontado uma única vez', () => {
  const at = [{ id: 'a', data: '2026-12-24', valor: 100, pagamento: 'PIX' }];
  const rec = [{ id: 'r', atendimentoId: 'a', valor: 100, metodo: 'PIX', data: '2026-12-24' }];
  const est = (valor, data = '2026-12-24') => [{ id: 'e', recebimentoId: 'r', atendimentoId: 'a', valor, metodo: 'PIX', data }];
  const caixa = (dia, e) => caixaDoDia(dia, at, [], [], [], [], rec, e).total;
  assert.equal(caixa('2026-12-24', est(30)), 70);
  assert.equal(caixa('2026-12-24', est(100)), 0);
  assert.equal(caixa('2026-12-24', est(30, '2026-12-25')), 100);
  assert.equal(caixa('2026-12-25', est(30, '2026-12-25')), -30);
});

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const emails = (banco) => banco.db.prepare('SELECT email FROM usuarios ORDER BY email').all().map((u) => u.email);

test('restaurar: volta ao backup mesmo com WAL pendente, recusa banco em uso e não volta a revisão', (t) => {
  const pasta = mkdtempSync(path.join(os.tmpdir(), 'salao-rst-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const arquivo = path.join(pasta, 'salao.db');
  const copia = path.join(pasta, 'copia.db');
  const restaurar = () => spawnSync(process.execPath, ['--no-warnings', path.join(RAIZ, 'scripts/admin.mjs'), 'restaurar', copia], { env: { ...process.env, DATA_DIR: pasta }, encoding: 'utf8' });

  let banco = abrirBanco(arquivo);
  banco.criarUsuario({ email: 'antes@exemplo.com', senha: 'x', slug: 'a', salao: 'A' });
  banco.copiarPara(copia);
  banco.fechar();

  // Grava depois do backup e morre sem fechar, como num desligamento forçado.
  const loja = pathToFileURL(path.join(RAIZ, 'server/store.js')).href;
  spawnSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', `const { abrirBanco } = await import(${JSON.stringify(loja)});
    const b = abrirBanco(${JSON.stringify(arquivo)});
    b.criarUsuario({ email: 'depois@exemplo.com', senha: 'x', slug: 'b', salao: 'B' });
    b.db.exec('UPDATE usuarios SET rev = 50');
    process.kill(process.pid, 'SIGKILL');`]);
  assert.ok(existsSync(`${arquivo}-wal`), 'o cenário precisa de um WAL pendente');

  banco = abrirBanco(arquivo);
  const emUso = restaurar();
  assert.equal(emUso.status, 1);
  assert.match(emUso.stderr, /em uso/);
  banco.fechar();

  assert.equal(restaurar().status, 0);
  banco = abrirBanco(arquivo);
  assert.deepEqual(emails(banco), ['antes@exemplo.com']);
  assert.equal(banco.db.prepare('SELECT rev FROM usuarios').get().rev, 50);
  banco.fechar();
});

test('servidor: fecha o banco ao receber SIGTERM', { skip: process.platform === 'win32' }, async (t) => {
  const pasta = mkdtempSync(path.join(os.tmpdir(), 'salao-sig-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const filho = spawn(process.execPath, ['--no-warnings', path.join(RAIZ, 'server/server.js')], { env: { ...process.env, DATA_DIR: pasta, PORT: '0' } });
  t.after(() => filho.kill('SIGKILL'));
  await new Promise((ok) => filho.stdout.on('data', (d) => { if (String(d).includes('"inicio"')) ok(); }));
  const fim = new Promise((ok) => filho.on('exit', ok));
  filho.kill('SIGTERM');
  assert.equal(await fim, 0);
  assert.equal(existsSync(path.join(pasta, 'salao.db-wal')), false);
});

test('sincronização parcial: o registro recusado não bloqueia os demais e leva junto só o que depende dele', () => {
  const { banco, uid, m } = conta();
  const agenda = (id, data) => m('agendamentos', id, { clienteId: 'c', data, hora: '10:00', duracao: 60, servico: 'Gel', status: 'Agendado' });
  banco.sincronizar(uid, 0, [agenda('1', '2099-01-05')]);
  const lote = [
    m('gastos', 'antes', { valor: 1, data: '2026-12-24' }),
    agenda('2', '2099-01-05'),
    m('atendimentos', 'novo', { valor: 100, data: '2026-12-24' }),
    m('recebimentos', 'grande', { atendimentoId: 'novo', valor: 999, metodo: 'PIX', data: '2026-12-24' }),
    m('contratosPacote', 'ruim', { clienteId: 'c', total: 0, preco: 1 }),
    m('consumosPacote', 'filho', { clienteId: 'c', pacoteId: 'ruim', atendimentoId: 'novo' }),
    m('gastos', 'depois', { valor: 2, data: '2026-12-24' }),
  ];
  assert.throws(() => banco.sincronizar(uid, 0, lote), 'app antigo: tudo ou nada');
  assert.equal(banco.lista(uid, 'gastos').length, 0);
  const r = banco.sincronizar(uid, 0, lote, null, { parcial: true });
  assert.deepEqual(r.rejeitados.map((x) => x.id).sort(), ['2', 'filho', 'grande', 'ruim']);
  assert.equal(r.rejeitados.find((x) => x.id === '2').codigo, 'CONFLITO_AGENDA');
  assert.equal(r.aceitos, 3);
  assert.equal(banco.lista(uid, 'gastos').length, 2);
  assert.equal(banco.lista(uid, 'atendimentos').some((x) => x.id === 'novo'), true, 'o atendimento independente é preservado');
  assert.equal(banco.lista(uid, 'recebimentos').some((x) => x.id === 'grande'), false, 'o recebimento inválido é recusado sem descartar o atendimento');
  banco.fechar();
});

test('servidor bloqueia alteração da base do atendimento depois de receber pagamento', () => {
  const { banco, uid, m } = conta();
  const atendimento = { id: 'at', clienteId: 'c', data: '2026-12-24', servico: 'Gel', valor: 100, pagamento: 'PIX' };
  banco.gravarDoServidor(uid, 'atendimentos', 'at', atendimento);
  banco.gravarDoServidor(uid, 'recebimentos', 'r', { id: 'r', atendimentoId: 'at', valor: 80, metodo: 'PIX', data: '2026-12-24' });

  const valor = m('atendimentos', 'at', { ...atendimento, valor: 120 });
  valor.atualizado = Date.now() + 1000;
  assert.throws(() => banco.sincronizar(uid, 0, [valor]), /não permite alterar os dados do serviço/);

  const forma = m('atendimentos', 'at', { ...atendimento, pagamento: 'Fiado' });
  forma.atualizado = Date.now() + 2000;
  assert.throws(() => banco.sincronizar(uid, 0, [forma]), /não permite alterar os dados do serviço/);

  const nota = m('atendimentos', 'at', { ...atendimento, nota: 5, comentario: 'Aprovado' });
  nota.atualizado = Date.now() + 3000;
  assert.equal(banco.sincronizar(uid, 0, [nota]).aceitos, 1, 'nota e comentário continuam editáveis');
  banco.fechar();
});

test('servidor preserva atendimentos com consumo de pacote e sinal vinculado', () => {
  const { banco, uid, m } = conta();
  const atendimento = { id: 'at-pacote', clienteId: 'c', data: '2026-12-24', servico: 'Gel', valor: 50, pagamento: 'Pacote', pacoteId: 'p' };
  banco.sincronizar(uid, 0, [
    m('atendimentos', 'at-pacote', atendimento),
    m('contratosPacote', 'p', { clienteId: 'c', total: 4, preco: 200, contratadoEm: '2026-12-24', validade: '2099-01-01', validadeEm: '2099-01-01' }),
    m('consumosPacote', 'cons', { clienteId: 'c', pacoteId: 'p', atendimentoId: 'at-pacote', data: '2026-12-24', tipo: 'conclusao' }),
  ]);
  const apagarPacote = m('atendimentos', 'at-pacote', {});
  apagarPacote.apagado = true;
  apagarPacote.atualizado = Date.now() + 1000;
  assert.throws(() => banco.sincronizar(uid, 0, [apagarPacote]), /consumo de pacote não pode ser excluído/);

  const atendimentoSinal = { id: 'at-sinal', clienteId: 'c', data: '2026-12-24', servico: 'Mão', valor: 80, pagamento: 'PIX', agendamentoId: 'ag' };
  banco.gravarDoServidor(uid, 'agendamentos', 'ag', { id: 'ag', data: '2026-12-24', hora: '10:00', duracao: 60, sinal: 20, status: 'Concluído', atendimentoId: 'at-sinal' });
  banco.gravarDoServidor(uid, 'atendimentos', 'at-sinal', atendimentoSinal);
  banco.gravarDoServidor(uid, 'recebimentos', 'r-sinal', { id: 'r-sinal', agendamentoId: 'ag', valor: 20, metodo: 'PIX', data: '2026-12-24' });
  const apagarSinal = m('atendimentos', 'at-sinal', {});
  apagarSinal.apagado = true;
  apagarSinal.atualizado = Date.now() + 2000;
  assert.throws(() => banco.sincronizar(uid, 0, [apagarSinal]), /recebimentos ou sinal vinculado/);
  banco.fechar();
});
