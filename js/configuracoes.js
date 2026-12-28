// =============================================================
// configuracoes.js: a tela "Configurações" do painel (15/12). Abre pelo menu Ferramentas.
// As regras do portal e do app num lugar só, separadas em grupos. À esquerda, uma faixa com um ícone por
// grupo; ao lado, as opções do grupo escolhido; à direita, a opção aberta, cada uma com o seu Salvar.
//   Programação:
//     - Centros de custo (09/12): uma chave por centro de custo. Ligado: o líder escolhe a ordem na lista
//       da programação. Desligado: preenche à mão, como antes.
//     - Líderes e operações (14/12): as operações de UM líder para marcar. Grava na aba LIDER X OPERACAO.
//   Abertura de OS (15/12):
//     - Campos obrigatórios: todos os campos que o líder preenche, cada um Obrigatório ou Opcional (vale para toda OS).
//     - Vazão por operação: a operação ligada obriga o líder a digitar a vazão (m³/ha) ao abrir a OS.
//   As duas vão para o app junto com os dados do init; o servidor também confere na gravação.
// Até 15/12 essas duas ficavam na engrenagem da janela da programação. A janela da programação agora só
// mostra o aviso "N operações sem líder · Configurar", que abre esta tela direto em Líderes e operações.
// Grupo novo = mais um botão na faixa (index.html) e mais uma entrada em SECOES, abaixo.
// =============================================================
import { infoConfiguracoes, infoProgramacao, salvarCcProgramacao, salvarLiderOperacao, salvarObrigatorios, salvarVazao } from './api.js';
import { quemSouEu } from './usuario.js';
import { criar, mostrarAviso } from './util.js';
import { normal, nomeCurto, plural, quandoCurto } from './textos.js';

const dialogo = document.getElementById('dialogo-config');
const erroConfig = document.getElementById('config-erro');   // "Não salvou: …"
const carregandoConfig = document.getElementById('config-carregando');

// As opções de cada grupo: id da opção → { grupo, painel }
const SECOES = {
    cc: { grupo: 'programacao', painel: document.getElementById('programacao-cc') },
    lid: { grupo: 'programacao', painel: document.getElementById('programacao-lid') },
    obr: { grupo: 'abertura', painel: document.getElementById('config-obr') },
    vaz: { grupo: 'abertura', painel: document.getElementById('config-vaz') }
};

const listaCC = document.getElementById('cc-lista');
const buscaCC = document.getElementById('cc-busca');
const botaoSalvarCC = document.getElementById('cc-salvar');
const infoCC = document.getElementById('cc-info');

const seletorLid = document.getElementById('lid-lider');
const resumoLid = document.getElementById('lid-resumo');
const listaLid = document.getElementById('lid-lista');
const vazioLid = document.getElementById('lid-vazio');
const buscaLid = document.getElementById('lid-busca');
const botaoSalvarLid = document.getElementById('lid-salvar');
const infoLid = document.getElementById('lid-info');

let secaoAtual = 'cc';       // a opção aberta (continua a mesma de uma vez para a outra)
let carregando = false;      // buscando no servidor: o menu espera (senão mostraria o que era da outra vez)
let lideres = null;          // { '1046': ['AIRTON ...'] } (para a janela da programação, quando salvar)
let centrosDeCusto = null;   // como está salvo: [{ codigo, descricao, ordens, usaLista, alteradoPor, alteradoEm }] (null = não deu para ver)
const escolha = new Map();   // as chaves que a analista mexeu e ainda não salvou: '260102' → true (liga) / false (desliga)
let liderOperacao = null;    // como está salvo na aba (null = não deu para ver)
let liderAtual = '';         // o crachá do líder escolhido ('' = nenhum)
let marcadasLid = new Set(); // as operações marcadas agora para esse líder (o que vai no Salvar)
// Abertura de OS (15/12). null = ainda buscando (carregandoAbertura) ou não deu para ver
let obrigatorios = null;     // { justificativa: { nome, obrigatorio, padrao, alteradoPor, alteradoEm }, pea, fazenda, ... }
const escolhaObr = new Map();// mexidos e não salvos: 'pea' → true (obrigatório) / false (opcional)
let vazao = null;            // [{ codigo, descricao, centros, pedeVazao, alteradoPor, alteradoEm }]
const escolhaVaz = new Map();// mexidos e não salvos: '1046' → true (pede) / false (não pede)
let filtroVaz = 'todas';     // 'todas' ou 'pedem'
let carregandoAbertura = false;

// ---------- Abrir ----------
// secao: 'cc' ou 'lid' (sem nada: a última aberta; se tem operação sem líder, Líderes e operações).
// dados: o que a janela da programação já buscou ({ centrosDeCusto, liderOperacao, lideres }), para não esperar de novo.
export async function abrirConfiguracoes(secao, dados) {
    if (!quemSouEu()) {
        mostrarAviso('Entre no portal antes de abrir as configurações.', 'alerta');
        return;
    }
    escolha.clear();   // abriu de novo: o que não foi salvo da outra vez não volta
    escolhaObr.clear();
    escolhaVaz.clear();
    filtroVaz = 'todas';
    liderAtual = '';
    marcadasLid = new Set();
    erroConfig.textContent = '';
    dialogo.showModal();
    if (dados) {
        guardar(dados);           // centros de custo e líderes na hora (vieram da programação)
        completarAbertura();      // campos obrigatórios e vazão chegam logo depois
    } else {
        centrosDeCusto = null;
        liderOperacao = null;
        carregando = true;
        carregandoConfig.hidden = false;
        mostrarSecao(null);
        guardar(await buscarConfiguracoes());
        carregando = false;
    }
    mostrarSecao(secao || (operacoesSemLider().length > 0 ? 'lid' : secaoAtual));
}

