import { h, icone } from '../ui.js';
import { app } from '../estado.js';
import { hojeISO, mesesAtras } from '../domain.js';

let ym = hojeISO().slice(0, 7);
export const mesSel = () => ym;

export function seletorMes() {
  const [y, m] = ym.split('-').map(Number);
  const nome = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const ir = (n) => { ym = mesesAtras(ym, n); app.render(); };
  return h('div', { class: 'seletor-mes' },
    h('button', { class: 'sec pequeno', 'aria-label': 'Mês anterior', onclick: () => ir(1) }, icone('voltar', 16)),
    h('strong', {}, nome),
    h('button', { class: 'sec pequeno', 'aria-label': 'Próximo mês', onclick: () => ir(-1) }, icone('seta', 16)));
}
