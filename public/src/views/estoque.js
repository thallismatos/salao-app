// Estoque básico + ficha técnica dos serviços + lucro por serviço (somente a dona).
import { h, formulario, janela, icone, aviso } from '../ui.js';
import * as db from '../db.js';
import { st, app, hoje } from '../estado.js';
import { FORMAS_RECEBER, fmtData, SERVICOS, fmtBRL, parseValor, novoId, estoqueAtual, estoqueBaixo, lucroPorServico, rotuloMes , servicosDoSalao } from '../domain.js';
import { mesSel, seletorMes } from './mes.js';

const UNIDADES = ['un', 'ml', 'g', 'frasco', 'caixa', 'par'];
const num = (t) => { const n = Number(String(t).trim().replace(',', '.')); return n; };
const fmtQtd = (q) => String(Math.round(q * 100) / 100).replace('.', ',');

function abrirProduto(p) {
  const edicao = !!p;
  formulario({
    titulo: edicao ? 'Editar produto' : 'Novo produto',
    campos: [
      { nome: 'nome', rotulo: 'Produto', valor: p?.nome, obrigatorio: true },
      { nome: 'unidade', rotulo: 'Unidade de medida', tipo: 'select', opcoes: UNIDADES, valor: p?.unidade || 'un' },
      ...(edicao ? [] : [{ nome: 'qtd', rotulo: 'Quantidade em estoque agora', tipo: 'valor', valor: '0' }]),
      { nome: 'custo', rotulo: 'Custo por unidade (R$)', tipo: 'valor', valor: p?.custo ? String(p.custo).replace('.', ',') : '', dica: 'Ex.: um esmalte de R$ 12 com 8 ml = custo 1,50 por ml, se você contar em ml.' },
      { nome: 'preco', rotulo: 'Preço de venda por unidade (R$, se você vende este produto)', tipo: 'valor', valor: p?.preco ? String(p.preco).replace('.', ',') : '' },
      { nome: 'minimo', rotulo: 'Avisar quando chegar em', tipo: 'valor', valor: p?.minimo ? fmtQtd(p.minimo) : '' },
    ],
    aoSalvar: async (v) => {
      const custo = v.custo ? parseValor(v.custo) : 0;
      const minimo = v.minimo ? num(v.minimo) : 0;
      const preco = v.preco ? parseValor(v.preco) : 0;
      if (Number.isNaN(preco) || preco < 0) throw new Error('Preço de venda inválido.');
      const qtd = edicao ? p.qtd : (v.qtd ? num(v.qtd) : 0);
      if ([custo, minimo, qtd].some((n) => Number.isNaN(n) || n < 0)) throw new Error('Confira os números (use zero ou valores positivos).');
      await db.salvar('produtos', { ...(p || { id: novoId(), contadoEm: Date.now() }), nome: v.nome, unidade: v.unidade, custo, minimo, qtd, ...(preco > 0 ? { preco } : { preco: 0 }) });
      app.render();
    },
    aoExcluir: edicao ? async () => {
      if (!confirm('Excluir este produto? As fichas dos serviços que usam ele perdem esse item.')) throw new Error('Cancelado.');
      await db.apagar('produtos', p.id);
      await limparFichas(p.id);
      app.render();
    } : null,
  });
}

async function limparFichas(produtoId) {
  const fichas = Object.fromEntries(Object.entries(st.regras.fichas || {}).map(([s, l]) => [s, l.filter((i) => i.produtoId !== produtoId)]));
  await db.salvar('config', { ...st.regras, fichas });
}

function vender(p) {
  const atual = estoqueAtual(p, st.atendimentos, st.vendas);
  formulario({
    titulo: `Vender · ${p.nome}`,
    rotulo: 'Registrar venda',
    campos: [
      { nome: 'qtd', rotulo: `Quantidade (${p.unidade})`, tipo: 'valor', valor: '1', obrigatorio: true, dica: `Em estoque: ${fmtQtd(atual)}` },
      { nome: 'valor', rotulo: 'Valor total (R$)', tipo: 'valor', valor: p.preco ? String(p.preco).replace('.', ',') : '', obrigatorio: true, dica: 'Preencha o valor total da venda (preço × quantidade).' },
      { nome: 'pagamento', rotulo: 'Pagamento', tipo: 'select', opcoes: FORMAS_RECEBER, valor: 'PIX' },
      ...((st.regras.profissionais || []).length ? [{ nome: 'profissionalId', rotulo: 'Quem vendeu (para a comissão)', tipo: 'select', opcoes: [{ valor: '', rotulo: 'Ninguém' }, ...st.regras.profissionais.map((x) => ({ valor: x.id, rotulo: x.nome }))] }] : []),
      { nome: 'clienteId', rotulo: 'Cliente (opcional)', tipo: 'select', opcoes: [{ valor: '', rotulo: 'Sem cliente' }, ...st.clientes.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((c) => ({ valor: c.id, rotulo: c.nome }))], valor: '' },
    ],
    aoSalvar: async (v) => {
      const qtd = num(v.qtd), valor = parseValor(v.valor);
      if (!(qtd > 0) || Number.isNaN(valor) || valor <= 0) throw new Error('Informe a quantidade e o valor da venda.');
      if (qtd > atual) throw new Error(`Só há ${fmtQtd(atual)} ${p.unidade} em estoque. Registre a entrada antes.`);
      const venda = { id: novoId(), data: hoje(), produtoId: p.id, nome: p.nome, qtd, valor, pagamento: v.pagamento, ...(v.profissionalId ? { profissionalId: v.profissionalId } : {}), ...(v.clienteId ? { clienteId: v.clienteId } : {}), criadoEm: Date.now() };
      await db.salvar('vendas', venda);
      st.vendas.push(venda);
      app.render();
    },
  });
}