// Busca tudo da tela. Servidor antigo (sem info_configuracoes): pega centros de custo e líderes da programação.
async function buscarConfiguracoes() {
    try {
        return (await infoConfiguracoes()) || {};
    } catch (falha) {
        try {
            return (await infoProgramacao()) || {};
        } catch (outra) {
            return {};
        }
    }
}

// O que veio do servidor: desenha as opções e o menu
function guardar(info) {
    carregandoConfig.hidden = true;
    lideres = info.lideres || null;
    centrosDeCusto = Array.isArray(info.centrosDeCusto) ? info.centrosDeCusto : null;
    liderOperacao = info.liderOperacao && Array.isArray(info.liderOperacao.lideres) ? info.liderOperacao : null;
    obrigatorios = info.obrigatorios && typeof info.obrigatorios === 'object' ? info.obrigatorios : null;
    vazao = Array.isArray(info.vazao) ? info.vazao : null;
    desenharCC();
    desenharLid();
    desenharObr();
    desenharVaz();
}

// Abriu pelo aviso da programação: centros de custo e líderes já vieram; a Abertura de OS vem do servidor
async function completarAbertura() {
    carregandoAbertura = true;
    desenharObr();
    desenharVaz();
    let info = {};
    try { info = (await infoConfiguracoes()) || {}; } catch (falha) { info = {}; }
    carregandoAbertura = false;
    obrigatorios = info.obrigatorios && typeof info.obrigatorios === 'object' ? info.obrigatorios : null;
    vazao = Array.isArray(info.vazao) ? info.vazao : null;
    desenharObr();
    desenharVaz();
}

// ---------- O menu: a faixa de grupos e as opções do grupo ----------
// Mostra a opção (null = nenhuma, enquanto carrega), acende o grupo dela e as opções dele
function mostrarSecao(qual) {
    if (qual) secaoAtual = qual;
    dialogo.querySelector('.cfg-menu').classList.toggle('carregando', !qual);
    const grupo = qual ? SECOES[qual].grupo : SECOES[secaoAtual].grupo;
    for (const [id, s] of Object.entries(SECOES)) s.painel.hidden = id !== qual;
    for (const botao of dialogo.querySelectorAll('.cfg-grupo')) {
        botao.setAttribute('aria-pressed', String(botao.dataset.grupo === grupo));
    }
    for (const lista of dialogo.querySelectorAll('.cfg-secoes')) lista.hidden = lista.dataset.grupo !== grupo;
    for (const botao of dialogo.querySelectorAll('.cfg-secao')) {
        if (botao.dataset.secao === qual) botao.setAttribute('aria-current', 'page');
        else botao.removeAttribute('aria-current');
    }
}

// Clicou num grupo da faixa: abre a primeira opção dele
dialogo.querySelector('.cfg-trilho').addEventListener('click', evento => {
    const botao = evento.target.closest('.cfg-grupo');
    if (!botao || carregando) return;
    const primeira = Object.keys(SECOES).find(id => SECOES[id].grupo === botao.dataset.grupo);
    if (primeira && SECOES[secaoAtual].grupo !== botao.dataset.grupo) mostrarSecao(primeira);
});

// Clicou numa opção: abre ela (o que não foi salvo na outra continua lá, marcado com a bolinha)
dialogo.querySelector('.cfg-lista').addEventListener('click', evento => {
    const botao = evento.target.closest('.cfg-secao');
    if (botao && !carregando) mostrarSecao(botao.dataset.secao);   // carregando: espera chegar
});

// As marcas do menu: o número de operações sem líder (na opção e, com bolinha, no grupo) e a bolinha
// de "mudança não salva" em cada opção
function atualizarMenu() {
    const semLider = operacoesSemLider();
    const numero = document.getElementById('config-semlider');
    numero.hidden = semLider.length === 0;
    numero.textContent = semLider.length;
    numero.title = semLider.length
        ? `${plural(semLider.length, 'operação', 'operações')} da programação sem líder: ${semLider.map(o => o.codigo).join(', ')}`
        : '';
    document.getElementById('config-ponto-programacao').hidden = semLider.length === 0;
    dialogo.querySelector('.cfg-secao[data-secao="cc"] .cfg-mudou').hidden = mudancas().length === 0;
    dialogo.querySelector('.cfg-secao[data-secao="lid"] .cfg-mudou').hidden = quantasMudancasLid() === 0;
    dialogo.querySelector('.cfg-secao[data-secao="obr"] .cfg-mudou').hidden = mudancasObr().length === 0;
    dialogo.querySelector('.cfg-secao[data-secao="vaz"] .cfg-mudou').hidden = mudancasVaz().length === 0;
}

// Salvou alguma coisa: quem estiver ouvindo (a janela da programação) pega o que está salvo agora
function avisarQueSalvou() {
    document.dispatchEvent(new CustomEvent('configuracoes-salvas', { detail: { centrosDeCusto, liderOperacao, lideres } }));
}

// ---------- Lista no app: quais centros de custo usam a lista da programação ----------
// A chave de um centro de custo: o que a analista mexeu (se mexeu) ou, senão, o que está salvo
const usaAgora = cc => (escolha.has(cc.codigo) ? escolha.get(cc.codigo) : cc.usaLista);
// Os centros de custo com a chave diferente do que está salvo
const mudancas = () => (centrosDeCusto || []).filter(cc => usaAgora(cc) !== cc.usaLista);
// Na prévia: a ordem desse centro de custo aparece na lista do app? (vale o que está SALVO)
const ccUsaLista = codigo => (centrosDeCusto || []).some(cc => cc.codigo === String(codigo).trim() && cc.usaLista);

