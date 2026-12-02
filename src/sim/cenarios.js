// @ts-check

import { CAMPO } from '../nucleo/campo.js';
import { paraMetros } from '../nucleo/esquema.js';
import { limitar } from '../nucleo/util.js';

/**
 * Cenários (contrato 1.5): a única fonte da lista de cenários e da montagem do
 * início de cada um. Funções puras sobre os esquemas já validados; sem DOM, sem
 * relógio e sem aleatoriedade (a simulação aplica o resultado de `montarCenario`).
 *
 * @typedef {import('../nucleo/esquema.js').Esquema} Esquema
 * @typedef {import('../nucleo/esquema.js').JogadorEsquema} JogadorEsquema
 * @typedef {'casa' | 'visitante'} Time
 * @typedef {'ataque' | 'defesa' | 'transicao'} Foto
 *
 * @typedef {object} InicioCenario
 * @property {Record<string, { x: number, y: number }>} posicoes metros, uma por jogador (`"casa-8"`)
 * @property {{ x: number, y: number }} bola metros
 * @property {string | null} dono id de quem começa com a bola (`null` = bola solta)
 * @property {Time | null} perdeuPosse time que acaba de perder a bola (começa na fase de transição), ou `null`
 * @property {Time | null} [saida] time que faz a saída de bola no centro (a partida começa na fase `saida`, com a bola
 *   no centro e o cobrador escolhido pela simulação); `null` ou ausente = começa em jogo
 *
 * @typedef {object} Cenario
 * @property {string} id
 * @property {string} nome
 * @property {number} duracaoPadrao s simulados
 * @property {(esquemas: Record<Time, Esquema>) => InicioCenario} montar
 *
 * @typedef {object} CenarioPublico
 * @property {string} id
 * @property {string} nome
 * @property {number} duracaoPadrao
 */

/** Duração (s) padrão da partida corrida. */
export const DURACAO_PARTIDA = 300;

/** Centro do campo (metros). */
const CENTRO = Object.freeze({ x: CAMPO.comprimento / 2, y: CAMPO.largura / 2 });

/** Faixa de x (metros) considerada meio-campo no ataque posicional. */
const MEIO_CAMPO = Object.freeze({ min: 0.35 * CAMPO.comprimento, max: 0.65 * CAMPO.comprimento });

/** Contra-ataque 3v2: onde a bola e os três atacantes começam (x do ataque, metros). */
const CONTRA = Object.freeze({
  /** Bola (e o portador). */
  bola: Object.freeze({ x: 62, y: CENTRO.y }),
  /** Os três atacantes, do y menor para o maior (o do meio leva a bola). */
  atacantes: Object.freeze([
    Object.freeze({ x: 60, y: 22 }),
    Object.freeze({ x: 62, y: CENTRO.y }),
    Object.freeze({ x: 60, y: 46 }),
  ]),
  /** Os dois defensores do visitante, à frente da bola, do y menor para o maior. */
  defensores: Object.freeze([Object.freeze({ x: 76, y: 29 }), Object.freeze({ x: 78, y: 39 })]),
  /** Os demais jogadores de linha ficam pelo menos esta distância (m) atrás da bola. */
  recuoDemais: 5,
});

/** Quem forma o trio de ataque do contra-ataque: primeiro os mais ofensivos. */
const PRIORIDADE_ATAQUE = Object.freeze(['atacante', 'ponta', 'meia', 'volante', 'lateral', 'zagueiro']);
/** Quem defende o contra-ataque: primeiro a defesa. */
const PRIORIDADE_DEFESA = Object.freeze(['zagueiro', 'lateral', 'volante', 'meia', 'ponta', 'atacante']);

/**
 * @param {string} funcao
 * @param {ReadonlyArray<string>} ordem
 */
function prioridade(funcao, ordem) {
  const i = ordem.indexOf(funcao);
  return i < 0 ? ordem.length : i;
}

/**
 * @param {Time} time
 * @param {number} num
 */
function idDe(time, num) {
  return `${time}-${num}`;
}

/**
 * @param {Esquema} esquema
 * @returns {JogadorEsquema}
 */
function goleiroDe(esquema) {
  const g = esquema.jogadores.find((j) => j.funcao === 'goleiro');
  if (!g) throw new Error('Esquema sem goleiro.');
  return g;
}

