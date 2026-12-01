// @ts-check

import { BOLA, CAMPO, JOGADOR } from '../../nucleo/campo.js';
import { limitar } from '../../nucleo/util.js';
import { passoBola } from '../bola.js';

/**
 * Goleiro (B9): posição, defesa e reposição. Funções puras: quem guarda o estado
 * (dono da bola, intervalos, eventos) é a simulação. Sem DOM, sem relógio; a
 * aleatoriedade da defesa vem do gerador com seed passado por quem chama.
 *
 * - Posição ({@link posicaoGoleiro}): o goleiro fica na linha entre a bola e o
 *   centro do próprio gol, a {@link profundidadeGoleiro} m do centro (mais
 *   adiantado quanto mais longe a bola, entre {@link PROFUNDIDADE_MIN} e
 *   {@link PROFUNDIDADE_MAX}), sempre dentro da grande área.
 * - Chute a gol ({@link pontoDeDefesa}): com a bola de um chute adversário indo
 *   para o gol, o goleiro corre (sem frenagem, D12) ao ponto onde ela cruza o
 *   plano a {@link PLANO_DEFESA} m da linha de fundo.
 * - Defesa ({@link probabilidadeDefesa}): bola ao alcance ({@link ALCANCE_DEFESA}
 *   m, até {@link ALTURA_DEFESA} m de altura): a chance sobe com o atributo
 *   `goleiro` e cai com a velocidade da bola e com a distância dela ao goleiro.
 *   Defendeu: o goleiro segura a bola ({@link TEMPO_SEGURAR_GOLEIRO} s) e depois
 *   repõe (a IA com a bola, B8, faz o passe).
 * - Dentro da própria grande área o goleiro com a bola não é desarmado
 *   ({@link naPropriaArea}).
 * - Com a bola na mão o goleiro não passa das linhas do campo
 *   ({@link conterComBola}): a bola segura por ele nunca cruza a linha de fundo
 *   nem vira gol sem autor (B18).
 *
 * Referencial: as contas são feitas com o gol em x = 0 (o da casa); o visitante
 * é espelhado ({@link espelhar}).
 *
 * @typedef {import('../../nucleo/aleatorio.js').Aleatorio} Aleatorio
 * @typedef {import('../bola.js').EstadoBola} EstadoBola
 * @typedef {'casa' | 'visitante'} Time
 * @typedef {{ x: number, y: number }} Ponto
 */

/** Distância (m) do centro do gol com a bola colada nele e o acréscimo por metro de distância da bola. */
export const PROFUNDIDADE_MIN = 1;
export const FRACAO_PROFUNDIDADE = 0.1;
/** Distância máxima (m) do centro do gol (bola longe). */
export const PROFUNDIDADE_MAX = 8;
/** Fração máxima da distância até a bola que o goleiro avança (não passa da bola). */
export const FRACAO_ATE_BOLA = 0.7;
/** Folga (m) para dentro das linhas da grande área. */
export const MARGEM_AREA = 0.5;

/** Plano (m da linha de fundo) onde o goleiro espera o chute. */
export const PLANO_DEFESA = 1;
/** Folga (m) além dos postes: chute que cruza o plano até aqui do poste ainda é perseguido. */
export const FOLGA_TRAVE = 1.5;
/** Horizonte (s) da previsão da bola chutada. */
export const HORIZONTE_DEFESA = 3;

/** Alcance horizontal (m) do goleiro (corpo e braços, mergulho incluído) e altura máxima (m) da bola que ele alcança. */
export const ALCANCE_DEFESA = 1.8;
export const ALTURA_DEFESA = 2.5;

/** Chance de defender (bola parada, no centro do alcance) com `goleiro` 0 e com `goleiro` 1. */
export const DEFESA_MIN = 0.15;
export const DEFESA_MAX = 0.95;
/** Velocidade (m/s) da bola em que a chance cai pela metade do fator de velocidade (1/(1+(v/ref)²)). */
export const VELOCIDADE_REFERENCIA_DEFESA = 40;
/** Fração da chance que sobra com a bola no limite do alcance. */
export const FATOR_DISTANCIA_MIN = 0.5;

/** Tempo (s) que o goleiro segura a bola antes de repor. */
export const TEMPO_SEGURAR_GOLEIRO = 1.5;

/** Folga (m) para dentro das linhas do campo que o goleiro com a bola na mão respeita. */
export const MARGEM_COM_BOLA = 0.5;

