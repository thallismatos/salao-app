import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const publico = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const sw = readFileSync(join(publico, 'sw.js'), 'utf8');
const base = new Set([...sw.slice(sw.indexOf('const BASE'), sw.indexOf('];')).matchAll(/'([^']+)'/g)].map((m) => m[1]));

/** Percorre os imports estáticos a partir de /src/app.js, como o navegador faz. */
function modulosCarregados(entrada) {
  const vistos = new Set();
  const fila = [entrada];
  while (fila.length) {
    const atual = fila.pop();
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    const arquivo = join(publico, atual);
    if (!existsSync(arquivo)) continue;
    const codigo = readFileSync(arquivo, 'utf8');
    for (const m of codigo.matchAll(/(?:^|\n)\s*(?:import|export)\s[^'"\n]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|(?:^|\n)\s*import\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      fila.push(posix.normalize(posix.join(posix.dirname(atual), m[1] || m[2])));
    }
  }
  return vistos;
}

test('todo módulo carregado pelo app está no pré-cache do service worker (abre offline)', () => {
  const faltando = [...modulosCarregados('/src/app.js')].filter((m) => !base.has(m));
  assert.deepEqual(faltando, [], `faltam no pré-cache de sw.js: ${faltando.join(', ')}`);
});

test('todo item do pré-cache existe de verdade', () => {
  const inexistentes = [...base].filter((m) => m !== '/' && !existsSync(join(publico, m)));
  assert.deepEqual(inexistentes, []);
});
