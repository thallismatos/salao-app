// Servidor do Meu Salão: contas, sincronização e páginas públicas. Sem dependências (Node 22.13+).
import http from 'node:http';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { abrirBanco } from './store.js';
import { hashSenha, conferirSenha, novoToken, hashToken, SENHA_FALSA, novoCodigoRecuperacao, hashCodigo } from './auth.js';
import { timingSafeEqual } from 'node:crypto';
import { novoSegredo, verificarTotp, uriTotp, novosCodigosReserva, hashReserva } from './totp.js';
import { VERSAO_LEGAL, paginaLegal } from './legal.js';
import {
  REGRAS_PADRAO, slugify, tokenSeguro, novoId, telefoneWhatsApp, cartaoPublico, statusPresente, opcoesOnline, duracaoOnline, precoOnline, horariosLivres, acoesDoHorario, pixConfigurado, sinalValor, pedidoExpirado, clienteBloqueada,
} from '../public/src/domain.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
import { ErroHttp, MIME, responder, json, corpoJson } from './http.js';
import { criarHandlerEstatico } from './estaticos.js';
import { criarRoteador } from './rotas.js';
import { criarHandlerContasEquipe } from './contas-equipe.js';
import { criarHandlerSincronizacao } from './sincronizacao.js';
import { criarHandlerPaginasPublicas } from './paginas-publicas.js';
import { mascararIp, criarControleTentativas } from './seguranca-operacional.js';
import { configuracaoOuErro } from './config.js';
const SESSAO_MS = 90 * 24 * 3600 * 1000;

