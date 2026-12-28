// Monta a cópia dos dados da cliente sem expor credenciais ou identificadores internos.
export function montarPacoteDadosCliente({ cliente, atendimentos = [], agendamentos = [], fotos = [], contratosPacote = [], consumosPacote = [], intencoesRenovacao = [] }) {
  const {
    id: _id, token: _token, ref: _ref, pedidos: _pedidos, indicadaPor: _indicadaPor,
    ...dadosCliente
  } = cliente;

  return {
    gerado_em: new Date().toISOString(),
    cliente: dadosCliente,
    pacotes: Array.isArray(cliente.pacotes) ? cliente.pacotes.map(({ id: _pacoteId, ...p }) => p) : [],
    contratos_pacote: contratosPacote.filter((p) => p.clienteId === cliente.id).map(({ id: _id, clienteId: _clienteId, ...p }) => p),
    consumos_pacote: consumosPacote.filter((p) => p.clienteId === cliente.id).map(({ id: _id, clienteId: _clienteId, pacoteId: _pacoteId, atendimentoId: _atendimentoId, ...p }) => p),
    intencoes_renovacao: intencoesRenovacao.filter((p) => p.clienteId === cliente.id).map(({ id: _id, clienteId: _clienteId, pacoteId: _pacoteId, ...p }) => p),
    atendimentos: atendimentos.map(({ data, servico, valor, pagamento, premio, nota, comentario }) => ({
      data, servico, valor, pagamento, premio: !!premio, nota: nota || null, comentario: comentario || null,
    })),
    agendamentos: agendamentos.map(({ data, hora, servico, status }) => ({ data, hora, servico, status })),
    fotos: fotos.map(({ data, legenda, img }) => ({ data, legenda, imagem: img })),
  };
}
