import { criarSimulacao } from '../../src/sim/simulacao.js';
import { criarEsquema } from '../../src/nucleo/esquema.js';
import { xAtaque } from '../../src/sim/regras.js';

/**
 * B41 (D39): mede, numa partida 4-3-3 x 4-4-2, quantos passes são recebidos atrás da linha defensiva adversária
 * (o receptor domina a bola mais adiantado que o penúltimo adversário, o goleiro conta, no instante do domínio),
 * quantos passes mirram um ponto atrás dela no toque, quantos passes terminam em 'impedimento' e quantas finalizações saem. Domínio: primeiro snapshot depois do toque
 * em que a bola tem dono; vale se o dono é o destinatário pretendido.
 * @param {number} seed
 * @param {number} [duracao]
 * @returns {{ atrasDaLinha: number, miraAtrasDaLinha: number, passesImpedidos: number, chutes: number }}
 */
export function medirQuebraLinha(seed, duracao = 300) {
  const sim = criarSimulacao({ casa: criarEsquema('4-3-3'), visitante: criarEsquema('4-4-2'), cenario: 'partida', seed, duracao });
  while (!sim.terminou()) sim.passo();
  const eventos = sim.eventos();
  const historico = sim.historico();
  let atrasDaLinha = 0;
  let miraAtrasDaLinha = 0;
  let i = 0;
  let k = 0;
  for (const p of eventos) {
    if (p.tipo !== 'passe' || p.resultado === 'impedimento' || p.para === null) continue;
    // Mira: o passe pretendia um ponto atrás da linha defensiva adversária no instante do toque (snapshot mais recente até o toque).
    while (k < historico.length - 1 && historico[k + 1].t <= p.t) k++;
    const antes = historico[k].jogadores
      .filter((j) => j.time !== p.time)
      .map((j) => xAtaque(p.time, j.x))
      .sort((m, n) => n - m);
    if (p.xDest !== null && xAtaque(p.time, p.xDest) > antes[1]) miraAtrasDaLinha++;
    while (i < historico.length - 1 && historico[i].t <= p.t) i++;
    const s = historico.slice(i).find((e) => e.bola.dono !== null);
    if (!s || s.bola.dono !== p.para || s.t - p.t > 8) continue;
    const r = s.jogadores.find((j) => j.id === p.para);
    if (!r || r.time !== p.time) continue;
    const a = s.jogadores
      .filter((j) => j.time !== p.time)
      .map((j) => xAtaque(p.time, j.x))
      .sort((m, n) => n - m);
    if (xAtaque(p.time, r.x) > a[1]) atrasDaLinha++;
  }
  return {
    atrasDaLinha,
    miraAtrasDaLinha,
    passesImpedidos: eventos.filter((v) => v.tipo === 'passe' && v.resultado === 'impedimento').length,
    chutes: eventos.filter((v) => v.tipo === 'chute').length,
  };
}

/**
 * Soma {@link medirQuebraLinha} nas seeds de `de` a `ate`.
 * @param {number} [de]
 * @param {number} [ate]
 */
export function somarQuebraLinha(de = 1, ate = 12) {
  const soma = { atrasDaLinha: 0, miraAtrasDaLinha: 0, passesImpedidos: 0, chutes: 0 };
  for (let s = de; s <= ate; s++) {
    const m = medirQuebraLinha(s);
    for (const k of Object.keys(soma)) soma[k] += m[k];
  }
  return soma;
}
