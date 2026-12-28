// =============================================================
// programacao.js: a janela "Programação da semana" do painel.
// Duas colunas (04/12):
//   - esquerda: as últimas programações lançadas (uma por programa) e o lugar para soltar o arquivo novo;
//   - direita: os talhões (Em colheita: marcar e liberar; Liberados: mudar a área para tratar) ou, com um
//     arquivo escolhido, a prévia dele.
// Equipamentos (09/12): coluna opcional no fim do .xlsx ("35020 6115J [10240204 TRATOR LEVE - TRATOS CS], ...").
// Centros de custo e Líderes e operações (que ficavam na engrenagem do topo) foram para a tela Configurações
//   (configuracoes.js, 15/12). Aqui ficou só o aviso "N operações sem líder · Configurar", que abre lá.
// Ordens da aérea (15/12): a aérea SOMA a cada envio. O cartão da esquerda mostra quantas ordens estão valendo e
//   abre, à direita, a lista delas com a situação no app; o analista marca e tira as que saem.
// Sequência da aérea (28/12): a coluna SEQ da aérea vai para o servidor (3, 3.1, 3.2…) e aparece na prévia;
//   talhões da mesma ordem em sequências diferentes não aparecem na prévia: vão para o console do navegador
//   (F12 › Console), para quem programa.
// O .xlsx é lido aqui no navegador (ler-xlsx.js) e conferido com as listas do app;
// o servidor só guarda. Três programações (14/12): tratos, aérea e fertirrigação. O painel reconhece
// o formato pela aba do arquivo, a analista confirma na prévia, e o envio troca só a daquele programa.
// =============================================================
import { enviarProgramacao, infoProgramacao, buscarListas, liberarTalhoes, ajustarAreaTalhoes, ordensAerea, tirarOrdensAerea } from './api.js';
import { quemSouEu } from './usuario.js';
import { criar, mostrarAviso, formatarHa, lerEquipamentos } from './util.js';
import { lerXlsx } from './ler-xlsx.js';
import { normal, semFazenda, bonito, nomeCurto, plural, dataCurta, quandoCurto } from './textos.js';
import { abrirConfiguracoes } from './configuracoes.js';

const dialogo = document.getElementById('dialogo-programacao');
const entrada = document.getElementById('programacao-arquivo');
const atual = document.getElementById('programacao-atual');
const solta = document.getElementById('programacao-solta');
const escolhido = document.getElementById('programacao-escolhido');
const erro = document.getElementById('programacao-erro');
const painelColheita = document.getElementById('programacao-colheita');
const painelPrevia = document.getElementById('programacao-previa');
const resumo = document.getElementById('programacao-resumo');
const botaoEnviar = document.getElementById('programacao-enviar');
const listaColheita = document.getElementById('colheita-lista');
const busca = document.getElementById('colheita-busca');
const botaoLiberar = document.getElementById('colheita-liberar');
const infoColheita = document.getElementById('colheita-info');
// Engrenagem e tela de configurações (14/12)
const avisoSemLider = document.getElementById('programacao-semlider');   // "2 operações sem líder · Configurar"
// Ordens da aérea (15/12)
const painelAerea = document.getElementById('programacao-aerea');
const listaAerea = document.getElementById('aerea-lista');
const vazioAerea = document.getElementById('aerea-vazio');
const buscaAerea = document.getElementById('aerea-busca');
const contadorAerea = document.getElementById('aerea-contador');
const infoAerea = document.getElementById('aerea-info');
const botaoTirar = document.getElementById('aerea-tirar');

// Os formatos de arquivo que o painel conhece (14/12). Cada um diz:
//   aba: o nome da aba com a programação (sem acento, em maiúsculas, sem espaço sobrando);
//   programa: de qual programação o arquivo é, até a analista trocar na prévia;
//   colunas: nome no .xlsx → nome que vai para o servidor (as outras colunas são ignoradas);
//   opcionais: se faltar, vai vazio; fa: a coluna da F.A (para achar o cabeçalho);
//   reconhece (22/12, opcional): (abas, cabeçalho) → por que o arquivo é deste formato ('' = não é).
//   Vale o primeiro formato da lista que servir.
const FORMATOS = [
    {
        // Fertirrigação (22/12): a mesma aba e as mesmas colunas dos tratos, mais a VAZÃO VINHAÇA (m³/ha).
        // Vem antes dos tratos e é reconhecida pela aba FERTIRRIGAÇÃO ou pela coluna da vazão; sem isso,
        // o arquivo entraria como tratos e, enviado assim, apagaria a programação de tratos.
        // A vazão ainda não vai para o servidor (veio vazia no modelo de 21/12).
        nome: 'fertirrigação',
        aba: 'RECOMENDACOES LINHA A LINHA',
        programa: 'FERTIRRIGACAO',
        fa: 'F.A',
        reconhece: (abas, cab) => abas.some(n => normal(n) === 'FERTIRRIGACAO') ? 'aba FERTIRRIGAÇÃO'
            : cab.some(c => c.startsWith('VAZAO VINHACA')) ? 'coluna VAZÃO VINHAÇA' : '',
        colunas: {
            'SEQ': 'SEQ', 'OPERACAO': 'OPERACAO', 'DESCRICAO OPERACAO': 'DESCRICAO_OPERACAO',
            'CENTRO DE CUSTO': 'CENTRO_CUSTO', 'F.A': 'FA', 'DESCRICAO FAZENDA': 'FAZENDA', 'TALHAO': 'TALHAO',
            'AREA A REALIZAR': 'AREA', 'COD INSUMO': 'COD_INSUMO', 'INSUMO': 'INSUMO', 'DOSE': 'DOSE',
            'UNIDADE': 'UNIDADE', 'FORA DA FAIXA': 'FORA_DA_FAIXA', 'SITUACAO COLHEITA': 'STATUS',
            'EQUIPAMENTOS': 'EQUIPAMENTOS'
        },
        opcionais: ['FORA DA FAIXA', 'EQUIPAMENTOS']
    },
    {
        nome: 'tratos',
        aba: 'RECOMENDACOES LINHA A LINHA',
        programa: 'TRATOS',
        fa: 'F.A',
        colunas: {
            'SEQ': 'SEQ', 'OPERACAO': 'OPERACAO', 'DESCRICAO OPERACAO': 'DESCRICAO_OPERACAO',
            'CENTRO DE CUSTO': 'CENTRO_CUSTO', 'F.A': 'FA', 'DESCRICAO FAZENDA': 'FAZENDA', 'TALHAO': 'TALHAO',
            'AREA A REALIZAR': 'AREA', 'COD INSUMO': 'COD_INSUMO', 'INSUMO': 'INSUMO', 'DOSE': 'DOSE',
            'UNIDADE': 'UNIDADE', 'FORA DA FAIXA': 'FORA_DA_FAIXA', 'SITUACAO COLHEITA': 'STATUS',
            'EQUIPAMENTOS': 'EQUIPAMENTOS'
        },
        opcionais: ['FORA DA FAIXA', 'EQUIPAMENTOS']   // programação sem equipamento continua valendo
    },
    {
        // Aplicação aérea e drone: a pessoa sobe do jeito que já faz. Sem UNIDADE (vem do cadastro de insumos)
        // e, no lugar da SITUAÇÃO COLHEITA, a ORDEM DE CORTE (A = aberta, F = fechada).
        // SEQ (28/12): a sequência da programação, com casa decimal (3, 3.1, 3.2…); antes era ignorada.
        nome: 'aérea',
        aba: 'RECOMENDACAO',
        programa: 'AEREA',
        fa: 'FA',
        colunas: {
            'SEQ': 'SEQ',
            'OPERACAO': 'OPERACAO', 'DESCRICAO OPERACAO': 'DESCRICAO_OPERACAO', 'CENTRO DE CUSTO': 'CENTRO_CUSTO',
            'FA': 'FA', 'FAZENDA': 'FAZENDA', 'TALHAO': 'TALHAO', 'AREA A REALIZAR': 'AREA',
            'CODIGO': 'COD_INSUMO', 'DESCRICAO': 'INSUMO', 'DOSE': 'DOSE',
            'EQUIPAMENTO': 'EQUIPAMENTOS', 'ORDEM DE CORTE': 'STATUS'
        },
        opcionais: ['EQUIPAMENTO']
    }
];

// As três programações e o nome bonito de cada uma
const PROGRAMAS = [['TRATOS', 'Tratos'], ['AEREA', 'Aérea'], ['FERTIRRIGACAO', 'Fertirrigação']];
const nomeDoPrograma = codigo => (PROGRAMAS.find(p => p[0] === codigo) || [codigo, codigo])[1];

