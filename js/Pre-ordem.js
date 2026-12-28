// =============================================================
// pre-ordem.js: o que o líder mudou em relação à pré ordem (16/12)
// A comparação é feita no app, na hora do envio, e vem pronta em os.pre_ordem (JSON):
//   { ordem, mudancas: [{ tipo, item, antes, depois, dif }], depois: { talhoes, area }, iguais }
// OS que não veio da pré ordem, ou enviada antes disso, não tem nada aqui.
// =============================================================
import { criar, formatarHa } from './util.js';

// Lê o JSON da OS. null = não veio da pré ordem
export function preOrdemDaOS(os) {
    if (!os.pre_ordem || os.tipo_registro !== 'LANCAMENTO') return null;
    try {
        const p = typeof os.pre_ordem === 'string' ? JSON.parse(os.pre_ordem) : os.pre_ordem;
        return { mudancas: p.mudancas || [], depois: p.depois || null, iguais: p.iguais || '' };
    } catch (erro) {
        console.warn('Pré ordem ilegível em', os.codigoTemp, erro.message);
        return null;
    }
}

// "5 mudanças", para a lista. null = nada mudou
export function seloDeMudancas(os) {
    const p = preOrdemDaOS(os);
    if (!p || p.mudancas.length === 0) return null;
    const n = p.mudancas.length;
    const selo = criar('span', 'selo-mudancas', `${n} ${n === 1 ? 'mudança' : 'mudanças'}`);
    selo.title = 'O líder mudou a pré ordem';
    return selo;
}

// "Pré ordem", para o cabeçalho da OS
export function seloPreOrdem(os) {
    const p = preOrdemDaOS(os);
    if (!p) return null;
    const selo = criar('span', 'selo-pre-ordem', 'Pré ordem');
    selo.title = p.mudancas.length ? 'Aberta pela pré ordem, com mudanças' : 'Aberta pela pré ordem, sem mudanças';
    return selo;
}

// O cartão com o antes e o depois. null = aberta igual à pré ordem (ou não veio dela)
export function blocoPreOrdem(os) {
    const p = preOrdemDaOS(os);
    if (!p || (p.mudancas.length === 0 && !p.depois)) return null;

    const n = p.mudancas.length;
    const caixa = criar('section', 'cartao bloco bloco-pre-ordem');
    caixa.classList.toggle('mudou', n > 0);
    caixa.append(criar('h2', 'pre-ordem-titulo', n === 0
        ? 'Pré ordem aberta em parte'
        : `O líder mudou ${n} ${n === 1 ? 'item' : 'itens'} da pré ordem`));

    if (n > 0) {
        const tabela = criar('table', 'tabela tabela-pre-ordem');
        const titulos = criar('tr');
        titulos.append(criar('th', '', 'O que mudou'), criar('th', '', 'Na pré ordem'), criar('th', '', 'Pedido pelo líder'));
        tabela.append(titulos);
        for (const m of p.mudancas) {
            const oQue = criar('td');
            if (m.item) oQue.append(criar('small', '', m.tipo), criar('strong', '', m.item));
            else oQue.append(criar('strong', '', m.tipo));
            const agora = criar('td', 'pre-ordem-agora');
            agora.append(criar('strong', '', m.depois));
            if (m.dif) agora.append(criar('small', '', m.dif));
            const linha = criar('tr');
            linha.append(oQue, criar('td', '', m.antes), agora);
            tabela.append(linha);
        }
        const rolagem = criar('div', 'tabela-rolagem');
        rolagem.append(tabela);
        caixa.append(rolagem);
    }

    if (p.depois) {
        const t = p.depois.talhoes;
        caixa.append(criar('p', 'pre-ordem-nota', `Ficaram para depois: ${t.length === 1 ? 'talhão' : 'talhões'} ${t.join(', ')} · ${formatarHa(p.depois.area)}`));
    }
    if (n > 0 && p.iguais) caixa.append(criar('p', 'pre-ordem-nota', `Iguais à pré ordem: ${p.iguais}`));
    return caixa;
}