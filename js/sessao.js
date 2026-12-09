// =============================================================
// sessao.js: quem entrou no portal (o "passe" que o servidor deu no login)
// =============================================================
// O passe fica guardado neste navegador até: clicar em Sair, passar das 12 horas
// ou o servidor dizer que ele não vale mais.
// O nome da chave é próprio do portal: o app dos líderes, no mesmo endereço
// (controleagricola.github.io), guarda o passe dele em "passe".
const CHAVE_SESSAO = 'gestao_os_sessao';

let sessao = lerGuardada();
let esperando = [];   // pedidos ao servidor esperando alguém entrar

function lerGuardada() {
    try {
        const guardada = JSON.parse(localStorage.getItem(CHAVE_SESSAO));
        return guardada && guardada.passe ? guardada : null;
    } catch (erro) {
        return null;
    }
}

// Quem está logado agora: { passe, login, nome, perfil, idAnalista, valeAte } (null = ninguém, ou já venceu)
export function sessaoAtual() {
    if (sessao && !(Date.parse(sessao.valeAte) > Date.now())) apagarSessao();   // passou das 12 horas
    return sessao;
}

// Entrou: guarda e libera os pedidos que estavam esperando
export function guardarSessao(nova) {
    sessao = nova;
    try { localStorage.setItem(CHAVE_SESSAO, JSON.stringify(nova)); } catch (erro) { /* só não guarda */ }
    const liberar = esperando;
    esperando = [];
    liberar.forEach(avisar => avisar());
}

// Saiu (ou o passe não vale mais)
export function apagarSessao() {
    sessao = null;
    try { localStorage.removeItem(CHAVE_SESSAO); } catch (erro) { /* nada a fazer */ }
}

// Espera até ter alguém logado (na hora, se já tiver)
export function esperarLogin() {
    if (sessaoAtual()) return Promise.resolve();
    return new Promise(avisar => esperando.push(avisar));
}