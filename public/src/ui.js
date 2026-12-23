// Peças de tela reutilizáveis: elementos, avisos, formulários, ícones e gráficos.

export function h(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  const depois = {};
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') depois[k] = v;
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const f of filhos.flat(Infinity)) {
    if (f == null || f === false) continue;
    e.append(f.nodeType ? f : document.createTextNode(String(f)));
  }
  Object.assign(e, depois);
  return e;
}

let timerAviso;
export function aviso(texto) {
  const el = document.getElementById('aviso');
  if (!el) return;
  el.textContent = texto;
  el.hidden = false;
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => (el.hidden = true), 3500);
}

export async function copiar(texto, msg = 'Link copiado') {
  try { await navigator.clipboard.writeText(texto); aviso(msg); } catch { window.prompt('Copie o link:', texto); }
}

/* ---------- ícones (traço simples, herdam a cor do texto) ---------- */

const ICONES = {
  inicio: 'M3 11l9-8 9 8M5 9.5V20h14V9.5M10 20v-5h4v5',
  agenda: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  mais: 'M5 12h.01M12 12h.01M19 12h.01',
  mais_: 'M12 5v14M5 12h14',
  clientes: 'M16 20v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM20 20v-2a3 3 0 0 0-2.2-2.9M15.8 3.3a3.5 3.5 0 0 1 0 6.4',
  zap: 'M13 2L4 14h7l-1 8 9-12h-7z',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  presente: 'M20 12v9H4v-9M2 7h20v5H2zM12 21V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z',
  gastos: 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7zM3 7l12-4v4M17 14h.01',
  busca: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.5-4.5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  fechar: 'M6 6l12 12M18 6L6 18',
  alerta: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  certo: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l3 3 5-6',
  alvo: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 12h.01',
  sino: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  ajustes: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M13 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z',
  seta: 'M9 6l6 6-6 6',
  voltar: 'M15 6l-6 6 6 6',
  ok: 'M5 13l4 4L19 7',
  estrela: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  compartilhar: 'M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13',
  copiar: 'M9 9h11v11H9zM5 15V4h11',
  nuvem: 'M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9.5 4.3 4.3 0 0 1 17.5 18z',
  escudo: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4',
  relogio: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  grafico: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  caixa: 'M3 8l9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5M12 13v9',
  imprimir: 'M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  sair: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
};

export function icone(nome, tamanho = 22) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', tamanho);
  svg.setAttribute('height', tamanho);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', nome === 'mais' ? 3 : 1.8);
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONES[nome] || ICONES.ok);
  svg.append(p);
  return svg;
}

/* ---------- formulário em janela ---------- */

