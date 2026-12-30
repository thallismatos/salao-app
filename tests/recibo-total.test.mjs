import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumoRecibo } from '../public/src/domain.js';

test('recibo abate crédito, gift card e sinal', () => {
  const base = { valor: 180, pagamento: 'Fiado' };
  assert.equal(resumoRecibo({ ...base, sinalAbatido: 30 }).total, 150);
  assert.equal(resumoRecibo({ ...base, giftValor: 50 }).total, 130);
  assert.equal(resumoRecibo({ ...base, creditoUsado: 10, giftValor: 50, sinalAbatido: 30 }).total, 90);
  assert.equal(resumoRecibo({ ...base, sinalAbatido: 30 }).fiado, true);
  assert.equal(resumoRecibo({ ...base, sinalAbatido: 30, recebidoEm: 1 }).fiado, false);
  const gift = resumoRecibo({ valor: 100, pagamento: 'Gift card', giftValor: 60, pagamentoRestante: 'Fiado' });
  assert.deepEqual([gift.total, gift.fiado], [40, true]);
  assert.equal(resumoRecibo({ valor: 100, pagamento: 'Gift card' }).total, 0);
});

test('ID de estorno permanece curto e único', async () => {
  const { idEstorno } = await import('../public/src/domain.js');
  const ids = Array.from({ length: 500 }, () => idEstorno());
  assert.ok(ids.every((id) => /^[A-Za-z0-9_-]{1,40}$/.test(id)), 'ID deve respeitar o contrato aceito pelo servidor');
  assert.equal(new Set(ids).size, ids.length);
});
