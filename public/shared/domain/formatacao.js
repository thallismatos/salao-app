// Formatação e leitura de valores apresentados na interface.
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const fmtBRL = (v) => brl.format(v || 0);

/** Aceita "45", "45,5", "1.200,50" e "1200.5". Devolve NaN se não der. */
export function parseValor(texto) {
  let s = String(texto ?? '').trim().replace(/[R$\s]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
}

export function primeiroNome(nome) {
  return String(nome || '').replace(/\(exemplo\)/i, '').trim().split(/\s+/)[0] || '';
}

export const slugify = (s) => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'salao';
