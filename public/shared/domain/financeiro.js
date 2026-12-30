// Regras puras de financeiro, caixa e relatórios financeiros.
import { hojeISO, mesesAtras, rotuloMes, somarDias } from './datas.js';
import { itensDe } from './estoque.js';

const arredonda = (v) => Math.round(v * 100) / 100;
const dois = (n) => String(n).padStart(2, '0');

export function statusPresente(g, atendimentos, hoje) {
  const usado = arredonda(atendimentos.filter((a) => a.giftId === g.id).reduce((s, a) => s + (a.giftValor || 0), 0));
  const saldo = arredonda(Math.max(0, g.valor - usado));
  const vencido = !!g.validade && g.validade < hoje;
  return { usado, saldo, status: saldo <= 0 ? 'Usado' : vencido ? 'Vencido' : 'Ativo', utilizavel: saldo > 0 && !vencido };
}

export function comissoesMes(ym, atendimentos, regras) {
  const profs = regras?.profissionais || [];
  const doMes = atendimentos.filter((a) => a.data.startsWith(ym) && !a.premio);
  const linhas = profs.map((p) => {
    const meus = doMes.filter((a) => a.profissionalId === p.id);
    const receita = arredonda(meus.reduce((s, a) => s + (a.valor || 0) - (a.creditoUsado || 0), 0));
    const pct = Number(p.comissao) || 0;
    return { id: p.id, nome: p.nome, atendimentos: meus.length, receita, pct, comissao: arredonda((receita * pct) / 100) };
  });
  const semProf = doMes.filter((a) => !a.profissionalId || !profs.some((p) => p.id === a.profissionalId));
  return { linhas, semProfissional: semProf.length, totalComissao: arredonda(linhas.reduce((s, l) => s + l.comissao, 0)) };
}

export function resumoMes(ym, atendimentos, gastos, regras, presentes = [], hoje = hojeISO(), vendas = []) {
  const ats = atendimentos.filter((a) => a.data.startsWith(ym));
  const gs = gastos.filter((g) => g.data.startsWith(ym));
  const faturamento = ats.reduce((s, a) => s + (a.valor || 0), 0);
  const descontos = arredonda(ats.reduce((s, a) => s + (a.creditoUsado || 0), 0));
  const vendasProdutos = arredonda(vendas.filter((v) => v.data.startsWith(ym)).reduce((t, v) => t + (v.valor || 0), 0));
  const receitas = arredonda(faturamento - descontos + vendasProdutos);
  const totalGastos = gs.reduce((s, g) => s + (g.valor || 0), 0);
  const agrupar = (lista, chave) => {
    const mapa = new Map();
    lista.forEach((x) => mapa.set(x[chave], (mapa.get(x[chave]) || 0) + (x.valor || 0)));
    return [...mapa.entries()].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
  };
  return {
    faturamento, descontos, vendasProdutos, receitas, gastos: totalGastos,
    resultado: receitas - totalGastos, margem: receitas ? (receitas - totalGastos) / receitas : null,
    atendimentos: ats.length, ticket: ats.length ? faturamento / ats.length : null,
    metaPct: regras.meta ? receitas / regras.meta : null,
    porCategoria: agrupar(gs, 'categoria'),
    porServico: agrupar(ats.flatMap((a) => itensDe(a).map((i) => ({ servico: i.servico, valor: i.valor }))), 'servico'),
    porPagamento: agrupar(ats, 'pagamento'),
    aPagar: gastos.filter((g) => g.situacao === 'A pagar').reduce((s, g) => s + (g.valor || 0), 0),
    presentesVendidos: presentes.filter((g) => (g.criadoEm || '').startsWith(ym)).reduce((s, g) => s + g.valor, 0),
    presentesEmAberto: arredonda(presentes.reduce((s, g) => s + statusPresente(g, atendimentos, hoje).saldo, 0)),
  };
}

