import { criarNucleoSimulacao } from '../../src/sim/simulacao.js';

/**
 * Partida com a bola solta no centro e sem saída de bola (os dois times na foto de defesa, fase `jogo`,
 * ninguém com a bola). É o início que os testes de física, disputa e posicionamento supõem; a partida de
 * verdade (cenário `partida`) começa na fase `saida`, com o cobrador da casa na bola (B16).
 *
 * @param {import('../../src/sim/simulacao.js').OpcoesSimulacao} opcoes
 */
export function criarNucleoBolaSolta(opcoes) {
  return criarNucleoSimulacao({ ...opcoes, cenario: 'partida' }, (inicio) => ({ ...inicio, dono: null, saida: null }));
}

/**
 * Igual a {@link criarNucleoBolaSolta}, só com a API do contrato 1.4.
 *
 * @param {import('../../src/sim/simulacao.js').OpcoesSimulacao} opcoes
 */
export function criarSimulacaoBolaSolta(opcoes) {
  return criarNucleoBolaSolta(opcoes).sim;
}