// Todo valor que o servidor espera numa linha (o que o formato não tem vai vazio)
const CAMPOS = ['SEQ', 'OPERACAO', 'DESCRICAO_OPERACAO', 'CENTRO_CUSTO', 'FA', 'FAZENDA', 'TALHAO', 'AREA',
    'COD_INSUMO', 'INSUMO', 'DOSE', 'UNIDADE', 'FORA_DA_FAIXA', 'STATUS', 'EQUIPAMENTOS'];

let linhas = [];    // o que vai para o servidor (uma por operação × fazenda × talhão × insumo)
let lideres = null; // { '1046': ['AIRTON ...', ...] } da aba LIDER X OPERACAO (null = não deu para ver)
let listas = null;  // fazendas, operações e insumos do app (para conferir)
let carregando = null;  // a busca acima; o arquivo espera ela terminar antes de conferir
let enviadaEm = null;   // quando foi enviada a programação que está valendo (para o "substitui a de…")
// As três programações como estão no servidor: [{ programa, nome, linhas, enviadaEm, enviadaPor, emColheita }]
// (null = servidor antigo, sem programas)
let programasInfo = null;
let formatoDoArquivo = null;    // o formato reconhecido no arquivo escolhido (um item de FORMATOS)
let programaEscolhido = 'TRATOS';   // de qual programação o arquivo é (a analista pode trocar na prévia)
let motivoDoFormato = '';   // por que o painel achou que é dessa programação ("aba FERTIRRIGAÇÃO"), para a prévia
// Aérea (15/12): as ordens que já estão valendo, como o info_programacao manda (para a prévia saber o que se repete),
// e a lista com a situação no app (rota ordens_aerea, lida quando abre "Ver ordens da aérea")
let ordensDaAereaInfo = [];
let ordensDaAereaLista = null;
let marcadasAerea = new Set();   // os ids das ordens marcadas para tirar
// Das configurações (como está salvo; quem muda é a tela Configurações), para a prévia e o aviso de cima
let centrosDeCusto = null;   // [{ codigo, descricao, ordens, usaLista, ... }] (null = não deu para ver)
// Líderes e operações: { lideres: [{ cracha, nome, operacoes: ['1004', ...] }], operacoes: [{ codigo, descricao, ordens }] }
let liderOperacao = null;    // a aba LIDER X OPERACAO como está salva (null = não deu para ver)

// ---------- Textos (normal, bonito, nomeCurto, plural… vêm do textos.js) ----------
// "35020 6115J" → "35020": o número da frota identifica o equipamento
const frotaDe = nome => (String(nome || '').match(/^\s*(\d+)/) || [])[1] || '';

// A sequência de uma linha do arquivo como número (vazia ou texto = 0). A aérea tem casa decimal: 3.1, 3.2…
const seqDaLinha = l => {
    const n = Number(String(l.SEQ ?? '').trim().replace(',', '.'));
    return String(l.SEQ ?? '').trim() !== '' && Number.isFinite(n) && n > 0 ? n : 0;
};

// A sequência como o app mostra (28/12): inteira "3ª"; com casa decimal "3,1" (como no Excel, sem o "ª")
const textoDaSeq = seq => {
    const n = Math.round(Number(seq) * 100) / 100;
    return Number.isInteger(n) ? n + 'ª' : String(n).replace('.', ',');
};

// O equipamento está no cadastro do app? Pelo nome igual; se não, pelo número da frota (o mesmo jeito do app)
function equipamentoNoCadastro(nome) {
    if (!listas || !Array.isArray(listas.equipamentos)) return true;   // sem o cadastro, não dá para conferir
    const alvo = normal(nome);
    if (listas.equipamentos.some(e => normal(e.nome) === alvo)) return true;
    const frota = frotaDe(nome);
    return frota !== '' && listas.equipamentos.filter(e => frotaDe(e.nome) === frota).length === 1;
}
// Uma linha do cartão da esquerda (servidor antigo): rótulo cinza à esquerda, valor em negrito à direita
function linhaDoCartao(rotulo, valor, classe) {
    const div = criar('div', 'prog-linha');
    div.append(criar('span', '', rotulo), criar('strong', classe || '', valor));
    return div;
}

// ---------- Abrir ----------
async function abrir() {
    if (!quemSouEu()) {
        mostrarAviso('Entre no portal antes de subir a programação.', 'alerta');
        return;
    }
    tirarArquivo();
    dialogo.showModal();
    carregando = carregar();
}

// O que está valendo, quem faz cada operação e as listas do app
async function carregar() {
    desenharAtual(null, 'Vendo as últimas programações lançadas…');
    try {
        const info = await infoProgramacao();
        lideres = info.lideres || null;
        enviadaEm = info.enviadaEm || null;
        programasInfo = Array.isArray(info.programas) ? info.programas : null;
        ordensDaAereaInfo = Array.isArray(info.ordensAerea) ? info.ordensAerea : [];
        centrosDeCusto = Array.isArray(info.centrosDeCusto) ? info.centrosDeCusto : null;
        liderOperacao = info.liderOperacao && Array.isArray(info.liderOperacao.lideres) ? info.liderOperacao : null;
        desenharAtual(info);
        guardarTalhoes(info.emColheita || [], Array.isArray(info.liberados) ? info.liberados : null);
    } catch (falha) {
        lideres = null;
        centrosDeCusto = null;
        liderOperacao = null;
        desenharAtual(null, 'Não deu para ver as últimas programações lançadas.');
        guardarTalhoes([], null);
    }
    atualizarAvisoSemLider();   // "2 operações sem líder · Configurar" no topo (ou nada)
    try {
        if (!listas) listas = await buscarListas();
    } catch (falha) {
        listas = null;   // sem as listas, só não confere fazenda/operação/insumo
    }
}

// ---------- Esquerda: as últimas programações lançadas ----------
// Servidor novo (14/12): um bloco por programação (Tratos, Aérea, Fertirrigação), com data, quem enviou,
// linhas e talhões em colheita. Servidor antigo: o cartão de antes, com a única programação.
function desenharAtual(info, mensagem) {
    if (info && Array.isArray(info.programas)) {
        desenharUltimas(info.programas);
        return;
    }
    const titulo = criar('h3', '', info ? 'Uma lançada' : 'Últimas lançadas');
    if (!info) {
        atual.replaceChildren(titulo, criar('p', 'prog-dica', mensagem));
        return;
    }
    if (!info.enviadaEm) {
        atual.replaceChildren(titulo, criar('p', 'prog-dica', 'Ainda não tem nenhuma programação enviada.'));
        return;
    }
    const emColheita = (info.emColheita || []).length;
    const por = linhaDoCartao('Por', nomeCurto(info.enviadaPor || '—'));
    por.title = info.enviadaPor || '';   // o nome inteiro, com o mouse em cima
    atual.replaceChildren(
        titulo,
        linhaDoCartao('Enviada', quandoCurto(info.enviadaEm)),
        por,
        linhaDoCartao('Linhas', String(info.linhas ?? '—')),
        linhaDoCartao('Em colheita', emColheita ? plural(emColheita, 'talhão', 'talhões') : 'nenhum', emColheita ? 'ambar' : '')
    );
}

function desenharUltimas(programas) {
    const blocos = programas.map(p => {
        const bloco = criar('div', 'prog-ultima');
        const topo = criar('div', 'prog-ultima-topo');
        topo.append(criar('strong', '', p.nome));
        bloco.dataset.programa = p.programa;
        if (!p.enviadaEm && !p.linhas) {
            bloco.append(topo, criar('small', '', 'Ainda não enviada'));
            return bloco;
        }
        if (p.soma) {   // aérea: soma a cada envio; mostra quantas ordens estão valendo e abre a lista delas
            topo.append(p.ordens
                ? criar('span', 'verde', plural(p.ordens, 'ordem valendo', 'ordens valendo'))
                : criar('span', '', 'nenhuma ordem valendo'));
            const quando = criar('span', '', [p.enviadaEm ? quandoCurto(p.enviadaEm) : '', p.enviadaPor ? nomeCurto(p.enviadaPor) : '']
                .filter(Boolean).join(' · '));
            quando.title = p.enviadaPor || '';
            bloco.append(topo, quando);
            if (p.ordens) {
                const ver = criar('button', 'prog-ver', 'Ver ordens da aérea');
                ver.type = 'button';
                ver.addEventListener('click', abrirAerea);
                bloco.append(ver);
            }
            return bloco;
        }
        topo.append(p.emColheita
            ? criar('span', 'ambar', `${p.emColheita} em colheita`)
            : criar('span', '', 'nenhum em colheita'));
        const quando = criar('span', '', [p.enviadaEm ? quandoCurto(p.enviadaEm) : '', p.enviadaPor ? nomeCurto(p.enviadaPor) : '']
            .filter(Boolean).join(' · ') || '—');
        quando.title = p.enviadaPor || '';   // o nome inteiro, com o mouse em cima
        bloco.append(topo, quando, criar('small', '', plural(p.linhas, 'linha', 'linhas')));
        return bloco;
    });
    atual.replaceChildren(criar('h3', '', 'Últimas lançadas'), ...blocos);
}

