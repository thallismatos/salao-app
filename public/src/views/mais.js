import { h, icone, copiar, aviso, formulario, mostrarCodigo } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import * as sync from '../servicos/sincronizacao.js';
import { st, app, hoje, linkEntrada, pendentesRetorno, pedidosPendentes, ehDona } from '../estado.js';
import { REGRAS_PADRAO, MODULOS, moduloAtivo, linkGoogleValido } from '../domain.js';
import { janela } from '../ui.js';
import { qrSvg } from '../qr.js';
import { carregarExemplos } from './exemplos.js';

const entrada = (href, nomeIcone, titulo, sub, selo) => h('li', {}, h('a', { class: 'item', href },
  h('span', { class: 'icone-caixa' }, icone(nomeIcone, 20)),
  h('div', { class: 'cresce' }, h('strong', {}, titulo), h('span', { class: 'sub' }, sub)),
  selo ? h('span', { class: 'selo-inline' }, selo) : icone('seta', 18)));

export function vMais() {
  const { premios, chamar, sumidas } = pendentesRetorno();
  const n = premios.length + chamar.length + sumidas.length;
  return h('div', { class: 'coluna' },
    h('ul', { class: 'lista' },
      entrada('#/retornos', 'sino', 'Retornos', 'Quem chamar no WhatsApp', n || null),
      ehDona() && entrada('#/gastos', 'gastos', 'Gastos', 'Despesas do salão por mês'),
      entrada('#/presentes', 'presente', 'Gift cards', 'Vender e acompanhar presentes'),
      entrada('#/qr-salao', 'qr', 'QR do salão', 'Para as clientes criarem o cartão'),
      ehDona() && entrada('#/config', 'ajustes', 'Ajustes', 'Prêmio, prazos, mensagens, cashback'),
      ehDona() && entrada('#/online', 'agenda', 'Agendamento online', 'Link para a cliente pedir horário'),
      ehDona() && entrada('#/relatorio', 'grafico', 'Relatório do mês', 'Resumo para imprimir ou salvar em PDF'),
      ehDona() && entrada('#/servicos', 'ok', 'Serviços e preços', 'Nome, duração e preço de cada serviço'),
      ehDona() && entrada('#/estoque', 'caixa', 'Estoque e lucro', 'Produtos, ficha técnica e lucro por serviço'),
      ehDona() && entrada('#/equipe', 'clientes', 'Equipe', 'Acessos das funcionárias'),
      ehDona() && entrada('#/privacidade', 'escudo', 'Privacidade e LGPD', 'Pedidos das clientes, consentimento, excluir conta', pedidosPendentes().length || null),
      entrada('#/conta', 'nuvem', ehDona() ? 'Conta e backup' : 'Minha conta', st.conta?.email || '')));
}

export function vQrSalao() {
  const url = linkEntrada();
  const qr = h('div', { class: 'qr-grande' });
  qr.innerHTML = qrSvg(url);
  return h('div', { class: 'coluna' },
    h('a', { class: 'voltar sem-impressao', href: '#/mais' }, icone('voltar', 18), 'Mais'),
    h('div', { class: 'cartaz' },
      h('p', { class: 'cartaz-marca' }, st.regras.salao),
      h('h2', { class: 'titulo-grande' }, 'Crie seu cartão fidelidade'),
      qr,
      h('p', { class: 'cartaz-texto' }, 'Aponte a câmera do celular para o QR.'),
      h('p', { class: 'cartaz-texto' }, `A cada ${st.regras.visitasPremio} visitas: ${st.regras.premio}.`),
      st.regras.cashbackPct > 0 && h('p', { class: 'cartaz-texto' }, `E ainda ganha ${st.regras.cashbackPct}% de volta em cada atendimento.`)),
    h('p', { class: 'muted pequeno sem-impressao' }, 'Imprima e deixe no balcão. A cliente informa nome e WhatsApp uma vez só e já recebe o cartão no celular.'),
    h('div', { class: 'acoes sem-impressao' },
      h('button', { onclick: () => window.print() }, icone('imprimir', 18), 'Imprimir cartaz'),
      h('button', { class: 'sec', onclick: () => copiar(url) }, icone('copiar', 18), 'Copiar link'),
      h('button', { class: 'sec', onclick: async () => { if (navigator.share) { try { await navigator.share({ title: st.regras.salao, url }); } catch { /* cancelado */ } } else copiar(url); } }, icone('compartilhar', 18), 'Compartilhar')),
    h('p', { class: 'muted pequeno sem-impressao' }, url));
}

