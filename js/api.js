// =============================================================
// api.js: toda conversa com o Apps Script passa por aqui
// =============================================================
import { sessaoAtual, esperarLogin, apagarSessao } from './sessao.js';

// link do appscript 
const URL_API = 'https://script.google.com/macros/s/AKfycbyQZWlJ8xGg-VqRLvWWPuowCQ2QUJg-CEXjW8oM_tEo7fqVsGOov2UZxU85snQtvyLp/exec';

// O passe de quem entrou. Sem ninguém logado, o pedido espera o login acontecer.
async function passeDeQuemEntrou() {
    await esperarLogin();
    const sessao = sessaoAtual();
    return sessao ? sessao.passe : '';
}

// O servidor disse que o passe não vale mais (vencido ou derrubado): volta para a tela de entrar
function conferirPasse(json) {
    if (json && json.passeInvalido) {
        apagarSessao();
        document.dispatchEvent(new CustomEvent('sessao-expirou'));
    }
}

// Pede dados ao Apps Script (GET) e devolve a resposta já em objeto
async function pedir(action, parametros = {}, segundos = 20) {
    const passe = await passeDeQuemEntrou();
    const query = new URLSearchParams({ action, ...parametros, passe });
    const resposta = await fetch(`${URL_API}?${query}`, {
        signal: AbortSignal.timeout(segundos * 1000)
    });
    const json = await resposta.json();
    conferirPasse(json);
    if (!json.success) {
        throw new Error(json.error || 'O servidor não conseguiu responder.');
    }
    return json;
}

// Só a versão do banco (resposta pequena, para saber se algo mudou)
export async function buscarVersao() {
    const json = await pedir('versao');
    return json.versao;
}

// Todas as OS da planilha
export async function buscarTodasOS() {
    const json = await pedir('buscar_todas_os', {}, 60);
    const lista = json.dados;

    // Apontamento e encerramento guardam no os_origem o codigoTemp da OS mãe.
    // Aqui descobrimos o NÚMERO da OS mãe, para mostrar na tela.
    const numeroPorCodigo = new Map(lista.map(os => [os.codigoTemp, os.codigoOS]));
    for (const os of lista) {
        os.numero_origem = numeroPorCodigo.get(os.os_origem) || '';
    }

    return { versao: json.versao, lista };
}

// A base de analistas (aba ANALISTAS)
export async function buscarAnalistas() {
    const json = await pedir('buscar_analistas');
    return json.dados;
}

// O histórico de uma OS (aba LOG)
export async function buscarHistorico(codigoTemp) {
    const json = await pedir('buscar_historico', { codigoTemp });
    return json.dados;
}

// As listas do app (fazendas, operações, insumos, equipamentos), para o formulário de edição
export async function buscarListas() {
    const json = await pedir('init', {}, 60);
    return json.dados;
}

// As anotações da equipe: { abertas, concluidas, totalConcluidas }
export async function buscarAnotacoes() {
    const json = await pedir('anotacoes');
    return json.dados;
}

// ---------- Envios (gravam na planilha) ----------

// Anotações: acao = 'criar', 'concluir', 'reabrir', 'fixar' ou 'editar'. Vai junto quem está usando o painel.
export function anotacao(acao, dados, eu) {
    return enviar({ action: 'anotacao_' + acao, ...dados, autorId: eu.id, autorNome: eu.nome });
}

// Manda uma ação para o Apps Script (POST) e devolve a resposta já em objeto
async function enviar(dados, segundos = 60) {
    const passe = await passeDeQuemEntrou();
    const resposta = await fetch(URL_API, {
        method: 'POST',
        body: JSON.stringify({ ...dados, passe }),
        signal: AbortSignal.timeout(segundos * 1000)
    });
    const json = await resposta.json();
    conferirPasse(json);
    if (!json.success) {
        throw new Error(json.error || 'O servidor recusou o pedido.');
    }
    return json;
}

