import test from 'node:test';
import assert from 'node:assert/strict';
import { TIPOS, TIPOS_ACRESCIMO, ocultarParaEquipe, protegerCamposDaDona } from '../server/store/politicas.js';

test('catálogo de tipos e tipos de acréscimo preservam o contrato do store', () => {
  assert.deepEqual(TIPOS, [
    'clientes', 'atendimentos', 'gastos', 'agendamentos', 'presentes', 'config',
    'produtos', 'fotos', 'vendas', 'recebimentos', 'estornos', 'contratosPacote',
    'consumosPacote', 'estornosPacote', 'intencoesRenovacao',
  ]);
  assert.equal(TIPOS_ACRESCIMO.has('recebimentos'), true);
  assert.equal(TIPOS_ACRESCIMO.has('clientes'), false);
});

test('regras entregues à equipe omitem meta, fixas e comissão sem alterar a origem', () => {
  const regras = {
    meta: 10000,
    fixas: { aluguel: 500 },
    tema: 'claro',
    profissionais: [{ id: 'p1', nome: 'Ana', comissao: 40 }, { id: 'p2', nome: 'Bia' }],
  };
  const filtradas = ocultarParaEquipe(regras);
  assert.deepEqual(filtradas, {
    tema: 'claro',
    profissionais: [{ id: 'p1', nome: 'Ana' }, { id: 'p2', nome: 'Bia' }],
  });
  assert.equal(regras.meta, 10000);
  assert.equal(regras.profissionais[0].comissao, 40);
});

test('campos exclusivos da dona são preservados em registros existentes', () => {
  const mudanca = { tipo: 'clientes', dados: { nome: 'Atualizado', bloqueioOnline: false, pacotes: [] } };
  protegerCamposDaDona(mudanca, { bloqueioOnline: true, importada: true, pacotes: [{ id: 'p1' }] });
  assert.deepEqual(mudanca.dados, {
    nome: 'Atualizado', bloqueioOnline: true, importada: true, pacotes: [{ id: 'p1' }],
  });
});

test('campos exclusivos da dona são removidos em registros novos', () => {
  const mudanca = { tipo: 'agendamentos', dados: { hora: '10:00', sinal: 50, sinalEstado: 'pago' } };
  protegerCamposDaDona(mudanca, null);
  assert.deepEqual(mudanca.dados, { hora: '10:00' });
});

test('tipos sem campos privilegiados não são alterados', () => {
  const mudanca = { tipo: 'gastos', dados: { valor: 25, sinal: 'texto livre' } };
  protegerCamposDaDona(mudanca, { sinal: 'antigo' });
  assert.deepEqual(mudanca.dados, { valor: 25, sinal: 'texto livre' });
});