export function vConfig() {
  const r = st.regras;
  const campo = (id, rotulo, valor, extra = {}) => h('label', {}, rotulo, h('input', { id, type: 'text', value: String(valor ?? ''), autocomplete: 'off', ...extra }));
  const erro = h('p', { class: 'pequeno neg', role: 'alert' });
  const area = (id, rotulo, valor) => h('label', {}, rotulo, h('textarea', { id, rows: 4, value: valor }));
  const form = h('form', {
    class: 'campos',
    onsubmit: async (e) => {
      e.preventDefault();
      const g = (id) => document.getElementById(id).value.trim();
      const n = (id) => Number(g(id).replace(',', '.'));
      const google = g('cfg-google');
      if (google && !linkGoogleValido(google)) { erro.textContent = 'O link de avaliação deve começar com https:// e ser do Google (g.page, maps.app.goo.gl ou google.com).'; return; }
      const novo = {
        ...r, endereco: g('cfg-end').slice(0, 150), linkGoogle: google ? linkGoogleValido(google) : '', salao: g('cfg-salao') || r.salao, whatsapp: g('cfg-whats'), visitasPremio: n('cfg-visitas'), premio: g('cfg-premio') || r.premio,
        diasLembrar: n('cfg-lembrar'), diasSumida: n('cfg-sumida'), meta: n('cfg-meta'), cashbackPct: n('cfg-cashback'),
        bonusIndicacao: n('cfg-bonus'), validadePresenteDias: n('cfg-validade'), mensagem: g('cfg-msg') || r.mensagem, mensagemConfirmacao: g('cfg-conf') || r.mensagemConfirmacao,
        modulos: Object.fromEntries(MODULOS.map(([nome]) => [nome, document.querySelector(`input[name="mod-${nome}"]`).checked])),
        mensagemCancelamento: g('cfg-cancel') || r.mensagemCancelamento, mensagemProximo: g('cfg-prox') || r.mensagemProximo, mensagemObrigada: g('cfg-obrig') || r.mensagemObrigada,
        mensagemVaga: g('cfg-vaga') || r.mensagemVaga, mensagemAvaliacao: g('cfg-aval') || r.mensagemAvaliacao, mensagemLembrete: g('cfg-lemb') || r.mensagemLembrete,
        mimoAniversario: g('cfg-mimo') || r.mimoAniversario, mensagemAniversario: g('cfg-niver') || r.mensagemAniversario,
      };
      const inteiros = [novo.visitasPremio, novo.diasLembrar, novo.diasSumida, novo.validadePresenteDias];
      if (!inteiros.every((x) => Number.isInteger(x) && x > 0) || ![novo.meta, novo.bonusIndicacao].every((x) => x >= 0) || !(novo.cashbackPct >= 0 && novo.cashbackPct <= 100)) { erro.textContent = 'Confira os números: visitas e dias precisam ser inteiros maiores que zero, e o cashback fica entre 0 e 100.'; return; }
      if (novo.diasSumida <= novo.diasLembrar) { erro.textContent = 'O prazo de "sumida" precisa ser maior que o de lembrar.'; return; }
      erro.textContent = '';
      await db.salvar('config', novo);
      aviso('Ajustes salvos');
      app.render();
    },
  },
  h('h3', {}, 'Seu salão'),
  campo('cfg-salao', 'Nome do salão', r.salao),
  campo('cfg-end', 'Endereço do salão (aparece na página de agendamento e em {endereco})', r.endereco, { placeholder: 'Rua, número, bairro, cidade' }),
  campo('cfg-google', 'Link para avaliar no Google (enviado a quem dá nota 4 ou 5)', r.linkGoogle, { inputmode: 'url', placeholder: 'https://g.page/r/...' }),
  campo('cfg-whats', 'WhatsApp do salão (a cliente fala com você por ele)', r.whatsapp, { inputmode: 'tel', placeholder: '(11) 90000-0000' }),
  h('h3', {}, 'Fidelidade'),
  h('div', { class: 'duas' }, campo('cfg-visitas', 'Visitas para o prêmio', r.visitasPremio, { inputmode: 'numeric' }), campo('cfg-premio', 'Prêmio', r.premio)),
  h('div', { class: 'duas' }, campo('cfg-lembrar', 'Dias para lembrar', r.diasLembrar, { inputmode: 'numeric' }), campo('cfg-sumida', 'Dias para sumida', r.diasSumida, { inputmode: 'numeric' })),
  h('h3', {}, 'Cashback e indicação'),
  h('div', { class: 'duas' }, campo('cfg-cashback', 'Cashback (%)', r.cashbackPct, { inputmode: 'decimal' }), campo('cfg-bonus', 'Bônus por indicação (R$)', r.bonusIndicacao, { inputmode: 'decimal' })),
  h('p', { class: 'muted pequeno' }, 'O bônus vai para quem indicou assim que a amiga faz o primeiro atendimento. O crédito é usado como desconto na próxima visita.'),
  h('h3', {}, 'Financeiro'),
  h('div', { class: 'duas' }, campo('cfg-meta', 'Meta do mês (R$)', r.meta, { inputmode: 'decimal' }), campo('cfg-validade', 'Validade do gift card (dias)', r.validadePresenteDias, { inputmode: 'numeric' })),
  h('h3', {}, 'Funções do app'),
  h('p', { class: 'muted pequeno' }, 'Desligue o que você não usa para o menu e as telas ficarem mais simples. Os dados continuam guardados se você ligar de novo.'),
  h('div', { class: 'coluna', id: 'funcoes' }, MODULOS.map(([nome, rotulo, desc]) => h('label', { class: 'check' },
    h('input', { type: 'checkbox', name: `mod-${nome}`, checked: moduloAtivo(r, nome) }), h('span', {}, h('strong', {}, rotulo), h('small', { class: 'sub' }, ` ${desc}`))))),
  h('h3', {}, 'Mensagens de WhatsApp'),
  area('cfg-msg', 'Retorno (use {nome} {salao} {dias} {premio})', r.mensagem),
  area('cfg-conf', 'Confirmação de horário (use {nome} {salao} {servico} {quando})', r.mensagemConfirmacao),
  area('cfg-niver', 'Aniversário (use {nome} {salao} {mimo})', r.mensagemAniversario || REGRAS_PADRAO.mensagemAniversario),
  area('cfg-lemb', 'Lembrete do dia (use {nome} {salao} {quando})', r.mensagemLembrete || REGRAS_PADRAO.mensagemLembrete),
  area('cfg-cancel', 'Aviso de cancelamento (use {nome} {salao} {quando})', r.mensagemCancelamento || REGRAS_PADRAO.mensagemCancelamento),
  area('cfg-prox', 'Convite para o próximo horário (use {nome} {salao} {link})', r.mensagemProximo || REGRAS_PADRAO.mensagemProximo),
  area('cfg-obrig', 'Agradecimento pela avaliação (use {nome} {salao})', r.mensagemObrigada || REGRAS_PADRAO.mensagemObrigada),
  area('cfg-vaga', 'Horário vago para lista de espera (use {nome} {salao} {quando})', r.mensagemVaga || REGRAS_PADRAO.mensagemVaga),
  area('cfg-aval', 'Pedido de avaliação (use {nome} {salao})', r.mensagemAvaliacao || REGRAS_PADRAO.mensagemAvaliacao),
  campo('cfg-mimo', 'Mimo de aniversário', r.mimoAniversario || REGRAS_PADRAO.mimoAniversario),
  erro, h('button', { type: 'submit' }, 'Salvar ajustes'));
  return h('div', { class: 'coluna' }, h('a', { class: 'voltar', href: '#/mais' }, icone('voltar', 18), 'Mais'), form);
}

