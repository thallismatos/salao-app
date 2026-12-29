// Funções puras de calendário e datas em formato ISO local.
const dois = (n) => String(n).padStart(2, '0');

export function hojeISO(d = new Date()) {
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

export function diasEntre(a, b) {
  const t = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}

export function somarDias(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return hojeISO(new Date(y, m - 1, d + n));
}

export function fmtData(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const diaSemana = (iso) => { const [y, m, d] = iso.split('-').map(Number); return DIAS_SEMANA[new Date(y, m - 1, d).getDay()]; };
export const rotuloMes = (ym) => MESES[Number(ym.slice(5, 7)) - 1];

export function mesesAtras(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 - n, 1);
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}`;
}

/** Normaliza uma validade para a data civil do salão, preservando datas sem horário. */
export function dataCivilISO(valor, fusoHorario = 'America/Sao_Paulo') {
  const texto = String(valor ?? '').trim();
  const m = /^(\\d{4}-\\d{2}-\\d{2})(?:$|T)/.exec(texto);
  if (!m) return '';
  const data = m[1];
  const dia = new Date(`${data}T00:00:00.000Z`);
  if (!Number.isFinite(dia.getTime()) || dia.toISOString().slice(0, 10) !== data) return '';
  if (texto === data) return data;
  const instante = Date.parse(texto);
  if (!Number.isFinite(instante)) return '';
  const partes = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: fusoHorario, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(instante)).map((x) => [x.type, x.value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}
