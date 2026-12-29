// Regras puras de cadastro, relacionamento e fidelização de clientes.
import { diasEntre, somarDias, dataCivilISO } from './datas.js';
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

export const pacoteAtivo = (p, hoje) => (p.usadas || 0) < p.total && ((!p.validade && !p.validadeEm) || dataCivilISO(p.validade || p.validadeEm) >= hoje);
export const pacotesAtivos = (c, hoje) => (c?.pacotes || []).filter((p) => pacoteAtivo(p, hoje));
export const valorPorSessao = (p) => arredonda((p.preco || 0) / (p.total || 1));
export const pacoteRestante = (p) => Math.max(0, (p.total || 0) - (p.usadas || 0));
/** Valor já recebido e ainda não realizado, em pacotes dentro da validade. */
function pacotesParaIndicadores(clientes, hoje, contratos = [], consumos = [], estornos = []) {
  const migrados = new Set(contratos.filter((p) => p.migradoDe).map((p) => `${p.clienteId}:${p.migradoDe}`));
  const lista = clientes.flatMap((c) => (c.pacotes || [])
    .filter((p) => !migrados.has(`${c.id}:${p.id}`))
    .map((p) => ({ c, p, restante: pacoteRestante(p), validade: dataCivilISO(p.validade || p.validadeEm) })));
  for (const p of contratos) {
    const c = clientes.find((x) => x.id === p.clienteId);
    if (!c) continue;
    lista.push({ c, p, restante: saldoPacote(p, consumos, estornos), validade: dataCivilISO(p.validade || p.validadeEm) });
  }
  return lista
    .filter(({ p, restante }) => p.estadoVencimento !== 'encerrado_com_perda' && restante > 0);
}

/** Valor de sessões ainda disponíveis: pacotes legados e contratos modernos, sem contar duas vezes os migrados. */
export const pacotesARealizar = (clientes, hoje, contratos = [], consumos = [], estornos = []) => arredonda(
  pacotesParaIndicadores(clientes, hoje, contratos, consumos, estornos)
    .filter(({ validade }) => !validade || validade >= hoje)
    .reduce((s, { p, restante }) => s + restante * valorPorSessao(p), 0),
);

export function pacotesAtencao(clientes, hoje, contratos = [], consumos = [], estornos = []) {
  const lista = pacotesParaIndicadores(clientes, hoje, contratos, consumos, estornos);
  return {
    vencendo: lista.filter(({ restante, validade }) => restante > 0 && validade && validade >= hoje && validade <= somarDias(hoje, 14)),
    acabando: lista.filter(({ restante, validade }) => restante === 1 && (!validade || validade >= hoje)),
  };
}

export const ESTADOS_RENOVACAO = ['ainda_nao_consultada', 'vai_renovar', 'nao_vai_renovar', 'pensando', 'renovacao_realizada'];

export function saldoPacote(pacote, consumos = [], estornos = []) {
  const consumidos = (Number(pacote.usadasMigradas) || 0) + consumos.filter((c) => c.pacoteId === pacote.id).length;
  const devolvidos = new Set(estornos.filter((e) => e.pacoteId === pacote.id && e.sujo !== 1 && typeof e.consumoId === 'string').map((e) => e.consumoId)).size;
  return Math.max(0, (Number(pacote.total) || 0) - consumidos + devolvidos);
}

export function pacoteElegivel(pacote, hoje, consumoInstantaneo = false) {
  const restante = consumoInstantaneo?.restante ?? Number(pacote.total) - (pacote.usadas || 0);
  if (restante <= 0) return false;
  if (!pacote.validade && !pacote.validadeEm) return true;
  const validade = dataCivilISO(pacote.validade || pacote.validadeEm);
  return validade >= String(hoje).slice(0, 10);
}

export function escolherPacoteElegivel(cliente, hoje, contratos = [], consumos = [], estornos = []) {
  const elegiveis = [];
  const migrados = new Set(contratos.filter((p) => p.clienteId === cliente?.id && p.migradoDe).map((p) => p.migradoDe));
  for (const legado of cliente?.pacotes || []) {
    if (migrados.has(legado.id)) continue;
    elegiveis.push({ id: legado.id, pacote: legado, restante: pacoteRestante(legado), validade: legado.validade });
  }
  for (const contrato of contratos.filter((p) => p.clienteId === cliente?.id)) {
    if (contrato.estadoVencimento === 'encerrado_com_perda') continue;
    elegiveis.push({ id: contrato.id, pacote: contrato, restante: saldoPacote(contrato, consumos, estornos), validade: dataCivilISO(contrato.validade || contrato.validadeEm) });
  }
  return elegiveis.filter((x) => x.restante > 0 && (!x.validade || x.validade >= String(hoje).slice(0, 10)))
    .sort((a, b) => String(a.validade || '').localeCompare(String(b.validade || '')) || String(a.id).localeCompare(String(b.id)))[0] || null;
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
