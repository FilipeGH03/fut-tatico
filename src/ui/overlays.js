// @ts-check

import { pitchControl } from '../analise/pitch-control.js';
import { redePasses } from '../analise/rede-passes.js';
import { buracos, linhasPasse } from '../analise/buracos-passes.js';
import { estatisticas } from '../analise/estatisticas.js';

/**
 * Overlays de análise e estatísticas na tela (C8). Lógica pura (sem DOM): quais
 * overlays estão ligados, o recorte da partida até o instante mostrado, a conta
 * (que fica toda em `src/analise`, contrato 1.7) com memória do último resultado e
 * o texto das legendas e do painel de estatísticas. Não tem regra de jogo nem
 * cálculo de análise: só chama `src/analise`.
 *
 * @typedef {import('../sim/simulacao.js').Simulacao} Simulacao
 * @typedef {import('../sim/simulacao.js').Snapshot} Snapshot
 * @typedef {import('../sim/simulacao.js').Evento} Evento
 * @typedef {import('../analise/pitch-control.js').GradePitchControl} GradePitchControl
 * @typedef {'rede' | 'cobertura' | 'linhas' | 'buracos'} IdOverlay
 * @typedef {Readonly<Record<IdOverlay, boolean>>} OverlaysAtivos
 *
 * @typedef {object} DadosOverlays
 * @property {GradePitchControl | null} cobertura pitch control do instante (contrato 1.7), ou `null` se desligada
 * @property {{ casa: ReturnType<typeof redePasses>, visitante: ReturnType<typeof redePasses> } | null} rede rede de passes até o instante, dos dois times
 * @property {{ de: string, itens: ReturnType<typeof linhasPasse> } | null} linhas linhas de passe de quem controla a bola; `null` se desligada ou sem dono da bola
 * @property {{ defende: 'casa' | 'visitante', raio: number, lista: ReturnType<typeof buracos> } | null} buracos adversários sem marcador do time que ataca; `null` se desligada ou sem posse
 */

/** Overlays do rodapé, na ordem dos botões. `botao` é o id do botão em `index.html`. */
export const OVERLAYS = Object.freeze([
  { id: /** @type {IdOverlay} */ ('rede'), botao: 'overlay-rede', rotulo: 'Rede de passes' },
  { id: /** @type {IdOverlay} */ ('cobertura'), botao: 'overlay-cobertura', rotulo: 'Cobertura' },
  { id: /** @type {IdOverlay} */ ('linhas'), botao: 'overlay-linhas', rotulo: 'Linhas livres' },
  { id: /** @type {IdOverlay} */ ('buracos'), botao: 'overlay-buracos', rotulo: 'Buracos' },
]);

/** Passo da grade do pitch control (m): 53 x 34 células, o padrão do contrato 1.7. */
export const PASSO_COBERTURA = 2;

/** Raio (m) dos buracos: adversário sem defensor a menos disso (padrão do contrato 1.7). */
export const RAIO_BURACO = 5;

/** Tolerância ao comparar o `t` do histórico com o do instante mostrado. */
const EPS = 1e-9;

/** @returns {OverlaysAtivos} todos desligados */
export function criarOverlays() {
  return Object.freeze({ rede: false, cobertura: false, linhas: false, buracos: false });
}

/**
 * Liga ou desliga um overlay (devolve um estado novo; id desconhecido não muda nada).
 * @param {OverlaysAtivos} ativos
 * @param {string} id
 * @returns {OverlaysAtivos}
 */
export function alternarOverlay(ativos, id) {
  if (!OVERLAYS.some((o) => o.id === id)) return ativos;
  const chave = /** @type {IdOverlay} */ (id);
  return Object.freeze({ ...ativos, [chave]: !ativos[chave] });
}

/**
 * @param {OverlaysAtivos} ativos
 * @returns {boolean} algum overlay ligado
 */
export function algumOverlay(ativos) {
  return OVERLAYS.some((o) => ativos[o.id]);
}

/**
 * Recorte da partida até o instante `t`: eventos e snapshots com `t` até ele (no replay,
 * a rede e as estatísticas mostram só o que já tinha acontecido).
 *
 * @param {ReadonlyArray<Evento>} eventos
 * @param {ReadonlyArray<Readonly<Snapshot>>} historico
 * @param {number} t
 * @returns {{ eventos: Evento[], historico: Readonly<Snapshot>[] }}
 */
export function recorteAte(eventos, historico, t) {
  const limite = t + EPS;
  return {
    eventos: eventos.filter((e) => e.t <= limite),
    historico: historico.filter((s) => s.t <= limite),
  };
}

/**
 * Time que ataca no instante: o da posse; sem posse, o de quem controla a bola; senão `null`.
 * @param {Snapshot} estado
 * @returns {'casa' | 'visitante' | null}
 */
export function timeQueAtaca(estado) {
  if (estado.posse === 'casa' || estado.posse === 'visitante') return estado.posse;
  const dono = estado.bola.dono ? estado.jogadores.find((j) => j.id === estado.bola.dono) : null;
  return dono ? dono.time : null;
}

/**
 * Análise com memória: cada camada só é recalculada quando a simulação ou o instante
 * (`t`) mudam, então redesenhar por redimensionar ou trocar o tema não refaz a conta.
 * O mesmo `t` na mesma simulação é sempre o mesmo estado (a simulação é determinística).
 *
 * @returns {{
 *   overlays: (sim: Simulacao, estado: Snapshot, ativos: OverlaysAtivos) => DadosOverlays,
 *   estatisticas: (sim: Simulacao, estado: Snapshot, arredondar?: boolean) => ReturnType<typeof estatisticas>,
 * }}
 */