function baixar(nome, texto) {
  const a = h('a', { href: URL.createObjectURL(new Blob([texto], { type: 'application/json' })), download: nome });
  document.body.append(a);
  a.click();
  a.remove();
}

const TEXTO_SYNC = { ok: 'Tudo sincronizado com a nuvem.', sincronizando: 'Sincronizando…', offline: 'Sem internet. O que você fizer fica salvo aqui e sobe depois.', erro: 'Não consegui sincronizar agora. Vou tentar de novo.', recusado: 'Algumas alterações não foram aceitas. O restante foi sincronizado.', parado: '' };

function abrirTrocaSenha() {
  formulario({
    titulo: 'Trocar senha',
    campos: [
      { nome: 'atual', rotulo: 'Senha atual', tipo: 'senha', obrigatorio: true },
      { nome: 'nova', rotulo: 'Nova senha (mínimo 8 caracteres)', tipo: 'senha', obrigatorio: true },
    ],
    aoSalvar: async (v) => {
      await sync.trocarSenha(v.atual, v.nova); aviso('Senha trocada. Os outros aparelhos foram desconectados.');
    },
  });
}

function abrirNovoCodigo() {
  formulario({
    titulo: 'Novo código de recuperação',
    campos: [{ nome: 'senha', rotulo: 'Confirme sua senha', tipo: 'senha', obrigatorio: true }],
    aoSalvar: async (v) => {
      const c = await sync.novoCodigo(v.senha); setTimeout(() => mostrarCodigo(c, 'Seu novo código'), 50);
    },
  });
}