// ---------- Login do portal (estes vão sem passe: é por eles que o passe chega) ----------

// Usuário e senha: o servidor confere e devolve o passe (no portal vale 12 horas)
export function entrarNoPortal(usuario, senha) {
    return enviarDireto({
        action: 'entrar',
        user: usuario,
        pass: senha,
        onde: 'PORTAL',
        aparelho: 'Portal · ' + navigator.userAgent.slice(0, 110)
    });
}

// Primeiro acesso: troca a senha inicial (vai junto o passe que acabou de chegar)
export function trocarSenha(usuario, senhaAtual, novaSenha, passe) {
    return enviarDireto({ action: 'alterar_senha', user: usuario, senhaAtual, novaSenha, passe });
}

// Sair: avisa o servidor que o passe não vale mais.
// keepalive: o aviso chega mesmo com a página recarregando logo em seguida; se falhar, sai do mesmo jeito.
export function sairDoPortal(passe) {
    fetch(URL_API, { method: 'POST', body: JSON.stringify({ action: 'sair', passe }), keepalive: true }).catch(() => { });
}

async function enviarDireto(dados) {
    const resposta = await fetch(URL_API, {
        method: 'POST',
        body: JSON.stringify(dados),
        signal: AbortSignal.timeout(30 * 1000)
    });
    const json = await resposta.json();
    if (!json.success) {
        throw new Error(json.error || 'O servidor recusou o pedido.');
    }
    return json;
}

export function lancarOS(codigoTemp, numero, analista) {
    return enviar({ action: 'lançar_oficial', codigoTemp, codigoOS: numero, analista });
}

export function rejeitarOS(codigoTemp, justificativa, analista) {
    return enviar({ action: 'rejeitar_os', codigoTemp, justificativa, analista });
}

// Cancelar pelo controle: o líder é avisado e não consegue reenviar
export function cancelarOS(codigoTemp, motivo, analista) {
    return enviar({ action: 'cancelar_controle', codigoTemp, motivo, analista });
}


// Rejeitada cuja pendência se resolveu: volta para "Em análise" sem o líder reenviar
export function voltarParaAnalise(codigoTemp, analista) {
    return enviar({ action: 'voltar_analise', codigoTemp, analista });
}

// Programação da semana: manda as linhas já lidas do .xlsx.
// programa (14/12): 'TRATOS', 'AEREA' ou 'FERTIRRIGACAO'; substitui só a anterior DESSE programa
export function enviarProgramacao(linhas, analista, programa) {
    return enviar({ action: 'enviar_programacao', linhas, analista, programa }, 120);
}

// A ordem de corte encerrou: libera os talhões da programação (apaga o STATUS "em colheita").
// talhoes = [{ fa, talhao, area? }]: com area (15/12), libera já com a área para tratar ajustada
export function liberarTalhoes(talhoes, analista) {
    return enviar({ action: 'liberar_talhoes', talhoes, analista });
}

// Liberados (15/12): muda a área para tratar de talhões que já saíram da colheita. talhoes = [{ fa, talhao, area }]
export function ajustarAreaTalhoes(talhoes, analista) {
    return enviar({ action: 'ajustar_area_talhoes', talhoes, analista });
}

// Lista no app: quais centros de custo usam a lista da programação (ligados = ['250301', '260101'];
// os que não vão na lista ficam NÃO, ou seja, o líder preenche à mão)
export function salvarCcProgramacao(ligados, analista) {
    return enviar({ action: 'salvar_cc_programacao', ccs: ligados, analista });
}

// Configurações (15/12): tudo que a tela mostra, sem as contas pesadas da programação
// { centrosDeCusto, liderOperacao, lideres, obrigatorios: { pea: { nome, obrigatorio, ... } }, vazao: [{ codigo, ... }] }
export async function infoConfiguracoes() {
    const json = await pedir('info_configuracoes', {}, 30);
    return json.dados;
}

