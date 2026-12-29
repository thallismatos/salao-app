export const TIPOS = Object.freeze([
  'clientes', 'atendimentos', 'gastos', 'agendamentos', 'presentes', 'config',
  'produtos', 'fotos', 'vendas', 'recebimentos', 'estornos', 'contratosPacote',
  'consumosPacote', 'estornosPacote', 'intencoesRenovacao',
]);

export const TIPOS_ACRESCIMO = new Set([
  'recebimentos', 'estornos', 'consumosPacote', 'estornosPacote', 'intencoesRenovacao',
]);

/** A funcionária recebe as regras sem a meta de faturamento e sem o percentual de comissão. */
export function ocultarParaEquipe(regras) {
  const { meta, fixas, ...resto } = regras;
  if (Array.isArray(resto.profissionais)) {
    resto.profissionais = resto.profissionais.map(({ comissao, ...profissional }) => profissional);
  }
  return resto;
}

/** Campos que só a dona altera: em registro existente vale o do servidor; em registro novo são descartados. */
const SO_DONA = Object.freeze({
  clientes: ['bloqueioOnline', 'importada', 'pacotes'],
  agendamentos: ['sinal', 'sinalRecebidoEm', 'sinalEstado', 'sinalDecisao', 'cancelamentoFinanceiro', 'politicaSinal'],
});

/** Preserva os campos privilegiados do servidor sem alterar a estrutura recebida. */
export function protegerCamposDaDona(mudanca, existente) {
  for (const campo of SO_DONA[mudanca.tipo] || []) {
    if (existente && existente[campo] !== undefined) mudanca.dados[campo] = existente[campo];
    else delete mudanca.dados[campo];
  }
}
