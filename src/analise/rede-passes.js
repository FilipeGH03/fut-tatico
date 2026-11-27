// @ts-check

/**
 * Rede de passes (contrato 1.7): só passes com resultado "certo" contam.
 * Arestas são direcionadas (A→B e B→A separadas). A posição de cada nó é a
 * média das posições do jogador nos snapshots do histórico.
 */

/**
 * @typedef {{ t:number, tipo:string, time:string|null, de:string|null, para:string|null, resultado:string|null }} EventoPasse
 * @typedef {{ id:string, time:string, x:number, y:number }} JogadorSnapshot
 * @typedef {{ jogadores: JogadorSnapshot[] }} Snapshot
 */

/**
 * @param {EventoPasse[]} eventos eventos da simulação (contrato 1.3)
 * @param {Snapshot[]} historico snapshots do estado (contrato 1.2)
 * @param {string} time "casa" ou "visitante"
 * @returns {{ nos: { id:string, x:number|null, y:number|null, passes:number }[], arestas: { de:string, para:string, n:number }[] }}
 */
export function redePasses(eventos, historico, time) {
  /** @type {Map<string, {sx:number, sy:number, n:number}>} */
  const soma = new Map();
  for (const snap of historico || []) {
    for (const j of snap.jogadores || []) {
      if (j.time !== time) continue;
      const s = soma.get(j.id) || { sx: 0, sy: 0, n: 0 };
      s.sx += j.x;
      s.sy += j.y;
      s.n += 1;
      soma.set(j.id, s);
    }
  }

  /** @type {Map<string, number>} */
  const passes = new Map();
  /** @type {Map<string, {de:string, para:string, n:number}>} */
  const arestas = new Map();
  for (const e of eventos || []) {
    if (e.tipo !== 'passe' || e.resultado !== 'certo' || e.time !== time) continue;
    if (!e.de || !e.para) continue;
    passes.set(e.de, (passes.get(e.de) || 0) + 1);
    const chave = `${e.de}>${e.para}`;
    const a = arestas.get(chave) || { de: e.de, para: e.para, n: 0 };
    a.n += 1;
    arestas.set(chave, a);
  }

  const ids = new Set([...soma.keys(), ...passes.keys()]);
  for (const a of arestas.values()) ids.add(a.para);
  const nos = [...ids]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((id) => {
      const s = soma.get(id);
      return {
        id,
        x: s ? s.sx / s.n : null,
        y: s ? s.sy / s.n : null,
        passes: passes.get(id) || 0,
      };
    });
  return { nos, arestas: [...arestas.values()] };
}
