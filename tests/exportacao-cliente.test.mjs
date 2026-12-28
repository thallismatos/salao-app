import test from 'node:test';
import assert from 'node:assert/strict';
import { montarPacoteDadosCliente } from '../public/src/exportacao-cliente.js';

test('exportação inclui vendas da titular e não mistura compras de outras clientes', () => {
  const pacote = montarPacoteDadosCliente({
    cliente: { id: 'cliente-1', nome: 'Maria', token: 'segredo', ref: 'referencia', emailInterno: 'nao-exportar' },
    vendas: [
      { id: 'v1', clienteId: 'cliente-1', data: '2026-12-01', nome: 'Óleo de cutícula', qtd: 2, valor: 30, pagamento: 'PIX', produtoId: 'produto-1', atualizado: 123 },
      { id: 'v2', clienteId: 'cliente-2', data: '2026-12-02', nome: 'Esmalte', qtd: 1, valor: 15, pagamento: 'Dinheiro' },
      { id: 'v3', data: '2026-12-03', nome: 'Venda sem cliente', qtd: 1, valor: 10, pagamento: 'PIX' },
    ],
  });

  assert.deepEqual(pacote.vendas, [{
    data: '2026-12-01', produto: 'Óleo de cutícula', quantidade: 2, valor: 30, pagamento: 'PIX',
  }]);
  assert.equal(JSON.stringify(pacote).includes('segredo'), false);
  assert.equal(JSON.stringify(pacote).includes('produto-1'), false);
  assert.equal(JSON.stringify(pacote).includes('emailInterno'), false);
});

test('exportação usa lista permitida e filtra IDs, tokens e metadados internos', () => {
  const pacote = montarPacoteDadosCliente({
    cliente: {
      id: 'cliente-1', nome: 'Maria', telefone: '22999999999', origem: 'Indicação',
      cadastro: '2026-01-01', obs: 'Prefere horário da manhã', token: 'token-secreto',
      ref: 'ref-interna', pedidos: [{ id: 'pedido-1' }], campoFuturoInterno: 'nao-exportar',
      consentimento: { em: '2026-01-01', canal: 'salao', revogadoEm: '2026-02-01', id: 'consentimento-interno' },
      pref: { cor: 'Vinho', formato: 'Amendoado', tamanho: 'Médio', notas: 'Sem brilho', segredo: 'nao-exportar' },
      cuidados: 'Alergia informada', cuidadosAutorizadoEm: '2026-01-02',
      pacotes: [{ id: 'pacote-interno', nome: 'Mensal', total: 4, usadas: 1, preco: 200, token: 'nao-exportar' }],
    },
    contratosPacote: [{ id: 'contrato-interno', clienteId: 'cliente-1', nome: 'Mensal', total: 4, preco: 200, criadoPor: 'Dona', segredo: 'nao-exportar' }],
    consumosPacote: [{ id: 'consumo-interno', clienteId: 'cliente-1', pacoteId: 'p1', atendimentoId: 'a1', data: '2026-01-10', tipo: 'conclusao', registradoEm: '2026-01-10T10:00:00Z' }],
    intencoesRenovacao: [{ id: 'intencao-interna', clienteId: 'cliente-1', pacoteId: 'p1', estado: 'sim', observacao: 'Renovar', responsavel: 'Dona', registradoEm: '2026-01-10T10:00:00Z' }],
  });

  assert.deepEqual(pacote.cliente, {
    nome: 'Maria', telefone: '22999999999', origem: 'Indicação', cadastro: '2026-01-01',
    obs: 'Prefere horário da manhã',
    consentimento: { em: '2026-01-01', canal: 'salao', revogadoEm: '2026-02-01' },
    preferencias: { cor: 'Vinho', formato: 'Amendoado', tamanho: 'Médio', notas: 'Sem brilho' },
    cuidados: 'Alergia informada', cuidadosAutorizadoEm: '2026-01-02',
  });
  assert.deepEqual(pacote.pacotes, [{ nome: 'Mensal', total: 4, usadas: 1, preco: 200 }]);
  assert.deepEqual(pacote.contratos_pacote, [{ nome: 'Mensal', total: 4, preco: 200 }]);
  assert.deepEqual(pacote.consumos_pacote, [{ data: '2026-01-10', tipo: 'conclusao', registradoEm: '2026-01-10T10:00:00Z' }]);
  assert.deepEqual(pacote.intencoes_renovacao, [{ estado: 'sim', observacao: 'Renovar', registradoEm: '2026-01-10T10:00:00Z' }]);
  assert.equal(JSON.stringify(pacote).includes('nao-exportar'), false);
  assert.equal(JSON.stringify(pacote).includes('interno'), false);
});

test('dados de saúde só são exportados com autorização registrada', () => {
  const pacote = montarPacoteDadosCliente({
    cliente: { id: 'cliente-1', nome: 'Maria', cuidados: 'Alergia', cuidadosAutorizadoEm: '' },
  });
  assert.equal('cuidados' in pacote.cliente, false);
  assert.equal('cuidadosAutorizadoEm' in pacote.cliente, false);
});

test('histórico exportado é sempre limitado à cliente selecionada', () => {
  const pacote = montarPacoteDadosCliente({
    cliente: { id: 'cliente-1', nome: 'Maria' },
    atendimentos: [
      { clienteId: 'cliente-1', data: '2026-12-01', servico: 'Mão', valor: 40, pagamento: 'PIX' },
      { clienteId: 'cliente-2', data: '2026-12-02', servico: 'Pé', valor: 45, pagamento: 'Dinheiro' },
    ],
    agendamentos: [
      { clienteId: 'cliente-1', data: '2026-12-03', hora: '10:00', servico: 'Mão', status: 'Concluído', id: 'ag1' },
      { clienteId: 'cliente-2', data: '2026-12-04', hora: '11:00', servico: 'Pé', status: 'Agendado' },
    ],
    fotos: [
      { id: 'f1', clienteId: 'cliente-1', data: '2026-12-01', legenda: 'Referência', img: 'data:image/jpeg;base64,AA', momento: 'antes' },
      { id: 'f2', clienteId: 'cliente-2', data: '2026-12-02', legenda: 'Outra', img: 'data:image/jpeg;base64,BB' },
    ],
  });
  assert.equal(pacote.atendimentos.length, 1);
  assert.equal(pacote.agendamentos.length, 1);
  assert.equal(pacote.fotos.length, 1);
  assert.equal(pacote.fotos[0].momento, 'antes');
  assert.equal(JSON.stringify(pacote).includes('"id"'), false);
});
