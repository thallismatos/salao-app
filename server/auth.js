import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';

const scryptAsync = (s, sal, tam) => new Promise((ok, erro) => scrypt(s, sal, tam, (e, k) => (e ? erro(e) : ok(k))));
export async function hashSenha(senha) {
  const sal = randomBytes(16);
  const h = await scryptAsync(senha, sal, 64);
  return `scrypt$${sal.toString('base64')}$${h.toString('base64')}`;
}

export async function conferirSenha(senha, guardada) {
  guardada = await guardada;
  const [tipo, sal, h] = String(guardada).split('$');
  if (tipo !== 'scrypt' || !sal || !h) return false;
  const esperado = Buffer.from(h, 'base64');
  const obtido = await scryptAsync(senha, Buffer.from(sal, 'base64'), esperado.length);
  return timingSafeEqual(esperado, obtido);
}

export const novoToken = () => randomBytes(32).toString('base64url');
export const hashToken = (t) => createHash('sha256').update(t).digest('hex');

/** Senha falsa para gastar o mesmo tempo quando o e-mail não existe (evita revelar contas). */
export const SENHA_FALSA = hashSenha('nao-existe-' + randomBytes(8).toString('hex'));

/** Código de recuperação: 20 letras/números fáceis de ler (100 bits), mostrado uma única vez. */
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function novoCodigoRecuperacao() {
  const b = randomBytes(20);
  let out = '';
  for (let i = 0; i < 20; i++) out += ALFABETO[b[i] % ALFABETO.length];
  return out.match(/.{5}/g).join('-');
}
export const normalizarCodigo = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const hashCodigo = (c) => createHash('sha256').update(normalizarCodigo(c)).digest('hex');