/** campos: {nome, rotulo, tipo: text|tel|data|hora|valor|num|select|area|check, valor, opcoes, obrigatorio, dica} */
export function formulario({ titulo, campos, aoSalvar, aoExcluir, rotulo = 'Salvar', rodape = null }) {
  const dlg = h('dialog');
  const entradas = {};
  const erro = h('p', { class: 'pequeno neg', role: 'alert' });
  const blocos = campos.map((c) => {
    let entrada;
    if (c.tipo === 'select') {
      entrada = h('select', {}, (c.opcoes || []).map((o) => h('option', { value: o.valor ?? o }, o.rotulo ?? o)));
      entrada.value = c.valor ?? '';
    } else if (c.tipo === 'area') entrada = h('textarea', { rows: 3, value: c.valor ?? '' });
    else if (c.tipo === 'check') entrada = h('input', { type: 'checkbox', checked: !!c.valor });
    else {
      const tipos = { data: { type: 'date' }, hora: { type: 'time' }, valor: { inputmode: 'decimal', placeholder: '0,00' }, tel: { type: 'tel', inputmode: 'tel' }, num: { inputmode: 'numeric' }, email: { type: 'email', inputmode: 'email' }, senha: { type: 'password', autocomplete: 'current-password' } };
      entrada = h('input', { type: 'text', ...(tipos[c.tipo] || {}), value: c.valor ?? '' , autocomplete: 'off', ...(c.tipo === 'senha' ? { autocomplete: 'new-password' } : {}) });
    }
    entradas[c.nome] = entrada;
    return c.tipo === 'check'
      ? h('label', { class: 'check' }, entrada, c.rotulo)
      : h('label', {}, c.rotulo, entrada, c.dica && h('span', { class: 'dica' }, c.dica));
  });
  const form = h('form', {
    class: 'campos',
    onsubmit: async (e) => {
      e.preventDefault();
      const v = {};
      for (const c of campos) {
        const i = entradas[c.nome];
        v[c.nome] = c.tipo === 'check' ? i.checked : (c.tipo === 'senha' ? i.value : i.value.trim());
        if (c.obrigatorio && !v[c.nome]) { erro.textContent = `Preencha: ${c.rotulo}`; i.focus(); return; }
      }
      try { await aoSalvar(v); dlg.close(); } catch (err) { erro.textContent = err.message; }
    },
  },
  blocos, erro, rodape,
  h('div', { class: 'acoes' },
    h('button', { type: 'submit' }, rotulo),
    h('button', { type: 'button', class: 'sec', onclick: () => dlg.close() }, 'Cancelar'),
    aoExcluir && h('button', { type: 'button', class: 'perigo', onclick: async () => { if (confirm('Excluir de vez?')) { await aoExcluir(); dlg.close(); } } }, 'Excluir')));
  dlg.append(h('h2', {}, titulo), form);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

/** Janela simples com conteúdo e botões já prontos. */
export function janela(titulo, conteudo) {
  const dlg = h('dialog', {}, h('h2', {}, titulo), conteudo);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

/* ---------- gráficos em SVG (cores vêm do CSS, então funcionam no modo escuro) ---------- */

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, texto) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (texto != null) e.textContent = texto;
  return e;
};

