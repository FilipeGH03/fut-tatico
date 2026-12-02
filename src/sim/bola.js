// @ts-check

import { BOLA, TEMPO } from '../nucleo/campo.js';

/**
 * Física da bola 2,5D (D5, D10): Euler semi-implícito, gravidade e arrasto no ar,
 * rolagem constante mais arrasto no chão, quique com restituição. Sem efeito Magnus.
 * Metros, y para cima; `z` é a altura do centro (no chão vale `BOLA.raio`).
 */

/**
 * @typedef {object} EstadoBola
 * @property {number} x m
 * @property {number} y m
 * @property {number} z m, altura do centro (mínimo `BOLA.raio`)
 * @property {number} vx m/s
 * @property {number} vy m/s
 * @property {number} vz m/s
 * @property {number} quiques quantos quiques desde a criação ou o último `lancar`
 * @property {number} vzImpacto vz (negativo) ao tocar o chão no último quique; 0 se ainda não quicou
 */

/** Passo de física (s). */
export const DT = TEMPO.dtFisica;

/** Velocidade vertical de impacto (m/s) abaixo da qual a bola não quica mais e passa a rolar. */
export const VZ_REPOUSO = 0.5;

/** Coeficiente de arrasto por massa (1/m): a = -K·|v|·v. */
export const ARRASTO_K = (0.5 * BOLA.densidadeAr * BOLA.arrasto * BOLA.area) / BOLA.massa;

/**
 * @param {Partial<Pick<EstadoBola, 'x'|'y'|'z'|'vx'|'vy'|'vz'>>} [inicial]
 * @returns {EstadoBola}
 */
export function criarBola(inicial = {}) {
  return {
    x: inicial.x ?? 0,
    y: inicial.y ?? 0,
    z: Math.max(inicial.z ?? BOLA.raio, BOLA.raio),
    vx: inicial.vx ?? 0,
    vy: inicial.vy ?? 0,
    vz: inicial.vz ?? 0,
    quiques: 0,
    vzImpacto: 0,
  };
}

/**
 * Dá um toque: define a velocidade da bola a partir da velocidade escalar, do
 * ângulo de saída (graus acima do chão) e da direção no plano (rad, 0 = +x).
 *
 * @param {EstadoBola} bola
 * @param {number} velocidade m/s
 * @param {number} anguloGraus
 * @param {number} direcao rad
 */
export function lancar(bola, velocidade, anguloGraus, direcao) {
  const ang = (anguloGraus * Math.PI) / 180;
  const horizontal = velocidade * Math.cos(ang);
  bola.vx = horizontal * Math.cos(direcao);
  bola.vy = horizontal * Math.sin(direcao);
  bola.vz = velocidade * Math.sin(ang);
  bola.quiques = 0;
  bola.vzImpacto = 0;
}

/**
 * @param {EstadoBola} bola
 * @returns {boolean} true se a bola está no chão (rolando ou parada)
 */
export function noChao(bola) {
  return bola.z <= BOLA.raio && bola.vz === 0;
}

/**
 * Energia mecânica (J) tomando o chão (z = raio) como referência.
 * @param {EstadoBola} bola
 */
export function energia(bola) {
  const v2 = bola.vx * bola.vx + bola.vy * bola.vy + bola.vz * bola.vz;
  return BOLA.massa * BOLA.gravidade * (bola.z - BOLA.raio) + 0.5 * BOLA.massa * v2;
}

/**
 * Avança a bola um passo (muda `bola` no lugar).
 *
 * @param {EstadoBola} bola
 * @param {number} [dt] s
 */
export function passoBola(bola, dt = DT) {
  if (noChao(bola)) {
    rolar(bola, dt);
    return;
  }

  // Ar: aceleração calculada com a velocidade do início do passo; a posição
  // usa a velocidade já atualizada (Euler semi-implícito).
  const v = Math.sqrt(bola.vx * bola.vx + bola.vy * bola.vy + bola.vz * bola.vz);
  const k = ARRASTO_K * v;
  bola.vx -= k * bola.vx * dt;
  bola.vy -= k * bola.vy * dt;
  bola.vz -= (BOLA.gravidade + k * bola.vz) * dt;

  bola.x += bola.vx * dt;
  bola.y += bola.vy * dt;
  bola.z += bola.vz * dt;

  if (bola.z < BOLA.raio) {
    // Toque no chão.
    bola.z = BOLA.raio;
    bola.quiques += 1;
    bola.vzImpacto = bola.vz;
    if (-bola.vz < VZ_REPOUSO) {
      bola.vz = 0;
    } else {
      bola.vz = -BOLA.restituicao * bola.vz;
    }
  }
}

/**
 * Rolagem (D10): desaceleração constante `BOLA.rolagem` (c) mais o mesmo
 * arrasto aerodinâmico do ar, a = -c - K·v², na direção do movimento.
 * @param {EstadoBola} bola
 * @param {number} dt
 */
function rolar(bola, dt) {
  bola.z = BOLA.raio;
  const v = Math.hypot(bola.vx, bola.vy);
  if (v === 0) return;
  const novo = v - (BOLA.rolagem + ARRASTO_K * v * v) * dt;
  if (novo <= 0) {
    bola.vx = 0;
    bola.vy = 0;
    return;
  }
  const f = novo / v;
  bola.vx *= f;
  bola.vy *= f;
  bola.x += bola.vx * dt;
  bola.y += bola.vy * dt;
}
