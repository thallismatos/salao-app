import { isIP } from 'node:net';

/** Reduz IPs a prefixos de rede para auditoria, sem guardar o endereço completo. */
export function mascararIp(ip) {
  const valor = String(ip || '').trim().split('%')[0];
  if (isIP(valor) === 4) return valor.replace(/\.\d+$/, '.0');
  if (isIP(valor) !== 6) return '?';

  const mapeado = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(valor);
  if (mapeado) return `::ffff:${mascararIp(mapeado[1])}`;

  const [esquerda = '', direita = ''] = valor.toLowerCase().split('::');
  const antes = esquerda ? esquerda.split(':') : [];
  const depois = direita ? direita.split(':') : [];
  const faltam = 8 - antes.length - depois.length;
  if (faltam < 0 || (!valor.includes('::') && faltam !== 0)) return '?';
  const grupos = [...antes, ...Array(faltam).fill('0'), ...depois];
  if (grupos.length !== 8 || grupos.some((g) => !/^[\da-f]{1,4}$/.test(g))) return '?';
  const prefixo = grupos.slice(0, 4).map((g) => Number.parseInt(g, 16).toString(16));
  return prefixo.every((g) => g === '0') ? '::' : `${prefixo.join(':')}::`;
}

/** Controle de tentativas com retenção e limite de memória para entradas não autenticadas. */
export function criarControleTentativas({
  agora = Date.now,
  maxEntradas = 10_000,
  retencaoMs = 24 * 60 * 60_000,
  aoBloquear = () => {},
} = {}) {
  const falhas = new Map();
  let proximaLimpeza = 0;

  function limparExpiradas(t) {
    if (t < proximaLimpeza) return;
    proximaLimpeza = t + Math.min(60_000, retencaoMs);
    for (const [chave, registro] of falhas) {
      if (t - registro.atualizadoEm > retencaoMs) falhas.delete(chave);
    }
  }

  function conferirBloqueio(chave) {
    const t = agora();
    limparExpiradas(t);
    const registro = falhas.get(chave);
    if (registro && registro.ate > t) throw Object.assign(
      new Error('Muitas tentativas nesta conta. Tente de novo em alguns minutos.'),
      { status: 429 },
    );
  }

  function registrarFalha(chave) {
    const t = agora();
    limparExpiradas(t);
    let registro = falhas.get(chave);
    if (!registro) {
      if (falhas.size >= maxEntradas) falhas.delete(falhas.keys().next().value);
      registro = { n: 0, ate: 0, atualizadoEm: t };
    }
    if (registro.ate && registro.ate < t) { registro.n = 0; registro.ate = 0; }
    registro.n++;
    registro.atualizadoEm = t;
    if (registro.n >= 6) {
      registro.ate = t + Math.min(60, 2 ** (registro.n - 6) * 5) * 60_000;
      if (registro.n === 6) aoBloquear(chave);
    }
    falhas.delete(chave);
    falhas.set(chave, registro);
    return registro.n;
  }

  return {
    conferirBloqueio,
    registrarFalha,
    limparFalhas: (chave) => falhas.delete(chave),
    tamanho: () => falhas.size,
  };
}