// Direita: uma linha por centro de custo (nome, ordens na programação, quem mudou por último e a chave)
function desenharCC() {
    const lista = centrosDeCusto || [];
    listaCC.replaceChildren();
    listaCC.hidden = lista.length === 0;
    document.getElementById('cc-vazio').hidden = lista.length > 0;
    document.getElementById('cc-vazio').textContent = centrosDeCusto
        ? 'Nenhum centro de custo encontrado.'
        : 'Não deu para ver os centros de custo agora. Feche e abra as configurações de novo.';
    buscaCC.value = '';

    for (const cc of lista) {
        const linha = criar('label', 'prog-cc');
        linha.dataset.busca = normal(cc.codigo + ' ' + cc.descricao);

        // "260101 · 16 ordens na programação · mudou: Kaique, 09/12 às 10:31"
        const detalhe = [cc.codigo, cc.ordens ? plural(cc.ordens, 'ordem', 'ordens') + ' na programação' : 'sem ordens na programação'];
        if (cc.alteradoPor) detalhe.push('mudou: ' + nomeCurto(cc.alteradoPor) + (cc.alteradoEm ? ', ' + quandoCurto(cc.alteradoEm) : ''));
        const nome = criar('div', 'prog-cc-nome');
        nome.append(criar('strong', '', cc.descricao || 'Centro de custo ' + cc.codigo), criar('small', '', detalhe.join(' · ')));
        nome.title = cc.codigo + (cc.descricao ? ' - ' + cc.descricao : '');   // o nome inteiro, com o mouse em cima

        const chave = criar('input');
        chave.type = 'checkbox';
        chave.setAttribute('role', 'switch');
        chave.value = cc.codigo;
        chave.checked = usaAgora(cc);

        linha.append(nome, criar('span', 'prog-cc-estado'), chave, criar('span', 'prog-chave'));
        listaCC.append(linha);
    }
    contarMudancas();
}

// Mexeu numa chave: acerta o texto de cada linha, o rodapé, o botão Salvar e o menu
function contarMudancas() {
    for (const chave of listaCC.querySelectorAll('input')) {
        const cc = centrosDeCusto.find(c => c.codigo === chave.value);
        const linha = chave.closest('.prog-cc');
        linha.querySelector('.prog-cc-estado').textContent = chave.checked ? 'Usa a lista' : 'À mão';
        linha.classList.toggle('ligado', chave.checked);
        linha.classList.toggle('mudou', chave.checked !== cc.usaLista);
    }
    const lista = mudancas();
    botaoSalvarCC.disabled = lista.length === 0;
    botaoSalvarCC.textContent = lista.length === 0 ? 'Salvar' : 'Salvar ' + plural(lista.length, 'mudança', 'mudanças');
    atualizarMenu();

    if (lista.length === 0) {
        const usam = (centrosDeCusto || []).filter(cc => cc.usaLista).length;
        infoCC.replaceChildren(centrosDeCusto ? `${usam} de ${centrosDeCusto.length} usam a lista no app.` : '');
        return;
    }
    // "260102 passa a usar a lista, 250301 volta para a mão"
    const partes = lista.map(cc => cc.codigo + (usaAgora(cc) ? ' passa a usar a lista' : ' volta para a mão'));
    const texto = partes.slice(0, 2).join(', ') + (partes.length > 2 ? ` e mais ${partes.length - 2}` : '');
    const desfazer = criar('button', 'prog-limpar', 'Desfazer');
    desfazer.type = 'button';
    desfazer.addEventListener('click', () => {
        escolha.clear();
        desenharCC();
    });
    infoCC.replaceChildren(criar('strong', '', plural(lista.length, 'mudança', 'mudanças')), ' · ' + texto + ' ', desfazer);
}

listaCC.addEventListener('change', evento => {
    const chave = evento.target;
    const cc = centrosDeCusto.find(c => c.codigo === chave.value);
    // Voltou para o que está salvo: não é mais mudança
    if (chave.checked === cc.usaLista) escolha.delete(cc.codigo);
    else escolha.set(cc.codigo, chave.checked);
    contarMudancas();
});

// Busca: código ou nome do centro de custo
buscaCC.addEventListener('input', () => {
    const termo = normal(buscaCC.value);
    for (const linha of listaCC.querySelectorAll('.prog-cc')) {
        linha.hidden = termo !== '' && !linha.dataset.busca.includes(termo);
    }
});

async function salvarCC() {
    const eu = quemSouEu();
    const quantas = mudancas().length;
    if (!eu || quantas === 0) return;
    // Vão TODOS os ligados (os desligados o servidor marca NÃO sozinho)
    const ligados = centrosDeCusto.filter(usaAgora).map(cc => cc.codigo);
    botaoSalvarCC.disabled = true;
    botaoSalvarCC.textContent = 'Salvando…';
    erroConfig.textContent = '';
    try {
        const resposta = await salvarCcProgramacao(ligados, eu.nome);
        // O servidor devolve a lista já salva (com quem mudou e quando); se não vier, monta aqui
        centrosDeCusto = Array.isArray(resposta.centrosDeCusto)
            ? resposta.centrosDeCusto
            : centrosDeCusto.map(cc => ({ ...cc, usaLista: usaAgora(cc) }));
        escolha.clear();
        desenharCC();
        avisarQueSalvou();
        mostrarAviso(`${quantas === 1 ? 'Mudança salva' : quantas + ' mudanças salvas'}. Vale na próxima vez que o líder abrir a lista no app.`);
    } catch (falha) {
        erroConfig.textContent = 'Não salvou: ' + falha.message;
        contarMudancas();
    }
}