function ativar2fa() {
  formulario({
    titulo: 'Verificação em dois fatores',
    rotulo: 'Continuar',
    campos: [{ nome: 'senha', rotulo: 'Confirme sua senha', tipo: 'senha', obrigatorio: true }],
    aoSalvar: async (v) => {
      const { segredo, uri } = await sync.doisFatoresIniciar(v.senha);
      setTimeout(() => passo2fa(segredo, uri), 50);
    },
  });
}

function passo2fa(segredo, uri) {
  const qr = h('div', { class: 'qr-grande' });
  qr.innerHTML = qrSvg(uri);
  const codigo = h('input', { id: 'codigo-2fa', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', placeholder: '000000', maxlength: 7 });
  const erro = h('p', { class: 'pequeno neg', role: 'alert' });
  const dlg = janela('Escaneie com o app autenticador', h('div', { class: 'campos' },
    h('p', { class: 'muted' }, 'Abra o Google Authenticator, Authy ou 1Password, adicione uma conta e escaneie o QR. Se não conseguir, digite a chave abaixo.'),
    qr, h('div', { class: 'codigo-recuperacao', id: 'segredo-2fa' }, segredo.match(/.{1,4}/g).join(' ')),
    h('label', {}, 'Código de 6 dígitos que o app mostra', codigo), erro,
    h('div', { class: 'acoes' },
      h('button', { id: 'btn-confirmar-2fa', onclick: async () => {
        try {
          const reservas = await sync.doisFatoresAtivar(codigo.value);
          st.conta = await sync.atualizarConta();
          dlg.close();
          setTimeout(() => { mostrarCodigo(reservas.join('\n'), 'Códigos de reserva', 'Cada código entra uma única vez, se você perder o celular. Guarde em lugar seguro, separado do celular. Eles não aparecem de novo.'); app.render(); }, 50);
        } catch (e) { erro.textContent = e.message; }
      } }, 'Ativar'),
      h('button', { class: 'sec', onclick: () => dlg.close() }, 'Cancelar'))));
}

function desativar2fa() {
  formulario({
    titulo: 'Desativar verificação em dois fatores',
    rotulo: 'Desativar',
    campos: [
      { nome: 'senha', rotulo: 'Sua senha', tipo: 'senha', obrigatorio: true },
      { nome: 'codigo', rotulo: 'Código do app ou código de reserva', obrigatorio: true },
    ],
    aoSalvar: async (v) => { await sync.doisFatoresDesativar(v.senha, v.codigo); st.conta = await sync.atualizarConta(); aviso('Verificação em dois fatores desativada'); app.render(); },
  });
}

export function vConta() {
  const status = h('p', { class: 'muted' }, TEXTO_SYNC[sync.estadoSync()]);
  const off = sync.aoMudarEstado((e) => { if (!status.isConnected) { off(); return; } status.textContent = TEXTO_SYNC[e]; });
  const arquivo = h('input', {
    type: 'file', accept: 'application/json,.json', hidden: true,
    onchange: async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const dados = JSON.parse(await f.text());
        if (!confirm('O backup será somado aos dados atuais (registros com o mesmo código são substituídos). Continuar?')) return;
        await db.importarTudo(dados);
        aviso('Backup restaurado');
        app.render();
      } catch (err) { aviso(err.message || 'Não consegui ler esse arquivo'); }
    },
  });
  return h('div', { class: 'coluna' },
    h('a', { class: 'voltar', href: '#/mais' }, icone('voltar', 18), 'Mais'),
    h('div', { class: 'cartao' }, h('h3', {}, st.conta.salao), h('p', { class: 'muted' }, st.conta.email), status,
      h('div', { class: 'acoes' }, h('button', { onclick: () => sync.sincronizar() }, icone('nuvem', 18), 'Sincronizar agora'))),
    h('h2', {}, 'Segurança'),
    h('div', { class: 'acoes' },
      h('button', { class: 'sec', id: 'btn-senha', onclick: abrirTrocaSenha }, 'Trocar senha'),
      ehDona() && h('button', { class: 'sec', id: 'btn-2fa', onclick: st.conta?.doisFatores ? desativar2fa : ativar2fa }, st.conta?.doisFatores ? 'Desativar verificação em dois fatores' : 'Ativar verificação em dois fatores'),
      ehDona() && h('button', { class: 'sec', id: 'btn-codigo', onclick: abrirNovoCodigo }, 'Gerar novo código de recuperação'),
      h('button', { class: 'sec', id: 'btn-aparelhos', onclick: abrirAparelhos }, 'Aparelhos conectados'),
      h('button', { class: 'sec', id: 'btn-todos', onclick: async () => { if (confirm('Todos os outros aparelhos vão precisar entrar de novo. Continuar?')) { try { await sync.sairDeTodos(); aviso('Os outros aparelhos foram desconectados'); } catch (err) { aviso(err.message); } } } }, 'Sair dos outros aparelhos')),
    ...(ehDona() ? [h('h2', {}, 'Backup em arquivo'),
    h('p', { class: 'muted pequeno' }, 'Seus dados já ficam na nuvem. O arquivo é uma cópia extra, que você guarda onde quiser.'),
    h('div', { class: 'acoes' },
      h('button', { class: 'sec', onclick: async () => baixar(`backup-salao-${hoje()}.json`, JSON.stringify(await db.exportarTudo(), null, 2)) }, 'Exportar backup'),
      h('button', { class: 'sec', onclick: () => arquivo.click() }, 'Restaurar backup'), arquivo),
    h('h2', {}, 'Testar'),
    h('div', { class: 'acoes' }, h('button', { class: 'sec', onclick: async () => { await carregarExemplos(); app.render(); } }, 'Carregar clientes de exemplo'))] : []),
    h('h2', {}, 'Sair'),
    h('div', { class: 'acoes' },
      h('button', { class: 'sec', onclick: () => sync.encerrarSessao() }, icone('sair', 18), 'Sair da conta'),
      h('button', { class: 'perigo', onclick: async () => { if (confirm('Isso apaga os dados guardados neste aparelho. Eles continuam na nuvem. Continuar?')) { const restantes = await sync.sairELimpar(); if (restantes) alert(`Não apaguei nada: ${restantes} alteração(ões) ainda não foram enviadas. Conecte à internet, espere aparecer "Sincronizado" e tente de novo.`); } } }, 'Sair e limpar este aparelho')));
}

