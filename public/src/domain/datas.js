// Funções puras de calendário e datas em formato ISO local.
const dois = (n) => String(n).padStart(2, '0');

/** Normaliza data de calendário para YYYY-MM-DD sem conversão por UTC. */
export function dataCivilISO(valor) {
  if (typeof valor !== 'string') return null;
  const m = valor.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
  if (!m) return null;
  const ano = Number(m[1]), mes = Number(m[2]), dia = Number(m[3]);
  const d = new Date(0);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCFullYear(ano, mes - 1, dia);
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  if (valor.length > 10 && !Number.isFinite(Date.parse(valor))) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** A data civil é fonte da verdade; timestamp existe por compatibilidade legada. */
export function validadeCivilISO(pacote) {
  if (pacote?.validade != null && pacote.validade !== '') return dataCivilISO(pacote.validade);
  return dataCivilISO(pacote?.validadeEm);
}

/** A validade inclui todo o dia civil informado no fuso do salão. */
export function pacoteDentroValidade(pacote, hoje) {
  const validade = validadeCivilISO(pacote);
  const dataHoje = dataCivilISO(hoje);
  if (!pacote?.validade && !pacote?.validadeEm) return true;
  return !!validade && !!dataHoje && validade >= dataHoje;
}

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
