import { h, icone, aviso, formulario } from '../ui.js';
import * as db from '../servicos/persistencia.js';
import * as sync from '../servicos/sincronizacao.js';
import { st, pedidosPendentes } from '../estado.js';
import { aceitaMensagens, somarDias } from '../domain.js';
import { pedidoTitular } from './clientes.js';

const ROTULO_EVENTO = {
  conta_criada: 'Conta criada', login: 'Entrada na conta', login_falhou: 'Tentativa de entrada com senha errada', senha_trocada: 'Senha trocada',
  senha_recuperada: 'Senha redefinida com o código de recuperação', sair_de_todos: 'Todos os outros aparelhos desconectados', codigo_recuperacao_novo: 'Novo código de recuperação gerado',
  '2fa_ativado': 'Verificação em dois fatores ativada', '2fa_desativado': 'Verificação em dois fatores desativada', login_2fa_falhou: 'Código de dois fatores incorreto na entrada', login_funcionaria: 'Entrada de funcionária', equipe_criada: 'Funcionária adicionada', equipe_desativada: 'Acesso de funcionária desativado', equipe_reativada: 'Acesso de funcionária reativado', equipe_removida: 'Funcionária removida', equipe_senha_redefinida: 'Senha de funcionária redefinida', equipe_acao: 'Ação da equipe', clientes_excluidos: 'Clientes excluídos',
  termos_aceitos: 'Termos e Política de Privacidade aceitos', titular_parou_mensagens: 'Uma cliente pediu para parar de receber mensagens', titular_voltou_a_receber: 'Uma cliente voltou a aceitar mensagens',
  titular_pediu_acesso: 'Uma cliente pediu acesso aos dados', titular_pediu_correcao: 'Uma cliente pediu correção de dados', titular_pediu_exclusao: 'Uma cliente pediu exclusão dos dados', titular_pediu_outro: 'Uma cliente enviou um pedido',
};

function inativas() {
  const corte = somarDias(new Date().toLocaleDateString('sv-SE'), -730);
  return st.clientes.filter((c) => {
    const ult = st.atendimentos.filter((a) => a.clienteId === c.id).map((a) => a.data).sort().at(-1) || c.cadastro || '';
    return ult && ult < corte;
  });
}

export function vPrivacidade() {
  const pedidos = pedidosPendentes();
  const com = st.clientes.filter(aceitaMensagens).length;
  const pararam = st.clientes.filter((c) => c.consentimento?.revogadoEm).length;
  const sem = st.clientes.length - com - pararam;
  const velhas = inativas();
  const atividade = h('ul', { class: 'lista' }, h('li', { class: 'muted pequeno' }, 'Carregando…'));
  sync.atividade().then((ev) => {
    atividade.replaceChildren(...(ev.length ? ev.slice(0, 15).map((e) => h('li', { class: 'item' }, h('div', { class: 'cresce' }, h('strong', {}, ROTULO_EVENTO[e.evento] || e.evento), e.detalhe && !/^\d+$/.test(e.detalhe) && h('span', { class: 'sub' }, e.detalhe), h('span', { class: 'sub' }, `${new Date(e.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${e.ip ? ` · IP ${e.ip}` : ''}`)))) : [h('li', { class: 'muted pequeno' }, 'Sem registros.')]));
  }).catch(() => atividade.replaceChildren(h('li', { class: 'muted pequeno' }, 'Disponível quando estiver online.')));

  return h('div', { class: 'coluna' },
    h('a', { class: 'voltar', href: '#/mais' }, icone('voltar', 18), 'Mais'),
    h('p', { class: 'muted' }, 'Você é a responsável pelos dados das suas clientes (LGPD). Aqui ficam as ferramentas para cumprir isso sem dor de cabeça.'),

    h('h2', {}, 'Pedidos das clientes'),
    pedidos.length ? pedidos.map(({ c, p }) => pedidoTitular(c, p)) : h('p', { class: 'muted' }, 'Nenhum pedido em aberto. As clientes fazem pedidos pelo próprio cartão e eles aparecem aqui.'),

    h('h2', {}, 'Consentimento para mensagens'),
    h('div', { class: 'kpis' },
      h('div', { class: 'kpi' }, h('span', { class: 'rotulo' }, 'Autorizaram'), h('span', { class: 'valor' }, com)),
      h('div', { class: 'kpi' }, h('span', { class: 'rotulo' }, 'Pediram para parar'), h('span', { class: 'valor' }, pararam))),
    sem > 0 && h('p', { class: 'muted pequeno' }, `${sem} ${sem === 1 ? 'cliente não tem' : 'clientes não têm'} autorização registrada. Peça o ok delas e marque “Autorizou receber mensagens” no cadastro. Quem entra pelo QR do salão já fica registrada com data e texto aceito.`),

    h('h2', {}, 'Dados antigos'),
    velhas.length
      ? h('div', { class: 'cartao' }, h('p', {}, `${velhas.length} ${velhas.length === 1 ? 'cliente está' : 'clientes estão'} sem visita há mais de 2 anos.`), h('p', { class: 'muted pequeno' }, 'Guardar dados sem necessidade é um risco. Revise e exclua quem não volta mais.'),
        h('ul', { class: 'lista' }, velhas.slice(0, 8).map((c) => h('li', {}, h('a', { class: 'item', href: `#/cliente/${c.id}` }, h('span', { class: 'cresce' }, c.nome), icone('seta', 16))))))
      : h('p', { class: 'muted' }, 'Nenhuma cliente parada há mais de 2 anos.'),

    h('h2', {}, 'Atividade da conta'),
    h('p', { class: 'muted pequeno' }, 'Entradas, trocas de senha e pedidos das clientes dos últimos 180 dias. Se vir algo que não foi você, troque a senha e saia dos outros aparelhos.'),
    atividade,

    h('h2', {}, 'Documentos'),
    h('div', { class: 'acoes' },
      h('a', { class: 'botao sec', href: '/privacidade', target: '_blank', rel: 'noopener' }, 'Política de Privacidade'),
      h('a', { class: 'botao sec', href: '/termos', target: '_blank', rel: 'noopener' }, 'Termos de Uso'),
      h('a', { class: 'botao sec', href: '/cookies', target: '_blank', rel: 'noopener' }, 'Cookies')),

    h('h2', {}, 'Excluir minha conta'),
    h('div', { class: 'cartao' },
      h('p', {}, 'Apaga a sua conta e todos os dados do servidor: clientes, atendimentos, gastos e agenda. Não tem volta.'),
      h('p', { class: 'muted pequeno' }, 'Antes, exporte o backup em Mais > Conta e backup. Os dados neste aparelho também são apagados.'),
      h('button', { class: 'perigo', id: 'btn-excluir-conta', onclick: abrirExclusaoConta }, 'Excluir conta e todos os dados')));
}

function abrirExclusaoConta() {
  formulario({
    titulo: 'Excluir conta',
    rotulo: 'Excluir para sempre',
    campos: [
      { nome: 'confirma', rotulo: 'Digite EXCLUIR para confirmar', obrigatorio: true },
      { nome: 'senha', rotulo: 'Sua senha', tipo: 'senha', obrigatorio: true },
    ],
    aoSalvar: async (v) => {
      if (v.confirma !== 'EXCLUIR') throw new Error('Digite a palavra EXCLUIR, em letras maiúsculas.');
      await sync.excluirConta(v.senha);
      await db.apagarBancoLocal();
      await sync.encerrarSessao(true);
      aviso('Conta excluída. Seus dados foram apagados.');
    },
  });
}
