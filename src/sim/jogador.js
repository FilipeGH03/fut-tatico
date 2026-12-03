// @ts-check

import { CAMPO, JOGADOR, TEMPO } from '../nucleo/campo.js';
import { limitar } from '../nucleo/util.js';

/**
 * Física dos jogadores: steering de chegada com aceleração e velocidade
 * máximas do atributo, e colisão corpo a corpo. Metros, y para cima.
 * Determinístico: nenhuma aleatoriedade aqui.
 */

/**
 * @typedef {object} Corpo
 * @property {number} x m
 * @property {number} y m
 * @property {number} vx m/s
 * @property {number} vy m/s
 * @property {number} velMax m/s
 * @property {number} aceleracao m/s²
 */

/** Passo de física (s). */
export const DT = TEMPO.dtFisica;

/** Distância mínima (m) entre os centros de dois jogadores: dois corpos encostados. */
export const DIST_MIN = 2 * JOGADOR.raioCorpo;

/** Fração da aceleração usada para planejar a frenagem (margem para não oscilar). */
export const FRACAO_FREIO = 0.5;

/** Alcance (m) em que um jogador começa a desviar de outro. */
export const ALCANCE_DESVIO = 2.5;

/** D15: margem (m) além das linhas em que corpo e alvo de um jogador ficam (`JOGADOR.margemCampo`). */
export const MARGEM_CAMPO = JOGADOR.margemCampo;

/** Folga (m) acima de `DIST_MIN` deixada pela correção de colisão (evita erro de ponto flutuante). */
const FOLGA = 1e-6;

/**
 * @param {{x:number, y:number, velMax:number, aceleracao:number, vx?:number, vy?:number}} inicial
 * @returns {Corpo}
 */
export function criarJogador(inicial) {
  return {
    x: inicial.x,
    y: inicial.y,
    vx: inicial.vx ?? 0,
    vy: inicial.vy ?? 0,
    velMax: inicial.velMax,
    aceleracao: inicial.aceleracao,
  };
}

/**
 * D15: limita um ponto ao campo com a margem de {@link MARGEM_CAMPO} m. Devolve um ponto novo.
 *
 * @param {{x:number, y:number}} p
 * @returns {{x:number, y:number}}
 */
export function limitarAoCampoComMargem(p) {
  return {
    x: limitar(p.x, -MARGEM_CAMPO, CAMPO.comprimento + MARGEM_CAMPO),
    y: limitar(p.y, -MARGEM_CAMPO, CAMPO.largura + MARGEM_CAMPO),
  };
}

/**
 * D15: mantém o corpo dentro do campo com a margem (muda `j` no lugar). Quem
 * encosta no limite perde a componente da velocidade que o levaria para fora.
 *
 * @param {Pick<Corpo, 'x'|'y'|'vx'|'vy'>} j
 */
export function manterNoCampo(j) {
  const xMax = CAMPO.comprimento + MARGEM_CAMPO;
  const yMax = CAMPO.largura + MARGEM_CAMPO;
  if (j.x < -MARGEM_CAMPO) {
    j.x = -MARGEM_CAMPO;
    if (j.vx < 0) j.vx = 0;
  } else if (j.x > xMax) {
    j.x = xMax;
    if (j.vx > 0) j.vx = 0;
  }
  if (j.y < -MARGEM_CAMPO) {
    j.y = -MARGEM_CAMPO;
    if (j.vy < 0) j.vy = 0;
  } else if (j.y > yMax) {
    j.y = yMax;
    if (j.vy > 0) j.vy = 0;
  }
}

/**
 * Velocidade escalar (m/s).
 * @param {Pick<Corpo, 'vx'|'vy'>} j
 */
export function velocidade(j) {
  return Math.hypot(j.vx, j.vy);
}