// ---------- Direita: os talhões da programação ----------
// Duas abas:
//   - Em colheita: ordem de corte aberta. O líder vê, mas não abre OS neles. Quando a ordem de corte encerra,
//     a analista marca e libera. Ao marcar, aparece a "área para tratar" (já com a área toda): se só parte do
//     talhão vai ser tratada (danos, encerramento parcial), troca o número antes de liberar (15/12).
//   - Liberados (15/12): os que já saíram da colheita, com a área que os líderes veem. Marca, troca a área e salva.
// A área vale para todas as operações do talhão, nas três programações, até subirem aquela programação de novo.
// Servidor antigo (sem a área): só a aba Em colheita, do jeito de antes.
const abaColheita = document.getElementById('aba-colheita');
const abaLiberados = document.getElementById('aba-liberados');
const explicaTalhoes = document.getElementById('colheita-explica');
const textoExplica = document.getElementById('colheita-explica-texto');
const vazioTalhoes = document.getElementById('colheita-vazio');

let talhoesEmColheita = [];   // [{ fa, fazenda, talhao, status, area, areaArquivo, ajustada, ajustadaEm, ajustadaPor, aberta, abertaPor }]
let talhoesLiberados = null;  // os mesmos campos, sem status (null = servidor antigo)
let abaTalhoes = 'colheita';  // 'colheita' ou 'liberados' (continua a mesma depois de salvar)
let talhaoPorChave = new Map();     // 'F.A|talhão' → o talhão, da aba que está na tela
const areasDigitadas = new Map();   // 'F.A|talhão' → o que a analista digitou (sobrevive a redesenhar)

// O que o servidor mandou; desenha a aba que estava aberta
function guardarTalhoes(emColheita, liberados) {
    talhoesEmColheita = emColheita;
    talhoesLiberados = liberados;
    if (!talhoesLiberados) abaTalhoes = 'colheita';
    areasDigitadas.clear();
    desenharTalhoes();
}

// 12 → "12,00" (sem o "ha")
const numeroHa = n => Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// "12,5" / "12.5" / " 12 " → 12.5 · vazio ou texto → NaN
function lerArea(texto) {
    let t = String(texto ?? '').trim();
    if (!t) return NaN;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');   // 1.234,5 → 1234.5
    return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Math.round(Number(t) * 100) / 100 : NaN;
}

// O talhão tem a área? (o servidor antigo não manda)
const temArea = t => t && typeof t.area === 'number' && typeof t.areaArquivo === 'number';

// A área digitada de um talhão: { valor, erro, mudou (≠ a que os líderes veem), ajustada (< a do arquivo) }
// Não pode: zero, passar da área do arquivo, nem ficar menor que o já aberto em OS (a OS ficaria fora da programação)
function estadoDaArea(t, texto) {
    const valor = lerArea(texto);
    if (!(valor > 0)) return { valor, erro: 'a área precisa ser maior que zero', mudou: false, ajustada: false };
    if (valor > t.areaArquivo + 0.005) return { valor, erro: 'passa de ' + formatarHa(t.areaArquivo), mudou: false, ajustada: false };
    const mudou = Math.abs(valor - t.area) > 0.005;
    // Só quando você troca o número: deixar como está nunca é erro
    if (mudou && t.aberta > 0 && valor < t.aberta - 0.005) {
        return { valor, erro: `já abriram ${formatarHa(t.aberta)} em OS: não pode ficar menor`, mudou: false, ajustada: false };
    }
    return { valor, erro: '', mudou, ajustada: valor < t.areaArquivo - 0.005 };
}

// "ajustada 15/12 · Kaique S."
const textoDoAjuste = t => ['ajustada', t.ajustadaEm ? dataCurta(t.ajustadaEm) : '', t.ajustadaPor ? '· ' + nomeCurto(t.ajustadaPor) : '']
    .filter(Boolean).join(' ');

function desenharTalhoes() {
    const liberados = abaTalhoes === 'liberados';
    const lista = (liberados ? talhoesLiberados : talhoesEmColheita) || [];
    const comArea = lista.some(temArea);

    // As abas e os números
    abaLiberados.hidden = !talhoesLiberados;
    abaColheita.setAttribute('aria-pressed', String(!liberados));
    abaLiberados.setAttribute('aria-pressed', String(liberados));
    document.getElementById('colheita-contador').textContent = talhoesEmColheita.length;
    document.getElementById('liberados-contador').textContent = talhoesLiberados ? talhoesLiberados.length : 0;

    // O texto de cima e o de vazio, conforme a aba
    explicaTalhoes.hidden = lista.length === 0;
    explicaTalhoes.classList.toggle('liberados', liberados);
    if (liberados) {
        textoExplica.replaceChildren('Talhões que já saíram da colheita, com a área que os líderes veem. Em ',
            criar('span', 'prog-pilula-ambar', 'âmbar'),
            ' os que tiveram a área ajustada. Clique no talhão para mudar. Vale até subirem essa programação de novo.');
    } else {
        textoExplica.textContent = 'A ordem de corte desses talhões ainda está aberta: os líderes veem, mas não abrem OS neles. ' +
            'Vale para as três programações. ' + (comArea
                ? 'Ao marcar, confira a área para tratar: se só parte do talhão vai ser tratada (danos, encerramento parcial), troque o número.'
                : 'Quando a ordem de corte encerrar, marque e libere.');
    }
    vazioTalhoes.hidden = lista.length > 0;
    vazioTalhoes.textContent = liberados ? 'Nenhum talhão liberado na programação.'
        : 'Nenhum talhão em colheita: os líderes podem abrir OS em todos os talhões da programação.';
    busca.hidden = lista.length === 0;
    busca.value = '';
    listaColheita.replaceChildren();
    listaColheita.hidden = lista.length === 0;
    talhaoPorChave = new Map();

    // Uma linha por fazenda: caixinha de marcar todos, nome e os talhões em botões (embaixo, a área dos marcados)
    const porFazenda = new Map();
    for (const t of lista) {
        if (!porFazenda.has(t.fa)) porFazenda.set(t.fa, { fazenda: t.fazenda, talhoes: [] });
        porFazenda.get(t.fa).talhoes.push(t);
    }
    for (const [fa, { fazenda, talhoes }] of porFazenda) {
        const linha = criar('div', 'prog-fazenda');
        linha.dataset.busca = normal(fa + ' ' + fazenda);
        linha.dataset.talhoes = talhoes.map(t => String(t.talhao)).join(' ');

        const todos = criar('input');
        todos.type = 'checkbox';
        todos.className = 'prog-todos';
        todos.title = 'Marcar todos os talhões desta fazenda';
        todos.setAttribute('aria-label', 'Marcar todos os talhões de ' + fazenda);

        const nome = criar('div', 'prog-fazenda-nome');
        nome.append(criar('strong', '', semFazenda(fazenda)), criar('small', '', `${fa} · ${plural(talhoes.length, 'talhão', 'talhões')}`));

        const chips = criar('div', 'prog-chips');
        for (const t of talhoes) {
            const chave = fa + '|' + t.talhao;
            talhaoPorChave.set(chave, t);
            // Liberados: o talhão mostra a área ("Talhão 4 · 18,37 ha"; ajustada: "Talhão 13 · 12,00 de 25,30 ha", em âmbar)
            const ajustada = liberados && temArea(t) && t.ajustada;
            const chip = criar('label', 'prog-chip' + (ajustada ? ' ajustada' : ''));
            const marcar = criar('input');
            marcar.type = 'checkbox';
            marcar.value = chave;
            marcar.dataset.fazenda = semFazenda(fazenda);
            const texto = !liberados || !temArea(t) ? 'Talhão ' + t.talhao
                : ajustada ? `Talhão ${t.talhao} · ${numeroHa(t.area)} de ${formatarHa(t.areaArquivo)}`
                : `Talhão ${t.talhao} · ${formatarHa(t.area)}`;
            chip.append(marcar, criar('span', '', texto));
            chips.append(chip);
        }
        linha.append(todos, nome, chips, criar('div', 'prog-areas'));
        listaColheita.append(linha);
    }
    contarMarcados();
}

// Embaixo da fazenda, uma linha por talhão marcado: "Talhão 13 · área para tratar [12,00] ha de 25,30 ha · nota".
// Reaproveita as linhas que já estão (quem está digitando não perde o lugar); as desmarcadas saem.
function sincronizarAreas(linhaFazenda) {
    const caixa = linhaFazenda.querySelector('.prog-areas');
    const existentes = new Map([...caixa.children].map(l => [l.dataset.chave, l]));
    const quero = [...linhaFazenda.querySelectorAll('.prog-chip input:checked')].map(c => c.value)
        .filter(chave => temArea(talhaoPorChave.get(chave)));
    if ([...existentes.keys()].join(',') === quero.join(',')) return;   // nada mudou: não mexe (quem digita não perde o foco)
    for (const [chave, linha] of existentes) {
        if (!quero.includes(chave)) { linha.remove(); areasDigitadas.delete(chave); }
    }
    caixa.replaceChildren(...quero.map(chave => existentes.get(chave) || linhaDaArea(chave)));
}

