// Páginas abertas pela cliente (sem login): cartão fidelidade, gift card e cadastro pelo QR do salão.
import { h, icone, copiar, marca, aviso } from './ui.js';
import { qrSvg } from './qr.js';
import { fmtData, fmtBRL, somarDias, hojeISO, diaSemana, pixPayload, sinalValor, linkComoChegar } from './domain.js';

const raiz = document.getElementById('app');
const [, tipo, chave] = location.pathname.split('/');

async function buscar(caminho, corpo) {
  const r = await fetch(caminho, corpo ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) } : undefined);
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(dados.erro || 'Algo deu errado'), { status: r.status });
  return dados;
}

const wa = (numero, texto) => `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
const cabecalho = (salao) => h('header', { class: 'publico-topo' }, marca(34), h('strong', {}, salao));
const erroTela = (msg) => h('div', { class: 'vazio' }, h('h2', {}, 'Ops'), h('p', {}, msg));

async function compartilhar(texto, url) {
  if (navigator.share) { try { await navigator.share({ text: texto, url }); return; } catch { return; } }
  copiar(`${texto} ${url}`, 'Mensagem copiada');
}

function cartao(d, chave) {
  const N = d.visitasPremio;
  const casas = Array.from({ length: N }, (_, i) => {
    const cheio = i < d.carimbos;
    const ultimo = i === N - 1;
    return h('div', { class: `carimbo ${cheio ? (ultimo ? 'premio' : 'cheio') : ''}` }, cheio ? icone(ultimo ? 'estrela' : 'ok', 22) : ultimo ? icone('estrela', 22) : i + 1);
  });
  const qr = h('div', { class: 'qr' });
  qr.innerHTML = qrSvg(d.codigo);
  const linkIndicar = d.ref ? `${location.origin}/entrar/${d.slug}?i=${d.ref}` : `${location.origin}/entrar/${d.slug}`;
  return h('div', { class: 'coluna' },
    cabecalho(d.salao),
    h('div', { class: 'ola' }, h('p', { class: 'muted' }, 'Seu cartão fidelidade'), h('h2', { class: 'titulo-grande' }, `Oi, ${d.nome}`)),
    h('div', { class: 'fidelidade' },
      h('div', { class: 'topo-cartao' }, h('span', { class: 'marca' }, d.salao), h('span', {}, `${d.carimbos}/${N}`)),
      h('div', { class: 'carimbos', style: `grid-template-columns: repeat(${N <= 6 ? 3 : N <= 8 ? 4 : 5}, 1fr)` }, casas),
      h('div', { class: 'rodape-cartao' },
        h('div', {}, h('div', { class: 'nome-cartao' }, d.premioLiberado ? 'Prêmio liberado!' : `Faltam ${d.faltam} ${d.faltam === 1 ? 'visita' : 'visitas'}`), h('div', { class: 'pequeno' }, `Prêmio: ${d.premio}`)),
        qr)),
    h('p', { class: 'muted pequeno centro' }, 'Mostre o QR no salão para registrar sua visita.'),
    d.premioLiberado && h('div', { class: 'cartao destaque-suave' }, h('strong', {}, `Você ganhou: ${d.premio}`), h('p', { class: 'muted' }, 'Avise na sua próxima visita.')),
    d.credito > 0 && h('div', { class: 'cartao' }, h('span', { class: 'rotulo' }, 'Seu crédito'), h('strong', { class: 'grande-num' }, fmtBRL(d.credito)), h('p', { class: 'muted pequeno' }, 'Vira desconto no seu próximo atendimento.')),
    d.proximo && h('div', { class: 'cartao' }, h('span', { class: 'rotulo' }, 'Seu próximo horário'), h('strong', { class: 'grande-num' }, d.proximo.quando), h('p', { class: 'muted pequeno' }, d.proximo.servico)),
    h('div', { class: 'acoes' },
      d.whatsapp && h('a', { class: 'botao grande', href: wa(d.whatsapp, `Oi! Aqui é a ${d.nome}. Quero marcar um horário.`), target: '_blank', rel: 'noopener' }, icone('chat', 18), 'Marcar horário'),
      h('button', { class: 'sec grande', onclick: () => compartilhar(`Conheça o ${d.salao}! Crie seu cartão fidelidade aqui:`, linkIndicar) }, icone('presente', 18), 'Indicar uma amiga')),
    (d.cashbackPct > 0 || d.bonusIndicacao > 0) && h('p', { class: 'muted pequeno centro' }, [d.cashbackPct > 0 && `Você ganha ${d.cashbackPct}% de volta em cada atendimento.`, d.bonusIndicacao > 0 && `Cada amiga que vem rende ${fmtBRL(d.bonusIndicacao)} de crédito.`].filter(Boolean).join(' ')),
    privacidadeCliente(d, chave),
    d.historico.length > 0 && h('div', {}, h('h2', {}, 'Últimas visitas'),
      h('ul', { class: 'lista' }, d.historico.map((a) => h('li', { class: 'item' }, h('div', { class: 'cresce' }, h('strong', {}, a.servico), h('span', { class: 'sub' }, fmtData(a.data))), a.premio && h('span', { class: 'pilula premio' }, 'Prêmio'))))));
}

function presente(d) {
  const usavel = d.status === 'Ativo';
  return h('div', { class: 'coluna' },
    cabecalho(d.salao),
    h('div', { class: 'ola' }, h('p', { class: 'muted' }, 'Você ganhou um presente'), h('h2', { class: 'titulo-grande' }, d.para ? `Para ${d.para}` : 'Gift card')),
    h('div', { class: 'fidelidade presente' },
      h('div', { class: 'topo-cartao' }, h('span', { class: 'marca' }, d.salao), h('span', {}, d.status)),
      h('div', { class: 'valor-presente' }, fmtBRL(d.saldo)),
      d.saldo < d.valor && h('div', { class: 'pequeno' }, `de ${fmtBRL(d.valor)}`),
      h('div', { class: 'rodape-cartao' }, h('div', {}, h('div', { class: 'nome-cartao' }, `Código ${d.codigo}`), d.validade && h('div', { class: 'pequeno' }, `Válido até ${fmtData(d.validade)}`)))),
    d.de && h('p', { class: 'centro' }, `De ${d.de}`),
    d.mensagem && h('blockquote', { class: 'recado' }, d.mensagem),
    h('div', { class: 'acoes' },
      usavel && d.whatsapp && h('a', { class: 'botao grande', href: wa(d.whatsapp, `Oi! Ganhei um gift card (código ${d.codigo}). Quero marcar um horário.`), target: '_blank', rel: 'noopener' }, icone('chat', 18), 'Usar meu presente'),
      !usavel && h('p', { class: 'muted centro' }, d.status === 'Usado' ? 'Este gift card já foi usado por completo.' : 'Este gift card venceu. Fale com o salão.')),
    h('p', { class: 'muted pequeno centro' }, 'Informe o código no salão na hora do pagamento.'));
}

function entrar(d, slug) {
  const ref = new URLSearchParams(location.search).get('i') || '';
  const nome = h('input', { id: 'e-nome', type: 'text', autocomplete: 'name', required: true });
  const tel = h('input', { id: 'e-tel', type: 'tel', autocomplete: 'tel', inputmode: 'tel', placeholder: '(11) 90000-0000', required: true });
  const ok = h('input', { id: 'e-ok', type: 'checkbox' });
  const erro = h('p', { class: 'pequeno neg', role: 'alert' });
  const botao = h('button', { type: 'submit', class: 'grande' }, 'Criar meu cartão');
  const guardado = (() => { try { return localStorage.getItem(`cartao.${slug}`); } catch { return null; } })();
  const form = h('form', {
    class: 'campos',
    onsubmit: async (e) => {
      e.preventDefault();
      erro.textContent = '';
      botao.disabled = true;
      try {
        const r = await buscar(`/api/publico/entrar/${slug}`, { nome: nome.value, telefone: tel.value, consentimento: ok.checked, ref });
        if (r.jaTem) {
          raiz.replaceChildren(cabecalho(d.salao), h('div', { class: 'vazio' }, h('h2', {}, 'Você já tem cartão aqui'), h('p', { class: 'muted' }, 'Por segurança, peça ao salão que reenvie o link do seu cartão pelo WhatsApp.')));
          return;
        }
        try { localStorage.setItem(`cartao.${slug}`, r.token); } catch { /* modo privado */ }
        location.replace(`/c/${r.token}`);
      } catch (err) { erro.textContent = err.message; botao.disabled = false; }
    },
  },
  h('label', {}, 'Seu nome', nome), h('label', {}, 'Seu WhatsApp (com DDD)', tel),
  h('label', { class: 'check consentimento' }, ok, h('span', {}, `Aceito receber mensagens do ${d.salao} no WhatsApp sobre meu cartão e meus horários. Posso pedir para parar a qualquer momento. Li a `, h('a', { href: '/privacidade', target: '_blank', rel: 'noopener' }, 'Política de Privacidade'), '.')),
  erro, botao);
  return h('div', { class: 'coluna' },
    cabecalho(d.salao),
    h('div', { class: 'ola' }, h('h2', { class: 'titulo-grande' }, 'Crie seu cartão fidelidade')),
    h('div', { class: 'cartao destaque-suave' },
      h('strong', {}, `A cada ${d.visitasPremio} visitas: ${d.premio}`),
      d.cashbackPct > 0 && h('p', { class: 'muted' }, `E ${d.cashbackPct}% de volta em cada atendimento.`)),
    guardado && h('p', { class: 'centro' }, h('a', { href: `/c/${guardado}` }, 'Já tenho cartão: abrir')),
    form,
    h('p', { class: 'muted pequeno centro' }, 'Usamos seu nome e WhatsApp só para o cartão e os avisos do salão. Veja a ', h('a', { href: '/privacidade', target: '_blank', rel: 'noopener' }, 'Política de Privacidade'), '.'));
}

/** Pedido de horário: a cliente escolhe serviço, dia e hora livres; o salão confirma pelo WhatsApp. */
function agendar(d, slug) {
  const o = d.online;
  const servico = h('select', { id: 'a-servico' }, o.servicos.map((s) => h('option', { value: s.nome }, `${s.nome} · ${s.duracao >= 60 ? `${Math.floor(s.duracao / 60)}h${s.duracao % 60 ? ` ${s.duracao % 60}min` : ''}` : `${s.duracao} min`} · ${s.preco ? fmtBRL(s.preco) : 'valor a combinar'}`)));
  const hoje = hojeISO();
  const dia = h('input', { id: 'a-dia', type: 'date', min: hoje, max: somarDias(hoje, o.maxDias), required: true });
  const horas = h('div', { class: 'chips quebra', id: 'a-horas', role: 'group', 'aria-label': 'Horários livres' });
  const nome = h('input', { id: 'a-nome', type: 'text', autocomplete: 'name', required: true });
  const tel = h('input', { id: 'a-tel', type: 'tel', autocomplete: 'tel', inputmode: 'tel', placeholder: '(11) 90000-0000', required: true });
  const obs = h('input', { id: 'a-obs', type: 'text', maxlength: '200', placeholder: 'Ex.: quero francesinha', autocomplete: 'off' });
  const ok = h('input', { id: 'a-ok', type: 'checkbox' });
  const ciente = h('input', { id: 'a-politica', type: 'checkbox' });
  const erro = h('p', { class: 'pequeno neg', role: 'alert' });
  const botao = h('button', { type: 'submit', class: 'grande', id: 'a-enviar' }, 'Pedir este horário');
  let hora = '';
  const carregarHoras = async () => {
    hora = '';
    horas.replaceChildren();
    erro.textContent = '';
    if (!dia.value) return;
    try {
      const r = await buscar(`/api/publico/horarios/${encodeURIComponent(slug)}?data=${dia.value}&servico=${encodeURIComponent(servico.value)}`);
      horas.replaceChildren(...(r.horarios.length
        ? r.horarios.map((x) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: (e) => { hora = x; horas.querySelectorAll('.chip').forEach((b) => { b.classList.remove('ativo'); b.setAttribute('aria-pressed', 'false'); }); e.currentTarget.classList.add('ativo'); e.currentTarget.setAttribute('aria-pressed', 'true'); } }, x))
        : [h('p', { class: 'muted' }, 'Sem horários livres nesse dia. Tente outro.')]));
    } catch (err) { erro.textContent = err.message; }
  };
  servico.addEventListener('change', carregarHoras);
  dia.addEventListener('change', carregarHoras);
  const form = h('form', {
    class: 'campos',
    onsubmit: async (e) => {
      e.preventDefault();
      erro.textContent = '';
      if (!hora) { erro.textContent = 'Escolha um horário.'; return; }
      if (o.politica && !ciente.checked) { erro.textContent = 'Confirme que leu a política de cancelamento.'; return; }
      botao.disabled = true;
      try {
        await buscar(`/api/publico/agendar/${encodeURIComponent(slug)}`, { ciente: ciente.checked, nome: nome.value, telefone: tel.value, servico: servico.value, data: dia.value, hora, obs: obs.value, consentimento: ok.checked });
        const sv0 = o.servicos.find((x) => x.nome === servico.value);
        const sinal = o.pix && sv0?.preco ? sinalValor({ online: { pix: o.pix } }, sv0.preco) : 0;
        const cod = sinal > 0 ? pixPayload({ chave: o.pix.chave, nome: o.pix.nome || d.salao, cidade: o.pix.cidade, valor: sinal }) : '';
        raiz.replaceChildren(cabecalho(d.salao), h('div', { class: 'vazio', id: 'a-sucesso' },
          h('h2', {}, 'Pedido enviado!'),
          h('p', {}, `${servico.value} · ${diaSemana(dia.value)}, ${fmtData(dia.value)} às ${hora}`),
          h('p', { class: 'muted' }, (() => { const sv = o.servicos.find((x) => x.nome === servico.value); return sv?.preco ? `Valor: ${fmtBRL(sv.preco)}` : 'Valor a combinar no atendimento'; })()),
          h('p', { class: 'muted' }, 'O salão vai confirmar pelo WhatsApp. Seu horário só fica garantido depois dessa confirmação.'),
          cod && h('div', { class: 'cartao', id: 'a-pix' }, h('strong', {}, `Sinal de ${fmtBRL(sinal)} por Pix`), h('p', { class: 'muted pequeno' }, `O sinal garante o horário e é descontado do valor do serviço.${o.pix.prazoH > 0 ? ` Pague em até ${o.pix.prazoH} horas, senão o pedido é cancelado automaticamente.` : ''}`),
            (() => { const q = h('div', { class: 'qr-caixa', role: 'img', 'aria-label': 'QR Code do Pix' }); q.innerHTML = qrSvg(cod); return q; })(), h('button', { class: 'sec', id: 'a-pix-copiar', onclick: () => copiar(cod, 'Pix copia e cola copiado') }, 'Copiar Pix copia e cola')),
          o.whatsapp && h('a', { class: 'botao sec', href: wa(o.whatsapp, `Oi! Acabei de pedir um horário pelo site: ${servico.value}, ${fmtData(dia.value)} às ${hora}. Meu nome é ${nome.value}.`), target: '_blank', rel: 'noopener' }, icone('chat', 18), 'Avisar o salão no WhatsApp')),
        rodapeLegal());
      } catch (err) { erro.textContent = err.message; botao.disabled = false; if (err.status === 409) carregarHoras(); }
    },
  },
  h('label', {}, 'Serviço', servico), h('label', {}, 'Dia', dia),
  h('div', {}, h('p', { class: 'rotulo-campo' }, 'Horário'), horas),
  h('label', {}, 'Seu nome', nome), h('label', {}, 'Seu WhatsApp (com DDD)', tel), h('label', {}, 'Recado (opcional)', obs),
  h('label', { class: 'check consentimento' }, ok, h('span', {}, `Aceito receber mensagens do ${d.salao} no WhatsApp sobre este horário. Li a `, h('a', { href: '/privacidade', target: '_blank', rel: 'noopener' }, 'Política de Privacidade'), '.')),
  o.politica && h('div', { class: 'cartao destaque-suave', id: 'a-politica-texto' }, h('strong', {}, 'Cancelamento e faltas'), h('p', { class: 'muted' }, o.politica)),
  o.politica && h('label', { class: 'check' }, ciente, 'Li e concordo com a política de cancelamento'),
  erro, botao);
  const duracaoTxt = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}min` : ''}` : `${m} min`);
  const hero = h('section', { class: 'hero-publico', id: 'a-hero' },
    h('div', { class: 'hero-capa', 'aria-hidden': 'true' }, h('span', { class: 'hero-monograma' }, (d.salao || '?').trim().charAt(0).toUpperCase())),
    h('h1', { class: 'hero-nome' }, d.salao),
    o.endereco && h('p', { class: 'hero-end' }, icone('alvo', 16), ' ', o.endereco),
    h('div', { class: 'hero-acoes' },
      h('a', { class: 'botao grande', id: 'a-ir-form', href: '#a-form' }, icone('agenda', 18), 'Pedir horário'),
      o.whatsapp && h('a', { class: 'botao sec grande', href: wa(o.whatsapp, `Oi! Vim pelo link de agendamento do ${d.salao}.`), target: '_blank', rel: 'noopener' }, icone('chat', 18), 'WhatsApp'),
      o.endereco && h('a', { class: 'botao sec grande', id: 'a-como-chegar', href: linkComoChegar(o.endereco), target: '_blank', rel: 'noopener' }, 'Como chegar')));
  const lista = h('section', { class: 'servicos-publico', id: 'a-servicos', 'aria-label': 'Serviços' }, h('h2', {}, 'Serviços'),
    h('ul', { class: 'lista' }, o.servicos.map((x) => h('li', { class: 'item' },
      h('div', { class: 'cresce' }, h('strong', {}, x.nome), h('span', { class: 'sub' }, duracaoTxt(x.duracao))),
      h('strong', {}, x.preco ? fmtBRL(x.preco) : 'a combinar')))));
  form.id = 'a-form';
  const pagina = h('div', { class: 'coluna pagina-publica' }, hero, lista,
    d.portfolio?.length > 0 && h('section', { class: 'portfolio-publico', 'aria-label': 'Nossos trabalhos' }, h('h3', {}, 'Nossos trabalhos'),
      h('div', { class: 'portfolio-grade' }, d.portfolio.map((f) => h('figure', { class: 'portfolio-item' }, h('img', { src: `/api/publico/foto/${encodeURIComponent(slug)}/${encodeURIComponent(f.id)}`, alt: f.legenda || 'Trabalho do salão', loading: 'lazy' }), f.legenda && h('figcaption', {}, f.legenda))))),
    h('h2', { class: 'titulo-form' }, 'Peça seu horário'),
    h('p', { class: 'muted' }, 'Escolha o serviço, o dia e um horário livre. O salão confirma com você pelo WhatsApp.'),
    form);
  // botão fixo no rodapé enquanto o formulário não aparece na tela
  const fixo = h('a', { class: 'cta-fixo', href: '#a-form', id: 'a-cta-fixo' }, 'Pedir horário');
  pagina.append(fixo);
  if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => { fixo.hidden = e.isIntersecting; }, { threshold: 0.05 }).observe(form);
  return pagina;
}

/** Link do horário: a cliente confirma, cancela ou remarca sozinha (dentro do prazo do salão). */
function horario(d, chave) {
  const base = `/api/publico/horario/${encodeURIComponent(chave)}`;
  const msg = h('p', { class: 'pequeno', role: 'status', id: 'm-msg' });
  const erro = h('p', { class: 'pequeno neg', role: 'alert', id: 'm-erro' });
  const area = h('div', { class: 'campos', id: 'm-acoes' });
  const resumo = h('div', { class: 'cartao' });
  const rotulo = { Agendado: 'Aguardando sua confirmação', Confirmado: 'Confirmado', Solicitado: 'Pedido enviado — o salão vai confirmar', Cancelado: 'Cancelado', Realizado: 'Realizado', Faltou: 'Faltou' };
  const pintar = () => {
    resumo.replaceChildren(h('strong', {}, d.servico), h('p', {}, `${diaSemana(d.data)}, ${fmtData(d.data)} às ${d.hora}`), h('p', { class: 'pill', id: 'm-status' }, rotulo[d.status] || d.status));
    area.replaceChildren();
    const a = d.acoes || {};
    if (a.confirmar) area.append(h('button', { class: 'grande', id: 'm-confirmar', onclick: () => agir('confirmar', {}, 'Presença confirmada. Até lá!') }, 'Confirmar presença'));
    if (d.whatsapp) {
      const cancelarTexto = `Oi! Quero solicitar o cancelamento do meu horário de ${d.servico} em ${fmtData(d.data)} às ${d.hora}. Aguardo a confirmação do salão.`;
      const remarcarTexto = `Oi! Quero solicitar reagendamento do meu horário de ${d.servico} em ${fmtData(d.data)} às ${d.hora}. Gostaria de combinar outro dia e horário.`;
      area.append(h('button', { class: 'sec perigo', id: 'm-solicitar-cancelar', onclick: () => window.open(wa(d.whatsapp, cancelarTexto), '_blank', 'noopener') }, 'Solicitar cancelamento'));
      area.append(h('button', { class: 'sec', id: 'm-solicitar-remarcar', onclick: () => window.open(wa(d.whatsapp, remarcarTexto), '_blank', 'noopener') }, 'Solicitar reagendamento'));
      area.append(h('p', { class: 'muted pequeno' }, 'Esta ação apenas abre o WhatsApp. Seu agendamento continua como está até a equipe confirmar.'));
    }
    if (d.whatsapp) area.append(h('a', { class: 'botao sec', href: wa(d.whatsapp, `Oi! Sobre meu horário de ${d.servico} em ${fmtData(d.data)} às ${d.hora}.`), target: '_blank', rel: 'noopener' }, icone('chat', 18), 'Falar com o salão'));
    if (d.endereco) area.append(h('p', { class: 'muted' }, `Endereço: ${d.endereco}`));
  };
  async function agir(acao, corpo, texto) {
    erro.textContent = '';
    try {
      const r = await buscar(`${base}/${acao}`, corpo);
      Object.assign(d, { status: r.status, data: r.data, hora: r.hora });
      const novo = await buscar(base);
      Object.assign(d, novo);
      msg.textContent = texto;
      pintar();
    } catch (err) { erro.textContent = err.message; }
  }
  function abrirRemarcar() {
    const hoje = hojeISO();
    const dia = h('input', { id: 'm-dia', type: 'date', min: hoje });
    const horas = h('div', { class: 'chips quebra', id: 'm-horas', role: 'group', 'aria-label': 'Horários livres' });
    dia.addEventListener('change', async () => {
      horas.replaceChildren(); erro.textContent = '';
      if (!dia.value) return;
      try {
        const r = await buscar(`${base}/horarios?data=${dia.value}`);
        horas.replaceChildren(...(r.horarios.length
          ? r.horarios.map((x) => h('button', { type: 'button', class: 'chip', onclick: () => { if (confirm(`Remarcar para ${fmtData(dia.value)} às ${x}?`)) agir('remarcar', { data: dia.value, hora: x }, 'Horário remarcado!'); } }, x))
          : [h('p', { class: 'muted' }, 'Sem horários livres nesse dia.')]));
      } catch (err) { erro.textContent = err.message; }
    });
    area.replaceChildren(h('label', {}, 'Novo dia', dia), horas, h('button', { class: 'sec', onclick: pintar }, 'Voltar'));
  }
  pintar();
  return h('div', { class: 'coluna' }, cabecalho(d.salao), h('div', { class: 'ola' }, h('h2', { class: 'titulo-grande' }, 'Seu horário')), resumo,
    d.politica && h('div', { class: 'cartao destaque-suave' }, h('strong', {}, 'Cancelamento e faltas'), h('p', { class: 'muted' }, d.politica)),
    d.pix && d.sinal > 0 && (() => {
      const cod = pixPayload({ chave: d.pix.chave, nome: d.pix.nome, cidade: d.pix.cidade, valor: d.sinal });
      const q = h('div', { class: 'qr-caixa', role: 'img', 'aria-label': 'QR Code do Pix' }); q.innerHTML = qrSvg(cod);
      return h('div', { class: 'cartao', id: 'm-pix' }, h('strong', {}, `Sinal de ${fmtBRL(d.sinal)} por Pix`),
        d.expiraEm && h('p', { class: 'muted pequeno' }, `Pague até ${new Date(d.expiraEm).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}, senão o pedido é cancelado.`),
        q, h('button', { class: 'sec', onclick: () => copiar(cod, 'Pix copia e cola copiado') }, 'Copiar Pix copia e cola'));
    })(),
    msg, erro, area);
}

try {
  if (tipo === 'agendar') {
    const d = await buscar(`/api/publico/salao/${encodeURIComponent(chave)}`);
    document.title = `Agendar · ${d.salao}`;
    raiz.replaceChildren(d.online ? agendar(d, chave) : h('div', { class: 'vazio' }, h('h2', {}, 'Agendamento online indisponível'), h('p', { class: 'muted' }, 'Fale com o salão pelo WhatsApp para marcar seu horário.')), rodapeLegal());
  } else if (tipo === 'm') {
    const d = await buscar(`/api/publico/horario/${encodeURIComponent(chave)}`);
    document.title = `Seu horário · ${d.salao}`;
    raiz.replaceChildren(horario(d, chave), rodapeLegal());
  } else if (tipo === 'r') {
    const d = await buscar(`/api/publico/recibo/${encodeURIComponent(chave)}`);
    document.title = `Recibo · ${d.salao}`;
    raiz.replaceChildren(recibo(d), rodapeLegal());
  } else if (tipo === 'c') {
    const d = await buscar(`/api/publico/cartao/${encodeURIComponent(chave)}`);
    document.title = `Cartão · ${d.salao}`;
    try { localStorage.setItem(`cartao.${d.slug}`, chave); } catch { /* modo privado */ }
    raiz.replaceChildren(cartao(d, chave), rodapeLegal());
  } else if (tipo === 'g') {
    const d = await buscar(`/api/publico/presente/${encodeURIComponent(chave)}`);
    document.title = `Presente · ${d.salao}`;
    raiz.replaceChildren(presente(d), rodapeLegal());
  } else if (tipo === 'entrar') {
    const d = await buscar(`/api/publico/salao/${encodeURIComponent(chave)}`);
    document.title = `Cartão fidelidade · ${d.salao}`;
    raiz.replaceChildren(entrar(d, chave), rodapeLegal());
  } else raiz.replaceChildren(erroTela('Página não encontrada.'));
} catch (e) {
  raiz.replaceChildren(erroTela(e.status === 404 ? 'Não encontramos este link. Peça ao salão que envie de novo.' : e.status === 429 ? 'Muitas tentativas. Espere um minutinho.' : 'Sem conexão. Tente de novo.'));
}

/** Recibo da cliente: serviços, total e forma de pagamento. */
function recibo(d) {
  const linha = (rotulo, valor) => h('li', { class: 'item' }, h('span', { class: 'cresce' }, rotulo), h('strong', {}, valor));
  return h('div', { class: 'coluna', id: 'recibo' },
    h('p', { class: 'muted' }, `Recibo · ${d.salao}`), h('h2', {}, `Obrigada, ${d.nome}!`), h('p', { class: 'muted' }, fmtData(d.data)),
    h('ul', { class: 'lista' }, d.itens.map((i) => linha(i.servico, fmtBRL(i.valor))),
      d.credito > 0 && linha('Crédito usado', `-${fmtBRL(d.credito)}`),
      d.gift > 0 && linha('Gift card', `-${fmtBRL(d.gift)}`),
      d.sinal > 0 && linha('Sinal já pago', `-${fmtBRL(d.sinal)}`),
      linha(d.fiado ? 'Em aberto' : 'Total', fmtBRL(d.total))),
    h('p', {}, d.fiado ? 'Pagamento em aberto (fiado).' : `Forma de pagamento: ${d.pagamento}`),
    d.fidelidade.meta > 0 && h('p', { class: 'cartao destaque-suave', id: 'recibo-fidelidade' }, d.fidelidade.liberado ? `Seu prêmio está liberado: ${d.fidelidade.premio}` : `Cartão fidelidade: ${d.fidelidade.atual} de ${d.fidelidade.meta} visitas`),
    d.whatsapp && h('a', { class: 'botao grande', href: wa(d.whatsapp, 'Oi! Recebi meu recibo e quero marcar um novo horário.'), target: '_blank', rel: 'noopener' }, icone('chat', 18), 'Marcar novo horário'),
    h('button', { class: 'sec', id: 'btn-imprimir', onclick: () => window.print() }, 'Imprimir ou salvar em PDF'));
}

function rodapeLegal() { return h('p', { class: 'rodape-legal' }, h('a', { href: '/privacidade' }, 'Privacidade'), ' · ', h('a', { href: '/termos' }, 'Termos'), ' · ', h('a', { href: '/cookies' }, 'Cookies')); }

/** Direitos da titular (LGPD), direto no cartão dela. */
function privacidadeCliente(d, chave) {
  const corpo = h('div', { class: 'campos' });
  const tela = () => {
    const botoes = [
      d.mensagensAtivas
        ? h('button', { class: 'sec', id: 'btn-parar', onclick: async () => { if (confirm('Parar de receber mensagens do salão?')) { await buscar(`/api/publico/parar/${encodeURIComponent(chave)}`, {}); d.mensagensAtivas = false; tela(); aviso('Pronto. Você não vai mais receber mensagens.'); } } }, 'Parar de receber mensagens')
        : h('p', { class: 'muted pequeno' }, 'Para voltar a receber mensagens, fale diretamente com o salão para registrar sua autorização.'),
      h('p', { class: 'muted pequeno' }, 'Para receber uma cópia dos seus dados, solicite diretamente ao salão. Essa confirmação protege seu histórico, contatos e informações pessoais.'),
      ...['acesso', 'correcao', 'exclusao'].map((tipo) => h('button', { class: 'sec', id: `btn-${tipo}`, onclick: async () => {
        const msg = tipo === 'exclusao' ? 'Pedir ao salão para excluir seus dados? Seu cartão e seus carimbos serão apagados.' : tipo === 'acesso' ? 'Pedir ao salão uma cópia dos seus dados?' : 'Pedir ao salão para corrigir seus dados?';
        if (!confirm(msg)) return;
        try { await buscar(`/api/publico/pedido/${encodeURIComponent(chave)}`, { tipo }); d.pedidos = [...(d.pedidos || []), { tipo, atendido: false }]; tela(); aviso('Pedido enviado ao salão.'); } catch (err) { aviso(err.message); }
      } }, ({ acesso: 'Pedir cópia dos meus dados', exclusao: 'Pedir exclusão dos meus dados', correcao: 'Pedir correção dos dados' })[tipo]),
((tipo) => h('button', { class: 'sec', id: `btn-${tipo}`, onclick: async () => {
        const msg = tipo === 'exclusao' ? 'Pedir ao salão para excluir seus dados? Seu cartão e seus carimbos serão apagados.' : 'Pedir ao salão para corrigir seus dados?';
        if (!confirm(msg)) return;
        try { await buscar(`/api/publico/pedido/${encodeURIComponent(chave)}`, { tipo }); d.pedidos = [...(d.pedidos || []), { tipo, atendido: false }]; tela(); aviso('Pedido enviado ao salão.'); } catch (err) { aviso(err.message); }
      } }, tipo === 'exclusao' ? 'Pedir exclusão dos meus dados' : 'Pedir correção dos dados')),
    ];
    const abertos = (d.pedidos || []).filter((p) => !p.atendido);
    corpo.replaceChildren(
      h('p', { class: 'muted pequeno' }, `Seus dados (nome e WhatsApp) são tratados por ${d.salao}. Você controla o uso deles:`),
      abertos.length > 0 && h('p', { class: 'pequeno' }, `Pedido enviado ao salão: ${abertos.map((p) => ({ exclusao: 'exclusão', correcao: 'correção', acesso: 'acesso' }[p.tipo] || 'outro')).join(', ')}. O salão tem até 15 dias para responder.`),
      h('div', { class: 'acoes' }, botoes));
  };
  tela();
  return h('details', { class: 'cartao' }, h('summary', {}, h('strong', {}, 'Privacidade e meus dados')), corpo);
}
