import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { abrirBanco } from '../server/store.js';

const REPETICOES = Number(process.env.BENCH_REPETICOES || 10);
const AQUECIMENTO = Number(process.env.BENCH_AQUECIMENTO || 2);
const TAMANHOS = (process.env.BENCH_TAMANHOS || '1000,10000,50000')
  .split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0);
if (!REPETICOES || REPETICOES < 3 || !TAMANHOS.length) {
  throw new Error('Use BENCH_REPETICOES >= 3 e BENCH_TAMANHOS válidos.');
}

const diretorio = await mkdtemp(join(tmpdir(), 'meu-salao-bench-'));
const resultados = [];
const estatisticas = (amostras) => {
  const ordenadas = [...amostras].sort((a, b) => a - b);
  const media = amostras.reduce((s, n) => s + n, 0) / amostras.length;
  const variancia = amostras.reduce((s, n) => s + (n - media) ** 2, 0) / amostras.length;
  return {
    repeticoes: amostras.length,
    media_ms: Number(media.toFixed(3)),
    desvio_padrao_ms: Number(Math.sqrt(variancia).toFixed(3)),
    p50_ms: Number(ordenadas[Math.floor((ordenadas.length - 1) * 0.50)].toFixed(3)),
    p95_ms: Number(ordenadas[Math.ceil(ordenadas.length * 0.95) - 1].toFixed(3)),
    minimo_ms: Number(ordenadas[0].toFixed(3)),
    maximo_ms: Number(ordenadas.at(-1).toFixed(3)),
  };
};

try {
  for (const quantidade of TAMANHOS) {
    const caminho = join(diretorio, `dados-${quantidade}.sqlite`);
    const store = abrirBanco(caminho);
    try {
      const usuarioId = store.criarUsuario({
        email: `bench-${quantidade}@example.invalid`,
        senha: 'benchmark-only',
        slug: `bench-${quantidade}`,
        salao: 'Benchmark isolado',
      });
      const inserir = store.db.prepare(
        'INSERT INTO registros (usuario_id, tipo, id, dados, atualizado, rev, apagado, token) VALUES (?, ?, ?, ?, ?, ?, 0, NULL)',
      );
      const payloadBase = {
        nome: 'Cliente de benchmark',
        telefone: '22999999999',
        observacao: 'Registro sintético para medir persistência, leitura e exportação. '.repeat(5),
        atualizado: 1700000000000,
      };
      store.db.exec('BEGIN');
      try {
        for (let i = 0; i < quantidade; i++) {
          inserir.run(usuarioId, 'clientes', `c${i}`, JSON.stringify({ ...payloadBase, id: `c${i}`, nome: `Cliente ${i}` }), i + 1, i + 1);
        }
        store.db.prepare('UPDATE usuarios SET rev = ? WHERE id = ?').run(quantidade, usuarioId);
        store.db.exec('COMMIT');
      } catch (error) {
        store.db.exec('ROLLBACK');
        throw error;
      }

      const operacoes = [
        ['lista_clientes', () => store.lista(usuarioId, 'clientes')],
        ['exportacao_lgpd_servidor', () => store.exportarConta(usuarioId)],
        ['sincronizacao_pagina_2000', () => store.sincronizar(usuarioId, 0, [])],
      ];
      for (const [nome, executar] of operacoes) {
        for (let i = 0; i < AQUECIMENTO; i++) executar();
        const amostras = [];
        for (let i = 0; i < REPETICOES; i++) {
          const inicio = performance.now();
          const valor = executar();
          amostras.push(performance.now() - inicio);
          if (nome === 'sincronizacao_pagina_2000' && valor.mudancas.length > 2000) {
            throw new Error('A sincronização excedeu o limite de página esperado.');
          }
        }
        resultados.push({ registros: quantidade, operacao: nome, ...estatisticas(amostras) });
      }
    } finally {
      store.fechar();
    }
  }

  const relatorio = {
    schema: 1,
    gerado_em: new Date().toISOString(),
    commit: process.env.GITHUB_SHA || null,
    node: process.version,
    plataforma: process.platform,
    arquitetura: process.arch,
    cpu: process.env.RUNNER_ARCH || null,
    runner: process.env.RUNNER_OS || null,
    repeticoes: REPETICOES,
    aquecimento: AQUECIMENTO,
    tamanhos: TAMANHOS,
    observacao: 'Banco SQLite temporário com dados sintéticos e sem chave de produção. Tempos são medições do runner, não SLA.',
    resultados,
  };
  console.log(JSON.stringify(relatorio, null, 2));
  const destino = process.env.BENCH_OUTPUT;
  if (destino) {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(destino, JSON.stringify(relatorio, null, 2) + '\n');
  }
} finally {
  await rm(diretorio, { recursive: true, force: true });
}
