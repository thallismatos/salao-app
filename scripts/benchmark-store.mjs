import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { abrirBanco } from '../server/store.js';

const AMOSTRAS = 3;
const REGISTROS_POR_AMOSTRA = 1000;
const LOTE = 250;

function medir(fn) {
  const inicio = performance.now();
  const valor = fn();
  return { ms: Number((performance.now() - inicio).toFixed(2)), valor };
}

function mediana(valores) {
  const ordenados = [...valores].sort((a, b) => a - b);
  return ordenados[Math.floor(ordenados.length / 2)];
}

const resultados = [];
for (let amostra = 0; amostra < AMOSTRAS; amostra++) {
  const dir = mkdtempSync(join(tmpdir(), 'salao-benchmark-store-'));
  const caminho = join(dir, 'benchmark.db');
  let banco;
  try {
    const abertura = medir(() => { banco = abrirBanco(caminho); });
    const usuarioId = banco.criarUsuario({
      email: `benchmark-${amostra}@exemplo.invalid`,
      senha: 'hash-nao-utilizado',
      slug: `benchmark-${amostra}`,
      salao: 'Benchmark',
    });

    const mudancas = Array.from({ length: REGISTROS_POR_AMOSTRA }, (_, i) => {
      const id = `c${String(i).padStart(6, '0')}`;
      return {
        tipo: 'clientes',
        id,
        atualizado: Date.now() + i,
        apagado: false,
        dados: { id, nome: `Cliente ${i}`, telefone: '22999999999', observacao: 'x'.repeat(120) },
      };
    });

    const escrita = medir(() => {
      let aceitos = 0;
      for (let i = 0; i < mudancas.length; i += LOTE) {
        aceitos += banco.sincronizar(usuarioId, 0, mudancas.slice(i, i + LOTE)).aceitos;
      }
      return aceitos;
    });
    if (escrita.valor !== REGISTROS_POR_AMOSTRA) throw new Error(`Escrita incompleta: ${escrita.valor}`);

    const leitura = medir(() => banco.lista(usuarioId, 'clientes').length);
    if (leitura.valor !== REGISTROS_POR_AMOSTRA) throw new Error(`Leitura incompleta: ${leitura.valor}`);

    const exportacao = medir(() => banco.exportarConta(usuarioId).registros.length);
    if (exportacao.valor !== REGISTROS_POR_AMOSTRA) throw new Error(`Exportação incompleta: ${exportacao.valor}`);

    const sincronizacao = medir(() => banco.sincronizar(usuarioId, 0, []).mudancas.length);
    if (sincronizacao.valor !== REGISTROS_POR_AMOSTRA) throw new Error(`Sincronização incompleta: ${sincronizacao.valor}`);

    resultados.push({
      aberturaMs: abertura.ms,
      escrita1000Ms: escrita.ms,
      lista1000Ms: leitura.ms,
      exportacao1000Ms: exportacao.ms,
      pull1000Ms: sincronizacao.ms,
    });
  } finally {
    banco?.fechar();
    rmSync(dir, { recursive: true, force: true });
  }
}

const metricas = Object.keys(resultados[0]);
const resumo = Object.fromEntries(metricas.map((metrica) => [
  metrica,
  { medianaMs: mediana(resultados.map((r) => r[metrica])), amostrasMs: resultados.map((r) => r[metrica]) },
]));
process.stdout.write(JSON.stringify({
  benchmark: 'server/store.js baseline',
  node: process.version,
  sqlite: process.versions.sqlite,
  amostras: AMOSTRAS,
  registrosPorAmostra: REGISTROS_POR_AMOSTRA,
  lote: LOTE,
  resumo,
}, null, 2) + '\\n');
