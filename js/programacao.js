// =============================================================
// programacao.js: a janela "Programação da semana" do painel.
// Duas colunas (04/12):
//   - esquerda: a última programação lançada e o lugar para soltar o arquivo novo;
//   - direita: os talhões em colheita (marcar e liberar) ou, com um arquivo escolhido, a prévia dele.
// Equipamentos (09/12): coluna opcional no fim do .xlsx ("35020 6115J [10240204 TRATOR LEVE - TRATOS CS], ...").
// Lista no app (09/12): um cartão à esquerda abre, à direita, uma chave por centro de custo.
//   Ligado: o líder escolhe a ordem na lista da programação. Desligado: preenche à mão, como antes.
// O .xlsx é lido aqui no navegador (ler-xlsx.js) e conferido com as listas do app;
// o servidor só guarda. O envio novo substitui o anterior.
// Quem vê cada ordem vem da aba LIDER X OPERACAO da planilha (aqui só mostra).
// =============================================================
import { enviarProgramacao, infoProgramacao, buscarListas, liberarTalhoes, salvarCcProgramacao } from './api.js';
import { quemSouEu } from './usuario.js';
import { criar, mostrarAviso, formatarHa, lerEquipamentos } from './util.js';
import { lerXlsx } from './ler-xlsx.js';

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
const cartaoCC = document.getElementById('programacao-cc-cartao');
const painelCC = document.getElementById('programacao-cc');
const listaCC = document.getElementById('cc-lista');
const buscaCC = document.getElementById('cc-busca');
const botaoSalvarCC = document.getElementById('cc-salvar');
const infoCC = document.getElementById('cc-info');

// A aba do arquivo que tem a programação (nome sem acento, em maiúsculas)
const ABA = 'RECOMENDACOES LINHA A LINHA';

// Colunas dessa aba (nome no .xlsx, sem acento → nome que vai para o servidor); as outras são ignoradas
const COLUNAS = {
    'SEQ': 'SEQ', 'OPERACAO': 'OPERACAO', 'DESCRICAO OPERACAO': 'DESCRICAO_OPERACAO',
    'CENTRO DE CUSTO': 'CENTRO_CUSTO', 'F.A': 'FA', 'DESCRICAO FAZENDA': 'FAZENDA', 'TALHAO': 'TALHAO',
    'AREA A REALIZAR': 'AREA', 'COD INSUMO': 'COD_INSUMO', 'INSUMO': 'INSUMO', 'DOSE': 'DOSE',
    'UNIDADE': 'UNIDADE', 'FORA DA FAIXA': 'FORA_DA_FAIXA', 'SITUACAO COLHEITA': 'STATUS',
    'EQUIPAMENTOS': 'EQUIPAMENTOS'
};
const OPCIONAIS = ['FORA DA FAIXA', 'EQUIPAMENTOS'];   // se faltar, vai vazio (programação sem equipamento continua valendo)

let linhas = [];    // o que vai para o servidor (uma por operação × fazenda × talhão × insumo)
let lideres = null; // { '1046': ['AIRTON ...', ...] } da aba LIDER X OPERACAO (null = não deu para ver)
let listas = null;  // fazendas, operações e insumos do app (para conferir)
let carregando = null;  // a busca acima; o arquivo espera ela terminar antes de conferir
let enviadaEm = null;   // quando foi enviada a programação que está valendo (para o "substitui a de…")
let centrosDeCusto = null;   // como está salvo: [{ codigo, descricao, ordens, usaLista, alteradoPor, alteradoEm }] (null = não deu para ver)
const escolha = new Map();   // as chaves que a analista mexeu e ainda não salvou: '260102' → true (liga) / false (desliga)

// ---------- Textos ----------
// "Área a realizar" → "AREA A REALIZAR"
function normal(texto) {
    return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
}

// "FAZENDA SAO BENTO" → "SAO BENTO" (na lista o código já diz que é fazenda)
function semFazenda(nome) {
    return String(nome || '').replace(/^FAZENDA\s+/i, '');
}

// "SAO BENTO" → "Sao Bento"; "do", "da", "de"… ficam minúsculos
function bonito(texto) {
    return String(texto || '').toLowerCase().split(' ').filter(Boolean)
        .map(p => (['de', 'da', 'do', 'das', 'dos', 'e'].includes(p) ? p : p[0].toUpperCase() + p.slice(1)))
        .join(' ');
}

