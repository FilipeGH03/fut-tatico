// @ts-check

import { CAMPO } from '../../nucleo/campo.js';
import { limitar } from '../../nucleo/util.js';
import { escolherToque } from './com-bola.js';
import { espelhar, naPropriaArea, pontoNoFundo, velocidadeAte } from './goleiro.js';

/**
 * Corte do cruzamento pelo defensor (B39, D35). Funções puras: quem guarda o estado (dono da bola,
 * intervalos entre tentativas, eventos) é a simulação. Sem DOM, sem relógio; a aleatoriedade vem do gerador
 * com seed passado por quem chama.
 *
 * Com um cruzamento no ar ou rolando (passe do toque `cruzamento`, {@link ehCruzamento}), o jogador de linha
 * do time que defende, dentro da própria grande área e a até {@link ALCANCE_CORTE} m da bola (até
 * {@link ALTURA_CORTE} m de altura), tenta cortá-lo com chance {@link probabilidadeCorte} (sobe com o atributo
 * `desarme`). Cortou: o passe fecha como `interceptado` e a bola sai de {@link cortarCruzamento}: com chance
 * {@link PROB_CORTE_FUNDO} direto para a linha de fundo, fora das traves (escanteio do atacante); senão,
 * afastada para a frente e para o lado, dentro do campo, e vira disputa.
 *
 * @typedef {import('../../nucleo/aleatorio.js').Aleatorio} Aleatorio
 * @typedef {import('../bola.js').EstadoBola} EstadoBola
 * @typedef {'casa' | 'visitante'} Time
 * @typedef {{ x: number, y: number }} Ponto
 */

/** Alcance horizontal (m) do corte (pé ou cabeça) e altura máxima (m) do centro da bola cortada. */
export const ALCANCE_CORTE = 1.5;
export const ALTURA_CORTE = 3;

/** Chance de cortar com `desarme` 0,5, e quanto ela muda por ponto de `desarme` (limitada a {@link CORTE_MIN}–{@link CORTE_MAX}). */
export const CORTE_BASE = 0.45;
export const CORTE_PESO = 0.4;
export const CORTE_MIN = 0.05;
export const CORTE_MAX = 0.9;

/** Chance de a bola cortada ir direto para a linha de fundo (senão é afastada para dentro do campo). */
export const PROB_CORTE_FUNDO = 0.5;
/** Distância (m) além do poste, entre os dois valores (sorteada), em que a bola cortada para o fundo cruza a linha. */
export const AFASTAR_FUNDO_MIN = 2;
export const AFASTAR_FUNDO_MAX = 10;
/** Afastamento para dentro do campo: avanço (m) rumo ao meio e abertura (m) para a lateral, cada um sorteado entre os dois valores. */
export const AFASTA_FRENTE_MIN = 8;
export const AFASTA_FRENTE_MAX = 14;
export const AFASTA_LADO_MIN = 3;
export const AFASTA_LADO_MAX = 8;
/** Distância (m) depois da linha de fundo em que a bola cortada para fora para. */
export const MARGEM_ALEM_FUNDO_CORTE = 2;
/** Folga (m) das linhas para o ponto onde a bola afastada para dentro do campo para. */
export const MARGEM_AFASTAR = 1;

/**
 * O passe é um cruzamento? O toque que a IA escolhe (`escolherToque`) a partir da origem do passe até a mira que o
 * evento grava; passe sem mira (`xDest`/`yDest` nulos) não é.
 * @param {{ time: Time, x: number | null, y: number | null, xDest: number | null, yDest: number | null }} passe
 * @returns {boolean}
 */
export function ehCruzamento(passe) {
  if (passe.x === null || passe.y === null || passe.xDest === null || passe.yDest === null) return false;
  return escolherToque(passe.time, { x: passe.x, y: passe.y }, { x: passe.xDest, y: passe.yDest }) === 'cruzamento';
}

/**
 * O defensor alcança a bola para cortá-la: dentro da própria grande área, a até {@link ALCANCE_CORTE} m dela
 * (horizontal) e com a bola até {@link ALTURA_CORTE} m de altura.
 * @param {Time} time time do defensor
 * @param {Ponto} corpo
 * @param {Pick<EstadoBola, 'x' | 'y' | 'z'>} bola
 * @returns {boolean}
 */
export function podeCortar(time, corpo, bola) {
  return bola.z <= ALTURA_CORTE && Math.hypot(bola.x - corpo.x, bola.y - corpo.y) <= ALCANCE_CORTE && naPropriaArea(time, corpo);
}

/**
 * Chance (0–1) de cortar o cruzamento numa tentativa:
 * `CORTE_BASE + CORTE_PESO·(desarme − 0,5)`, entre {@link CORTE_MIN} e {@link CORTE_MAX}.
 * @param {number} desarme atributo 0–1 do defensor
 * @returns {number}
 */
export function probabilidadeCorte(desarme) {
  return limitar(CORTE_BASE + CORTE_PESO * (desarme - 0.5), CORTE_MIN, CORTE_MAX);
}

/**
 * Para onde vai a bola cortada: sorteia (gerador com seed, sempre três números) se vai para a linha de fundo e as
 * distâncias do desvio, e devolve a velocidade rasteira correspondente. Para o fundo, a bola cruza a linha entre
 * {@link AFASTAR_FUNDO_MIN} e {@link AFASTAR_FUNDO_MAX} m além do poste, do lado em que já estava (nunca entra no gol),
 * e para {@link MARGEM_ALEM_FUNDO_CORTE} m depois dela. Senão, anda {@link AFASTA_FRENTE_MIN}–{@link AFASTA_FRENTE_MAX} m
 * para o meio do campo e {@link AFASTA_LADO_MIN}–{@link AFASTA_LADO_MAX} m para a lateral, e para dentro do campo.
 * @param {object} p
 * @param {Time} p.time time do defensor (o gol que ele defende)
 * @param {Pick<EstadoBola, 'x' | 'y'>} p.bola
 * @param {Aleatorio} aleatorio
 * @returns {{ vx: number, vy: number, vz: number, fundo: boolean }}
 */
export function cortarCruzamento({ time, bola }, aleatorio) {
  const sorteioFundo = aleatorio.proximo();
  const a = aleatorio.proximo();
  const b = aleatorio.proximo();
  const q = espelhar(time, bola);
  const sinal = q.y >= CAMPO.largura / 2 ? 1 : -1;
  const fundo = sorteioFundo < PROB_CORTE_FUNDO;
  /** @type {Ponto} */
  let destino;
  if (fundo) {
    destino = pontoNoFundo(sinal, AFASTAR_FUNDO_MIN + (AFASTAR_FUNDO_MAX - AFASTAR_FUNDO_MIN) * a);
  } else {
    const frente = AFASTA_FRENTE_MIN + (AFASTA_FRENTE_MAX - AFASTA_FRENTE_MIN) * a;
    const lado = AFASTA_LADO_MIN + (AFASTA_LADO_MAX - AFASTA_LADO_MIN) * b;
    destino = {
      x: limitar(q.x + frente, MARGEM_AFASTAR, CAMPO.comprimento - MARGEM_AFASTAR),
      y: limitar(q.y + sinal * lado, MARGEM_AFASTAR, CAMPO.largura - MARGEM_AFASTAR),
    };
  }
  const v = velocidadeAte(time, q, destino, fundo ? MARGEM_ALEM_FUNDO_CORTE : 0);
  return v ? { vx: v.vx, vy: v.vy, vz: 0, fundo } : { vx: 0, vy: 0, vz: 0, fundo: false };
}
