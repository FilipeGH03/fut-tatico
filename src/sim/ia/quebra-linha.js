// @ts-check

import { CAMPO } from '../../nucleo/campo.js';
import { limitar01, limitarAoCampoMetros } from '../../nucleo/util.js';
import { estaImpedido, xAtaque } from '../regras.js';
import { linhaLivre } from './linha-passe.js';

/**
 * Corrida para quebrar a linha de impedimento (B41, D39). Funções puras, sem DOM, sem relógio e sem
 * aleatoriedade: quem guarda o estado da corrida (quem corre e desde quando) e move os jogadores é a
 * simulação, como na memória de fases.
 *
 * Com a bola rolando e o próprio time com a posse, no máximo um atacante (função `atacante` ou `ponta`)
 * em condição (não impedido) e perto da linha de impedimento (a até {@link DIST_LINHA_MAX} m dela) inicia uma
 * corrida em diagonal para trás da linha quando o portador está no campo de ataque, de frente (não está se
 * afastando do gol: a componente da velocidade rumo ao gol adversário não é negativa; parado vale), sem
 * adversário a menos de {@link FOLGA_PORTADOR} m e com linha de passe livre para o espaço à frente do corredor
 * ({@link pontoAdiantado}). Durante a corrida o limite da D38 não o puxa de volta. A corrida acaba em
 * {@link DURACAO_CORRIDA} s sem passe ou quando ele fica impedido ({@link corridaAcabou}); então ele volta para a
 * linha (D38). O portador pontua o passe em profundidade para o ponto adiante da corrida com antecipação própria
 * ({@link ANTECIPACAO_PROFUNDIDADE}, maior que a do passe comum), em `pontuarPasses` (`com-bola.js`).
 *
 * @typedef {import('../../nucleo/esquema.js').Ponto} Ponto
 * @typedef {'casa' | 'visitante'} Time
 *
 * @typedef {object} JogadorCorrida
 * @property {string} id `"casa-8"`
 * @property {number} num id do esquema (1-11)
 * @property {string} funcao
 * @property {number} x m
 * @property {number} y m
 * @property {number} vx m/s
 * @property {number} vy m/s
 * @property {number} velMax m/s
 * @property {number} aceleracao m/s²
 *
 * @typedef {object} EntradaCorrida
 * @property {Time} time time que ataca
 * @property {JogadorCorrida} portador
 * @property {ReadonlyArray<JogadorCorrida>} companheiros sem o portador
 * @property {ReadonlyArray<JogadorCorrida>} adversarios os 11, com o goleiro
 * @property {number} linha {@link linhaDeImpedimento} do time (m no eixo de ataque)
 * @property {number} [progressao] B42 (D40): `time.progressao` (0-1, padrão 0); com ela a corrida é mais frequente: o
 *   corredor parte de até {@link DIST_LINHA_MAX} + {@link DIST_LINHA_EXTRA}·p m da linha e o portador pede
 *   {@link FOLGA_PORTADOR} − {@link FOLGA_PORTADOR_MENOS}·p m de folga
 *
 * @typedef {object} Corrida
 * @property {string} id quem corre
 * @property {Ponto} destino m, o ponto de trás da linha para onde ele corre
 */

/** Funções que correm para quebrar a linha. */
export const FUNCOES_CORREDOR = Object.freeze(['atacante', 'ponta']);
/** O corredor só parte a até esta distância (m) da linha de impedimento. */
export const DIST_LINHA_MAX = 3;
/** B42 (D40): com progressão 1 o corredor parte de até {@link DIST_LINHA_MAX} + isto (m) da linha; entre 0 e 1, linear. */
export const DIST_LINHA_EXTRA = 3;
/** O portador precisa estar sem adversário a menos desta distância (m). */
export const FOLGA_PORTADOR = 3;
/** B42 (D40): com progressão 1 a folga do portador é {@link FOLGA_PORTADOR} menos isto (m); entre 0 e 1, linear. */
export const FOLGA_PORTADOR_MENOS = 1;
/** Duração máxima (s) da corrida sem passe. */
export const DURACAO_CORRIDA = 1.5;
/** O destino da corrida fica este tanto (m) atrás da linha de impedimento (rumo ao gol adversário). */
export const PROFUNDIDADE_CORRIDA = 10;
/** O destino não passa de {@link FUNDO_MAX} m do gol adversário: dentro da área o goleiro sai e fica com a bola. */
export const FUNDO_MAX = CAMPO.areaGrandeProfundidade + 1.5;
/** Espaço mínimo (m) entre a linha de impedimento e o destino da corrida; com menos, ninguém corre. */
export const ESPACO_MIN = 4;
/** Desvio lateral máximo (m) da diagonal, rumo ao centro do campo. */
export const DESVIO_DIAGONAL = 6;
/** Antecipação máxima (s) do corredor na mira do passe em profundidade (a do passe comum é {@link ANTECIPACAO_MAX} de com-bola.js, 1 s). */
export const ANTECIPACAO_PROFUNDIDADE = 2;

/**
 * O portador está de frente: não se afasta do gol adversário (a componente da velocidade no eixo de ataque não
 * é negativa; parado conta como de frente).
 * @param {Time} time
 * @param {{ vx: number }} portador
 * @returns {boolean}
 */
