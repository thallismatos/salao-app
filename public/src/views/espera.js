// Lista de espera: a cliente que quer um horário e não achou. Fica guardada na própria ficha (c.espera), então segue as regras de LGPD da cliente.
import { h, formulario, janela, icone } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import { st, app, hoje, clientePorId, porNome } from '../estado.js';
import { PERIODOS, listaEspera, esperaCompativel, linkWhatsApp, mensagemVaga, quando, fmtData, aceitaMensagens, motivoSemMensagem, telefoneWhatsApp } from '../domain.js';

const rotuloPeriodo = (p) => PERIODOS.find(([v]) => v === p)?.[1] || 'Qualquer horário';
const servicosOpcoes = () => [{ valor: '', rotulo: 'Qualquer serviço' }, ...(st.regras.online?.servicos || []).map((x) => ({ valor: x, rotulo: x }))];

/** Grava a cliente e já atualiza a lista em memória, para a tela refletir na hora. */
async function gravar(c) {
  await db.salvar('clientes', c);
  st.clientes = st.clientes.map((x) => (x.id === c.id ? c : x));
}

export async function sairDaEspera(clienteId) {
  const c = clientePorId(clienteId);
  if (!c?.espera) return;
  const { espera, ...resto } = c;
  await gravar(resto);
}

export function entrarNaEspera(clienteId = '', depois = () => {}) {
  formulario({
    titulo: 'Entrar na lista de espera',
    campos: [
      { nome: 'clienteId', rotulo: 'Cliente', tipo: 'select', opcoes: [{ valor: '', rotulo: 'Escolha a cliente' }, ...st.clientes.slice().sort(porNome).map((c) => ({ valor: c.id, rotulo: c.nome }))], valor: clienteId, obrigatorio: true },
      { nome: 'servico', rotulo: 'Serviço que ela quer', tipo: 'select', opcoes: servicosOpcoes(), valor: clientePorId(clienteId)?.espera?.servico || '' },
      { nome: 'periodo', rotulo: 'Quando pode', tipo: 'select', opcoes: PERIODOS.map(([valor, rotulo]) => ({ valor, rotulo })), valor: clientePorId(clienteId)?.espera?.periodo || 'qualquer' },
      { nome: 'obs', rotulo: 'Observação (ex.: só sextas)', tipo: 'text', valor: clientePorId(clienteId)?.espera?.obs || '' },
    ],
    aoSalvar: async (v) => {
      const c = clientePorId(v.clienteId);
      if (!c) throw new Error('Escolha a cliente.');
      await gravar({ ...c, espera: { desde: c.espera?.desde || hoje(), servico: v.servico, periodo: v.periodo, obs: v.obs.slice(0, 100) } });
      depois();
    },
  });
}

/** A lista inteira, com WhatsApp (convite genérico) e atalho para agendar. */
export function abrirEspera(abrirAgendamento) {
  const corpo = h('div', { class: 'coluna' });
  const dlg = janela('Lista de espera', corpo);
  const desenhar = () => {
    const lista = listaEspera(st.clientes);
    corpo.replaceChildren(
      h('p', { class: 'muted pequeno' }, 'Quando um horário cancelar ou vagar, o app avisa quem combina. Aqui está a lista completa, da mais antiga para a mais nova.'),
      lista.length ? h('ul', { class: 'lista' }, lista.map(({ c, e }) => h('li', { class: 'item' },
        h('div', { class: 'cresce' }, h('a', { href: `#/cliente/${c.id}`, onclick: () => dlg.close() }, h('strong', {}, c.nome)),
          h('span', { class: 'sub' }, `${e.servico || 'Qualquer serviço'} · ${rotuloPeriodo(e.periodo)} · desde ${fmtData(e.desde)}${e.obs ? ` · ${e.obs}` : ''}`),
          !aceitaMensagens(c) && h('span', { class: 'sub' }, motivoSemMensagem(c))),
        h('div', { class: 'duplo' },
          h('button', { class: 'pequeno', 'data-acao': 'agendar-espera', onclick: () => { dlg.close(); abrirAgendamento({ clienteId: c.id, servico: e.servico || '' }); } }, icone('agenda', 16), 'Agendar'),
          h('button', { class: 'perigo pequeno', onclick: async () => { await sairDaEspera(c.id); desenhar(); } }, 'Tirar')))))
        : h('p', { class: 'muted' }, 'Ninguém na lista de espera.'),
      h('div', { class: 'acoes' },
        h('button', { id: 'btn-entrar-espera', onclick: () => entrarNaEspera('', desenhar) }, icone('mais_', 18), 'Adicionar à lista'),
        h('button', { class: 'sec', onclick: () => { dlg.close(); app.render(); } }, 'Fechar')));
  };
  desenhar();
}

/** Um horário vagou (cancelado ou falta): mostra quem da lista combina, com o WhatsApp pronto. */
export function avisarVaga(ag, abrirAgendamento) {
  const compat = esperaCompativel(st.clientes, ag);
  if (!compat.length) return;
  const txt = quando(ag, hoje());
  const corpo = h('div', { class: 'coluna' },
    h('p', {}, `O horário ${txt} ficou livre. Estas clientes da lista de espera combinam:`),
    h('ul', { class: 'lista' }, compat.map(({ c, e }) => {
      const link = telefoneWhatsApp(c.telefone) ? linkWhatsApp(c.telefone, mensagemVaga(c, st.regras, txt)) : null;
      return h('li', { class: 'item' },
        h('div', { class: 'cresce' }, h('strong', {}, c.nome), h('span', { class: 'sub' }, `${e.servico || 'Qualquer serviço'} · ${rotuloPeriodo(e.periodo)}`)),
        h('div', { class: 'duplo' },
          link ? h('a', { class: 'botao pequeno', href: link, target: '_blank', rel: 'noopener' }, icone('chat', 16), 'Avisar') : h('span', { class: 'sub' }, 'Sem WhatsApp'),
          h('button', { class: 'sec pequeno', onclick: () => { dlg.close(); abrirAgendamento({ clienteId: c.id, data: ag.data, hora: ag.hora, servico: e.servico || ag.servico, valor: ag.valor }); } }, 'Agendar')));
    })),
    h('div', { class: 'acoes' }, h('button', { class: 'sec', onclick: () => dlg.close() }, 'Agora não')));
  const dlg = janela('Horário livre', corpo);
}