// ---------- Líderes e operações: as operações de cada líder (aba LIDER X OPERACAO) ----------
// Um líder por vez: escolhe no seletor, marca as operações que ele faz e salva.
// O servidor troca só as linhas desse líder na aba; as dos outros ficam como estão.
const porNumero = (a, b) => Number(a) - Number(b);
const liderEscolhido = () => (liderOperacao ? liderOperacao.lideres.find(l => l.cracha === liderAtual) : null) || null;

// O que mudou no líder escolhido: { entra: ['1046'], sai: ['1131'] }
function mudancasLid() {
    const lider = liderEscolhido();
    if (!lider) return { entra: [], sai: [] };
    return {
        entra: [...marcadasLid].filter(c => !lider.operacoes.includes(c)).sort(porNumero),
        sai: lider.operacoes.filter(c => !marcadasLid.has(c))
    };
}
const quantasMudancasLid = () => { const m = mudancasLid(); return m.entra.length + m.sai.length; };

// "1046, 1051, 1060, 1072 e mais 2"
const listaCurta = codigos => codigos.slice(0, 4).join(', ') + (codigos.length > 4 ? ` e mais ${codigos.length - 4}` : '');

// Operações da programação que está valendo que nenhum líder faz (essas ordens ninguém vê no app)
function operacoesSemLider() {
    if (!liderOperacao) return [];
    const feitas = new Set(liderOperacao.lideres.flatMap(l => l.operacoes));
    return liderOperacao.operacoes.filter(o => o.ordens > 0 && !feitas.has(o.codigo));
}

// Tudo da parte de líderes: o seletor e a lista do líder escolhido
function desenharLid() {
    // O líder escolhido continua (se ainda existe); as marcas que não foram salvas também
    if (!liderEscolhido()) {
        liderAtual = '';
        marcadasLid = new Set();
    }
    desenharSeletorLid();
    desenharListaLid();
}

// O seletor: primeiro quem já tem operação na aba, depois quem só está no login
function desenharSeletorLid() {
    const lista = liderOperacao ? liderOperacao.lideres : [];
    seletorLid.replaceChildren(new Option(lista.length ? 'Escolha o líder…' : 'Nenhum líder para escolher', ''));
    const grupo = (rotulo, quem) => {
        if (quem.length === 0) return;
        const g = document.createElement('optgroup');
        g.label = rotulo;
        for (const l of quem) {
            const qtd = l.operacoes.length ? ' · ' + plural(l.operacoes.length, 'operação', 'operações') : '';
            g.append(new Option(`${l.nome} · ${l.cracha}${qtd}`, l.cracha));
        }
        seletorLid.append(g);
    };
    grupo('Com operação na aba', lista.filter(l => l.operacoes.length > 0));
    grupo('Sem operação (só no login)', lista.filter(l => l.operacoes.length === 0));
    seletorLid.value = liderAtual;
    seletorLid.disabled = lista.length === 0;
}

// Direita: as operações, as dele primeiro. Cada linha: caixinha, código e nome e, se tiver, as ordens na programação
function desenharListaLid() {
    const lider = liderEscolhido();
    listaLid.replaceChildren();
    buscaLid.value = '';
    buscaLid.hidden = !lider;
    vazioLid.hidden = !!lider;
    if (!liderOperacao) {
        vazioLid.textContent = 'Não deu para ver a aba LIDER X OPERACAO agora. Feche e abra as configurações de novo.';
    } else if (!lider) {
        vazioLid.textContent = 'Escolha um líder acima para ver e marcar as operações dele.';
    } else {
        // As operações que algum OUTRO líder faz (para pintar de âmbar a que tem ordem e ninguém faz)
        const deOutros = new Set();
        for (const l of liderOperacao.lideres) {
            if (l.cracha !== lider.cracha) l.operacoes.forEach(c => deOutros.add(c));
        }
        const dele = new Set(lider.operacoes);
        const grupos = [
            ['Operações dele', liderOperacao.operacoes.filter(o => dele.has(o.codigo))],
            ['Outras operações', liderOperacao.operacoes.filter(o => !dele.has(o.codigo))]
        ];
        for (const [titulo, ops] of grupos) {
            if (ops.length === 0) continue;
            const grupo = criar('section', 'prog-ops-grupo');
            const caixa = criar('div', 'prog-ops');
            for (const o of ops) {
                const linha = criar('label', 'prog-op');
                linha.dataset.busca = normal(o.codigo + ' ' + o.descricao);

                const marcar = criar('input');
                marcar.type = 'checkbox';
                marcar.value = o.codigo;
                marcar.checked = marcadasLid.has(o.codigo);

                const nome = criar('div', 'prog-op-nome');
                const forte = criar('strong');
                forte.append(criar('b', '', o.codigo), ' · ' + (o.descricao || 'sem descrição'));
                nome.append(forte);
                // Embaixo, só quando a operação tem ordem na programação atual
                // (em âmbar se nenhum outro líder faz e ela não está marcada: ninguém veria essas ordens)
                if (o.ordens) {
                    const ninguem = !deOutros.has(o.codigo) && !marcar.checked;
                    nome.append(criar('small', ninguem ? 'ambar' : '', plural(o.ordens, 'ordem', 'ordens') + ' na programação'));
                }
                nome.title = o.codigo + ' ' + o.descricao;   // o nome inteiro com o mouse em cima (quando corta em "…")

                linha.append(marcar, nome, criar('span', 'prog-op-tag'));
                caixa.append(linha);
            }
            grupo.append(criar('h4', '', `${titulo} (${ops.length})`), caixa);
            listaLid.append(grupo);
        }
    }
    contarMudancasLid();
}

