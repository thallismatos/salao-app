// Diagnóstico da Etapa 20: executa cada subteste em um processo Node independente.
// Não altera os testes originais nem mascara falhas. --test-force-exit evita que
// servidores abertos por um teste que falhou impeçam o diagnóstico seguinte.

import { spawnSync } from 'node:child_process';

const arquivo = 'tests/etapa20.test.mjs';
const limiteMs = 90_000;
const casos = [
  ['mensagens: só com autorização', 'mensagens: só com autorização'],
  ['caixa: gift card cobre só parte', 'caixa: gift card cobre só parte'],
  ['caixa: registro antigo sem forma', 'caixa: registro antigo sem forma'],
  ['caixa: gift card que cobre tudo', 'caixa: gift card que cobre tudo'],
  ['caixa: restante no fiado', 'caixa: restante no fiado'],
  ['caixa: crédito + gift card', 'caixa: crédito + gift card'],
  ['caixa: venda de gift card', 'caixa: venda de gift card'],
  ['revogação da cliente', 'revogação da cliente é gravada'],
  ['cartão da cliente sem autorização', 'cartão da cliente sem autorização'],
  ['token dos links públicos', 'token dos links públicos fica só como hash'],
  ['configuração: valores inválidos', 'configuração: valores inválidos'],
  ['servidor não inicia', 'o servidor não inicia'],
  ['verificar-config', 'verificar-config reprova'],
  ['controle de requisições por IP', 'controle de requisições por IP'],
  ['baixar meus dados', 'baixar meus dados inclui'],
];

const resultados = [];
console.log(`Diagnóstico individual da Etapa 20 — ${casos.length} casos`);
console.log(`Cada caso roda em processo separado; limite de ${limiteMs / 1000}s por caso.\n`);

for (let i = 0; i < casos.length; i++) {
  const [rotulo, padrao] = casos[i];
  console.log(`\\n===== [${i + 1}/${casos.length}] ${rotulo} =====`);
  const inicio = Date.now();
  const execucao = spawnSync(process.execPath, [
    '--no-warnings',
    '--test',
    '--test-force-exit',
    '--test-name-pattern',
    padrao,
    arquivo,
  ], {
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
  const ok = execucao.status === 0 && !timedOut;
  resultados.push({ rotulo, ok, timedOut, status: execucao.status, duracaoMs });
  console.log(`RESULTADO: ${ok ? 'PASSOU' : timedOut ? 'TIMEOUT' : 'FALHOU'} — ${(duracaoMs / 1000).toFixed(2)}s`);
}

console.log('\n===== RESUMO DO DIAGNÓSTICO =====');
for (const r of resultados) {
  console.log(`${r.ok ? 'PASSOU' : r.timedOut ? 'TIMEOUT' : 'FALHOU'} | ${r.duracaoMs}ms | ${r.rotulo}`);
}
const aprovados = resultados.filter((r) => r.ok).length;
const falhas = resultados.length - aprovados;
console.log(`TOTAL: ${resultados.length} | PASSOU: ${aprovados} | FALHOU/TIMEOUT: ${falhas}`);
if (falhas) process.exitCode = 1;
