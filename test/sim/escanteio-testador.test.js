import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMPO } from '../../src/nucleo/campo.js';
import { criarEsquema, funcaoEscanteio } from '../../src/nucleo/esquema.js';
import { posse433, retranca541 } from '../../src/nucleo/esquemas-prontos.js';
import { criarBola, passoBola } from '../../src/sim/bola.js';
import { PAUSA_ESCANTEIO_MAX, criarNucleoSimulacao, criarSimulacao } from '../../src/sim/simulacao.js';
import { naPropriaArea } from '../../src/sim/ia/goleiro.js';
import { oposto } from '../../src/sim/regras.js';

const L = CAMPO.comprimento;
const W = CAMPO.largura;
/** A grande área que `atacante` ataca (a do adversário dele). */
const naAreaAtacada = (atacante, p, folga) => naPropriaArea(oposto(atacante), p, folga);

function voo(bola) {
  const b = criarBola();
  Object.assign(b, { x: bola.x, y: bola.y, z: bola.z, vx: bola.vx, vy: bola.vy, vz: bola.vz, quiques: 0, vzImpacto: 0 });
  let alturaMax = b.z;
  for (let i = 0; i < 600 && b.quiques === 0; i++) {
    passoBola(b);
    alturaMax = Math.max(alturaMax, b.z);
  }
  return { alturaMax, queda: { x: b.x, y: b.y } };
}

/** Força um escanteio de `cobra` (bola solta sai pela linha de fundo) e roda até o primeiro passe depois dele. */
function forcar({ casa, visitante, seed, cobra, y, cenario = 'ataque_posicional' }) {
  const { sim, interno } = criarNucleoSimulacao(
    { casa, visitante, seed, duracao: 300, cenario },
    (inicio) => ({ ...inicio, dono: null, saida: null }),
  );
  sim.avancar(0.5);
  const defensor = cobra === 'casa' ? 'visitante' : 'casa';
  interno.registrarToque(`${defensor}-4`);
  Object.assign(interno.bola, { x: cobra === 'casa' ? L - 0.5 : 0.5, y, z: 0.11, vx: cobra === 'casa' ? 5 : -5, vy: 0, vz: 0 });
  for (let i = 0; i < 120 && sim.estado().fase !== 'escanteio'; i++) sim.passo();
  if (sim.estado().fase !== 'escanteio') return null;
  const t0 = sim.estado().t;
  const n0 = sim.eventos().length;
  let passe = null;
  let passos = 0;
  for (; passos < 60 * 40 && !passe; passos++) {
    sim.passo();
    passe = sim.eventos().slice(n0).find((e) => e.tipo === 'passe') ?? null;
  }
  return { sim, interno, passe, espera: sim.estado().t - t0, bola: { ...interno.bola } };
}

test('cruzamento do escanteio em partida simulada: alto (>= 2,5 m) e cai na grande área (seeds 1-12, os dois cantos, os dois times)', () => {
  let n = 0;
  const falhas = [];
  for (let seed = 1; seed <= 12; seed++) {
    for (const [cobra, y] of [['casa', 2], ['casa', W - 2], ['visitante', 2], ['visitante', W - 2]]) {
      const r = forcar({ casa: posse433(), visitante: retranca541(), seed, cobra, y });
      if (!r || !r.passe) continue;
      n += 1;
      const v = voo(r.bola);
      if (v.alturaMax < 2.5 || !naAreaAtacada(cobra, v.queda)) falhas.push(`seed ${seed} ${cobra} y ${y}: altura ${v.alturaMax.toFixed(2)} queda (${v.queda.x.toFixed(1)}; ${v.queda.y.toFixed(1)})`);
    }
  }
  assert.ok(n >= 40, `escanteios cobrados: ${n}`);
  assert.deepEqual(falhas, []);
});

test('escanteio: a pausa nunca passa do prazo e o cobrador toca depois de pelo menos 1 s', () => {
  for (let seed = 1; seed <= 6; seed++) {
    for (const cobra of ['casa', 'visitante']) {
      const r = forcar({ casa: criarEsquema('4-4-2'), visitante: criarEsquema('3-5-2'), seed, cobra, y: cobra === 'casa' ? 2 : W - 2 });
      assert.ok(r && r.passe, `seed ${seed} ${cobra}: cobrou`);
      assert.ok(r.espera >= 1 - 1e-9, `espera ${r.espera}`);
      assert.ok(r.espera <= PAUSA_ESCANTEIO_MAX + 0.5, `espera ${r.espera}`);
    }
  }
});