/**
 * Jogadores de linha (sem o goleiro), em ordem de id.
 * @param {Esquema} esquema
 */
function jogadoresDeLinha(esquema) {
  return esquema.jogadores.filter((j) => j.funcao !== 'goleiro').sort((a, b) => a.id - b.id);
}

/**
 * Posição (metros) de um jogador numa foto do esquema.
 * @param {JogadorEsquema} j
 * @param {Time} time
 * @param {Foto} foto
 */
function naFoto(j, time, foto) {
  return paraMetros(j.posicoes[foto], time);
}

/**
 * Os 22 jogadores de cada time na foto pedida.
 * @param {Record<Time, Esquema>} esquemas
 * @param {Record<Time, Foto>} fotos
 * @returns {Record<string, { x: number, y: number }>}
 */
function posicionar(esquemas, fotos) {
  /** @type {Record<string, { x: number, y: number }>} */
  const posicoes = {};
  for (const time of /** @type {Time[]} */ (['casa', 'visitante'])) {
    for (const j of esquemas[time].jogadores) posicoes[idDe(time, j.id)] = naFoto(j, time, fotos[time]);
  }
  return posicoes;
}

/** Saída do goleiro: bola com o goleiro da casa, visitante na foto de defesa. */
function saidaGoleiro(/** @type {Record<Time, Esquema>} */ esquemas) {
  const posicoes = posicionar(esquemas, { casa: 'defesa', visitante: 'defesa' });
  const dono = idDe('casa', goleiroDe(esquemas.casa).id);
  return /** @type {InicioCenario} */ ({
    posicoes,
    bola: { x: posicoes[dono].x, y: posicoes[dono].y },
    dono,
    perdeuPosse: null,
  });
}

/** Ataque posicional: casa na foto de ataque com a bola no meio-campo, visitante em defesa. */
function ataquePosicional(/** @type {Record<Time, Esquema>} */ esquemas) {
  const posicoes = posicionar(esquemas, { casa: 'ataque', visitante: 'defesa' });
  // Leva a bola o jogador de linha cuja foto de ataque está mais perto do centro (empate: menor id).
  let melhor = jogadoresDeLinha(esquemas.casa)[0];
  let dMin = Infinity;
  for (const j of jogadoresDeLinha(esquemas.casa)) {
    const d = Math.abs(posicoes[idDe('casa', j.id)].x - CENTRO.x);
    if (d < dMin) {
      dMin = d;
      melhor = j;
    }
  }
  const dono = idDe('casa', melhor.id);
  // Garante que a bola começa no meio-campo, mesmo que a foto do portador seja mais recuada ou avançada.
  const p = { x: limitar(posicoes[dono].x, MEIO_CAMPO.min, MEIO_CAMPO.max), y: posicoes[dono].y };
  posicoes[dono] = p;
  return /** @type {InicioCenario} */ ({ posicoes, bola: { x: p.x, y: p.y }, dono, perdeuPosse: null });
}

/** Contra-ataque 3v2: três atacantes da casa com a bola contra dois defensores do visitante à frente dela. */
function contraAtaque3v2(/** @type {Record<Time, Esquema>} */ esquemas) {
  const posicoes = posicionar(esquemas, { casa: 'transicao', visitante: 'transicao' });
  const limiteDemais = CONTRA.bola.x - CONTRA.recuoDemais;

  const trio = jogadoresDeLinha(esquemas.casa)
    .sort(
      (a, b) =>
        prioridade(a.funcao, PRIORIDADE_ATAQUE) - prioridade(b.funcao, PRIORIDADE_ATAQUE) ||
        b.posicoes.ataque.x - a.posicoes.ataque.x ||
        a.id - b.id,
    )
    .slice(0, 3)
    .sort((a, b) => a.posicoes.ataque.y - b.posicoes.ataque.y || a.id - b.id);
  const defensores = jogadoresDeLinha(esquemas.visitante)
    .sort((a, b) => prioridade(a.funcao, PRIORIDADE_DEFESA) - prioridade(b.funcao, PRIORIDADE_DEFESA) || a.id - b.id)
    .slice(0, 2)
    .sort((a, b) => naFoto(a, 'visitante', 'defesa').y - naFoto(b, 'visitante', 'defesa').y || a.id - b.id);

  // Os demais (goleiros fora) ficam na foto de transição, atrás da jogada.
  for (const time of /** @type {Time[]} */ (['casa', 'visitante'])) {
    for (const j of jogadoresDeLinha(esquemas[time])) {
      const id = idDe(time, j.id);
      posicoes[id] = { x: Math.min(posicoes[id].x, limiteDemais), y: posicoes[id].y };
    }
  }
  trio.forEach((j, i) => {
    posicoes[idDe('casa', j.id)] = { x: CONTRA.atacantes[i].x, y: CONTRA.atacantes[i].y };
  });
  defensores.forEach((j, i) => {
    posicoes[idDe('visitante', j.id)] = { x: CONTRA.defensores[i].x, y: CONTRA.defensores[i].y };
  });
  return /** @type {InicioCenario} */ ({
    posicoes,
    bola: { x: CONTRA.bola.x, y: CONTRA.bola.y },
    dono: idDe('casa', trio[1].id),
    perdeuPosse: 'visitante',
  });
}

