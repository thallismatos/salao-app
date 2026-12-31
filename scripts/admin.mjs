#!/usr/bin/env node
// Ferramentas de administração, executadas no servidor (não existe painel web de administrador de propósito).
// Uso: node --no-warnings scripts/admin.mjs <comando> [argumentos]
import { randomBytes } from 'node:crypto';
import { accessSync, constants, mkdirSync, writeFileSync, copyFileSync, existsSync, mkdtempSync, rmSync, renameSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { abrirBanco } from '../server/store.js';
import { lerConfiguracao } from '../server/config.js';

const dados = process.env.DATA_DIR || path.join(import.meta.dirname, '..', 'data');
const [cmd, ...args] = process.argv.slice(2);
const abrir = () => abrirBanco(path.join(dados, 'salao.db'), { chave: process.env.SALAO_CHAVE || null });
const falhar = (mensagem) => { console.error(mensagem); process.exit(1); };
const usuario = (b, email) => { const u = b.usuarioPorEmail(String(email || '').toLowerCase()); if (!u) { console.error('Conta não encontrada'); process.exit(1); } return u; };

const comandos = {
  'gerar-chave': () => console.log(randomBytes(32).toString('hex')),
  backup() {
    const destino = args[0] || path.join(dados, 'backups', `salao-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
    mkdirSync(path.dirname(destino), { recursive: true });
    const b = abrir(); b.copiarPara(destino); b.fechar();
    console.log('Backup gravado em', destino);
  },
  /**
   * Execute com o servidor parado. A cópia é validada antes da troca e o banco anterior é preservado
   * quando possível. A revisão máxima evita recuar o cursor, mas não reenvia os registros restaurados.
   */
  restaurar() {
    const origem = args[0];
    if (!origem || !existsSync(origem)) falhar('Informe o arquivo de backup');
    if (existsSync(`${origem}-wal`) && statSync(`${origem}-wal`).size > 0) falhar('Esse arquivo é uma cópia direta de um banco em uso. Use um arquivo gerado pelo comando backup.');
    const alvo = path.join(dados, 'salao.db');
    mkdirSync(dados, { recursive: true });
    const novo = `${alvo}.restaurando`;
    copyFileSync(origem, novo);
    // Confere o backup antes de tocar no banco atual.
    try {
      const b = new DatabaseSync(novo);
      try {
        if (b.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('integridade');
        b.prepare('SELECT id, rev FROM usuarios LIMIT 1').all();
        b.prepare('SELECT id FROM registros LIMIT 1').all();
      } finally { b.close(); }
    } catch { rmSync(novo, { force: true }); falhar('Backup inválido ou corrompido. Nada foi alterado.'); }

    let anterior = null;
    let revisoes = [];
    if (existsSync(alvo)) {
      anterior = `${alvo}.antes-da-restauracao-${new Date().toISOString().replace(/[:.]/g, '-')}`;
      let atual;
      try {
        atual = new DatabaseSync(alvo);
        // O bloqueio e o checkpoint precisam terminar antes de substituir os arquivos.
        atual.exec('PRAGMA locking_mode = EXCLUSIVE');
        atual.exec('BEGIN EXCLUSIVE'); atual.exec('COMMIT');
        // Antes de substituir o arquivo principal, incorpora todo o WAL ao banco.
        // Se o checkpoint não for completo, aborta e preserva os sidecars.
        const checkpoint = atual.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
        if (checkpoint.busy || (checkpoint.log >= 0 && checkpoint.checkpointed < checkpoint.log)) {
          throw new Error('database is locked: checkpoint WAL incompleto');
        }
        revisoes = atual.prepare('SELECT id, rev FROM usuarios').all();
        atual.prepare('VACUUM INTO ?').run(anterior); // cópia completa e autoconsistente
        atual.close();
      } catch (e) {
        try { atual?.close(); } catch { /* já fechado */ }
        if (/locked|busy/i.test(e.message)) { rmSync(novo, { force: true }); falhar('O banco está em uso. Pare o servidor e tente de novo.'); }
        // Se a cópia consistente falhar por outro motivo, tenta preservar os arquivos brutos.
        for (const sufixo of ['', '-wal', '-shm']) if (existsSync(alvo + sufixo)) copyFileSync(alvo + sufixo, anterior + sufixo);
      }
    }
    // Um WAL antigo seria reaplicado por cima do backup e anularia a restauração.
    for (const sufixo of ['-wal', '-shm']) rmSync(alvo + sufixo, { force: true });
    renameSync(novo, alvo);
    // Preserva a revisão anterior por conta quando ela pôde ser lida, para não recuar o cursor.
    const restaurado = new DatabaseSync(alvo);
    const ajustar = restaurado.prepare('UPDATE usuarios SET rev = MAX(rev, ?) WHERE id = ?');
    for (const u of revisoes) ajustar.run(u.rev, u.id);
    restaurado.close();
    console.log(anterior ? `Restaurado. O banco anterior ficou em ${path.basename(anterior)}. Reinicie o servidor.` : 'Restaurado. Reinicie o servidor.');
  },
  /** Confere se a configuração está pronta para publicar (não muda nada). */
  'verificar-config'() {
    const e = process.env;
    const cfg = lerConfiguracao(e); // mesma leitura que o servidor usa
    const cadastroPublico = args.includes('--cadastro-publico');
    if (args.some((arg) => arg !== '--cadastro-publico')) falhar('Uso: verificar-config [--cadastro-publico]');
    let backupGravavel = false;
    try {
      if (e.BACKUP_DIR && statSync(e.BACKUP_DIR).isDirectory()) {
        accessSync(e.BACKUP_DIR, constants.W_OK | constants.X_OK);
        backupGravavel = true;
      }
    } catch { /* diretório ausente ou sem acesso */ }
    const inteiroPositivo = (valor, padrao, maximo = Number.MAX_SAFE_INTEGER) => {
      const n = Number(valor || padrao);
      return Number.isSafeInteger(n) && n >= 1 && n <= maximo;
    };
    const checks = [
      ...cfg.erros.map((erro) => [false, `Valor inválido: ${erro}`, true]),
      [!!cfg.chave, 'SALAO_CHAVE definida e válida (criptografia dos dados no servidor)', true],
      [cfg.forcarHttps, 'FORCE_HTTPS=true (só HTTPS)', true],
      [cfg.confiarProxy > 0, 'TRUST_PROXY com o número de proxies na frente do app, como 1 (Caddy/provedor)', true],
      [!!e.EMPRESA_NOME?.trim() && !!e.CONTATO_EMAIL?.trim(), 'EMPRESA_NOME e CONTATO_EMAIL preenchidos (páginas legais)', true],
      [!!e.EMPRESA_CNPJ, 'EMPRESA_CNPJ preenchido (ou deixe como MEI/CPF no texto legal)', false],
      [!!e.ENCARREGADO, 'ENCARREGADO (contato de privacidade) preenchido', false],
      [e.LEGAL_REVISADO === 'true', 'LEGAL_REVISADO=true após revisão dos textos', true],
      [cadastroPublico ? e.ALLOW_SIGNUP === 'true' : e.ALLOW_SIGNUP === 'false',
        cadastroPublico ? 'ALLOW_SIGNUP=true com cadastro público autorizado' : 'ALLOW_SIGNUP=false para instalação privada', true],
      [!!e.ALERT_WEBHOOK_URL, 'ALERT_WEBHOOK_URL (aviso no Slack/Discord quando algo falhar)', false],
      [backupGravavel, 'BACKUP_DIR existe, é diretório e permite escrita ao processo', true],
      [inteiroPositivo(e.BACKUP_KEEP, 14), 'BACKUP_KEEP deve ser inteiro positivo', true],
      [inteiroPositivo(e.BACKUP_EVERY_HOURS, 24, Math.floor(2 ** 31 / 3_600_000)), 'BACKUP_EVERY_HOURS deve ser inteiro entre 1 e 596', true],
    ];
    let faltaCritico = false;
    for (const [ok, texto, critico] of checks) {
      console.log(`${ok ? '[ok]    ' : critico ? '[FALTA] ' : '[aviso] '} ${texto}`);
      if (!ok && critico) faltaCritico = true;
    }
    console.log(faltaCritico ? '\nExistem itens obrigatórios pendentes.' : '\nConfiguração mínima aprovada. Valide também HTTPS, backup externo, restauração e monitoramento no destino.');
    process.exit(faltaCritico ? 1 : 0);
  },
  /** Faz um backup e prova que ele abre, passa na verificação de integridade e tem os dados. Não altera o banco real. */
  'testar-restauracao'() {
    const pasta = mkdtempSync(path.join(os.tmpdir(), 'salao-teste-'));
    const copia = path.join(pasta, 'backup.db');
    try {
      const origem = abrir(); origem.copiarPara(copia); origem.fechar();
      const b = abrirBanco(copia, { chave: process.env.SALAO_CHAVE || null });
      const integro = b.db.prepare('PRAGMA integrity_check').get();
      const n = (t) => b.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;
      const contas = n('usuarios'), registros = n('registros');
      b.fechar();
      const ok = Object.values(integro)[0] === 'ok';
      console.log(`Integridade do backup: ${ok ? 'ok' : 'COM PROBLEMA'}\nContas: ${contas}  Registros: ${registros}`);
      console.log(ok ? (contas ? 'A cópia abre e tem os dados.' : 'A cópia abre, mas está vazia (ainda não há contas neste banco).') + ' Para o teste completo, faça o mesmo com um backup que veio do lugar onde você guarda as cópias (fora do servidor).' : 'Não confie neste backup.');
      process.exitCode = ok ? 0 : 1;
    } finally { rmSync(pasta, { recursive: true, force: true }); }
  },
  'revogar-sessoes'() {
    const b = abrir();
    if (args[0]) { const u = usuario(b, args[0]); b.apagarSessoesDe(u.id); console.log('Sessões encerradas para', args[0]); }
    else { b.db.exec('DELETE FROM sessoes'); console.log('Todas as sessões foram encerradas (incidente de segurança).'); }
    b.fechar();
  },
  exportar() {
    const b = abrir(); const u = usuario(b, args[0]);
    const arq = args[1] || `exportacao-${u.slug}.json`;
    writeFileSync(arq, JSON.stringify(b.exportarConta(u.id), null, 2));
    console.log('Dados da conta exportados em', arq); b.fechar();
  },
  'excluir-conta'() {
    const b = abrir(); const u = usuario(b, args[0]);
    if (args[1] !== '--confirmo') { console.error('Isto apaga a conta e todos os dados. Repita com --confirmo'); process.exit(1); }
    b.excluirUsuario(u.id); console.log('Conta excluída.'); b.fechar();
  },
  auditoria() {
    const b = abrir(); const u = usuario(b, args[0]);
    for (const e of b.auditoriaDe(u.id, Number(args[1] || 100)).reverse()) console.log(e.em, e.evento, e.ip || '', e.detalhe || '');
    b.fechar();
  },
  expurgo() { const b = abrir(); console.log(b.expurgar()); b.fechar(); },
  criptografar() { // abrir o banco já migra os dados em texto puro quando SALAO_CHAVE está definida
    if (!process.env.SALAO_CHAVE) { console.error('Defina SALAO_CHAVE antes (use o comando gerar-chave)'); process.exit(1); }
    const b = abrir(); console.log('Dados pessoais criptografados.'); b.fechar();
  },
};

if (!comandos[cmd]) {
  console.log(`Comandos: ${Object.keys(comandos).join(', ')}\nExemplos:\n  node --no-warnings scripts/admin.mjs backup\n  node --no-warnings scripts/admin.mjs exportar bia@exemplo.com\n  node --no-warnings scripts/admin.mjs verificar-config [--cadastro-publico]\n  node --no-warnings scripts/admin.mjs revogar-sessoes   (todas, em caso de incidente)`);
  process.exit(cmd ? 1 : 0);
}
comandos[cmd]();
