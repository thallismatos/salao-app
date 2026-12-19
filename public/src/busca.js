// Busca global: clientes e telas do app, com atalho "/" ou Ctrl+K.
import { h, janela, icone } from './ui.js';
import { st, ehDona } from './estado.js';
import { norm } from './estado.js';

/** [rota, título, palavras-chave, soDona] */
export const TELAS = [
  ['inicio', 'Início', 'painel resumo kpi projeção receita', false], ['agenda', 'Agenda', 'horários semana dia confirmar', false],
  ['atender', 'Atender', 'registrar atendimento', false], ['clientes', 'Clientes', 'cadastro lista', false],
  ['alertas', 'Alertas', 'avisos pendências notificações', false], ['retornos', 'Retornos', 'chamar sumidas prêmios', false],
  ['presentes', 'Gift cards', 'presentes vales', false], ['qr-salao', 'QR do salão', 'cartaz cartão', false],
  ['gastos', 'Gastos', 'despesas contas pagar', true], ['relatorio', 'Relatório do mês', 'pdf imprimir resultado', true],
  ['estoque', 'Estoque e lucro', 'produtos ficha técnica custo', true], ['online', 'Agendamento online', 'link pedido horário', true],
  ['equipe', 'Equipe', 'funcionárias acessos', true], ['privacidade', 'Privacidade e LGPD', 'dados pedidos consentimento', true],
  ['config', 'Ajustes', 'prêmio prazos mensagens cashback meta', true], ['conta', 'Conta e backup', 'senha 2fa backup sair', false],
];

export function abrirBusca(ir) {
  if (document.querySelector('dialog[data-busca]')) return;
  const entrada = h('input', { type: 'search', id: 'campo-busca', placeholder: 'Cliente, telefone ou tela…', autocomplete: 'off', 'aria-label': 'Buscar' });
  const lista = h('ul', { class: 'lista', id: 'resultados-busca', role: 'listbox', 'aria-label': 'Resultados' });
  let dlg;
  const ir_ = (hash) => { dlg.close(); ir(hash); };
  const pintar = () => {
    const q = norm(entrada.value.trim());
    const dona = ehDona();
    const telas = TELAS.filter(([, t, k, so]) => (dona || !so) && (!q || norm(`${t} ${k}`).includes(q))).slice(0, q ? 6 : 5)
      .map(([r, t]) => ({ href: `#/${r}`, titulo: t, sub: 'Tela', ic: 'seta' }));
    const clientes = q ? st.clientes.filter((c) => norm(c.nome).includes(q) || (c.telefone || '').replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§')).slice(0, 8)
      .map((c) => ({ href: `#/cliente/${c.id}`, titulo: c.nome, sub: c.telefone || 'Cliente', ic: 'clientes' })) : [];
    const todos = [...clientes, ...telas];
    lista.replaceChildren(...(todos.length ? todos.map((r) => h('li', { role: 'option' }, h('a', { class: 'item', href: r.href, onclick: (e) => { e.preventDefault(); ir_(r.href); } },
      h('span', { class: 'icone-caixa' }, icone(r.ic, 18)), h('div', { class: 'cresce' }, h('strong', {}, r.titulo), h('span', { class: 'sub' }, r.sub))))) : [h('li', { class: 'vazio' }, 'Nada encontrado.')]));
  };
  entrada.addEventListener('input', pintar);
  entrada.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const a = lista.querySelector('a'); if (a) { e.preventDefault(); ir_(a.getAttribute('href')); } } });
  dlg = janela('Buscar', h('div', { class: 'campos' }, entrada, lista));
  dlg.dataset.busca = '1';
  pintar();
  entrada.focus();
}
