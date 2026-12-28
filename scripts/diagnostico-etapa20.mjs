// Diagnóstico individual da Etapa 20 + segurança/privacidade.
// Descobre os títulos diretamente nos arquivos originais e executa cada teste
// em um processo Node separado. Não altera nem filtra permanentemente a suíte.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';

const arquivos = [
  'tests/etapa20.test.mjs',
  'tests/server.test.mjs',
  'tests/seguranca.test.mjs',
  'tests/seguranca-operacional.test.mjs',
  'tests/equipe-privacidade.test.mjs',
];
const limiteMs = 90_000;
// server.test.mjs compartilha tokenA/slugA entre casos; deve rodar como arquivo
// completo para preservar a sequência e não gerar falsos negativos artificiais.
const arquivosComEstadoCompartilhado = new Set(['tests/server.test.mjs']);

function descobrirTestes(arquivo) {
  if (arquivosComEstadoCompartilhado.has(arquivo)) {
    return [{ arquivo, titulo: null, modo: 'arquivo completo (estado compartilhado)' }];
  }
  const fonte = readFileSync(arquivo, 'utf8');
  // Os títulos atuais da suíte são strings literais em test('título', ...).
  const encontrados = [...fonte.matchAll(/\btest\s*\(\s*(['"])(.*?)\1\s*,/gs)]
    .map((m) => m[2]);
  if (!encontrados.length) {
    throw new Error(`Nenhum título literal encontrado em ${arquivo}; interrompendo para não declarar cobertura incompleta.`);
  }
  return [...new Set(encontrados)].map((titulo) => ({ arquivo, titulo, modo: 'teste individual' }));
}

const casos = arquivos.flatMap(descobrirTestes);
const resultados = [];
console.log(`Diagnóstico individual: ${arquivos.length} arquivos, ${casos.length} testes encontrados.`);
console.log(`Cada teste roda isoladamente; timeout individual: ${limiteMs / 1000}s.\n`);

for (let i = 0; i < casos.length; i++) {
  const { arquivo, titulo, modo } = casos[i];
  console.log(`\n===== [${i + 1}/${casos.length}] ${arquivo} :: ${titulo || modo} =====`);
  const inicio = Date.now();
  const args = ['--no-warnings', '--test', '--test-force-exit'];
  if (titulo) {
    const padrao = `^${titulo.replace(/[.*+?^${}()|[\]\\]/g, '\\  const { arquivo, titulo } = casos[i];
  console.log(`\n===== [${i + 1}/${casos.length}] ${arquivo} :: ${titulo} =====`);
  const inicio = Date.now();
  const padrao = `^${titulo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
  const execucao = spawnSync(process.execPath, [
    '--no-warnings',
    '--test',
    '--test-force-exit',
    '--test-name-pattern',
    padrao,
    arquivo,
  ], {')}// Diagnóstico individual da Etapa 20 + segurança/privacidade.
// Descobre os títulos diretamente nos arquivos originais e executa cada teste
// em um processo Node separado. Não altera nem filtra permanentemente a suíte.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';

const arquivos = [
  'tests/etapa20.test.mjs',
  'tests/server.test.mjs',
  'tests/seguranca.test.mjs',
  'tests/seguranca-operacional.test.mjs',
  'tests/equipe-privacidade.test.mjs',
];
const limiteMs = 90_000;
// server.test.mjs compartilha tokenA/slugA entre casos; deve rodar como arquivo
// completo para preservar a sequência e não gerar falsos negativos artificiais.
const arquivosComEstadoCompartilhado = new Set(['tests/server.test.mjs']);

function descobrirTestes(arquivo) {
  if (arquivosComEstadoCompartilhado.has(arquivo)) {
    return [{ arquivo, titulo: null, modo: 'arquivo completo (estado compartilhado)' }];
  }
  const fonte = readFileSync(arquivo, 'utf8');
  // Os títulos atuais da suíte são strings literais em test('título', ...).
  const encontrados = [...fonte.matchAll(/\btest\s*\(\s*(['"])(.*?)\1\s*,/gs)]
    .map((m) => m[2]);
  if (!encontrados.length) {
    throw new Error(`Nenhum título literal encontrado em ${arquivo}; interrompendo para não declarar cobertura incompleta.`);
  }
  return [...new Set(encontrados)].map((titulo) => ({ arquivo, titulo, modo: 'teste individual' }));
}

const casos = arquivos.flatMap(descobrirTestes);
const resultados = [];
console.log(`Diagnóstico individual: ${arquivos.length} arquivos, ${casos.length} testes encontrados.`);
console.log(`Cada teste roda isoladamente; timeout individual: ${limiteMs / 1000}s.\n`);

for (let i = 0; i < casos.length; i++) {
;
    args.push('--test-name-pattern', padrao);
  }
  args.push(arquivo);
  const execucao = spawnSync(process.execPath, args, {
    encoding: 'utf8',
    timeout: limiteMs,
    killSignal: 'SIGKILL',
    maxBuffer: 12 * 1024 * 1024,
    env: process.env,
  });
  const duracaoMs = Date.now() - inicio;
  const saida = [execucao.stdout, execucao.stderr].filter(Boolean).join('\n');
  if (saida) process.stdout.write(saida.endsWith('\n') ? saida : saida + '\n');

  const timedOut = execucao.error?.code === 'ETIMEDOUT';
  const falhaSpawn = Boolean(execucao.error) && !timedOut;
  const ok = execucao.status === 0 && !timedOut && !falhaSpawn;
  const resultado = {
    arquivo, titulo: titulo || modo, modo, resultado: ok ? 'PASSOU' : timedOut ? 'TIMEOUT' : 'FALHOU',
    status: execucao.status, duracaoMs,
    erro: execucao.error?.message || null,
  };
  resultados.push(resultado);
  console.log(`RESULTADO: ${resultado.resultado} — ${(duracaoMs / 1000).toFixed(2)}s`);
}

const aprovados = resultados.filter((r) => r.resultado === 'PASSOU').length;
const falhas = resultados.filter((r) => r.resultado === 'FALHOU').length;
const timeouts = resultados.filter((r) => r.resultado === 'TIMEOUT').length;
const relatorio = {
  geradoEm: new Date().toISOString(),
  arquivos,
  total: resultados.length,
  aprovados,
  falhas,
  timeouts,
  resultados,
};
writeFileSync('diagnostico-etapa20-seguranca.json', JSON.stringify(relatorio, null, 2));
const resumo = [
  '# Diagnóstico individual — Etapa 20 + Segurança/Privacidade',
  '',
  `- Arquivos: ${arquivos.length}`,
  `- Testes encontrados: ${resultados.length}`,
  `- Passaram: ${aprovados}`,
  `- Falharam: ${falhas}`,
  `- Timeouts: ${timeouts}`,
  '',
  '| Resultado | Duração | Arquivo | Teste/Modo |',
  '|---|---:|---|---|',
  ...resultados.map((r) => `| ${r.resultado} | ${(r.duracaoMs / 1000).toFixed(2)}s | ${r.arquivo} | ${r.titulo.replaceAll('|', '\\|')} |`),
].join('\n');
console.log('\n' + resumo);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, resumo + '\n');
if (falhas || timeouts) process.exitCode = 1;