// Marcou ou desmarcou: acerta cada linha (entra / sai), o rodapé, o botão Salvar e o menu
function contarMudancasLid() {
    const lider = liderEscolhido();
    for (const caixa of listaLid.querySelectorAll('.prog-op input')) {
        const salva = !!lider && lider.operacoes.includes(caixa.value);
        const linha = caixa.closest('.prog-op');
        linha.classList.toggle('mudou', caixa.checked !== salva);
        linha.querySelector('.prog-op-tag').textContent = caixa.checked === salva ? '' : (caixa.checked ? 'entra' : 'sai');
        linha.classList.toggle('sai', !caixa.checked && salva);
    }
    const { entra, sai } = mudancasLid();
    const total = entra.length + sai.length;
    botaoSalvarLid.disabled = total === 0;
    botaoSalvarLid.textContent = total === 0 ? 'Salvar' : 'Salvar ' + plural(total, 'mudança', 'mudanças');
    resumoLid.textContent = lider ? plural(marcadasLid.size, 'operação marcada', 'operações marcadas') : '';
    atualizarMenu();

    if (total === 0) {
        infoLid.replaceChildren(lider ? `${nomeCurto(lider.nome)} faz ${plural(lider.operacoes.length, 'operação', 'operações')}.` : '');
        return;
    }
    // "2 mudanças · entra 1046 · sai 1131  Desfazer"
    const partes = [];
    if (entra.length) partes.push('entra ' + listaCurta(entra));
    if (sai.length) partes.push('sai ' + listaCurta(sai));
    const desfazer = criar('button', 'prog-limpar', 'Desfazer');
    desfazer.type = 'button';
    desfazer.addEventListener('click', () => {
        marcadasLid = new Set(lider.operacoes);
        desenharListaLid();
    });
    infoLid.replaceChildren(criar('strong', '', plural(total, 'mudança', 'mudanças')), ' · ' + partes.join(' · ') + ' ', desfazer);
}

// Trocou o líder: se tinha mudança sem salvar, pergunta antes
seletorLid.addEventListener('change', () => {
    const pendentes = quantasMudancasLid();
    if (pendentes) {
        const nome = nomeCurto(liderEscolhido().nome);
        const ok = confirm(`${plural(pendentes, 'mudança', 'mudanças')} de ${nome} ${pendentes === 1 ? 'não foi salva' : 'não foram salvas'}.\n\nTrocar de líder mesmo assim?`);
        if (!ok) {
            seletorLid.value = liderAtual;
            return;
        }
    }
    liderAtual = seletorLid.value;
    const lider = liderEscolhido();
    marcadasLid = new Set(lider ? lider.operacoes : []);
    desenharListaLid();
});

listaLid.addEventListener('change', evento => {
    const caixa = evento.target;
    if (!caixa.matches('.prog-op input')) return;
    if (caixa.checked) marcadasLid.add(caixa.value);
    else marcadasLid.delete(caixa.value);
    contarMudancasLid();
});

// Busca: código ou nome da operação (o título do grupo some se nada dele aparece)
buscaLid.addEventListener('input', () => {
    const termo = normal(buscaLid.value);
    let achou = 0;
    for (const grupo of listaLid.querySelectorAll('.prog-ops-grupo')) {
        let doGrupo = 0;
        for (const linha of grupo.querySelectorAll('.prog-op')) {
            linha.hidden = termo !== '' && !linha.dataset.busca.includes(termo);
            if (!linha.hidden) doGrupo++;
        }
        grupo.hidden = doGrupo === 0;
        achou += doGrupo;
    }
    vazioLid.textContent = 'Nenhuma operação encontrada.';
    vazioLid.hidden = achou > 0;
});

async function salvarLid() {
    const eu = quemSouEu();
    const lider = liderEscolhido();
    const quantas = quantasMudancasLid();
    if (!eu || !lider || quantas === 0) return;
    botaoSalvarLid.disabled = true;
    botaoSalvarLid.textContent = 'Salvando…';
    erroConfig.textContent = '';
    try {
        // Vão TODAS as marcadas (as que não forem o servidor tira da aba)
        const resposta = await salvarLiderOperacao(lider.cracha, [...marcadasLid].sort(porNumero), eu.nome, lider.nome);
        // O servidor devolve a aba já salva; se não vier, acerta aqui
        if (resposta.liderOperacao && Array.isArray(resposta.liderOperacao.lideres)) liderOperacao = resposta.liderOperacao;
        else lider.operacoes = [...marcadasLid].sort(porNumero);
        if (resposta.lideres) lideres = resposta.lideres;   // quem vê cada ordem, na prévia
        const salvo = liderEscolhido();
        marcadasLid = new Set(salvo ? salvo.operacoes : []);
        desenharLid();
        avisarQueSalvou();   // a janela da programação (se estiver aberta) atualiza o aviso e a prévia
        mostrarAviso(`${quantas === 1 ? 'Mudança salva' : quantas + ' mudanças salvas'} (${nomeCurto(lider.nome)}). Vale na próxima vez que ele abrir a lista no app.`);
    } catch (falha) {
        erroConfig.textContent = 'Não salvou: ' + falha.message;
        contarMudancasLid();
    }
}


// ---------- Abertura de OS: campos obrigatórios e vazão por operação (15/12) ----------
// As duas são listas de chaves (liga / desliga), como os centros de custo: mexe, vê o que mudou e salva de uma vez.

