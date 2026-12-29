// Inventário verificável do grafo de módulos de produção, com SCC via Tarjan.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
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
arquivos.sort();

const porCaminho = new Set(arquivos);
const grafo = new Map(arquivos.map((arquivo) => [arquivo, new Set()]));
const externos = new Set();
const dinamicosLiterais = [];
const dinamicosExpandidos = [];
const dinamicosNaoResolvidos = [];

const relativoRaiz = (arquivo) => path.relative(raiz, arquivo).split(path.sep).join('/');
function resolver(origem, specifier) {
  const base = path.resolve(path.dirname(origem), specifier);
  for (const candidato of [base, base + '.js', base + '.mjs', path.join(base, 'index.js')]) {
    if (porCaminho.has(candidato)) return candidato;
  }
  throw new Error(`Import local não resolvido em ${relativoRaiz(origem)}: ${specifier}`);
}
function adicionar(origem, specifier) {
  if (specifier.startsWith('.')) grafo.get(origem).add(resolver(origem, specifier));
  else externos.add(specifier);
}

for (const arquivo of arquivos) {
  const codigo = readFileSync(arquivo, 'utf8');
  const tela = arquivo.includes(path.join('public', 'src', 'views'));
  const importaInfraDireta = ["from '../db.js'", 'from "../db.js"', "from '../sync.js'", 'from "../sync.js"'].some((trecho) => codigo.includes(trecho));
  if (tela && importaInfraDireta) {
    throw new Error(`Tela depende diretamente de infraestrutura: ${relativoRaiz(arquivo)}. Use public/src/servicos/`);
  }

  const estaticos = /\b(?:import|export)\s+(?:[^'"]*?\s+from\s*)?['"]([^'"]+)['"]/g;
  for (const m of codigo.matchAll(estaticos)) adicionar(arquivo, m[1]);

  const chamadasDinamicas = /\bimport\s*\(([^)]*)\)/g;
  for (const m of codigo.matchAll(chamadasDinamicas)) {
    const argumento = m[1].trim();
    const literal = /^(['"])([^'"]+)\1$/.exec(argumento);
    if (literal) {
      dinamicosLiterais.push({ arquivo: relativoRaiz(arquivo), specifier: literal[2] });
      adicionar(arquivo, literal[2]);
      continue;
    }
    const ehCarregadorDeTelas = arquivo.endsWith(path.join('public', 'src', 'app.js'))
      && /^\x60\.\/views\/\$\{[^}]+\}\.js\x60$/.test(argumento);
    if (ehCarregadorDeTelas) {
      const pastaViews = path.join(raiz, 'public/src/views');
      const destinos = readdirSync(pastaViews).filter((n) => n.endsWith('.js')).sort();
      for (const nome of destinos) adicionar(arquivo, './views/' + nome);
      dinamicosExpandidos.push({ arquivo: relativoRaiz(arquivo), expressao: argumento, destinos: destinos.map((n) => 'public/src/views/' + n) });
    } else {
      dinamicosNaoResolvidos.push({ arquivo: relativoRaiz(arquivo), expressao: argumento });
    }
  }
}

let indice = 0;
const indices = new Map(), baixos = new Map(), pilha = [], naPilha = new Set(), ciclos = [];
function visitar(no) {
  indices.set(no, indice);
  baixos.set(no, indice++);
  pilha.push(no);
  naPilha.add(no);
  for (const destino of grafo.get(no)) {
    if (!indices.has(destino)) {
      visitar(destino);
      baixos.set(no, Math.min(baixos.get(no), baixos.get(destino)));
    } else if (naPilha.has(destino)) baixos.set(no, Math.min(baixos.get(no), indices.get(destino)));
  }
  if (baixos.get(no) === indices.get(no)) {
    const componente = [];
    let atual;
    do {
      atual = pilha.pop();
      naPilha.delete(atual);
      componente.push(atual);
    } while (atual !== no);
    if (componente.length > 1 || grafo.get(no).has(no)) ciclos.push(componente);
  }
}
for (const no of grafo.keys()) if (!indices.has(no)) visitar(no);

const modulos = [...grafo.keys()].map(relativoRaiz).sort();
const arestas = [...grafo.entries()]
  .flatMap(([origem, destinos]) => [...destinos].map((destino) => ({ de: relativoRaiz(origem), para: relativoRaiz(destino) })))
  .sort((a, b) => a.de.localeCompare(b.de) || a.para.localeCompare(b.para));
const saidas = [...grafo.entries()].map(([modulo, destinos]) => ({ modulo: relativoRaiz(modulo), saidas: destinos.size }))
  .sort((a, b) => b.saidas - a.saidas || a.modulo.localeCompare(b.modulo));
const entradas = modulos.map((modulo) => ({ modulo, entradas: arestas.filter((e) => e.para === modulo).length }))
  .sort((a, b) => b.entradas - a.entradas || a.modulo.localeCompare(b.modulo));

const relatorio = {
  algoritmoSCC: 'Tarjan',
  escopo: diretorios,
  modulos: modulos.length,
  arestas: arestas.length,
  componentesFortementeConexosComCiclo: ciclos.map((c) => c.map(relativoRaiz).sort()),
  importsDinamicos: {
    literaisLocais: dinamicosLiterais,
    expandidosManualmente: dinamicosExpandidos,
    naoResolvidos: dinamicosNaoResolvidos,
  },
  specifiersExternos: [...externos].sort(),
  modulosLista: modulos,
  arestasLista: arestas,
  maioresSaidas: saidas.slice(0, 12),
  maioresEntradas: entradas.slice(0, 12),
};

const dotQuote = (valor) => '"' + valor.replaceAll('\\', '\\\\').replaceAll('"', '\\"') + '"';
const dot = [
  'digraph salao_modulos {',
  '  rankdir=LR;',
  '  graph [label="Grafo de dependências de módulos — Salão APP", labelloc=t, fontsize=18];',
  '  node [shape=box, style="rounded", fontsize=9];',
  ...modulos.map((m) => `  ${dotQuote(m)};`),
  ...arestas.map((e) => `  ${dotQuote(e.de)} -> ${dotQuote(e.para)};`),
  '}',
  '',
].join('\n');
const tabela = (linhas, campo) => linhas.map((x) => `| ${x.modulo} | ${x[campo]} |`).join('\n');
const markdown = `# Grafo de dependências de módulos

- Algoritmo de SCC: Tarjan.
- Escopo: ${diretorios.join(', ')}.
- Módulos analisados: **${relatorio.modulos}**.
- Arestas locais: **${relatorio.arestas}**.
- Componentes fortemente conexos com ciclo: **${ciclos.length}**.
- Imports dinâmicos literais locais: **${dinamicosLiterais.length}**.
- Expressões dinâmicas expandidas manualmente: **${dinamicosExpandidos.length}**.
- Imports dinâmicos não resolvidos: **${dinamicosNaoResolvidos.length}**.
- Specifiers externos observados: ${externos.size}.

## Maiores fan-outs

| Módulo | Imports locais |
|---|---:|
${tabela(saidas.slice(0, 12), 'saidas')}

## Maiores fan-ins

| Módulo | Dependentes |
|---|---:|
${tabela(entradas.slice(0, 12), 'entradas')}

## Importações dinâmicas

${dinamicosExpandidos.map((x) => `- ${x.arquivo}: carregador parametrizado expandido para ${x.destinos.length} telas.`).join('\n') || '- Nenhuma expansão manual.'}
${dinamicosLiterais.map((x) => `- ${x.arquivo}: \`${x.specifier}\`.`).join('\n') || ''}

