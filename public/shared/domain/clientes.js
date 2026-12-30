// Regras puras de cadastro, relacionamento e fidelização de clientes.
import { diasEntre, somarDias, validadeCivilISO, pacoteDentroValidade } from './datas.js';
const arredonda = (v) => Math.round(v * 100) / 100;

export function statsCliente(cliente, atendimentos, regras, hoje) {
  const meus = atendimentos.filter((a) => a.clienteId === cliente.id);
  const N = regras.visitasPremio;
  const resgates = meus.filter((a) => a.premio).length;
  const carimbos = meus.length - resgates;
  const progresso = Math.max(0, carimbos - resgates * N);
  const premioLiberado = progresso >= N;
  const ultima = meus.reduce((m, a) => (a.data > m ? a.data : m), '') || null;
  const dias = ultima ? diasEntre(ultima, hoje) : null;
  let situacao = 'Nova';
  if (ultima) situacao = dias >= regras.diasSumida ? 'Sumida' : dias >= regras.diasLembrar ? 'Chamar' : 'Ativa';
  return {
    visitas: meus.length,
    ultima,
    dias,
    total: meus.reduce((s, a) => s + (a.valor || 0), 0),
    situacao,
    carimbosNoCartao: Math.min(progresso, N),
    faltam: premioLiberado ? 0 : N - progresso,
    premioLiberado,
    historico: meus.slice().sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0)),
  };
}

/** Cashback das visitas + bônus por indicação − crédito já usado. */
export function saldoCredito(cliente, clientes, atendimentos, regras) {
  const meus = atendimentos.filter((a) => a.clienteId === cliente.id);
  const cashback = arredonda(meus
    .filter((a) => !a.premio && a.pagamento !== 'Gift card')
    .reduce((s, a) => s + Math.max(0, (a.valor || 0) - (a.creditoUsado || 0) - (a.giftValor || 0)) * (regras.cashbackPct || 0) / 100, 0));
  const indicadas = clientes.filter((c) => c.indicadaPor === cliente.id && atendimentos.some((a) => a.clienteId === c.id));
  const bonus = arredonda(indicadas.length * (regras.bonusIndicacao || 0));
  const usado = arredonda(meus.reduce((s, a) => s + (a.creditoUsado || 0), 0));
  return { cashback, bonus, indicadas: indicadas.length, usado, saldo: arredonda(Math.max(0, cashback + bonus - usado)) };
}

