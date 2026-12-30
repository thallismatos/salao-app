// Ficha da cliente: preferências, cuidados (dado de saúde, só com autorização) e fotos de referência.
import { h, formulario, janela, icone, aviso, avisoDesfazer } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import { st, app, hoje } from '../estado.js';
import { novoId, fmtData } from '../domain.js';

const FORMATOS = ['', 'Redondo', 'Quadrado', 'Quadrado arredondado', 'Amendoado', 'Stiletto', 'Bailarina'];
const TAMANHOS = ['', 'Curto', 'Médio', 'Longo'];
export const MAX_FOTOS = 12;

export const fotosDa = (c) => st.fotos.filter((f) => f.clienteId === c.id).sort((a, b) => (a.data < b.data ? 1 : -1));

/** Uma linha-resumo para mostrar na agenda e no atendimento. */
export function resumoPreferencias(c) {
  const p = c?.pref || {};
  return [p.cor && `Cor: ${p.cor}`, p.formato && p.formato, p.tamanho && p.tamanho.toLowerCase(), p.notas].filter(Boolean).join(' · ');
}

function abrirPreferencias(c) {
  const p = c.pref || {};
  formulario({
    titulo: 'Preferências',
    campos: [
      { nome: 'cor', rotulo: 'Cores e esmaltes favoritos', valor: p.cor },
      { nome: 'formato', rotulo: 'Formato', tipo: 'select', opcoes: FORMATOS.map((f) => ({ valor: f, rotulo: f || 'Sem preferência' })), valor: p.formato || '' },
      { nome: 'tamanho', rotulo: 'Tamanho', tipo: 'select', opcoes: TAMANHOS.map((f) => ({ valor: f, rotulo: f || 'Sem preferência' })), valor: p.tamanho || '' },
      { nome: 'notas', rotulo: 'Gostos e manias', tipo: 'area', valor: p.notas, dica: 'Ex.: gosta de francesinha, não gosta de brilho, chega sempre atrasada.' },
      { nome: 'cuidados', rotulo: 'Cuidados de saúde (alergias, pele, unhas fracas)', tipo: 'area', valor: c.cuidados, dica: 'Informação de saúde: só anote se a cliente concordou.' },
      { nome: 'autorizouCuidados', rotulo: 'A cliente concordou em eu anotar essa informação de saúde', tipo: 'check', valor: !!c.cuidadosAutorizadoEm },
    ],
    aoSalvar: async (v) => {
      const { cuidados, autorizouCuidados, ...pref } = v;
      const novo = { ...c, pref };
      if (cuidados.trim()) {
        if (!autorizouCuidados) throw new Error('Marque que a cliente concordou, ou apague o texto de cuidados de saúde.');
        novo.cuidados = cuidados.trim();
        novo.cuidadosAutorizadoEm = c.cuidadosAutorizadoEm || new Date().toISOString();
      } else { delete novo.cuidados; delete novo.cuidadosAutorizadoEm; }
      await db.salvar('clientes', novo);
      app.render();
    },
  });
}

/** Reduz a foto para ~900 px e JPEG: leve para sincronizar e sem metadados (como o local do GPS). */
export async function reduzirImagem(arquivo, lado = 900, qualidade = 0.72) {
  const bmp = await createImageBitmap(arquivo);
  const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close?.();
  return cv.toDataURL('image/jpeg', qualidade);
}

