// @ts-check

import { criarAleatorio } from '../nucleo/aleatorio.js';
import { TEMPO } from '../nucleo/campo.js';
import { paraMetros, validarEsquema } from '../nucleo/esquema.js';
import { criarBola, passoBola } from './bola.js';
import { criarJogador, passoJogadores } from './jogador.js';

/**
 * Loop e API do simulador (contratos 1.2 e 1.4). Sem DOM, sem relógio: o tempo
 * simulado é o contador de passos dividido por 60, e toda aleatoriedade (quando
 * houver) vem do gerador com seed. Mesma entrada ⇒ mesmos estados, bit a bit.
 *
 * IA provisória (B3): a cada passo de IA cada jogador vai para a foto da fase
 * (ataque se o time tem a posse, defesa se é o adversário, transição se a bola
 * é disputada). A IA de verdade (B5 em diante) troca `decidirAlvos`.
 *
 * @typedef {import('../nucleo/esquema.js').Esquema} Esquema
 * @typedef {import('../nucleo/esquema.js').JogadorEsquema} JogadorEsquema
 * @typedef {import('../nucleo/esquema.js').Lado} Lado
 * @typedef {import('./jogador.js').Corpo} Corpo
 *
 * @typedef {object} OpcoesSimulacao
 * @property {Esquema} casa
 * @property {Esquema} visitante
 * @property {string} [cenario] id do contrato 1.5 (padrão `"partida"`)
 * @property {number} [seed] inteiro (padrão 0)
 * @property {number} [duracao] s simulados (padrão do cenário)
 *
 * @typedef {object} SnapshotBola
 * @property {number} x
 * @property {number} y
 * @property {number} z
 * @property {number} vx
 * @property {number} vy
 * @property {number} vz
 * @property {string | null} dono
 *
 * @typedef {object} SnapshotJogador
 * @property {string} id `"<time>-<id do esquema>"`
 * @property {Lado} time
 * @property {number} num
 * @property {string} funcao
 * @property {number} x
 * @property {number} y
 * @property {number} vx
 * @property {number} vy
 * @property {number} velMax m/s, do atributo do esquema (D13)
 * @property {number} aceleracao m/s², do atributo do esquema (D13)
 * @property {string} estado
 * @property {{ x: number, y: number } | null} alvo
 *
 * @typedef {object} Snapshot
 * @property {number} t s
 * @property {string} fase
 * @property {{ casa: number, visitante: number }} placar
 * @property {Lado | null} posse
 * @property {SnapshotBola} bola
 * @property {SnapshotJogador[]} jogadores
 *
 * @typedef {object} Evento
 * @property {number} t
 * @property {string} tipo
 * @property {string | null} time
 * @property {string | null} de
 * @property {string | null} para
 * @property {number | null} x
 * @property {number | null} y
 * @property {number | null} xDest
 * @property {number | null} yDest
 * @property {string | null} resultado
 *
 * @typedef {object} Simulacao
 * @property {() => void} passo avança DT = 1/60 s
 * @property {(segundos: number) => void} avancar
 * @property {() => Snapshot} estado cópia do estado atual (contrato 1.2)
 * @property {() => Evento[]} eventos cópia dos eventos (contrato 1.3)
 * @property {() => ReadonlyArray<Readonly<Snapshot>>} historico snapshots a 10 Hz mais o final (fase fim), congelados (somente leitura)
 * @property {() => boolean} terminou
 */

/** Passo de física (s). */
export const DT = TEMPO.dtFisica;
/** Frequência da IA (Hz). */
export const IA_HZ = TEMPO.iaHz;
/** Frequência do histórico (Hz). */
export const HIST_HZ = 10;

/** Passos de física por decisão da IA. */
const PASSOS_POR_IA = Math.round(TEMPO.fisicaHz / IA_HZ);
/** Passos de física por snapshot do histórico. */
const PASSOS_POR_HIST = Math.round(TEMPO.fisicaHz / HIST_HZ);

/** Posição da bola na saída de bola (metros): centro do campo. */
const CENTRO = Object.freeze({ x: 52.5, y: 34 });

/**
 * Cenários conhecidos pela simulação. A montagem dos demais (contrato 1.5)
 * entra com B10; hoje só a partida corrida existe.
 * @type {Readonly<Record<string, { duracaoPadrao: number }>>}
 */
const CENARIOS = Object.freeze({
  partida: Object.freeze({ duracaoPadrao: 300 }),
});

/** @typedef {'casa' | 'visitante'} Time */
/** @type {ReadonlyArray<Time>} */
const TIMES = ['casa', 'visitante'];

/**
 * @typedef {object} Atleta
 * @property {string} id
 * @property {Time} time
 * @property {number} num
 * @property {string} funcao
 * @property {JogadorEsquema} esquema
 * @property {Corpo} corpo
 * @property {{ x: number, y: number } | null} alvo
 * @property {string} estado
 */

/**
 * Cria a simulação.
 *
 * @param {OpcoesSimulacao} opcoes
 * @returns {Simulacao}
 */
