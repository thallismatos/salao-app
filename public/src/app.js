import { h, icone, marca, aviso, mostrarCodigo, janela } from './ui.js';
import * as acess from './acess.js';
import { abrirBusca } from './busca.js';
import * as sync from './sync.js';
import { st, app, carregar, alertasSalao, ehDona } from './estado.js';
import { moduloAtivo } from './domain.js';
import { vInicio } from './views/inicio.js';
import { vAgenda } from './views/agenda.js';
import { vAtender } from './views/atender.js';
import { vClientes, vCliente, abrirCliente } from './views/clientes.js';
import { vEstoque } from './views/estoque.js';
import { vComecar } from './views/comecar.js';
import { vAlertas } from './views/alertas.js';
import { vAuth } from './views/auth.js';

const raiz = document.getElementById('app');
/** Telas pouco usadas só são baixadas quando abertas (o app abre mais rápido). */
const tela = (arquivo, nome) => ({ carregarTela: () => import(`./views/${arquivo}.js`).then((m) => m[nome]) });
const ROTAS = {
  caixa: [tela('caixa', 'vCaixa'), 'Caixa', 'mais'],
  inicio: [vInicio, 'Início', 'inicio'], agenda: [vAgenda, 'Agenda', 'agenda'], atender: [vAtender, 'Atender', 'atender'],
  clientes: [vClientes, 'Clientes', 'clientes'], cliente: [vCliente, 'Cliente', 'clientes'],
  mais: [tela('mais', 'vMais'), 'Mais', 'mais'], retornos: [tela('financeiro', 'vRetornos'), 'Retornos', 'mais'], gastos: [tela('financeiro', 'vGastos'), 'Gastos', 'mais'],
  servicos: [tela('servicos', 'vServicos'), 'Serviços', 'mais'], presentes: [tela('financeiro', 'vPresentes'), 'Gift cards', 'mais'], 'qr-salao': [tela('mais', 'vQrSalao'), 'QR do salão', 'mais'], config: [tela('mais', 'vConfig'), 'Ajustes', 'mais'], conta: [tela('mais', 'vConta'), 'Conta e backup', 'mais'], privacidade: [tela('privacidade', 'vPrivacidade'), 'Privacidade', 'mais'], equipe: [tela('equipe', 'vEquipe'), 'Equipe', 'mais'], estoque: [vEstoque, 'Estoque', 'mais'], online: [tela('online', 'vOnline'), 'Agendamento online', 'mais'], relatorio: [tela('relatorio', 'vRelatorio'), 'Relatório do mês', 'mais'], alertas: [vAlertas, 'Alertas', 'alertas'], lembretes: [tela('lembretes', 'vLembretes'), 'Lembretes', 'mais'], portfolio: [tela('portfolio', 'vPortfolio'), 'Portfólio', 'mais'], comecar: [vComecar, 'Começar', 'mais'],
};
const SO_DONA = new Set(['servicos', 'caixa', 'gastos', 'config', 'privacidade', 'equipe', 'estoque', 'online', 'relatorio', 'portfolio', 'comecar']);
const ABAS = [['inicio', 'Início', 'inicio'], ['agenda', 'Agenda', 'agenda'], ['atender', 'Atender', 'zap'], ['clientes', 'Clientes', 'clientes']];
const TEXTO_ESTADO = { ok: 'Sincronizado', sincronizando: 'Sincronizando', offline: 'Sem internet', erro: 'Falha ao sincronizar', conflito: 'Revisar agenda', recusado: 'Revisar pendências', parado: '' };

let logado = false;
let ultimaRota = '';

function montarAbas() {
  const nav = document.getElementById('abas');
  nav.replaceChildren(...ABAS.map(([rota, rotulo, ic]) => h('a', { href: `#/${rota}`, 'data-aba': rota, class: rota === 'atender' ? 'destaque' : '' }, icone(ic, 22), h('span', {}, rotulo))),
    h('button', { type: 'button', class: 'aba-menu', 'aria-label': 'Abrir menu', onclick: () => abrirMenu() }, icone('menu', 22), h('span', {}, 'Menu'), h('span', { id: 'selo', class: 'selo', hidden: true })));
}

