import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const esperarPorta = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  s.on('error', reject);
});

async function iniciarServidor(dadosDir, porta) {
  const processo = spawn(process.execPath, ['--no-warnings', 'server/server.js'], {
    cwd: raiz,
    env: { ...process.env, DATA_DIR: dadosDir, PORT: String(porta), ALLOW_SIGNUP: 'true', BACKUP_DIR: '', NODE_NO_WARNINGS: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let saida = '';
  processo.stdout.on('data', (b) => { saida += b.toString(); });
  processo.stderr.on('data', (b) => { saida += b.toString(); });
  const base = `http://127.0.0.1:${porta}`;
  const limite = Date.now() + 10_000;
  while (Date.now() < limite) {
    if (processo.exitCode !== null) throw new Error(`Servidor encerrou na inicialização: ${saida}`);
    try { const r = await fetch(`${base}/api/saude`); if (r.ok) return { processo, base }; } catch { /* aguardando socket */ }
    await new Promise((r) => setTimeout(r, 50));
  }
  processo.kill('SIGKILL');
  throw new Error(`Servidor não iniciou: ${saida}`);
}

async function chamar(base, metodo, caminho, corpo, token) {
  const r = await fetch(base + caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  return { status: r.status, dados: await r.json() };
}

const mudanca = (id, hora, atualizado) => ({
  tipo: 'agendamentos', id, atualizado, apagado: false,
  dados: { id, clienteId: `cliente-${id}`, data: '2026-12-22', hora, duracao: 60, status: 'Agendado' },
});

test('dois processos independentes compartilham revisões e protegem horários concorrentes', { timeout: 25_000 }, async () => {
  const dadosDir = mkdtempSync(join(tmpdir(), 'salao-multiprocesso-'));
  let a, b;
  try {
    const [portaA, portaB] = await Promise.all([esperarPorta(), esperarPorta()]);
    a = await iniciarServidor(dadosDir, portaA);
    b = await iniciarServidor(dadosDir, portaB);

    const cadastro = await chamar(a.base, 'POST', '/api/cadastro', {
      email: 'multi@exemplo.com', senha: 'senha-segura-1', salao: 'Studio Multi', aceite: true,
    });
    assert.equal(cadastro.status, 201);
    const token = cadastro.dados.token;

    const inicial = await chamar(a.base, 'POST', '/api/sync', {
      desde: 0, mudancas: [mudanca('base', '09:00', 1_800_000_000_000)],
    }, token);
    assert.equal(inicial.status, 200);

    const leituraB = await chamar(b.base, 'POST', '/api/sync', { desde: 0, mudancas: [] }, token);
    assert.equal(leituraB.status, 200);
    assert.ok(leituraB.dados.mudancas.some((m) => m.id === 'base'));

    const instante = 1_800_000_000_100;
    const [resA, resB] = await Promise.all([
      chamar(a.base, 'POST', '/api/sync', { desde: leituraB.dados.rev, mudancas: [mudanca('processo-a', '10:00', instante)] }, token),
      chamar(b.base, 'POST', '/api/sync', { desde: leituraB.dados.rev, mudancas: [mudanca('processo-b', '10:30', instante + 1)] }, token),
    ]);

    assert.deepEqual([resA.status, resB.status].sort(), [200, 409], JSON.stringify({ resA, resB }));
    const recusada = resA.status === 409 ? resA : resB;
    assert.equal(recusada.dados.conflito?.tipo, 'agendamentos');
    assert.ok(recusada.dados.conflitandoCom?.hora, 'a resposta deve informar o horário que causou o conflito sem expor dados da cliente');
    const estadoFinal = await chamar(a.base, 'POST', '/api/sync', { desde: 0, mudancas: [] }, token);
    const agenda = estadoFinal.dados.mudancas.filter((m) => m.tipo === 'agendamentos' && !m.apagado);
    assert.equal(agenda.filter((m) => ['processo-a', 'processo-b'].includes(m.id)).length, 1);
  } finally {
    for (const item of [a, b]) if (item?.processo && item.processo.exitCode === null) item.processo.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 150));
    rmSync(dadosDir, { recursive: true, force: true });
  }
});

test('reenvio após reinício do servidor não duplica uma mudança já persistida', { timeout: 25_000 }, async () => {
  const dadosDir = mkdtempSync(join(tmpdir(), 'salao-retry-restart-'));
  let servidor;
  try {
    const porta1 = await esperarPorta();
    servidor = await iniciarServidor(dadosDir, porta1);
    const cadastro = await chamar(servidor.base, 'POST', '/api/cadastro', {
      email: 'retry@exemplo.com', senha: 'senha-segura-1', salao: 'Studio Retry', aceite: true,
    });
    assert.equal(cadastro.status, 201);
    const token = cadastro.dados.token;
    const pacote = { desde: 0, mudancas: [mudanca('reenvio', '14:00', 1_800_000_100_000)] };
    const primeira = await chamar(servidor.base, 'POST', '/api/sync', pacote, token);
    assert.equal(primeira.status, 200);
    assert.equal(primeira.dados.aceitos, 1);

    servidor.processo.kill('SIGTERM');
    await new Promise((resolve, reject) => {
      const limite = setTimeout(() => reject(new Error('Servidor não encerrou após SIGTERM')), 5000);
      servidor.processo.once('exit', () => { clearTimeout(limite); resolve(); });
    });
    servidor = null;

    const porta2 = await esperarPorta();
    servidor = await iniciarServidor(dadosDir, porta2);
    const dbDiagnostico = new DatabaseSync(join(dadosDir, 'salao.db'));
    try {
      const hashSessao = createHash('sha256').update(token).digest('hex');
      const sessao = dbDiagnostico.prepare('SELECT s.hash, s.expira, u.id AS usuarioId FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.hash = ?').get(hashSessao);
      assert.ok(sessao, 'sessão e usuário precisam permanecer persistidos após reinício');
      assert.equal(sessao.hash, hashSessao, 'hash da sessão persistida deve corresponder ao token original');
      assert.ok(sessao.expira > Date.now(), 'sessão persistida não pode estar expirada');
    } finally {
      dbDiagnostico.close();
    }
    const repetida = await chamar(servidor.base, 'POST', '/api/sync', pacote, token);
    assert.equal(repetida.status, 200, JSON.stringify(repetida));
    assert.equal(repetida.dados.aceitos, 0, 'a mesma versão deve ser reconhecida como já persistida');
    const leitura = await chamar(servidor.base, 'POST', '/api/sync', { desde: 0, mudancas: [] }, token);
    const registros = leitura.dados.mudancas.filter((m) => m.tipo === 'agendamentos' && m.id === 'reenvio');
    assert.equal(registros.length, 1);
    assert.equal(registros[0].dados.hora, '14:00');
  } finally {
    if (servidor?.processo && servidor.processo.exitCode === null) {
      servidor.processo.kill('SIGTERM');
      await new Promise((resolve) => servidor.processo.once('exit', resolve));
    }
    rmSync(dadosDir, { recursive: true, force: true });
  }
});