// Uma linha com chave (as mesmas classes dos centros de custo, então o visual é o mesmo)
function linhaDeChave(valor, titulo, detalhe, ligado) {
    const linha = criar('label', 'prog-cc');
    const nome = criar('div', 'prog-cc-nome');
    nome.append(criar('strong', '', titulo), criar('small', '', detalhe));
    const chave = criar('input');
    chave.type = 'checkbox';
    chave.setAttribute('role', 'switch');
    chave.value = valor;
    chave.checked = ligado;
    linha.append(nome, criar('span', 'prog-cc-estado'), chave, criar('span', 'prog-chave'));
    return linha;
}

// "mudou: Kaique S., 15/12 às 10:40"
const textoMudou = item => (item.alteradoPor ? 'mudou: ' + nomeCurto(item.alteradoPor) + (item.alteradoEm ? ', ' + quandoCurto(item.alteradoEm) : '') : '');

// O texto quando a lista não tem nada (buscando ou não deu)
function textoSemDados(qual) {
    return carregandoAbertura ? 'Carregando…' : `Não deu para ver ${qual} agora. Feche e abra as configurações de novo.`;
}

// ----- Campos obrigatórios -----
// Na ordem do formulário do app. Servidor antigo manda só alguns: aparecem os que vierem.
const ORDEM_OBR = ['justificativa', 'pea', 'fazenda', 'talhoes', 'data', 'centro_custo', 'operacao', 'equipamentos', 'insumos', 'dose', 'observacao'];
const NOTAS_OBR = {
    justificativa: 'quando o líder responde NÃO à programação',
    insumos: 'só nas operações que usam insumo',
    dose: 'de cada insumo que o líder adicionar'
};
const avisoObr = document.getElementById('obr-aviso');
const listaObr = document.getElementById('obr-lista');
const vazioObr = document.getElementById('obr-vazio');
const infoObr = document.getElementById('obr-info');
const botaoSalvarObr = document.getElementById('obr-salvar');

const obrAgora = id => (escolhaObr.has(id) ? escolhaObr.get(id) : obrigatorios[id].obrigatorio);
const mudancasObr = () => (obrigatorios ? ORDEM_OBR.filter(id => obrigatorios[id] && obrAgora(id) !== obrigatorios[id].obrigatorio) : []);

function desenharObr() {
    listaObr.replaceChildren();
    const ids = obrigatorios ? ORDEM_OBR.filter(id => obrigatorios[id]) : [];
    listaObr.hidden = ids.length === 0;
    vazioObr.hidden = ids.length > 0;
    vazioObr.textContent = textoSemDados('os campos obrigatórios');
    for (const id of ids) {
        const campo = obrigatorios[id];
        const detalhe = [NOTAS_OBR[id], textoMudou(campo)].filter(Boolean);
        // A vazão não tem chave aqui (é por operação): uma linha com o atalho, no lugar dela no formulário
        if (id === 'observacao' && vazao) listaObr.append(linhaDaVazao());
        listaObr.append(linhaDeChave(id, campo.nome, detalhe.join(' · '), obrAgora(id)));
    }
    contarObr();
}

// "Vazão (m³/ha) · obrigatória nas 4 operações marcadas    Escolher operações ›"
function linhaDaVazao() {
    const pedem = vazao.filter(o => o.pedeVazao).length;
    const linha = criar('div', 'prog-cc cfg-atalho');
    const nome = criar('div', 'prog-cc-nome');
    nome.append(criar('strong', '', 'Vazão (m³/ha)'), criar('small', '', pedem === 0
        ? 'nenhuma operação pede vazão'
        : pedem === 1 ? 'obrigatória na operação marcada' : `obrigatória nas ${pedem} operações marcadas`));
    const botao = criar('button', 'prog-limpar', 'Escolher operações ›');
    botao.type = 'button';
    botao.addEventListener('click', () => mostrarSecao('vaz'));
    linha.append(nome, botao);
    return linha;
}

// Combinações que não funcionam como parecem, e o que acontece com a OS que chega sem um campo essencial
function avisosObr() {
    if (!obrigatorios) return [];
    const opcional = id => !!obrigatorios[id] && !obrAgora(id);
    const avisos = [];
    if (opcional('fazenda') && !opcional('talhoes')) avisos.push('Fazenda opcional só funciona com Talhões opcional também: no app, os talhões vêm da fazenda.');
    if (opcional('centro_custo') && !opcional('operacao')) avisos.push('Centro de custo opcional só funciona com Operação opcional também: no app, as operações vêm do centro de custo.');
    if (opcional('operacao')) avisos.push('OS sem operação: o app não cobra insumo nem vazão, porque isso depende da operação.');
    if (opcional('centro_custo') && opcional('operacao')) avisos.push('OS sem centro de custo: o app não cobra a escolha pela lista da programação.');
    if (['fazenda', 'talhoes', 'centro_custo', 'operacao'].some(opcional)) avisos.push('Se a OS chegar sem fazenda, talhões, centro de custo ou operação, o analista completa em Editar antes de lançar.');
    return avisos;
}