// "Welington do Nascimento Alves" → "Welington N. Alves"
function nomeCurto(nome) {
    const partes = bonito(nome).split(' ').filter(p => !['de', 'da', 'do', 'das', 'dos', 'e'].includes(p));
    if (partes.length <= 2) return partes.join(' ');
    return [partes[0], ...partes.slice(1, -1).map(p => p[0] + '.'), partes[partes.length - 1]].join(' ');
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// "35020 6115J" → "35020": o número da frota identifica o equipamento
const frotaDe = nome => (String(nome || '').match(/^\s*(\d+)/) || [])[1] || '';

// O equipamento está no cadastro do app? Pelo nome igual; se não, pelo número da frota (o mesmo jeito do app)
function equipamentoNoCadastro(nome) {
    if (!listas || !Array.isArray(listas.equipamentos)) return true;   // sem o cadastro, não dá para conferir
    const alvo = normal(nome);
    if (listas.equipamentos.some(e => normal(e.nome) === alvo)) return true;
    const frota = frotaDe(nome);
    return frota !== '' && listas.equipamentos.filter(e => frotaDe(e.nome) === frota).length === 1;
}
const dataCurta = data => new Date(data).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

// "2026-12-09T13:31:00Z" → "09/12 às 10:31" (se não for data, devolve o texto como veio)
function quandoCurto(data) {
    const quando = new Date(data);
    if (isNaN(quando)) return String(data || '');
    return dataCurta(quando) + ' às ' + quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

// Uma linha dos cartões da esquerda: rótulo cinza à esquerda, valor em negrito à direita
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
    escolha.clear();   // abriu de novo: o que não foi salvo da outra vez não volta
    dialogo.showModal();
    carregando = carregar();
}

// O que está valendo, quem faz cada operação e as listas do app
async function carregar() {
    desenharAtual(null, 'Vendo qual foi a ultima programação lançada…');
    if (!centrosDeCusto) cartaoCC.replaceChildren(criar('h3', '', 'Lista no app'), criar('p', 'prog-dica', 'Carregando…'));
    try {
        const info = await infoProgramacao();
        lideres = info.lideres || null;
        enviadaEm = info.enviadaEm || null;
        centrosDeCusto = Array.isArray(info.centrosDeCusto) ? info.centrosDeCusto : null;
        desenharAtual(info);
        desenharColheita(info.emColheita || []);
    } catch (falha) {
        lideres = null;
        centrosDeCusto = null;
        desenharAtual(null, 'Não deu para ver a ultima programação lançada.');
        desenharColheita([]);
    }
    desenharCC();   // desenha as chaves e o cartão "Lista no app"
    try {
        if (!listas) listas = await buscarListas();
    } catch (falha) {
        listas = null;   // sem as listas, só não confere fazenda/operação/insumo
    }
}

// ---------- Esquerda: a última programação lançada ----------
function desenharAtual(info, mensagem) {
    const titulo = criar('h3', '', 'Uma lançada');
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

// ---------- Direita: talhões em colheita (ordem de corte aberta) ----------
// O líder vê, mas não consegue abrir OS neles. Quando a ordem de corte encerra, a analista marca e libera aqui.
function desenharColheita(lista) {
    document.getElementById('colheita-contador').textContent = lista.length;
    document.getElementById('colheita-contador').hidden = lista.length === 0;
    document.getElementById('colheita-vazio').hidden = lista.length > 0;
    document.getElementById('colheita-explica').hidden = lista.length === 0;
    busca.hidden = lista.length === 0;
    busca.value = '';
    listaColheita.replaceChildren();
    listaColheita.hidden = lista.length === 0;

    // Uma linha por fazenda: caixinha de marcar todos, nome e os talhões em botões
    const porFazenda = new Map();
    for (const t of lista) {
        if (!porFazenda.has(t.fa)) porFazenda.set(t.fa, { fazenda: t.fazenda, talhoes: [] });
        porFazenda.get(t.fa).talhoes.push(String(t.talhao));
    }
    for (const [fa, { fazenda, talhoes }] of porFazenda) {
        const linha = criar('div', 'prog-fazenda');
        linha.dataset.busca = normal(fa + ' ' + fazenda);
        linha.dataset.talhoes = talhoes.join(' ');

        const todos = criar('input');
        todos.type = 'checkbox';
        todos.className = 'prog-todos';
        todos.title = 'Marcar todos os talhões desta fazenda';
        todos.setAttribute('aria-label', 'Marcar todos os talhões de ' + fazenda);

        const nome = criar('div', 'prog-fazenda-nome');
        nome.append(criar('strong', '', semFazenda(fazenda)), criar('small', '', `${fa} · ${plural(talhoes.length, 'talhão', 'talhões')}`));

        const chips = criar('div', 'prog-chips');
        for (const talhao of talhoes) {
            const chip = criar('label', 'prog-chip');
            const marcar = criar('input');
            marcar.type = 'checkbox';
            marcar.value = fa + '|' + talhao;
            marcar.dataset.fazenda = semFazenda(fazenda);
            chip.append(marcar, criar('span', '', 'Talhão ' + talhao));
            chips.append(chip);
        }
        linha.append(todos, nome, chips);
        listaColheita.append(linha);
    }
    contarMarcados();
}

// Marcou ou desmarcou: acerta a caixinha "todos" de cada fazenda, o texto do rodapé e o botão
function contarMarcados() {
    for (const linha of listaColheita.querySelectorAll('.prog-fazenda')) {
        const caixas = [...linha.querySelectorAll('.prog-chip input')];
        const marcadas = caixas.filter(c => c.checked).length;
        const todos = linha.querySelector('.prog-todos');
        todos.checked = marcadas === caixas.length;
        todos.indeterminate = marcadas > 0 && marcadas < caixas.length;
    }
    const marcados = [...listaColheita.querySelectorAll('.prog-chip input:checked')];
    botaoLiberar.disabled = marcados.length === 0;
    botaoLiberar.textContent = marcados.length === 0 ? 'Liberar' : 'Liberar ' + plural(marcados.length, 'talhão', 'talhões');

    if (marcados.length === 0) {
        infoColheita.replaceChildren('Marque os talhões cuja ordem de corte encerrou.');
        return;
    }
    // "Coroados 13 e 14, Sao Bento 9"
    const porFazenda = new Map();
    for (const m of marcados) {
        const nome = bonito(m.dataset.fazenda);
        if (!porFazenda.has(nome)) porFazenda.set(nome, []);
        porFazenda.get(nome).push(m.value.split('|')[1]);
    }
    const partes = [...porFazenda].map(([nome, ts]) => nome + ' ' + (ts.length > 1 ? ts.slice(0, -1).join(', ') + ' e ' + ts.at(-1) : ts[0]));
    const texto = partes.slice(0, 3).join(', ') + (partes.length > 3 ? ` e mais ${partes.length - 3}` : '');
    const limpar = criar('button', 'prog-limpar', 'Limpar');
    limpar.type = 'button';
    limpar.addEventListener('click', () => {
        listaColheita.querySelectorAll('input:checked').forEach(c => { c.checked = false; });
        contarMarcados();
    });
    infoColheita.replaceChildren(criar('strong', '', plural(marcados.length, 'talhão marcado', 'talhões marcados')), ' · ' + texto + ' ', limpar);
}

listaColheita.addEventListener('change', evento => {
    // A caixinha da fazenda marca ou desmarca todos os talhões dela
    if (evento.target.classList.contains('prog-todos')) {
        const linha = evento.target.closest('.prog-fazenda');
        linha.querySelectorAll('.prog-chip input').forEach(c => { c.checked = evento.target.checked; });
    }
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

async function liberar() {
    const eu = quemSouEu();
    const marcados = [...listaColheita.querySelectorAll('.prog-chip input:checked')].map(m => {
        const [fa, talhao] = m.value.split('|');
        return { fa, talhao };
    });
    if (!eu || marcados.length === 0) return;
    botaoLiberar.disabled = true;
    botaoLiberar.textContent = 'Liberando…';
    erro.textContent = '';
    try {
        await liberarTalhoes(marcados, eu.nome);
        mostrarAviso(`${marcados.length === 1 ? 'Talhão liberado' : marcados.length + ' talhões liberados'}. Os líderes já podem abrir OS.`);
        await carregar();   // busca de novo: os liberados saem da lista
    } catch (falha) {
        erro.textContent = 'Não liberou: ' + falha.message;
        contarMarcados();
    }
}

// ---------- Qual painel aparece à direita ----------
// 'colheita' (o normal), 'previa' (escolheu um arquivo) ou 'cc' (as chaves da lista no app)
function mostrarPainel(qual) {
    painelColheita.hidden = qual !== 'colheita';
    painelPrevia.hidden = qual !== 'previa';
    painelCC.hidden = qual !== 'cc';
    cartaoCC.classList.toggle('ativo', qual === 'cc');   // borda verde no cartão enquanto as chaves estão abertas
    cartaoCC.hidden = qual === 'previa';                 // com um arquivo na prévia, o cartão sai do caminho
}

// ---------- Lista no app: quais centros de custo usam a lista da programação ----------
// A chave de um centro de custo: o que a analista mexeu (se mexeu) ou, senão, o que está salvo
const usaAgora = cc => (escolha.has(cc.codigo) ? escolha.get(cc.codigo) : cc.usaLista);
// Os centros de custo com a chave diferente do que está salvo
const mudancas = () => (centrosDeCusto || []).filter(cc => usaAgora(cc) !== cc.usaLista);
// Na prévia: a ordem desse centro de custo aparece na lista do app? (vale o que está SALVO)
const ccUsaLista = codigo => (centrosDeCusto || []).some(cc => cc.codigo === String(codigo).trim() && cc.usaLista);

// Esquerda: o cartão com o resumo e o botão que abre as chaves
function desenharCartaoCC() {
    const titulo = criar('h3', '', 'Lista no app');
    if (!centrosDeCusto) {
        cartaoCC.replaceChildren(titulo, criar('p', 'prog-dica', 'Não deu para ver os centros de custo agora.'));
        return;
    }
    const usam = centrosDeCusto.filter(cc => cc.usaLista).length;
    const botao = criar('button', 'botao-secundario prog-trocar', 'Escolher centros de custo');
    botao.type = 'button';
    botao.id = 'cc-abrir';
    botao.addEventListener('click', () => mostrarPainel('cc'));
    const partes = [
        titulo,
        linhaDoCartao('Usam a lista', `${usam} de ${centrosDeCusto.length}`),
        linhaDoCartao('Preenchem à mão', String(centrosDeCusto.length - usam))
    ];
    const pendentes = mudancas().length;
    if (pendentes) partes.push(criar('p', 'prog-pendente', plural(pendentes, 'mudança não salva', 'mudanças não salvas')));
    cartaoCC.replaceChildren(...partes, botao);
}

// Direita: uma linha por centro de custo (nome, ordens na programação, quem mudou por último e a chave)
function desenharCC() {
    const lista = centrosDeCusto || [];
    listaCC.replaceChildren();
    listaCC.hidden = lista.length === 0;
    document.getElementById('cc-vazio').hidden = lista.length > 0;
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

// Mexeu numa chave: acerta o texto de cada linha, o rodapé, o botão Salvar e o cartão da esquerda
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
    desenharCartaoCC();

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
    erro.textContent = '';
    try {
        const resposta = await salvarCcProgramacao(ligados, eu.nome);
        // O servidor devolve a lista já salva (com quem mudou e quando); se não vier, monta aqui
        centrosDeCusto = Array.isArray(resposta.centrosDeCusto)
            ? resposta.centrosDeCusto
            : centrosDeCusto.map(cc => ({ ...cc, usaLista: usaAgora(cc) }));
        escolha.clear();
        desenharCC();
        mostrarAviso(`${quantas === 1 ? 'Mudança salva' : quantas + ' mudanças salvas'}. Vale na próxima vez que o líder abrir a lista no app.`);
    } catch (falha) {
        erro.textContent = 'Não salvou: ' + falha.message;
        contarMudancas();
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

    const nomes = Object.keys(abas);
    const abaProg = nomes.find(n => normal(n) === ABA);
    if (!abaProg) {
        erro.textContent = 'Não achei a aba "RECOMENDAÇÕES LINHA A LINHA" no arquivo.';
        return;
    }

    // Cabeçalho: a primeira linha com "OPERAÇÃO" e "F.A"
    const tabela = abas[abaProg];
    const iCab = tabela.findIndex(l => l.map(normal).includes('OPERACAO') && l.map(normal).includes('F.A'));
    const cab = iCab === -1 ? [] : tabela[iCab].map(normal);
    const faltam = Object.keys(COLUNAS).filter(c => !cab.includes(c) && !OPCIONAIS.includes(c));
    if (faltam.length > 0) {
        erro.textContent = 'Faltam colunas na aba "' + abaProg + '": ' + faltam.join(', ') + '.';
        return;
    }

    linhas = tabela.slice(iCab + 1)
        .filter(l => l[cab.indexOf('OPERACAO')] !== '' && l[cab.indexOf('F.A')] !== '' && l[cab.indexOf('TALHAO')] !== '')
        .map(l => {
            const linha = {};
            for (const [coluna, chave] of Object.entries(COLUNAS)) {
                const i = cab.indexOf(coluna);
                linha[chave] = i === -1 ? '' : (l[i] ?? '');   // célula vazia no fim da linha não existe: vira ''
            }
            return linha;
        });
    if (linhas.length === 0) {
        erro.textContent = 'A aba "' + abaProg + '" está vazia.';
        return;
    }

    await carregando;   // se escolheu o arquivo rápido, espera chegar quem faz cada operação
    // Esquerda: o cartão do arquivo; direita: a prévia
    document.getElementById('programacao-nome').textContent = arquivo.name;
    document.getElementById('programacao-nome').title = arquivo.name;
    document.getElementById('programacao-linhas').textContent = plural(linhas.length, 'linha lida', 'linhas lidas');
    solta.hidden = true;
    escolhido.hidden = false;
    mostrarPainel('previa');
    desenharResumo(conferir());
    document.getElementById('programacao-substitui').textContent = enviadaEm
        ? `Substitui a programação de ${dataCurta(enviadaEm)} · os líderes veem na hora`
        : 'Os líderes veem na hora';
    botaoEnviar.disabled = false;
}

// ---------- Conferir com as listas do app (só avisa, não impede) ----------
function conferir() {
    const avisos = new Set();
    const ops = [...new Set(linhas.map(l => String(l.OPERACAO)))];

    if (!lideres) {
        avisos.add('Não deu para ver a aba LIDER X OPERACAO agora: confira na planilha quem faz cada operação.');
    } else {
        for (const op of ops) {
            if (!lideres[op]) avisos.add(`Operação ${op}: ninguém na aba LIDER X OPERACAO (nenhum líder vai ver essas ordens).`);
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
        if (!ordens.has(chave)) ordens.set(chave, { l, talhoes: new Map(), emColheita: new Set(), equipamentos: new Set() });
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
    resumo.replaceChildren(numeros);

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
    for (const titulo of ['Seq · Op.', 'Fazenda', 'Talhões · área', 'Líderes', 'Equipamentos']) cabeca.append(criar('th', '', titulo));
    tabela.append(criar('thead'), criar('tbody'));
    tabela.tHead.append(cabeca);
    for (const { l, talhoes, emColheita, equipamentos } of ordens.values()) {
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

        linha.append(criar('td', '', `${l.SEQ}ª · ${l.OPERACAO}`), faz, tal, lid, equ);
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
        await enviarProgramacao(linhas, eu.nome);
        dialogo.close();
        mostrarAviso('Programação enviada. Os líderes já veem as ordens no app.');
    } catch (falha) {
        erro.textContent = 'Não enviou: ' + falha.message;
        botaoEnviar.disabled = false;
    } finally {
        botaoEnviar.textContent = 'Enviar programação';
    }
}

// ---------- Fechar ----------
// Mexeu nas chaves da lista no app e não salvou? Pergunta antes de fechar (senão as mudanças se perdem)
function podeFechar() {
    const pendentes = mudancas().length;
    if (pendentes === 0) return true;
    return confirm(`${plural(pendentes, 'mudança', 'mudanças')} na lista no app ${pendentes === 1 ? 'não foi salva' : 'não foram salvas'}.\n\nFechar mesmo assim?`);
}

function fechar() {
    if (podeFechar()) dialogo.close();
}

// O Esc também pergunta
dialogo.addEventListener('cancel', evento => {
    if (!podeFechar()) evento.preventDefault();
});

// ---------- Botões ----------
document.getElementById('btn-programacao').addEventListener('click', abrir);
document.getElementById('programacao-fechar').addEventListener('click', fechar);
document.getElementById('programacao-x').addEventListener('click', fechar);
document.getElementById('programacao-cancelar').addEventListener('click', tirarArquivo);
document.getElementById('programacao-trocar').addEventListener('click', () => entrada.click());
entrada.addEventListener('change', () => { if (entrada.files[0]) lerArquivo(entrada.files[0]); });
botaoLiberar.addEventListener('click', liberar);
botaoEnviar.addEventListener('click', enviar);
document.getElementById('cc-voltar').addEventListener('click', () => mostrarPainel('colheita'));
botaoSalvarCC.addEventListener('click', salvarCC);