function linhaDaArea(chave) {
    const t = talhaoPorChave.get(chave);
    const linha = criar('div', 'prog-area');
    linha.dataset.chave = chave;
    const rotulo = criar('span', 'prog-area-rotulo');
    rotulo.append(criar('strong', '', 'Talhão ' + t.talhao), ' · área para tratar');
    const campo = criar('label', 'prog-area-campo');
    const entrada = criar('input');
    entrada.type = 'text';
    entrada.inputMode = 'decimal';
    entrada.autocomplete = 'off';
    entrada.value = areasDigitadas.get(chave) ?? numeroHa(t.area);
    entrada.dataset.chave = chave;
    entrada.setAttribute('aria-label', `Área para tratar do talhão ${t.talhao} (${semFazenda(t.fazenda)}), em hectares`);
    campo.append(entrada, criar('span', '', 'ha'));
    // "de 25,30 ha" e, se já abriram OS no talhão, "· 10,00 já abertos" (com quem abriu ao passar o mouse)
    const de = criar('span', 'prog-area-de', 'de ' + formatarHa(t.areaArquivo));
    if (t.aberta > 0) {
        const aberto = criar('span', 'prog-area-aberta', ` · ${numeroHa(t.aberta)} já abertos`);
        aberto.title = 'Em OS, por ' + String(t.abertaPor || '').split(', ').map(nomeCurto).join(', ');
        de.append(aberto);
    }
    linha.append(rotulo, campo, de, criar('span', 'prog-area-nota'));
    atualizarNota(linha);
    return linha;
}

// A nota do lado e a cor da linha, conforme o que foi digitado
function atualizarNota(linha) {
    const t = talhaoPorChave.get(linha.dataset.chave);
    const e = estadoDaArea(t, linha.querySelector('input').value);
    linha.classList.toggle('erro', Boolean(e.erro));
    linha.classList.toggle('ajustada', !e.erro && e.ajustada);
    let nota;
    if (e.erro) nota = e.erro;
    else if (abaTalhoes === 'colheita') nota = e.ajustada ? `ajustada: os líderes veem ${formatarHa(e.valor)}` : 'a área toda';
    else if (!e.mudou) nota = t.ajustada ? textoDoAjuste(t) : 'a área toda';
    else if (!e.ajustada) nota = `volta para a área toda (era ${numeroHa(t.area)})`;
    else nota = `era ${numeroHa(t.area)}` + (t.ajustada ? ` (${textoDoAjuste(t)})` : '');
    linha.querySelector('.prog-area-nota').textContent = nota;
}

// Os talhões marcados, com o estado da área de cada um
function marcadosComArea() {
    return [...listaColheita.querySelectorAll('.prog-chip input:checked')].map(m => {
        const t = talhaoPorChave.get(m.value);
        const linha = listaColheita.querySelector(`.prog-area[data-chave="${CSS.escape(m.value)}"]`);
        const e = linha && temArea(t) ? estadoDaArea(t, linha.querySelector('input').value) : null;
        return { chave: m.value, fazenda: m.dataset.fazenda, t, e };
    });
}

// "Coroados 13 e 14, Sao Bento 9"
function nomesDosTalhoes(marcados) {
    const porFazenda = new Map();
    for (const m of marcados) {
        const nome = bonito(m.fazenda);
        if (!porFazenda.has(nome)) porFazenda.set(nome, []);
        porFazenda.get(nome).push(m.t.talhao);
    }
    const partes = [...porFazenda].map(([nome, ts]) => nome + ' ' + (ts.length > 1 ? ts.slice(0, -1).join(', ') + ' e ' + ts.at(-1) : ts[0]));
    return partes.slice(0, 3).join(', ') + (partes.length > 3 ? ` e mais ${partes.length - 3}` : '');
}

// Marcou, desmarcou ou digitou: a caixinha "todos" de cada fazenda, as linhas de área, o rodapé e o botão
function contarMarcados() {
    for (const linha of listaColheita.querySelectorAll('.prog-fazenda')) {
        const caixas = [...linha.querySelectorAll('.prog-chip input')];
        const marcadas = caixas.filter(c => c.checked).length;
        const todos = linha.querySelector('.prog-todos');
        todos.checked = marcadas === caixas.length;
        todos.indeterminate = marcadas > 0 && marcadas < caixas.length;
        sincronizarAreas(linha);
    }
    const marcados = marcadosComArea();
    const comErro = marcados.filter(m => m.e && m.e.erro).length;
    const limpar = criar('button', 'prog-limpar', 'Limpar');
    limpar.type = 'button';
    limpar.addEventListener('click', () => {
        listaColheita.querySelectorAll('input:checked').forEach(c => { c.checked = false; });
        areasDigitadas.clear();
        contarMarcados();
    });
    const aviso = comErro ? [' · ', criar('span', 'prog-info-erro', comErro === 1 ? 'confira a área em vermelho' : 'confira as áreas em vermelho')] : [];

    if (abaTalhoes === 'colheita') {
        botaoLiberar.disabled = marcados.length === 0 || comErro > 0;
        botaoLiberar.textContent = marcados.length === 0 ? 'Liberar' : 'Liberar ' + plural(marcados.length, 'talhão', 'talhões');
        if (marcados.length === 0) {
            infoColheita.replaceChildren('Marque os talhões cuja ordem de corte encerrou.');
            return;
        }
        const ajustadas = marcados.filter(m => m.e && !m.e.erro && m.e.ajustada).length;
        infoColheita.replaceChildren(criar('strong', '', plural(marcados.length, 'talhão marcado', 'talhões marcados')),
            ' · ' + nomesDosTalhoes(marcados),
            ajustadas ? ` · ${plural(ajustadas, 'com área ajustada', 'com área ajustada')}` : '', ...aviso, ' ', limpar);
        return;
    }

    // Liberados: salva só as áreas que mudaram
    const mudadas = marcados.filter(m => m.e && !m.e.erro && m.e.mudou);
    botaoLiberar.disabled = mudadas.length === 0 || comErro > 0;
    botaoLiberar.textContent = mudadas.length === 0 ? 'Salvar' : 'Salvar ' + plural(mudadas.length, 'área', 'áreas');
    if (marcados.length === 0) {
        infoColheita.replaceChildren('Clique no talhão para mudar a área para tratar.');
        return;
    }
    if (mudadas.length === 0) {
        infoColheita.replaceChildren(criar('strong', '', plural(marcados.length, 'talhão marcado', 'talhões marcados')),
            comErro ? '' : ' · troque a área e salve', ...aviso, ' ', limpar);
        return;
    }
    const detalhe = mudadas.length === 1
        ? ` · Talhão ${mudadas[0].t.talhao}: ${numeroHa(mudadas[0].t.area)} → ${numeroHa(mudadas[0].e.valor)} ha`
        : ' · ' + nomesDosTalhoes(mudadas);
    infoColheita.replaceChildren(criar('strong', '', plural(mudadas.length, 'área mudada', 'áreas mudadas')), detalhe, ...aviso, ' ', limpar);
}

listaColheita.addEventListener('change', evento => {
    if (evento.target.closest('.prog-area')) return;   // o campo da área conta no "input", abaixo
    // A caixinha da fazenda marca ou desmarca todos os talhões dela
    if (evento.target.classList.contains('prog-todos')) {
        const linha = evento.target.closest('.prog-fazenda');
        linha.querySelectorAll('.prog-chip input').forEach(c => { c.checked = evento.target.checked; });
    }
    contarMarcados();
});

// Digitou a área: guarda (para não perder ao redesenhar), acerta a nota e o rodapé
listaColheita.addEventListener('input', evento => {
    const linha = evento.target.closest('.prog-area');
    if (!linha) return;
    areasDigitadas.set(linha.dataset.chave, evento.target.value);
    atualizarNota(linha);
    contarMarcados();
});

// Busca: fazenda (nome ou código) ou número do talhão
busca.addEventListener('input', () => {
    const termo = normal(busca.value);
    for (const linha of listaColheita.querySelectorAll('.prog-fazenda')) {
        const achou = !termo || linha.dataset.busca.includes(termo) || linha.dataset.talhoes.split(' ').includes(termo);
        linha.hidden = !achou;
    }
});

// Troca de aba: o que estava marcado (e digitado) na outra não vem junto
function trocarAbaTalhoes(qual) {
    if (qual === abaTalhoes) return;
    abaTalhoes = qual;
    areasDigitadas.clear();
    erro.textContent = '';
    desenharTalhoes();
}
abaColheita.addEventListener('click', () => trocarAbaTalhoes('colheita'));
abaLiberados.addEventListener('click', () => trocarAbaTalhoes('liberados'));

