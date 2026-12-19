// Criptografia dos dados pessoais em repouso (AES-256-GCM). Ligada quando SALAO_CHAVE está definida.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const PREFIXO = 'v1:';

/** `chave` = 64 caracteres hexadecimais (32 bytes). Sem chave, grava texto puro. */
export function criarCifra(chave) {
  let k = null;
  if (chave) {
    if (!/^[0-9a-fA-F]{64}$/.test(chave)) throw new Error('SALAO_CHAVE precisa ter 64 caracteres hexadecimais (gere com: node scripts/admin.mjs gerar-chave)');
    k = Buffer.from(chave, 'hex');
  }
  return {
    ativa: !!k,
    cifrar(texto) {
      if (!k) return texto;
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', k, iv);
      const ct = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
      return PREFIXO + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
    },
    decifrar(texto) {
      if (!texto.startsWith(PREFIXO)) return texto; // dado antigo, ainda sem criptografia
      if (!k) throw new Error('Há dados criptografados, mas SALAO_CHAVE não está definida');
      const b = Buffer.from(texto.slice(PREFIXO.length), 'base64url');
      const d = createDecipheriv('aes-256-gcm', k, b.subarray(0, 12));
      d.setAuthTag(b.subarray(12, 28));
      return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
    },
    ehCifrado: (t) => t.startsWith(PREFIXO),
  };
}
