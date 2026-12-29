// Identificadores públicos e aleatórios usados pelo domínio.
const ALFABETO = 'abcdefghijkmnpqrstuvwxyz23456789';
export function tokenSeguro(n = 16) {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('');
}
export const novoId = () => tokenSeguro(10);
// IDs financeiros são independentes do ID de origem e sempre cabem no limite do servidor (40 caracteres).
export const idEstorno = () => `est-${novoId()}`;
export const codigoQR = (cliente) => `SALAO:${cliente.id}`;
export const lerCodigoQR = (texto) => (/^SALAO:([a-z0-9]+)$/i.exec(String(texto).trim()) || [])[1] || null;
