// =============================================================
// textos.js: jeitos de escrever que mais de uma tela usa (programação e configurações).
// =============================================================

// "Área a realizar" → "AREA A REALIZAR" (para comparar e buscar sem acento, sem maiúscula)
export function normal(texto) {
    return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
}

// "FAZENDA SAO BENTO" → "SAO BENTO" (na lista o código já diz que é fazenda)
export function semFazenda(nome) {
    return String(nome || '').replace(/^FAZENDA\s+/i, '');
}

// "SAO BENTO" → "Sao Bento"; "do", "da", "de"… ficam minúsculos
export function bonito(texto) {
    return String(texto || '').toLowerCase().split(' ').filter(Boolean)
        .map(p => (['de', 'da', 'do', 'das', 'dos', 'e'].includes(p) ? p : p[0].toUpperCase() + p.slice(1)))
        .join(' ');
}

// "Welington do Nascimento Alves" → "Welington N. Alves"
export function nomeCurto(nome) {
    const partes = bonito(nome).split(' ').filter(p => !['de', 'da', 'do', 'das', 'dos', 'e'].includes(p));
    if (partes.length <= 2) return partes.join(' ');
    return [partes[0], ...partes.slice(1, -1).map(p => p[0] + '.'), partes[partes.length - 1]].join(' ');
}

// plural(1, 'ordem', 'ordens') → "1 ordem"; plural(3, …) → "3 ordens"
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// "2026-12-09T13:31:00Z" → "09/12"
export const dataCurta = data => new Date(data).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

// "2026-12-09T13:31:00Z" → "09/12 às 10:31" (se não for data, devolve o texto como veio)
export function quandoCurto(data) {
    const quando = new Date(data);
    if (isNaN(quando)) return String(data || '');
    return dataCurta(quando) + ' às ' + quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}