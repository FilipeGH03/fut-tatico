// @ts-check

import { BOLA } from '../../nucleo/campo.js';
import { tempoChegada } from '../../nucleo/cinematica.js';
import { limitar } from '../../nucleo/util.js';
import { ARRASTO_K, passoBola } from '../bola.js';
import { limitarAoCampoComMargem } from '../jogador.js';

/**
 * Domínio, disputa e desarme (B7). Funções puras: quem guarda o estado (dono da
 * bola, intervalos entre tentativas, eventos) é a simulação. Sem DOM, sem relógio;
 * a aleatoriedade vem do gerador com seed passado por quem chama.
 *
 * - Bola solta: só o jogador de linha mais próximo de cada time vai nela
 *   ({@link escolherPerseguidores}), em direção ao ponto de interceptação
 *   ({@link pontoDeInterceptacao}), no modo sem frenagem do `passoJogador` (D12).
 * - Domínio: bola dentro do raio de controle (0,8 m) e abaixo de
 *   {@link ALTURA_DOMINIO}. A chance sobe com o atributo `controle`, cai com a
 *   velocidade da bola em relação ao jogador e com a altura ({@link probabilidadeDominio}).
 * - Destinatário do passe (D24): tenta a cada passo de física enquanto a bola está
 *   no raio de controle, com a velocidade da bola pesando menos
 *   ({@link FATOR_VELOCIDADE_DESTINATARIO}); se a bola sai do raio sem ser dominada,
 *   ela espirra a {@link ESPIRRO_MIN}–{@link ESPIRRO_MAX} m dele ({@link sortearEspirro}).
 * - Desarme: adversário dentro do raio de desarme (1,2 m) do portador. A chance
 *   sobe com `desarme` do desarmador e cai com `controle` do portador
 *   ({@link probabilidadeDesarme}).
 *
 * @typedef {import('../../nucleo/aleatorio.js').Aleatorio} Aleatorio
 * @typedef {'casa' | 'visitante'} Time
 *
 * @typedef {object} Candidato
 * @property {string} id
 * @property {Time} time
 * @property {string} funcao
 * @property {number} x
 * @property {number} y
 */

/** Altura (m) do centro da bola acima da qual ela não é dominada. */
export const ALTURA_DOMINIO = 2;

/** Altura (m) até a qual a bola é dominada sem perda de chance (pé e coxa). */
export const ALTURA_PLENA = 0.5;

/** Fração da chance que sobra com a bola na altura-limite ({@link ALTURA_DOMINIO}). */
export const FATOR_ALTURA_MIN = 0.3;

/** Velocidade (m/s) da bola em relação ao jogador em que a chance de domínio cai pela metade do fator de velocidade (1/(1+(v/ref)²)). */
export const VELOCIDADE_REFERENCIA = 20;

/** Chance de domínio com `controle` 0 e com `controle` 1 (bola parada, no chão). */
export const DOMINIO_MIN = 0.2;
export const DOMINIO_MAX = 0.95;

/** Tempo (s) até o mesmo jogador tentar dominar de novo (depois de uma tentativa ou de dar o toque). */
export const INTERVALO_TENTATIVA = 0.5;

/** D24: peso da velocidade da bola para quem é o destinatário do passe (multiplica a velocidade relativa na chance de domínio). */
export const FATOR_VELOCIDADE_DESTINATARIO = 0.5;

/** D24: distâncias mínima e máxima (m), do jogador, em que a bola para quando o destinatário erra o domínio. */
export const ESPIRRO_MIN = 1;
export const ESPIRRO_MAX = 3;

/** Tempo (s) até o mesmo defensor tentar outro desarme. */
export const INTERVALO_DESARME = 1;

/** Chance de desarme com `desarme` igual ao `controle` do portador, e seus limites. */
export const DESARME_BASE = 0.3;
export const DESARME_PESO = 0.5;
export const DESARME_MIN = 0.05;
export const DESARME_MAX = 0.9;

/** B15: o perseguidor da bola solta só passa a vez ao companheiro que estiver pelo menos esta fração mais perto (histerese do revezamento). */
export const HISTERESE_PERSEGUIDOR = 0.15;

/** Horizonte (s) e passo (s) da previsão da bola para interceptar. */
export const HORIZONTE_INTERCEPTACAO = 4;
export const PASSO_INTERCEPTACAO = 0.1;

