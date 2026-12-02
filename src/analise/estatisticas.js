// @ts-check

/**
 * Estatísticas da partida (contrato 1.7): funções puras sobre eventos (1.3) e histórico de snapshots (1.2).
 * Posse: fração dos snapshots com posse definida em que o time tinha a posse (snapshots com posse null não contam).
 * Passes errados: resultados "errado", "interceptado" e "impedimento"; passe ainda rolando (null) não conta.
 * Distância: soma dos deslocamentos entre snapshots consecutivos de cada jogador (m).
 */

/**
 * @typedef {{ t:number, tipo:string, time:string|null, de:string|null, resultado:string|null }} EventoEstat
 * @typedef {{ id:string, time:string, x:number, y:number }} JogadorEstat
 * @typedef {{ posse?:string|null, jogadores?: JogadorEstat[] }} SnapshotEstat
 * @typedef {{ posse:number, passesCertos:number, passesErrados:number, finalizacoes:number, gols:number, recuperacoes:number, distancia:Record<string, number> }} EstatisticasTime
 */

const TIMES = ['casa', 'visitante'];
const PASSE_ERRADO = new Set(['errado', 'interceptado', 'impedimento']);

/**
 * @param {EventoEstat[]} eventos
 * @param {SnapshotEstat[]} historico
 * @returns {{ casa: EstatisticasTime, visitante: EstatisticasTime }}
 */
export function estatisticas(eventos, historico) {
  /** @type {Record<string, EstatisticasTime>} */
  const r = {};
  for (const time of TIMES) {
    r[time] = { posse: 0, passesCertos: 0, passesErrados: 0, finalizacoes: 0, gols: 0, recuperacoes: 0, distancia: {} };
  }

  for (const e of eventos || []) {
    const s = e.time ? r[e.time] : undefined;
    if (!s) continue;
    if (e.tipo === 'passe') {
      if (e.resultado === 'certo') s.passesCertos += 1;
      else if (e.resultado && PASSE_ERRADO.has(e.resultado)) s.passesErrados += 1;
    } else if (e.tipo === 'chute') s.finalizacoes += 1;
    else if (e.tipo === 'gol') s.gols += 1;
    else if (e.tipo === 'recuperacao') s.recuperacoes += 1;
  }

  /** @type {Record<string, number>} */
  const comPosse = { casa: 0, visitante: 0 };
  /** @type {Map<string, JogadorEstat>} */
  const anterior = new Map();
  for (const snap of historico || []) {
    if (snap.posse === 'casa' || snap.posse === 'visitante') comPosse[snap.posse] += 1;
    for (const j of snap.jogadores || []) {
      const s = r[j.time];
      if (!s) continue;
      const ant = anterior.get(j.id);
      s.distancia[j.id] = (s.distancia[j.id] || 0) + (ant ? Math.hypot(j.x - ant.x, j.y - ant.y) : 0);
      anterior.set(j.id, j);
    }
  }
  const total = comPosse.casa + comPosse.visitante;
  if (total > 0) {
    r.casa.posse = comPosse.casa / total;
    r.visitante.posse = comPosse.visitante / total;
  }
  return { casa: r.casa, visitante: r.visitante };
}