## Limites da análise

A leitura de imports usa expressões regulares, não um parser AST completo. O carregador parametrizado de telas em \`public/src/app.js\` é expandido explicitamente para todos os módulos em \`public/src/views\`. Qualquer outra importação dinâmica não literal é listada como não resolvida e faz o verificador falhar. Imports externos são inventariados, mas não são arestas do grafo local.

Arquivo completo: [DOT](grafo-dependencias-modulos.dot). JSON: execute \`node scripts/verificar-ciclos.mjs --json\` ou baixe o artefato do workflow CI.
`;

if (process.argv.includes('--write')) {
  const docs = path.join(raiz, 'docs');
  mkdirSync(docs, { recursive: true });
  writeFileSync(path.join(docs, 'grafo-dependencias-modulos.dot'), dot);
  writeFileSync(path.join(docs, 'grafo-dependencias-modulos.json'), JSON.stringify(relatorio, null, 2) + '\n');
  writeFileSync(path.join(docs, 'grafo-dependencias-modulos.md'), markdown);
}
if (process.argv.includes('--dot')) console.log(dot);
else if (process.argv.includes('--json')) console.log(JSON.stringify(relatorio, null, 2));
else console.log(`OK: ${modulos.length} módulos, ${arestas.length} arestas locais, ${ciclos.length} ciclos; imports dinâmicos não resolvidos: ${dinamicosNaoResolvidos.length}.`);

if (ciclos.length) {
  console.error('Ciclos de dependência encontrados:');
  for (const ciclo of ciclos) console.error(' - ' + ciclo.map(relativoRaiz).join(' -> '));
  process.exitCode = 1;
}
if (dinamicosNaoResolvidos.length) {
  console.error('Importações dinâmicas não resolvidas:');
  for (const item of dinamicosNaoResolvidos) console.error(` - ${item.arquivo}: ${item.expressao}`);
  process.exitCode = 1;
}
