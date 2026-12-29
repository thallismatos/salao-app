import { h, icone, graficoMeses, rosca, barras } from '../ui.js';
import { st, app, hoje, pct, ehDona, alertasSalao } from '../estado.js';
import { fmtBRL, moduloAtivo, pacotesARealizar, resumoMes, serieMeses, rotuloMes, projecaoReceita, kpisNegocio, ritmoDaMeta, diasFechadosDoMes } from '../domain.js';
import { cartaoAlerta } from './alertas.js';
import { tabelaLucro } from './estoque.js';
import { convite, precisaDoAssistente } from './comecar.js';
import { abrirCliente, kpi } from './clientes.js';
import { blocoHoje, cartaoAtenderAgora } from './agenda.js';
import { carregarExemplos } from './exemplos.js';
import { mesSel, seletorMes } from './mes.js';

function saudacao() {
  const hr = new Date().getHours();
  return hr < 12 ? 'Bom dia' : hr < 18 ? 'Boa tarde' : 'Boa noite';
}

export function vInicio() {
  if (!ehDona()) return vInicioEquipe();
  const ym = mesSel();
  const h0 = hoje();
  const r = resumoMes(ym, st.atendimentos, st.gastos, st.regras, st.presentes, undefined, st.vendas);
  const pr = projecaoReceita(ym, { atendimentos: st.atendimentos, agendamentos: st.agendamentos, regras: st.regras, hoje: h0 });
  const kn = kpisNegocio(ym, { atendimentos: st.atendimentos, gastos: st.gastos, agendamentos: st.agendamentos, clientes: st.clientes, vendas: st.vendas, regras: st.regras, hoje: h0 });
  const serie = serieMeses(6, ym, st.atendimentos, st.gastos, st.vendas);
  const alertas = alertasSalao();
  const vazio = !st.clientes.length;
  const noFuturo = ym >= h0.slice(0, 7);
  const meta = st.regras.meta || 0;
  const ref = Math.max(pr.projecao, meta, 1);
  const real = Math.min(100, (pr.realizado / ref) * 100);
  const esp = Math.min(100 - real, (pr.esperado / ref) * 100);
  const sv = kn.situacoes;
  const diasAbertos = st.regras.online?.dias || [1, 2, 3, 4, 5, 6];
  const ritmo = ym === hoje().slice(0, 7) ? ritmoDaMeta(meta, pr.realizado, hoje(), diasAbertos, diasFechadosDoMes(st.regras, hoje())) : null;
  return h('div', { class: 'coluna' },
    h('div', { class: 'ola' }, h('p', { class: 'muted' }, saudacao()), h('h2', { class: 'titulo-grande' }, st.regras.salao)),
    cartaoAtenderAgora(),
    vazio && h('div', { class: 'cartao boas-vindas' },
      h('h3', {}, 'Vamos começar'),
      h('p', { class: 'muted' }, 'Cadastre a primeira cliente, ou imprima o QR do salão para as clientes criarem o próprio cartão. Quer só testar? Carregue exemplos.'),
      h('div', { class: 'acoes' },
        h('button', { onclick: () => abrirCliente() }, icone('mais_', 18), 'Cadastrar cliente'),
        h('a', { class: 'botao sec', href: '#/qr-salao' }, icone('qr', 18), 'QR do salão'),
        h('button', { class: 'sec', onclick: async () => { await carregarExemplos(); app.render(); } }, 'Carregar exemplos'))),
    h('div', { class: 'painel' },
      h('section', {}, blocoHoje()),
      h('section', {},
        h('div', { class: 'bloco-titulo' }, h('h2', {}, 'Alertas'), h('a', { href: '#/alertas' }, alertas.length > 5 ? `Ver todos (${alertas.length})` : 'Ver todos')),
        alertas.length ? h('div', { class: 'lista-alertas' }, alertas.slice(0, 5).map(cartaoAlerta)) : h('div', { class: 'cartao vazio-suave' }, h('p', { class: 'muted' }, 'Tudo em dia. Nenhum alerta agora.')))),
    h('h2', { class: 'secao-titulo' }, 'Dinheiro do mês'),
    seletorMes(),
    precisaDoAssistente() && convite(),
    h('div', { class: 'painel' },
      h('div', { class: 'kpi grande' }, h('div', { class: 'rotulo' }, 'Resultado do mês'), h('div', { class: `valor ${r.resultado < 0 ? 'neg' : ''}` }, fmtBRL(r.resultado)), h('span', { class: 'dica-kpi' }, `Receitas ${fmtBRL(r.receitas)} − gastos ${fmtBRL(r.gastos)}`)),
      h('section', { class: 'cartao proj dupla', 'aria-label': 'Projeção de receita' },
        h('span', { class: 'rotulo' }, noFuturo ? 'Projeção de receita do mês' : 'Receita do mês'),
        h('div', { class: 'valor-grande', id: 'proj-valor' }, fmtBRL(noFuturo ? pr.projecao : pr.realizado)),
        h('div', { class: 'barra-meta', role: 'img', 'aria-label': `Já recebido ${fmtBRL(pr.realizado)}, a receber ${fmtBRL(pr.esperado)}${meta ? `, meta ${fmtBRL(meta)}` : ''}` }, h('i', { class: 'seg-real', style: `width:${real}%` }), noFuturo && h('i', { class: 'seg-esp', style: `width:${esp}%` })),
        h('div', { class: 'linhas' },
          h('div', { class: 'linha' }, h('span', {}, 'Já recebido'), h('strong', {}, fmtBRL(pr.realizado))),
          noFuturo && h('div', { class: 'linha' }, h('span', {}, `Agendado a receber (${pr.qtdAgendados} ${pr.qtdAgendados === 1 ? 'horário' : 'horários'})`), h('strong', {}, fmtBRL(pr.agendado))),
          noFuturo && pr.taxaFalta > 0 && h('div', { class: 'linha' }, h('span', {}, `Esperado após faltas (${Math.round(pr.taxaFalta * 100)}%)`), h('strong', {}, fmtBRL(pr.esperado))),
          noFuturo && pr.pedidos > 0 && h('div', { class: 'linha' }, h('span', {}, 'Pedidos aguardando sua resposta'), h('strong', {}, `+ ${fmtBRL(pr.pedidos)}`)),
          ritmo && h('div', { class: 'linha', id: 'ritmo-meta' }, h('span', {}, 'Para bater a meta'), h('strong', {}, ritmo.batida ? 'Meta batida! 🎉' : ritmo.porDia != null ? `${fmtBRL(ritmo.porDia)} por dia · ${ritmo.diasRestantes} ${ritmo.diasRestantes === 1 ? 'dia' : 'dias'} de atendimento` : 'sem dias de atendimento restantes')),
          noFuturo && pr.porRitmo != null && h('div', { class: 'linha' }, h('span', {}, 'Pelo ritmo dos dias anteriores'), h('strong', {}, fmtBRL(pr.porRitmo))),
          meta > 0 && h('div', { class: 'linha' }, h('span', {}, `Meta ${fmtBRL(meta)}`), h('strong', {}, noFuturo ? `${pct(pr.metaPct)} da meta${pr.faltaParaMeta ? ` · faltam ${fmtBRL(pr.faltaParaMeta)}` : ''}` : pct(r.metaPct))),
          noFuturo && h('div', { class: 'linha' }, h('span', {}, 'Próximos 7 dias · 30 dias'), h('strong', {}, `${fmtBRL(pr.proximos7)} · ${fmtBRL(pr.proximos30)}`))),
        noFuturo && pr.semValor > 0 && h('small', {}, `${pr.semValor} ${pr.semValor === 1 ? 'horário está sem valor previsto' : 'horários estão sem valor previsto'}. Preencha na agenda para a projeção ficar mais exata.`)),
      h('div', { class: 'kpis larga' },
        kpi('Receitas', fmtBRL(r.receitas)), kpi('Gastos', fmtBRL(r.gastos)),
        kpi('Atendimentos', r.atendimentos), kpi('Ticket médio', r.ticket == null ? '—' : fmtBRL(r.ticket)),
        kpi('Margem', pct(r.margem), '', r.margem != null && r.margem < 0),
        kpi('Ponto de equilíbrio', kn.equilibrio == null ? '—' : `${kn.equilibrio} atend.`, '', false, kn.equilibrioPct == null ? '' : `${Math.round(kn.equilibrioPct * 100)}% atingido`),
      ),
      h('details', { class: 'dupla', id: 'mais-kpis' }, h('summary', {}, 'Ver mais indicadores'), h('div', { class: 'kpis larga' },
        kpi('Receita por hora', kn.receitaPorHora == null ? '—' : fmtBRL(kn.receitaPorHora), '', false, 'horários concluídos'),
        kpi('Ocupação da agenda', pct(kn.ocupacao), '', false, 'horas ocupadas ÷ expediente'),
        kpi('Clientes que voltaram', pct(kn.taxaRetorno), '', false, `${kn.clientesQueVoltaram} de ${kn.clientesAtendidas} atendidas`),
        !moduloAtivo(st.regras, 'avaliacao') ? null : kpi('Avaliação das clientes', kn.nota ? `★ ${String(kn.nota.media).replace('.', ',')}` : '—', '', kn.nota != null && kn.nota.media < 3.5, kn.nota ? `${kn.nota.qtd} ${kn.nota.qtd === 1 ? 'nota' : 'notas'} no mês` : 'registre a nota no atendimento'),
        moduloAtivo(st.regras, 'pacotes') && pacotesARealizar(st.clientes, h0, st.contratosPacote, st.consumosPacote, st.estornosPacote) > 0 && kpi('Pacotes a realizar', fmtBRL(pacotesARealizar(st.clientes, h0, st.contratosPacote, st.consumosPacote, st.estornosPacote)), '', false, 'já recebido, sessões ainda não usadas'),
        kpi('Clientes novas', kn.novas, '', false, kn.indicacoes ? `${kn.indicacoes} por indicação` : ''),
        kpi('Custo fixo', pct(kn.custoFixoPct), '', kn.custoFixoPct != null && kn.custoFixoPct > 0.6, 'sobre a receita'),
        kpi('Descontos dados', fmtBRL(r.descontos)))),
      h('section', { class: 'cartao dupla' }, h('div', { class: 'bloco-titulo' }, h('h2', {}, 'Últimos 6 meses')),
        h('div', { class: 'legenda-h' }, h('span', {}, h('i', { class: 'pt g-receita-pt' }), 'Receitas'), h('span', {}, h('i', { class: 'pt g-gasto-pt' }), 'Gastos')),
        graficoMeses(serie, rotuloMes(ym))),
      h('section', { class: 'cartao' }, h('div', { class: 'bloco-titulo' }, h('h2', {}, 'Para onde vai o dinheiro')), rosca(r.porCategoria, fmtBRL)),
      moduloAtivo(st.regras, 'estoque') && h('section', { class: 'dupla' }, h('div', { class: 'bloco-titulo' }, h('h2', {}, 'Lucro por serviço'), h('a', { href: '#/estoque' }, 'Estoque')), tabelaLucro(ym)),
      h('section', { class: 'cartao' }, h('div', { class: 'bloco-titulo' }, h('h2', {}, 'Receita por dia da semana')), diasDaSemana(kn.porDiaSemana)),
      h('section', { class: 'cartao dupla' }, h('div', { class: 'bloco-titulo' }, h('h2', {}, 'Receita por serviço')), barras(r.porServico, 'Nenhum atendimento neste mês.', fmtBRL)),
      h('section', { class: 'cartao' }, h('div', { class: 'bloco-titulo' }, h('h2', {}, 'Carteira de clientes'), h('a', { href: '#/clientes' }, 'Ver')),
        barras([{ nome: 'Ativas', valor: sv.Ativa || 0 }, { nome: 'Para chamar', valor: sv.Chamar || 0 }, { nome: 'Sumidas', valor: sv.Sumida || 0 }, { nome: 'Novas', valor: sv.Nova || 0 }], 'Sem clientes.', (n) => String(n)))));
}

