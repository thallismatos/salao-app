// Catálogo de serviços do salão (somente a dona): nome, duração e preço padrão. Alimenta agenda, atendimento, estoque e agendamento online.
import { h, icone, formulario, aviso } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import { st, app } from '../estado.js';
import { catalogoServicos, fmtBRL, parseValor, opcoesOnline } from '../domain.js';

/** Grava o catálogo e mantém preço/duração do agendamento online em sincronia (o online guarda por nome do serviço). */
async function salvarCatalogo(lista) {
  const o = opcoesOnline(st.regras);
  const duracoes = {}, precos = {};
  for (const x of lista) { duracoes[x.nome] = x.dur; if (x.preco > 0) precos[x.nome] = x.preco; }
  const nomes = new Set(lista.map((x) => x.nome));
  const oferecidos = (st.regras.online?.servicos || o.servicos).filter((n) => nomes.has(n));
  st.regras = { ...st.regras, catalogo: lista, online: { ...(st.regras.online || {}), servicos: oferecidos, duracoes, precos } };
  await db.salvar('config', st.regras);
}

function editar(x) {
  formulario({
    titulo: x ? 'Editar serviço' : 'Novo serviço',
    campos: [
      { nome: 'nome', rotulo: 'Nome do serviço', valor: x?.nome, obrigatorio: true },
      { nome: 'dur', rotulo: 'Duração (minutos)', tipo: 'num', valor: String(x?.dur || 60), obrigatorio: true },
      { nome: 'preco', rotulo: 'Preço padrão (R$)', tipo: 'valor', valor: x?.preco ? String(x.preco).replace('.', ',') : '', dica: 'Aparece sozinho ao atender e no link de agendamento.' },
    ],
    aoSalvar: async (v) => {
      const nome = v.nome.trim().slice(0, 40);
      const dur = Math.round(Number(v.dur));
      const preco = v.preco ? parseValor(v.preco) : 0;
      if (!nome || nome.toLowerCase() === 'outro') throw new Error('Escolha outro nome (o "Outro" já existe sozinho).');
      if (!(dur >= 15 && dur <= 480)) throw new Error('A duração deve ficar entre 15 e 480 minutos.');
      if (Number.isNaN(preco) || preco < 0) throw new Error('Preço inválido.');
      const lista = catalogoServicos(st.regras);
      if (lista.some((y) => y.nome.toLowerCase() === nome.toLowerCase() && y.nome !== x?.nome)) throw new Error('Já existe um serviço com esse nome.');
      const novo = { nome, dur, preco };
      await salvarCatalogo(x ? lista.map((y) => (y.nome === x.nome ? novo : y)) : [...lista, novo]);
      app.render();
    },
  });
}

export function vServicos() {
  const lista = catalogoServicos(st.regras);
  return h('div', { class: 'coluna' },
    h('a', { class: 'voltar', href: '#/mais' }, icone('voltar', 18), 'Mais'),
    h('p', { class: 'muted' }, 'Seus serviços, com tempo e preço. Eles aparecem na agenda, no atendimento, na ficha técnica e no link de agendamento online. Atendimentos antigos mantêm o nome que tinham.'),
    h('div', { class: 'acoes' }, h('button', { id: 'btn-novo-servico', onclick: () => editar(null) }, icone('mais_', 18), 'Novo serviço')),
    lista.length ? h('ul', { class: 'lista' }, lista.map((x) => h('li', { class: 'item' },
      h('div', { class: 'cresce' }, h('strong', {}, x.nome), h('span', { class: 'sub' }, `${x.dur} min · ${x.preco ? fmtBRL(x.preco) : 'sem preço padrão'}`)),
      h('button', { class: 'sec pequeno', onclick: () => editar(x) }, 'Editar'),
      h('button', { class: 'perigo pequeno', 'aria-label': `Remover ${x.nome}`, onclick: async () => {
        if (!confirm(`Remover "${x.nome}"? Os atendimentos já feitos continuam com esse nome.`)) return;
        await salvarCatalogo(lista.filter((y) => y.nome !== x.nome)); aviso('Serviço removido.'); app.render();
      } }, 'Remover')))) : h('div', { class: 'vazio' }, h('p', {}, 'Nenhum serviço. Cadastre o primeiro.')));
}
