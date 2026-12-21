// Relatório do mês: página pensada para imprimir ou "Salvar como PDF" (somente a dona).
import { h, icone } from '../ui.js';
import { st } from '../estado.js';
import { fmtBRL, relatorioMes, fmtData, hojeISO, comissoesMes, csvContador, csvComissoes, cancelamentosPorMes, retencaoMes } from '../domain.js';
import { mesSel, seletorMes } from './mes.js';

const pct = (v) => (v == null ? '—' : `${Math.round(v * 100)}%`);
const var_ = (v) => (v == null ? 'sem base de comparação' : `${v >= 0 ? '+' : ''}${Math.round(v * 100)}% sobre o mês anterior`);
const nomeMes = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

function baixarCsv(nome, texto) {
  const a = h('a', { href: URL.createObjectURL(new Blob([texto], { type: 'text/csv;charset=utf-8' })), download: nome });
  document.body.append(a); a.click(); a.remove();
}

function tabela(titulo, colunas, linhas, vazio) {
  return h('section', { class: 'rel-bloco' },
    h('h3', {}, titulo),
    linhas.length ? h('div', { class: 'rel-rolagem' }, h('table', { class: 'rel-tabela' },
      h('thead', {}, h('tr', {}, colunas.map((c, i) => h('th', { class: i ? 'num' : '' }, c)))),
      h('tbody', {}, linhas.map((l) => h('tr', {}, l.map((v, i) => h('td', { class: i ? 'num' : '' }, v)))))))
      : h('p', { class: 'muted' }, vazio));
}