function diasDaSemana(dados) {
  const max = Math.max(1, ...dados.map((d) => d.valor));
  const topo = dados.reduce((m, d) => (d.valor > m.valor ? d : m), dados[0]);
  return h('div', {},
    h('div', { class: 'dias-semana', role: 'img', 'aria-label': dados.map((d) => `${d.nome}: ${fmtBRL(d.valor)}`).join('; ') },
      dados.map((d) => h('div', { class: `col ${d === topo && d.valor > 0 ? 'topo-dia' : ''}` }, h('i', { style: `height:${Math.max(3, (d.valor / max) * 100)}%` }), h('span', {}, d.nome.slice(0, 3))))),
    topo.valor > 0 && h('p', { class: 'muted pequeno' }, `Melhor dia: ${topo.nome} (${fmtBRL(topo.valor)}).`));
}

/** Início da funcionária: o dia de trabalho, sem números financeiros do salão. */
function vInicioEquipe() {
  const alertas = alertasSalao();
  return h('div', { class: 'coluna' },
    h('div', { class: 'ola' }, h('p', { class: 'muted' }, `${saudacao()}, ${(st.conta.nome || '').split(' ')[0]}`), h('h2', { class: 'titulo-grande' }, st.regras.salao)),
    cartaoAtenderAgora(),
    h('div', { class: 'painel' },
      h('section', { class: 'dupla' }, h('div', { class: 'bloco-titulo' }, h('h2', {}, 'Alertas'), h('a', { href: '#/alertas' }, 'Ver todos')),
        alertas.length ? h('div', { class: 'lista-alertas' }, alertas.slice(0, 5).map(cartaoAlerta)) : h('div', { class: 'cartao vazio-suave' }, h('p', { class: 'muted' }, 'Tudo em dia.'))),
      h('section', {}, blocoHoje())));
}