// Configurações › Campos obrigatórios da abertura: campos = { pea: true, observacao: false, equipamentos: true }
export function salvarObrigatorios(campos, analista) {
    return enviar({ action: 'salvar_obrigatorios', campos, analista });
}

// Configurações › Vazão por operação: operacoes = as que pedem vazão (as outras o servidor marca NÃO)
export function salvarVazao(operacoes, analista) {
    return enviar({ action: 'salvar_vazao', operacoes, analista });
}

// Líderes e operações: TODAS as operações de um líder (as que não vierem saem da aba LIDER X OPERACAO).
// O nome só vale para quem ainda não está na aba nem na LOGIN.
export function salvarLiderOperacao(lider, operacoes, analista, nome) {
    return enviar({ action: 'salvar_lider_operacao', lider, operacoes, analista, nome });
}

// De quando é a programação que está valendo, quem enviou, quem faz cada operação e os centros de custo
export async function infoProgramacao() {
    const json = await pedir('info_programacao', {}, 30);
    return json.dados;
}

// Ordens da aérea (15/12): a aérea soma a cada envio, e as ordens ficam até um analista tirar.
// { ordens: [{ id, operacao, descricao, fa, fazenda, centroCusto, talhoes, area, enviadaEm,
//              situacao: 'nao' | 'parcial' | 'aberta', aberta, falta, abertaPor }] }
export async function ordensAerea() {
    const json = await pedir('ordens_aerea', {}, 30);
    return json.dados;
}

// Tira da programação as ordens da aérea marcadas (ids = ['2104|202944|260101', ...])
export function tirarOrdensAerea(ids, analista) {
    return enviar({ action: 'tirar_ordens_aerea', ids, analista });
}

// Encerrar a OS pelo controle: o último apontamento lançado passa a ser o encerramento
export function encerrarOS(codigoTemp, motivo, analista) {
    return enviar({ action: 'encerrar_os', codigoTemp, motivo, analista });
}

// Reabrir a OS: o encerramento lançado volta a ser apontamento
export function reabrirOS(codigoTemp, motivo, analista) {
    return enviar({ action: 'reabrir_os', codigoTemp, motivo, analista });
}

// Só vai o que mudou. Se "produtos" não for passado, os insumos ficam como estão.
export function editarOS(codigoTemp, analista, dados, produtos, motivo = '') {
    return enviar({ action: 'editar_analista', codigoTemp, analista, dados, produtos, motivo });
}

export async function anexarPDF(codigoTemp, arquivo, analista = '') {
    const base64 = await lerBase64(arquivo);
    return enviar({ action: 'anexar_pdf', codigoTemp, base64, analista }, 120);
}

// Lê um arquivo do computador e devolve o conteúdo como texto base64
function lerBase64(arquivo) {
    return new Promise((resolve, reject) => {
        const leitor = new FileReader();
        leitor.onload = () => resolve(String(leitor.result).split(',')[1]);
        leitor.onerror = () => reject(leitor.error);
        leitor.readAsDataURL(arquivo);
    });
}

// Cadastra este navegador para receber os avisos do painel (push)
export function registrarPainel(token) {
    return enviar({
        action: 'salvar_token',
        cracha: 'PAINEL',
        token,
        aparelho: 'Painel · ' + navigator.userAgent.slice(0, 120)
    });
}

// ---------- Relatórios dos líderes ----------

// Quem está na aba de login (crachá e nome), para escolher a quem mandar
export async function buscarLideres() {
    const json = await pedir('buscar_lideres');
    return json.dados;
}

// Manda um PDF para o líder (o servidor guarda no Drive e avisa no celular dele)
export async function enviarRelatorio(cracha, arquivo, analista) {
    const base64 = await lerBase64(arquivo);
    return enviar({ action: 'enviar_relatorio', cracha, arquivo: arquivo.name, base64, analista }, 120);
}