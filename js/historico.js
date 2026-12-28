// =============================================================
// historico.js: a linha do tempo da OS (quem fez o quê, e quando)
// =============================================================
import { buscarHistorico } from './api.js';
import { criar, numeroBR } from './util.js';

const TITULOS = {
    'ENVIOU': 'Solicitação enviada',
    'REENVIOU': 'Corrigida e reenviada',
    'LANÇOU': 'Lançada',
    'REJEITOU': 'Rejeitada',
    'ANEXOU PDF': 'PDF anexado',
    'TROCOU PDF': 'PDF trocado',
    'EDITOU': 'Editada pelo analista',
    'MUDOU A PRÉ ORDEM': 'Mudou a pré ordem',
    'CANCELOU': 'Cancelada',
    'VOLTOU PARA ANÁLISE': 'Voltou para análise',
    'ENCERROU A OS': 'OS encerrada pelo controle',
    'REABRIU A OS': 'OS reaberta pelo controle'
};

// Ações que gravam uma linha no LOG por campo: viram um item só, com uma linha por mudança
const VARIAS_LINHAS = ['EDITOU', 'MUDOU A PRÉ ORDEM'];

let pedidoAtual = 0;   // para ignorar resposta de uma OS que já não está aberta

export async function desenharHistorico(os) {
    const secao = document.getElementById('historico');
    const lista = document.getElementById('historico-lista');
    secao.hidden = false;
    lista.replaceChildren(criar('li', 'evento-aviso', 'Carregando histórico…'));

    const pedido = ++pedidoAtual;
    let registros;
    try {
        registros = await buscarHistorico(os.codigoTemp);
    } catch (erro) {
        if (pedido === pedidoAtual) {
            lista.replaceChildren(criar('li', 'evento-aviso', 'Não deu para carregar o histórico.'));
        }
        return;
    }
    if (pedido !== pedidoAtual) return;   // abriram outra OS enquanto este carregava

    // OS antiga (de antes do log): o envio vem dos próprios dados da OS
    const temEnvio = registros.some(r => r.acao === 'ENVIOU');
    if (!temEnvio) {
        registros.unshift({ acao: 'ENVIOU', quem: os.solicitante_nome, quando: os.dataSincronizacao, depois: '' });
    }

    lista.replaceChildren(...agruparEdicoes(registros).map(evento));
}

function evento(registro) {
    const item = criar('li', 'evento');
    item.dataset.acao = registro.acao;

    let titulo = TITULOS[registro.acao] || registro.acao;
    if (registro.acao === 'LANÇOU' && registro.depois) titulo += ' como ' + registro.depois;
    // No LOG, o CAMPO do cancelamento diz quem cancelou: "Cancelado pelo líder" vira "Cancelada pelo líder"
    if (registro.acao === 'CANCELOU' && registro.campo) titulo = registro.campo.replace('Cancelado', 'Cancelada');
    item.append(
        criar('strong', '', titulo),
        criar('span', '', [registro.quem, registro.quando].filter(Boolean).join(' · '))
    );

    if ((registro.acao === 'REJEITOU' || registro.acao === 'CANCELOU') && registro.depois) {
        item.append(criar('span', 'evento-detalhe', registro.depois));
    }

    if ((registro.acao === 'ENCERROU A OS' || registro.acao === 'REABRIU A OS') && registro.depois) {
        item.append(criar('span', 'evento-detalhe', 'Motivo: ' + registro.depois));
    }
    if (VARIAS_LINHAS.includes(registro.acao)) {
        for (const m of registro.mudancas) {
            if (m.campo === 'Motivo da alteração') {
                item.append(criar('span', 'evento-detalhe', 'Motivo: ' + m.depois));
                continue;
            }
            const antes = valorLegivel(m.campo, m.antes);
            const depois = valorLegivel(m.campo, m.depois);
            item.append(criar('span', 'evento-detalhe', `${m.campo}: ${antes} → ${depois}`));
        }
    }
    return item;
}

// Mudanças salvas juntas (mesma pessoa, mesma ação, mesmo minuto) viram um item só, com uma linha por campo
function agruparEdicoes(registros) {
    const resultado = [];
    for (const r of registros) {
        const anterior = resultado[resultado.length - 1];
        const juntar = VARIAS_LINHAS.includes(r.acao) && anterior && anterior.acao === r.acao
            && anterior.quem === r.quem && anterior.quando === r.quando;

        if (juntar) anterior.mudancas.push(r);
        else if (VARIAS_LINHAS.includes(r.acao)) resultado.push({ ...r, mudancas: [r] });
        else resultado.push(r);
    }
    return resultado;
}

// Deixa o antes/depois fácil de ler: 2026-10-28 → 28/10/2026 · 16.13 → 16,13 ha
function valorLegivel(campo, valor) {
    const texto = String(valor ?? '').trim();
    if (texto === '') return '(vazio)';

    const data = texto.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (data) return `${data[3]}/${data[2]}/${data[1]}`;

    if (campo === 'Área total') return numeroBR(texto) + ' ha';
    if (campo === 'Número da OS') return texto.replace(/;/g, ' · ');   // 11139;11152 → 11139 · 11152           f
    return texto;
}