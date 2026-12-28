// Exportação da titular: lista explícita de campos permitidos para evitar vazamento de metadados internos.
const selecionar = (origem, campos) => Object.fromEntries(
  campos.filter((campo) => origem?.[campo] !== undefined).map((campo) => [campo, origem[campo]]),
);

const CAMPOS_CLIENTE = ['nome', 'telefone', 'aniversario', 'origem', 'cadastro', 'obs', 'espera'];
const CAMPOS_PREFERENCIAS = ['cor', 'formato', 'tamanho', 'notas'];
const CAMPOS_CONSENTIMENTO = ['em', 'canal', 'revogadoEm'];
const CAMPOS_PACOTE = ['nome', 'total', 'usadas', 'preco', 'comprado', 'validade', 'contratadoEm', 'validadeEm'];
const CAMPOS_CONTRATO = ['nome', 'total', 'usadasMigradas', 'preco', 'contratadoEm', 'validade', 'validadeEm', 'regraValidadeDias', 'estadoRenovacao', 'procedimentos'];
const CAMPOS_CONSUMO = ['data', 'tipo', 'registradoEm'];
const CAMPOS_RENOVACAO = ['estado', 'observacao', 'registradoEm'];

/** Monta uma cópia dos dados da titular, sem IDs, tokens, credenciais ou metadados operacionais. */
export function montarPacoteDadosCliente({
  cliente,
  atendimentos = [],
  agendamentos = [],
  vendas = [],
  fotos = [],
  contratosPacote = [],
  consumosPacote = [],
  intencoesRenovacao = [],
}) {
  const dadosCliente = selecionar(cliente, CAMPOS_CLIENTE);
  if (cliente.consentimento) dadosCliente.consentimento = selecionar(cliente.consentimento, CAMPOS_CONSENTIMENTO);
  if (cliente.pref) dadosCliente.preferencias = selecionar(cliente.pref, CAMPOS_PREFERENCIAS);
  // Cuidados podem conter dados de saúde: só exportar quando há registro explícito de autorização.
  if (cliente.cuidados && cliente.cuidadosAutorizadoEm) {
    dadosCliente.cuidados = cliente.cuidados;
    dadosCliente.cuidadosAutorizadoEm = cliente.cuidadosAutorizadoEm;
  }

  return {
    gerado_em: new Date().toISOString(),
    cliente: dadosCliente,
    pacotes: Array.isArray(cliente.pacotes) ? cliente.pacotes.map((p) => selecionar(p, CAMPOS_PACOTE)) : [],
    contratos_pacote: contratosPacote
      .filter((p) => p.clienteId === cliente.id)
      .map((p) => selecionar(p, CAMPOS_CONTRATO)),
    consumos_pacote: consumosPacote
      .filter((p) => p.clienteId === cliente.id)
      .map((p) => selecionar(p, CAMPOS_CONSUMO)),
    intencoes_renovacao: intencoesRenovacao
      .filter((p) => p.clienteId === cliente.id)
      .map((p) => selecionar(p, CAMPOS_RENOVACAO)),
    atendimentos: atendimentos.filter((a) => a.clienteId === cliente.id).map(({ data, servico, valor, pagamento, premio, nota, comentario }) => ({
      data, servico, valor, pagamento, premio: !!premio, nota: nota || null, comentario: comentario || null,
    })),
    agendamentos: agendamentos.filter((a) => a.clienteId === cliente.id).map(({ data, hora, servico, status }) => ({ data, hora, servico, status })),
    vendas: vendas.filter((v) => v.clienteId === cliente.id).map(({ data, nome, qtd, valor, pagamento }) => ({
      data, produto: nome, quantidade: qtd, valor, pagamento,
    })),
    fotos: fotos.filter((f) => f.clienteId === cliente.id).map(({ data, legenda, img, momento }) => ({
      data, legenda, imagem: img, ...(momento ? { momento } : {}),
    })),
  };
}