function contarObr() {
    for (const chave of listaObr.querySelectorAll('input')) {
        const linha = chave.closest('.prog-cc');
        linha.querySelector('.prog-cc-estado').textContent = chave.checked ? 'Obrigatório' : 'Opcional';
        linha.classList.toggle('ligado', chave.checked);
        linha.classList.toggle('mudou', chave.checked !== obrigatorios[chave.value].obrigatorio);
    }
    const avisos = avisosObr();
    avisoObr.hidden = avisos.length === 0;
    avisoObr.replaceChildren(...avisos.map(texto => criar('li', '', texto)));
    const lista = mudancasObr();
    botaoSalvarObr.disabled = lista.length === 0;
    botaoSalvarObr.textContent = lista.length === 0 ? 'Salvar' : 'Salvar ' + plural(lista.length, 'mudança', 'mudanças');
    atualizarMenu();
    if (lista.length === 0) {
        const ids = obrigatorios ? ORDEM_OBR.filter(id => obrigatorios[id]) : [];
        infoObr.replaceChildren(ids.length ? `${ids.filter(id => obrigatorios[id].obrigatorio).length} de ${ids.length} obrigatórios na abertura.` : '');
        return;
    }
    // "PEA: obrigatório, Equipamentos: opcional e mais 2"
    const partes = lista.map(id => obrigatorios[id].nome.replace(/ \(.*\)$/, '') + (obrAgora(id) ? ': obrigatório' : ': opcional'));
    const texto = partes.slice(0, 2).join(', ') + (partes.length > 2 ? ` e mais ${partes.length - 2}` : '');
    const desfazer = criar('button', 'prog-limpar', 'Desfazer');
    desfazer.type = 'button';
    desfazer.addEventListener('click', () => { escolhaObr.clear(); desenharObr(); });
    infoObr.replaceChildren(criar('strong', '', plural(lista.length, 'mudança', 'mudanças')), ' · ' + texto + ' ', desfazer);
}

listaObr.addEventListener('change', evento => {
    const id = evento.target.value;
    if (evento.target.checked === obrigatorios[id].obrigatorio) escolhaObr.delete(id);
    else escolhaObr.set(id, evento.target.checked);
    contarObr();
});

async function salvarObr() {
    const eu = quemSouEu();
    const quantas = mudancasObr().length;
    if (!eu || quantas === 0) return;
    const campos = {};
    ORDEM_OBR.filter(id => obrigatorios[id]).forEach(id => { campos[id] = obrAgora(id); });
    botaoSalvarObr.disabled = true;
    botaoSalvarObr.textContent = 'Salvando…';
    erroConfig.textContent = '';
    try {
        const resposta = await salvarObrigatorios(campos, eu.nome);
        if (resposta.obrigatorios) obrigatorios = resposta.obrigatorios;
        else ORDEM_OBR.forEach(id => { if (obrigatorios[id]) obrigatorios[id] = { ...obrigatorios[id], obrigatorio: campos[id] }; });
        escolhaObr.clear();
        desenharObr();
        mostrarAviso(`${quantas === 1 ? 'Mudança salva' : quantas + ' mudanças salvas'}. Vale nas próximas aberturas de OS (o app pega quando abrir com internet).`);
    } catch (falha) {
        erroConfig.textContent = 'Não salvou: ' + falha.message;
        contarObr();
    }
}

// ----- Vazão por operação -----
const listaVaz = document.getElementById('vaz-lista');
const vazioVaz = document.getElementById('vaz-vazio');
const infoVaz = document.getElementById('vaz-info');
const buscaVaz = document.getElementById('vaz-busca');
const botaoSalvarVaz = document.getElementById('vaz-salvar');
const filtrosVaz = document.querySelector('#config-vaz .cfg-filtro');

const vazAgora = o => (escolhaVaz.has(o.codigo) ? escolhaVaz.get(o.codigo) : o.pedeVazao);
const mudancasVaz = () => (vazao || []).filter(o => vazAgora(o) !== o.pedeVazao);

function desenharVaz() {
    listaVaz.replaceChildren();
    const todas = vazao || [];
    // O filtro "Pedem vazão" olha como está agora (com o que ainda não foi salvo)
    const lista = filtroVaz === 'pedem' ? todas.filter(vazAgora) : todas;
    document.getElementById('vaz-n-todas').textContent = vazao ? todas.length : '';
    document.getElementById('vaz-n-pedem').textContent = vazao ? todas.filter(vazAgora).length : '';
    for (const botao of filtrosVaz.querySelectorAll('button')) botao.setAttribute('aria-pressed', String(botao.dataset.filtro === filtroVaz));
    filtrosVaz.hidden = !vazao;
    buscaVaz.hidden = !vazao;
    listaVaz.hidden = lista.length === 0;
    vazioVaz.hidden = lista.length > 0;
    vazioVaz.textContent = !vazao ? textoSemDados('as operações')
        : filtroVaz === 'pedem' ? 'Nenhuma operação pede vazão ainda. Em "Todas", ligue as que pedem.' : 'Nenhuma operação encontrada.';
    for (const o of lista) {
        const detalhe = [o.centros && o.centros.length ? o.centros.join(', ') : '', textoMudou(o)].filter(Boolean).join(' · ');
        const linha = linhaDeChave(o.codigo, `${o.codigo} · ${o.descricao || ''}`, detalhe, vazAgora(o));
        linha.dataset.busca = normal(o.codigo + ' ' + o.descricao);
        listaVaz.append(linha);
    }
    filtrarVaz();
    contarVaz();
}

function filtrarVaz() {
    const termo = normal(buscaVaz.value);
    let achou = 0;
    for (const linha of listaVaz.querySelectorAll('.prog-cc')) {
        linha.hidden = termo !== '' && !linha.dataset.busca.includes(termo);
        if (!linha.hidden) achou++;
    }
    if (vazao && listaVaz.children.length > 0) {
        vazioVaz.hidden = achou > 0;
        if (achou === 0) vazioVaz.textContent = 'Nenhuma operação encontrada.';
    }
}

