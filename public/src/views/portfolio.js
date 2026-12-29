// Portfólio: fotos de trabalhos que aparecem na página pública de agendamento. Só a dona mexe; nunca são as fotos de referência das clientes.
import { h, janela, icone, aviso } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import { st, app, hoje } from '../estado.js';
import { novoId } from '../domain.js';
import { reduzirImagem } from './ficha.js';

const MAX = 12;
const doPortfolio = () => st.fotos.filter((f) => f.portfolio === true && !f.clienteId).sort((a, b) => (b.data || '').localeCompare(a.data || ''));

function adicionar() {
  const arq = h('input', { type: 'file', accept: 'image/*', id: 'entrada-portfolio', 'aria-label': 'Escolher foto' });
  const legenda = h('input', { type: 'text', maxlength: '80', placeholder: 'Ex.: francesinha com glitter', autocomplete: 'off' });
  const ok = h('input', { type: 'checkbox', id: 'portfolio-ok' });
  const erro = h('p', { class: 'pequeno neg', role: 'alert' });
  const dlg = janela('Nova foto do portfólio', h('form', {
    class: 'campos',
    onsubmit: async (e) => {
      e.preventDefault();
      erro.textContent = '';
      if (!arq.files[0]) { erro.textContent = 'Escolha uma foto.'; return; }
      if (!ok.checked) { erro.textContent = 'Confirme que pode publicar esta foto.'; return; }
      try {
        const img = await reduzirImagem(arq.files[0]);
        if (img.length > 140_000) { erro.textContent = 'Foto grande demais. Tente outra.'; return; }
        const f = { id: novoId(), clienteId: '', portfolio: true, data: hoje(), legenda: legenda.value.trim(), img };
        await db.salvar('fotos', f);
        st.fotos = [...st.fotos, f];
        dlg.close(); app.render();
      } catch { erro.textContent = 'Não consegui abrir essa foto.'; }
    },
  },
  h('p', { class: 'muted pequeno' }, 'Esta foto fica pública na sua página de agendamento. Fotografe só as unhas, sem rosto, tatuagem ou qualquer coisa que identifique a cliente.'),
  h('label', {}, 'Foto', arq), h('label', {}, 'Legenda', legenda),
  h('label', { class: 'check' }, ok, h('span', {}, 'Mostra só as unhas e a cliente concordou com a publicação (ou o trabalho é meu/de modelo).')),
  erro,
  h('div', { class: 'acoes' }, h('button', { type: 'submit' }, 'Publicar foto'), h('button', { type: 'button', class: 'sec', onclick: () => dlg.close() }, 'Cancelar'))));
}

export function vPortfolio() {
  const fotos = doPortfolio();
  const online = !!st.regras.online?.ativo;
  return h('div', { class: 'coluna' },
    h('a', { class: 'voltar', href: '#/online' }, icone('voltar', 18), 'Agendamento online'),
    h('p', { class: 'muted' }, `Até ${MAX} fotos dos seus trabalhos aparecem na página onde a cliente pede horário. Quem tiver o link vê estas fotos.`),
    !online && h('p', { class: 'cartao item-alerta' }, 'O agendamento online está desligado, então a página pública (e o portfólio) ainda não aparece para as clientes. Ligue em Agendamento online.'),
    fotos.length ? h('div', { class: 'portfolio-grade' }, fotos.map((f) => h('figure', { class: 'portfolio-item' },
      h('img', { src: f.img, alt: f.legenda || 'Foto do portfólio' }),
      h('figcaption', {}, f.legenda || ''),
      h('button', { class: 'perigo pequeno', onclick: async () => { if (!confirm('Tirar esta foto da página?')) return; await db.apagar('fotos', f.id); st.fotos = st.fotos.filter((x) => x.id !== f.id); app.render(); } }, 'Tirar'))))
      : h('p', { class: 'vazio' }, 'Nenhuma foto ainda.'),
    h('div', { class: 'acoes' }, h('button', { id: 'btn-nova-portfolio', disabled: fotos.length >= MAX, onclick: () => (fotos.length >= MAX ? aviso(`Limite de ${MAX} fotos.`) : adicionar()) }, icone('mais_', 18), 'Adicionar foto')));
}
