// @ts-check

import { COLUNAS_ESTATISTICAS, linhasEstatisticas } from './overlays.js';

/**
 * Painel de estatísticas do rodapé (DOM): uma tabela com uma linha por time (posse, passes,
 * finalizações, gols, recuperações e distância), do contrato 1.7. Só mostra o que
 * `src/analise` calculou; sem partida mostra o aviso. Só reescreve o DOM quando o texto muda.
 */

/** Aviso quando não há simulação. */
export const TEXTO_SEM_PARTIDA = 'sem partida';

/**
 * @param {HTMLElement} raiz elemento onde a tabela aparece
 * @returns {{ atualizar: (est: Parameters<typeof linhasEstatisticas>[0]) => void }}
 */
export function criarPainelEstatisticas(raiz) {
  const doc = raiz.ownerDocument;
  let assinatura = '';

  /**
   * @param {string} tag
   * @param {string} texto
   * @param {string} [escopo]
   */
  const celula = (tag, texto, escopo) => {
    const el = doc.createElement(tag);
    el.textContent = texto;
    if (escopo) el.setAttribute('scope', escopo);
    return el;
  };

  return {
    atualizar(est) {
      const linhas = linhasEstatisticas(est);
      const nova = JSON.stringify(linhas);
      if (nova === assinatura) return;
      assinatura = nova;
      if (linhas.length === 0) {
        const aviso = doc.createElement('span');
        aviso.setAttribute('class', 'vazio');
        aviso.textContent = TEXTO_SEM_PARTIDA;
        raiz.replaceChildren(aviso);
        return;
      }
      const tabela = doc.createElement('table');
      tabela.setAttribute('class', 'estat-tabela');
      const cabeca = doc.createElement('tr');
      for (const nome of COLUNAS_ESTATISTICAS) cabeca.append(celula('th', nome, 'col'));
      const topo = doc.createElement('thead');
      topo.append(cabeca);
      const corpo = doc.createElement('tbody');
      for (const l of linhas) {
        const tr = doc.createElement('tr');
        tr.append(celula('th', l.time, 'row'));
        for (const c of l.celulas) tr.append(celula('td', c));
        corpo.append(tr);
      }
      tabela.append(topo, corpo);
      raiz.replaceChildren(tabela);
    },
  };
}
