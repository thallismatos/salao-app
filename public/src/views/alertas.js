// Central de alertas: tudo o que pede atenção, em cores por urgência.
import { h, icone } from '../ui.js';
import { alertasSalao } from '../estado.js';

export const NIVEIS = {
  urgente: { rotulo: 'Urgente', icone: 'alerta' },
  aviso: { rotulo: 'Atenção', icone: 'alerta' },
  info: { rotulo: 'Para fazer', icone: 'info' },
  ok: { rotulo: 'Boa notícia', icone: 'certo' },
};

/** Um alerta: cor, ícone e rótulo em texto (a cor nunca é a única pista). */
export function cartaoAlerta(a) {
  const nv = NIVEIS[a.nivel];
  return h('a', { class: `alerta alerta-${a.nivel}`, href: a.href },
    h('span', { class: 'alerta-icone', 'aria-hidden': 'true' }, icone(nv.icone, 22)),
    h('div', { class: 'cresce' }, h('span', { class: 'alerta-nivel' }, nv.rotulo), h('strong', {}, a.titulo), h('span', { class: 'sub' }, a.sub)),
    icone('seta', 18));
}

export function vAlertas() {
  const lista = alertasSalao();
  const cont = (n) => lista.filter((a) => a.nivel === n).length;
  return h('div', { class: 'coluna' },
    h('p', { class: 'muted' }, lista.length ? 'Do mais urgente ao mais tranquilo. Toque para resolver.' : 'Tudo em dia por aqui.'),
    lista.length > 0 && h('div', { class: 'legenda-alertas', 'aria-label': 'Resumo' },
      ['urgente', 'aviso', 'info', 'ok'].filter(cont).map((n) => h('span', { class: `pilula-alerta alerta-${n}` }, `${cont(n)} ${NIVEIS[n].rotulo.toLowerCase()}`))),
    lista.length ? h('div', { class: 'grade-alertas' }, lista.map(cartaoAlerta)) : h('div', { class: 'vazio' }, h('p', {}, 'Nenhum alerta no momento.')));
}