export function deFrente(time, portador) {
  return (time === 'casa' ? portador.vx : -portador.vx) >= 0;
}

/**
 * Posição (m) de quem corre para `destino` depois de `tempo` s: arranca da velocidade atual na direção do destino
 * (a componente que se afasta dele vale zero), acelera até `velMax` e para no destino.
 * @param {Pick<JogadorCorrida, 'x' | 'y' | 'vx' | 'vy' | 'velMax' | 'aceleracao'>} corpo
 * @param {Ponto} destino
 * @param {number} tempo s
 * @returns {Ponto}
 */
export function pontoAdiantado(corpo, destino, tempo) {
  const dx = destino.x - corpo.x;
  const dy = destino.y - corpo.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-9 || tempo <= 0) return { x: corpo.x, y: corpo.y };
  const ux = dx / dist;
  const uy = dy / dist;
  const v0 = Math.min(Math.max(0, corpo.vx * ux + corpo.vy * uy), corpo.velMax);
  const ta = (corpo.velMax - v0) / corpo.aceleracao;
  const andou =
    tempo <= ta
      ? v0 * tempo + (corpo.aceleracao * tempo * tempo) / 2
      : v0 * ta + (corpo.aceleracao * ta * ta) / 2 + corpo.velMax * (tempo - ta);
  const d = Math.min(andou, dist);
  return { x: corpo.x + ux * d, y: corpo.y + uy * d };
}

/**
 * Destino da corrida de quem está em `corpo`: {@link PROFUNDIDADE_CORRIDA} m atrás da linha (até {@link FUNDO_MAX} m do gol), em diagonal rumo ao
 * centro do campo (no máximo {@link DESVIO_DIAGONAL} m de desvio; no centro, para o lado oposto ao do portador).
 * @param {Time} time
 * @param {Ponto} corpo
 * @param {Ponto} portador
 * @param {number} linha {@link linhaDeImpedimento}
 * @returns {Ponto}
 */
export function destinoDaCorrida(time, corpo, portador, linha) {
  const meio = CAMPO.largura / 2;
  const falta = meio - corpo.y;
  const lado = Math.abs(falta) > 1e-9 ? Math.sign(falta) : corpo.y >= portador.y ? 1 : -1;
  const desvio = lado * Math.min(DESVIO_DIAGONAL, Math.max(Math.abs(falta), DESVIO_DIAGONAL / 2));
  const rx = Math.min(linha + PROFUNDIDADE_CORRIDA, CAMPO.comprimento - FUNDO_MAX);
  return limitarAoCampoMetros({ x: time === 'casa' ? rx : CAMPO.comprimento - rx, y: corpo.y + desvio });
}

/**
 * Quem inicia a corrida, ou `null` se ninguém deve (ver o topo do arquivo). Com mais de um candidato vale o mais
 * perto da linha (empate: o menor número do esquema): só um corre de cada vez.
 * @param {EntradaCorrida} entrada
 * @returns {Corrida | null}
 */
export function escolherCorredor({ time, portador, companheiros, adversarios, linha, progressao = 0 }) {
  const p = limitar01(progressao);
  const distMax = DIST_LINHA_MAX + DIST_LINHA_EXTRA * p;
  const folga = FOLGA_PORTADOR - FOLGA_PORTADOR_MENOS * p;
  if (!Number.isFinite(linha) || CAMPO.comprimento - FUNDO_MAX - linha < ESPACO_MIN) return null;
  if (xAtaque(time, portador.x) <= CAMPO.comprimento / 2 || !deFrente(time, portador)) return null;
  for (const a of adversarios) {
    if (Math.hypot(a.x - portador.x, a.y - portador.y) < folga) return null;
  }
  /** @type {JogadorCorrida | null} */
  let melhor = null;
  let menor = Infinity;
  for (const c of companheiros) {
    if (!FUNCOES_CORREDOR.includes(c.funcao) || estaImpedido(time, portador, c, adversarios)) continue;
    const falta = linha - xAtaque(time, c.x);
    if (falta > distMax || falta < -1e-9) continue;
    if (falta < menor - 1e-9 || (Math.abs(falta - menor) <= 1e-9 && melhor !== null && c.num < melhor.num)) {
      menor = falta;
      melhor = c;
    }
  }
  if (!melhor) return null;
  const destino = destinoDaCorrida(time, melhor, portador, linha);
  // Linha de passe livre para o espaço à frente do corredor.
  const adiante = pontoAdiantado(melhor, destino, ANTECIPACAO_PROFUNDIDADE);
  if (!linhaLivre(portador, adiante, adversarios)) return null;
  return { id: melhor.id, destino };
}

/**
 * A corrida terminou: passou de {@link DURACAO_CORRIDA} s desde o início, ou o corredor ficou impedido (com a bola
 * onde está o portador).
 * @param {object} p
 * @param {number} p.decorrido s desde o início da corrida
 * @param {Time} p.time time que ataca
 * @param {JogadorCorrida} p.corredor
 * @param {Ponto} p.bola
 * @param {ReadonlyArray<JogadorCorrida>} p.adversarios
 * @returns {boolean}
 */
export function corridaAcabou({ decorrido, time, corredor, bola, adversarios }) {
  return decorrido >= DURACAO_CORRIDA - 1e-9 || estaImpedido(time, bola, corredor, adversarios);
}
