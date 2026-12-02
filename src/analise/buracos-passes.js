// @ts-check

import { tempoChegada, tempoBola, distanciaParadaBola } from '../nucleo/cinematica.js';
import { TOQUES, JOGADOR } from '../nucleo/campo.js';
import { VEL_MAX_PADRAO, ACELERACAO_PADRAO } from './pitch-control.js';

/**
 * Buracos na marcação e linhas de passe livres (contrato 1.7). Funções puras
 * sobre o snapshot do contrato 1.2; devolvem só dados (quem desenha é a frente C).
 */

/** Escala (s) da logística de risco: a mesma do pitch control. */
const ESCALA = 0.45;

/** Risco a partir do qual a linha deixa de ser livre: o adversário chega antes da bola. */
const LIMITE_LIVRE = 0.5;

/** Espaçamento (m) entre os pontos da linha de passe onde se testa a interceptação. */
const PASSO_LINHA = 1;

/** Velocidades (m/s) de saída tentadas, da menor para a maior: passe curto médio, passe curto forte e lançamento. */
const VELOCIDADES_PASSE = [
  (TOQUES.passeCurto.velocidade[0] + TOQUES.passeCurto.velocidade[1]) / 2,
  TOQUES.passeCurto.velocidade[1],
  TOQUES.lancamento.velocidade[0],
  TOQUES.lancamento.velocidade[1],
];

/**
 * @typedef {object} JogadorAnalise
 * @property {string} id
 * @property {string} time "casa" ou "visitante"
 * @property {string} [funcao]
 * @property {number} x m
 * @property {number} y m
 * @property {number} [vx] m/s
 * @property {number} [vy] m/s
 * @property {number} [velMax] m/s (opcional; padrão 8,5)
 * @property {number} [aceleracao] m/s² (opcional; padrão 3,5)
 */

/**
 * Adversários sem defensor a menos de `raio` metros. O goleiro do time que
 * ataca não entra (ninguém o marca). `distanciaMarcador` é a distância ao
 * defensor mais próximo (Infinity se o time que defende não tem jogador).
 *
 * @param {{ jogadores: JogadorAnalise[] }} estado snapshot (contrato 1.2)
 * @param {string} timeQueDefende "casa" ou "visitante"
 * @param {number} [raio] m
 * @returns {{ id: string, x: number, y: number, distanciaMarcador: number }[]}
 */
export function buracos(estado, timeQueDefende, raio = 5) {
  const jogadores = estado.jogadores || [];
  const defensores = jogadores.filter((j) => j.time === timeQueDefende);
  const resultado = [];
  for (const atacante of jogadores) {
    if (atacante.time === timeQueDefende || atacante.funcao === 'goleiro') continue;
    let menor = Infinity;
    for (const d of defensores) {
      const dist = Math.hypot(d.x - atacante.x, d.y - atacante.y);
      if (dist < menor) menor = dist;
    }
    if (menor >= raio) {
      resultado.push({ id: atacante.id, x: atacante.x, y: atacante.y, distanciaMarcador: menor });
    }
  }
  return resultado;
}

/**
 * Menor velocidade de saída (m/s) da lista com que a bola rasteira chega a `distancia`.
 * Se nenhuma chega, devolve a maior (e `tempoBola` dará Infinity).
 *
 * @param {number} distancia m
 * @returns {number}
 */
function velocidadeDoPasse(distancia) {
  for (const v of VELOCIDADES_PASSE) {
    if (distanciaParadaBola(v) >= distancia) return v;
  }
  return VELOCIDADES_PASSE[VELOCIDADES_PASSE.length - 1];
}

/**
 * Tempo (s) do adversário até interceptar a bola em `ponto`: ele só precisa
 * chegar a `raioControle` do ponto, não ao ponto em si.
 *
 * @param {import('../nucleo/cinematica.js').CorpoMovel} adv
 * @param {{x:number, y:number}} ponto
 * @returns {number}
 */
function tempoInterceptar(adv, ponto) {
  const dx = ponto.x - adv.x;
  const dy = ponto.y - adv.y;
  const d = Math.hypot(dx, dy);
  if (d <= JOGADOR.raioControle) return 0;
  const k = (d - JOGADOR.raioControle) / d;
  return tempoChegada(adv, { x: adv.x + dx * k, y: adv.y + dy * k });
}

/**
 * Risco (0–1) de o passe de `origem` a `destino` ser interceptado: o maior, ao
 * longo da linha, da probabilidade de algum adversário chegar antes da bola
 * (mesma logística do pitch control sobre `tempoChegada` − `tempoBola`).
 *
 * @param {{x:number, y:number}} origem
 * @param {{x:number, y:number}} destino
 * @param {import('../nucleo/cinematica.js').CorpoMovel[]} adversarios
 * @returns {number}
 */
function riscoDaLinha(origem, destino, adversarios) {
  if (adversarios.length === 0) return 0;
  const dx = destino.x - origem.x;
  const dy = destino.y - origem.y;
  const d = Math.hypot(dx, dy);
  if (d === 0) return 0;
  const velocidade = velocidadeDoPasse(d);
  if (tempoBola(origem, destino, velocidade) === Infinity) return 1;

  const n = Math.max(1, Math.ceil(d / PASSO_LINHA));
  const ponto = { x: 0, y: 0 };
  let risco = 0;
  for (let i = 1; i <= n; i++) {
    const f = i / n;
    ponto.x = origem.x + dx * f;
    ponto.y = origem.y + dy * f;
    const tBola = tempoBola(origem, ponto, velocidade);
    for (const adv of adversarios) {
      const p = 1 / (1 + Math.exp(-(tBola - tempoInterceptar(adv, ponto)) / ESCALA));
      if (p > risco) risco = p;
    }
  }
  return risco;
}

/**
 * Linhas de passe do portador a cada companheiro. `risco` (0–1) vem de
 * `tempoChegada` dos adversários × `tempoBola` do passe rasteiro; `livre` é
 * verdadeiro quando nenhum adversário chega antes da bola em ponto algum da
 * linha (risco < 0,5). Id do portador desconhecido devolve lista vazia.
 *
 * @param {{ jogadores: JogadorAnalise[] }} estado snapshot (contrato 1.2)
 * @param {string} idPortador id do contrato 1.2 (`"casa-8"`)
 * @returns {{ para: string, livre: boolean, risco: number }[]}
 */
export function linhasPasse(estado, idPortador) {
  const jogadores = estado.jogadores || [];
  const portador = jogadores.find((j) => j.id === idPortador);
  if (!portador) return [];

  const adversarios = jogadores
    .filter((j) => j.time !== portador.time)
    .map((j) => ({
      x: j.x,
      y: j.y,
      vx: j.vx || 0,
      vy: j.vy || 0,
      velMax: j.velMax ?? VEL_MAX_PADRAO,
      aceleracao: j.aceleracao ?? ACELERACAO_PADRAO,
    }));

  return jogadores
    .filter((j) => j.time === portador.time && j.id !== idPortador)
    .map((j) => {
      const risco = riscoDaLinha(portador, j, adversarios);
      return { para: j.id, livre: risco < LIMITE_LIVRE, risco };
    });
}
