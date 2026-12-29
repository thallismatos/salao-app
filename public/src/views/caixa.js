// A receber (fiado) e fechamento do caixa do dia — somente a dona.
import { h, icone, aviso, copiar, janela, formulario } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import { st, app, hoje , ehDona } from '../estado.js';
import { FORMAS_RECEBER, aReceber, totalAReceber, valorLiquido, caixaDoDia, fmtBRL, fmtData, parseValor, diasEntre, linkWhatsApp, aceitaMensagens, motivoSemMensagem, fluxoDeCaixa, taxaFaltaRecente, novoId } from '../domain.js';

let dia = null;

function receber(a) {
  const c = st.clientes.find((x) => x.id === a.clienteId);
  let dlg;
  const forma = h('select', { id: 'rec-forma' }, FORMAS_RECEBER.map((f) => h('option', { value: f }, f)));
  const recebidos = st.recebimentos.filter((r) => r.atendimentoId === a.id);
  const recebido = recebidos.reduce((s, r) => s + r.valor, 0);
  const ids = new Set(recebidos.map((r) => r.id));
  const estornado = st.estornos.filter((e) => ids.has(e.recebimentoId)).reduce((s, e) => s + e.valor, 0);
  const valor = Math.max(0, valorLiquido(a) - recebido + estornado);
  dlg = janela(`Receber de ${c?.nome || 'cliente'}`, h('div', { class: 'coluna' },
    h('p', { class: 'muted' }, `${a.servico} · ${fmtData(a.data)} · saldo ${fmtBRL(valor)}`),
    h('label', {}, 'Recebido por', forma),
    h('div', { class: 'acoes' },
      h('button', { id: 'rec-ok', onclick: async () => {
        if (!(valor > 0)) { aviso('Este atendimento não tem saldo em aberto.'); return; }
        const registro = {
          id: `rec-atendimento-${a.id}-${hoje()}`,
          atendimentoId: a.id,
          valor,
          metodo: forma.value,
          data: hoje(),
          recebidoEm: Date.now(),
          origem: 'caixa',
        };
        const salvo = await db.salvar('recebimentos', registro);
        st.recebimentos.push(salvo);
        dlg.close(); aviso('Recebimento registrado.'); app.render();
      } }, icone('ok', 18), 'Marcar como recebido'),
      h('button', { class: 'sec', onclick: () => dlg.close() }, 'Cancelar'))));
}

function estornar(r) {
  const estornado = st.estornos.filter((e) => e.recebimentoId === r.id).reduce((s, e) => s + (Number(e.valor) || 0), 0);
  const saldo = Math.max(0, arredondar(r.valor - estornado));
  if (!(saldo > 0)) { aviso('Este recebimento já foi estornado por completo.'); return; }
  formulario({
    titulo: 'Estornar recebimento',
    campos: [
      { nome: 'valor', rotulo: `Valor a estornar (saldo ${fmtBRL(saldo)})`, tipo: 'valor', valor: String(saldo).replace('.', ','), obrigatorio: true },
      { nome: 'motivo', rotulo: 'Motivo', obrigatorio: true },
    ],
    aoSalvar: async (v) => {
      const valor = parseValor(v.valor);
      if (Number.isNaN(valor) || valor <= 0) throw new Error('Informe o valor do estorno.');
      if (valor > saldo) throw new Error(`O estorno não pode passar de ${fmtBRL(saldo)}.`);
      const motivo = String(v.motivo || '').trim();
      if (motivo.length < 3) throw new Error('Informe o motivo do estorno.');
      const registro = {
        id: `est-rec-${r.id}-${novoId()}-${Math.round(valor * 100)}`,
        recebimentoId: r.id,
        atendimentoId: r.atendimentoId,
        agendamentoId: r.agendamentoId,
        valor,
        metodo: r.metodo || r.forma || 'PIX',
        data: hoje(),
        motivo,
        responsavel: st.conta?.nome || st.conta?.email || 'Dona',
        criadoEm: Date.now(),
      };
      const salvo = await db.salvar('estornos', registro);
      st.estornos.push(salvo);
      aviso('Estorno registrado.');
      app.render();
    },
  });
}

