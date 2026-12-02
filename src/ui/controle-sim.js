// @ts-check

import { DT } from '../sim/simulacao.js';

/**
 * Controle da simulação na tela (C6): play, pausa, velocidade, reiniciar e o
 * acumulador de tempo do quadro. Lógica pura (sem DOM, sem relógio próprio): quem
 * chama passa o tempo real decorrido e este módulo diz quantos passos de física
 * rodar. Não tem regra de jogo: só chama a simulação (`src/sim`).
 *
 * @typedef {import('../sim/simulacao.js').Simulacao} Simulacao
 * @typedef {import('../sim/simulacao.js').Snapshot} Snapshot
 */

/** Velocidades oferecidas (múltiplos do tempo real). */
export const VELOCIDADES = Object.freeze([0.5, 1, 2, 4]);

/** Velocidade inicial. */
export const VELOCIDADE_PADRAO = 1;

/** Seed da partida da prancheta: reiniciar repete a mesma jogada. */
export const SEED_PADRAO = 42;

/** Maior tempo real (s) aceito por quadro: aba em segundo plano não vira salto de simulação. */
export const MAX_QUADRO_S = 0.1;

/** Maior número de passos por quadro (4× a 60 fps pede 240); o excedente é descartado. */
export const MAX_PASSOS_QUADRO = 400;

/** Tolerância de ponto flutuante ao converter o acumulador em passos. */
const EPS = 1e-9;

/**
 * @typedef {object} ControleSim
 * @property {() => Simulacao | null} sim simulação atual (`null` = prancheta, sem simulação)
 * @property {() => Snapshot | null} estado snapshot mostrado: o do replay (C7) se houver, senão o ao vivo; `null` sem simulação
 * @property {() => boolean} rodando
 * @property {() => number} velocidade
 * @property {() => void} play cria a simulação se não houver (ou se já terminou) e passa a rodar; sai do replay e retoma ao vivo de onde parou
 * @property {() => void} pausa
 * @property {(v: number) => void} definirVelocidade lança se `v` não está em `VELOCIDADES`
 * @property {() => void} reiniciar recria a simulação com a mesma seed, parada em t = 0
 * @property {() => void} parar descarta a simulação (volta à prancheta)
 * @property {() => boolean} podeRevisar há simulação e ela está parada (pausada ou terminada)
 * @property {() => ReadonlyArray<Readonly<Snapshot>>} historico snapshots já simulados a 10 Hz (vazio sem simulação)
 * @property {(indice: number) => Snapshot} revisar mostra o snapshot do histórico naquele índice (replay); só com a simulação parada, senão lança
 * @property {() => number | null} indiceRevisao índice do histórico em exibição, ou `null` se está ao vivo
 * @property {(dtReal: number) => number} quadro avança pelo tempo real decorrido (s); devolve os passos dados
 */

/**
 * @param {{ criar: () => Simulacao }} opcoes `criar` monta uma simulação nova (sempre com a mesma seed)
 * @returns {ControleSim}
 */
export function criarControleSim({ criar }) {
  /** @type {Simulacao | null} */
  let sim = null;
  let rodando = false;
  let velocidade = VELOCIDADE_PADRAO;
  /** Tempo simulado (s) ainda não convertido em passos. */
  let acumulador = 0;
  /** Índice do histórico em exibição (replay); `null` = ao vivo. Só existe com a simulação parada. */
  let revisao = /** @type {number | null} */ (null);

  const parada = () => sim !== null && !rodando;

  return {
    sim: () => sim,
    estado: () => {
      if (!sim) return null;
      if (revisao !== null) {
        const h = sim.historico();
        if (revisao < h.length) return /** @type {Snapshot} */ (h[revisao]);
      }
      return sim.estado();
    },
    rodando: () => rodando,
    velocidade: () => velocidade,
    play() {
      if (!sim || sim.terminou()) {
        sim = criar();
        acumulador = 0;
      }
      revisao = null;
      rodando = true;
    },
    pausa() {
      rodando = false;
    },
    definirVelocidade(v) {
      if (!VELOCIDADES.includes(v)) throw new RangeError(`Velocidade inválida: ${String(v)}.`);
      velocidade = v;
    },
    reiniciar() {
      sim = criar();
      acumulador = 0;
      revisao = null;
      rodando = false;
    },
    parar() {
      sim = null;
      acumulador = 0;
      revisao = null;
      rodando = false;
    },
    podeRevisar: parada,
    historico: () => (sim ? sim.historico() : []),
    revisar(indice) {
      if (!sim || !parada()) throw new Error('O replay só funciona com a simulação pausada ou terminada.');
      const h = sim.historico();
      const i = Number.isFinite(indice) ? Math.min(Math.max(Math.round(indice), 0), h.length - 1) : 0;
      revisao = i;
      return /** @type {Snapshot} */ (h[i]);
    },
    indiceRevisao: () => revisao,
    quadro(dtReal) {
      if (!rodando || !sim) return 0;
      const dt = Number.isFinite(dtReal) ? Math.min(Math.max(dtReal, 0), MAX_QUADRO_S) : 0;
      acumulador += dt * velocidade;
      let n = Math.floor(acumulador / DT + EPS);
      if (n > MAX_PASSOS_QUADRO) {
        n = MAX_PASSOS_QUADRO;
        acumulador = 0;
      } else {
        acumulador = Math.max(acumulador - n * DT, 0);
      }
      let dados = 0;
      while (dados < n && !sim.terminou()) {
        sim.passo();
        dados++;
      }
      if (sim.terminou()) rodando = false;
      return dados;
    },
  };
}

/**
 * Relógio da partida, `mm:ss` (segundos inteiros, arredondados para baixo).
 * @param {number} t segundos simulados
 * @returns {string}
 */
export function formatarRelogio(t) {
  const total = Number.isFinite(t) && t > 0 ? Math.floor(t + EPS) : 0;
  const mm = Math.floor(total / 60);
  const ss = total % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

/**
 * Texto da linha do tempo do replay (C7): onde a linha está e quanto já foi jogado.
 * @param {number | null} instante `t` do snapshot em exibição (replay), ou `null` se ao vivo
 * @param {number} total tempo simulado até agora (s)
 * @returns {string}
 */
export function rotuloReplay(instante, total) {
  const fim = formatarRelogio(total);
  return instante === null ? `Ao vivo ${fim}` : `Replay ${formatarRelogio(instante)} de ${fim}`;
}

/**
 * Texto da velocidade, com vírgula decimal: `0,5×`, `1×`.
 * @param {number} v
 * @returns {string}
 */
export function rotuloVelocidade(v) {
  return `${String(v).replace('.', ',')}×`;
}

/** Avisos curtos por fase do jogo (as que não têm aviso ficam em branco). */
const ROTULOS_FASE = Object.freeze({
  gol: 'Gol!',
  lateral: 'Lateral',
  escanteio: 'Escanteio',
  tiro_meta: 'Tiro de meta',
  tiro_livre: 'Tiro livre',
  fim: 'Fim de jogo',
});

/**
 * @param {string} fase `fase` do snapshot (contrato 1.2)
 * @returns {string}
 */
export function rotuloFase(fase) {
  return Object.prototype.hasOwnProperty.call(ROTULOS_FASE, fase)
    ? /** @type {Record<string, string>} */ (ROTULOS_FASE)[fase]
    : '';
}