async function abrirAparelhos() {
  let lista;
  try { lista = (await sync.listarAparelhos()).aparelhos; } catch (err) { aviso(err.message); return; }
  const dlg = h('dialog', { class: 'dialogo', id: 'dlg-aparelhos', 'aria-label': 'Aparelhos conectados' });
  const quando = (t) => (t ? new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
  const desenhar = (itens) => {
    dlg.replaceChildren(
      h('h2', {}, 'Aparelhos conectados'),
      h('p', { class: 'muted pequeno' }, 'Não reconhece algum? Desconecte; ele precisará entrar de novo com a senha.'),
      h('ul', { class: 'lista' }, itens.map((a) => h('li', { class: 'item' },
        h('div', { class: 'cresce' }, h('strong', {}, a.aparelho, a.atual ? ' (este aparelho)' : ''), h('span', { class: 'sub' }, `Entrou em ${quando(a.criada)} · último uso ${quando(a.ultimoUso)}`)),
        a.atual ? null : h('button', { class: 'perigo pequeno', onclick: async () => {
          try { await sync.desconectarAparelho(a.id); desenhar(itens.filter((x) => x.id !== a.id)); aviso('Aparelho desconectado'); } catch (err) { aviso(err.message); }
        } }, 'Desconectar')))),
      h('div', { class: 'acoes' }, h('button', { class: 'sec', onclick: () => dlg.close() }, 'Fechar')));
  };
  desenhar(lista);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}