function contarVaz() {
    for (const chave of listaVaz.querySelectorAll('input')) {
        const o = vazao.find(x => x.codigo === chave.value);
        const linha = chave.closest('.prog-cc');
        linha.querySelector('.prog-cc-estado').textContent = chave.checked ? 'Pede vazão' : 'Sem vazão';
        linha.classList.toggle('ligado', chave.checked);
        linha.classList.toggle('mudou', chave.checked !== o.pedeVazao);
    }
    const lista = mudancasVaz();
    botaoSalvarVaz.disabled = lista.length === 0;
    botaoSalvarVaz.textContent = lista.length === 0 ? 'Salvar' : 'Salvar ' + plural(lista.length, 'mudança', 'mudanças');
    atualizarMenu();
    if (!vazao) { infoVaz.replaceChildren(''); return; }
    const pedem = vazao.filter(vazAgora).length;
    if (lista.length === 0) {
        infoVaz.replaceChildren(`${pedem} de ${vazao.length} operações pedem vazão.`);
        return;
    }
    // "2104 passa a pedir vazão, 1165 deixa de pedir"
    const partes = lista.map(o => o.codigo + (vazAgora(o) ? ' passa a pedir vazão' : ' deixa de pedir'));
    const texto = partes.slice(0, 2).join(', ') + (partes.length > 2 ? ` e mais ${partes.length - 2}` : '');
    const desfazer = criar('button', 'prog-limpar', 'Desfazer');
    desfazer.type = 'button';
    desfazer.addEventListener('click', () => { escolhaVaz.clear(); desenharVaz(); });
    infoVaz.replaceChildren(criar('strong', '', plural(lista.length, 'mudança', 'mudanças')), ' · ' + texto + ' ', desfazer);
}

listaVaz.addEventListener('change', evento => {
    const o = vazao.find(x => x.codigo === evento.target.value);
    if (evento.target.checked === o.pedeVazao) escolhaVaz.delete(o.codigo);
    else escolhaVaz.set(o.codigo, evento.target.checked);
    document.getElementById('vaz-n-pedem').textContent = vazao.filter(vazAgora).length;
    contarVaz();   // não tira a linha da tela no filtro "Pedem vazão" (só ao trocar o filtro)
});
buscaVaz.addEventListener('input', filtrarVaz);
filtrosVaz.addEventListener('click', evento => {
    const botao = evento.target.closest('button');
    if (!botao || botao.dataset.filtro === filtroVaz) return;
    filtroVaz = botao.dataset.filtro;
    desenharVaz();
});

async function salvarVaz() {
    const eu = quemSouEu();
    const quantas = mudancasVaz().length;
    if (!eu || quantas === 0) return;
    const ligadas = vazao.filter(vazAgora).map(o => o.codigo);   // vão todas as que pedem; as outras o servidor marca NÃO
    botaoSalvarVaz.disabled = true;
    botaoSalvarVaz.textContent = 'Salvando…';
    erroConfig.textContent = '';
    try {
        const resposta = await salvarVazao(ligadas, eu.nome);
        vazao = Array.isArray(resposta.vazao) ? resposta.vazao : vazao.map(o => ({ ...o, pedeVazao: vazAgora(o) }));
        escolhaVaz.clear();
        desenharVaz();
        desenharObr();   // o atalho da vazão mostra quantas operações pedem
        mostrarAviso(`${quantas === 1 ? 'Mudança salva' : quantas + ' mudanças salvas'}. Vale nas próximas aberturas de OS (o app pega quando abrir com internet).`);
    } catch (falha) {
        erroConfig.textContent = 'Não salvou: ' + falha.message;
        contarVaz();
    }
}

// ---------- Fechar ----------
// O que ainda não foi salvo: "2 mudanças na lista no app e 1 mudança nas operações de Fulano" ('' = nada)
function textoPendentes() {
    const cc = mudancas().length;
    const lid = quantasMudancasLid();
    const obr = mudancasObr().length;
    const vaz = mudancasVaz().length;
    if (cc + lid + obr + vaz === 0) return '';
    const partes = [];
    if (cc) partes.push(`${plural(cc, 'mudança', 'mudanças')} na lista no app`);
    if (lid) partes.push(`${plural(lid, 'mudança', 'mudanças')} nas operações de ${nomeCurto(liderEscolhido().nome)}`);
    if (obr) partes.push(`${plural(obr, 'mudança', 'mudanças')} nos campos obrigatórios`);
    if (vaz) partes.push(`${plural(vaz, 'mudança', 'mudanças')} na vazão`);
    const juntas = partes.length > 1 ? partes.slice(0, -1).join(', ') + ' e ' + partes.at(-1) : partes[0];
    return `${juntas} ${cc + lid + obr + vaz === 1 ? 'não foi salva' : 'não foram salvas'}.`;
}

// Com mudança sem salvar, pergunta antes de fechar (senão ela se perde)
function podeFechar() {
    const pendentes = textoPendentes();
    return !pendentes || confirm(pendentes + '\n\nFechar mesmo assim? Elas se perdem.');
}

document.getElementById('config-x').addEventListener('click', () => { if (podeFechar()) dialogo.close(); });
dialogo.addEventListener('cancel', evento => {   // o Esc também pergunta
    if (!podeFechar()) evento.preventDefault();
});

// ---------- Botões ----------
document.getElementById('btn-configuracoes').addEventListener('click', () => abrirConfiguracoes());
botaoSalvarCC.addEventListener('click', salvarCC);
botaoSalvarLid.addEventListener('click', salvarLid);
botaoSalvarObr.addEventListener('click', salvarObr);
botaoSalvarVaz.addEventListener('click', salvarVaz);