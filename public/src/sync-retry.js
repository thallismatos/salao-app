/** Política de repetição para falhas transitórias da sincronização. */
const ATRASO_MAXIMO = 30_000;
const ATRASO_INICIAL = 1_000;

export function deveTentarNovamente(erro) {
  if (!erro || erro.status === 409 || erro.status === 401 || erro.status === 403) return false;
  if (erro.offline) return true;
  return erro.status === 408 || erro.status === 425 || erro.status === 429 || erro.status >= 500;
}

export function atrasoDaTentativa(erro, tentativa) {
  const retryAfter = erro?.retryAfter;
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return Math.min(ATRASO_MAXIMO, Math.max(ATRASO_INICIAL, retryAfter));
  }
  const expoente = Math.max(0, Math.min(10, Number(tentativa) || 0));
  return Math.min(ATRASO_MAXIMO, ATRASO_INICIAL * (2 ** expoente));
}
