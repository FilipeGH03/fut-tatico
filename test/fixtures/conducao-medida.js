import { criarSimulacao } from '../../src/sim/simulacao.js';
import { ESQUEMAS_PRONTOS } from '../../src/nucleo/esquemas-prontos.js';

/**
 * B43 (D41): mede a condução do portador de linha nas partidas 4-3-3 posse x 4-4-2 pressão alta.
 *
 * - Amostra de condução livre (10 Hz, fase `jogo`): o time tem a posse (`posse`), o jogador de linha
 *   `com_bola` está conduzindo (inclui o toque curto, em que `bola.dono` é null), já passou de 0,3 s com a bola
 *   (TEMPO_MIN_POSSE: antes disso ele só olha o jogo e não decidiu conduzir) e nenhum adversário está a menos
 *   de `RAIO_LIVRE` m do trecho portador→alvo. Soma a velocidade e conta amostras.
 * - Perda na condução: `recuperacao` do adversário cujo snapshot anterior mostra a posse do outro time com um
 *   jogador de linha `com_bola` (bola passada ou chutada tem `posse` null e não entra).
 * - Janelas do toque curto (`bola.dono` null com posse de um time): quantas houve, quantos eventos caíram dentro delas
 *   (o toque não é passe nem recuperação: deve ser 0) e quantas terminaram numa saída de bola (B23: deve ser 0).
 *
 * @param {number[]} seeds
 * @param {number} [duracao]
 */
export const RAIO_LIVRE = 5;

/** Teto de posse do jogador de linha (B38, `POSSE_MAX` em simulacao.js), s. */
export const POSSE_MAX_TESTE = 6;

/** @param {{x:number,y:number}} p @param {{x:number,y:number}} a @param {{x:number,y:number}} b */
function distSegmento(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const c = dx * dx + dy * dy;
  const u = c < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / c));
  return Math.hypot(p.x - (a.x + dx * u), p.y - (a.y + dy * u));
}

export function medirConducao(seeds, duracao = 300, opcoes = {}) {
  let amostras = 0;
  let somaVel = 0;
  let somaFracao = 0;
  let perdas = 0;
  let passes = 0;
  let recuperacoes = 0;
  let paradoLivre = 0;
  let janelas = 0;
  let eventosNoToque = 0;
  let saidasNoToque = 0;
  for (const seed of seeds) {
    const sim = criarSimulacao({
      casa: opcoes.casa ?? ESQUEMAS_PRONTOS.posse433(),
      visitante: opcoes.visitante ?? ESQUEMAS_PRONTOS.pressaoAlta442(),
      seed,
      duracao,
    });
    while (!sim.terminou()) sim.passo();
    const h = sim.historico();
    const eventos = sim.eventos();
    for (const e of eventos) {
      if (e.tipo === 'passe') passes++;
      if (e.tipo === 'recuperacao') recuperacoes++;
    }
    let anterior = null;
    let desde = 0;
    for (let i = 0; i < h.length; i++) {
      const s = h[i];
      const c = s.fase === 'jogo' && s.posse !== null ? s.jogadores.find((j) => j.time === s.posse && j.estado === 'com_bola' && j.funcao !== 'goleiro') : undefined;
      if (!c || !c.alvo) {
        anterior = null;
        continue;
      }
      if (c.id !== anterior) {
        anterior = c.id;
        desde = s.t;
      }
      // Só depois de TEMPO_MIN_POSSE (0,3 s) o portador decide: antes ele só olha o jogo e a condução ainda não começou.
      if (s.t - desde < 0.3 - 1e-9) continue;
      const adv = s.jogadores.filter((j) => j.time !== c.time);
      if (adv.some((a) => distSegmento(a, c, c.alvo) < RAIO_LIVRE)) continue;
      const v = Math.hypot(c.vx, c.vy);
      amostras++;
      somaVel += v;
      somaFracao += v / c.velMax;
      if (v < 0.5) paradoLivre += 0.1;
    }
    // Janelas do toque curto (bola sem dono, posse de um time): quantas, eventos dentro delas e saídas de bola logo depois.
    const noToque = (s) => s !== undefined && s.fase === 'jogo' && s.bola.dono === null && s.posse !== null;
    for (let i = 0; i < h.length - 1; i++) {
      if (!noToque(h[i])) continue;
      if (!noToque(h[i - 1])) janelas++;
      if (['lateral', 'escanteio', 'tiro_meta', 'gol'].includes(h[i + 1].fase)) saidasNoToque++;
      if (noToque(h[i + 1])) eventosNoToque += eventos.filter((ev) => ev.t > h[i].t + 1e-9 && ev.t <= h[i + 1].t + 1e-9).length;
    }
    // Perdas: recuperacao do adversário, snapshot anterior com a posse do outro time e jogador de linha com a bola.
    for (const ev of eventos) {
      if (ev.tipo !== 'recuperacao') continue;
      const k = Math.ceil(ev.t * 10 - 1e-9) - 1;
      const s = h[Math.max(0, k)];
      if (!s || s.fase !== 'jogo' || s.posse === null || s.posse === ev.time) continue;
      const c = s.jogadores.find((j) => j.time === s.posse && j.estado === 'com_bola');
      if (c && c.funcao !== 'goleiro') perdas++;
    }
  }
  return {
    amostras,
    velocidadeMedia: somaVel / amostras,
    fracaoVelMax: somaFracao / amostras,
    perdas,
    passes,
    recuperacoes,
    paradoLivre,
    janelas,
    eventosNoToque,
    saidasNoToque,
  };
}
