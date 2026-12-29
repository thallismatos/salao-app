// Assistente da primeira vez: horário, almoço, dias, serviços com preço e agendamento online, tudo numa tela.
import { h, icone, aviso } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import { st, app } from '../estado.js';
import { ONLINE_PADRAO, opcoesOnline, parseValor, minutos } from '../domain.js';

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const precisaDoAssistente = () => !st.regras.onboardingFeito && !st.regras.online?.ativo;
export async function dispensarAssistente() {
  await db.salvar('config', { ...st.regras, onboardingFeito: true });
  st.regras = { ...st.regras, onboardingFeito: true };
}

export function vComecar() {
  const o = opcoesOnline(st.regras);
  const almoco = (st.regras.bloqueios || []).find((b) => b.id === 'almoco');
  const inicio = h('input', { type: 'time', id: 'c-inicio', value: o.inicio });
  const fim = h('input', { type: 'time', id: 'c-fim', value: o.fim });
  const semAlmoco = h('input', { type: 'checkbox', id: 'c-sem-almoco', checked: !!st.regras.onboardingFeito && !almoco });
  const aIni = h('input', { type: 'time', id: 'c-almoco-ini', value: almoco?.inicio || '12:00' });
  const aFim = h('input', { type: 'time', id: 'c-almoco-fim', value: almoco?.fim || '13:00' });
  const dias = DIAS.map((_, i) => ({ i, el: h('input', { type: 'checkbox', checked: o.dias.includes(i), 'aria-label': DIAS[i] }) }));
  const ativo = h('input', { type: 'checkbox', id: 'c-ativo', checked: true });
  const erro = h('p', { class: 'pequeno neg', role: 'alert' });

  const base = o.servicos.map((nome) => ({ nome, dur: o.duracoes[nome] || 60, preco: o.precos[nome] || '' }));
  const linhas = h('div', { class: 'coluna', id: 'c-servicos' });
  const linha = (s, marcado = true) => {
    const ck = h('input', { type: 'checkbox', checked: marcado, 'aria-label': 'Oferecer este serviço' });
    const nome = h('input', { type: 'text', value: s.nome, maxlength: '40', 'aria-label': 'Nome do serviço' });
    const dur = h('input', { type: 'number', value: s.dur, min: '15', max: '480', step: '15', inputmode: 'numeric', 'aria-label': 'Duração em minutos' });
    const preco = h('input', { type: 'text', value: s.preco ? String(s.preco).replace('.', ',') : '', inputmode: 'decimal', placeholder: 'R$', 'aria-label': 'Preço' });
    const el = h('div', { class: 'linha-servico' }, ck, nome, dur, preco);
    el.ler = () => ({ ativo: ck.checked, nome: nome.value.trim(), dur: Number(dur.value), preco: preco.value.trim() });
    return el;
  };
  linhas.append(h('div', { class: 'linha-servico cab' }, h('span', {}), h('span', {}, 'Serviço'), h('span', {}, 'Minutos'), h('span', {}, 'Preço')), ...base.map((s) => linha(s)));

  const form = h('form', {
    class: 'campos', id: 'form-comecar',
    onsubmit: async (e) => {
      e.preventDefault();
      erro.textContent = '';
      if (minutos(fim.value) <= minutos(inicio.value)) { erro.textContent = 'O horário de fechar precisa ser depois do de abrir.'; return; }
      if (!semAlmoco.checked && minutos(aFim.value) <= minutos(aIni.value)) { erro.textContent = 'O fim do almoço precisa ser depois do começo.'; return; }
      const diasSel = dias.filter((d) => d.el.checked).map((d) => d.i);
      if (!diasSel.length) { erro.textContent = 'Escolha pelo menos um dia de atendimento.'; return; }
      const lidos = [...linhas.querySelectorAll('.linha-servico:not(.cab)')].map((l) => l.ler()).filter((s) => s.ativo && s.nome);
      if (!lidos.length) { erro.textContent = 'Deixe pelo menos um serviço marcado.'; return; }
      if (new Set(lidos.map((s) => s.nome.toLowerCase())).size !== lidos.length) { erro.textContent = 'Há dois serviços com o mesmo nome.'; return; }
      const precos = {}, duracoes = {};
      for (const s of lidos) {
        if (!(s.dur >= 15 && s.dur <= 480)) { erro.textContent = `Duração de "${s.nome}": entre 15 e 480 minutos.`; return; }
        duracoes[s.nome] = s.dur;
        if (s.preco) { const v = parseValor(s.preco); if (Number.isNaN(v) || v < 0) { erro.textContent = `Preço de "${s.nome}" inválido.`; return; } if (v > 0) precos[s.nome] = v; }
      }
      const outros = (st.regras.bloqueios || []).filter((b) => b.id !== 'almoco');
      const bloqueios = semAlmoco.checked ? outros : [...outros, { id: 'almoco', motivo: 'Almoço', dias: diasSel, inicio: aIni.value, fim: aFim.value }];
      const novo = { ...st.regras, onboardingFeito: true, bloqueios,
        online: { ...ONLINE_PADRAO, ...(st.regras.online || {}), ativo: ativo.checked, inicio: inicio.value, fim: fim.value, dias: diasSel, servicos: lidos.map((s) => s.nome), duracoes, precos } };
      await db.salvar('config', novo);
      st.regras = novo;
      aviso('Tudo salvo. Seu link de agendamento já pode ser usado.');
      location.hash = ativo.checked ? '#/online' : '#/inicio';
    },
  },
  h('h3', {}, '1. Quando você atende'),
  h('div', { class: 'duas' }, h('label', {}, 'Abre às', inicio), h('label', {}, 'Fecha às', fim)),
  h('div', {}, h('p', { class: 'rotulo-campo' }, 'Dias de atendimento'), h('div', { class: 'chips quebra' }, dias.map((d) => h('label', { class: 'chip-check' }, d.el, DIAS[d.i])))),
  h('label', { class: 'check' }, semAlmoco, 'Não paro para almoço'),
  h('div', { class: 'duas' }, h('label', {}, 'Almoço começa', aIni), h('label', {}, 'Almoço termina', aFim)),
  h('h3', {}, '2. O que você oferece'),
  h('p', { class: 'muted pequeno' }, 'Desmarque o que você não faz, ajuste os nomes e minutos, e coloque o preço. Sem preço, a cliente vê "valor a combinar".'),
  linhas,
  h('button', { type: 'button', class: 'sec pequeno', id: 'c-mais-servico', onclick: () => linhas.append(linha({ nome: '', dur: 60, preco: '' })) }, icone('mais_', 16), 'Outro serviço'),
  h('h3', {}, '3. Agendamento pelo link'),
  h('label', { class: 'check' }, ativo, 'Deixar minhas clientes pedirem horário pelo link (você aprova cada pedido)'),
  erro,
  h('div', { class: 'acoes' },
    h('button', { type: 'submit', id: 'c-salvar' }, 'Salvar e continuar'),
    h('button', { type: 'button', class: 'sec', id: 'c-pular', onclick: async () => { await dispensarAssistente(); location.hash = '#/inicio'; } }, 'Agora não')));
  return h('div', { class: 'coluna' }, h('p', { class: 'muted' }, 'Em dois minutos o app já sabe seus horários e serviços. Você muda tudo depois em Agendamento online e em Agenda → Bloqueios.'), form);
}

/** Convite no Início enquanto a dona não configurou nada. */
export const convite = () => h('section', { class: 'cartao destaque-suave coluna', id: 'convite-comecar' },
  h('h2', {}, 'Configure seu salão em 2 minutos'),
  h('p', { class: 'muted' }, 'Horário, almoço, serviços e preços, e o link para as clientes pedirem horário.'),
  h('div', { class: 'acoes' }, h('a', { class: 'botao', href: '#/comecar' }, 'Começar'), h('button', { class: 'sec', onclick: async () => { await dispensarAssistente(); app.render(); } }, 'Agora não')));
