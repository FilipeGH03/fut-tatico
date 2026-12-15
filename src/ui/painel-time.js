// @ts-check

import { PARAMETROS_TIME, PASSO_TIME, comParametroTime } from './time-esquemas.js';

/**
 * Painel dos parâmetros do time (DOM): controles deslizantes (altura da linha,
 * compactação, largura, pressão e progressão). Monta uma vez e depois só sincroniza
 * os valores com o esquema; cada movimento volta para quem montou o painel por
 * `aoEditar`, como uma função pura sobre o esquema. Não tem regra de jogo.
 */

/** @typedef {import('../nucleo/esquema.js').Esquema} Esquema */

/** @param {number} v */
const pct = (v) => `${Math.round(v * 100)}%`;

/**
 * @param {HTMLElement} raiz elemento onde os controles aparecem
 * @param {{ aoEditar: (edicao: (e: Esquema) => Esquema) => void }} opcoes
 * @returns {{ atualizar: (esquema: Esquema) => void }}
 */
export function criarPainelTime(raiz, opcoes) {
  const doc = raiz.ownerDocument;
  const { aoEditar } = opcoes;

  /** @type {Array<(e: Esquema) => void>} */
  const sincronizadores = [];

  const linhas = PARAMETROS_TIME.map(({ campo, rotulo, dica }) => {
    const id = `time-${campo}`;
    const rot = doc.createElement('label');
    rot.setAttribute('for', id);
    rot.append(rotulo);
    const entrada = doc.createElement('input');
    entrada.setAttribute('type', 'range');
    entrada.setAttribute('min', '0');
    entrada.setAttribute('max', '1');
    entrada.setAttribute('step', String(PASSO_TIME));
    entrada.setAttribute('id', id);
    entrada.setAttribute('title', dica);
    entrada.setAttribute('data-campo', campo);
    const saida = doc.createElement('output');
    saida.setAttribute('class', 'pj-valor');
    saida.setAttribute('for', id);
    entrada.addEventListener('input', () => aoEditar((e) => comParametroTime(e, campo, Number(entrada.value))));
    sincronizadores.push((e) => {
      // Esquema antigo sem o campo (D40) mostra 0%, como o núcleo lê.
      const v = e.time[campo] ?? 0;
      entrada.value = String(v);
      saida.textContent = pct(v);
    });
    const linha = doc.createElement('div');
    linha.setAttribute('class', 'pj-linha');
    linha.append(rot, entrada, saida);
    return linha;
  });
  raiz.replaceChildren(...linhas);

  return {
    atualizar(esquema) {
      for (const s of sincronizadores) s(esquema);
    },
  };
}