test('escanteio: esquema com todos os jogadores de linha na mesma marca (todos area, todos entrada, todos fica) cobra e o jogo segue', () => {
  for (const marca of ['area', 'entrada', 'fica']) {
    const casa = criarEsquema('4-4-2');
    for (const j of casa.jogadores) if (j.funcao !== 'goleiro') j.escanteio = marca;
    const r = forcar({ casa, visitante: retranca541(), seed: 4, cobra: 'casa', y: 2 });
    assert.ok(r, `${marca}: escanteio aconteceu`);
    assert.ok(r.espera <= PAUSA_ESCANTEIO_MAX + 0.5, `${marca}: espera ${r.espera}`);
    r.sim.avancar(20);
    assert.notEqual(r.sim.estado().fase, 'escanteio', `${marca}: a fase de escanteio terminou`);
    for (const j of r.sim.estado().jogadores) assert.ok(Number.isFinite(j.x) && Number.isFinite(j.y), `${marca}: ${j.id} finito`);
  }
});

test('partida corrida: todo escanteio é cobrado dentro do prazo por quem o ganhou, e a mesma seed repete tudo (seeds 7 e 35, 600 s)', () => {
  const rodar = (seed) => {
    const sim = criarSimulacao({ casa: posse433(), visitante: retranca541(), cenario: 'partida', seed, duracao: 600 });
    sim.avancar(600);
    return { ev: sim.eventos(), est: sim.estado() };
  };
  let total = 0;
  // Escanteio é raro na partida corrida: a soma das seeds tem que dar ao menos 2. B33 (D31/D32, defesa atrás da
  // linha da bola) zerou os de 2 e 4; entram 6 (escanteio até a D32), 3 e 7 (um cada com a D32). B29 (D28, condução
  // para o espaço) mudou a trajetória de novo: nas seeds 1 a 40 só 10 e 30 tinham escanteio (um cada). B23 (condução
  // não passa da lateral) mudou a trajetória mais uma vez: agora, nas seeds 1 a 40, 2, 11, 20, 29 e 39 (um cada).
  // B30 (D28, companheiros abrem linha de passe) mudou a trajetória outra vez: nas seeds 1 a 36 só 7, 17, 34 e 35 têm escanteio (um cada).
  // B31 (sem teletransporte na saída depois do gol) mudou a trajetória: nas seeds 1 a 60 só 7 e 35 têm escanteio (um cada).
  // B32 (espirro só com bola rasteira, D24) mudou a trajetória: nas seeds 1 a 40 agora só 20, 28 e 35 têm escanteio (um cada).
  // B34 (desvio de companheiro parado no jogo todo) mudou a trajetória: nas seeds 1 a 40 agora só 10, 13 (dois), 21, 23 e 31 têm escanteio.
  // B37 (D43, recuo atrás da bola em metros) mudou a trajetória: nas seeds 1 a 40 só 6, 10, 23 e 36 têm escanteio (um cada).
  for (const seed of [6, 10, 23]) {
    const { ev } = rodar(seed);
    ev.forEach((e, i) => {
      if (e.tipo !== 'escanteio') return;
      total += 1;
      const depois = ev.slice(i + 1).find((x) => x.tipo === 'passe' || x.tipo === 'chute');
      if (!depois) return; // fim da partida antes da cobrança
      assert.equal(depois.time, e.time, `seed ${seed}: primeiro toque é de quem cobra`);
      assert.ok(depois.t - e.t <= PAUSA_ESCANTEIO_MAX + 0.5, `seed ${seed}: cobrança ${depois.t - e.t} s depois`);
    });
  }
  assert.ok(total >= 2, `escanteios na partida: ${total}`);
  assert.deepEqual(rodar(7), rodar(7));
});

test('escanteio: o campo escanteio do esquema segue valendo no jogo (funcaoEscanteio) e o goleiro nunca vai à área', () => {
  const casa = posse433();
  const r = forcar({ casa, visitante: retranca541(), seed: 2, cobra: 'casa', y: 2 });
  assert.ok(r && r.passe);
  const gol = r.sim.estado().jogadores.find((j) => j.id === 'casa-1' || (j.time === 'casa' && j.funcao === 'goleiro'));
  assert.equal(funcaoEscanteio(casa.jogadores.find((j) => j.funcao === 'goleiro')), 'fica');
  assert.ok(gol.x < L / 2, `goleiro da casa no próprio campo (${gol.x})`);
});