/**
 * Avança um jogador um passo em direção ao alvo (muda `j` no lugar). Dois modos:
 *
 * - chegada (padrão, `passagem` falso): a velocidade desejada sobe até `velMax` e
 *   cai com raiz da distância restante, de modo que ele freia a tempo e para
 *   sobre o alvo (posicionamento);
 * - passagem (`passagem` verdadeiro, D12): o alvo é só uma direção a seguir, sem
 *   frenagem. Ele acelera até o teto e passa direto pelo ponto, como supõe
 *   `tempoChegada` (ir na bola, interceptar, pressionar). Quem chama troca de
 *   alvo ou de modo ao chegar.
 *
 * A variação de velocidade por passo nunca passa de `aceleracao · dt`, então a
 * velocidade nunca passa de `velMax` (se começou dentro) nem a aceleração do
 * atributo. Sem alvo, ele freia até parar.
 *
 * @param {Corpo} j
 * @param {{x:number, y:number}|null} alvoPedido limitado ao campo + margem (D15) antes de usar
 * @param {object} [opcoes]
 * @param {number} [opcoes.velMax] teto de velocidade desta chamada (ex.: trote), nunca acima de `j.velMax`
 * @param {ReadonlyArray<Pick<Corpo, 'x'|'y'|'vx'|'vy'>>} [opcoes.vizinhos] outros jogadores a evitar
 * @param {number} [opcoes.dt] s
 * @param {boolean} [opcoes.passagem] D12: sem frenagem, passa direto pelo alvo (padrão: chega e para)
 */
export function passoJogador(j, alvoPedido, opcoes = {}) {
  // D15: o alvo nunca fica além da margem do campo, mesmo na passagem sem frenagem.
  const alvo = alvoPedido ? limitarAoCampoComMargem(alvoPedido) : null;
  const dt = opcoes.dt ?? DT;
  const teto = Math.min(opcoes.velMax ?? j.velMax, j.velMax);
  const a = j.aceleracao;

  let dvx = 0;
  let dvy = 0;
  /** Distância até o alvo: só se desvia de quem está mais perto que ele (sem alvo, de ninguém além do alcance). */
  let distAlvo = Infinity;
  if (alvo) {
    const dx = alvo.x - j.x;
    const dy = alvo.y - j.y;
    const dist = Math.hypot(dx, dy);
    distAlvo = dist;
    const v0 = Math.hypot(j.vx, j.vy);
    if (opcoes.passagem) {
      if (dist > 0) {
        dvx = (dx / dist) * teto;
        dvy = (dy / dist) * teto;
      } else if (v0 > 0) {
        // Exatamente sobre o alvo: segue na direção em que vinha, sem freio.
        dvx = (j.vx / v0) * Math.min(v0, teto);
        dvy = (j.vy / v0) * Math.min(v0, teto);
      }
    } else if (v0 <= a * dt && dist <= v0 * dt + 0.5 * a * dt * dt) {
      // Já quase parado e o alvo ao alcance de uma frenagem neste passo: para sobre ele.
      j.x = alvo.x;
      j.y = alvo.y;
      j.vx = 0;
      j.vy = 0;
      return;
    } else if (dist > 0) {
      // O último trecho cobre no máximo metade da distância restante por passo: sem ultrapassar o alvo.
      const vd = Math.min(teto, Math.sqrt(2 * a * FRACAO_FREIO * dist), (0.5 * dist) / dt);
      dvx = (dx / dist) * vd;
      dvy = (dy / dist) * vd;
    }
  }

  if (opcoes.vizinhos && opcoes.vizinhos.length > 0) {
    const d = desviar(j, dvx, dvy, opcoes.vizinhos, teto, distAlvo);
    dvx = d.x;
    dvy = d.y;
  }

  // Limita a variação de velocidade por passo a aceleracao·dt.
  let ax = dvx - j.vx;
  let ay = dvy - j.vy;
  const dv = Math.hypot(ax, ay);
  const maxDv = a * dt;
  if (dv > maxDv) {
    ax = (ax / dv) * maxDv;
    ay = (ay / dv) * maxDv;
  }
  j.vx += ax;
  j.vy += ay;

  j.x += j.vx * dt;
  j.y += j.vy * dt;
  manterNoCampo(j);
}

/**
 * Soma à velocidade desejada um desvio dos vizinhos que estão à frente: afasta
 * e escorrega pelo lado, para dois jogadores em rota de colisão se cruzarem em
 * vez de ficarem empurrados um contra o outro. Quem está mais longe que o
 * próprio alvo não está no caminho e não é desviado: assim o jogador consegue
 * parar perto de outro (marcar a 1,5 m de um adversário, B6).
 *
 * @param {Corpo} j
 * @param {number} vdx
 * @param {number} vdy
 * @param {ReadonlyArray<Pick<Corpo, 'x'|'y'|'vx'|'vy'>>} vizinhos
 * @param {number} teto
 * @param {number} [distAlvo] m até o alvo; vizinhos mais longe que isso são ignorados
 * @returns {{x:number, y:number}}
 */