/* ----- menu lateral (hambúrguer no celular e no tablet, fixo no PC) ----- */
const menuEl = document.getElementById('menu');
const cortina = document.getElementById('cortina');
const btnMenu = document.getElementById('btn-menu');
const pc = window.matchMedia('(min-width: 1024px)');

function itensMenu() {
  const dona = ehDona();
  return [
    ['Principal', [['inicio', 'Início', 'inicio'], ['agenda', 'Agenda', 'agenda'], ['atender', 'Atender', 'zap'], ['clientes', 'Clientes', 'clientes'], ['alertas', 'Alertas', 'sino']]],
    ['Negócio', [dona && ['relatorio', 'Relatório do mês', 'grafico'], dona && ['caixa', 'Caixa e a receber', 'caixa'], dona && ['gastos', 'Gastos', 'gastos'], dona && moduloAtivo(st.regras, 'estoque') && ['estoque', 'Estoque e lucro', 'caixa'], ['lembretes', 'Lembretes do dia', 'chat'], ['retornos', 'Retornos', 'sino'], ['presentes', 'Gift cards', 'presente']].filter(Boolean)],
    ['Online', [dona && ['online', 'Agendamento online', 'agenda'], dona && moduloAtivo(st.regras, 'portfolio') && ['portfolio', 'Portfólio de fotos', 'estrela'], ['qr-salao', 'QR do salão', 'qr']].filter(Boolean)],
    dona ? ['Administração', [['equipe', 'Equipe', 'clientes'], ['privacidade', 'Privacidade e LGPD', 'escudo'], ['config', 'Ajustes', 'ajustes'], ['conta', 'Conta e backup', 'nuvem']]] : ['Conta', [['conta', 'Minha conta', 'nuvem']]],
  ];
}

function opcaoAcess(rotulo, valor, atual, aoEscolher) {
  return h('button', { type: 'button', class: `opcao ${valor === atual ? 'ativa' : ''}`, 'aria-pressed': String(valor === atual), onclick: () => { aoEscolher(valor); montarMenu(); } }, rotulo);
}