function adicionarFoto(c) {
  if (fotosDa(c).length >= MAX_FOTOS) { aviso(`Limite de ${MAX_FOTOS} fotos por cliente. Apague alguma antes.`); return; }
  const arq = h('input', { type: 'file', accept: 'image/*', id: 'entrada-foto', 'aria-label': 'Escolher foto' });
  const legenda = h('input', { type: 'text', placeholder: 'Ex.: francesinha com glitter', maxlength: '80', autocomplete: 'off' });
  const erro = h('p', { class: 'pequeno neg', role: 'alert' });
  // Antes e depois: a foto "depois" pode apontar para uma foto "antes" que ainda não tem par.
  const antesLivres = fotosDa(c).filter((f) => f.momento === 'antes' && !st.fotos.some((x) => x.parId === f.id));
  const momento = h('select', { id: 'foto-momento' }, h('option', { value: 'referencia' }, 'Foto de referência'), h('option', { value: 'antes' }, 'Antes'), h('option', { value: 'depois' }, 'Depois'));
  const par = h('select', { id: 'foto-par' }, h('option', { value: '' }, 'Sem par'), antesLivres.map((f) => h('option', { value: f.id }, `Antes de ${fmtData(f.data)}${f.legenda ? ` · ${f.legenda}` : ''}`)));
  const blocoPar = h('label', { hidden: true }, 'Par (foto do antes)', par);
  momento.addEventListener('change', () => { blocoPar.hidden = !(momento.value === 'depois' && antesLivres.length); });
  const dlg = janela('Nova foto', h('form', {
    class: 'campos',
    onsubmit: async (e) => {
      e.preventDefault();
      erro.textContent = '';
      if (!arq.files[0]) { erro.textContent = 'Escolha uma foto.'; return; }
      try {
        const img = await reduzirImagem(arq.files[0]);
        if (img.length > 140_000) { erro.textContent = 'Foto grande demais. Tente outra.'; return; }
        await db.salvar('fotos', { id: novoId(), clienteId: c.id, data: hoje(), legenda: legenda.value.trim(), img, ...(momento.value !== 'referencia' ? { momento: momento.value } : {}), ...(momento.value === 'depois' && par.value ? { parId: par.value } : {}) });
        dlg.close(); app.render();
      } catch { erro.textContent = 'Não consegui abrir essa foto.'; }
    },
  },
  h('p', { class: 'muted pequeno' }, 'Fotografe só as unhas, sem o rosto. A foto é reduzida antes de guardar.'),
  h('label', {}, 'Foto', arq), h('label', {}, 'Tipo', momento), blocoPar, h('label', {}, 'Legenda', legenda), erro,
  h('div', { class: 'acoes' }, h('button', { type: 'submit' }, 'Salvar foto'), h('button', { type: 'button', class: 'sec', onclick: () => dlg.close() }, 'Cancelar'))));
}

/** A outra foto do par antes/depois, se existir. */
const parDe = (f) => (f.momento === 'depois' ? st.fotos.find((x) => x.id === f.parId) : f.momento === 'antes' ? st.fotos.find((x) => x.parId === f.id) : null);

function verFoto(f) {
  const outra = parDe(f);
  const lado = (x, rot) => h('figure', { class: 'par-foto' }, h('img', { class: 'foto-grande', src: x.img, alt: `${rot}${x.legenda ? `: ${x.legenda}` : ''}` }), h('figcaption', {}, rot));
  const dlg = janela(f.legenda || (f.momento ? (f.momento === 'antes' ? 'Antes' : 'Depois') : 'Foto'), h('div', { class: 'coluna' },
    outra ? h('div', { class: 'par-antes-depois', id: 'par-antes-depois' }, lado(f.momento === 'antes' ? f : outra, 'Antes'), lado(f.momento === 'antes' ? outra : f, 'Depois'))
      : h('img', { class: 'foto-grande', src: f.img, alt: f.legenda || 'Foto de referência' }),
    h('p', { class: 'muted pequeno' }, fmtData(f.data)),
    h('div', { class: 'acoes' },
      h('button', { class: 'perigo', onclick: async () => { if (!confirm('Apagar esta foto?')) return; await db.apagar('fotos', f.id); dlg.close(); app.render(); avisoDesfazer('Foto apagada.', async () => { await db.salvar('fotos', f); app.render(); }); } }, 'Apagar'),
      h('button', { class: 'sec', onclick: () => dlg.close() }, 'Fechar'))));
}

export function blocoFicha(c) {
  const resumo = resumoPreferencias(c);
  const fotos = fotosDa(c);
  return h('div', { class: 'cartao', id: 'ficha-cliente' },
    h('div', { class: 'cabeca-secao' }, h('h3', {}, 'Ficha da cliente'), h('button', { class: 'sec pequeno', onclick: () => abrirPreferencias(c) }, 'Editar')),
    resumo ? h('p', {}, resumo) : h('p', { class: 'muted pequeno' }, 'Anote cores, formato e manias para atender sem perguntar de novo.'),
    c.cuidados && h('p', { class: 'aviso-cuidado' }, h('strong', {}, 'Cuidados: '), c.cuidados),
    fotos.length > 0 && h('div', { class: 'galeria' }, fotos.map((f) => h('button', { class: 'miniatura', 'aria-label': `${f.momento === 'antes' ? 'Antes: ' : f.momento === 'depois' ? 'Depois: ' : ''}${f.legenda || 'Ver foto'}`, onclick: () => verFoto(f) }, h('img', { src: f.img, alt: f.legenda || '', loading: 'lazy' }), f.momento && h('span', { class: `selo-momento ${f.momento}` }, f.momento === 'antes' ? 'Antes' : 'Depois')))),
    h('button', { class: 'sec pequeno', id: 'btn-nova-foto', onclick: () => adicionarFoto(c) }, icone('mais_', 16), 'Foto'));
}
