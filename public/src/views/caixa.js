// A receber (fiado) e fechamento do caixa do dia — somente a dona.
import { h, icone, aviso, copiar, janela } from '../ui.js';
import * as db from '../db.js';
import { st, app, hoje , ehDona } from '../estado.js';
import { FORMAS_RECEBER, aReceber, totalAReceber, valorLiquido, caixaDoDia, fmtBRL, fmtData, parseValor, diasEntre, linkWhatsApp, aceitaMensagens, motivoSemMensagem , fluxoDeCaixa, taxaFaltaRecente } from '../domain.js';

let dia = null;

function receber(a) {
  const c = st.clientes.find((x) => x.id === a.clienteId);
  let dlg;
  const forma = h('select', { id: 'rec-forma' }, FORMAS_RECEBER.map((f) => h('option', { value: f }, f)));
  dlg = janela(`Receber de ${c?.nome || 'cliente'}`, h('div', { class: 'coluna' },
    h('p', { class: 'muted' }, `${a.servico} · ${fmtData(a.data)} · ${fmtBRL(valorLiquido(a))}`),
    h('label', {}, 'Recebido por', forma),
    h('div', { class: 'acoes' },
      h('button', { id: 'rec-ok', onclick: async () => {
        const novo = { ...a, recebidoEm: hoje(), recebidoForma: forma.value };
        await db.salvar('atendimentos', novo);
        const i = st.atendimentos.findIndex((x) => x.id === a.id); if (i >= 0) st.atendimentos[i] = novo;
        dlg.close(); aviso('Recebimento registrado.'); app.render();
      } }, icone('ok', 18), 'Marcar como recebido'),
      h('button', { class: 'sec', onclick: () => dlg.close() }, 'Cancelar'))));
}

export function resumoTexto(cx) {
  const linhas = [`Caixa de ${fmtData(cx.data)} (${st.regras.salao})`, ...Object.entries(cx.entradas).map(([f, v]) => `${f}: ${fmtBRL(v)}`), `Entradas: ${fmtBRL(cx.total)}`];
  if (cx.totalSaidas) linhas.push(`Saídas: ${fmtBRL(cx.totalSaidas)}`, `Saldo: ${fmtBRL(cx.saldo)}`);
  if (cx.fiadoDoDia) linhas.push(`Ficou no fiado: ${fmtBRL(cx.fiadoDoDia)}`);
  if (cx.restanteSemForma) linhas.push(`Restante sem forma de pagamento informada: ${fmtBRL(cx.restanteSemForma)}`);
  return linhas.join('\n');
}

