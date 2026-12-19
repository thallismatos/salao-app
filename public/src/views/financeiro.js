// Gastos, gift cards e retornos.
import { h, formulario, janela, icone, copiar } from '../ui.js';
import * as db from '../db.js';
import { st, app, hoje, statusGift, linkPresente, pendentesRetorno } from '../estado.js';
import { abrirAgendamento } from './agenda.js';
import {
  PAGAMENTOS_GASTO, CATEGORIAS, fmtData, fmtBRL, parseValor, novoId, tokenSeguro, somarDias, linkWhatsApp, mensagemRetorno,
  telefoneWhatsApp,
} from '../domain.js';
import { mesSel, seletorMes } from './mes.js';

/* ---------- gastos ---------- */

function abrirGasto(g) {
  const edicao = !!g;
  formulario({
    titulo: edicao ? 'Editar gasto' : 'Novo gasto',
    campos: [
      { nome: 'data', rotulo: 'Data', tipo: 'data', valor: g?.data || hoje(), obrigatorio: true },
      { nome: 'categoria', rotulo: 'Categoria', tipo: 'select', opcoes: CATEGORIAS, valor: g?.categoria },
      { nome: 'descricao', rotulo: 'Descrição', valor: g?.descricao, obrigatorio: true },
      { nome: 'valor', rotulo: 'Valor (R$)', tipo: 'valor', valor: g ? String(g.valor).replace('.', ',') : '', obrigatorio: true },
      { nome: 'tipo', rotulo: 'Tipo', tipo: 'select', opcoes: ['Variável', 'Fixo'], valor: g?.tipo },
      { nome: 'pagamento', rotulo: 'Pagamento', tipo: 'select', opcoes: PAGAMENTOS_GASTO, valor: g?.pagamento },
      { nome: 'situacao', rotulo: 'Situação', tipo: 'select', opcoes: ['Pago', 'A pagar'], valor: g?.situacao || 'Pago' },
    ],
    aoSalvar: async (v) => {
      const valor = parseValor(v.valor);
      if (Number.isNaN(valor)) throw new Error('Valor inválido');
      await db.salvar('gastos', { ...(g || { id: novoId() }), ...v, valor });
      app.render();
    },
    aoExcluir: edicao ? async () => { await db.apagar('gastos', g.id); app.render(); } : null,
  });
}

export function vGastos() {
  const mes = mesSel();
  const doMes = st.gastos.filter((g) => g.data.startsWith(mes)).sort((a, b) => (a.data < b.data ? 1 : -1));
  const total = doMes.reduce((s, g) => s + g.valor, 0);
  const aPagar = st.gastos.filter((g) => g.situacao === 'A pagar');
  return h('div', {},
    seletorMes(),
    h('div', { class: 'cartao resumo-gastos' },
      h('div', {}, h('span', { class: 'rotulo' }, 'Gastos do mês'), h('strong', { class: 'grande-num' }, fmtBRL(total))),
      aPagar.length > 0 && h('div', {}, h('span', { class: 'rotulo' }, 'A pagar (todos os meses)'), h('strong', { class: 'grande-num neg' }, fmtBRL(aPagar.reduce((s, g) => s + g.valor, 0))))),
    h('div', { class: 'acoes' }, h('button', { onclick: () => abrirGasto() }, icone('mais_', 18), 'Novo gasto')),
    doMes.length ? h('ul', { class: 'lista' }, doMes.map((g) => h('li', { class: 'item' },
      h('div', { class: 'cresce' }, h('strong', {}, g.descricao), h('span', { class: 'sub' }, `${g.categoria} · ${fmtData(g.data)} · ${g.tipo}`)),
      h('div', { class: 'direita' }, h('strong', {}, fmtBRL(g.valor)),
        h('div', { class: 'duplo' },
          h('button', { class: `pilula ${g.situacao === 'Pago' ? 'pago' : 'apagar'}`, title: 'Trocar situação', onclick: async () => { await db.salvar('gastos', { ...g, situacao: g.situacao === 'Pago' ? 'A pagar' : 'Pago' }); app.render(); } }, g.situacao),
          h('button', { class: 'pilula', onclick: () => abrirGasto(g) }, 'Editar')))))) : h('p', { class: 'vazio' }, 'Nenhum gasto neste mês.'));
}

/* ---------- gift cards ---------- */

function abrirPresente() {
  formulario({
    titulo: 'Novo gift card',
    campos: [
      { nome: 'valor', rotulo: 'Valor (R$)', tipo: 'valor', obrigatorio: true },
      { nome: 'para', rotulo: 'Para quem é o presente', obrigatorio: true },
      { nome: 'de', rotulo: 'Quem está presenteando' },
      { nome: 'pagamento', rotulo: 'Como foi pago o gift card', tipo: 'select', opcoes: ['PIX', 'Dinheiro', 'Débito', 'Crédito'], valor: 'PIX' },
      { nome: 'mensagem', rotulo: 'Recado', tipo: 'area', dica: 'Aparece na página do presente.' },
      { nome: 'validade', rotulo: 'Validade', tipo: 'data', valor: somarDias(hoje(), st.regras.validadePresenteDias || 365) },
    ],
    aoSalvar: async (v) => {
      const valor = parseValor(v.valor);
      if (Number.isNaN(valor) || valor <= 0) throw new Error('Informe um valor maior que zero');
      const g = { id: novoId(), codigo: tokenSeguro(6).toUpperCase(), token: tokenSeguro(16), ...v, valor, criadoEm: hoje() };
      await db.salvar('presentes', g);
      app.render();
      verPresente(g);
    },
  });
}