/** Pressão alta: bola com o zagueiro da casa, visitante na foto de ataque (adiantada). */
function pressaoAlta(/** @type {Record<Time, Esquema>} */ esquemas) {
  const posicoes = posicionar(esquemas, { casa: 'defesa', visitante: 'ataque' });
  const linha = jogadoresDeLinha(esquemas.casa);
  const portador =
    linha.find((j) => j.funcao === 'zagueiro') ?? linha.find((j) => j.funcao === 'lateral') ?? linha[0];
  const dono = idDe('casa', portador.id);
  return /** @type {InicioCenario} */ ({
    posicoes,
    bola: { x: posicoes[dono].x, y: posicoes[dono].y },
    dono,
    perdeuPosse: null,
  });
}

/**
 * Partida corrida (B16): saída de bola de verdade. Os dois times na foto de defesa, a bola no centro e a casa faz a
 * saída (fase `saida`): a simulação põe o cobrador da casa na bola, como em qualquer reposição.
 */
function partida(/** @type {Record<Time, Esquema>} */ esquemas) {
  return /** @type {InicioCenario} */ ({
    posicoes: posicionar(esquemas, { casa: 'defesa', visitante: 'defesa' }),
    bola: { x: CENTRO.x, y: CENTRO.y },
    dono: null,
    perdeuPosse: null,
    saida: 'casa',
  });
}

/** @type {ReadonlyArray<Cenario>} */
const LISTA = Object.freeze(
  /** @type {Cenario[]} */ ([
    { id: 'saida_goleiro', nome: 'Saída de bola do goleiro', duracaoPadrao: 30, montar: saidaGoleiro },
    { id: 'ataque_posicional', nome: 'Ataque posicional', duracaoPadrao: 30, montar: ataquePosicional },
    { id: 'contra_ataque_3v2', nome: 'Contra-ataque 3v2', duracaoPadrao: 20, montar: contraAtaque3v2 },
    { id: 'pressao_alta', nome: 'Defesa contra a pressão alta', duracaoPadrao: 30, montar: pressaoAlta },
    { id: 'partida', nome: 'Partida corrida', duracaoPadrao: DURACAO_PARTIDA, montar: partida },
  ]).map((c) => Object.freeze(c)),
);

/**
 * Os cenários do contrato 1.5, na ordem do contrato.
 * @returns {CenarioPublico[]}
 */
export function listarCenarios() {
  return LISTA.map(({ id, nome, duracaoPadrao }) => ({ id, nome, duracaoPadrao }));
}

/**
 * O cenário pelo id, ou `null` se não existir.
 * @param {string} id
 * @returns {Cenario | null}
 */
export function obterCenario(id) {
  return LISTA.find((c) => c.id === id) ?? null;
}

/**
 * Monta o início do cenário para os esquemas (já validados) dos dois times.
 * @param {string} id
 * @param {Record<Time, Esquema>} esquemas
 * @returns {InicioCenario}
 */
export function montarCenario(id, esquemas) {
  const c = obterCenario(id);
  if (!c) throw new Error(`Cenário desconhecido: ${String(id)}.`);
  return c.montar(esquemas);
}
