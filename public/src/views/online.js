// Agendamento online: link para a cliente pedir horário + regras de funcionamento (somente a dona).
import { h, icone, copiar, aviso } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import { st, app } from '../estado.js';
import { SERVICOS, opcoesOnline, parseValor , servicosDoSalao } from '../domain.js';
import { qrSvg } from '../qr.js';

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const linkAgendar = () => `${location.origin}/agendar/${st.conta.slug}`;

export function vOnline() {
  const o = opcoesOnline(st.regras);
  const url = linkAgendar();
  const ativo = h('input', { type: 'checkbox', id: 'o-ativo', checked: o.ativo });
  const inicio = h('input', { type: 'time', id: 'o-inicio', value: o.inicio });
  const fim = h('input', { type: 'time', id: 'o-fim', value: o.fim });
  const passo = h('select', { id: 'o-passo' }, [15, 30, 60].map((m) => h('option', { value: String(m), selected: m === o.passo }, `${m} min`)));
  const antec = h('input', { type: 'text', inputmode: 'numeric', id: 'o-antec', value: String(o.antecedenciaH), autocomplete: 'off' });
  const prazo = h('input', { type: 'text', inputmode: 'numeric', id: 'o-prazo', value: String(o.prazoCancelarH), autocomplete: 'off' });
  const px = o.pix || {};
  const pixChave = h('input', { type: 'text', id: 'o-pix-chave', value: px.chave || '', autocomplete: 'off', placeholder: 'CPF, CNPJ, e-mail, telefone ou chave aleatória' });
  const pixNome = h('input', { type: 'text', id: 'o-pix-nome', value: px.nome || '', maxlength: '25', autocomplete: 'off', placeholder: 'Nome que aparece no Pix' });
  const pixCidade = h('input', { type: 'text', id: 'o-pix-cidade', value: px.cidade || '', maxlength: '15', autocomplete: 'off' });
  const pixPct = h('input', { type: 'text', inputmode: 'numeric', id: 'o-pix-pct', value: String(px.sinalPct || 0), autocomplete: 'off' });
  const prazoSinal = h('input', { type: 'text', inputmode: 'numeric', id: 'o-prazo-sinal', value: String(o.prazoSinalH), autocomplete: 'off' });
  const intervalo = h('input', { type: 'text', inputmode: 'numeric', id: 'o-intervalo', value: String(o.intervaloMin), autocomplete: 'off' });
  const maxDias = h('input', { type: 'text', inputmode: 'numeric', id: 'o-max', value: String(o.maxDias), autocomplete: 'off' });
  const dias = DIAS.map((d, i) => ({ i, el: h('input', { type: 'checkbox', checked: o.dias.includes(i), 'aria-label': d }) }));
  const servs = servicosDoSalao(st.regras).filter((s) => s !== 'Outro').map((s) => ({
    s, oferece: h('input', { type: 'checkbox', checked: o.servicos.includes(s), 'aria-label': `Oferecer ${s}` }),
    dur: h('input', { type: 'text', inputmode: 'numeric', value: String(o.duracoes[s] || 60), 'aria-label': `Duração de ${s} em minutos`, autocomplete: 'off', style: 'width:72px' }),
    preco: h('input', { type: 'text', inputmode: 'decimal', value: o.precos[s] ? String(o.precos[s]).replace('.', ',') : '', placeholder: 'R$', 'aria-label': `Preço de ${s} em reais`, autocomplete: 'off', style: 'width:84px' }),
  }));
  const politica = h('textarea', { id: 'o-politica', rows: 4, value: o.politica });
  const erro = h('p', { class: 'pequeno neg', role: 'alert' });
  const num = (t) => Number(String(t).trim());
  const form = h('form', {
    class: 'campos',
    onsubmit: async (e) => {
      e.preventDefault();
      erro.textContent = '';
      const duracoes = {}, precos = {};
      for (const { s, dur, preco } of servs) {
        if (preco.value.trim()) { const v = parseValor(preco.value); if (Number.isNaN(v) || v < 0) { erro.textContent = `Preço inválido em ${s}.`; return; } if (v > 0) precos[s] = v; }
        const m = num(dur.value);
        if (!Number.isInteger(m) || m < 15 || m > 480) { erro.textContent = `Duração inválida em ${s} (de 15 a 480 minutos).`; return; }
        duracoes[s] = m;
      }
      const a = num(antec.value), md = num(maxDias.value);
      if (!Number.isInteger(a) || a < 0 || a > 72 || !Number.isInteger(md) || md < 1 || md > 90) { erro.textContent = 'Confira a antecedência (0 a 72 h) e os dias à frente (1 a 90).'; return; }
      if (!inicio.value || !fim.value || inicio.value >= fim.value) { erro.textContent = 'O fim do expediente precisa ser depois do início.'; return; }
      const pct = num(pixPct.value);
      if (!Number.isInteger(pct) || pct < 0 || pct > 100) { erro.textContent = 'O sinal deve ser entre 0% e 100%.'; return; }
      if (pct > 0 && pixChave.value.trim().length < 5) { erro.textContent = 'Informe a chave Pix para cobrar sinal.'; return; }
      const ps = num(prazoSinal.value), iv = num(intervalo.value);
      if (!Number.isInteger(ps) || ps < 0 || ps > 168) { erro.textContent = 'O prazo para pagar o sinal deve ficar entre 0 e 168 horas (0 = não expira).'; return; }
      if (!Number.isInteger(iv) || iv < 0 || iv > 120) { erro.textContent = 'O intervalo entre atendimentos deve ficar entre 0 e 120 minutos.'; return; }
      const pz = num(prazo.value);
      if (!Number.isInteger(pz) || pz < 0 || pz > 72) { erro.textContent = 'O prazo para a cliente cancelar ou remarcar deve ficar entre 0 e 72 horas.'; return; }
      const diasSel = dias.filter((d) => d.el.checked).map((d) => d.i);
      const servicos = servs.filter((x) => x.oferece.checked).map((x) => x.s);
      if (ativo.checked && (!diasSel.length || !servicos.length)) { erro.textContent = 'Escolha pelo menos um dia e um serviço.'; return; }
      if (st.regras.catalogo?.length) st.regras = { ...st.regras, catalogo: st.regras.catalogo.map((c) => ({ ...c, dur: st.regras.online.duracoes?.[c.nome] || c.dur, preco: st.regras.online.precos?.[c.nome] ?? 0 })) };
      await db.salvar('config', { ...st.regras, online: { ativo: ativo.checked, prazoCancelarH: pz, prazoSinalH: ps, intervaloMin: iv, pix: { chave: pixChave.value.trim(), nome: pixNome.value.trim(), cidade: pixCidade.value.trim(), sinalPct: pct }, inicio: inicio.value, fim: fim.value, passo: Number(passo.value), antecedenciaH: a, maxDias: md, dias: diasSel, servicos, duracoes, precos, politica: politica.value.trim() } });
      aviso('Salvo.');
      app.render();
    },
  },
  h('label', { class: 'check' }, ativo, 'Aceitar pedidos de horário pelo link'),
  h('div', { class: 'duas' }, h('label', {}, 'Abre às', inicio), h('label', {}, 'Fecha às', fim)),
  h('label', {}, 'Intervalo entre horários', passo),
  h('div', {}, h('p', { class: 'rotulo-campo' }, 'Dias de atendimento'), h('div', { class: 'chips quebra' }, dias.map((d) => h('label', { class: 'chip-check' }, d.el, DIAS[d.i])))),
  h('div', { class: 'duas' }, h('label', {}, 'Antecedência mínima (horas)', antec), h('label', {}, 'Aceitar até quantos dias à frente', maxDias)),
  h('div', { class: 'cartao destaque-suave' }, h('strong', {}, 'Sinal por Pix (opcional)'),
    h('p', { class: 'muted pequeno' }, 'A cliente vê o QR Code e o "copia e cola" depois de pedir o horário. Atenção: a chave Pix e o nome ficam visíveis a quem abrir o link de agendamento. Prefira e-mail, telefone ou chave aleatória em vez do CPF. O app não confere o pagamento: você marca "Sinal recebido" na agenda.'),
    h('label', {}, 'Chave Pix', pixChave), h('div', { class: 'duas' }, h('label', {}, 'Nome do recebedor', pixNome), h('label', {}, 'Cidade', pixCidade)),
    h('label', {}, 'Sinal (% do valor do serviço; 0 desliga)', pixPct),
    h('label', {}, 'Prazo para pagar o sinal (horas). Depois disso o pedido cai e o horário volta a ficar livre; 0 = não expira', prazoSinal)),
  h('label', {}, 'Intervalo entre atendimentos (minutos de folga)', intervalo),
  h('label', {}, 'A cliente pode cancelar ou remarcar pelo link até (horas antes)', prazo),
  h('div', {}, h('p', { class: 'rotulo-campo' }, 'Serviços, duração (min) e preço (R$)'),
    h('p', { class: 'muted pequeno' }, 'A cliente vê o preço antes de pedir. Sem preço, aparece "valor a combinar".'),
    h('ul', { class: 'lista-simples' }, servs.map((x) => h('li', { class: 'linha' }, h('label', { class: 'check cresce' }, x.oferece, x.s), x.dur, x.preco)))),
  h('label', {}, 'Política de cancelamento e faltas (aparece na página)', politica),
  erro, h('button', { type: 'submit' }, 'Salvar'));

  const qr = h('div', { class: 'qr' });
  qr.innerHTML = qrSvg(url);
  return h('div', { class: 'coluna' },
    h('p', { class: 'muted' }, 'A cliente escolhe serviço, dia e um horário livre. O pedido chega na sua agenda como "Solicitado" e só vira horário depois que você aprova.'),
    !o.ativo && h('div', { class: 'cartao destaque-suave' }, 'O agendamento online está desligado. Ligue abaixo e salve para o link funcionar.'),
    h('div', { class: 'cartao' },
      h('h3', {}, 'Link para a cliente'),
      h('p', { class: 'muted pequeno', style: 'overflow-wrap:anywhere' }, url),
      h('div', { class: 'acoes' },
        h('button', { onclick: () => copiar(url) }, icone('copiar', 18), 'Copiar link'),
        h('button', { class: 'sec', onclick: async () => { if (navigator.share) { try { await navigator.share({ title: st.regras.salao, url }); } catch { /* cancelado */ } } else copiar(url); } }, icone('compartilhar', 18), 'Compartilhar')),
      h('p', { class: 'muted pequeno' }, 'Cole na bio do Instagram e no WhatsApp do salão.'), qr),
    h('h2', {}, 'Regras'), form);
}