function montarMenu() {
  if (!logado) return;
  const p = acess.ler();
  const rota = location.hash.replace(/^#\//, '').split('/')[0] || 'inicio';
  menuEl.replaceChildren(
    h('div', { class: 'menu-topo' },
      h('span', { class: 'menu-marca' }, marca(40), h('span', {}, h('strong', {}, st.regras.salao), h('small', {}, st.conta?.papel === 'funcionaria' ? `${st.conta.nome} · funcionária` : st.conta?.email || ''))),
      h('button', { type: 'button', class: 'icone-botao menu-fechar', 'aria-label': 'Fechar menu', onclick: () => fecharMenu() }, icone('fechar', 22))),
    h('nav', { 'aria-label': 'Telas do app', class: 'menu-nav' }, itensMenu().map(([titulo, itens]) => h('div', { class: 'menu-grupo' },
      h('p', { class: 'menu-titulo' }, titulo),
      itens.map(([r, rotulo, ic]) => h('a', { href: `#/${r}`, class: 'menu-link', 'aria-current': r === rota || (r === 'clientes' && rota === 'cliente') ? 'page' : null, onclick: () => fecharMenu(false) }, icone(ic, 20), h('span', {}, rotulo), r === 'alertas' && h('span', { class: 'selo-inline', id: 'selo-menu', hidden: true })))))),
    h('div', { class: 'menu-acess', role: 'group', 'aria-label': 'Acessibilidade' },
      h('p', { class: 'menu-titulo' }, 'Acessibilidade'),
      h('div', { class: 'opcoes' }, h('span', { class: 'opcoes-rotulo' }, 'Letra'), opcaoAcess('A', undefined, p.fonte, (v) => acess.salvar({ fonte: v })), opcaoAcess('A+', 'g', p.fonte, (v) => acess.salvar({ fonte: v })), opcaoAcess('A++', 'gg', p.fonte, (v) => acess.salvar({ fonte: v }))),
      h('div', { class: 'opcoes' }, h('span', { class: 'opcoes-rotulo' }, 'Agenda'), opcaoAcess('Compacta', 'compacta', p.dens, (v) => acess.salvar({ dens: v })), opcaoAcess('Padrão', undefined, p.dens, (v) => acess.salvar({ dens: v })), opcaoAcess('Grande', 'grande', p.dens, (v) => acess.salvar({ dens: v }))),
      h('div', { class: 'opcoes', id: 'opcoes-cor' }, h('span', { class: 'opcoes-rotulo' }, 'Cor'), opcaoAcess('Vinho', undefined, p.cor, (v) => acess.salvar({ cor: v })), opcaoAcess('Rosa', 'rosa', p.cor, (v) => acess.salvar({ cor: v })), opcaoAcess('Marrom', 'marrom', p.cor, (v) => acess.salvar({ cor: v })), opcaoAcess('Oliva', 'oliva', p.cor, (v) => acess.salvar({ cor: v }))),
      h('div', { class: 'opcoes' }, h('span', { class: 'opcoes-rotulo' }, 'Tema'), opcaoAcess('Auto', undefined, p.tema, (v) => acess.salvar({ tema: v })), opcaoAcess('Claro', 'claro', p.tema, (v) => acess.salvar({ tema: v })), opcaoAcess('Escuro', 'escuro', p.tema, (v) => acess.salvar({ tema: v }))),
      h('label', { class: 'check menu-check' }, h('input', { type: 'checkbox', id: 'opt-balcao', checked: !!p.balcao, onchange: (e) => acess.salvar({ balcao: e.target.checked }) }), 'Modo balcão (botões e letras maiores)'),
      h('label', { class: 'check menu-check' }, h('input', { type: 'checkbox', checked: !!p.contraste, onchange: (e) => acess.salvar({ contraste: e.target.checked }) }), 'Alto contraste'),
      h('label', { class: 'check menu-check' }, h('input', { type: 'checkbox', checked: !!p.movimento, onchange: (e) => acess.salvar({ movimento: e.target.checked }) }), 'Reduzir animações')),
    h('button', { type: 'button', class: 'sec menu-sair', onclick: () => sync.encerrarSessao() }, icone('sair', 18), 'Sair da conta'));
  atualizarSelo();
}

function abrirMenu() {
  if (pc.matches) return;
  menuEl.dataset.aberto = 'true';
  menuEl.inert = false;
  cortina.hidden = false;
  btnMenu.setAttribute('aria-expanded', 'true');
  document.body.classList.add('sem-rolagem');
  menuEl.querySelector('a, button')?.focus();
}
function fecharMenu(devolverFoco = true) {
  menuEl.dataset.aberto = 'false';
  if (!pc.matches) menuEl.inert = true;
  cortina.hidden = true;
  btnMenu.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('sem-rolagem');
  if (devolverFoco && !pc.matches) btnMenu.focus();
}
function ajustarMenu() { menuEl.inert = !pc.matches && menuEl.dataset.aberto !== 'true'; if (pc.matches) fecharMenu(false); }
pc.addEventListener('change', ajustarMenu);
cortina.addEventListener('click', () => fecharMenu());
btnMenu.addEventListener('click', () => (menuEl.dataset.aberto === 'true' ? fecharMenu() : abrirMenu()));
document.addEventListener('keydown', (e) => {
  if (!logado) return;
  if (e.key === 'Escape' && menuEl.dataset.aberto === 'true') { fecharMenu(); return; }
  if (e.key === 'Tab' && menuEl.dataset.aberto === 'true') {
    const f = [...menuEl.querySelectorAll('a, button, input')].filter((x) => !x.disabled);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
  }
  const digitando = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.querySelector('dialog[open]');
  if ((e.key === '/' && !digitando) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); abrirBusca((hash) => app.ir(hash)); }
});
document.getElementById('btn-busca').append(icone('busca', 22));
document.getElementById('btn-busca').addEventListener('click', () => abrirBusca((hash) => app.ir(hash)));
document.getElementById('btn-alertas').append(icone('sino', 22), h('span', { id: 'selo-sino', class: 'selo', hidden: true }));
btnMenu.append(icone('menu', 24));