export function vRelatorio() {
  const ym = mesSel();
  const r = relatorioMes(ym, { atendimentos: st.atendimentos, gastos: st.gastos, regras: st.regras, presentes: st.presentes, agendamentos: st.agendamentos, clientes: st.clientes, produtos: st.produtos, vendas: st.vendas, hoje: hojeISO() });
  const s = r.resumo;
  const comissoes = comissoesMes(ym, st.atendimentos, st.regras, st.vendas);
  const canc = cancelamentosPorMes(ym, st.agendamentos);
  const ret = retencaoMes(ym, st.clientes, st.atendimentos, hojeISO());
  const destaque = (rotulo, valor, sub) => h('div', { class: 'rel-kpi' }, h('span', {}, rotulo), h('strong', {}, valor), sub && h('small', {}, sub));
  return h('div', { class: 'coluna relatorio' },
    h('div', { class: 'sem-impressao coluna' },
      seletorMes(),
      h('div', { class: 'acoes' }, h('button', { id: 'btn-imprimir-rel', onclick: () => window.print() }, icone('imprimir', 18), 'Imprimir / salvar em PDF')),
      h('div', { class: 'acoes' },
        h('button', { id: 'btn-csv-receitas', class: 'sec', onclick: () => baixarCsv(`receitas-${ym}.csv`, csvContador(ym, st).receitas) }, 'Receitas (CSV)'),
        h('button', { id: 'btn-csv-despesas', class: 'sec', onclick: () => baixarCsv(`despesas-${ym}.csv`, csvContador(ym, st).despesas) }, 'Despesas (CSV)')),
        comissoes.linhas.length > 0 && h('button', { id: 'btn-csv-comissao', class: 'sec', onclick: () => baixarCsv(`comissao-${ym}.csv`, csvComissoes(comissoes, ym)) }, 'Comissão (CSV)'),
      h('p', { class: 'muted pequeno' }, 'Os CSV são para o contador: sem nomes de clientes. Na janela do PDF, escolha "Salvar como PDF" como impressora.')),
    h('header', { class: 'rel-cabeca' }, h('h2', {}, st.regras.salao), h('p', {}, `Relatório de ${nomeMes(ym)}`), h('small', {}, `Gerado em ${fmtData(hojeISO())}`)),
    h('div', { class: 'rel-kpis' },
      destaque('Receitas', fmtBRL(s.receitas), var_(r.variacao.receitas)),
      destaque('Gastos', fmtBRL(s.gastos), var_(r.variacao.gastos)),
      destaque('Resultado', fmtBRL(s.resultado), `Margem ${pct(s.margem)}`),
      destaque('Atendimentos', String(s.atendimentos), s.ticket == null ? '' : `Ticket médio ${fmtBRL(s.ticket)}`)),
    st.regras.meta > 0 && h('p', { class: 'rel-linha' }, `Meta do mês: ${fmtBRL(st.regras.meta)} · atingida ${pct(s.metaPct)}.`),
    s.vendasProdutos > 0 && h('p', { class: 'rel-linha' }, `Venda de produtos: ${fmtBRL(s.vendasProdutos)} (já somada às receitas).`),
    s.descontos > 0 && h('p', { class: 'rel-linha' }, `Descontos dados em crédito de clientes: ${fmtBRL(s.descontos)}.`),
    tabela('Lucro por serviço', ['Serviço', 'Qtd', 'Receita', 'Produtos', 'Lucro', 'Margem'],
      r.lucroServicos.map((l) => [l.nome, String(l.qtd), fmtBRL(l.receita), fmtBRL(l.custo), fmtBRL(l.lucro), pct(l.margem)]), 'Nenhum atendimento neste mês.'),
    comissoes.linhas.length > 0 && tabela('Comissão da equipe', ['Profissional', 'Atend. + vendas', 'Receita', '%', 'Comissão'],
      [...comissoes.linhas.map((l) => [l.nome, `${l.atendimentos}${l.vendas ? ` + ${l.vendas}` : ''}`, fmtBRL(l.receita), `${l.pct}%`, fmtBRL(l.comissao)]), ['Total a pagar', '', '', '', fmtBRL(comissoes.totalComissao)]], ''),
    tabela('Gastos por categoria', ['Categoria', 'Valor'], r.gastosPorCategoria.map((g) => [g.nome, fmtBRL(g.valor)]), 'Nenhum gasto neste mês.'),
    tabela('Formas de pagamento', ['Forma', 'Valor'], s.porPagamento.map((g) => [g.nome, fmtBRL(g.valor)]), 'Sem pagamentos neste mês.'),
    h('section', { class: 'rel-bloco' },
      h('h3', {}, 'Clientes'),
      h('p', { class: 'rel-linha' }, `${r.clientesAtendidas} atendidas · ${r.clientesNovas} cadastradas no mês · ${r.clientesQueVoltaram} já eram clientes e voltaram.`),
      r.topClientes.length > 0 && h('ol', { class: 'rel-lista' }, r.topClientes.map((c) => h('li', {}, `${c.nome} — ${fmtBRL(c.valor)}`)))),
    tabela('Cancelamentos por mês', ['Mês', 'Pela cliente', 'Pelo salão', 'Sem sinal', 'Total'],
      canc.filter((x) => x.total > 0 || x.ym === ym).map((x) => [nomeMes(x.ym), String(x.cliente), String(x.salao), String(x.expirou), String(x.total)]), 'Nenhum cancelamento.'),
    h('section', { class: 'rel-bloco', id: 'rel-retencao' },
      h('h3', {}, 'Retenção de clientes'),
      h('p', { class: 'rel-linha' }, ret.base ? `Das ${ret.base} clientes atendidas no mês anterior, ${ret.voltaram} voltaram neste mês (${pct(ret.taxa)}).` : 'Sem atendimentos no mês anterior para comparar.'),
      h('p', { class: 'rel-linha' }, `${ret.inativas.length} ${ret.inativas.length === 1 ? 'cliente sumida' : 'clientes sumidas'} há mais de 90 dias.`),
      ret.inativas.length > 0 && h('ol', { class: 'rel-lista' }, ret.inativas.slice(0, 8).map(({ c, dias }) => h('li', {}, `${c.nome} — ${dias} dias sem vir`)))),
    h('section', { class: 'rel-bloco' },
      h('h3', {}, 'Agenda'),
      h('p', { class: 'rel-linha' }, `${r.agenda.concluidos} concluídos · ${r.agenda.faltas} ${r.agenda.faltas === 1 ? 'falta' : 'faltas'}${r.agenda.taxaFalta == null ? '' : ` (${pct(r.agenda.taxaFalta)})`} · ${r.agenda.cancelados} cancelados${r.agenda.valorPerdido ? ` · ${fmtBRL(r.agenda.valorPerdido)} deixaram de entrar` : ''}.`)),
    (s.presentesVendidos > 0 || s.presentesEmAberto > 0) && h('p', { class: 'rel-linha' }, `Gift cards: ${fmtBRL(s.presentesVendidos)} vendidos no mês · ${fmtBRL(s.presentesEmAberto)} ainda em aberto.`),
    h('p', { class: 'rel-nota' }, 'Receitas = valor dos atendimentos menos o crédito de clientes usado. Lucro por serviço = receita menos o custo dos produtos da ficha técnica; o Resultado do mês desconta o que foi comprado.'));
}
