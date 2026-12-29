import test from 'node:test';
import assert from 'node:assert/strict';
import { mascararIp, criarControleTentativas } from '../server/seguranca-operacional.js';

test('mascara IPv4, IPv6 e endereços IPv4 mapeados sem preservar o host', () => {
  assert.equal(mascararIp('192.168.10.37'), '192.168.10.0');
  assert.equal(mascararIp('2001:db8:abcd:12:1234:5678:9abc:def0'), '2001:db8:abcd:12::');
  assert.equal(mascararIp('::1'), '::');
  assert.equal(mascararIp('::ffff:192.168.10.37'), '::ffff:192.168.10.0');
  assert.equal(mascararIp('endereço-inválido'), '?');
});

test('controle de tentativas mantém bloqueio progressivo e permite limpar após autenticação', () => {
  let agora = 1_000_000;
  const bloqueios = [];
  const controle = criarControleTentativas({ agora: () => agora, aoBloquear: (chave) => bloqueios.push(chave) });
  for (let i = 0; i < 5; i++) controle.registrarFalha('conta');
  assert.doesNotThrow(() => controle.conferirBloqueio('conta'));
  controle.registrarFalha('conta');
  assert.deepEqual(bloqueios, ['conta']);
  assert.throws(() => controle.conferirBloqueio('conta'), { status: 429 });
  controle.limparFalhas('conta');
  assert.doesNotThrow(() => controle.conferirBloqueio('conta'));
});

test('controle de tentativas expira entradas antigas e limita o crescimento do mapa', () => {
  let agora = 0;
  const controle = criarControleTentativas({ agora: () => agora, maxEntradas: 2, retencaoMs: 100 });
  controle.registrarFalha('a');
  controle.registrarFalha('b');
  controle.registrarFalha('c');
  assert.equal(controle.tamanho(), 2);
  assert.equal(controle.tamanho(), 2);
  agora = 101;
  controle.registrarFalha('d');
  assert.equal(controle.tamanho(), 1);
});


test('bloqueio expira e a contagem de falhas recomeça após o prazo', () => {
  let agora = 1_000_000;
  const bloqueios = [];
  const controle = criarControleTentativas({
    agora: () => agora,
    aoBloquear: (chave) => bloqueios.push(chave),
  });

  for (let i = 0; i < 5; i++) controle.registrarFalha('conta');
  assert.doesNotThrow(() => controle.conferirBloqueio('conta'));

  assert.equal(controle.registrarFalha('conta'), 6);
  assert.deepEqual(bloqueios, ['conta']);
  assert.throws(() => controle.conferirBloqueio('conta'), { status: 429 });

  // O primeiro bloqueio dura cinco minutos; um segundo antes do limite ainda é negado.
  agora += 5 * 60_000 - 1;
  assert.throws(() => controle.conferirBloqueio('conta'), { status: 429 });

  // Depois do prazo, uma falha isolada não deve herdar as seis falhas anteriores.
  agora += 2;
  assert.doesNotThrow(() => controle.conferirBloqueio('conta'));
  assert.equal(controle.registrarFalha('conta'), 1);
  assert.deepEqual(bloqueios, ['conta']);
  assert.doesNotThrow(() => controle.conferirBloqueio('conta'));
});
