import { h, marca } from '../ui.js';
import * as sync from '../servicos/sincronizacao.js';

/** Tela de entrada: login ou criação de conta. */
export function vAuth(aoEntrar) {
  let modo = 'entrar';
  let pede2fa = false;
  const guardado = { email: '', senha: '' };
  const raiz = h('div', { class: 'auth' });
  const desenhar = () => {
    const erro = h('p', { class: 'pequeno neg', role: 'alert' });
    const email = h('input', { id: 'auth-email', type: 'email', autocomplete: 'email', inputmode: 'email', required: true, value: guardado.email });
    const senha = h('input', { id: 'auth-senha', type: 'password', autocomplete: modo === 'entrar' ? 'current-password' : 'new-password', required: true, minlength: 8, value: guardado.senha });
    const codigo2fa = h('input', { id: 'auth-2fa', type: 'text', inputmode: 'text', autocomplete: 'one-time-code', placeholder: '123456 ou código de reserva', required: true });
    const codigo = h('input', { id: 'auth-codigo', type: 'text', autocomplete: 'off', autocapitalize: 'characters', placeholder: 'XXXXX-XXXXX-XXXXX-XXXXX', required: true });
    const salao = h('input', { id: 'auth-salao', type: 'text', autocomplete: 'organization', placeholder: 'Ex.: Studio da Bia' });
    const aceite = h('input', { id: 'auth-aceite', type: 'checkbox' });
    const botao = h('button', { type: 'submit', class: 'grande' }, modo === 'entrar' ? 'Entrar' : modo === 'recuperar' ? 'Definir nova senha' : 'Criar minha conta');
    const form = h('form', {
      class: 'campos',
      onsubmit: async (e) => {
        e.preventDefault();
        erro.textContent = '';
        botao.disabled = true;
        guardado.email = email.value; guardado.senha = senha.value;
        try {
          if (modo === 'cadastro' && !aceite.checked) throw new Error('Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.');
          if (modo === 'entrar') await sync.entrar(email.value, senha.value, pede2fa ? codigo2fa.value : undefined);
          else if (modo === 'recuperar') await sync.recuperar(email.value, codigo.value, senha.value, pede2fa ? codigo2fa.value : undefined);
          else await sync.cadastrar(email.value, senha.value, salao.value);
          await aoEntrar();
        } catch (err) {
          if (err.precisa2fa && !pede2fa) { pede2fa = true; desenhar(); setTimeout(() => document.getElementById('auth-2fa')?.focus(), 0); return; }
          erro.textContent = err.offline ? 'Sem internet. Para entrar ou criar a conta é preciso estar online.' : err.message;
          botao.disabled = false;
        }
      },
    },
    modo === 'cadastro' && h('label', {}, 'Nome do salão', salao),
    h('label', {}, 'E-mail', email),
    modo === 'recuperar' && h('label', {}, 'Código de recuperação', codigo),
    modo === 'cadastro' && h('label', { class: 'check consentimento' }, aceite, h('span', {}, 'Li e aceito os ', h('a', { href: '/termos', target: '_blank', rel: 'noopener' }, 'Termos de Uso'), ' e a ', h('a', { href: '/privacidade', target: '_blank', rel: 'noopener' }, 'Política de Privacidade'), '.')),
    h('label', {}, modo === 'entrar' ? 'Senha' : modo === 'recuperar' ? 'Nova senha (mínimo 8 caracteres)' : 'Senha (mínimo 8 caracteres)', senha),
    pede2fa && h('label', {}, 'Código do app autenticador', codigo2fa),
    erro, botao,
    modo === 'entrar' && h('button', { type: 'button', class: 'sec pequeno', id: 'esqueci', onclick: () => { modo = 'recuperar'; desenhar(); } }, 'Esqueci a senha'),
    modo === 'recuperar' && h('p', { class: 'muted pequeno' }, 'O código foi mostrado quando você criou a conta. Sem ele não dá para recuperar o acesso. Se já está logada em algum aparelho, gere um novo em Mais > Conta e backup.'));
    raiz.replaceChildren(
      h('div', { class: 'auth-topo' }, marca(72), h('h1', { class: 'titulo-grande' }, 'Meu Salão'), h('p', { class: 'muted' }, 'Agenda, clientes, fidelidade e financeiro do seu salão, num lugar só.')),
      h('div', { class: 'abas-auth', role: 'tablist' },
        h('button', { class: `chip ${modo !== 'cadastro' ? 'ativo' : ''}`, role: 'tab', type: 'button', onclick: () => { modo = 'entrar'; pede2fa = false; desenhar(); } }, 'Entrar'),
        h('button', { class: `chip ${modo === 'cadastro' ? 'ativo' : ''}`, role: 'tab', type: 'button', onclick: () => { modo = 'cadastro'; pede2fa = false; desenhar(); } }, 'Criar conta')),
      form,
      h('p', { class: 'muted pequeno centro' }, 'Seus dados ficam guardados na nuvem e também no aparelho, então o app funciona sem internet.'),
      h('p', { class: 'rodape-legal' }, h('a', { href: '/termos' }, 'Termos'), ' · ', h('a', { href: '/privacidade' }, 'Privacidade'), ' · ', h('a', { href: '/cookies' }, 'Cookies')));
  };
  desenhar();
  return raiz;
}
