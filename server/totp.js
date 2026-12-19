// Verificação em dois fatores (TOTP, RFC 6238) sem dependências: funciona com Google Authenticator, Authy, 1Password etc.
import { createHmac, randomBytes, createHash } from 'node:crypto';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const novoSegredo = () => base32(randomBytes(20));

export function base32(buf) {
  let bits = 0, valor = 0, out = '';
  for (const b of buf) { valor = (valor << 8) | b; bits += 8; while (bits >= 5) { out += B32[(valor >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(valor << (5 - bits)) & 31];
  return out;
}
function desbase32(s) {
  let bits = 0, valor = 0; const out = [];
  for (const c of s.replace(/=+$/, '')) { const i = B32.indexOf(c); if (i < 0) throw new Error('segredo inválido'); valor = (valor << 5) | i; bits += 5; if (bits >= 8) { out.push((valor >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}

export function codigoTotp(segredo, passo) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(passo));
  const h = createHmac('sha1', desbase32(segredo)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
}

/** Devolve o passo de tempo aceito (para impedir reuso do mesmo código) ou null. Tolera 1 passo de diferença de relógio. */
export function verificarTotp(segredo, codigo, ultimoPasso = 0, agora = Date.now()) {
  const c = String(codigo || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const atual = Math.floor(agora / 30_000);
  for (const p of [atual, atual - 1, atual + 1]) if (p > ultimoPasso && codigoTotp(segredo, p) === c) return p;
  return null;
}

export const uriTotp = (segredo, email, emissor = 'Meu Salão') => `otpauth://totp/${encodeURIComponent(emissor)}:${encodeURIComponent(email)}?secret=${segredo}&issuer=${encodeURIComponent(emissor)}&digits=6&period=30`;

/** Códigos de reserva (uso único) para quem perder o celular. */
export function novosCodigosReserva(n = 8) {
  const alf = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return Array.from({ length: n }, () => { const b = randomBytes(10); let s = ''; for (let i = 0; i < 10; i++) s += alf[b[i] % alf.length]; return `${s.slice(0, 5)}-${s.slice(5)}`; });
}
export const hashReserva = (c) => createHash('sha256').update(String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '')).digest('hex');