function desviar(j, vdx, vdy, vizinhos, teto, distAlvo = Infinity) {
  let x = vdx;
  let y = vdy;
  for (const o of vizinhos) {
    if (o === j) continue;
    const dx = j.x - o.x;
    const dy = j.y - o.y;
    const d = Math.hypot(dx, dy);
    if (d >= ALCANCE_DESVIO || d === 0 || d > distAlvo) continue;
    const nx = dx / d;
    const ny = dy / d;
    // Só desvia se a velocidade desejada aproxima os dois.
    const aproxima = (vdx - o.vx) * nx + (vdy - o.vy) * ny;
    if (aproxima >= 0) continue;
    const f = Math.max(0, Math.min(1, 1 - (d - DIST_MIN) / (ALCANCE_DESVIO - DIST_MIN))) * teto;
    // Tangente: sentido definido pelo lado em que o outro está (cruzamento), nunca nulo.
    const lado = vdx * ny - vdy * nx >= 0 ? 1 : -1;
    x += nx * f * 0.5 - ny * lado * f;
    y += ny * f * 0.5 + nx * lado * f;
  }
  const m = Math.hypot(x, y);
  if (m > teto) {
    x = (x / m) * teto;
    y = (y / m) * teto;
  }
  return { x, y };
}

/**
 * Colisão corpo a corpo: separa todo par a menos de `DIST_MIN` (muda os
 * jogadores no lugar) e anula a componente de velocidade que os aproxima.
 * Depois da chamada nenhum par fica abaixo de `DIST_MIN` (vale para 2 jogadores;
 * com aglomerações a relaxação é iterativa).
 *
 * @param {Corpo[]} jogadores
 * @param {number} [iteracoes]
 */
export function resolverColisoes(jogadores, iteracoes = 8) {
  const n = jogadores.length;
  for (let it = 0; it < iteracoes; it++) {
    let mexeu = false;
    for (let i = 0; i < n; i++) {
      for (let k = i + 1; k < n; k++) {
        const p = jogadores[i];
        const q = jogadores[k];
        let dx = p.x - q.x;
        let dy = p.y - q.y;
        let d = Math.hypot(dx, dy);
        if (d >= DIST_MIN) continue;
        if (d === 0) {
          // Sobrepostos exatos: separa pelo eixo x, de forma determinística.
          dx = 1;
          dy = 0;
          d = 1;
        }
        const nx = dx / d;
        const ny = dy / d;
        const meio = (DIST_MIN + FOLGA - Math.hypot(p.x - q.x, p.y - q.y)) / 2;
        p.x += nx * meio;
        p.y += ny * meio;
        q.x -= nx * meio;
        q.y -= ny * meio;
        const vn = (p.vx - q.vx) * nx + (p.vy - q.vy) * ny;
        if (vn < 0) {
          p.vx -= (vn / 2) * nx;
          p.vy -= (vn / 2) * ny;
          q.vx += (vn / 2) * nx;
          q.vy += (vn / 2) * ny;
        }
        mexeu = true;
      }
    }
    if (!mexeu) break;
  }
}

/**
 * Avança vários jogadores um passo: cada um corre ao seu alvo desviando dos
 * demais, depois a colisão garante a distância mínima.
 *
 * @param {Corpo[]} jogadores
 * @param {ReadonlyArray<{x:number, y:number}|null>} alvos mesmo índice de `jogadores`
 * @param {number} [dt]
 * @param {ReadonlyArray<boolean>} [passagem] mesmo índice: `true` = alvo de passagem, sem frenagem (D12)
 * @param {() => void} [antesDaSeparacao] chamado depois de mover todos e antes da separação de colisão (B22: contém o goleiro com a bola)
 */
export function passoJogadores(jogadores, alvos, dt = DT, passagem = [], antesDaSeparacao = undefined) {
  for (let i = 0; i < jogadores.length; i++) {
    passoJogador(jogadores[i], alvos[i] ?? null, { vizinhos: jogadores, dt, passagem: passagem[i] === true });
  }
  if (antesDaSeparacao) antesDaSeparacao();
  resolverColisoes(jogadores);
  // D15: a separação de colisão também não empurra ninguém para além da margem.
  for (const j of jogadores) manterNoCampo(j);
}
