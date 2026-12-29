// Conta e sincronização com o servidor. Funciona offline: o que não foi enviado fica marcado e sobe depois.
import * as db from './db.js';
import { atrasoDaTentativa, deveTentarNovamente } from './sync-retry.js';

const CHAVE = 'salao.sessao';
let sessao = null;
let estado = 'parado'; // parado | sincronizando | ok | offline | erro | conflito
let mensagemConflito = '';
let rejeicoesSync = new Set();
let rodando = false;
let outraVez = false;
let timer = null;
let timerNovaTentativa = null;
let tentativasFalhas = 0;
let versaoSessao = 0;
let gatilhosIniciados = false;
let esperaMudanca = null;
const ouvintesEstado = new Set();
let aoReceber = () => {};
let aoSairDaConta = () => {};

try { sessao = JSON.parse(localStorage.getItem(CHAVE)); } catch { sessao = null; }

export const sessaoAtual = () => sessao;
/** Dona e funcionária ficam em bancos locais separados, para a funcionária nunca ver no aparelho o que o servidor não deixa. */
const nomeBanco = (s) => (s.papel === 'funcionaria' ? `salao-${s.slug}-func` : `salao-${s.slug}`);
export const estadoSync = () => estado;
export const detalheConflitoSync = () => mensagemConflito;
export const foiRejeitado = (tipo, id) => rejeicoesSync.has(`${tipo}/${id}`);
export const aoMudarEstado = (fn) => { ouvintesEstado.add(fn); return () => ouvintesEstado.delete(fn); };
export const aoReceberDados = (fn) => { aoReceber = fn; };
export const aoPerderSessao = (fn) => { aoSairDaConta = fn; };

function definirEstado(e) {
  estado = e;
  ouvintesEstado.forEach((f) => f(e));
}

export async function api(caminho, corpo, { metodo = 'POST', semSessao = false } = {}) {
  const tokenUsado = !semSessao ? sessao?.token : null;
  let r;
  try {
    r = await fetch(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', ...(tokenUsado ? { authorization: `Bearer ${tokenUsado}` } : {}) },
      body: metodo === 'GET' ? undefined : JSON.stringify(corpo ?? {}),
    });
  } catch {
    const e = new Error('Sem conexão com o servidor');
    e.offline = true;
    throw e;
  }
  let dados = {};
  try { dados = await r.json(); } catch { /* sem corpo */ }
  if (!r.ok) {
    if (r.status === 401 && tokenUsado && sessao?.token === tokenUsado) await encerrarSessao(true);
    const e = new Error(dados.erro || `Erro ${r.status}`);
    e.status = r.status;
    const retryAfter = r.headers.get('retry-after');
    if (retryAfter) {
      const segundos = Number(retryAfter);
      const data = Date.parse(retryAfter);
      e.retryAfter = Number.isFinite(segundos) ? segundos * 1000 : (Number.isFinite(data) ? Math.max(0, data - Date.now()) : null);
    }
    e.precisa2fa = !!dados.precisa2fa;
    e.extra = dados;
    throw e;
  }
  return dados;
}

async function abrirConta(resp) {
  versaoSessao++;
  rejeicoesSync = new Set();
  sessao = { token: resp.token, ...resp.usuario };
  localStorage.setItem(CHAVE, JSON.stringify(sessao));
  db.usarConta(nomeBanco(sessao));
  return sessao;
}

let codigoPendente = null;
/** Código de recuperação recém-criado, entregue uma única vez para a tela mostrar. */
export const pegarCodigoPendente = () => { const c = codigoPendente; codigoPendente = null; return c; };
const abrirComCodigo = async (resp) => { codigoPendente = resp.codigoRecuperacao || null; return abrirConta(resp); };

