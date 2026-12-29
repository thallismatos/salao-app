import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const ler = (caminho) => readFile(new URL(caminho, import.meta.url), 'utf8');

test('lista de espera não importa a tela de agenda (evita ciclo ESM)', async () => {
  const espera = await ler('./../public/src/views/espera.js');
  const agenda = await ler('./../public/src/views/agenda.js');
  assert.doesNotMatch(espera, /from ['"]\.\/agenda\.js['"]/);
  assert.match(espera, /export function abrirEspera\(abrirAgendamento\)/);
  assert.match(agenda, /abrirEspera\(abrirAgendamento\)/);
});

test('migrações SQLite só ignoram erro de coluna duplicada', async () => {
  const store = await ler('./../server/store.js');
  assert.match(store, /catch \(erro\) \{ if \(!\/duplicate column name\/i\.test\(erro\.message\)\) throw erro; \}/);
});
