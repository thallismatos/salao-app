// Regras puras de produtos, estoque e custo de consumo.
const arredonda = (v) => Math.round(v * 100) / 100;

/** Consumo de produtos de um serviço, conforme a ficha técnica (cópia para gravar no atendimento). */
export function consumoDoServico(regras, servico) {
  return (regras?.fichas?.[servico] || []).filter((i) => i.produtoId && i.qtd > 0).map((i) => ({ produtoId: i.produtoId, qtd: i.qtd }));
}

/** Quantidade em estoque: última contagem menos o que os atendimentos registrados depois dela consumiram. */
export function estoqueAtual(produto, atendimentos, vendas = []) {
  const desde = produto.contadoEm || 0;
  const usado = atendimentos.reduce((s, a) => {
    if ((a.criadoEm || 0) <= desde) return s;
    return s + (a.consumo || []).filter((i) => i.produtoId === produto.id).reduce((x, i) => x + (i.qtd || 0), 0);
  }, 0);
  const vendido = vendas.filter((v) => v.produtoId === produto.id && (v.criadoEm || 0) >= desde).reduce((t, v) => t + (v.qtd || 0), 0);
  return arredonda((produto.qtd || 0) - usado - vendido);
}

/** Produtos no mínimo ou abaixo (apenas os que têm mínimo definido). */
export function estoqueBaixo(produtos, atendimentos, vendas = []) {
  return produtos
    .map((p) => ({ p, atual: estoqueAtual(p, atendimentos, vendas) }))
    .filter(({ p, atual }) => (p.minimo || 0) > 0 && atual <= p.minimo)
    .sort((a, b) => a.atual - b.atual);
}

export const custoDoConsumo = (consumo, produtos) =>
  arredonda((consumo || []).reduce((s, i) => s + (i.qtd || 0) * (produtos.find((p) => p.id === i.produtoId)?.custo || 0), 0));

/** Serviços de uma visita: a comanda (itens) ou, nos registros antigos, o serviço único. */
export const itensDe = (a) => (Array.isArray(a.itens) && a.itens.length ? a.itens : [{ servico: a.servico, valor: a.valor || 0, consumo: a.consumo }]);

/** Lucro de cada serviço no mês: o que entrou (sem o crédito usado) menos o custo dos produtos gastos. */
export function lucroPorServico(ym, atendimentos, produtos) {
  const mapa = new Map();
  for (const a of atendimentos.filter((x) => x.data.startsWith(ym))) {
    const itens = itensDe(a);
    const bruto = itens.reduce((t, i) => t + (i.valor || 0), 0) || 1;
    for (const i of itens) {
      const l = mapa.get(i.servico) || { nome: i.servico, qtd: 0, receita: 0, custo: 0, semFicha: 0 };
      l.qtd++;
      // o crédito usado é repartido em proporção ao valor de cada serviço da comanda
      l.receita += (i.valor || 0) - (a.creditoUsado || 0) * ((i.valor || 0) / bruto);
      l.custo += custoDoConsumo(i.consumo, produtos);
      if (!(i.consumo || []).length) l.semFicha++;
      mapa.set(i.servico, l);
    }
  }
  return [...mapa.values()].map((l) => {
    const receita = arredonda(l.receita), custo = arredonda(l.custo), lucro = arredonda(receita - custo);
    return { ...l, receita, custo, lucro, margem: receita > 0 ? lucro / receita : null, porAtendimento: l.qtd ? lucro / l.qtd : 0 };
  }).sort((a, b) => b.lucro - a.lucro);
}