function entrada(p) {
  const atual = estoqueAtual(p, st.atendimentos, st.vendas);
  formulario({
    titulo: `Entrada · ${p.nome}`,
    campos: [
      { nome: 'qtd', rotulo: `Quanto chegou (${p.unidade})`, tipo: 'valor', obrigatorio: true },
      { nome: 'total', rotulo: 'Quanto pagou no total (R$)', tipo: 'valor', dica: 'Se informar, o custo por unidade é atualizado e o gasto entra na aba Gastos (categoria Esmaltes e produtos).' },
    ],
    aoSalvar: async (v) => {
      const qtd = num(v.qtd);
      const total = v.total ? parseValor(v.total) : 0;
      if (!(qtd > 0) || Number.isNaN(total) || total < 0) throw new Error('Informe uma quantidade maior que zero.');
      await db.salvar('produtos', { ...p, qtd: Math.round((atual + qtd) * 100) / 100, contadoEm: Date.now(), ...(total > 0 ? { custo: Math.round((total / qtd) * 10000) / 10000 } : {}) });
      if (total > 0) await db.salvar('gastos', { id: novoId(), data: hoje(), categoria: 'Esmaltes e produtos', descricao: `${p.nome} (${fmtQtd(qtd)} ${p.unidade})`, valor: total, tipo: 'Variável', pagamento: 'PIX', situacao: 'Pago' });
      aviso('Entrada registrada.');
      app.render();
    },
  });
}

function contagem(p) {
  formulario({
    titulo: `Contar · ${p.nome}`,
    campos: [{ nome: 'qtd', rotulo: `Quanto tem de verdade agora (${p.unidade})`, tipo: 'valor', valor: fmtQtd(Math.max(0, estoqueAtual(p, st.atendimentos, st.vendas))), obrigatorio: true }],
    aoSalvar: async (v) => {
      const qtd = num(v.qtd);
      if (Number.isNaN(qtd) || qtd < 0) throw new Error('Quantidade inválida.');
      await db.salvar('produtos', { ...p, qtd, contadoEm: Date.now() });
      app.render();
    },
  });
}

function fichaDoServico(servico) {
  if (!st.produtos.length) { aviso('Cadastre os produtos primeiro.'); return; }
  const atual = st.regras.fichas?.[servico] || [];
  const campos = st.produtos.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((p) => ({
    p, input: h('input', { type: 'text', inputmode: 'decimal', placeholder: '0', value: fmtQtd(atual.find((i) => i.produtoId === p.id)?.qtd || 0).replace(/^0$/, ''), autocomplete: 'off' }),
  }));
  const erro = h('p', { class: 'pequeno neg', role: 'alert' });
  const dlg = janela(`Ficha · ${servico}`, h('form', {
    class: 'campos',
    onsubmit: async (e) => {
      e.preventDefault();
      const itens = [];
      for (const { p, input } of campos) {
        const t = input.value.trim();
        if (!t) continue;
        const q = num(t);
        if (Number.isNaN(q) || q < 0) { erro.textContent = `Quantidade inválida em ${p.nome}.`; return; }
        if (q > 0) itens.push({ produtoId: p.id, qtd: q });
      }
      await db.salvar('config', { ...st.regras, fichas: { ...(st.regras.fichas || {}), [servico]: itens } });
      dlg.close();
      app.render();
    },
  },
  h('p', { class: 'muted pequeno' }, 'Quanto de cada produto vai em um atendimento deste serviço. Vale para os próximos atendimentos.'),
  ...campos.map(({ p, input }) => h('label', {}, `${p.nome} (${p.unidade})`, input)),
  erro,
  h('div', { class: 'acoes' }, h('button', { type: 'submit' }, 'Salvar ficha'), h('button', { type: 'button', class: 'sec', onclick: () => dlg.close() }, 'Cancelar'))));
}

function detalhe(p) {
  let dlg;
  const bt = (rotulo, fn, cls = 'sec') => h('button', { class: cls, onclick: () => { dlg.close(); fn(); } }, rotulo);
  const atual = estoqueAtual(p, st.atendimentos, st.vendas);
  dlg = janela(p.nome, h('div', { class: 'coluna' },
    h('p', { class: 'muted' }, `Em estoque: ${fmtQtd(atual)} ${p.unidade}${p.minimo ? ` · avisar em ${fmtQtd(p.minimo)}` : ''}${p.custo ? ` · ${fmtBRL(p.custo)} por ${p.unidade}` : ''}`),
    h('div', { class: 'acoes' }, bt('Vender', () => vender(p), ''), bt('Chegou mais', () => entrada(p)), bt('Contar estoque', () => contagem(p)), bt('Editar', () => abrirProduto(p)), bt('Fechar', () => {}))));
}

