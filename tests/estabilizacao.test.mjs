import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirBanco } from '../server/store.js';
import { dadosDaRecusa } from '../public/src/domain/agenda.js';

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