// Em colheita → Liberar (com a área de quem teve a área trocada)
async function liberar() {
    const eu = quemSouEu();
    const marcados = marcadosComArea();
    if (!eu || marcados.length === 0 || marcados.some(m => m.e && m.e.erro)) return;
    const pedido = marcados.map(m => {
        const [fa] = m.chave.split('|');
        const item = { fa, talhao: String(m.t.talhao) };
        if (m.e && m.e.mudou) item.area = m.e.valor;   // só manda a área quando mudou
        return item;
    });
    const ajustadas = pedido.filter(p => 'area' in p).length;
    botaoLiberar.disabled = true;
    botaoLiberar.textContent = 'Liberando…';
    erro.textContent = '';
    try {
        await liberarTalhoes(pedido, eu.nome);
        const n = pedido.length;
        const comArea = !ajustadas ? '' : ajustadas === n ? (n === 1 ? ' com a área ajustada' : ' com as áreas ajustadas') : ` (${ajustadas} com área ajustada)`;
        mostrarAviso(`${n === 1 ? 'Talhão liberado' : n + ' talhões liberados'}${comArea}. Os líderes já podem abrir OS.`);
        await carregar();   // busca de novo: os liberados saem da lista
    } catch (falha) {
        erro.textContent = 'Não liberou: ' + falha.message;
        contarMarcados();
    }
}

// Liberados → Salvar as áreas que mudaram
async function salvarAreas() {
    const eu = quemSouEu();
    const marcados = marcadosComArea();
    if (marcados.some(m => m.e && m.e.erro)) return;
    const mudadas = marcados.filter(m => m.e && m.e.mudou);
    if (!eu || mudadas.length === 0) return;
    const pedido = mudadas.map(m => ({ fa: m.chave.split('|')[0], talhao: String(m.t.talhao), area: m.e.valor }));
    botaoLiberar.disabled = true;
    botaoLiberar.textContent = 'Salvando…';
    erro.textContent = '';
    try {
        await ajustarAreaTalhoes(pedido, eu.nome);
        mostrarAviso(`${pedido.length === 1 ? 'Área salva' : pedido.length + ' áreas salvas'}. Os líderes já veem a área nova.`);
        await carregar();
    } catch (falha) {
        erro.textContent = 'Não salvou: ' + falha.message;
        contarMarcados();
    }
}

// O botão verde do rodapé faz o que a aba pede
const acaoDosTalhoes = () => (abaTalhoes === 'liberados' ? salvarAreas() : liberar());

// ---------- Qual painel aparece à direita ----------
// 'colheita' (o normal), 'previa' (escolheu um arquivo) ou 'aerea' (as ordens da aérea)
function mostrarPainel(qual) {
    painelColheita.hidden = qual !== 'colheita';
    painelPrevia.hidden = qual !== 'previa';
    painelAerea.hidden = qual !== 'aerea';
    atual.querySelector('.prog-ultima[data-programa="AEREA"]')?.classList.toggle('ativo', qual === 'aerea');
}

const voltar = () => mostrarPainel(linhas.length > 0 ? 'previa' : 'colheita');

// ---------- Configurações (centros de custo e líderes ficam na tela Configurações, 15/12) ----------
// Na prévia: a ordem desse centro de custo aparece na lista do app? (vale o que está SALVO)
const ccUsaLista = codigo => (centrosDeCusto || []).some(cc => cc.codigo === String(codigo).trim() && cc.usaLista);

// Operações da programação que está valendo que nenhum líder faz (essas ordens ninguém vê no app)
function operacoesSemLider() {
    if (!liderOperacao) return [];
    const feitas = new Set(liderOperacao.lideres.flatMap(l => l.operacoes));
    return liderOperacao.operacoes.filter(o => o.ordens > 0 && !feitas.has(o.codigo));
}

// O aviso do topo, no lugar da engrenagem: "2 operações sem líder · Configurar" (some quando não tem)
function atualizarAvisoSemLider() {
    const semLider = operacoesSemLider();
    avisoSemLider.hidden = semLider.length === 0;
    document.getElementById('programacao-semlider-texto').textContent =
        plural(semLider.length, 'operação sem líder', 'operações sem líder');
    avisoSemLider.title = semLider.length
        ? `Ninguém vê no app as ordens destas operações da programação: ${semLider.map(o => o.codigo).join(', ')}. Clique para escolher o líder.`
        : '';
}

// Clicou no aviso: abre Configurações › Líderes e operações com o que esta janela já buscou (não espera de novo)
avisoSemLider.addEventListener('click', () => abrirConfiguracoes('lid', { centrosDeCusto, liderOperacao, lideres }));

// Salvou alguma coisa nas Configurações: pega o que está salvo agora, acerta o aviso e, com arquivo escolhido, a prévia
document.addEventListener('configuracoes-salvas', evento => {
    const { centrosDeCusto: ccs, liderOperacao: lid, lideres: quem } = evento.detail;
    if (ccs) centrosDeCusto = ccs;
    if (lid) liderOperacao = lid;
    if (quem) lideres = quem;
    atualizarAvisoSemLider();
    if (linhas.length > 0) desenharResumo(conferir());
});

// ---------- Ordens da aérea: ver a situação no app e tirar as que saem (15/12) ----------
// Abre pelo "Ver ordens da aérea" do cartão da esquerda. A lista vem da rota ordens_aerea (lê as aberturas).
async function abrirAerea() {
    marcadasAerea = new Set();
    buscaAerea.value = '';
    mostrarPainel('aerea');
    listaAerea.replaceChildren();
    contadorAerea.hidden = true;
    vazioAerea.hidden = false;
    vazioAerea.textContent = 'Carregando as ordens da aérea…';
    contarAerea();
    try {
        const dados = await ordensAerea();
        ordensDaAereaLista = dados && Array.isArray(dados.ordens) ? dados.ordens : [];
    } catch (falha) {
        ordensDaAereaLista = null;
        vazioAerea.textContent = 'Não deu para ver as ordens da aérea agora: ' + falha.message;
        return;
    }
    desenharAerea();
}

// "não aberta" · "parcial · faltam 12,00 ha" · "já aberta por Ana, Caio S."
function textoDaSituacao(o) {
    if (o.situacao === 'aberta') return 'já aberta' + (o.abertaPor ? ' por ' + o.abertaPor.split(', ').map(nomeCurto).join(', ') : '');
    if (o.situacao === 'parcial') return 'parcial · faltam ' + formatarHa(o.falta);
    return 'não aberta';
}

// Uma linha por ordem: caixinha, operação e fazenda, talhões e área, quando subiu e a situação no app
function desenharAerea() {
    const lista = ordensDaAereaLista || [];
    contadorAerea.hidden = lista.length === 0;
    contadorAerea.textContent = String(lista.length);
    listaAerea.replaceChildren();
    vazioAerea.hidden = lista.length > 0;
    vazioAerea.textContent = 'Nenhuma ordem da aérea valendo. Quando subirem um arquivo da aérea, as ordens aparecem aqui.';
    if (lista.length > 0) {
        const cabecalho = criar('div', 'prog-aer-cab');
        for (const titulo of ['', 'Ordem', 'Talhões · área', 'Subiu', 'Situação no app']) cabecalho.append(criar('span', '', titulo));
        const caixa = criar('div', 'prog-aer-lista');
        for (const o of lista) {
            const linha = criar('label', 'prog-aer');
            linha.dataset.busca = normal(`${o.operacao} ${o.descricao} ${o.fazenda} ${o.fa}`);
            const marcar = criar('input');
            marcar.type = 'checkbox';
            marcar.value = o.id;
            marcar.checked = marcadasAerea.has(o.id);
            const nome = criar('span', 'prog-aer-nome');
            const forte = criar('strong');
            forte.append(criar('b', '', o.operacao), ' · ' + (o.descricao || ''));
            nome.append(forte, criar('small', '', `${o.fazenda} · F.A ${o.fa}`));
            linha.append(
                marcar,
                nome,
                criar('span', 'prog-aer-tal', `${o.talhoes.map(t => t.talhao).join(', ')} · ${formatarHa(o.area)}`),
                criar('span', '', o.enviadaEm ? dataCurta(o.enviadaEm) : '—'),
                criar('span', 'prog-sit ' + (o.situacao || 'nao'), textoDaSituacao(o))
            );
            caixa.append(linha);
        }
        listaAerea.append(cabecalho, caixa);
    }
    filtrarAerea();
    contarAerea();
}

