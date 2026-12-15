// @ts-check

import { CAMPO } from '../../nucleo/campo.js';
import { limitar, limitar01 } from '../../nucleo/util.js';
import { xAtaque } from '../regras.js';

/**
 * Progressão do time (B42, D40, D44): quanto o time arrisca para frente, mesmo quando não é a melhor opção.
 * Funções puras, sem DOM, sem relógio e sem aleatoriedade; as constantes ficam aqui e os módulos da IA só
 * as chamam. Com `time.progressao` 0 (o padrão, e o valor de esquema antigo sem o campo) todo efeito é nulo e o
 * time joga como antes da tarefa.
 *
 * Efeitos, todos proporcionais à progressão `p` (0-1):
 * - passe: bônus por metro de avanço rumo ao gol ({@link bonusPasse}), em `pontuarPasses` (`com-bola.js`);
 * - condução: bônus ao passo que avança ({@link bonusConducao}), em `avaliarConducao` (`com-bola.js`);
 * - sem a bola no ataque: o alvo de posicionamento anda até {@link AVANCO_POSICAO} m adiante ({@link alvoAdiantado}),
 *   sempre depois limitado pela linha de impedimento (D38);
 * - corrida para quebrar a linha (D39): parte de mais longe da linha e com o portador menos livre (`quebra-linha.js`,
 *   `DIST_LINHA_EXTRA` e `FOLGA_PORTADOR_MENOS`);
 * - teto de posse do jogador de linha (D44): {@link tetoDePosse}.
 *
 * @typedef {import('../../nucleo/esquema.js').Ponto} Ponto
 * @typedef {'casa' | 'visitante'} Time
 */

/** Pontos a mais no passe que avança {@link AVANCO_CHEIO} m ou mais, com progressão 1 (proporcional ao avanço e a `p`). */
export const BONUS_PASSE = 1.6;
/** Pontos a mais no passo da condução que avança {@link PASSO_REFERENCIA} m rumo ao gol, com progressão 1. */
export const BONUS_CONDUCAO = 1;
/** Avanço (m) do passe a partir do qual o bônus do passe chega ao máximo. */
export const AVANCO_CHEIO = 30;
/** Comprimento (m) do passo da condução em que o avanço do passo é medido (o mesmo `PASSO_CONDUCAO` de `com-bola.js`). */
export const PASSO_REFERENCIA = 5;
/** Quanto (m) o alvo de posicionamento de quem ataca sem a bola avança com progressão 1. */
export const AVANCO_POSICAO = 8;
/** Teto de posse (s) do jogador de linha com progressão 0 (B38) e com progressão 1 (D44); entre os dois, linear. */
export const POSSE_MIN = 6;
export const POSSE_MAX_POR_PROGRESSAO = 12;

/**
 * Progressão do time no esquema: `time.progressao` limitada a 0-1; ausente (esquema antigo) ou inválida vale 0.
 * @param {{ time: { progressao?: number } }} esquema
 * @returns {number}
 */
export function progressaoDoTime(esquema) {
  const p = esquema.time.progressao;
  return typeof p === 'number' && Number.isFinite(p) ? limitar01(p) : 0;
}

/**
 * D44: teto de posse (s) do jogador de linha: {@link POSSE_MIN} com progressão 0, {@link POSSE_MAX_POR_PROGRESSAO} com 1.
 * @param {number} progressao 0-1
 * @returns {number}
 */
export function tetoDePosse(progressao) {
  return POSSE_MIN + (POSSE_MAX_POR_PROGRESSAO - POSSE_MIN) * limitar01(progressao);
}

/**
 * Bônus (pontos) do passe que ganha terreno: `p · BONUS_PASSE · min(avanço, AVANCO_CHEIO)/AVANCO_CHEIO`; passe lateral
 * ou para trás não ganha nada.
 * @param {number} progressao 0-1
 * @param {number} avanco m rumo ao gol adversário (negativo: recuo)
 * @returns {number}
 */
export function bonusPasse(progressao, avanco) {
  if (progressao <= 0 || avanco <= 0) return 0;
  return limitar01(progressao) * BONUS_PASSE * Math.min(avanco, AVANCO_CHEIO) / AVANCO_CHEIO;
}

/**
 * Bônus (pontos) do passo da condução: `p · BONUS_CONDUCAO · avanço/PASSO_REFERENCIA`, de -1 a 1 vezes o bônus
 * (o passo para trás perde, o passo para frente ganha).
 * @param {number} progressao 0-1
 * @param {number} avanco m rumo ao gol adversário no passo
 * @returns {number}
 */
export function bonusConducao(progressao, avanco) {
  if (progressao <= 0) return 0;
  return limitar01(progressao) * BONUS_CONDUCAO * limitar(avanco / PASSO_REFERENCIA, -1, 1);
}

/**
 * Alvo (m) de quem ataca sem a bola levado {@link AVANCO_POSICAO}·p m rumo ao gol adversário (só o x muda, dentro do
 * campo). Quem chama aplica depois o limite da linha de impedimento (D38). Com `p` 0 devolve o próprio alvo.
 * @param {Ponto} alvo m
 * @param {Time} time o time que ataca
 * @param {number} progressao 0-1
 * @returns {Ponto}
 */
export function alvoAdiantado(alvo, time, progressao) {
  if (progressao <= 0) return alvo;
  const r = Math.min(xAtaque(time, alvo.x) + AVANCO_POSICAO * limitar01(progressao), CAMPO.comprimento);
  if (r <= xAtaque(time, alvo.x)) return alvo;
  return { x: time === 'casa' ? r : CAMPO.comprimento - r, y: alvo.y };
}
