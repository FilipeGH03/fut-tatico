// @ts-check

/** Constantes do campo e da física. Unidades SI; y para cima, casa ataca para +x. */

export const CAMPO = Object.freeze({
  comprimento: 105,
  largura: 68,
  golLargura: 7.32,
  golAltura: 2.44,
  areaGrandeProfundidade: 16.5,
  areaGrandeLargura: 40.32,
  areaPequenaProfundidade: 5.5,
  areaPequenaLargura: 18.32,
  marcaPenalti: 11,
  circuloCentralRaio: 9.15,
});

export const TEMPO = Object.freeze({
  fisicaHz: 60,
  iaHz: 10,
  dtFisica: 1 / 60,
  dtIA: 1 / 10,
});

export const BOLA = Object.freeze({
  massa: 0.43,
  raio: 0.11,
  densidadeAr: 1.2,
  area: 0.038,
  arrasto: 0.25,
  rolagem: 1.0,
  restituicao: 0.6,
  gravidade: 9.81,
});

/** Faixas de velocidade (m/s) e ângulo de saída (graus) de cada toque. */
export const TOQUES = Object.freeze({
  passeCurto: Object.freeze({ velocidade: [8, 14], angulo: [0, 0] }),
  lancamento: Object.freeze({ velocidade: [18, 25], angulo: [20, 35] }),
  cruzamento: Object.freeze({ velocidade: [18, 24], angulo: [15, 25] }),
  chute: Object.freeze({ velocidade: [22, 32], angulo: [0, 15] }),
});

export const JOGADOR = Object.freeze({
  velSprint: [8, 9],
  velTrote: 4,
  aceleracao: [3, 4],
  raioControle: 0.8,
  raioDesarme: 1.2,
  raioCorpo: 0.4,
  /** D15: corpo e alvo de todo jogador ficam dentro do campo com esta margem (m) além das linhas. */
  margemCampo: 3,
});
