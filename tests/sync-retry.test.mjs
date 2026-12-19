import test from 'node:test';
import assert from 'node:assert/strict';
import { atrasoDaTentativa, deveTentarNovamente } from '../public/src/sync-retry.js';

test('repetição automática apenas para falhas transitórias', () => {
  assert.equal(deveTentarNovamente({ offline: true }), true);
  assert.equal(deveTentarNovamente({ status: 408 }), true);
  assert.equal(deveTentarNovamente({ status: 429 }), true);
  assert.equal(deveTentarNovamente({ status: 503 }), true);
  assert.equal(deveTentarNovamente({ status: 400 }), false);
  assert.equal(deveTentarNovamente({ status: 401 }), false);
  assert.equal(deveTentarNovamente({ status: 409 }), false);
});

test('atraso cresce progressivamente e respeita o teto de 30 segundos', () => {
  assert.equal(atrasoDaTentativa({}, 0), 1000);
  assert.equal(atrasoDaTentativa({}, 1), 2000);
  assert.equal(atrasoDaTentativa({}, 2), 4000);
  assert.equal(atrasoDaTentativa({}, 8), 30000);
  assert.equal(atrasoDaTentativa({}, 20), 30000);
});

test('Retry-After do servidor é respeitado sem ultrapassar 30 segundos', () => {
  assert.equal(atrasoDaTentativa({ retryAfter: 5000 }, 0), 5000);
  assert.equal(atrasoDaTentativa({ retryAfter: 120000 }, 0), 30000);
  assert.equal(atrasoDaTentativa({ retryAfter: 100 }, 0), 1000);
});
