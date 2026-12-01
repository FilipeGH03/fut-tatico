// @ts-check

import { CAMPO } from '../nucleo/campo.js';
import { limitar } from '../nucleo/util.js';

/**
 * Regras do jogo (B4): saída de bola, gol, lateral, escanteio, tiro de meta e
 * impedimento. Funções puras sobre metros (y para cima, a casa ataca para +x):
 * quem guarda o estado (fase, placar, eventos) é a simulação, que chama estas
 * funções a cada passo. Sem DOM, sem relógio, sem aleatoriedade.
 *
 * Convenção de "saída": a bola sai quando o centro dela cruza a linha. O gol
 * vale quando o centro cruza a linha de fundo entre os postes com altura do
 * centro abaixo de `CAMPO.golAltura` (2,44 m).
 *
 * @typedef {'casa' | 'visitante'} Time
 *
 * @typedef {object} PontoBola
 * @property {number} x
 * @property {number} y
 * @property {number} z
 *
 * @typedef {object} Saida
 * @property {'lateral' | 'fundo' | 'gol'} tipo `fundo` é linha de fundo fora do gol (inclui por cima do travessão)
 * @property {number} x onde a bola cruzou a linha
 * @property {number} y onde a bola cruzou a linha
 * @property {number} z altura do centro ao cruzar
 * @property {boolean} porCima true se cruzou a linha de fundo entre os postes acima do travessão
 *
 * @typedef {object} Reposicao
 * @property {'lateral' | 'escanteio' | 'tiro_meta' | 'tiro_livre' | 'saida' | 'gol'} fase
 * @property {Time} time quem repõe (no gol, quem marcou)
 * @property {number} x onde a bola é colocada
 * @property {number} y onde a bola é colocada
 */

/** Pausa (s) antes de a bola voltar a rolar numa reposição (lateral, escanteio, tiro de meta, tiro livre, saída). */
export const PAUSA_REPOSICAO = 1;

/** Pausa (s) em que a bola fica na rede depois do gol, antes da saída de bola. */
export const PAUSA_GOL = 3;

/** Centro do campo (metros): onde a bola é colocada na saída de bola. */
export const CENTRO = Object.freeze({ x: CAMPO.comprimento / 2, y: CAMPO.largura / 2 });

/** Folga (m) de B25 (D25): quem se posiciona na saída de bola fica este tanto para dentro do próprio campo e do lado de fora do círculo central. */
export const MARGEM_SAIDA = 0.3;

/**
 * O outro time.
 * @param {Time} t
 * @returns {Time}
 */
export function oposto(t) {
  return t === 'casa' ? 'visitante' : 'casa';
}

/**
 * Time que defende o gol da linha de fundo em `x`: a casa defende x = 0.
 * @param {number} x
 * @returns {Time}
 */
export function timeQueDefende(x) {
  return x <= CAMPO.comprimento / 2 ? 'casa' : 'visitante';
}

/**
 * Coordenada no eixo de ataque do time: 0 no gol que ele defende, 105 no gol que ele ataca.
 * @param {Time} time
 * @param {number} x
 */
export function xAtaque(time, x) {
  return time === 'casa' ? x : CAMPO.comprimento - x;
}

/**
 * @param {Pick<PontoBola, 'x' | 'y'>} p
 */
function dentro(p) {
  return p.x >= 0 && p.x <= CAMPO.comprimento && p.y >= 0 && p.y <= CAMPO.largura;
}

/**
 * Detecta a saída da bola entre a posição do fim do passo anterior e a atual.
 * O ponto de cruzamento é interpolado linearmente no segmento (a bola pode
 * cruzar duas linhas num passo; vale a que ela cruzou primeiro). Devolve `null`
 * se a bola continua dentro do campo.
 *
 * @param {PontoBola} anterior
 * @param {PontoBola} atual
 * @returns {Saida | null}
 */
export function detectarSaida(anterior, atual) {
  if (dentro(atual)) return null;

  const L = CAMPO.comprimento;
  const W = CAMPO.largura;

  // Fração do segmento em que cada linha foi cruzada (Infinity = não cruzou).
  let fx = Infinity;
  let fy = Infinity;
  if (atual.x < 0 && anterior.x >= 0) fx = (0 - anterior.x) / (atual.x - anterior.x);
  else if (atual.x > L && anterior.x <= L) fx = (L - anterior.x) / (atual.x - anterior.x);
  if (atual.y < 0 && anterior.y >= 0) fy = (0 - anterior.y) / (atual.y - anterior.y);
  else if (atual.y > W && anterior.y <= W) fy = (W - anterior.y) / (atual.y - anterior.y);

  /** @type {'x' | 'y'} */
  let linha;
  let f;
  if (fx === Infinity && fy === Infinity) {
    // A bola já estava fora (ex.: foi posta fora do campo): classifica pela posição atual.
    const foraX = Math.max(0 - atual.x, atual.x - L, 0);
    const foraY = Math.max(0 - atual.y, atual.y - W, 0);
    linha = foraX >= foraY ? 'x' : 'y';
    f = 1;
  } else if (fx <= fy) {
    linha = 'x';
    f = fx;
  } else {
    linha = 'y';
    f = fy;
  }

  const ponto = {
    x: anterior.x + (atual.x - anterior.x) * f,
    y: anterior.y + (atual.y - anterior.y) * f,
    z: anterior.z + (atual.z - anterior.z) * f,
  };

  if (linha === 'y') {
    return { tipo: 'lateral', x: limitar(ponto.x, 0, L), y: atual.y < 0 ? 0 : W, z: ponto.z, porCima: false };
  }

  const xLinha = atual.x < 0 ? 0 : L;
  const y = limitar(ponto.y, 0, W);
  const entrePostes = Math.abs(y - CAMPO.largura / 2) < CAMPO.golLargura / 2;
  const abaixoTravessao = ponto.z < CAMPO.golAltura;
  if (entrePostes && abaixoTravessao) return { tipo: 'gol', x: xLinha, y, z: ponto.z, porCima: false };
  return { tipo: 'fundo', x: xLinha, y, z: ponto.z, porCima: entrePostes };
}

