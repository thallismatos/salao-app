// Sinal decidido antes de existir lançamento financeiro: o caixa mostra só o que o salão ficou.
import test from 'node:test';
import assert from 'node:assert/strict';
import { caixaDoDia } from '../public/shared/domain.js';

const D = '2026-12-30';
const caixa = (sinalEstado, valorRetido) => caixaDoDia(D, [], [], [{
  id: 'ag', sinal: 50, sinalRecebidoEm: new Date(`${D}T12:00:00`).getTime(), sinalEstado,
  sinalDecisao: { valorRetido, valorAntes: 50, valorDepois: 50 - valorRetido },
}]).total;

test('sinal sem lançamento: reter tudo mantém o valor no caixa', () => assert.equal(caixa('retido', 50), 50));
test('sinal sem lançamento: retenção parcial mostra o valor retido', () => assert.equal(caixa('parcial', 10), 10));
test('sinal sem lançamento: devolver tudo zera o valor no caixa', () => assert.equal(caixa('devolvido', 0), 0));