// Busca por operação, nome, fazenda ou F.A
function filtrarAerea() {
    if (!ordensDaAereaLista || ordensDaAereaLista.length === 0) return;
    const termo = normal(buscaAerea.value);
    let achou = 0;
    for (const linha of listaAerea.querySelectorAll('.prog-aer')) {
        linha.hidden = termo !== '' && !linha.dataset.busca.includes(termo);
        if (!linha.hidden) achou++;
    }
    vazioAerea.hidden = achou > 0;
    if (achou === 0) vazioAerea.textContent = 'Nenhuma ordem encontrada.';
}

// Marcou ou desmarcou: fundo da linha, rodapé e o botão "Tirar N ordens"
function contarAerea() {
    for (const caixa of listaAerea.querySelectorAll('.prog-aer input')) caixa.closest('.prog-aer').classList.toggle('marcada', caixa.checked);
    const n = marcadasAerea.size;
    botaoTirar.disabled = n === 0;
    botaoTirar.textContent = n ? 'Tirar ' + plural(n, 'ordem', 'ordens') : 'Tirar as marcadas';
    if (n) infoAerea.replaceChildren(criar('strong', '', plural(n, 'marcada', 'marcadas')), ' · somem da lista dos líderes na hora');
    else infoAerea.replaceChildren(ordensDaAereaLista && ordensDaAereaLista.length ? 'Marque as ordens que vão sair da lista.' : '');
}

listaAerea.addEventListener('change', evento => {
    const caixa = evento.target;
    if (!caixa.matches('.prog-aer input')) return;
    if (caixa.checked) marcadasAerea.add(caixa.value);
    else marcadasAerea.delete(caixa.value);
    contarAerea();
});
buscaAerea.addEventListener('input', filtrarAerea);

// Tirar: pergunta com a lista do que sai; depois atualiza o cartão e a lista
async function tirarAerea() {
    const eu = quemSouEu();
    const ids = [...marcadasAerea];
    if (!eu || ids.length === 0) return;
    const saem = (ordensDaAereaLista || []).filter(o => marcadasAerea.has(o.id));
    const quais = saem.slice(0, 6).map(o => `• ${o.operacao} · ${o.fazenda}`).join('\n') + (saem.length > 6 ? `\n• e mais ${saem.length - 6}` : '');
    const ok = confirm(`Tirar ${plural(ids.length, 'ordem', 'ordens')} da programação da aérea?\n\n${quais}\n\n` +
        'Elas somem da lista dos líderes na hora. Para voltar, só subindo de novo num arquivo da aérea.');
    if (!ok) return;
    botaoTirar.disabled = true;
    botaoTirar.textContent = 'Tirando…';
    erro.textContent = '';
    try {
        const resposta = await tirarOrdensAerea(ids, eu.nome);
        mostrarAviso(`${plural(resposta.tiradas ?? ids.length, 'ordem tirada', 'ordens tiradas')} da programação da aérea.`);
        await carregar();     // o cartão da esquerda ("N ordens valendo") e o que a prévia sabe
        await abrirAerea();   // a lista de novo, já sem as tiradas
    } catch (falha) {
        erro.textContent = 'Não tirou: ' + falha.message;
        contarAerea();
    }
}

// ---------- Arquivo novo ----------
// Sem arquivo: o quadro de soltar à esquerda e os talhões em colheita à direita
function tirarArquivo() {
    linhas = [];
    entrada.value = '';
    resumo.replaceChildren();
    erro.textContent = '';
    botaoEnviar.disabled = true;
    solta.hidden = false;
    escolhido.hidden = true;
    mostrarPainel('colheita');
}

async function lerArquivo(arquivo) {
    tirarArquivo();
    if (!/\.xlsx$/i.test(arquivo.name)) {
        erro.textContent = 'Escolha o arquivo .xlsx da programação.';
        return;
    }
    let abas;
    try {
        abas = await lerXlsx(arquivo);
    } catch (falha) {
        erro.textContent = 'Não deu para ler este arquivo. Ele é um .xlsx do Excel?';
        return;
    }

    // Qual formato: o da aba que o arquivo tem ("RECOMENDAÇÕES LINHA A LINHA" = tratos; "RECOMENDAÇÃO " = aérea).
    // A fertirrigação tem a mesma aba dos tratos: quem decide é o reconhece() dela (aba FERTIRRIGAÇÃO ou vazão)
    const nomes = Object.keys(abas);
    let abaProg = null;
    formatoDoArquivo = null;
    motivoDoFormato = '';
    for (const formato of FORMATOS) {
        const aba = nomes.find(n => normal(n) === formato.aba);
        if (!aba) continue;
        const motivo = formato.reconhece ? formato.reconhece(nomes, cabecalhoDe(abas[aba], formato.fa)) : 'aba ' + aba.trim();
        if (!motivo) continue;
        abaProg = aba;
        formatoDoArquivo = formato;
        motivoDoFormato = motivo;
        break;
    }
    if (!formatoDoArquivo) {
        erro.textContent = 'Não achei a aba da programação no arquivo: "RECOMENDAÇÕES LINHA A LINHA" (tratos e fertirrigação) ou "RECOMENDAÇÃO" (aérea).';
        return;
    }
    const { colunas, opcionais } = formatoDoArquivo;

    // Cabeçalho: a primeira linha com "OPERAÇÃO" e a coluna da F.A
    const tabela = abas[abaProg];
    const iCab = tabela.findIndex(l => l.map(normal).includes('OPERACAO') && l.map(normal).includes(formatoDoArquivo.fa));
    const cab = iCab === -1 ? [] : tabela[iCab].map(normal);
    const faltam = Object.keys(colunas).filter(c => !cab.includes(c) && !opcionais.includes(c));
    if (faltam.length > 0) {
        erro.textContent = 'Faltam colunas na aba "' + abaProg.trim() + '": ' + faltam.join(', ') + '.';
        return;
    }

    const coluna = nome => cab.indexOf(nome);
    linhas = tabela.slice(iCab + 1)
        .filter(l => l[coluna('OPERACAO')] !== '' && l[coluna(formatoDoArquivo.fa)] !== '' && l[coluna('TALHAO')] !== ''
            && l[coluna('OPERACAO')] !== undefined)
        .map(l => {
            const linha = {};
            for (const campo of CAMPOS) linha[campo] = '';
            for (const [nome, campo] of Object.entries(colunas)) {
                const i = coluna(nome);
                linha[campo] = i === -1 ? '' : (l[i] ?? '');   // célula vazia no fim da linha não existe: vira ''
            }
            if (typeof linha.FAZENDA === 'string') linha.FAZENDA = linha.FAZENDA.trim();   // " FAZENDA X " → "FAZENDA X"
            // Sequência digitada como texto ("3,1" ou "3.1") vai como número: na planilha do Google, um texto
            // desses pode virar outra coisa
            if (typeof linha.SEQ === 'string' && /^\s*\d+([.,]\d+)?\s*$/.test(linha.SEQ)) linha.SEQ = Number(linha.SEQ.trim().replace(',', '.'));
            return linha;
        });
    if (linhas.length === 0) {
        erro.textContent = 'A aba "' + abaProg.trim() + '" está vazia.';
        return;
    }
    if (formatoDoArquivo.programa === 'AEREA') ajustarAerea();
    // Talhões da mesma ordem em sequências diferentes: fora da prévia (pedido do Kaique, 28/12), só no
    // console do navegador (F12 › Console), uma vez por arquivo escolhido
    for (const aviso of avisosDaSequencia()) console.info('[Programação] ' + aviso);

    await carregando;   // se escolheu o arquivo rápido, espera chegar quem faz cada operação e as listas
    if (formatoDoArquivo.programa === 'AEREA') unidadesDoCadastro();
    programaEscolhido = formatoDoArquivo.programa;   // a analista pode trocar na prévia
    // Esquerda: o cartão do arquivo; direita: a prévia
    document.getElementById('programacao-nome').textContent = arquivo.name;
    document.getElementById('programacao-nome').title = arquivo.name;
    document.getElementById('programacao-linhas').textContent = plural(linhas.length, 'linha lida', 'linhas lidas');
    solta.hidden = true;
    escolhido.hidden = false;
    mostrarPainel('previa');
    desenharResumo(conferir());
    botaoEnviar.disabled = false;
}

// O cabeçalho de uma aba: a primeira linha com "OPERAÇÃO" e a coluna da F.A, sem acento e em maiúsculas
// (vazio se não achar)
function cabecalhoDe(tabela, fa) {
    const i = tabela.findIndex(l => l.map(normal).includes('OPERACAO') && l.map(normal).includes(fa));
    return i === -1 ? [] : tabela[i].map(normal);
}

// Aérea: o centro de custo vem "260101- TRATOS CANA SOCA" (fica só o número, como nos tratos) e a
// ORDEM DE CORTE vira a situação do talhão: A (aberta) = em colheita; F (fechada) ou vazio = liberado
function ajustarAerea() {
    for (const l of linhas) {
        const cc = String(l.CENTRO_CUSTO).match(/^\s*(\d+)/);
        if (cc) l.CENTRO_CUSTO = cc[1];
        const oc = normal(l.STATUS);
        l.STATUS = oc === '' || oc === 'F' ? '' : oc === 'A' ? 'EM PROCESSO DE COLHEITA' : 'ORDEM DE CORTE ' + oc;
    }
}