/** Passos de física de 1/60 s em cada passo da previsão (0,1 s). */
const SUBPASSOS_PREVISAO = 6;

/**
 * Chance (0–1) de dominar a bola numa tentativa.
 *
 * `DOMINIO_MIN + (DOMINIO_MAX − DOMINIO_MIN)·controle`, vezes `1/(1+(v/ref)²)` com
 * `v` a velocidade da bola em relação ao jogador, vezes o fator de altura (1 até
 * {@link ALTURA_PLENA}, cai até {@link FATOR_ALTURA_MIN} em {@link ALTURA_DOMINIO}).
 * Acima de {@link ALTURA_DOMINIO} é zero.
 *
 * @param {object} p
 * @param {number} p.controle atributo 0–1 do jogador
 * @param {number} [p.velocidadeRelativa] m/s, bola em relação ao jogador (padrão 0)
 * @param {number} [p.altura] m, altura do centro da bola (padrão: no chão)
 * @param {boolean} [p.destinatario] true se o jogador é o destinatário do passe (D24): a velocidade pesa {@link FATOR_VELOCIDADE_DESTINATARIO} vezes
 * @returns {number}
 */
export function probabilidadeDominio({ controle, velocidadeRelativa = 0, altura = 0, destinatario = false }) {
  if (altura > ALTURA_DOMINIO) return 0;
  const base = DOMINIO_MIN + (DOMINIO_MAX - DOMINIO_MIN) * limitar(controle, 0, 1);
  const r = (destinatario ? velocidadeRelativa * FATOR_VELOCIDADE_DESTINATARIO : velocidadeRelativa) / VELOCIDADE_REFERENCIA;
  const fVel = 1 / (1 + r * r);
  const fAlt =
    altura <= ALTURA_PLENA
      ? 1
      : 1 - (1 - FATOR_ALTURA_MIN) * ((altura - ALTURA_PLENA) / (ALTURA_DOMINIO - ALTURA_PLENA));
  return limitar(base * fVel * fAlt, 0, 1);
}

/**
 * Sorteia uma tentativa de domínio. Só consome um número do gerador se a chance
 * for maior que zero (bola acima de {@link ALTURA_DOMINIO} nem entra no sorteio).
 *
 * @param {Parameters<typeof probabilidadeDominio>[0]} p
 * @param {Aleatorio} aleatorio
 * @returns {boolean}
 */
export function tentarDominio(p, aleatorio) {
  const chance = probabilidadeDominio(p);
  if (chance <= 0) return false;
  return aleatorio.proximo() < chance;
}

/**
 * Velocidade (m/s) com que a bola rasteira, saindo do chão, para depois de rolar
 * `distancia` m (inversa de `distanciaParadaBola`, D10): v0 = √((c/K)·(e^(2K·d) − 1)).
 *
 * @param {number} distancia m
 * @returns {number}
 */
export function velocidadeParaParar(distancia) {
  if (!(distancia > 0)) return 0;
  return Math.sqrt((BOLA.rolagem / ARRASTO_K) * (Math.exp(2 * ARRASTO_K * distancia) - 1));
}

/**
 * D24: o destinatário errou o domínio. Sorteia, com o gerador com seed, o ponto onde
 * a bola vai parar: a {@link ESPIRRO_MIN}–{@link ESPIRRO_MAX} m do jogador, em direção
 * qualquer (dois números do gerador, distância e direção), e devolve a velocidade
 * rasteira (baixa) que leva a bola de `bola` até lá.
 *
 * @param {{x:number, y:number}} jogador
 * @param {{x:number, y:number}} bola
 * @param {Aleatorio} aleatorio
 * @returns {{ vx: number, vy: number, destino: {x:number, y:number} }}
 */
export function sortearEspirro(jogador, bola, aleatorio) {
  const distancia = aleatorio.entre(ESPIRRO_MIN, ESPIRRO_MAX);
  const angulo = aleatorio.entre(0, 2 * Math.PI);
  const destino = { x: jogador.x + distancia * Math.cos(angulo), y: jogador.y + distancia * Math.sin(angulo) };
  const dx = destino.x - bola.x;
  const dy = destino.y - bola.y;
  const d = Math.hypot(dx, dy);
  if (d === 0) return { vx: 0, vy: 0, destino };
  const v = velocidadeParaParar(d);
  return { vx: (dx / d) * v, vy: (dy / d) * v, destino };
}

