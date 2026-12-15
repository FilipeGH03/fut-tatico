import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { estaImpedido } from '../../src/sim/regras.js';

/**
 * B40 (D38): mede, numa partida 4-3-3 x 4-4-2, quantas amostras de 0,1 s têm algum companheiro do portador em
 * posição de impedimento (estaImpedido de regras.js), quantos passes terminam em 'impedimento' e quantas finalizações saem.
 * Amostra válida: fase 'jogo' com a bola no pé de alguém (ou no toque curto dele, B43), fora da janela de uma cobrança sem impedimento (lateral,
 * escanteio ou tiro de meta, B4: da reposição até o passe ou chute que a cobra).
 * @param {number} seed
 * @param {number} [duracao]
 * @returns {{ amostras: number, impedidas: number, passesImpedidos: number, chutes: number }}
 */
export function medirImpedimento(seed, duracao = 300) {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), cenario: 'partida', seed, duracao });
  while (!sim.terminou()) sim.passo();
  const eventos = sim.eventos();
  /** @type {[number, number][]} janelas [início, fim) das cobranças isentas */
  const isentas = [];
  for (const r of eventos) {
    if (r.tipo !== 'lateral' && r.tipo !== 'escanteio' && r.tipo !== 'tiro_meta') continue;
    const toque = eventos.find((v) => v.t >= r.t && (v.tipo === 'passe' || v.tipo === 'chute') && v.time === r.time);
    isentas.push([r.t, toque ? toque.t : duracao]);
  }
  let amostras = 0;
  let impedidas = 0;
  for (const e of sim.historico()) {
    if (e.fase !== 'jogo') continue;
    if (isentas.some(([ini, fim]) => e.t >= ini && e.t <= fim)) continue;
    // B43 (D41): no toque curto da condução em velocidade a bola está sem dono, mas a posse é do time e o portador segue 'com_bola'.
    const portador = e.bola.dono
      ? e.jogadores.find((j) => j.id === e.bola.dono)
      : e.posse
        ? e.jogadores.find((j) => j.time === e.posse && j.estado === 'com_bola')
        : undefined;
    if (!portador) continue;
    amostras++;
    const adversarios = e.jogadores.filter((j) => j.time !== portador.time);
    const algum = e.jogadores.some((j) => j.time === portador.time && j.id !== portador.id && estaImpedido(portador.time, e.bola, j, adversarios));
    if (algum) impedidas++;
  }
  return {
    amostras,
    impedidas,
    passesImpedidos: eventos.filter((v) => v.tipo === 'passe' && v.resultado === 'impedimento').length,
    chutes: eventos.filter((v) => v.tipo === 'chute').length,
  };
}

/**
 * Soma {@link medirImpedimento} nas seeds de `de` a `ate`.
 * @param {number} de
 * @param {number} ate
 */
export function somarImpedimento(de = 1, ate = 12) {
  const soma = { amostras: 0, impedidas: 0, passesImpedidos: 0, chutes: 0 };
  for (let s = de; s <= ate; s++) {
    const m = medirImpedimento(s);
    for (const k of Object.keys(soma)) soma[k] += m[k];
  }
  return soma;
}