// Aérea: o arquivo não tem a UNIDADE; vem do cadastro de insumos do app, pelo código
// (insumo fora do cadastro fica sem unidade, e o conferir() já avisa)
function unidadesDoCadastro() {
    if (!listas) return;
    for (const l of linhas) {
        const insumo = listas.insumos.find(i => String(i.cod) === String(l.COD_INSUMO));
        if (insumo && !l.UNIDADE) l.UNIDADE = insumo.un || '';
    }
}

// Rodapé da prévia: o que este envio troca e o que continua.
// Ex.: "Substitui a programação AÉREA de 14/12 · a de TRATOS (10/12) continua valendo"
function textoSubstitui() {
    if (!programasInfo) {   // servidor antigo: um envio substitui tudo
        return enviadaEm ? `Substitui a programação de ${dataCurta(enviadaEm)} · os líderes veem na hora` : 'Os líderes veem na hora';
    }
    const nome = nomeDoPrograma(programaEscolhido).toUpperCase();
    const esta = programasInfo.find(p => p.programa === programaEscolhido);
    if (esta && esta.soma) {   // aérea: o envio soma às ordens que já estão
        const repetidos = repetidosDaAerea();
        let texto = esta.ordens
            ? `Soma às ${plural(esta.ordens, 'ordem', 'ordens')} da ${nome} que já estão`
            : esta.linhas > 0 || esta.enviadaEm ? `Soma à programação ${nome} (nenhuma ordem valendo agora)` : `Primeira programação ${nome}`;
        if (repetidos.talhoes === 1) texto += ' · 1 talhão repetido troca o antigo';
        if (repetidos.talhoes > 1) texto += ` · ${repetidos.talhoes} talhões repetidos trocam os antigos`;
        return texto + ' · os líderes veem na hora';
    }
    const outras = programasInfo.filter(p => p.programa !== programaEscolhido && p.linhas > 0)
        .map(p => `${p.nome.toUpperCase()}${p.enviadaEm ? ' (' + dataCurta(p.enviadaEm) + ')' : ''}`);
    const primeiro = esta && esta.linhas > 0
        ? `Substitui a programação ${nome}${esta.enviadaEm ? ' de ' + dataCurta(esta.enviadaEm) : ''}`
        : `Primeira programação ${nome}`;
    if (outras.length === 0) return primeiro + ' · os líderes veem na hora';
    return primeiro + ' · ' + (outras.length === 1
        ? `a de ${outras[0]} continua valendo`
        : `as de ${outras.slice(0, -1).join(', ')} e ${outras.at(-1)} continuam valendo`);
}

// Talhão "01" = "1" (o mesmo jeito do servidor)
const chaveDoTalhao = talhao => {
    const t = String(talhao ?? '').trim();
    return /^\d+$/.test(t) ? String(parseInt(t, 10)) : t.toUpperCase();
};

// Aérea: quais talhões do arquivo novo já estão na programação (esses trocam as linhas antigas)
// → { talhoes: 2, ordens: ['2104 na FAZENDA X'] }
function repetidosDaAerea() {
    const ja = new Set();
    for (const o of ordensDaAereaInfo) for (const t of o.talhoes) ja.add(`${o.operacao}|${o.fa}|${chaveDoTalhao(t.talhao)}`);
    const talhoes = new Set();
    const ordens = new Map();
    for (const l of linhas) {
        const chave = `${String(l.OPERACAO).trim()}|${String(l.FA).trim()}|${chaveDoTalhao(l.TALHAO)}`;
        if (!ja.has(chave)) continue;
        talhoes.add(chave);
        ordens.set(`${l.OPERACAO}|${l.FA}`, `${l.OPERACAO} na ${l.FAZENDA}`);
    }
    return { talhoes: talhoes.size, ordens: [...ordens.values()] };
}

// Na prévia da aérea: a caixa azul "A aérea soma: as N ordens que já estão continuam…" (null se não cabe)
function caixaDaSoma() {
    const esta = programasInfo && programasInfo.find(p => p.programa === programaEscolhido);
    if (!esta || !esta.soma || !esta.ordens) return null;
    const repetidos = repetidosDaAerea();
    let texto = `A aérea soma: ${esta.ordens === 1 ? 'a ordem que já está continua' : `as ${esta.ordens} ordens que já estão continuam`}.`;
    if (repetidos.ordens.length) {
        const quais = repetidos.ordens.slice(0, 3).join(', ') + (repetidos.ordens.length > 3 ? ` e mais ${repetidos.ordens.length - 3}` : '');
        texto += ` ${quais} já ${repetidos.ordens.length === 1 ? 'estava' : 'estavam'}: os talhões que vierem de novo trocam as linhas antigas.`;
    }
    const caixa = criar('p', 'prog-soma');
    caixa.append(painelAerea.querySelector('.prog-explica svg').cloneNode(true), criar('span', '', texto));
    return caixa;
}

// Em cima da prévia: Tratos | Aérea | Fertirrigação (o reconhecido pelo arquivo já vem marcado)
function desenharEscolhaDoPrograma() {
    const caixa = criar('div', 'prog-programa');
    const linha = criar('div', 'prog-programa-linha');
    const grupo = criar('div', 'prog-segmento');
    grupo.setAttribute('role', 'group');
    grupo.setAttribute('aria-label', 'Programação deste arquivo');
    for (const [codigo, nome] of PROGRAMAS) {
        const botao = criar('button', '', nome);
        botao.type = 'button';
        botao.setAttribute('aria-pressed', String(codigo === programaEscolhido));
        botao.addEventListener('click', () => {
            programaEscolhido = codigo;
            desenharResumo(conferir());
            resumo.querySelector('.prog-segmento [aria-pressed="true"]')?.focus();   // o foco continua no botão
        });
        grupo.append(botao);
    }
    linha.append(criar('span', '', 'Programação'), grupo);
    const dica = programaEscolhido === formatoDoArquivo.programa
        ? `Reconhecida pela ${motivoDoFormato} do arquivo. Se não for, troque aqui antes de enviar.`
        : `Trocada à mão: pela ${motivoDoFormato}, o arquivo é de ${nomeDoPrograma(formatoDoArquivo.programa)}.`;
    caixa.append(linha, criar('small', '', dica));
    return caixa;
}

// ---------- Conferir com as listas do app (só avisa, não impede) ----------
function conferir() {
    const avisos = new Set();
    const ops = [...new Set(linhas.map(l => String(l.OPERACAO)))];

    if (!lideres) {
        avisos.add('Não deu para ver a aba LIDER X OPERACAO agora: confira na planilha quem faz cada operação.');
    } else {
        for (const op of ops) {
            if (!lideres[op]) avisos.add(`Operação ${op}: ninguém na aba LIDER X OPERACAO (nenhum líder vai ver essas ordens). Dá para escolher em Ferramentas › Configurações › Líderes e operações.`);
        }
    }
    if (!listas) return [...avisos];

    for (const l of linhas) {
        const faz = listas.fazendas.find(f => String(f.codigo) === String(l.FA));
        if (!faz) {
            avisos.add(`Fazenda ${l.FA} (${l.FAZENDA}) não está no cadastro de talhões: o líder vai ter que escolher a fazenda à mão.`);
        } else if (!faz.talhoes.some(t => String(t.talhao) === String(l.TALHAO))) {
            avisos.add(`Talhão ${l.TALHAO} da fazenda ${l.FA} não está no cadastro de talhões.`);
        }
        const temOp = listas.operacoes.some(o => String(o.operacao).startsWith(l.OPERACAO + '-')
            && String(o.centroCusto).startsWith(l.CENTRO_CUSTO + '-'));
        if (!temOp) avisos.add(`Operação ${l.OPERACAO} no centro de custo ${l.CENTRO_CUSTO} não está na lista de atividades.`);
        if (l.COD_INSUMO !== '' && !listas.insumos.some(i => String(i.cod) === String(l.COD_INSUMO))) {
            avisos.add(`Insumo ${l.COD_INSUMO} (${l.INSUMO}) não está no cadastro de insumos.`);
        }
        for (const eq of lerEquipamentos(l.EQUIPAMENTOS)) {
            if (!equipamentoNoCadastro(eq.nome)) {
                avisos.add(`Equipamento ${eq.nome} não está no cadastro de equipamentos: o líder vai ter que escolher à mão.`);
            }
        }
    }
    return [...avisos];
}