function pintarEstado(e = sync.estadoSync()) {
  const el = document.getElementById('estado-sync');
  if (!el) return;
  el.dataset.estado = e;
  el.querySelector('span').textContent = TEXTO_ESTADO[e] || '';
  el.hidden = !logado || e === 'parado';
}

function atualizarSelo() {
  const todos = alertasSalao();
  const n = todos.filter((a) => a.nivel === 'urgente' || a.nivel === 'aviso').length;
  const urgente = todos.some((a) => a.nivel === 'urgente');
  for (const id of ['selo', 'selo-sino', 'selo-menu']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.textContent = n; el.hidden = n === 0; el.dataset.urgente = urgente ? 'true' : 'false';
  }
  const sino = document.getElementById('btn-alertas');
  sino.setAttribute('aria-label', n ? `Alertas: ${n} ${n === 1 ? 'pedindo atenção' : 'pedindo atenção'}` : 'Alertas');
}

let desenhoAtual = 0;
async function desenhar() {
  if (!logado) return;
  const id = ++desenhoAtual;
  const [nome, arg] = location.hash.replace(/^#\//, '').split('/');
  if (SO_DONA.has(nome) && st.conta?.papel === 'funcionaria') { location.hash = '#/inicio'; return; }
  const [definicao, titulo, aba] = ROTAS[nome] || ROTAS.inicio;
  const rotaAtual = location.hash;
  let vista = definicao;
  if (definicao.carregarTela) {
    try { vista = await definicao.carregarTela(); } catch { aviso('Sem internet para abrir esta tela pela primeira vez. Tente de novo quando voltar.'); return; }
    if (id !== desenhoAtual || !logado) return;
  }
  raiz.replaceChildren(nome === 'atender' ? vista(() => abrirCliente()) : vista(arg));
  document.getElementById('titulo').textContent = nome === 'inicio' || !ROTAS[nome] ? st.regras.salao : titulo;
  document.title = `${titulo} · ${st.regras.salao}`;
  document.querySelectorAll('#abas a').forEach((a) => (a.dataset.aba === aba ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  montarMenu();
  window.scrollTo(0, 0);
  if (rotaAtual !== ultimaRota) { ultimaRota = rotaAtual; raiz.focus({ preventScroll: true }); }
}

app.render = async () => { if (!logado) return; await carregar(); await desenhar(); };
app.ir = (hash) => { if (location.hash === hash) app.render(); else location.hash = hash; };

/** Atualiza a tela quando chegam dados novos, sem atrapalhar quem está digitando. */
function aoReceber() {
  const digitando = document.querySelector('dialog[open]') || (raiz.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName));
  carregar().then(() => { if (!digitando) desenhar(); else atualizarSelo(); });
}

/** Contas antigas, ou termos atualizados: pede o aceite uma vez. */
function pedirAceite() {
  const ok = h('input', { type: 'checkbox', id: 'aceite-novo' });
  const botao = h('button', { class: 'grande', disabled: true, onclick: async () => { try { await sync.aceitarTermos(); dlg.close(); } catch (e) { aviso(e.message); } } }, 'Continuar');
  ok.addEventListener('change', () => { botao.disabled = !ok.checked; });
  const dlg = janela('Termos e privacidade', h('div', { class: 'campos' },
    h('p', { class: 'muted' }, 'Atualizamos os Termos de Uso e a Política de Privacidade. Leia e aceite para continuar usando o app.'),
    h('div', { class: 'acoes' }, h('a', { class: 'botao sec', href: '/termos', target: '_blank', rel: 'noopener' }, 'Termos de Uso'), h('a', { class: 'botao sec', href: '/privacidade', target: '_blank', rel: 'noopener' }, 'Privacidade')),
    h('label', { class: 'check consentimento' }, ok, h('span', {}, 'Li e aceito.')), botao));
  dlg.addEventListener('cancel', (e) => e.preventDefault());
}

/** Funcionária com senha inicial: precisa trocar antes de usar. */
let trocaAberta = false;
function pedirTrocaDeSenha() {
  if (trocaAberta) return;
  trocaAberta = true;
  const atual = h('input', { type: 'password', id: 'troca-atual', autocomplete: 'current-password', required: true });
  const nova = h('input', { type: 'password', id: 'troca-nova', autocomplete: 'new-password', minlength: 8, required: true });
  const erro = h('p', { class: 'pequeno neg', role: 'alert' });
  const dlg = janela('Crie sua senha', h('form', {
    class: 'campos',
    onsubmit: async (e) => {
      e.preventDefault();
      try { await sync.trocarSenha(atual.value, nova.value); st.conta = await sync.atualizarConta(); dlg.close(); trocaAberta = false; aviso('Senha trocada'); sync.sincronizar(); } catch (err) { erro.textContent = err.message; }
    },
  }, h('p', { class: 'muted' }, 'Por segurança, troque a senha que a dona do salão criou para você.'),
  h('label', {}, 'Senha inicial', atual), h('label', {}, 'Nova senha (mínimo 8 caracteres)', nova), erro, h('button', { type: 'submit', class: 'grande' }, 'Salvar senha')));
  dlg.addEventListener('cancel', (e) => e.preventDefault());
}

async function entrarNoApp() {
  st.conta = sync.sessaoAtual();
  logado = true;
  document.body.dataset.modo = 'app';
  montarAbas();
  ajustarMenu();
  await carregar();
  if (!location.hash || location.hash === '#/') location.hash = '#/inicio';
  desenhar();
  pintarEstado();
  sync.iniciarSync();
  const codigo = sync.pegarCodigoPendente();
  if (codigo) mostrarCodigo(codigo);
  sync.atualizarConta().then((c) => { st.conta = c; if (c.aceiteOk === false) pedirAceite(); if (c.precisaTrocarSenha) pedirTrocaDeSenha(); }).catch(() => {});
  if (st.conta?.precisaTrocarSenha) pedirTrocaDeSenha();
}

function mostrarAuth() {
  logado = false;
  fecharMenu(false);
  document.body.dataset.modo = 'auth';
  document.title = 'Entrar · Meu Salão';
  raiz.replaceChildren(vAuth(async () => { location.hash = '#/inicio'; await entrarNoApp(); }));
}

sync.aoReceberDados(aoReceber);
let ultimoAlerta = '';
sync.aoMudarEstado((estado) => {
  pintarEstado(estado);
  if (estado === 'ok') ultimoAlerta = '';
  // A pendência é reenviada de tempos em tempos: avisa só quando o motivo muda.
  if ((estado === 'conflito' || estado === 'recusado') && sync.detalheConflitoSync() !== ultimoAlerta) {
    ultimoAlerta = sync.detalheConflitoSync();
    aviso(ultimoAlerta);
  }
});
sync.aoPerderSessao((forcada) => {
  Object.assign(st, { conta: null, clientes: [], atendimentos: [], gastos: [], agendamentos: [], presentes: [] });
  mostrarAuth();
  if (forcada) aviso('Sua sessão expirou. Entre de novo.');
});
window.addEventListener('hashchange', () => app.render());
document.getElementById('estado-sync').addEventListener('click', () => {
  if (sync.estadoSync() === 'conflito') {
    location.hash = '#/agenda';
    aviso(sync.detalheConflitoSync());
    return;
  }
  if (sync.estadoSync() === 'recusado') aviso(sync.detalheConflitoSync());
  sync.sincronizar();
});
document.getElementById('marca-topo').append(marca(30));

function mostrarFalhaDeCarga(erro) {
  console.error(erro);
  raiz.replaceChildren(h('div', { class: 'cartao coluna', role: 'alert' },
    h('h2', {}, 'Não consegui abrir os dados deste aparelho'),
    h('p', {}, 'Feche as outras abas do app e tente de novo. Não limpe os dados do navegador: pode haver registros que ainda não foram enviados.'),
    h('button', { onclick: () => location.reload() }, 'Tentar de novo')));
}

try {
  if (sync.restaurarConta()) await entrarNoApp();
  else mostrarAuth();
} catch (erro) { mostrarFalhaDeCarga(erro); }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