/**
 * Decide a reposição depois de a bola sair.
 *
 * - gol: quem ataca aquele gol marca (também gol contra); depois da pausa o
 *   time que sofreu o gol faz a saída de bola (`saidaDoGol`);
 * - lateral: repõe o time que não tocou por último;
 * - linha de fundo: se o último toque foi do defensor do gol, escanteio do
 *   atacante, no canto mais próximo; se foi do atacante (ou ninguém tocou), tiro
 *   de meta do defensor. Bola por cima do travessão segue a mesma regra (chute
 *   do atacante que passa por cima é tiro de meta).
 *
 * @param {Saida} saida
 * @param {Time | null} ultimoToque time do último jogador que tocou na bola
 * @param {Time} maisProximo time do jogador mais próximo do ponto de saída (desempata quando ninguém tocou)
 * @returns {Reposicao}
 */
export function decidirReposicao(saida, ultimoToque, maisProximo) {
  if (saida.tipo === 'lateral') {
    const tocou = ultimoToque ?? maisProximo;
    return { fase: 'lateral', time: oposto(tocou), x: saida.x, y: saida.y };
  }

  const defensor = timeQueDefende(saida.x);
  const atacante = oposto(defensor);
  const L = CAMPO.comprimento;

  if (saida.tipo === 'gol') return { fase: 'gol', time: atacante, x: saida.x, y: saida.y };

  if (ultimoToque === defensor) {
    return { fase: 'escanteio', time: atacante, x: saida.x, y: saida.y < CAMPO.largura / 2 ? 0 : CAMPO.largura };
  }
  const x = defensor === 'casa' ? CAMPO.areaPequenaProfundidade : L - CAMPO.areaPequenaProfundidade;
  return { fase: 'tiro_meta', time: defensor, x, y: CAMPO.largura / 2 };
}

/**
 * Reposição da saída de bola depois do gol: o time que sofreu o gol sai do centro.
 * @param {Time} marcador
 * @returns {Reposicao}
 */
export function saidaDoGol(marcador) {
  return { fase: 'saida', time: oposto(marcador), x: CENTRO.x, y: CENTRO.y };
}

/**
 * Impedimento, verificado no momento do passe (IDEIA: só na linha de passe).
 * O recebedor está impedido se, na hora do passe, está na metade do adversário,
 * mais perto da linha de fundo adversária que a bola e que o penúltimo
 * adversário (o goleiro conta). Passe vindo de lateral, escanteio ou tiro de
 * meta nunca é impedimento: quem chama não deve perguntar nesses casos.
 *
 * @param {Time} time time que passa
 * @param {{ x: number }} bola posição da bola no momento do passe
 * @param {{ x: number }} recebedor posição do destinatário no momento do passe
 * @param {ReadonlyArray<{ x: number }>} adversarios os 11 adversários (com o goleiro)
 * @returns {boolean}
 */
export function estaImpedido(time, bola, recebedor, adversarios) {
  const r = xAtaque(time, recebedor.x);
  if (r <= CAMPO.comprimento / 2) return false;
  if (r <= xAtaque(time, bola.x)) return false;
  if (adversarios.length < 2) return false;
  const a = adversarios.map((j) => xAtaque(time, j.x)).sort((p, q) => q - p);
  // a[0] é o último adversário (o mais perto da própria linha de fundo); a[1], o penúltimo.
  return r > a[1];
}

/**
 * Posição permitida na saída de bola (D25, B25): todos ficam no próprio campo (com a folga
 * `margem` da linha do meio) e, sendo adversário de quem cobra, também fora do círculo central
 * (9,15 m + `margem`). Quem já está num lugar permitido não se move; senão vai ao ponto mais
 * próximo: primeiro para dentro do campo, depois, se ficou no círculo, para trás pelo eixo x
 * até a borda dele.
 *
 * @param {{ x: number, y: number }} p ponto em metros
 * @param {Time} time time do jogador
 * @param {boolean} adversarioDoCobrador true se o jogador é do time que não cobra a saída
 * @param {number} [margem]
 * @returns {{ x: number, y: number }}
 */
export function restringirNaSaida(p, time, adversarioDoCobrador, margem = MARGEM_SAIDA) {
  const lado = time === 'casa' ? -1 : 1;
  const limite = CENTRO.x + lado * margem;
  let x = lado < 0 ? Math.min(p.x, limite) : Math.max(p.x, limite);
  const y = p.y;
  if (adversarioDoCobrador) {
    const raio = CAMPO.circuloCentralRaio + margem;
    const dy = y - CENTRO.y;
    if (Math.hypot(x - CENTRO.x, dy) < raio) x = CENTRO.x + lado * Math.sqrt(Math.max(0, raio * raio - dy * dy));
  }
  return { x, y };
}
