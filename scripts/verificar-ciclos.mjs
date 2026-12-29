// Verifica ciclos entre módulos de produção. Importações dinâmicas de rotas são expandidas conservadoramente.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const raiz = path.join(import.meta.dirname, '..');
const diretorios = ['public/src', 'public/shared', 'server'];
const arquivos = [];
function andar(dir) {
  for (const nome of readdirSync(dir)) {
    const arquivo = path.join(dir, nome);
    if (statSync(arquivo).isDirectory()) andar(arquivo);
    else if (/\.(?:js|mjs)$/.test(nome)) arquivos.push(arquivo);
  }
}
for (const dir of diretorios) andar(path.join(raiz, dir));

const porCaminho = new Set(arquivos);
const grafo = new Map(arquivos.map((arquivo) => [arquivo, new Set()]));
function resolver(origem, relativo) {
  const base = path.resolve(path.dirname(origem), relativo);
  for (const candidato of [base, base + '.js', base + '.mjs', path.join(base, 'index.js')]) {
    if (porCaminho.has(candidato)) return candidato;
  }
  throw new Error(`Import local não resolvido em ${path.relative(raiz, origem)}: ${relativo}`);
}
function adicionar(origem, relativo) {
  if (relativo.startsWith('.')) grafo.get(origem).add(resolver(origem, relativo));
}
for (const arquivo of arquivos) {
  const codigo = readFileSync(arquivo, 'utf8');
  const tela = arquivo.includes(path.join('public', 'src', 'views'));
  const importaInfraDireta = [\"from '../db.js'\", 'from \\"../db.js\\"', \"from '../sync.js'\", 'from \\"../sync.js\\"'].some((trecho) => codigo.includes(trecho));
  if (tela && importaInfraDireta) {
    throw new Error(`Tela depende diretamente de infraestrutura: ${path.relative(raiz, arquivo)}. Use public/src/servicos/`);
  }
  const estaticos = /(?:^|\n)\s*import\s+(?:[\s\S]*?\sfrom\s*)?['"]([.]{1,2}\/[^'"]+)['"]/g;
  const reexportacoes = /(?:^|\n)\s*export\s+(?:\*|\{[\s\S]*?\})\s+from\s+['"]([.]{1,2}\/[^'"]+)['"]/g;
  const dinamicos = /\bimport\s*\(\s*['"]([.]{1,2}\/[^'"]+)['"]\s*\)/g;
  for (const re of [estaticos, reexportacoes, dinamicos]) for (const m of codigo.matchAll(re)) adicionar(arquivo, m[1]);

  // app.js usa import() parametrizado; ROTAS é a lista de destinos permitidos.
  if (arquivo.endsWith(path.join('public', 'src', 'app.js'))) {
    const pastaViews = path.join(raiz, 'public/src/views');
    for (const nome of readdirSync(pastaViews).filter((n) => n.endsWith('.js'))) adicionar(arquivo, './views/' + nome);
  }
}

let indice = 0;
const indices = new Map(), baixos = new Map(), pilha = [], naPilha = new Set(), ciclos = [];
function visitar(no) {
  indices.set(no, indice); baixos.set(no, indice++); pilha.push(no); naPilha.add(no);
  for (const destino of grafo.get(no)) {
    if (!indices.has(destino)) { visitar(destino); baixos.set(no, Math.min(baixos.get(no), baixos.get(destino))); }
    else if (naPilha.has(destino)) baixos.set(no, Math.min(baixos.get(no), indices.get(destino)));
  }
  if (baixos.get(no) === indices.get(no)) {
    const componente = [];
    let atual;
    do { atual = pilha.pop(); naPilha.delete(atual); componente.push(atual); } while (atual !== no);
    if (componente.length > 1 || grafo.get(no).has(no)) ciclos.push(componente);
  }
}
for (const no of grafo.keys()) if (!indices.has(no)) visitar(no);
if (ciclos.length) {
  console.error('Ciclos de dependência encontrados:');
  for (const ciclo of ciclos) console.error(' - ' + ciclo.map((p) => path.relative(raiz, p)).join(' -> '));
  process.exit(1);
}
console.log(`OK: sem ciclos entre ${grafo.size} módulos; importações dinâmicas de rotas expandidas.`);