export function vCaixa() {
  const d = dia || hoje();
  const cx = caixaDoDia(d, st.atendimentos, st.gastos, st.agendamentos, st.vendas, st.presentes);
  const lista = aReceber(st.atendimentos);
  const contado = h('input', { id: 'cx-contado', type: 'text', inputmode: 'decimal', placeholder: '0,00', autocomplete: 'off' });
  const diff = h('p', { class: 'pequeno', id: 'cx-diff', role: 'status' });
  contado.addEventListener('input', () => {
    if (!contado.value.trim()) { diff.textContent = ''; return; }
    const v = parseValor(contado.value);
    if (Number.isNaN(v)) { diff.textContent = 'Número inválido.'; return; }
    const dif = Math.round((v - cx.dinheiroEsperado) * 100) / 100;
    diff.textContent = dif === 0 ? 'Caixa batendo certinho ✓' : dif > 0 ? `Sobrando ${fmtBRL(dif)}` : `Faltando ${fmtBRL(-dif)}`;
    diff.className = `pequeno ${dif === 0 ? 'pos' : 'neg'}`;
  });
  const dataIn = h('input', { type: 'date', id: 'cx-data', value: d, max: hoje(), onchange: (e) => { dia = e.target.value || null; app.render(); } });
  return h('div', { class: 'coluna' },
    h('section', { class: 'cartao' }, h('h2', {}, 'Fechamento do caixa'), h('label', {}, 'Dia', dataIn),
      Object.keys(cx.entradas).length ? h('ul', { class: 'lista' }, Object.entries(cx.entradas).map(([f, v]) => h('li', {}, h('div', { class: 'item' }, h('div', { class: 'cresce' }, h('strong', {}, f)), h('strong', {}, fmtBRL(v)))))) : h('p', { class: 'muted' }, 'Nenhuma entrada neste dia.'),
      h('p', {}, h('strong', {}, `Entradas: ${fmtBRL(cx.total)}`), cx.totalSaidas > 0 && ` · Saídas: ${fmtBRL(cx.totalSaidas)} · Saldo: ${fmtBRL(cx.saldo)}`),
      cx.fiadoDoDia > 0 && h('p', { class: 'muted pequeno' }, `Ficou no fiado hoje: ${fmtBRL(cx.fiadoDoDia)} (não entrou no caixa).`),
      cx.semEntrada > 0 && h('p', { class: 'muted pequeno' }, `Pago antes com gift card ou pacote: ${fmtBRL(cx.semEntrada)} (não entra no caixa do dia).`),
      cx.restanteSemForma > 0 && h('p', { class: 'cartao item-alerta', id: 'cx-sem-forma' }, `Falta informar como foi pago o restante de atendimentos com gift card: ${fmtBRL(cx.restanteSemForma)}. Abra o atendimento e escolha a forma de pagamento.`),
      h('label', {}, `Dinheiro contado na gaveta (esperado: ${fmtBRL(cx.dinheiroEsperado)})`, contado), diff,
      h('button', { class: 'sec', id: 'cx-copiar', onclick: () => copiar(resumoTexto(cx), 'Resumo copiado') }, icone('chat', 16), 'Copiar resumo')),
    ehDona() && blocoFluxo(),
    h('section', { class: 'cartao', id: 'a-receber' }, h('h2', {}, `A receber (fiado): ${fmtBRL(totalAReceber(st.atendimentos))}`),
      lista.length ? h('ul', { class: 'lista' }, lista.map((a) => {
        const c = st.clientes.find((x) => x.id === a.clienteId);
        const dias = diasEntre(a.data, hoje());
        const cobrar = c?.telefone && aceitaMensagens(c) ? linkWhatsApp(c.telefone, `Oi, ${c.nome.split(' ')[0]}! Tudo bem? Passando para lembrar do valor de ${fmtBRL(valorLiquido(a))} do atendimento de ${fmtData(a.data)} (${a.servico}). Quando puder, me avisa. Obrigada!`) : null;
        return h('li', {}, h('div', { class: 'item' }, h('div', { class: 'cresce' }, h('strong', {}, c?.nome || 'Cliente removida'), h('span', { class: `sub ${dias > 7 ? 'neg' : ''}` }, `${a.servico} · ${fmtData(a.data)} · há ${dias} ${dias === 1 ? 'dia' : 'dias'}`), c && !aceitaMensagens(c) && h('span', { class: 'sub' }, motivoSemMensagem(c))),
          h('strong', {}, fmtBRL(valorLiquido(a))),
          cobrar && h('a', { class: 'botao sec pequeno', href: cobrar, target: '_blank', rel: 'noopener', 'aria-label': 'Lembrar pelo WhatsApp' }, icone('chat', 16)),
          h('button', { class: 'pequeno btn-receber', onclick: () => receber(a) }, 'Recebi')));
      })) : h('p', { class: 'muted' }, 'Ninguém devendo. Para vender no fiado, escolha "Fiado" no pagamento ao registrar o atendimento.')));
}

function blocoFluxo() {
  const f = fluxoDeCaixa(hoje(), { atendimentos: st.atendimentos, agendamentos: st.agendamentos, gastos: st.gastos, fixas: st.regras.fixas || [], taxaFalta: taxaFaltaRecente(st.agendamentos, hoje()) });
  const t = f.totais;
  return h('section', { class: 'cartao', id: 'fluxo-caixa' }, h('h2', {}, 'Próximas 4 semanas'),
    h('p', { class: 'muted pequeno' }, 'Previsão: horários agendados (já descontando faltas e sinais recebidos) contra contas a pagar e despesas fixas.'),
    h('div', { class: 'tabela-rolavel' }, h('table', { class: 'tabela' },
      h('thead', {}, h('tr', {}, ['Semana', 'Entra', 'Sai', 'Saldo'].map((x) => h('th', { scope: 'col' }, x)))),
      h('tbody', {}, f.semanas.map((b) => h('tr', {}, h('td', {}, `${fmtData(b.ini).slice(0, 5)} a ${fmtData(b.fim).slice(0, 5)}`), h('td', {}, fmtBRL(b.entradas)), h('td', {}, fmtBRL(b.saidas)), h('td', { class: b.saldo < 0 ? 'neg' : '' }, fmtBRL(b.saldo))))),
      h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'Total'), h('td', {}, fmtBRL(t.entradas)), h('td', {}, fmtBRL(t.saidas)), h('td', { class: t.saldo < 0 ? 'neg' : '' }, fmtBRL(t.saldo)))))),
    f.atrasadas > 0 && h('p', { class: 'pequeno neg' }, `Já estão atrasadas ${fmtBRL(f.atrasadas)} em contas (entram na 1ª semana).`),
    f.fiado > 0 && h('p', { class: 'pequeno' }, `Fiado em aberto: ${fmtBRL(f.fiado)}. Se receber tudo, o saldo vai a ${fmtBRL(t.saldoComFiado)}.`));
}
