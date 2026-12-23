// Preferências de acessibilidade guardadas só neste aparelho: tamanho da letra, tema, alto contraste e menos movimento.
const CHAVE = 'salao.acessibilidade';
export const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE) || '{}') || {}; } catch { return {}; } };
export function aplicar(p = ler()) {
  const r = document.documentElement;
  const set = (k, v) => (v ? r.setAttribute(`data-${k}`, v) : r.removeAttribute(`data-${k}`));
  set('fonte', ['g', 'gg'].includes(p.fonte) ? p.fonte : '');
  set('dens', ['compacta', 'grande'].includes(p.dens) ? p.dens : '');
  set('cor', ['rosa', 'marrom', 'oliva'].includes(p.cor) ? p.cor : '');
  set('balcao', p.balcao ? 'sim' : '');
  set('tema', ['claro', 'escuro'].includes(p.tema) ? p.tema : '');
  set('contraste', p.contraste ? 'alto' : '');
  set('movimento', p.movimento ? 'menos' : '');
}
export function salvar(mudanca) {
  const p = { ...ler(), ...mudanca };
  try { localStorage.setItem(CHAVE, JSON.stringify(p)); } catch { /* navegação privada */ }
  aplicar(p);
  return p;
}
aplicar();