/** Tabela do lucro por serviço (usada aqui e no Início). */
export function tabelaLucro(ym) {
  const linhas = lucroPorServico(ym, st.atendimentos, st.produtos);
  if (!linhas.length) return h('div', { class: 'cartao' }, h('p', { class: 'muted' }, `Nenhum atendimento em ${rotuloMes(ym)}.`));
  const semFicha = linhas.reduce((s, l) => s + l.semFicha, 0);
  return h('div', { class: 'cartao' },
    h('ul', { class: 'lista-simples' }, linhas.map((l) => h('li', { class: 'linha' },
      h('div', { class: 'cresce' }, h('strong', {}, l.nome), h('span', { class: 'sub' }, `${l.qtd} ${l.qtd === 1 ? 'atendimento' : 'atendimentos'} · receita ${fmtBRL(l.receita)} · produtos ${fmtBRL(l.custo)}`)),
      h('div', { class: 'direita' }, h('strong', { class: l.lucro < 0 ? 'neg' : '' }, fmtBRL(l.lucro)), h('span', { class: 'sub' }, l.margem == null ? '—' : `${Math.round(l.margem * 100)}%`))))),
    semFicha > 0 && h('p', { class: 'muted pequeno' }, `${semFicha} ${semFicha === 1 ? 'atendimento' : 'atendimentos'} sem ficha técnica (custo contado como zero).`),
    h('p', { class: 'muted pequeno' }, 'Lucro = o que entrou menos o custo dos produtos usados. Não é igual ao Resultado do mês, que desconta o que você comprou.'));
}

export function vEstoque() {
  const baixo = estoqueBaixo(st.produtos, st.atendimentos, st.vendas);
  const ordem = st.produtos.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const ym = mesSel();
  return h('div', { class: 'coluna' },
    h('div', { class: 'acoes' }, h('button', { onclick: () => abrirProduto() }, icone('mais_', 18), 'Produto')),
    baixo.length > 0 && h('div', { class: 'cartao destaque-suave' }, h('strong', {}, 'Acabando'), h('p', { class: 'muted' }, baixo.map(({ p, atual }) => `${p.nome} (${fmtQtd(Math.max(0, atual))} ${p.unidade})`).join(' · '))),
    st.vendas.length > 0 && h('div', { class: 'cartao', id: 'ultimas-vendas' }, h('strong', {}, 'Últimas vendas de produtos'),
      h('ul', { class: 'lista-simples' }, st.vendas.slice().sort((a, b) => b.criadoEm - a.criadoEm).slice(0, 5).map((v) => h('li', { class: 'linha' }, h('span', { class: 'cresce' }, `${v.nome} × ${fmtQtd(v.qtd)} · ${fmtData(v.data)} · ${v.pagamento}`), h('strong', {}, fmtBRL(v.valor)))))),
    h('h2', {}, 'Produtos'),
    ordem.length ? h('ul', { class: 'lista' }, ordem.map((p) => {
      const atual = estoqueAtual(p, st.atendimentos, st.vendas);
      const acaba = p.minimo > 0 && atual <= p.minimo;
      return h('li', {}, h('button', { class: 'item item-botao', onclick: () => detalhe(p) },
        h('div', { class: 'cresce' }, h('strong', {}, p.nome), h('span', { class: 'sub' }, p.custo ? `${fmtBRL(p.custo)} por ${p.unidade}` : 'sem custo informado')),
        h('span', { class: `pilula ${acaba ? 'apagar' : 'pago'}` }, `${fmtQtd(Math.max(0, atual))} ${p.unidade}`)));
    })) : h('div', { class: 'vazio' }, h('p', {}, 'Cadastre seus esmaltes, géis e descartáveis para saber quanto cada serviço realmente deixa de lucro.')),
    h('h2', {}, 'Ficha técnica dos serviços'),
    h('p', { class: 'muted pequeno' }, 'Diga quanto de cada produto vai em cada serviço. Os próximos atendimentos já baixam do estoque sozinhos.'),
    h('ul', { class: 'lista' }, servicosDoSalao(st.regras).map((s) => {
      const n = (st.regras.fichas?.[s] || []).length;
      return h('li', {}, h('button', { class: 'item item-botao', onclick: () => fichaDoServico(s) },
        h('div', { class: 'cresce' }, h('strong', {}, s), h('span', { class: 'sub' }, n ? `${n} ${n === 1 ? 'produto' : 'produtos'}` : 'sem ficha')), icone('seta', 18)));
    })),
    h('h2', {}, 'Lucro por serviço'), seletorMes(), tabelaLucro(ym));
}