/**
 * Mantém o goleiro com a bola na mão dentro do campo (B18): leva o corpo para
 * dentro das linhas, com {@link MARGEM_COM_BOLA} m de folga, e zera a componente
 * da velocidade que ainda o empurra para fora. Muta o corpo no lugar. Sem isso, o
 * goleiro que pega o chute em corrida e freia devagar leva a bola (que acompanha
 * o dono) para além da linha de fundo, e o gol sai sem autor.
 *
 * @param {{ x: number, y: number, vx: number, vy: number }} corpo
 * @returns {boolean} true se o corpo foi movido
 */
export function conterComBola(corpo) {
  const xMax = CAMPO.comprimento - MARGEM_COM_BOLA;
  const yMax = CAMPO.largura - MARGEM_COM_BOLA;
  let moveu = false;
  if (corpo.x < MARGEM_COM_BOLA) {
    corpo.x = MARGEM_COM_BOLA;
    corpo.vx = Math.max(corpo.vx, 0);
    moveu = true;
  } else if (corpo.x > xMax) {
    corpo.x = xMax;
    corpo.vx = Math.min(corpo.vx, 0);
    moveu = true;
  }
  if (corpo.y < MARGEM_COM_BOLA) {
    corpo.y = MARGEM_COM_BOLA;
    corpo.vy = Math.max(corpo.vy, 0);
    moveu = true;
  } else if (corpo.y > yMax) {
    corpo.y = yMax;
    corpo.vy = Math.min(corpo.vy, 0);
    moveu = true;
  }
  return moveu;
}

/**
 * Espelha um ponto (ou vetor de posição) para o referencial da casa: o gol
 * defendido em x = 0. A casa fica como está; o visitante gira 180° em torno do centro.
 *
 * @param {Time} time
 * @param {Ponto} p
 * @returns {Ponto}
 */
export function espelhar(time, p) {
  return time === 'casa' ? { x: p.x, y: p.y } : { x: CAMPO.comprimento - p.x, y: CAMPO.largura - p.y };
}

/**
 * Distância (m) do centro do gol em que o goleiro fica para a bola a `distanciaBola` m dele.
 *
 * @param {number} distanciaBola
 * @returns {number}
 */
export function profundidadeGoleiro(distanciaBola) {
  const base = limitar(PROFUNDIDADE_MIN + FRACAO_PROFUNDIDADE * distanciaBola, PROFUNDIDADE_MIN, PROFUNDIDADE_MAX);
  return Math.min(base, FRACAO_ATE_BOLA * distanciaBola);
}

/**
 * Posição do goleiro (metros): na linha entre a bola e o centro do próprio gol,
 * dentro da grande área.
 *
 * @param {Time} time time do goleiro
 * @param {Ponto} bola posição da bola em metros
 * @returns {Ponto}
 */
export function posicaoGoleiro(time, bola) {
  const b = espelhar(time, bola);
  const gy = CAMPO.largura / 2;
  const dx = b.x;
  const dy = b.y - gy;
  const dist = Math.hypot(dx, dy);
  let p;
  if (dist < 1e-9) {
    p = { x: PROFUNDIDADE_MIN, y: gy };
  } else {
    const d = profundidadeGoleiro(dist);
    p = { x: (dx / dist) * d, y: gy + (dy / dist) * d };
  }
  const meiaArea = CAMPO.areaGrandeLargura / 2;
  p = {
    x: limitar(p.x, MARGEM_AREA, CAMPO.areaGrandeProfundidade - MARGEM_AREA),
    y: limitar(p.y, gy - meiaArea + MARGEM_AREA, gy + meiaArea - MARGEM_AREA),
  };
  return espelhar(time, p);
}

/**
 * O ponto (metros) está dentro da grande área do `time`?
 *
 * @param {Time} time
 * @param {Ponto} p
 * @param {number} [folga] m de tolerância
 * @returns {boolean}
 */
export function naPropriaArea(time, p, folga = 0) {
  const q = espelhar(time, p);
  const meiaArea = CAMPO.areaGrandeLargura / 2;
  return (
    q.x <= CAMPO.areaGrandeProfundidade + folga &&
    q.x >= -folga &&
    Math.abs(q.y - CAMPO.largura / 2) <= meiaArea + folga
  );
}

