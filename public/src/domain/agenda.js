// Regras puras de agenda: horários, conflitos, bloqueios e datas relacionadas.
import { somarDias, diaSemana } from './datas.js';

const dois = (n) => String(n).padStart(2, '0');

export const minutos = (hora) => { const [h, m] = String(hora).split(':').map(Number); return h * 60 + m; };
export const horaDe = (min) => `${dois(Math.floor(min / 60))}:${dois(min % 60)}`;

export const agendaDoDia = (ags, data) =>
  ags.filter((a) => a.data === data).sort((a, b) => minutos(a.hora) - minutos(b.hora));

/** Devolve o agendamento que ocupa o mesmo horário, se houver. */
export function conflito(novo, ags) {
  const ini = minutos(novo.hora), fim = ini + (novo.duracao || 60);
  return ags.find((a) => a.id !== novo.id && a.data === novo.data && !['Cancelado', 'Faltou'].includes(a.status)
    && !(novo.profissionalId && a.profissionalId && novo.profissionalId !== a.profissionalId)
    && ini < minutos(a.hora) + (a.duracao || 60) && minutos(a.hora) < fim) || null;
}

/** Bloqueios que valem num dia: pontuais (data) e semanais (dias da semana). Cada um: {id, data|dias[], inicio, fim, motivo}; sem inicio/fim = dia inteiro (folga). */
export function bloqueiosDoDia(regras, data) {
  const [y, m, d] = data.split('-').map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return (regras?.bloqueios || [])
    .filter((b) => (b.de ? b.de <= data && data <= (b.ate || b.de) : b.data ? b.data === data : Array.isArray(b.dias) && b.dias.includes(dow)))
    .map((b) => ({ id: b.id, motivo: b.motivo || 'Bloqueado', inicio: b.inicio || '00:00', fim: b.fim || '23:59', diaInteiro: !b.inicio, semanal: !b.data && !b.de }));
}

/** Feriados nacionais do ano (inclui Carnaval e Sexta-feira Santa, calculados a partir da Páscoa). */
export function feriadosNacionais(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const hh = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - hh - k) % 7, m = Math.floor((a + 11 * hh + 22 * l) / 451);
  const mes = Math.floor((hh + l - 7 * m + 114) / 31), dia = ((hh + l - 7 * m + 114) % 31) + 1;
  const pascoa = `${ano}-${dois(mes)}-${dois(dia)}`;
  const f2 = (n, nome) => ({ data: somarDias(pascoa, n), nome });
  return [
    { data: `${ano}-01-01`, nome: 'Confraternização Universal' }, f2(-48, 'Carnaval (segunda)'), f2(-47, 'Carnaval (terça)'), f2(-2, 'Sexta-feira Santa'),
    { data: `${ano}-04-21`, nome: 'Tiradentes' }, { data: `${ano}-05-01`, nome: 'Dia do Trabalho' }, { data: `${ano}-09-07`, nome: 'Independência' },
    { data: `${ano}-10-12`, nome: 'Nossa Senhora Aparecida' }, { data: `${ano}-11-02`, nome: 'Finados' }, { data: `${ano}-11-15`, nome: 'Proclamação da República' },
    { data: `${ano}-11-20`, nome: 'Consciência Negra' }, { data: `${ano}-12-25`, nome: 'Natal' },
  ].sort((x, y) => x.data.localeCompare(y.data));
}
export const choqueBloqueio = (regras, data, hora, duracao) => {
  const ini = minutos(hora), fim = ini + (duracao || 60);
  return bloqueiosDoDia(regras, data).find((b) => ini < minutos(b.fim) && minutos(b.inicio) < fim) || null;
};

export function proximoAgendamento(ags, clienteId, hoje, agoraHora = '00:00') {
  return ags
    .filter((a) => a.clienteId === clienteId && ['Agendado', 'Confirmado'].includes(a.status) && (a.data > hoje || (a.data === hoje && a.hora >= agoraHora)))
    .sort((a, b) => (a.data + a.hora < b.data + b.hora ? -1 : 1))[0] || null;
}

export const quando = (a, hoje) => {
  const rel = a.data === hoje ? 'hoje' : a.data === somarDias(hoje, 1) ? 'amanhã' : `${diaSemana(a.data)}, ${a.data.slice(8)}/${a.data.slice(5, 7)}`;
  return `${rel} às ${a.hora}`;
};

/** Minutos de agora até o horário marcado (negativo = já passou). Datas e horas no fuso do salão. */
export function minutosAte(ag, hoje, agora) {
  const t = (d, hh) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd) / 60000 + minutos(hh); };
  return t(ag.data, ag.hora) - t(hoje, agora);
}

/** Recusa de um pedido feito pelo link: o servidor só aceita cancelamento com confirmação, motivo e responsável. */
export function dadosDaRecusa(pedido, responsavel = 'Salão', agora = Date.now()) {
  const { solicitante, consentimento, criadoPor, ...resto } = pedido;
  return {
    ...resto,
    clienteId: '',
    status: 'Cancelado',
    canceladoPor: 'salao',
    canceladoEm: agora,
    cancelamentoConfirmado: true,
    cancelamentoMotivo: 'Pedido recusado pelo salão',
    cancelamentoResponsavel: responsavel,
  };
}