export function serieMeses(n, ymAtual, atendimentos, gastos, vendas = []) {
  return Array.from({ length: n }, (_, i) => {
    const ym = mesesAtras(ymAtual, n - 1 - i);
    const ats = atendimentos.filter((a) => a.data.startsWith(ym));
    const receita = ats.reduce((s, a) => s + (a.valor || 0) - (a.creditoUsado || 0), 0) + vendas.filter((v) => v.data.startsWith(ym)).reduce((t, v) => t + (v.valor || 0), 0);
    const gasto = gastos.filter((g) => g.data.startsWith(ym)).reduce((s, g) => s + g.valor, 0);
    return { ym, rotulo: rotuloMes(ym), receita, gasto };
  });
}

const diasNoMes = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
export const ultimoDiaDoMes = (ym) => `${ym}-${dois(diasNoMes(ym))}`;
export function taxaFaltaRecente(ags, hoje) {
  const ini = somarDias(hoje, -90);
  const rec = ags.filter((a) => a.data >= ini && a.data <= hoje);
  const f = rec.filter((a) => a.status === 'Faltou').length;
  const c = rec.filter((a) => a.status === 'Concluído').length;
  return f + c >= 5 ? f / (f + c) : 0;
}
export function projecaoReceita(ym, { atendimentos, agendamentos, regras, hoje = hojeISO() }) {
  const ats = atendimentos.filter((a) => a.data.startsWith(ym));
  const realizado = arredonda(ats.reduce((s, a) => s + (a.valor || 0) - (a.creditoUsado || 0), 0));
  const inicio = ym > hoje.slice(0, 7) ? `${ym}-01` : hoje;
  const fim = ultimoDiaDoMes(ym);
  const futuros = ym < hoje.slice(0, 7) ? [] : agendamentos.filter((a) => a.data >= inicio && a.data <= fim);
  const soma = (lista) => arredonda(lista.reduce((s, a) => s + (a.valor || 0), 0));
  const agendados = futuros.filter((a) => ['Agendado', 'Confirmado'].includes(a.status));
  const agendado = soma(agendados);
  const pedidos = soma(futuros.filter((a) => a.status === 'Solicitado'));
  const taxaFalta = taxaFaltaRecente(agendamentos, hoje);
  const esperado = arredonda(agendado * (1 - taxaFalta));
  const projecao = arredonda(realizado + esperado);
  const noMes = ym === hoje.slice(0, 7);
  const decorridos = noMes ? Number(hoje.slice(8)) : ym < hoje.slice(0, 7) ? diasNoMes(ym) : 0;
  const porRitmo = decorridos > 0 ? arredonda((realizado / decorridos) * diasNoMes(ym)) : null;
  const janela = (n) => soma(agendamentos.filter((a) => ['Agendado', 'Confirmado'].includes(a.status) && a.data >= hoje && a.data <= somarDias(hoje, n - 1)));
  return { realizado, agendado, esperado, pedidos, taxaFalta, projecao, porRitmo,
    qtdAgendados: agendados.length, semValor: agendados.filter((a) => !a.valor).length,
    metaPct: regras?.meta ? projecao / regras.meta : null, faltaParaMeta: regras?.meta ? Math.max(0, arredonda(regras.meta - projecao)) : null,
    proximos7: janela(7), proximos30: janela(30), diasRestantes: noMes ? diasNoMes(ym) - decorridos : 0 };
}