// A ordem (operação + fazenda + centro de custo) com talhões em sequências diferentes: o app junta tudo numa
// OS só, na menor sequência e com os insumos de todos os talhões. Ex. (aérea de 28/12): 2107 na FAZENDA SAO
// FRANCISCO com o talhão 9 na 4.1 e os talhões 2 a 5 na 4.2. Não vai para a prévia; o lerArquivo() escreve no
// console do navegador (para ver: F12 › Console › "[Programação]").
function avisosDaSequencia() {
    const porOrdem = new Map();
    for (const l of linhas) {
        const seq = seqDaLinha(l);
        if (!seq) continue;
        const chave = l.OPERACAO + '|' + l.FA + '|' + l.CENTRO_CUSTO;
        if (!porOrdem.has(chave)) porOrdem.set(chave, { l, seqs: new Map() });
        const seqs = porOrdem.get(chave).seqs;
        if (!seqs.has(seq)) seqs.set(seq, new Set());
        seqs.get(seq).add(String(l.TALHAO));
    }
    const avisos = [];
    for (const { l, seqs } of porOrdem.values()) {
        if (seqs.size < 2) continue;
        const ordem = [...seqs.keys()].sort((a, b) => a - b);
        const partes = ordem.map(s => `${textoDaSeq(s)} (${plural(seqs.get(s).size, 'talhão', 'talhões')}: ${[...seqs.get(s)].join(', ')})`);
        avisos.push(`Ordem ${l.OPERACAO} · ${l.FAZENDA} (F.A ${l.FA}): os talhões vêm em sequências diferentes, ${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}. No app ela é uma OS só, na ${textoDaSeq(ordem[0])}, com os insumos de todos os talhões.`);
    }
    return avisos;
}

// Os nomes de quem faz a operação (aba LIDER X OPERACAO)
function quemFaz(operacao) {
    return (lideres && lideres[String(operacao)]) || [];
}

// ---------- Prévia: o que o arquivo tem ----------
function desenharResumo(avisos) {
    // Ordem = operação + fazenda + centro de custo (igual ao app): a mesma fazenda pode ter
    // talhões em centros de custo diferentes, e cada OS tem um centro de custo só
    const ordens = new Map();
    for (const l of linhas) {
        const chave = l.OPERACAO + '|' + l.FA + '|' + l.CENTRO_CUSTO;
        if (!ordens.has(chave)) ordens.set(chave, { l, seq: 0, talhoes: new Map(), emColheita: new Set(), equipamentos: new Set() });
        const seq = seqDaLinha(l);   // a menor sequência dos talhões da ordem (igual ao servidor)
        if (seq && (!ordens.get(chave).seq || seq < ordens.get(chave).seq)) ordens.get(chave).seq = seq;
        ordens.get(chave).talhoes.set(String(l.TALHAO), Number(l.AREA) || 0);
        for (const eq of lerEquipamentos(l.EQUIPAMENTOS)) ordens.get(chave).equipamentos.add(eq.nome);   // sem repetir
        if (String(l.STATUS ?? '').trim()) ordens.get(chave).emColheita.add(String(l.TALHAO));
    }
    const fazendas = new Set(linhas.map(l => l.FA)).size;
    const operacoes = new Set(linhas.map(l => l.OPERACAO)).size;
    const quantosLideres = new Set([...new Set(linhas.map(l => l.OPERACAO))].flatMap(quemFaz)).size;
    const totalColheita = new Set(linhas.filter(l => String(l.STATUS ?? '').trim()).map(l => l.FA + '|' + l.TALHAO)).size;

    // Os números em cima
    const numeros = criar('div', 'prog-numeros');
    const numero = (valor, rotulo, classe) => {
        const caixa = criar('div', classe || '');
        caixa.append(criar('strong', '', String(valor)), criar('span', '', rotulo));
        numeros.append(caixa);
    };
    numero(ordens.size, ordens.size === 1 ? 'ordem' : 'ordens');
    numero(operacoes, operacoes === 1 ? 'operação' : 'operações');
    numero(fazendas, fazendas === 1 ? 'fazenda' : 'fazendas');
    numero(quantosLideres || '—', 'líderes');
    numero(totalColheita, 'em colheita', totalColheita ? 'ambar' : '');
    resumo.replaceChildren(...[desenharEscolhaDoPrograma(), caixaDaSoma(), numeros].filter(Boolean));
    document.getElementById('programacao-substitui').textContent = textoSubstitui();

    // Os avisos (dá para fechar)
    if (avisos.length > 0) {
        const caixa = criar('details', 'prog-avisos');
        caixa.open = true;
        const lista = criar('ul');
        for (const a of avisos) lista.append(criar('li', '', a));
        caixa.append(criar('summary', '', `⚠ ${plural(avisos.length, 'aviso', 'avisos')} · dá para enviar mesmo assim`), lista);
        resumo.append(caixa);
    }

    // As ordens, uma por linha
    const tabela = criar('table', 'prog-tabela');
    const cabeca = criar('tr');
    const temSeq = [...ordens.values()].some(o => o.seq);   // arquivo sem sequência: só a operação
    for (const titulo of [temSeq ? 'Seq · Op.' : 'Operação', 'Fazenda', 'Talhões · área', 'Líderes', 'Equipamentos']) cabeca.append(criar('th', '', titulo));
    tabela.append(criar('thead'), criar('tbody'));
    tabela.tHead.append(cabeca);
    for (const { l, seq, talhoes, emColheita, equipamentos } of ordens.values()) {
        const quem = quemFaz(l.OPERACAO);
        const area = [...talhoes.values()].reduce((s, a) => s + a, 0);
        const linha = criar('tr');

        const faz = criar('td', '', semFazenda(l.FAZENDA));
        faz.append(criar('small', '', 'CC ' + l.CENTRO_CUSTO));
        // Centro de custo desligado: essa ordem não aparece na lista do app (o líder preenche à mão)
        if (centrosDeCusto && !ccUsaLista(l.CENTRO_CUSTO)) faz.append(criar('span', 'prog-selo cinza', 'preenche à mão'));

        const tal = criar('td', '', `${[...talhoes.keys()].join(', ')} · ${formatarHa(area)}`);
        if (emColheita.size) tal.append(criar('span', 'prog-selo', `${emColheita.size} em colheita`));

        const lid = criar('td', '', quem.length ? quem.slice(0, 2).map(nomeCurto).join(', ') + (quem.length > 2 ? ` +${quem.length - 2}` : '') : '—');
        lid.title = quem.join(', ');   // o nome inteiro de todos, com o mouse em cima

        // Equipamentos: só o número da frota ("35020, 35021, 35022"); o nome inteiro com o mouse em cima
        const frotas = [...equipamentos].map(nome => frotaDe(nome) || nome);
        const equ = criar('td', '', frotas.length ? frotas.slice(0, 4).join(', ') + (frotas.length > 4 ? ` +${frotas.length - 4}` : '') : '—');
        equ.title = [...equipamentos].join('\n');

        // "3ª · 1046", "3,1 · 2107" (espaço que não quebra: a sequência não fica sozinha numa linha)
        const op = seq ? `${textoDaSeq(seq)}\u00a0·\u00a0${l.OPERACAO}` : String(l.OPERACAO);
        linha.append(criar('td', '', op), faz, tal, lid, equ);
        tabela.tBodies[0].append(linha);
    }
    resumo.append(tabela);
}

// ---------- Enviar ----------
async function enviar() {
    const eu = quemSouEu();
    if (!eu || linhas.length === 0) return;
    botaoEnviar.disabled = true;
    botaoEnviar.textContent = 'Enviando…';
    erro.textContent = '';
    try {
        await enviarProgramacao(linhas, eu.nome, programaEscolhido);
        dialogo.close();
        mostrarAviso(`Programação ${nomeDoPrograma(programaEscolhido).toUpperCase()} enviada. Os líderes já veem as ordens no app.`);
    } catch (falha) {
        erro.textContent = 'Não enviou: ' + falha.message;
        botaoEnviar.disabled = false;
    } finally {
        botaoEnviar.textContent = 'Enviar programação';
    }
}

// ---------- Fechar ----------
// (o que não pode se perder sem perguntar, as mudanças nas configurações, agora fica na tela Configurações)
const fechar = () => dialogo.close();

// ---------- Botões ----------
document.getElementById('btn-programacao').addEventListener('click', abrir);
document.getElementById('programacao-fechar').addEventListener('click', fechar);
document.getElementById('programacao-x').addEventListener('click', fechar);
document.getElementById('programacao-cancelar').addEventListener('click', tirarArquivo);
document.getElementById('programacao-trocar').addEventListener('click', () => entrada.click());
entrada.addEventListener('change', () => { if (entrada.files[0]) lerArquivo(entrada.files[0]); });
botaoLiberar.addEventListener('click', acaoDosTalhoes);
botaoEnviar.addEventListener('click', enviar);
botaoTirar.addEventListener('click', tirarAerea);
document.getElementById('aerea-voltar').addEventListener('click', voltar);