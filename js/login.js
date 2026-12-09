// =============================================================
// login.js: a tela de entrar do portal (usuário + senha)
// =============================================================
// Abre sozinha quando ninguém entrou, quando passam as 12 horas
// ou quando o servidor diz que o passe não vale mais.
import { entrarNoPortal, trocarSenha } from './api.js';
import { sessaoAtual, guardarSessao } from './sessao.js';

const dialogo = document.getElementById('dialogo-login');
const formEntrar = document.getElementById('form-login');
const formSenha = document.getElementById('form-senha-nova');
const campoUsuario = document.getElementById('login-usuario');
const campoSenha = document.getElementById('login-senha');
const aviso = document.getElementById('login-aviso');
const avisoSenha = document.getElementById('senha-nova-aviso');

let primeiroAcesso = null;   // { resposta, senhaAtual }: o passe espera aqui até a senha ser trocada

// ---------- Mostrar a tela ----------
export function mostrarLogin(motivo = '') {
    primeiroAcesso = null;
    formEntrar.hidden = false;
    formSenha.hidden = true;
    avisar(aviso, motivo, motivo ? 'erro' : '');
    campoSenha.value = '';
    if (!dialogo.open) dialogo.showModal();
    (campoUsuario.value ? campoSenha : campoUsuario).focus();
}

function avisar(onde, texto, tipo) {
    onde.textContent = texto;
    onde.dataset.tipo = tipo;
}

// Erro de rede vira uma frase que dá para entender
function mensagemDoErro(erro) {
    if (erro.name === 'TimeoutError') return 'O servidor demorou para responder. Tente de novo.';
    if (erro instanceof TypeError) return 'Sem conexão com o servidor. Confira a internet.';
    return erro.message;
}

// Deu certo: guarda o passe, fecha a tela e avisa o resto do painel
function terminar(resposta) {
    guardarSessao({
        passe: resposta.passe,
        login: resposta.cracha,
        nome: resposta.solicitante,
        perfil: resposta.perfil,
        idAnalista: resposta.idAnalista || '',
        valeAte: resposta.valeAte
    });
    primeiroAcesso = null;
    ['login-senha', 'senha-nova', 'senha-confirma']
        .forEach(id => { document.getElementById(id).value = ''; });   // nenhuma senha fica na tela
    dialogo.close();
    document.dispatchEvent(new CustomEvent('sessao-mudou'));
}

// ---------- Entrar ----------
formEntrar.addEventListener('submit', async evento => {
    evento.preventDefault();
    const usuario = campoUsuario.value.trim();
    const senha = campoSenha.value.trim();
    if (!usuario || !senha) return;

    const botao = document.getElementById('login-botao');
    botao.disabled = true;
    avisar(aviso, 'Entrando…', '');
    try {
        const resposta = await entrarNoPortal(usuario, senha);
        if (resposta.primeiroAcesso) {
            // Senha inicial: troca antes de usar o portal
            primeiroAcesso = { resposta, senhaAtual: senha };
            formEntrar.hidden = true;
            formSenha.hidden = false;
            avisar(avisoSenha, '', '');
            document.getElementById('senha-nova').focus();
            return;
        }
        terminar(resposta);
    } catch (erro) {
        avisar(aviso, mensagemDoErro(erro), 'erro');
    } finally {
        botao.disabled = false;
    }
});

// ---------- Primeiro acesso: criar a senha ----------
formSenha.addEventListener('submit', async evento => {
    evento.preventDefault();
    if (!primeiroAcesso) return mostrarLogin();
    const nova = document.getElementById('senha-nova').value.trim();
    const confirma = document.getElementById('senha-confirma').value.trim();
    if (nova !== confirma) return avisar(avisoSenha, 'As senhas não conferem.', 'erro');

    const botao = document.getElementById('senha-botao');
    botao.disabled = true;
    avisar(avisoSenha, 'Salvando…', '');
    try {
        const { resposta, senhaAtual } = primeiroAcesso;
        await trocarSenha(resposta.cracha, senhaAtual, nova, resposta.passe);
        terminar(resposta);
    } catch (erro) {
        avisar(avisoSenha, mensagemDoErro(erro), 'erro');
    } finally {
        botao.disabled = false;
    }
});

document.getElementById('senha-voltar').addEventListener('click', () => mostrarLogin());

// Esc não fecha a tela de entrar
dialogo.addEventListener('cancel', evento => evento.preventDefault());

// O servidor recusou o passe (vencido ou derrubado): pede a senha de novo
document.addEventListener('sessao-expirou', () => {
    if (!dialogo.open) mostrarLogin('Sua sessão expirou. Entre de novo.');
});

// A cada minuto: passou das 12 horas? pede a senha de novo
setInterval(() => {
    if (!sessaoAtual() && !dialogo.open) mostrarLogin('Passaram as 12 horas do seu acesso. Entre de novo.');
}, 60 * 1000);

// ---------- Ao abrir o portal ----------
if (!sessaoAtual()) mostrarLogin();