export function criarSimulacao(opcoes) {
  const o = opcoes ?? /** @type {OpcoesSimulacao} */ ({});
  const cenario = o.cenario ?? 'partida';
  const def = Object.prototype.hasOwnProperty.call(CENARIOS, cenario) ? CENARIOS[cenario] : null;
  if (!def) throw new Error(`Cenário desconhecido: ${String(cenario)}.`);

  const seed = o.seed ?? 0;
  if (!Number.isFinite(seed)) throw new Error(`Seed inválida: ${String(seed)}.`);
  const duracao = o.duracao ?? def.duracaoPadrao;
  if (typeof duracao !== 'number' || !(duracao > 0) || !Number.isFinite(duracao)) {
    throw new Error(`Duração inválida: ${String(duracao)}. Use segundos simulados maiores que zero.`);
  }

  /** @type {Record<Time, Esquema>} */
  const esquemas = { casa: o.casa, visitante: o.visitante };
  for (const time of TIMES) {
    const r = validarEsquema(esquemas[time]);
    if (!r.ok) {
      throw new Error(`Esquema do time ${time} inválido: ${r.erros.join(' ')}`);
    }
    // Cópia: mudar o esquema depois não mexe na simulação em andamento.
    esquemas[time] = structuredClone(esquemas[time]);
  }

  // Reservado para a IA e os toques (B5 em diante); com a IA provisória nada sorteia.
  const aleatorio = criarAleatorio(seed);
  void aleatorio;

  /** @type {Atleta[]} */
  const atletas = [];
  for (const time of TIMES) {
    const ordenados = [...esquemas[time].jogadores].sort((a, b) => a.id - b.id);
    for (const j of ordenados) {
      const p = paraMetros(j.posicoes.defesa, time);
      atletas.push({
        id: `${time}-${j.id}`,
        time,
        num: j.id,
        funcao: j.funcao,
        esquema: j,
        corpo: criarJogador({ x: p.x, y: p.y, velMax: j.atributos.velMax, aceleracao: j.atributos.aceleracao }),
        alvo: null,
        estado: 'posicionando',
      });
    }
  }
  const corpos = atletas.map((a) => a.corpo);

  const bola = criarBola({ x: CENTRO.x, y: CENTRO.y });
  /** @type {string | null} */
  let dono = null;
  let fase = 'jogo';
  const placar = { casa: 0, visitante: 0 };
  /** @type {Evento[]} */
  const eventos = [];
  /** @type {Snapshot[]} */
  const historico = [];

  let passos = 0;

  /** @returns {Time | null} */
  function posse() {
    if (dono === null) return null;
    const a = atletas.find((x) => x.id === dono);
    return a ? a.time : null;
  }

  /** IA provisória: cada jogador vai para a foto da fase. */
  function decidirAlvos() {
    const p = posse();
    for (const a of atletas) {
      /** @type {'ataque' | 'defesa' | 'transicao'} */
      const foto = p === null ? 'transicao' : p === a.time ? 'ataque' : 'defesa';
      const m = paraMetros(a.esquema.posicoes[foto], a.time);
      a.alvo = { x: m.x, y: m.y };
      a.estado = a.id === dono ? 'com_bola' : 'posicionando';
    }
  }

  /** @returns {Snapshot} */
  function montarSnapshot() {
    return {
      t: passos / TEMPO.fisicaHz,
      fase,
      placar: { casa: placar.casa, visitante: placar.visitante },
      posse: posse(),
      bola: { x: bola.x, y: bola.y, z: bola.z, vx: bola.vx, vy: bola.vy, vz: bola.vz, dono },
      jogadores: atletas.map((a) => ({
        id: a.id,
        time: a.time,
        num: a.num,
        funcao: a.funcao,
        x: a.corpo.x,
        y: a.corpo.y,
        vx: a.corpo.vx,
        vy: a.corpo.vy,
        velMax: a.esquema.atributos.velMax,
        aceleracao: a.esquema.atributos.aceleracao,
        estado: a.estado,
        alvo: a.alvo ? { x: a.alvo.x, y: a.alvo.y } : null,
      })),
    };
  }

  function registrarHistorico() {
    historico.push(congelar(montarSnapshot()));
  }

  function terminou() {
    return passos / TEMPO.fisicaHz >= duracao;
  }

  function passo() {
    if (terminou()) return;
    passoJogadores(corpos, atletas.map((a) => a.alvo), DT);
    passoBola(bola, DT);
    passos += 1;
    if (terminou()) fase = 'fim';
    if (passos % PASSOS_POR_IA === 0) decidirAlvos();
    // O snapshot final (fase fim) entra sempre, mesmo fora da grade de 0,1 s (D13);
    // na grade ele já é o snapshot regular, sem duplicar.
    if (passos % PASSOS_POR_HIST === 0 || fase === 'fim') registrarHistorico();
  }

  /** @param {number} segundos */
  function avancar(segundos) {
    if (typeof segundos !== 'number' || !Number.isFinite(segundos) || segundos < 0) {
      throw new Error(`Tempo inválido: ${String(segundos)}. Use segundos maiores ou iguais a zero.`);
    }
    const n = Math.round(segundos * TEMPO.fisicaHz);
    for (let i = 0; i < n && !terminou(); i++) passo();
  }

  decidirAlvos();
  registrarHistorico();

  return {
    passo,
    avancar,
    estado: montarSnapshot,
    eventos: () => eventos.map((e) => ({ ...e })),
    historico: () => Object.freeze(historico.slice()),
    terminou,
  };
}

/**
 * Congela o objeto e tudo dentro dele (snapshots do histórico são somente leitura).
 * @template T
 * @param {T} obj
 * @returns {T}
 */
function congelar(obj) {
  if (obj !== null && typeof obj === 'object') {
    for (const v of Object.values(obj)) congelar(v);
    Object.freeze(obj);
  }
  return obj;
}
