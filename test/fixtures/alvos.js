import { PONTOS_ATAQUE_AREA } from '../../src/sim/ia/ataque-area.js';
import { pontoDoEscanteio } from '../../src/sim/ia/escanteio.js';
import { alvosDoTime, jogadoresDeSaida } from '../../src/sim/ia/posicionamento.js';

/** alvosDoTime com o conjunto de saída calculado de fora, como a simulação faz (bola rolando por padrão). */
export const alvosComSaida = (e, time, fase, bola, rolando = true) =>
  alvosDoTime(e, time, fase, bola, rolando, jogadoresDeSaida(e));

/**
 * B39 (D35): os pontos da grande área adversária para onde o ataque leva companheiros quando o portador está aberto no último
 * terço (nos dois lados do campo). O alvo de quem vai para lá não bate com a foto da fase.
 * @param {'casa' | 'visitante'} time time que ataca
 */
export const pontosDeAtaqueNaArea = (time) =>
  [0, 68].flatMap((y) => PONTOS_ATAQUE_AREA.map((p) => pontoDoEscanteio(time, { x: 0, y }, p.dx, p.dy)));

/** O alvo é um dos pontos do ataque à área de `time` (B39)? */
export const alvoDeAtaqueNaArea = (time, alvo) => pontosDeAtaqueNaArea(time).some((q) => Math.hypot(q.x - alvo.x, q.y - alvo.y) < 1e-6);
