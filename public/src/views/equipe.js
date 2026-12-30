import { h, icone, aviso, formulario } from '../ui.js';
import * as sync from '../servicos/sincronizacao.js';
import { st } from '../estado.js';
import * as db from '../servicos/persistencia.js';
import { novoId } from '../domain.js';

const quando = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca entrou');

/** Equipe: a dona cria o acesso, a funcionária troca a senha no primeiro login. */
export function vEquipe() {
  const lista = h('ul', { class: 'lista' }, h('li', { class: 'muted pequeno' }, 'Carregando…'));
  const desenhar = async () => {
    try {
      const eq = await sync.equipe();
      lista.replaceChildren(...(eq.length ? eq.map((f) => h('li', { class: 'item equipe-item' },
        h('span', { class: 'avatar' }, f.nome[0].toUpperCase()),
        h('div', { class: 'cresce' }, h('strong', {}, f.nome), h('span', { class: 'sub' }, `${f.email} · ${quando(f.ultimoAcesso)}`),
          h('span', { class: 'sub' }, [!f.ativo && 'Acesso desativado', f.aguardaTrocaDeSenha && f.ativo && 'Ainda não trocou a senha inicial'].filter(Boolean).join(' · '))),
        h('div', { class: 'duplo' },
          h('button', { class: 'sec pequeno', 'data-acao': 'ativo', onclick: async () => { try { await sync.equipeAtivo(f.id, !f.ativo); aviso(f.ativo ? 'Acesso desativado' : 'Acesso reativado'); desenhar(); } catch (e) { aviso(e.message); } } }, f.ativo ? 'Desativar' : 'Reativar'),
          h('button', { class: 'sec pequeno', 'data-acao': 'senha', onclick: () => redefinir(f, desenhar) }, 'Nova senha'),
          h('button', { class: 'perigo pequeno', 'data-acao': 'excluir', onclick: async () => { if (confirm(`Remover ${f.nome} da equipe? O acesso acaba na hora.`)) { try { await sync.equipeExcluir(f.id); desenhar(); } catch (e) { aviso(e.message); } } } }, 'Remover')))) : [h('li', { class: 'muted' }, 'Ninguém na equipe ainda.')]));
    } catch (e) { lista.replaceChildren(h('li', { class: 'muted pequeno' }, e.offline ? 'Disponível quando estiver online.' : e.message)); }
  };
  desenhar();
  return h('div', { class: 'coluna' },
    h('a', { class: 'voltar', href: '#/mais' }, icone('voltar', 18), 'Mais'),
    h('p', { class: 'muted' }, 'Cada funcionária entra com o próprio e-mail e senha. Ela agenda, atende, cadastra clientes e vê o cartão fidelidade. Ela não vê gastos nem resultado do mês, não muda ajustes e não exclui clientes ou atendimentos.'),
    h('div', { class: 'acoes' }, h('button', { id: 'btn-nova-func', onclick: () => novaFuncionaria(desenhar) }, icone('mais_', 18), 'Adicionar funcionária')),
    lista,
    blocoProfissionais(),
    h('p', { class: 'muted pequeno' }, 'Se uma funcionária sair, toque em Desativar ou Remover: o acesso termina na hora, em todos os aparelhos dela.'));
}

function novaFuncionaria(depois) {
  formulario({
    titulo: 'Nova funcionária',
    rotulo: 'Criar acesso',
    campos: [
      { nome: 'nome', rotulo: 'Nome', obrigatorio: true },
      { nome: 'email', rotulo: 'E-mail dela', obrigatorio: true, tipo: 'email' },
      { nome: 'senha', rotulo: 'Senha inicial (mínimo 8 caracteres)', tipo: 'senha', obrigatorio: true, dica: 'Combine com ela por fora do app. No primeiro acesso ela será obrigada a trocar.' },
    ],
    aoSalvar: async (v) => { await sync.equipeCriar(v.nome, v.email, v.senha); aviso('Acesso criado'); depois(); },
  });
}

function redefinir(f, depois) {
  formulario({
    titulo: `Nova senha para ${f.nome}`,
    rotulo: 'Redefinir',
    campos: [{ nome: 'senha', rotulo: 'Senha inicial (mínimo 8 caracteres)', tipo: 'senha', obrigatorio: true, dica: 'Ela sai de todos os aparelhos e precisa trocar a senha ao entrar.' }],
    aoSalvar: async (v) => { await sync.equipeSenha(f.id, v.senha); aviso('Senha redefinida'); depois(); },
  });
}

/** Profissionais da agenda (quem atende) e a comissão combinada com cada uma. Não precisam ter login. */
function blocoProfissionais() {
  const caixa = h('section', { class: 'cartao coluna', id: 'bloco-profissionais' });
  const salvar = async (lista) => { st.regras = { ...st.regras, profissionais: lista }; await db.salvar('config', st.regras); };
  const desenhar = () => {
    const lista = st.regras.profissionais || [];
    caixa.replaceChildren(
      h('h3', {}, 'Profissionais e comissão'),
      h('p', { class: 'muted pequeno' }, 'Quem atende no salão. Cada horário e atendimento pode ter a profissional, e o relatório do mês mostra quanto pagar de comissão.'),
      lista.length ? h('ul', { class: 'lista' }, lista.map((p) => h('li', { class: 'item' },
        h('div', { class: 'cresce' }, h('strong', {}, p.nome), h('span', { class: 'sub' }, `Comissão ${p.comissao || 0}%`)),
        h('button', { class: 'sec pequeno', onclick: () => editar(p) }, 'Editar'),
        h('button', { class: 'perigo pequeno', onclick: async () => { if (confirm(`Remover ${p.nome}? Os atendimentos antigos continuam, sem o nome dela.`)) { await salvar(lista.filter((x) => x.id !== p.id)); desenhar(); } } }, 'Remover'))))
        : h('p', { class: 'muted' }, 'Nenhuma profissional cadastrada. Se só você atende, não precisa.'),
      h('div', { class: 'acoes' }, h('button', { id: 'btn-nova-prof', class: 'sec', onclick: () => editar(null) }, icone('mais_', 18), 'Adicionar profissional')));
  };
  const editar = (p) => formulario({
    titulo: p ? 'Editar profissional' : 'Nova profissional',
    campos: [
      { nome: 'nome', rotulo: 'Nome', tipo: 'text', valor: p?.nome, obrigatorio: true },
      { nome: 'comissao', rotulo: 'Comissão (% do valor atendido)', tipo: 'num', valor: String(p?.comissao ?? 40), dica: 'Ex.: 40 para 40%.' },
    ],
    aoSalvar: async (v) => {
      const c = Number(String(v.comissao).replace(',', '.'));
      if (!Number.isFinite(c) || c < 0 || c > 100) throw new Error('A comissão deve ficar entre 0 e 100.');
      const nova = { id: p?.id || novoId(), nome: v.nome.slice(0, 60), comissao: c };
      const lista = st.regras.profissionais || [];
      await salvar(p ? lista.map((x) => (x.id === p.id ? nova : x)) : [...lista, nova]);
      desenhar();
    },
  });
  desenhar();
  return caixa;
}