export const aniversarioValido = (t) => /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(t || '');
export function lerAniversario(texto) {
  const m = String(texto || '').trim().match(/^(\d{1,2})\s*[\/\-.]\s*(\d{1,2})$/);
  if (!m) return null;
  const dia = Number(m[1]), mes = Number(m[2]);
  const t = `${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  return aniversarioValido(t) && dia <= new Date(2024, mes, 0).getDate() ? t : null;
}
export const fmtAniversario = (t) => (aniversarioValido(t) ? `${t.slice(3)}/${t.slice(0, 2)}` : '');
/** Dias até o próximo aniversário (0 = hoje). */
export function diasParaAniversario(t, hoje) {
  if (!aniversarioValido(t)) return null;
  const ano = Number(hoje.slice(0, 4));
  for (const a of [ano, ano + 1]) {
    const d = `${a}-${t}`;
    if (d >= hoje && new Date(`${d}T00:00:00Z`).getUTCDate() === Number(t.slice(3))) return diasEntre(hoje, d);
  }
  return null;
}
/** Quem faz aniversário nos próximos `janela` dias, da mais próxima para a mais distante. */
export function aniversariantes(clientes, hoje, janela = 7) {
  return clientes.map((c) => ({ c, dias: diasParaAniversario(c.aniversario, hoje) })).filter((x) => x.dias !== null && x.dias <= janela).sort((a, b) => a.dias - b.dias);
}

/** Só recebe mensagem quem tem autorização registrada e não a revogou (cadastro manual sem marcar a caixa também não conta). */
export const aceitaMensagens = (c) => !!c?.consentimento && !c.consentimento.revogadoEm;
export const motivoSemMensagem = (c) => (c?.consentimento?.revogadoEm ? 'Pediu para não receber mensagens' : (c?.consentimento ? '' : 'Sem autorização registrada para mensagens'));
export const pedidosAbertos = (c) => (c?.pedidos || []).filter((p) => !p.atendidoEm);

export const pacoteAtivo = (p, hoje) => (p.usadas || 0) < p.total && pacoteDentroValidade(p, hoje);
export const pacotesAtivos = (c, hoje) => (c?.pacotes || []).filter((p) => pacoteAtivo(p, hoje));
export const valorPorSessao = (p) => arredonda((p.preco || 0) / (p.total || 1));
export const pacoteRestante = (p) => Math.max(0, (p.total || 0) - (p.usadas || 0));
/** Valor já recebido e ainda não realizado, em pacotes dentro da validade. */
export function pacotesARealizar(clientes, hoje, contratos = [], consumos = [], estornos = []) {
  let total = 0;
  for (const cliente of clientes) {
    const daCliente = contratos.filter((p) => p.clienteId === cliente.id);
    const migrados = new Set(daCliente.map((p) => p.migradoDe).filter(Boolean));
    for (const legado of cliente.pacotes || []) {
      if (!migrados.has(legado.id) && pacoteAtivo(legado, hoje)) total += pacoteRestante(legado) * valorPorSessao(legado);
    }
    for (const contrato of daCliente) {
      const restante = saldoPacote(contrato, consumos, estornos);
      if (contrato.estadoVencimento !== 'encerrado_com_perda' && restante > 0 && pacoteDentroValidade(contrato, hoje)) {
        total += restante * valorPorSessao(contrato);
      }
    }
  }
  return arredonda(total);
}
export function pacotesAtencao(clientes, hoje, contratos = [], consumos = [], estornos = []) {
  const vencendo = [];
  const acabando = [];
  for (const c of clientes) {
    const daCliente = contratos.filter((p) => p.clienteId === c.id);
    const migrados = new Set(daCliente.map((p) => p.migradoDe).filter(Boolean));
    const considerar = (p, restante) => {
      const validade = validadeCivilISO(p);
      const item = { c, p, restante };
      if (restante > 0 && validade && validade >= hoje && validade <= somarDias(hoje, 14)) vencendo.push(item);
      if (restante === 1 && pacoteDentroValidade(p, hoje)) acabando.push(item);
    };
    for (const p of c.pacotes || []) {
      if (!migrados.has(p.id)) considerar(p, pacoteRestante(p));
    }
    for (const p of daCliente) {
      if (p.estadoVencimento !== 'encerrado_com_perda') considerar(p, saldoPacote(p, consumos, estornos));
    }
  }
  return { vencendo, acabando };
}

export const ESTADOS_RENOVACAO = ['ainda_nao_consultada', 'vai_renovar', 'nao_vai_renovar', 'pensando', 'renovacao_realizada'];

export function saldoPacote(pacote, consumos = [], estornos = []) {
  const base = Math.max(0, Number(pacote.usadasMigradas ?? pacote.usadas) || 0);
  const consumidos = consumos.filter((c) => c.pacoteId === pacote.id).length;
  // Estornos locais ainda pendentes não alteram o saldo confirmado até o servidor aceitá-los.
  const devolvidos = estornos.filter((e) => e.pacoteId === pacote.id && e.sujo !== 1).length;
  return Math.max(0, (Number(pacote.total) || 0) - base - consumidos + devolvidos);
}

export function pacoteElegivel(pacote, hoje, consumoInstantaneo = null) {
  const base = Math.max(0, Number(pacote.usadasMigradas ?? pacote.usadas) || 0);
  const restante = consumoInstantaneo?.restante ?? Number(pacote.total) - base;
  return restante > 0 && pacoteDentroValidade(pacote, hoje) && pacote.estadoVencimento !== 'encerrado_com_perda';
}

export function escolherPacoteElegivel(cliente, hoje, contratos = [], consumos = [], estornos = []) {
  const elegiveis = [];
  const daCliente = contratos.filter((p) => p.clienteId === cliente?.id);
  const migrados = new Set(daCliente.map((p) => p.migradoDe).filter(Boolean));
  for (const legado of cliente?.pacotes || []) {
    if (migrados.has(legado.id)) continue;
    const restante = pacoteRestante(legado);
    if (restante > 0 && pacoteDentroValidade(legado, hoje)) {
      elegiveis.push({ id: legado.id, pacote: legado, restante, validade: validadeCivilISO(legado) });
    }
  }
  for (const contrato of daCliente) {
    if (contrato.estadoVencimento === 'encerrado_com_perda') continue;
    const restante = saldoPacote(contrato, consumos, estornos);
    if (restante > 0 && pacoteDentroValidade(contrato, hoje)) {
      elegiveis.push({ id: contrato.id, pacote: contrato, restante, validade: validadeCivilISO(contrato) });
    }
  }
  return elegiveis.sort((a, b) => String(a.validade || '').localeCompare(String(b.validade || '')) || String(a.id).localeCompare(String(b.id)))[0] || null;
}

export function migrarPacoteLegado(pacote, clienteId) {
  if (!pacote?.id) return null;
  return {
    id: `contrato-legado-${pacote.id}`,
    clienteId,
    nome: pacote.nome || 'Pacote',
    total: Number(pacote.total) || 0,
    usadasMigradas: Number(pacote.usadas) || 0,
    preco: Number(pacote.preco) || 0,
    contratadoEm: pacote.comprado || pacote.contratadoEm || '',
    validade: pacote.validade || '',
    validadeEm: pacote.validadeEm || pacote.validade || '',
    migradoDe: pacote.id,
  };
}