function verPresente(g) {
  const s = statusGift(g);
  const link = linkPresente(g);
  const dlg = janela(`Gift card ${g.codigo}`, h('div', { class: 'coluna' },
    h('p', {}, h('strong', {}, fmtBRL(g.valor)), ` para ${g.para}`, g.de ? ` de ${g.de}` : ''),
    h('p', { class: 'muted pequeno' }, `Saldo ${fmtBRL(s.saldo)} · válido até ${fmtData(g.validade)} · ${s.status}`),
    h('div', { class: 'acoes' },
      h('button', { onclick: async () => { const t = `Você ganhou um presente do ${st.regras.salao}! Veja aqui: ${link}`; if (navigator.share) { try { await navigator.share({ text: t }); } catch { /* cancelado */ } } else copiar(t, 'Mensagem copiada'); } }, icone('compartilhar', 18), 'Compartilhar'),
      h('button', { class: 'sec', onclick: () => copiar(link) }, icone('copiar', 18), 'Copiar link'),
      h('button', { class: 'perigo', onclick: async () => { if (confirm('Excluir este gift card?')) { await db.apagar('presentes', g.id); dlg.close(); app.render(); } } }, 'Excluir'),
      h('button', { class: 'sec', onclick: () => dlg.close() }, 'Fechar'))));
}

export function vPresentes() {
  const todos = st.presentes.map((g) => ({ g, s: statusGift(g) })).sort((a, b) => (a.g.criadoEm < b.g.criadoEm ? 1 : -1));
  const aberto = todos.filter((x) => x.s.utilizavel).reduce((a, x) => a + x.s.saldo, 0);
  return h('div', {},
    h('a', { class: 'voltar', href: '#/mais' }, icone('voltar', 18), 'Mais'),
    h('div', { class: 'cartao resumo-gastos' }, h('div', {}, h('span', { class: 'rotulo' }, 'Em aberto para usar'), h('strong', { class: 'grande-num' }, fmtBRL(aberto)))),
    h('div', { class: 'acoes' }, h('button', { onclick: abrirPresente }, icone('presente', 18), 'Novo gift card')),
    todos.length ? h('ul', { class: 'lista' }, todos.map(({ g, s }) => h('li', {}, h('button', { class: 'item item-botao', onclick: () => verPresente(g) },
      h('div', { class: 'cresce' }, h('strong', {}, `${g.codigo} · ${g.para}`), h('span', { class: 'sub' }, `Válido até ${fmtData(g.validade)}`)),
      h('div', { class: 'direita' }, h('strong', {}, fmtBRL(s.saldo)), h('span', { class: `pilula ${s.status === 'Ativo' ? 'pago' : s.status === 'Usado' ? '' : 'sumida'}` }, s.status))))))
      : h('p', { class: 'vazio' }, 'Nenhum gift card ainda. Venda um para trazer clientes novas.'));
}

/* ---------- retornos ---------- */

function listaRetorno(titulo, itens, mostrarPremio) {
  if (!itens.length) return null;
  return h('div', {}, h('h2', {}, `${titulo} (${itens.length})`),
    h('ul', { class: 'lista' }, itens.map(({ c, s }) => {
      const link = linkWhatsApp(c.telefone, mensagemRetorno(c, s, st.regras));
      const recente = c.avisadaEm && c.avisadaEm >= somarDias(hoje(), -7);
      return h('li', { class: 'item' },
        h('div', { class: 'cresce' }, h('a', { href: `#/cliente/${c.id}` }, h('strong', {}, c.nome)),
          h('span', { class: 'sub' }, mostrarPremio ? `Cartão completo · ${st.regras.premio}` : `${s.dias} dias sem vir · última em ${fmtData(s.ultima)}`),
          recente && h('span', { class: 'sub' }, `Avisada em ${fmtData(c.avisadaEm)}`)),
        h('div', { class: 'duplo' }, h('button', { class: 'sec pequeno', 'data-acao': 'agendar', onclick: () => { const u = s.historico.find((a) => !a.premio) || s.historico[0]; abrirAgendamento({ clienteId: c.id, servico: u?.servico || '', valor: u?.valor || 0 }); } }, icone('agenda', 16), 'Agendar'),
        link ? h('a', { class: `botao pequeno ${recente ? 'sec' : ''}`, href: link, target: '_blank', rel: 'noopener', onclick: () => db.salvar('clientes', { ...c, avisadaEm: hoje() }) }, icone('chat', 16), 'WhatsApp')
          : h('span', { class: 'sub' }, telefoneWhatsApp(c.telefone) ? '' : 'Sem telefone válido')));
    })));
}

export function vRetornos() {
  const { premios, chamar, sumidas } = pendentesRetorno();
  const nada = !premios.length && !chamar.length && !sumidas.length;
  return h('div', {},
    h('a', { class: 'voltar', href: '#/mais' }, icone('voltar', 18), 'Mais'),
    h('p', { class: 'muted' }, `Quem passou de ${st.regras.diasLembrar} dias sem vir aparece aqui. O botão abre o WhatsApp com a mensagem pronta.`),
    nada && h('p', { class: 'vazio' }, 'Ninguém para chamar agora. Bom sinal!'),
    listaRetorno('Prêmio liberado', premios, true),
    listaRetorno('Chamar agora', chamar, false),
    listaRetorno(`Sumidas (${st.regras.diasSumida}+ dias)`, sumidas, false));
}