/**
 * Chance (0–1) de o desarmador tirar a bola do portador:
 * `DESARME_BASE + DESARME_PESO·(desarme − controle)`, entre {@link DESARME_MIN} e {@link DESARME_MAX}.
 *
 * @param {number} desarme atributo 0–1 de quem desarma
 * @param {number} controle atributo 0–1 de quem tem a bola
 * @returns {number}
 */
export function probabilidadeDesarme(desarme, controle) {
  return limitar(DESARME_BASE + DESARME_PESO * (desarme - controle), DESARME_MIN, DESARME_MAX);
}

/**
 * Sorteia um desarme (um número do gerador por tentativa).
 *
 * @param {number} desarme
 * @param {number} controle
 * @param {Aleatorio} aleatorio
 * @returns {boolean}
 */
export function tentarDesarme(desarme, controle, aleatorio) {
  return aleatorio.proximo() < probabilidadeDesarme(desarme, controle);
}

/**
 * O jogador de linha mais próximo da bola de cada time (goleiro fica de fora: o
 * jogo do goleiro é de B9). Empate de distância: o primeiro da lista. `null` se o
 * time não tem candidato.
 *
 * Histerese (B15): com `anteriores`, quem já perseguia continua perseguindo
 * enquanto estiver a no máximo `(1 + HISTERESE_PERSEGUIDOR)` vezes a distância
 * do mais próximo do time; sem isso dois companheiros que se revezam em volta
 * da bola trocam de papel (e de zona) a cada poucos décimos de segundo.
 *
 * @param {ReadonlyArray<Candidato>} candidatos
 * @param {{x:number, y:number}} bola
 * @param {Readonly<Record<Time, string | null>>} [anteriores] perseguidores da decisão anterior
 * @returns {Record<Time, string | null>}
 */
export function escolherPerseguidores(candidatos, bola, anteriores = { casa: null, visitante: null }) {
  /** @type {Record<Time, string | null>} */
  const escolhidos = { casa: null, visitante: null };
  /** @type {Record<Time, number>} */
  const dMin = { casa: Infinity, visitante: Infinity };
  /** @type {Record<Time, number>} */
  const dAnterior = { casa: Infinity, visitante: Infinity };
  for (const c of candidatos) {
    if (c.funcao === 'goleiro') continue;
    const d = Math.hypot(c.x - bola.x, c.y - bola.y);
    if (d < dMin[c.time]) {
      dMin[c.time] = d;
      escolhidos[c.time] = c.id;
    }
    if (c.id === anteriores[c.time]) dAnterior[c.time] = d;
  }
  for (const time of /** @type {Time[]} */ (['casa', 'visitante'])) {
    if (dAnterior[time] < Infinity && dAnterior[time] <= dMin[time] * (1 + HISTERESE_PERSEGUIDOR)) escolhidos[time] = anteriores[time];
  }
  return escolhidos;
}

/**
 * Ponto onde o jogador pode encontrar a bola: acompanha a bola (cópia, mesma
 * física de `passoBola`) em passos de 0,1 s e devolve a primeira posição, com a
 * bola abaixo de {@link ALTURA_DOMINIO}, que ele alcança (sem reação) a tempo.
 * Se não alcança em {@link HORIZONTE_INTERCEPTACAO} s, devolve onde a bola estará
 * ao fim do horizonte (ela já parou, em geral). O ponto fica no campo com a
 * margem de 3 m (D15), mesmo que a bola tenha saído.
 *
 * @param {{x:number, y:number, vx:number, vy:number, velMax:number, aceleracao:number}} jogador
 * @param {import('../bola.js').EstadoBola} bola não é alterada
 * @returns {{x:number, y:number}}
 */
export function pontoDeInterceptacao(jogador, bola) {
  const sombra = { ...bola };
  const n = Math.round(HORIZONTE_INTERCEPTACAO / PASSO_INTERCEPTACAO);
  for (let i = 1; i <= n; i++) {
    for (let k = 0; k < SUBPASSOS_PREVISAO; k++) passoBola(sombra);
    if (sombra.z > ALTURA_DOMINIO) continue;
    const t = i * PASSO_INTERCEPTACAO;
    if (tempoChegada(jogador, sombra, 0) <= t) return limitarAoCampoComMargem(sombra);
  }
  return limitarAoCampoComMargem(sombra);
}