export function criarServidor({
  dadosDir = process.env.DATA_DIR || path.join(AQUI, '..', 'data'),
  publicDir = path.join(AQUI, '..', 'public'),
  confiarProxy = configuracaoOuErro().confiarProxy, // quantos proxies confiáveis existem na frente (0 = nenhum)
  forcarHttps = configuracaoOuErro().forcarHttps,
  chave = configuracaoOuErro().chave,
  tetoContadores = 50_000, // limite de memória do controle de requisições por IP/rota
  empresa = {
    nome: process.env.EMPRESA_NOME || '', cnpj: process.env.EMPRESA_CNPJ || '', email: process.env.CONTATO_EMAIL || '',
    encarregado: process.env.ENCARREGADO || '', revisado: process.env.LEGAL_REVISADO === 'true',
  },
  metricasToken = process.env.METRICS_TOKEN || '',
  alertaUrl = process.env.ALERT_WEBHOOK_URL || '',
  backup = { dir: process.env.BACKUP_DIR || '', manter: Number(process.env.BACKUP_KEEP || 14), cadaHoras: Number(process.env.BACKUP_EVERY_HOURS || 24) },
  silencioso = false,
  cadastroAberto = process.env.ALLOW_SIGNUP !== 'false',
  fusoHorario = process.env.SALAO_TZ || 'America/Sao_Paulo',
  limites = true,
} = {}) {
  if (process.env.NODE_ENV === 'production' && dadosDir !== ':memory:' && !chave) {
    throw new Error('Produção bloqueada: defina SALAO_CHAVE (64 caracteres hexadecimais) para criptografar os dados pessoais.');
  }
  const banco = dadosDir === ':memory:' ? abrirBanco(':memory:', { chave, fusoHorario }) : (mkdirSync(dadosDir, { recursive: true }), abrirBanco(path.join(dadosDir, 'salao.db'), { chave, fusoHorario }));
  const metricas = { requisicoes: 0, erros5xx: 0, erros4xx: 0, limitados: 0, loginsFalhos: 0, bloqueios: 0 };

  /* ---------- logs sem dados pessoais (uma linha JSON por evento) ---------- */
  const log = (nivel, evento, extra = {}) => { if (!silencioso) console.log(JSON.stringify({ t: new Date().toISOString(), nivel, evento, ...extra })); };
  let ultimoAlerta = 0;
  function alertar(motivo) {
    log('alerta', motivo);
    if (!alertaUrl || Date.now() - ultimoAlerta < 60_000) return;
    ultimoAlerta = Date.now();
    fetch(alertaUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: `Meu Salão: ${motivo}` }), signal: AbortSignal.timeout(3000) }).catch(() => {});
  }
  /** Tira tokens dos caminhos antes de registrar (o link do cartão dá acesso ao cartão). */
  const caminhoSeguro = (p) => p.replace(/^(\/(?:c|g|m|r)\/)[^/]+/, '$1…').replace(/^(\/api\/publico\/(?:recibo|cartao|presente|parar|pedido|meus-dados|horarios|horario|agendar|foto)\/)[^/]+/, '$1…');
  /** Guarda o IP com o fim zerado (a.b.c.0), o bastante para investigar sem identificar a pessoa. */
  const ipMascarado = mascararIp;

  /* ---------- limites de uso (em memória) ---------- */
  const contadores = new Map();
  const limpeza = setInterval(() => { const t = Date.now(); for (const [k, v] of contadores) if (v.fim < t) contadores.delete(k); }, 60_000);
  limpeza.unref();
  /** Mantém a memória limitada: primeiro descarta o que já venceu; se ainda estiver cheio, descarta os mais antigos (10%). */
  function podarContadores(t) {
    for (const [k, v] of contadores) if (v.fim < t) contadores.delete(k);
    let sobra = contadores.size >= tetoContadores ? Math.ceil(tetoContadores * 0.1) : 0;
    for (const k of contadores.keys()) { if (sobra-- <= 0) break; contadores.delete(k); }
  }
  function limitar(chave, max, janelaMs) {
    if (!limites) return;
    const t = Date.now();
    let c = contadores.get(chave);
    if (!c || c.fim < t) {
      if (contadores.size >= tetoContadores) podarContadores(t);
      c = { n: 0, fim: t + janelaMs }; contadores.set(chave, c);
    }
    if (++c.n > max) { metricas.limitados++; throw new ErroHttp(429, 'Muitas tentativas. Espere um pouco e tente de novo.'); }
  }
  // Atrás de N proxies confiáveis, o IP real é o N-ésimo a partir do fim da lista (o começo da lista o cliente pode forjar).
  const ipDe = (req) => {
    if (confiarProxy > 0) {
      const lista = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
      const ip = lista[lista.length - confiarProxy];
      if (ip) return ip;
    }
    return req.socket?.remoteAddress || '?';
  };
  const https = (req) => req.socket?.encrypted || (confiarProxy > 0 && req.headers['x-forwarded-proto'] === 'https');

  /* ---------- bloqueio por conta (além do limite por IP) ---------- */
  const controleTentativas = criarControleTentativas({
    aoBloquear: () => alertar('conta bloqueada por tentativas de senha'),
  });
  function conferirBloqueio(email) {
    try { controleTentativas.conferirBloqueio(email); }
    catch (e) {
      if (e.status === 429) { metricas.bloqueios++; throw new ErroHttp(429, e.message); }
      throw e;
    }
  }
  function registrarFalha(email) { controleTentativas.registrarFalha(email); metricas.loginsFalhos++; }
  const limparFalhas = (email) => controleTentativas.limparFalhas(email);
  const hojeNoSalao = () => new Date().toLocaleDateString('sv-SE', { timeZone: fusoHorario });
  const agoraNoSalao = () => new Date().toLocaleTimeString('sv-SE', { timeZone: fusoHorario, hour: '2-digit', minute: '2-digit' });

  function usuarioLogado(req) {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
    const u = m && banco.usuarioDaSessao(hashToken(m[1]));
    if (u) banco.tocarSessao(hashToken(m[1]));
    if (!u) throw new ErroHttp(401, 'Entre na sua conta para continuar');
    return u;
  }
  /** Confere o segundo fator (código do app ou código de reserva). Devolve true se passou. */
  function segundoFatorOk(u, codigo) {
    const seg = banco.totpSegredo(u);
    const c = String(codigo || '').trim();
    if (!seg || !c) return false;
    const passo = verificarTotp(seg, c, u.totp_ultimo);
    if (passo) { banco.totpUsarPasso(u.id, passo); return true; }
    return banco.totpUsarReserva(u.id, hashReserva(c));
  }
  const exigirDono = (u) => { if (u.func) throw new ErroHttp(403, 'Só a dona do salão pode fazer isso'); return u; };
  const PERMISSAO_FUNCIONARIA = {
    leitura: ['clientes', 'atendimentos', 'agendamentos', 'presentes', 'config', 'fotos', 'recebimentos'],
    escrita: ['clientes', 'atendimentos', 'agendamentos', 'presentes', 'fotos', 'recebimentos'],
    naoApagar: ['clientes', 'atendimentos', 'presentes'],
  };
  const tokenDe = (req) => (/^Bearer (.+)$/.exec(req.headers.authorization || '') || [])[1] || '';
  function validarSenha(senha) {
    if (typeof senha !== 'string' || senha.length < 8 || senha.length > 200) throw new ErroHttp(400, 'A senha precisa ter pelo menos 8 caracteres');
  }
  const fotosPortfolio = (usuarioId) => banco.lista(usuarioId, 'fotos').filter((f) => f.portfolio === true && !f.clienteId).sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  const publicoUsuario = (u) => (u.func
    ? { papel: 'funcionaria', nome: u.func.nome, email: u.func.email, slug: u.slug, salao: u.salao, temCodigo: false, aceiteOk: true, precisaTrocarSenha: !!u.func.trocar_senha }
    : { papel: 'dona', email: u.email, slug: u.slug, salao: u.salao, temCodigo: !!u.codigo, aceiteOk: u.aceite_versao === VERSAO_LEGAL, cifrado: banco.cifraAtiva, doisFatores: !!u.totp_ativo, reservasRestantes: u.totp_ativo ? banco.totpReservasRestantes(u) : 0 });
  /** Cancela pedidos com sinal que passaram do prazo sem pagamento, liberando o horário. */
  const ultimaExpiracao = new Map();
  const expirarPedidos = (usuarioId) => {
    if (limites && Date.now() - (ultimaExpiracao.get(usuarioId) || 0) < 20_000) return; // evita varrer a agenda a cada visita pública
    ultimaExpiracao.set(usuarioId, Date.now());
    const regras = regrasDe(usuarioId), agora = Date.now();
    for (const ag of banco.lista(usuarioId, 'agendamentos')) {
      if (pedidoExpirado(ag, regras, agora)) banco.gravarDoServidor(usuarioId, 'agendamentos', ag.id, { ...ag, status: 'Cancelado', canceladoPor: 'expirou', canceladoEm: agora });
    }
  };
  const regrasDe = (usuarioId) => ({ ...REGRAS_PADRAO, ...(banco.lista(usuarioId, 'config').find((c) => c.id === 'regras') || {}) });

  const tratarContasEquipe = criarHandlerContasEquipe({
    banco, cadastroAberto, limitar, corpoJson, ErroHttp, hashSenha, validarSenha,
    log, metricas, metricasToken,
    usuarioLogado, hashToken, conferirBloqueio, conferirSenha, SENHA_FALSA,
    registrarFalha, limparFalhas, segundoFatorOk, timingSafeEqual, hashCodigo,
    novoCodigoRecuperacao, ipMascarado, exigirDono, tokenDe, novoSegredo,
    verificarTotp, uriTotp, novosCodigosReserva, hashReserva, json, abrirSessao,
    publicoUsuario, VERSAO_LEGAL, slugify, tokenSeguro,
  });

  const tratarSincronizacao = criarHandlerSincronizacao({
    banco, usuarioLogado, limitar, corpoJson, ErroHttp, expirarPedidos,
    PERMISSAO_FUNCIONARIA, ipMascarado, json,
  });

  const tratarPaginasPublicas = criarHandlerPaginasPublicas({
    banco, limitar, ErroHttp, json, responder, corpoJson,
    regrasDe, hojeNoSalao, agoraNoSalao, fotosPortfolio, expirarPedidos, ipMascarado,
    cartaoPublico, statusPresente, telefoneWhatsApp, opcoesOnline, duracaoOnline, precoOnline,
    pixConfigurado, horariosLivres, clienteBloqueada, sinalValor, acoesDoHorario,
    novoId, tokenSeguro, VERSAO_LEGAL,
  });

  /* ---------- API ---------- */
  const rotasSistema = criarRoteador()
    .on('GET', '/api/saude', ({ res }) => {
      try { banco.db.prepare('SELECT 1').get(); } catch { throw new ErroHttp(503, 'Banco indisponível'); }
      return json(res, 200, { ok: true });
    })
    .on('GET', '/api/eu', ({ req, res }) => json(res, 200, publicoUsuario(usuarioLogado(req))));

  async function api(req, res, url) {
    if (await rotasSistema.dispatch(req, res, url)) return;
    const ip = ipDe(req);
    if (req.method === 'GET' && url.pathname === '/api/aparelhos') {
      const u = usuarioLogado(req);
      const atual = hashToken(tokenDe(req));
      return json(res, 200, { aparelhos: banco.aparelhos(u.id, u.func?.id || null).map((a) => ({ id: a.id, aparelho: a.aparelho || 'Aparelho', criada: a.criada || null, ultimoUso: a.ultimo_uso || null, atual: a.hash === atual })) });
    }
    if (req.method === 'POST' && url.pathname === '/api/aparelhos/sair') {
      const u = usuarioLogado(req);
      const { id } = await corpoJson(req, 200);
      if (!Number.isInteger(id)) throw new ErroHttp(400, 'Aparelho inválido');
      const alvo = banco.aparelhos(u.id, u.func?.id || null).find((a) => a.id === id);
      if (!alvo) throw new ErroHttp(404, 'Aparelho não encontrado');
      if (alvo.hash === hashToken(tokenDe(req))) throw new ErroHttp(400, 'Para sair deste aparelho, use o botão Sair do menu.');
      banco.apagarAparelho(u.id, u.func?.id || null, id);
      banco.auditar(u.id, 'aparelho_desconectado', ipMascarado(ip), u.func ? u.func.nome : null);
      return json(res, 200, { ok: true });
    }
    if (await tratarContasEquipe(req, res, url, ip)) return;
    if (res.writableEnded) return;

    if (await tratarSincronizacao(req, res, url, ip)) return;

    /* ----- endpoints públicos ----- */
    await tratarPaginasPublicas(req, res, url, ip);
    if (res.writableEnded) return;

    throw new ErroHttp(404, 'Rota não encontrada');
  }

  function nomeAparelho(ua) {
    const u = String(ua || '');
    const so = /iPhone|iPad/.test(u) ? 'iPhone/iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac OS X/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'Aparelho';
    const nav = /Edg\//.test(u) ? 'Edge' : /OPR\/|Opera/.test(u) ? 'Opera' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Navegador';
    return `${nav} em ${so}`;
  }

  function abrirSessao(usuarioId, usuario, funcionarioId = null, ua = '') {
    const token = novoToken();
    banco.criarSessao(hashToken(token), usuarioId, Date.now() + SESSAO_MS, funcionarioId, nomeAparelho(ua));
    return { token, usuario };
  }

  const estatico = criarHandlerEstatico({ publicDir, empresa, responder, MIME, ErroHttp, paginaLegal });

  const servidor = http.createServer(async (req, res) => {
    const inicio = Date.now();
    metricas.requisicoes++;
    res.hsts = https(req);
    const ipInicial = ipDe(req); // o socket pode já ter sido fechado quando a resposta termina (ex.: corpo grande demais)
    res.on('finish', () => {
      if (res.statusCode >= 500) metricas.erros5xx++; else if (res.statusCode >= 400) metricas.erros4xx++;
      const p = req.url.split('?')[0];
      if (p.startsWith('/api/') || res.statusCode >= 400) log('info', 'req', { m: req.method, p: caminhoSeguro(p), s: res.statusCode, ms: Date.now() - inicio, ip: ipMascarado(ipInicial) });
    });
    try {
      if (forcarHttps && !https(req) && req.url !== '/api/saude') {
        res.statusCode = 308; res.setHeader('Location', `https://${req.headers.host}${req.url}`); return res.end();
      }
      const url = new URL(req.url, 'http://local');
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else await estatico(req, res, url);
    } catch (e) {
      const status = e instanceof ErroHttp ? e.status : 500;
      if (status === 500) { log('erro', 'erro_interno', { msg: String(e && e.message).slice(0, 200) }); alertar('erro interno no servidor'); }
      const msg = status === 500 ? 'Erro interno' : e.message;
      if (req.url.startsWith('/api/')) json(res, status, { erro: msg, ...(e.extra || {}) });
      else responder(res, status, msg, 'text/plain; charset=utf-8');
    }
  });

  /* ---------- rotinas: retenção e backup ---------- */
  function rotinas() {
    try { const r = banco.expurgar(); if (r.lapides || r.audit) log('info', 'expurgo', r); } catch (e) { alertar(`falha no expurgo: ${e.message}`); }
    if (!backup.dir || dadosDir === ':memory:') return;
    try {
      mkdirSync(backup.dir, { recursive: true });
      const nome = `salao-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
      banco.copiarPara(path.join(backup.dir, nome));
      const todos = readdirSync(backup.dir).filter((f) => /^salao-.*\.db$/.test(f)).sort();
      for (const velho of todos.slice(0, Math.max(0, todos.length - backup.manter))) rmSync(path.join(backup.dir, velho));
      log('info', 'backup_ok', { arquivo: nome });
    } catch (e) { alertar(`falha no backup: ${e.message}`); }
  }
  const tRotinas = setInterval(rotinas, Math.max(1, backup.cadaHoras) * 3600_000);
  tRotinas.unref();
  setTimeout(rotinas, 5_000).unref();
  servidor.on('close', () => { clearInterval(limpeza); clearInterval(tRotinas); banco.fechar(); });
  servidor.banco = banco;
  servidor.contadores = contadores; // exposto para testes de memória
  servidor.rotinas = rotinas;
  if (!silencioso && !banco.cifraAtiva && dadosDir !== ':memory:') log('aviso', 'sem_criptografia', { dica: 'defina SALAO_CHAVE para criptografar os dados pessoais' });
  return servidor;
}


if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const porta = Number(process.env.PORT || 8080);
  const servidor = criarServidor();
  servidor.listen(porta, () => console.log(JSON.stringify({ t: new Date().toISOString(), nivel: 'info', evento: 'inicio', porta })));
  // Ao parar (Ctrl+C ou docker stop), fecha o banco para não deixar gravações só no WAL.
  for (const sinal of ['SIGINT', 'SIGTERM']) process.once(sinal, () => {
    servidor.close(() => process.exit(0)); // o evento 'close' já fecha o banco
    servidor.closeAllConnections();
  });
}
