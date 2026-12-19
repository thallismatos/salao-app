import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';

const raiz = process.cwd();
const ignorar = new Set(['.git', 'node_modules', 'dist', 'coverage']);
const arquivos = [];

function percorrer(pasta) {
  for (const item of readdirSync(pasta, { withFileTypes: true })) {
    if (item.isDirectory()) {
      if (!ignorar.has(item.name)) percorrer(join(pasta, item.name));
      continue;
    }
    if (item.isFile() && /\.(?:js|mjs|cjs)$/.test(item.name)) {
      arquivos.push(join(pasta, item.name));
    }
  }
}

percorrer(raiz);
let falhas = 0;
for (const arquivo of arquivos.sort()) {
  const resultado = spawnSync(process.execPath, ['--check', arquivo], { encoding: 'utf8' });
  if (resultado.status !== 0) {
    falhas += 1;
    process.stderr.write(`\n[FALHA] ${relative(raiz, arquivo)}\n${resultado.stderr || resultado.stdout}`);
  }
}

if (falhas) {
  console.error(`\n${falhas} de ${arquivos.length} arquivos JavaScript com erro de sintaxe.`);
  process.exitCode = 1;
} else {
  console.log(`Verificação de sintaxe concluída: ${arquivos.length} arquivos JavaScript válidos.`);
}
