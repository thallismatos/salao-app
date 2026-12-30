// Importar contatos (seletor do celular, .vcf, .csv) e juntar clientes duplicadas. Somente a dona.
import { h, janela, aviso, icone } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import { st, app, hoje } from '../estado.js';
import { lerVcf, lerCsvContatos, classificarImportacao, novaClienteImportada, acharDuplicadas, mesclarClientes } from '../contatos.js';
import { fmtData } from '../domain.js';

const ROTULO = { novo: 'Nova', 'novo-sem-telefone': 'Nova (sem WhatsApp)', existe: 'Já cadastrada', repetido: 'Repetida no arquivo', 'sem-nome': 'Sem nome' };

export function abrirImportacao() {
  const area = h('div', { class: 'coluna', id: 'imp-area' });
  let dlg;
  const mostrar = (contatos) => {
    const itens = classificarImportacao(contatos, st.clientes);
    const marcas = itens.map((x) => h('input', { type: 'checkbox', checked: x.estado === 'novo' || x.estado === 'novo-sem-telefone', disabled: !x.estado.startsWith('novo'), 'aria-label': `Importar ${x.nome}` }));
    const botao = h('button', { id: 'imp-ok', onclick: async () => {
      const escolhidos = itens.filter((_, i) => marcas[i].checked);
      if (!escolhidos.length) { aviso('Marque pelo menos um contato.'); return; }
      botao.disabled = true;
      for (const x of escolhidos) { const c = novaClienteImportada(x, hoje()); await db.salvar('clientes', c); st.clientes.push(c); }
      dlg.close(); aviso(`${escolhidos.length} ${escolhidos.length === 1 ? 'cliente importada' : 'clientes importadas'}.`); app.render();
    } }, icone('ok', 18), 'Importar marcadas');
    area.replaceChildren(
      h('p', { class: 'muted pequeno' }, `${itens.filter((x) => x.estado.startsWith('novo')).length} novas de ${itens.length} contatos. Só importe quem é cliente do salão.`),
      h('ul', { class: 'lista', style: 'max-height:40vh;overflow:auto' }, itens.map((x, i) => h('li', {}, h('label', { class: 'check item' }, marcas[i], h('span', { class: 'cresce' }, h('strong', {}, x.nome || '—'), h('span', { class: 'sub' }, `${x.telefone || 'sem telefone'} · ${ROTULO[x.estado]}${x.com ? ` (${x.com})` : ''}`)))))),
      h('div', { class: 'cartao destaque-suave pequeno' }, 'Importadas entram sem autorização de mensagens (LGPD). Elas só recebem lembretes e promoções depois que você marcar "Ela autorizou" na ficha.'),
      botao);
  };
  const arquivo = h('input', { type: 'file', id: 'imp-arquivo', accept: '.vcf,.csv,text/vcard,text/csv,text/plain', onchange: async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (f.size > 2_000_000) { aviso('Arquivo grande demais (máximo 2 MB).'); return; }
    const texto = await f.text();
    const lista = /\.vcf$/i.test(f.name) || /BEGIN:VCARD/i.test(texto) ? lerVcf(texto) : lerCsvContatos(texto);
    if (!lista.length) { aviso('Não encontrei contatos nesse arquivo.'); return; }
    mostrar(lista.slice(0, 1000));
  } });
  const seletor = 'contacts' in navigator && 'ContactsManager' in window
    ? h('button', { class: 'sec', id: 'imp-celular', onclick: async () => {
      try { const r = await navigator.contacts.select(['name', 'tel'], { multiple: true }); if (r.length) mostrar(r.map((x) => ({ nome: x.name?.[0] || '', telefone: x.tel?.[0] || '' }))); } catch { aviso('Não foi possível abrir os contatos.'); }
    } }, 'Escolher contatos do celular') : null;
  area.append(
    h('p', { class: 'muted' }, 'Traga clientes que você já tem na agenda do celular ou em uma planilha.'),
    seletor, h('label', {}, 'Ou escolha um arquivo .vcf (contatos) ou .csv (Nome; Telefone)', arquivo),
    h('p', { class: 'muted pequeno' }, 'Dica: no Google Contatos ou no iPhone, exporte como vCard (.vcf).'));
  dlg = janela('Importar contatos', h('div', { class: 'coluna' }, area, h('button', { class: 'sec', onclick: () => dlg.close() }, 'Fechar')));
}

export function abrirDuplicadas() {
  const grupos = acharDuplicadas(st.clientes);
  let dlg;
  const resumo = (c) => `${c.telefone || 'sem telefone'} · ${st.atendimentos.filter((a) => a.clienteId === c.id).length} atend. · cadastro ${fmtData(c.cadastro)}`;
  const juntar = async (principal, outra) => {
    const r = mesclarClientes(principal, outra, { atendimentos: st.atendimentos, agendamentos: st.agendamentos, fotos: st.fotos, vendas: st.vendas, clientes: st.clientes });
    await db.salvar('clientes', r.cliente);
    for (const a of r.atendimentos) await db.salvar('atendimentos', a);
    for (const a of r.agendamentos) await db.salvar('agendamentos', a);
    for (const f of r.fotos) await db.salvar('fotos', f);
    for (const v of r.vendas) await db.salvar('vendas', v);
    for (const x of r.indicadas) await db.salvar('clientes', x);
    await db.apagar('clientes', r.removerId);
    st.clientes = st.clientes.filter((x) => x.id !== r.removerId).map((x) => (x.id === r.cliente.id ? r.cliente : r.indicadas.find((i) => i.id === x.id) || x));
    for (const [lista, novos] of [[st.atendimentos, r.atendimentos], [st.agendamentos, r.agendamentos], [st.fotos, r.fotos], [st.vendas, r.vendas]]) novos.forEach((n) => { const i = lista.findIndex((x) => x.id === n.id); if (i >= 0) lista[i] = n; });
    aviso('Cadastros juntados.'); dlg.close(); app.render(); abrirDuplicadas();
  };
  dlg = janela('Clientes duplicadas', h('div', { class: 'coluna', id: 'dup-area' },
    grupos.length ? [h('p', { class: 'muted pequeno' }, 'Mesmo telefone ou mesmo nome. Juntar leva histórico, horários e fotos para a cadastro que ficar. Não dá para desfazer.'),
      ...grupos.map((g) => { const [a, b] = g; return h('div', { class: 'cartao' },
        h('p', {}, h('strong', {}, a.nome), h('br'), h('span', { class: 'sub' }, resumo(a))), h('p', {}, h('strong', {}, b.nome), h('br'), h('span', { class: 'sub' }, resumo(b))),
        h('div', { class: 'acoes' },
          h('button', { class: 'sec pequeno btn-manter', onclick: () => { if (confirm(`Manter "${a.nome}" e juntar "${b.nome}" nela?`)) juntar(a, b); } }, `Manter ${a.nome.split(' ')[0]} (1ª)`),
          h('button', { class: 'sec pequeno', onclick: () => { if (confirm(`Manter "${b.nome}" e juntar "${a.nome}" nela?`)) juntar(b, a); } }, `Manter ${b.nome.split(' ')[0]} (2ª)`))); }),
      grupos.some((g) => g.length > 2) && h('p', { class: 'muted pequeno' }, 'Há grupos com mais de duas cadastros: junte duas por vez e abra de novo.')]
      : h('p', { class: 'muted' }, 'Nenhuma cliente duplicada encontrada. 👍'),
    h('button', { class: 'sec', onclick: () => dlg.close() }, 'Fechar')));
}