export const cadastrar = async (email, senha, salao) => abrirComCodigo(await api('/api/cadastro', { email, senha, salao, aceite: true }, { semSessao: true }));
export const aceitarTermos = () => api('/api/aceite', {});
export const excluirConta = (senha) => api('/api/excluir-conta', { senha });
export const atividade = async () => (await api('/api/auditoria', null, { metodo: 'GET' })).eventos;
export const atualizarConta = async () => { const eu = await api('/api/eu', null, { metodo: 'GET' }); sessao = { ...sessao, ...eu }; localStorage.setItem(CHAVE, JSON.stringify(sessao)); return sessao; };
export const recuperar = async (email, codigo, novaSenha, codigo2fa) => abrirComCodigo(await api('/api/recuperar', { email, codigo, novaSenha, codigo2fa }, { semSessao: true }));
export const doisFatoresIniciar = (senha) => api('/api/2fa/iniciar', { senha });
export const doisFatoresAtivar = async (codigo) => (await api('/api/2fa/ativar', { codigo })).codigosReserva;
export const doisFatoresDesativar = (senha, codigo) => api('/api/2fa/desativar', { senha, codigo });
export const trocarSenha = (atual, nova) => api('/api/senha', { atual, nova });
export const listarAparelhos = () => api('/api/aparelhos', undefined, { metodo: 'GET' });
export const desconectarAparelho = (id) => api('/api/aparelhos/sair', { id });
export const sairDeTodos = () => api('/api/sair-todos', {});
export const novoCodigo = async (senha) => (await api('/api/codigo-recuperacao', { senha })).codigoRecuperacao;
export const entrar = async (email, senha, codigo) => abrirConta(await api('/api/entrar', { email, senha, codigo }, { semSessao: true }));

export function restaurarConta() {
  if (!sessao) return null;
  versaoSessao++;
  db.usarConta(nomeBanco(sessao));
  return sessao;
}

export async function encerrarSessao(forcada = false) {
  versaoSessao++;
  rejeicoesSync = new Set();
  const antiga = sessao;
  sessao = null;
  localStorage.removeItem(CHAVE);
  setStopped();
  if (antiga && !forcada) { try { await fetch('/api/sair', { method: 'POST', headers: { authorization: `Bearer ${antiga.token}` } }); } catch { /* offline */ } }
  aoSairDaConta(forcada);
}

function setStopped() {
  clearInterval(timer);
  clearTimeout(timerNovaTentativa);
  timer = null;
  timerNovaTentativa = null;
  tentativasFalhas = 0;
  definirEstado('parado');
}

function agendarNovaTentativa(erro) {
  clearTimeout(timerNovaTentativa);
  if (!deveTentarNovamente(erro)) return;
  const atraso = atrasoDaTentativa(erro, tentativasFalhas++);
  timerNovaTentativa = setTimeout(() => {
    timerNovaTentativa = null;
    sincronizar();
  }, atraso);
}

const SESSAO_TROCADA = 'SESSAO_TROCADA';
function validarSessaoDaOperacao(versao, token) {
  if (versao !== versaoSessao || !sessao || sessao.token !== token) {
    const erro = new Error(SESSAO_TROCADA);
    erro.codigo = SESSAO_TROCADA;
    throw erro;
  }
}

function textoDoConflito(extra) {
  const c = extra?.conflito;
  const outro = extra?.conflitandoCom;
  return c?.data && c?.hora
    ? `Conflito de agenda em ${c.data} às ${c.hora}${outro?.hora ? `: já existe um agendamento às ${outro.hora}.` : '.'} A alteração continua salva neste aparelho, mas ainda não foi sincronizada. Revise a agenda, ajuste o horário ou profissional e tente novamente.`
    : 'Há um conflito de agenda. Sua alteração continua salva neste aparelho, mas ainda não foi sincronizada. Atualize a agenda, revise o horário e tente novamente.';
}

// Quem precisa esperar o envio terminar recebe a mesma promessa do envio em andamento.
let emAndamento = null;
export function sincronizar() {
  if (rodando) { outraVez = true; return emAndamento; }
  emAndamento = executarSincronizacao();
  return emAndamento;
}

/** Só apaga os dados do aparelho quando não sobrou nada para enviar. Devolve quantas alterações impediram. */
export async function sairELimpar() {
  await sincronizar();
  const restantes = (await db.pendentes()).length;
  if (restantes) return restantes;
  await db.apagarBancoLocal();
  await encerrarSessao();
  return 0;
}