const arredondar = (v) => Math.round((Number(v) || 0) * 100) / 100;

export function resumoTexto(cx) {
  const linhas = [`Caixa de ${fmtData(cx.data)} (${st.regras.salao})`, ...Object.entries(cx.entradas).map(([f, v]) => `${f}: ${fmtBRL(v)}`), `Entradas: ${fmtBRL(cx.total)}`];
  if (cx.totalSaidas) linhas.push(`Saídas: ${fmtBRL(cx.totalSaidas)}`, `Saldo: ${fmtBRL(cx.saldo)}`);
  if (cx.fiadoDoDia) linhas.push(`Ficou no fiado: ${fmtBRL(cx.fiadoDoDia)}`);
  if (cx.restanteSemForma) linhas.push(`Restante sem forma de pagamento informada: ${fmtBRL(cx.restanteSemForma)}`);
  return linhas.join('\n');
}

export function vCaixa() {
  const d = dia || hoje();
  const cx = caixaDoDia(d, st.atendimentos, st.gastos, st.agendamentos, st.vendas, st.presentes, st.recebimentos, st.estornos);
  const lista = aReceber(st.atendimentos, st.recebimentos, st.estornos);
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
    h('section', { class: 'cartao', id: 'a-receber' }, h('h2', {}, `A receber (fiado): ${fmtBRL(totalAReceber(st.atendimentos, st.recebimentos, st.estornos))}`),
      lista.length ? h('ul', { class: 'lista' }, lista.map((a) => {
        const c = st.clientes.find((x) => x.id === a.clienteId);
        const dias = diasEntre(a.data, hoje());
        const cobrar = c?.telefone && aceitaMensagens(c) ? linkWhatsApp(c.telefone, `Oi, ${c.nome.split(' ')[0]}! Tudo bem? Passando para lembrar do valor de ${fmtBRL(valorLiquido(a))} do atendimento de ${fmtData(a.data)} (${a.servico}). Quando puder, me avisa. Obrigada!`) : null;
        return h('li', {}, h('div', { class: 'item' }, h('div', { class: 'cresce' }, h('strong', {}, c?.nome || 'Cliente removida'), h('span', { class: `sub ${dias > 7 ? 'neg' : ''}` }, `${a.servico} · ${fmtData(a.data)} · há ${dias} ${dias === 1 ? 'dia' : 'dias'}`), c && !aceitaMensagens(c) && h('span', { class: 'sub' }, motivoSemMensagem(c))),
          h('strong', {}, fmtBRL(valorLiquido(a))),
          cobrar && h('a', { class: 'botao sec pequeno', href: cobrar, target: '_blank', rel: 'noopener', 'aria-label': 'Lembrar pelo WhatsApp' }, icone('chat', 16)),
          h('button', { class: 'pequeno btn-receber', onclick: () => receber(a) }, 'Recebi')));
      })) : h('p', { class: 'muted' }, 'Ninguém devendo. Para vender no fiado, escolha "Fiado" no pagamento ao registrar o atendimento.')),
    ehDona() && st.recebimentos.length > 0 && h('section', { class: 'cartao', id: 'recebimentos-recentes' }, h('h2', {}, 'Recebimentos registrados'),
      h('ul', { class: 'lista' }, st.recebimentos.slice().sort((a, b) => (b.data || '').localeCompare(a.data || '')).slice(0, 20).map((r) => {
        const estornado = st.estornos.filter((e) => e.recebimentoId === r.id).reduce((s, e) => s + (Number(e.valor) || 0), 0);
        const saldo = Math.max(0, arredondar((Number(r.valor) || 0) - estornado));
        return h('li', { class: 'item' },
          h('div', { class: 'cresce' }, h('strong', {}, fmtBRL(r.valor)), h('span', { class: 'sub' }, `${r.metodo || r.forma || 'Método'} · ${fmtData(r.data)}${estornado > 0 ? ` · estornado ${fmtBRL(estornado)}` : ''}`)),
          saldo > 0 && h('button', { class: 'sec pequeno', onclick: () => estornar(r) }, 'Estornar'));
      }))));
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