const celulaCsv = (v) => {
  let t = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const numCsv = (n) => (Number(n) || 0).toFixed(2).replace('.', ',');
const linhasCsv = (linhas) => `\uFEFF${linhas.map((l) => l.map(celulaCsv).join(';')).join('\r\n')}\r\n`;
export function csvContador(ym, { atendimentos, gastos }) {
  const ats = atendimentos.filter((a) => a.data.startsWith(ym)).sort((a, b) => a.data.localeCompare(b.data));
  const gs = gastos.filter((g) => g.data.startsWith(ym)).sort((a, b) => a.data.localeCompare(b.data));
  return {
    receitas: linhasCsv([['Data', 'Serviço', 'Valor bruto', 'Crédito usado', 'Valor recebido', 'Pagamento'],
      ...ats.map((a) => [a.data, a.servico, numCsv(a.valor), numCsv(a.creditoUsado), numCsv((a.valor || 0) - (a.creditoUsado || 0)), ehFiado(a) && !a.recebidoEm ? 'Fiado (a receber)' : (a.pagamento === 'Gift card' && a.pagamentoRestante ? `Gift card + ${a.pagamentoRestante}` : (a.pagamento || ''))])]),
    despesas: linhasCsv([['Data', 'Categoria', 'Descrição', 'Valor', 'Tipo', 'Pagamento', 'Situação'],
      ...gs.map((g) => [g.data, g.categoria, g.descricao, numCsv(g.valor), g.tipo || '', g.pagamento || '', g.situacao || ''])]),
  };
}

const liquido = (a) => Math.max(0, arredonda((a.valor || 0) - (a.creditoUsado || 0) - (a.giftValor || 0) - (a.sinalAbatido || 0)));
/** Fiado: a venda inteira (pagamento Fiado) ou só o que sobrou depois do gift card (pagamentoRestante Fiado). */
export const ehFiado = (a) => a.pagamento === 'Fiado' || (a.pagamento === 'Gift card' && a.pagamentoRestante === 'Fiado');
/** Parte do atendimento paga antes (gift card ou pacote): não entra no caixa do dia. */
const cobertoAntes = (a) => (a.pagamento === 'Pacote' ? (a.valor || 0) : a.pagamento === 'Gift card' ? Math.min(a.valor || 0, a.giftValor ?? (a.valor || 0)) : 0);
export function recebidoAtendimento(atendimento, recebimentos = [], estornos = []) {
  const novos = recebimentos.filter((r) => r.atendimentoId === atendimento.id);
  if (novos.length) {
    const recebido = novos.reduce((s, r) => s + (Number(r.valor) || 0), 0);
    const ids = new Set(novos.map((r) => r.id));
    const estornado = estornos.filter((e) => ids.has(e.recebimentoId)).reduce((s, e) => s + (Number(e.valor) || 0), 0);
    return arredonda(recebido - estornado);
  }
  return atendimento.recebidoEm ? liquido(atendimento) : 0;
}
export function situacaoFinanceira(atendimento, recebimentos = [], estornos = []) {
  const devido = liquido(atendimento);
  const recebido = recebidoAtendimento(atendimento, recebimentos, estornos);
  const novos = recebimentos.filter((r) => r.atendimentoId === atendimento.id);
  const ids = new Set(novos.map((r) => r.id));
  const estornado = estornos.filter((e) => ids.has(e.recebimentoId)).reduce((s, e) => s + (Number(e.valor) || 0), 0);
  if (estornado > 0) {
    const bruto = novos.reduce((s, r) => s + (Number(r.valor) || 0), 0);
    if (estornado >= bruto) return 'estornado_total';
    return recebido < devido ? 'estornado_parcial' : 'pago';
  }
  if (atendimento.pagamento === 'Pacote') return 'sem_nova_receita';
  if (recebido <= 0) return devido > 0 ? 'nao_pago' : 'nao_aplicavel';
  if (recebido >= devido) return 'pago';
  return 'parcial';
}
export const aReceber = (atendimentos, recebimentos = [], estornos = []) => atendimentos.filter((a) =>
  ehFiado(a) && situacaoFinanceira(a, recebimentos, estornos) !== 'pago' && liquido(a) - recebidoAtendimento(a, recebimentos, estornos) > 0
).sort((a, b) => a.data.localeCompare(b.data));
export const totalAReceber = (atendimentos, recebimentos = [], estornos = []) => arredonda(aReceber(atendimentos, recebimentos, estornos)
  .reduce((s, a) => s + Math.max(0, liquido(a) - recebidoAtendimento(a, recebimentos, estornos)), 0));
export const valorLiquido = liquido;
/** Valores do recibo (página pública e WhatsApp): o que já foi abatido e o que resta. */
export function resumoRecibo(a) {
  const valor = Number(a.valor) || 0, credito = Number(a.creditoUsado) || 0, sinal = Number(a.sinalAbatido) || 0;
  const gift = Number(a.giftValor ?? (a.pagamento === 'Gift card' ? valor - credito : 0)) || 0;
  const total = Math.max(0, arredonda(valor - credito - gift - sinal));
  return { credito, gift, sinal, total, pagamento: a.pagamentoRestante || a.pagamento || '', fiado: ehFiado(a) && !a.recebidoEm && total > 0 };
}
export function caixaDoDia(data, atendimentos, gastos = [], agendamentos = [], vendas = [], presentes = [], recebimentos = [], estornos = []) {
  const entradas = {};
  const soma = (forma, v) => { entradas[forma] = arredonda((entradas[forma] || 0) + v); };
  let semEntrada = 0, fiadoDoDia = 0, restanteSemForma = 0, qtd = 0;
  for (const a of atendimentos) {
    if (recebimentos.some((r) => r.atendimentoId === a.id)) {
      if (a.data === data && a.pagamento === 'Gift card') {
        semEntrada = arredonda(semEntrada + cobertoAntes(a));
      }
      continue;
    }
    if (ehFiado(a)) {
      if (a.data === data) { semEntrada = arredonda(semEntrada + cobertoAntes(a)); if (!a.recebidoEm) fiadoDoDia = arredonda(fiadoDoDia + liquido(a)); }
      if (a.recebidoEm === data) { soma(a.recebidoForma || 'PIX', liquido(a)); qtd++; }
      continue;
    }
    if (a.data !== data) continue;
    qtd++;
    semEntrada = arredonda(semEntrada + cobertoAntes(a));
    if (a.pagamento === 'Pacote') continue;
    if (a.pagamento === 'Gift card') {
      // O gift card pode cobrir só uma parte: o que sobrou entra pela forma escolhida (registros antigos não dizem qual foi).
      const resto = liquido(a);
      if (resto > 0) { if (a.pagamentoRestante) soma(a.pagamentoRestante, resto); else restanteSemForma = arredonda(restanteSemForma + resto); }
      continue;
    }
    soma(a.pagamento || 'PIX', liquido(a));
  }
  for (const v of vendas) if (v.data === data) { soma(v.pagamento || 'PIX', v.valor || 0); qtd++; }
  for (const g of presentes) if (g.pagamento && g.criadoEm === data) { soma(g.pagamento, g.valor || 0); qtd++; }
  // O recebimento entra pelo valor cheio; o estorno sai uma única vez, na data e na forma em que foi feito.
  for (const r of recebimentos) if (r.data === data) { soma(r.metodo || r.forma || 'PIX', Number(r.valor) || 0); qtd++; }
  for (const e of estornos) if (e.data === data) soma(e.metodo || 'PIX', -Math.abs(Number(e.valor) || 0));
  for (const ag of agendamentos) {
    const temRecebimentoDoSinal = recebimentos.some((r) => r.agendamentoId === ag.id && r.origem === 'sinal-agendamento');
    const valorSinal = Number(ag.sinalDecisao?.valorDepois ?? ag.sinal) || 0;
    if (valorSinal > 0 && ag.sinalRecebidoEm && ag.sinalEstado !== 'devolvido' && !temRecebimentoDoSinal
      && new Date(ag.sinalRecebidoEm).toLocaleDateString('sv-SE') === data) soma('PIX', valorSinal);
  }
  const saidas = {};
  for (const g of gastos) if (g.data === data && g.situacao !== 'A pagar') saidas[g.pagamento || 'PIX'] = arredonda((saidas[g.pagamento || 'PIX'] || 0) + (g.valor || 0));
  const total = arredonda(Object.values(entradas).reduce((s, v) => s + v, 0));
  const totalSaidas = arredonda(Object.values(saidas).reduce((s, v) => s + v, 0));
  const dinheiroEsperado = arredonda((entradas.Dinheiro || 0) - (saidas.Dinheiro || 0));
  return { data, entradas, saidas, total, totalSaidas, saldo: arredonda(total - totalSaidas), dinheiroEsperado, semEntrada, fiadoDoDia, restanteSemForma, atendimentos: qtd };
}

/** CSV da comissão do mês por profissional (para pagar a equipe ou conferir com o contador): sem nomes de clientes. */
export function csvComissoes(comissoes, ym) {
  return linhasCsv([['Mês', 'Profissional', 'Atendimentos', 'Receita', 'Percentual', 'Comissão'],
    ...comissoes.linhas.map((l) => [ym, l.nome, l.atendimentos, numCsv(l.receita), `${l.pct}%`, numCsv(l.comissao)]),
    ['', 'Total a pagar', '', '', '', numCsv(comissoes.totalComissao)]]);
}
