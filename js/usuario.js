// =============================================================
// usuario.js: quem está usando o portal (vem do login) e o menu com o Sair
// =============================================================
// Antes, cada um escolhia o próprio nome numa lista (e podia escolher qualquer um).
// Agora o nome vem do login: o servidor diz quem é o dono do passe.
// No topo fica um botão com a inicial e o nome; clicando, abre o menu com
// crachá, perfil, até quando o acesso vale e o Sair.
import { estado } from './estado.js';
import { analistasDaBase, escolherVerOSde } from './analistas.js';
import { sessaoAtual, apagarSessao } from './sessao.js';
import { sairDoPortal } from './api.js';

const CHAVE_EU_SOU = 'gestao_os_eu_sou';   // quem usou este navegador por último (para manter o "Ver OS de")
const CHAVE_LISTA = 'gestao_os_lista';     // a lista de OS guardada: não fica no computador depois do Sair
const PERFIS = { ADMIN: 'Administrador', ANALISTA: 'Analista' };

const caixa = document.getElementById('usuario');
const botao = document.getElementById('btn-usuario');
const menu = document.getElementById('usuario-menu');

try {
    estado.euSou = localStorage.getItem(CHAVE_EU_SOU) || '';
} catch (erro) { /* sem acesso: começa vazio */ }

// O analista da aba ANALISTAS ligado a quem entrou (null se ninguém entrou):
// 1º pelo ID_ANALISTA da aba LOGIN (coluna F);
// 2º pelo crachá no fim do ID (PNS64695 → 64695);
// 3º não está na aba ANALISTAS: usa o próprio login e vê as OS de todos.
export function quemSouEu() {
    const sessao = sessaoAtual();
    if (!sessao) return null;
    const base = analistasDaBase();
    const login = String(sessao.login).toUpperCase();
    return (sessao.idAnalista && base.find(a => a.id === sessao.idAnalista))
        || base.find(a => a.id.toUpperCase().endsWith(login) && /^[A-Z]+$/i.test(a.id.slice(0, -login.length)))
        || { id: sessao.idAnalista || sessao.login, nome: nomeBonito(sessao.nome), todos: true };
}

// "KAIQUE DE SOUZA" → "Kaique de Souza" (o nome da aba LOGIN vem em maiúsculas)
function nomeBonito(texto) {
    return String(texto || '').toLowerCase().split(' ').filter(Boolean)
        .map(p => (['de', 'da', 'do', 'das', 'dos', 'e'].includes(p) ? p : p[0].toUpperCase() + p.slice(1)))
        .join(' ');
}

// "02:17" (e "de amanhã" se passar da meia-noite)
function horaDoFim(valeAte) {
    const fim = new Date(valeAte);
    if (isNaN(fim)) return '';
    const hora = fim.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return fim.toDateString() === new Date().toDateString() ? hora : hora + ' de amanhã';
}

// ---------- O botão do topo e o menu ----------
function desenhar() {
    const sessao = sessaoAtual();
    const eu = quemSouEu();
    const nome = eu ? eu.nome : '—';
    const inicial = eu ? nome.charAt(0).toUpperCase() : '—';
    document.getElementById('eu-sou-nome').textContent = eu ? nome.split(' ')[0] : '—';
    document.getElementById('usuario-inicial').textContent = inicial;
    document.getElementById('usuario-inicial-grande').textContent = inicial;
    document.getElementById('usuario-nome-completo').textContent = nome;
    document.getElementById('usuario-detalhe').textContent = sessao
        ? 'Crachá: ' + sessao.login: '';
    document.getElementById('usuario-validade').textContent = sessao
        ? 'Acesso vale até as ' + horaDoFim(sessao.valeAte) : '';
}

function abrirMenu(abrir) {
    menu.hidden = !abrir;
    caixa.classList.toggle('aberto', abrir);
    botao.setAttribute('aria-expanded', String(abrir));
}

botao.addEventListener('click', () => abrirMenu(menu.hidden));

// Clique fora do menu ou Esc: fecha
document.addEventListener('click', evento => {
    if (!menu.hidden && !caixa.contains(evento.target)) abrirMenu(false);
});
document.addEventListener('keydown', evento => {
    if (evento.key === 'Escape' && !menu.hidden) {
        abrirMenu(false);
        botao.focus();
    }
});

// ---------- Entrou alguém, ou a base de analistas chegou: confere se mudou a pessoa ----------
function conferirPessoa() {
    desenhar();
    const eu = quemSouEu();
    if (!eu || analistasDaBase().length === 0) return;   // espera a base chegar
    if (eu.id === estado.euSou) return;                   // a mesma pessoa de antes: mantém o "Ver OS de"

    estado.euSou = eu.id;
    try { localStorage.setItem(CHAVE_EU_SOU, eu.id); } catch (erro) { /* só não guarda */ }
    escolherVerOSde(eu.todos ? [] : [eu.id]);   // abre na fila de quem entrou ("TODOS" = vê tudo)
    document.dispatchEvent(new CustomEvent('eu-sou-mudou'));
}

document.addEventListener('sessao-mudou', conferirPessoa);
document.addEventListener('analistas-mudou', conferirPessoa);

// ---------- Sair ----------
document.getElementById('btn-sair').addEventListener('click', () => {
    const sessao = sessaoAtual();
    if (sessao) sairDoPortal(sessao.passe);   // avisa o servidor: este passe não vale mais
    apagarSessao();
    try { localStorage.removeItem(CHAVE_LISTA); } catch (erro) { /* nada a fazer */ }
    location.reload();                        // volta para a tela de entrar
});

desenhar();