export function criarAnalise() {
  /** @type {Simulacao | null} */
  let dona = null;
  /** @type {Map<string, { chave: number, valor: unknown }>} */
  const memoria = new Map();

  /**
   * @template T
   * @param {Simulacao} sim
   * @param {string} camada
   * @param {number} chave
   * @param {() => T} calcular
   * @returns {T}
   */
  const lembrar = (sim, camada, chave, calcular) => {
    if (dona !== sim) {
      dona = sim;
      memoria.clear();
    }
    const guardado = memoria.get(camada);
    if (guardado && guardado.chave === chave) return /** @type {T} */ (guardado.valor);
    const valor = calcular();
    memoria.set(camada, { chave, valor });
    return valor;
  };

  return {
    overlays(sim, estado, ativos) {
      const t = estado.t;
      const recorte = () => recorteAte(sim.eventos(), sim.historico(), t);
      const cobertura = ativos.cobertura
        ? lembrar(sim, 'cobertura', t, () => pitchControl(estado, { passo: PASSO_COBERTURA }))
        : null;
      const rede = ativos.rede
        ? lembrar(sim, 'rede', t, () => {
            const r = recorte();
            return {
              casa: redePasses(r.eventos, r.historico, 'casa'),
              visitante: redePasses(r.eventos, r.historico, 'visitante'),
            };
          })
        : null;
      const portador = estado.bola.dono;
      const linhas =
        ativos.linhas && portador
          ? lembrar(sim, 'linhas', t, () => ({ de: portador, itens: linhasPasse(estado, portador) }))
          : null;
      const ataca = timeQueAtaca(estado);
      const buracosDoInstante =
        ativos.buracos && ataca
          ? lembrar(sim, 'buracos', t, () => {
              const defende = ataca === 'casa' ? 'visitante' : 'casa';
              return { defende, raio: RAIO_BURACO, lista: buracos(estado, defende, RAIO_BURACO) };
            })
          : null;
      return { cobertura, rede, linhas, buracos: buracosDoInstante };
    },
    estatisticas(sim, estado, arredondar = false) {
      const chave = arredondar ? Math.floor(estado.t) : estado.t;
      return lembrar(sim, 'estatisticas', chave, () => {
        const r = recorteAte(sim.eventos(), sim.historico(), estado.t);
        return estatisticas(r.eventos, r.historico);
      });
    },
  };
}

/**
 * Legenda dos overlays ligados (uma frase por overlay). Cor nunca é a única pista:
 * a legenda diz também o traço (contínuo ou tracejado).
 *
 * @param {OverlaysAtivos} ativos
 * @param {DadosOverlays | null} dados
 * @param {boolean} visiveis os overlays estão sendo desenhados (simulação parada)
 * @returns {string[]}
 */
export function legendaOverlays(ativos, dados, visiveis) {
  if (!algumOverlay(ativos)) return [];
  if (!visiveis || !dados) return ['Pause ou termine a partida para ver os overlays.'];
  /** @type {string[]} */
  const linhas = [];
  if (ativos.rede) {
    linhas.push('Rede de passes: círculo = passes dados; seta = passes certos (mais grossa, mais passes); posição média de cada jogador.');
  }
  if (ativos.cobertura) {
    linhas.push('Cobertura: azul = a casa chega primeiro à região; vermelho = o visitante; mais forte, mais certeza.');
  }
  if (ativos.linhas) {
    if (!dados.linhas) linhas.push('Linhas de passe: ninguém controla a bola neste instante.');
    else {
      const livres = dados.linhas.itens.filter((l) => l.livre).length;
      const bloqueadas = dados.linhas.itens.length - livres;
      linhas.push(`Linhas de passe: contínua verde = livre (${livres}); tracejada vermelha = bloqueada (${bloqueadas}).`);
    }
  }
  if (ativos.buracos) {
    if (!dados.buracos) linhas.push('Buracos: nenhum time com a posse neste instante.');
    else {
      const n = dados.buracos.lista.length;
      linhas.push(`Buracos: anel tracejado laranja = adversário sem marcador a menos de ${dados.buracos.raio} m (${n}).`);
    }
  }
  return linhas;
}

/** Colunas do painel de estatísticas, na ordem. */
export const COLUNAS_ESTATISTICAS = Object.freeze(['Time', 'Posse', 'Passes certos', 'Finalizações', 'Gols', 'Recuperações', 'Distância']);

/**
 * @param {number} v
 * @returns {string} inteiro de 0 a 100 com `%`
 */
function pct(v) {
  return `${Math.round((Number.isFinite(v) ? v : 0) * 100)}%`;
}

/**
 * @param {number} metros
 * @returns {string} `x,x km` com vírgula decimal
 */
function km(metros) {
  return `${(metros / 1000).toFixed(1).replace('.', ',')} km`;
}

/**
 * Linhas do painel de estatísticas do rodapé, já em texto. Passes certos mostram também
 * o total (`certos/total`); sem nenhuma posse medida ainda a posse mostra `—`, não 0%/0%; a distância é a soma dos 11 jogadores.
 *
 * @param {ReturnType<typeof estatisticas> | null} est
 * @returns {{ time: string, celulas: string[] }[]} vazio sem partida
 */
export function linhasEstatisticas(est) {
  if (!est) return [];
  return /** @type {const} */ (['casa', 'visitante']).map((lado) => {
    const s = est[lado];
    const total = s.passesCertos + s.passesErrados;
    const distancia = Object.values(s.distancia).reduce((a, b) => a + b, 0);
    const semPosse = est.casa.posse + est.visitante.posse <= 0;
    return {
      time: lado === 'casa' ? 'Casa' : 'Visitante',
      celulas: [semPosse ? '—' : pct(s.posse), `${s.passesCertos}/${total}`, String(s.finalizacoes), String(s.gols), String(s.recuperacoes), km(distancia)],
    };
  });
}