/**
 * Para onde o goleiro corre quando a bola (de um chute adversário) vai para o
 * gol: o ponto em que ela cruza o plano a {@link PLANO_DEFESA} m da linha de
 * fundo, se isso acontece entre os postes (com {@link FOLGA_TRAVE}), a no máximo
 * {@link ALTURA_DEFESA} m + 1 m de altura e dentro de {@link HORIZONTE_DEFESA} s.
 * Senão `null` (o chute vai longe do gol: o goleiro segue a posição normal).
 *
 * @param {Time} time time do goleiro
 * @param {EstadoBola} bola bola real (não é alterada)
 * @returns {Ponto | null}
 */
export function pontoDeDefesa(time, bola) {
  const b = espelhar(time, bola);
  const vx = time === 'casa' ? bola.vx : -bola.vx;
  const vy = time === 'casa' ? bola.vy : -bola.vy;
  if (vx >= -0.5 || b.x <= PLANO_DEFESA) return null;
  const sombra = { ...bola, x: b.x, y: b.y, vx, vy };
  const n = Math.round(HORIZONTE_DEFESA * 60);
  for (let i = 0; i < n; i++) {
    passoBola(sombra);
    if (sombra.x > PLANO_DEFESA) continue;
    const meiaTrave = CAMPO.golLargura / 2 + FOLGA_TRAVE;
    if (Math.abs(sombra.y - CAMPO.largura / 2) > meiaTrave) return null;
    if (sombra.z > ALTURA_DEFESA + 1) return null;
    return espelhar(time, { x: PLANO_DEFESA, y: sombra.y });
  }
  return null;
}

/**
 * Chance (0–1) de o goleiro defender (segurar) a bola numa tentativa.
 *
 * `DEFESA_MIN + (DEFESA_MAX − DEFESA_MIN)·goleiro`, vezes `1/(1+(v/ref)²)` com `v`
 * a velocidade da bola em relação ao goleiro, vezes o fator de distância (1 com a
 * bola no corpo, {@link FATOR_DISTANCIA_MIN} no limite do {@link ALCANCE_DEFESA}).
 * Fora do alcance (distância ou altura) é zero.
 *
 * @param {object} p
 * @param {number} p.goleiro atributo 0–1
 * @param {number} [p.velocidadeRelativa] m/s, bola em relação ao goleiro (padrão 0)
 * @param {number} [p.distancia] m, do goleiro à bola (padrão 0)
 * @param {number} [p.altura] m, altura do centro da bola (padrão: no chão)
 * @returns {number}
 */
export function probabilidadeDefesa({ goleiro, velocidadeRelativa = 0, distancia = 0, altura = BOLA.raio }) {
  if (distancia > ALCANCE_DEFESA || altura > ALTURA_DEFESA) return 0;
  const base = DEFESA_MIN + (DEFESA_MAX - DEFESA_MIN) * limitar(goleiro, 0, 1);
  const r = velocidadeRelativa / VELOCIDADE_REFERENCIA_DEFESA;
  const fVel = 1 / (1 + r * r);
  const fDist = 1 - (1 - FATOR_DISTANCIA_MIN) * (distancia / ALCANCE_DEFESA);
  return limitar(base * fVel * fDist, 0, 1);
}

/**
 * Sorteia uma tentativa de defesa. Só consome um número do gerador se a chance
 * for maior que zero.
 *
 * @param {Parameters<typeof probabilidadeDefesa>[0]} p
 * @param {Aleatorio} aleatorio
 * @returns {boolean}
 */
export function tentarDefesa(p, aleatorio) {
  const chance = probabilidadeDefesa(p);
  if (chance <= 0) return false;
  return aleatorio.proximo() < chance;
}

/**
 * O goleiro deve tentar a defesa agora? Bola ao alcance e, ou já colada nele
 * (raio de controle), ou no ponto de maior aproximação (a bola começa a se afastar).
 *
 * @param {{ x: number, y: number, vx: number, vy: number }} goleiro
 * @param {EstadoBola} bola
 * @returns {boolean}
 */
export function momentoDeDefender(goleiro, bola) {
  const rx = bola.x - goleiro.x;
  const ry = bola.y - goleiro.y;
  const d = Math.hypot(rx, ry);
  if (d > ALCANCE_DEFESA || bola.z > ALTURA_DEFESA) return false;
  if (d <= JOGADOR.raioControle) return true;
  return rx * (bola.vx - goleiro.vx) + ry * (bola.vy - goleiro.vy) >= 0;
}