const compacto = (v) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1).replace('.', ',')} mil` : String(Math.round(v)));

/** Barras duplas (receita x gastos) por mês. */
export function graficoMeses(serie, rotuloAtual) {
  const L = 320, A = 150, base = 128, topo = 14;
  const max = Math.max(...serie.flatMap((m) => [m.receita, m.gasto]), 1);
  const alt = (v) => (v / max) * (base - topo);
  const svg = s('svg', { viewBox: `0 0 ${L} ${A}`, class: 'grafico', role: 'img', 'aria-label': `Receitas e gastos dos últimos ${serie.length} meses` });
  const passo = L / serie.length;
  [0.5, 1].forEach((f) => svg.append(s('line', { x1: 0, x2: L, y1: base - (base - topo) * f, y2: base - (base - topo) * f, class: 'g-grade' })));
  svg.append(s('line', { x1: 0, x2: L, y1: base, y2: base, class: 'g-eixo' }));
  serie.forEach((m, i) => {
    const x = i * passo + passo / 2;
    const atual = m.rotulo === rotuloAtual && i === serie.length - 1;
    const bar = (cx, v, cls) => { const a = Math.max(v ? 2 : 0, alt(v)); svg.append(s('rect', { x: cx, y: base - a, width: 14, height: a, rx: 4, class: cls })); };
    bar(x - 15, m.receita, atual ? 'g-receita' : 'g-receita fraca');
    bar(x + 1, m.gasto, 'g-gasto');
    svg.append(s('text', { x, y: base + 16, class: `g-rotulo ${atual ? 'forte' : ''}`, 'text-anchor': 'middle' }, m.rotulo));
    svg.append(s('title', {}, `${m.rotulo}: receita ${compacto(m.receita)}, gastos ${compacto(m.gasto)}`));
  });
  svg.append(s('text', { x: 0, y: topo - 3, class: 'g-rotulo' }, compacto(max)));
  return svg;
}

/** Rosca com legenda. itens: [{nome, valor}] */
export function rosca(itens, formatar) {
  const total = itens.reduce((a, x) => a + x.valor, 0);
  if (!total) return h('p', { class: 'muted' }, 'Nada lançado neste mês.');
  const top = itens.slice(0, 5);
  const resto = itens.slice(5).reduce((a, x) => a + x.valor, 0);
  const partes = resto ? [...top, { nome: 'Outros', valor: resto }] : top;
  const R = 42, C = 2 * Math.PI * R;
  const svg = s('svg', { viewBox: '0 0 120 120', class: 'rosca', role: 'img', 'aria-label': 'Distribuição' });
  svg.append(s('circle', { cx: 60, cy: 60, r: R, class: 'rosca-fundo' }));
  let acum = 0;
  partes.forEach((p, i) => {
    const frac = p.valor / total;
    svg.append(s('circle', { cx: 60, cy: 60, r: R, class: `rosca-fatia c${i + 1}`, 'stroke-dasharray': `${Math.max(0, frac * C - 1.5)} ${C}`, 'stroke-dashoffset': -acum * C, transform: 'rotate(-90 60 60)' }));
    acum += frac;
  });
  svg.append(s('text', { x: 60, y: 57, class: 'rosca-total', 'text-anchor': 'middle' }, formatar(total)));
  svg.append(s('text', { x: 60, y: 73, class: 'g-rotulo', 'text-anchor': 'middle' }, 'no mês'));
  return h('div', { class: 'rosca-caixa' }, svg,
    h('ul', { class: 'legenda' }, partes.map((p, i) => h('li', {}, h('i', { class: `pt c${i + 1}` }), h('span', {}, p.nome), h('strong', {}, `${Math.round((p.valor / total) * 100)}%`)))));
}

/** Barras horizontais simples. */
export function barras(lista, vazio, formatar) {
  if (!lista.length) return h('p', { class: 'muted' }, vazio);
  const max = Math.max(...lista.map((x) => x.valor)) || 1;
  return lista.map((x) => h('div', { class: 'barra' },
    h('div', { class: 'linha' }, h('span', {}, x.nome), h('strong', {}, formatar(x.valor))),
    h('div', { class: 'trilho' }, h('i', { style: `width:${Math.max(2, (x.valor / max) * 100)}%` }))));
}

/** Logo do app (frasco de esmalte). */
export function marca(tamanho = 64) {
  const wrap = h('span', { class: 'marca-logo', style: `width:${tamanho}px;height:${tamanho}px` });
  wrap.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" class="m-fundo"/><rect x="21" y="30" width="22" height="22" rx="6" class="m-frasco"/><rect x="27" y="22" width="10" height="9" class="m-gargalo"/><rect x="28.5" y="9" width="7" height="14" rx="2.5" class="m-tampa"/><ellipse cx="32" cy="41" rx="6" ry="7" class="m-esmalte"/></svg>';
  return wrap;
}


/** Mostra o código de recuperação e só deixa fechar depois que a pessoa confirma que guardou. */
export function mostrarCodigo(codigo, titulo = 'Guarde seu código de recuperação', aviso = 'Se você esquecer a senha, este código é a única forma de entrar de novo. Ele aparece só agora. Anote em papel ou salve no gerenciador de senhas.') {
  const ok = h('input', { type: 'checkbox', id: 'codigo-guardei' });
  const fechar = h('button', { class: 'grande', disabled: true, onclick: () => dlg.close() }, 'Pronto, guardei');
  ok.addEventListener('change', () => { fechar.disabled = !ok.checked; });
  const dlg = janela(titulo, h('div', { class: 'campos' },
    h('p', { class: 'muted' }, aviso),
    h('div', { class: 'codigo-recuperacao', id: 'codigo-texto' }, codigo),
    h('div', { class: 'acoes' }, h('button', { class: 'sec', type: 'button', onclick: () => copiar(codigo, 'Código copiado') }, 'Copiar código')),
    h('label', { class: 'check' }, ok, 'Já guardei em um lugar seguro'),
    fechar));
  dlg.addEventListener('cancel', (e) => { if (!ok.checked) e.preventDefault(); });
  return dlg;
}

export function avisoDesfazer(texto, aoDesfazer, extra = null) {
  const el = document.getElementById('aviso');
  if (!el) return;
  const botao = h('button', { class: 'aviso-desfazer', onclick: async () => { el.hidden = true; clearTimeout(timerAviso); await aoDesfazer(); } }, 'Desfazer');
  el.replaceChildren(texto + ' ', botao, extra || '');
  el.hidden = false;
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => (el.hidden = true), 8000);
}
