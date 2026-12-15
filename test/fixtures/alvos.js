import { alvosDoTime, jogadoresDeSaida } from '../../src/sim/ia/posicionamento.js';

/** alvosDoTime com o conjunto de saída calculado de fora, como a simulação faz (bola rolando por padrão). */
export const alvosComSaida = (e, time, fase, bola, rolando = true) =>
  alvosDoTime(e, time, fase, bola, rolando, jogadoresDeSaida(e));