async function executarSincronizacao() {
  if (!sessao) return;
  if (!navigator.onLine) { definirEstado('offline'); return; }
  rodando = true;
  const versaoOperacao = versaoSessao;
  const tokenOperacao = sessao.token;
  const contaOperacao = db.nomeContaAtual();
  definirEstado('sincronizando');
  let recebeu = false;
  try {
    const recusados = new Map();
    do {
      outraVez = false;
      let continuar = true;
      while (continuar) {
        validarSessaoDaOperacao(versaoOperacao, tokenOperacao);
        const desde = await db.lerMeta('rev', 0, contaOperacao);
        validarSessaoDaOperacao(versaoOperacao, tokenOperacao);
        const { mudancas: lote, mais: haMaisPendentes } = await db.lotePendente({ limite: 400, maxBytes: 700_000, conta: contaOperacao });
        validarSessaoDaOperacao(versaoOperacao, tokenOperacao);
        const resp = await api('/api/sync', { desde, mudancas: lote, aceitaParcial: true });
        validarSessaoDaOperacao(versaoOperacao, tokenOperacao);
        const fora = new Set((resp.rejeitados || []).map((r) => `${r.tipo}/${r.id}`));
        for (const r of resp.rejeitados || []) recusados.set(`${r.tipo}/${r.id}`, r);
        const aceitos = lote.filter((m) => !fora.has(`${m.tipo}/${m.id}`));
        // O recusado continua pendente neste aparelho e volta a ser tentado na próxima sincronização.
        await db.marcarEnviados(aceitos, contaOperacao);
        validarSessaoDaOperacao(versaoOperacao, tokenOperacao);
        if (await db.aplicarRemotos(resp.mudancas, contaOperacao, aceitos, resp.canonicos || [])) recebeu = true;
        validarSessaoDaOperacao(versaoOperacao, tokenOperacao);
        await db.gravarMeta('rev', resp.rev, contaOperacao);
        continuar = resp.mais || (haMaisPendentes && aceitos.length > 0);
      }
    } while (outraVez);
    clearTimeout(timerNovaTentativa);
    timerNovaTentativa = null;
    tentativasFalhas = 0;
    rejeicoesSync = new Set(recusados.keys());
    const conflito = [...recusados.values()].find((r) => r.codigo === 'CONFLITO_AGENDA');
    if (conflito) { mensagemConflito = textoDoConflito(conflito.extra); definirEstado('conflito'); }
    else if (recusados.size) {
      mensagemConflito = `${recusados.size} alteração(ões) não foram aceitas e continuam salvas neste aparelho: ${[...new Set([...recusados.values()].map((r) => r.erro))].slice(0, 3).join('; ')}. O restante foi sincronizado.`;
      definirEstado('recusado');
    } else { mensagemConflito = ''; definirEstado('ok'); }
    if (recebeu) aoReceber();
  } catch (e) {
    if (e.codigo === SESSAO_TROCADA || versaoOperacao !== versaoSessao || !sessao || sessao.token !== tokenOperacao) {
      // Uma resposta da conta anterior nunca deve ser aplicada ao banco da conta nova.
    } else if (e.status === 409) {
      mensagemConflito = textoDoConflito(e.extra);
      definirEstado('conflito');
    } else {
      definirEstado(e.offline ? 'offline' : 'erro');
      agendarNovaTentativa(e);
    }
  } finally {
    rodando = false;
    if (sessao && (outraVez || versaoOperacao !== versaoSessao)) {
      outraVez = false;
      queueMicrotask(() => sincronizar());
    }
  }
}

/** Liga os gatilhos: mudanças locais, volta da internet, aba visível e relógio. */
export function iniciarSync() {
  if (!gatilhosIniciados) {
    gatilhosIniciados = true;
    db.aoMudar(() => { clearTimeout(esperaMudanca); esperaMudanca = setTimeout(sincronizar, 700); });
    window.addEventListener('online', () => { clearTimeout(timerNovaTentativa); timerNovaTentativa = null; sincronizar(); });
    window.addEventListener('offline', () => definirEstado('offline'));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar(); });
  }
  if (!timer) timer = setInterval(() => { if (document.visibilityState === 'visible') sincronizar(); }, 45_000);
  sincronizar();
}

export const equipe = async () => (await api('/api/equipe', null, { metodo: 'GET' })).equipe;
export const equipeCriar = (nome, email, senha) => api('/api/equipe', { nome, email, senha });
export const equipeAtivo = (id, ativo) => api(`/api/equipe/${id}/ativo`, { ativo });
export const equipeSenha = (id, senha) => api(`/api/equipe/${id}/senha`, { senha });
export const equipeExcluir = (id) => api(`/api/equipe/${id}/excluir`, {});
