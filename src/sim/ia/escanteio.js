// @ts-check

import { CAMPO, TEMPO, TOQUES } from '../../nucleo/campo.js';
import { funcaoEscanteio, paraMetros } from '../../nucleo/esquema.js';
import { limitar, limitar01 } from '../../nucleo/util.js';
import { criarBola, lancar, passoBola } from '../bola.js';
import { desvioExecucao } from './com-bola.js';

/**
 * Escanteio de verdade (B27, D27). Funções puras: quem guarda o estado (o
 * escanteio em andamento, a pausa até a cobrança) é a simulação. Sem DOM, sem
 * relógio; o erro do cruzamento vem do gerador com seed passado por quem chama.
 *
 * Escanteio a favor (time que cobra), pelo valor efetivo de `funcaoEscanteio`
 * de cada jogador (o campo `escanteio` do esquema ou o padrão pela função):
 * - `area`: espalhados na grande área, nos pontos de {@link PONTOS_AREA}
 *   (primeiro pau, segundo pau, marca do pênalti, pequena área e mais seis),
 *   a pelo menos 4 m uns dos outros;
 * - `entrada`: na meia-lua ({@link PONTOS_ENTRADA}; do quarto em diante, na
 *   entrada da área, fora dela);
 * - `fica`: guarda o contra-ataque, na foto de ataque recuada até
 *   {@link X_MAX_FICA} (normalizado), sempre fora da área.
 * O cobrador (o jogador de linha mais perto do canto) fica de fora; o goleiro
 * segue a IA dele.
 *
 * Escanteio contra (time que defende): defesa por zona na grande área com todos
 * os jogadores de linha ({@link PONTOS_ZONA}), menos até {@link ATACANTES_SAIDA}
 * atacantes (função `atacante`, os mais adiantados na foto de ataque), que ficam
 * no meio-campo para a saída.
 *
 * A cobrança ({@link escolherAlvoCruzamento}, {@link executarCruzamentoEscanteio})
 * é um cruzamento alto ({@link ANGULO_CRUZAMENTO}°, o teto da faixa do cruzamento
 * do IDEIA.md) mirando o companheiro `area` mais livre (o mais longe do
 * adversário mais próximo); sem nenhum `area`, o `entrada` mais livre.
 *
 * Os pontos são dados em relação ao gol atacado: `dx` m da linha de fundo para
 * dentro do campo e `dy` m do centro do gol para o lado do canto (positivo) ou
 * para o lado oposto (negativo).
 *
 * @typedef {import('../../nucleo/esquema.js').Esquema} Esquema
 * @typedef {import('../../nucleo/esquema.js').JogadorEsquema} JogadorEsquema
 * @typedef {import('../../nucleo/esquema.js').Ponto} Ponto
 * @typedef {import('../../nucleo/aleatorio.js').Aleatorio} Aleatorio
 * @typedef {'casa' | 'visitante'} Time
 * @typedef {'area' | 'entrada' | 'fica' | 'zona' | 'saida'} PapelEscanteio
 *   `area`, `entrada` e `fica` no time que cobra; `zona` e `saida` no que defende
 *
 * @typedef {object} AlvoEscanteio
 * @property {number} x m
 * @property {number} y m
 * @property {PapelEscanteio} papel
 *
 * @typedef {object} Candidato
 * @property {string} id `"casa-9"`
 * @property {number} x m (posição atual)
 * @property {number} y m
 * @property {PapelEscanteio} papel
 */

/**
 * Pontos dos jogadores `area` (dx, dy em m; ordem de preenchimento): primeiro pau, segundo pau, marca do
 * pênalti, pequena área e mais seis. Todos a pelo menos 4 m uns dos outros (com a tolerância de chegada,
 * os corpos ficam a 3 m ou mais).
 */
export const PONTOS_AREA = Object.freeze([
  Object.freeze({ dx: 6, dy: 3.5 }),
  Object.freeze({ dx: 6, dy: -4.5 }),
  Object.freeze({ dx: 11, dy: 0 }),
  Object.freeze({ dx: 7, dy: -0.5 }),
  Object.freeze({ dx: 11, dy: 7 }),
  Object.freeze({ dx: 11, dy: -8 }),
  Object.freeze({ dx: 15, dy: 4 }),
  Object.freeze({ dx: 15, dy: -4.5 }),
  Object.freeze({ dx: 7, dy: 11 }),
  Object.freeze({ dx: 8, dy: -12.5 }),
]);

/** Pontos dos jogadores `entrada`: os três primeiros na meia-lua, os demais na entrada da área, fora dela. */
export const PONTOS_ENTRADA = Object.freeze([
  Object.freeze({ dx: 19.5, dy: 0 }),
  Object.freeze({ dx: 18.2, dy: 4.2 }),
  Object.freeze({ dx: 18.2, dy: -4.2 }),
  Object.freeze({ dx: 18.5, dy: 10 }),
  Object.freeze({ dx: 18.5, dy: -10 }),
  Object.freeze({ dx: 22, dy: 6 }),
  Object.freeze({ dx: 22, dy: -6 }),
  Object.freeze({ dx: 25, dy: 0 }),
  Object.freeze({ dx: 24, dy: 12 }),
  Object.freeze({ dx: 24, dy: -12 }),
]);

/**
 * Zonas da defesa na própria grande área (ordem de preenchimento: frente do gol, postes, depois para os
 * lados). Ficam sempre do lado do gol dos pontos `area` ou ao lado deles, nunca à frente: quem ataca chega
 * ao seu ponto sem ter um defensor parado no caminho.
 */
export const PONTOS_ZONA = Object.freeze([
  Object.freeze({ dx: 2.5, dy: 1.5 }),
  Object.freeze({ dx: 2.5, dy: -2.5 }),
  Object.freeze({ dx: 4.5, dy: 5.25 }),
  Object.freeze({ dx: 4.5, dy: -6.25 }),
  Object.freeze({ dx: 8.5, dy: 1.5 }),
  Object.freeze({ dx: 8.5, dy: -2.5 }),
  Object.freeze({ dx: 8, dy: 9 }),
  Object.freeze({ dx: 8, dy: -10.25 }),
  Object.freeze({ dx: 4.5, dy: 9.5 }),
  Object.freeze({ dx: 4.5, dy: -10.5 }),
]);

/** x normalizado máximo (no referencial do time) de quem `fica` no escanteio a favor. */
export const X_MAX_FICA = 0.5;

/** Quantos atacantes (no máximo) do time que defende ficam no meio-campo. */
export const ATACANTES_SAIDA = 2;
/** x normalizado (no referencial do time que defende) de quem fica para a saída: no próprio campo, perto da linha do meio (a 5 m de quem `fica` no outro time). */
export const X_SAIDA = 0.45;

/** Ângulo (graus) do cruzamento do escanteio: o teto da faixa do cruzamento (alto, D27). */
export const ANGULO_CRUZAMENTO = TOQUES.cruzamento.angulo[1];

/**
 * Ponto (metros) a `dx` m da linha de fundo do gol que `atacante` ataca e `dy` m
 * do centro do gol, positivo para o lado do canto do escanteio.
 * @param {Time} atacante time que cobra o escanteio
 * @param {Ponto} canto onde a bola está (metros)
 * @param {number} dx
 * @param {number} dy
 * @returns {Ponto}
 */
export function pontoDoEscanteio(atacante, canto, dx, dy) {
  const lado = canto.y > CAMPO.largura / 2 ? 1 : -1;
  return {
    x: atacante === 'casa' ? CAMPO.comprimento - dx : dx,
    y: CAMPO.largura / 2 + lado * dy,
  };
}

/**
 * O ponto está dentro da grande área que `atacante` ataca?
 * @param {Time} atacante
 * @param {Ponto} p metros
 * @param {number} [folga] m
 */
export function naAreaAtacada(atacante, p, folga = 0) {
  const dx = atacante === 'casa' ? CAMPO.comprimento - p.x : p.x;
  return dx >= -folga && dx <= CAMPO.areaGrandeProfundidade + folga && Math.abs(p.y - CAMPO.largura / 2) <= CAMPO.areaGrandeLargura / 2 + folga;
}

/**
 * Distribui os primeiros pontos da lista (tantos quantos os jogadores) entre os
 * jogadores sem cruzar caminhos: jogadores e pontos são ordenados por y (empate:
 * id do jogador; x do ponto) e casados na mesma ordem.
 * @param {JogadorEsquema[]} jogadores
 * @param {ReadonlyArray<{ dx: number, dy: number }>} pontos
 * @param {Time} atacante time que cobra o escanteio (referência dos pontos)
 * @param {Ponto} canto
 * @param {(j: JogadorEsquema) => Ponto} onde posição atual do jogador (metros)
 * @returns {Map<number, Ponto>}
 */
function distribuir(jogadores, pontos, atacante, canto, onde) {
  const usados = pontos
    .slice(0, jogadores.length)
    .map((p) => pontoDoEscanteio(atacante, canto, p.dx, p.dy))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  // Mais jogadores que pontos (não acontece com 10 pontos por grupo): os que sobram repetem o último.
  while (usados.length < jogadores.length) usados.push(usados[usados.length - 1]);
  const ordenados = jogadores
    .map((j) => ({ j, p: onde(j) }))
    .sort((a, b) => a.p.y - b.p.y || a.j.id - b.j.id);
  /** @type {Map<number, Ponto>} */
  const r = new Map();
  ordenados.forEach(({ j }, i) => r.set(j.id, usados[i]));
  return r;
}

/**
 * Alvos do time que cobra o escanteio (D27), por id do esquema. O goleiro e o
 * cobrador ficam de fora. Cada grupo (`area`, `entrada`) usa os primeiros pontos
 * da sua lista, casados com os jogadores pela ordem em y ({@link distribuir}).
 * @param {Esquema} esquema
 * @param {Time} time quem cobra
 * @param {Ponto} canto onde a bola está (metros)
 * @param {number | null} cobrador id do esquema de quem cobra
 * @param {Map<number, Ponto>} [posicoes] posição atual (metros) por id; sem ela, a foto de ataque
 * @returns {Map<number, AlvoEscanteio>}
 */
export function alvosEscanteioAtaque(esquema, time, canto, cobrador, posicoes) {
  /** @type {Map<number, AlvoEscanteio>} */
  const alvos = new Map();
  const onde = (/** @type {JogadorEsquema} */ j) => posicoes?.get(j.id) ?? paraMetros(j.posicoes.ataque, time);
  const deLinha = esquema.jogadores.filter((j) => j.funcao !== 'goleiro' && j.id !== cobrador);
  /** @type {Record<'area' | 'entrada' | 'fica', JogadorEsquema[]>} */
  const grupos = { area: [], entrada: [], fica: [] };
  for (const j of deLinha) grupos[funcaoEscanteio(j)].push(j);

  for (const [id, p] of distribuir(grupos.area, PONTOS_AREA, time, canto, onde)) alvos.set(id, { ...p, papel: 'area' });
  for (const [id, p] of distribuir(grupos.entrada, PONTOS_ENTRADA, time, canto, onde)) alvos.set(id, { ...p, papel: 'entrada' });
  for (const j of grupos.fica) {
    const foto = j.posicoes.ataque;
    const m = paraMetros({ x: Math.min(limitar01(foto.x), X_MAX_FICA), y: limitar01(foto.y) }, time);
    alvos.set(j.id, { x: m.x, y: m.y, papel: 'fica' });
  }
  return alvos;
}

/**
 * Alvos do time que defende o escanteio (D27), por id do esquema: zona na
 * própria grande área para todos os jogadores de linha, menos até
 * {@link ATACANTES_SAIDA} atacantes (os mais adiantados na foto de ataque; empate:
 * menor id), que ficam perto da linha do meio. As zonas usadas são as primeiras
 * de {@link PONTOS_ZONA}, casadas com os jogadores pela ordem em y. O goleiro fica de fora.
 * @param {Esquema} esquema
 * @param {Time} time quem defende
 * @param {Ponto} canto onde a bola está (metros)
 * @param {Map<number, Ponto>} [posicoes] posição atual (metros) por id; sem ela, a foto de defesa
 * @returns {Map<number, AlvoEscanteio>}
 */
export function alvosEscanteioDefesa(esquema, time, canto, posicoes) {
  /** @type {Map<number, AlvoEscanteio>} */
  const alvos = new Map();
  const atacante = time === 'casa' ? 'visitante' : 'casa';
  const onde = (/** @type {JogadorEsquema} */ j) => posicoes?.get(j.id) ?? paraMetros(j.posicoes.defesa, time);
  const deLinha = esquema.jogadores.filter((j) => j.funcao !== 'goleiro');
  const saida = deLinha
    .filter((j) => j.funcao === 'atacante')
    .sort((a, b) => b.posicoes.ataque.x - a.posicoes.ataque.x || a.id - b.id)
    .slice(0, ATACANTES_SAIDA);
  for (const j of saida) {
    const m = paraMetros({ x: X_SAIDA, y: limitar01(j.posicoes.ataque.y) }, time);
    alvos.set(j.id, { x: m.x, y: m.y, papel: 'saida' });
  }
  const naZona = deLinha.filter((j) => !alvos.has(j.id));
  for (const [id, p] of distribuir(naZona, PONTOS_ZONA, atacante, canto, onde)) alvos.set(id, { ...p, papel: 'zona' });
  return alvos;
}

/** Folga lateral (m) de quem passa por outro: a distância mínima entre corpos mais uma margem. */
export const FOLGA_DESVIO = 1.6;
/** Até que distância (m) à frente do caminho um corpo parado no meio conta como obstáculo. */
export const ALCANCE_DESVIO_ESCANTEIO = 5;

/**
 * Ponto intermediário para ir de `eu` a `alvo` sem bater de frente em ninguém (D27: os caminhos são retas e
 * dois jogadores que se encontram de frente travam um no outro). O obstáculo mais próximo a até
 * {@link ALCANCE_DESVIO_ESCANTEIO} m à frente e a menos de {@link FOLGA_DESVIO} m do caminho é contornado
 * pela direita de quem anda (dois que se cruzam de frente passam um pela direita do outro, nunca
 * pelo mesmo lado), ou pela esquerda quando a direita já está ocupada por outro corpo. Corpo a menos de 1,5 m do próprio alvo não conta (ninguém dá a volta no lugar de chegada).
 * Sem obstáculo (ou já no alvo), devolve o próprio alvo e `desvio: false`.
 * @param {Ponto} eu
 * @param {Ponto} alvo
 * @param {ReadonlyArray<Ponto>} outros corpos dos demais jogadores (sem `eu`)
 * @param {number} [aperto] 0, 1, 2... quanto o jogador já ficou travado: cada degrau aumenta a folga e o alcance do desvio
 * @returns {{ x: number, y: number, desvio: boolean }}
 */
export function caminhoSemTravar(eu, alvo, outros, aperto = 0) {
  const folga = FOLGA_DESVIO + 0.8 * aperto;
  const alcance = ALCANCE_DESVIO_ESCANTEIO + 3 * aperto;
  const dx = alvo.x - eu.x;
  const dy = alvo.y - eu.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) return { x: alvo.x, y: alvo.y, desvio: false };
  const ux = dx / dist;
  const uy = dy / dist;
  // Direita de quem anda, com o eixo y para cima: (uy, -ux).
  const rx = uy;
  const ry = -ux;
  /** @type {Ponto | null} */
  let obstaculo = null;
  let proximo = Infinity;
  for (const o of outros) {
    const ox = o.x - eu.x;
    const oy = o.y - eu.y;
    const t = ox * ux + oy * uy;
    if (t <= 0 || t >= dist || t > alcance) continue;
    if (Math.abs(ox * rx + oy * ry) >= folga) continue;
    if (Math.hypot(o.x - alvo.x, o.y - alvo.y) < 1.5) continue;
    if (t < proximo) {
      proximo = t;
      obstaculo = o;
    }
  }
  if (!obstaculo) return { x: alvo.x, y: alvo.y, desvio: false };
  // Passa a `folga` m ao lado do obstáculo (direita) e um pouco adiante dele; se outro corpo já ocupa esse
  // lado (a volta daria em cima dele), tenta a esquerda e fica com o lado de mais espaço.
  const lado = folga + 0.4;
  const adiante = Math.min(2, Math.max(0, dist - proximo));
  const ponto = (/** @type {number} */ sinal) => ({
    x: obstaculo.x + sinal * rx * lado + ux * adiante,
    y: obstaculo.y + sinal * ry * lado + uy * adiante,
  });
  const espaco = (/** @type {Ponto} */ p) => {
    let m = Infinity;
    for (const o of outros) if (o !== obstaculo) m = Math.min(m, Math.hypot(o.x - p.x, o.y - p.y));
    return m;
  };
  let escolhido = ponto(1);
  if (espaco(escolhido) < 1.5) {
    const esquerda = ponto(-1);
    if (espaco(esquerda) > espaco(escolhido)) escolhido = esquerda;
  }
  return { x: escolhido.x, y: escolhido.y, desvio: true };
}

/**
 * Para quem o cobrador cruza: o companheiro `area` mais livre (maior distância
 * ao adversário mais próximo; empate: a ordem dos candidatos); sem nenhum `area`,
 * o `entrada` mais livre; sem nenhum dos dois, `null`.
 * @param {ReadonlyArray<Candidato>} companheiros
 * @param {ReadonlyArray<Ponto>} adversarios
 * @returns {Candidato | null}
 */
export function escolherAlvoCruzamento(companheiros, adversarios) {
  for (const papel of /** @type {const} */ (['area', 'entrada'])) {
    /** @type {Candidato | null} */
    let melhor = null;
    let folga = -Infinity;
    for (const c of companheiros) {
      if (c.papel !== papel) continue;
      let d = Infinity;
      for (const a of adversarios) d = Math.min(d, Math.hypot(a.x - c.x, a.y - c.y));
      if (d > folga + 1e-9) {
        folga = d;
        melhor = c;
      }
    }
    if (melhor) return melhor;
  }
  return null;
}

/** Passos de física no máximo na previsão do voo do cruzamento (6 s). */
const MAX_PASSOS_VOO = Math.round(6 * TEMPO.fisicaHz);

/**
 * Onde (m do ponto de partida) a bola lançada a {@link ANGULO_CRUZAMENTO}° com
 * `velocidade` toca o chão a primeira vez, e a altura máxima do centro dela no voo.
 * Mesma física de `passoBola`.
 * @param {number} velocidade m/s
 * @returns {{ alcance: number, alturaMax: number }}
 */
export function vooCruzamento(velocidade) {
  const b = criarBola();
  lancar(b, velocidade, ANGULO_CRUZAMENTO, 0);
  let alturaMax = b.z;
  for (let i = 0; i < MAX_PASSOS_VOO && b.quiques === 0; i++) {
    passoBola(b);
    alturaMax = Math.max(alturaMax, b.z);
  }
  return { alcance: b.x, alturaMax };
}

/**
 * Velocidade (m/s, dentro da faixa do cruzamento) para a bola lançada a
 * {@link ANGULO_CRUZAMENTO}° tocar o chão a `distancia` m; fora do alcance da
 * faixa, o extremo dela. Busca binária (o alcance cresce com a velocidade).
 * @param {number} distancia m
 * @returns {number}
 */
export function velocidadeCruzamento(distancia) {
  let [lo, hi] = TOQUES.cruzamento.velocidade;
  if (vooCruzamento(lo).alcance >= distancia) return lo;
  if (vooCruzamento(hi).alcance <= distancia) return hi;
  for (let i = 0; i < 20; i++) {
    const m = (lo + hi) / 2;
    if (vooCruzamento(m).alcance < distancia) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/**
 * Faixa de profundidade (m da linha de fundo) do ponto de queda pretendido do cruzamento: longe da linha o
 * erro de direção não manda a bola para fora (nem para o gol), e longe da risca da grande área (16,5 m) o
 * erro de velocidade não a manda para fora da área.
 */
export const PROFUNDIDADE_MIN_QUEDA = 7;
export const PROFUNDIDADE_MAX_QUEDA = 13;

/**
 * Onde o cruzamento do escanteio deve cair: o alvo, ou, se ele está além do
 * alcance da faixa, o ponto no caminho até ele no alcance máximo; em qualquer
 * caso entre {@link PROFUNDIDADE_MIN_QUEDA} e {@link PROFUNDIDADE_MAX_QUEDA} m da
 * linha de fundo (a da origem, que é o canto).
 * @param {Ponto} origem m (o canto)
 * @param {Ponto} alvo m
 * @returns {Ponto}
 */
export function quedaPretendida(origem, alvo) {
  const d = Math.hypot(alvo.x - origem.x, alvo.y - origem.y);
  const alcanceMax = vooCruzamento(TOQUES.cruzamento.velocidade[1]).alcance;
  const f = d > alcanceMax && d > 0 ? alcanceMax / d : 1;
  const q = { x: origem.x + (alvo.x - origem.x) * f, y: origem.y + (alvo.y - origem.y) * f };
  const linha = origem.x < CAMPO.comprimento / 2 ? 0 : CAMPO.comprimento;
  const sentido = linha === 0 ? 1 : -1;
  q.x = linha + sentido * limitar(sentido * (q.x - linha), PROFUNDIDADE_MIN_QUEDA, PROFUNDIDADE_MAX_QUEDA);
  return q;
}

/**
 * Cruzamento do escanteio com erro de execução: ângulo fixo em
 * {@link ANGULO_CRUZAMENTO}° (alto), mirando a queda pretendida
 * ({@link quedaPretendida}); direção e velocidade com desvios normais de
 * `desvioExecucao` (mesma conta do passe, com a distância até o alvo), velocidade
 * limitada à faixa do cruzamento. Consome três normais do gerador, como `executarToque`.
 * @param {object} p
 * @param {Ponto} p.origem m (o canto)
 * @param {Ponto} p.alvo m (o companheiro)
 * @param {number} p.atributo `passe` do cobrador, 0-1
 * @param {number} p.pressao 0-1
 * @param {Aleatorio} aleatorio
 * @returns {{ velocidade: number, angulo: number, direcao: number }}
 */
export function executarCruzamentoEscanteio({ origem, alvo, atributo, pressao }, aleatorio) {
  const distancia = Math.hypot(alvo.x - origem.x, alvo.y - origem.y);
  const queda = quedaPretendida(origem, alvo);
  const pretendida = velocidadeCruzamento(Math.hypot(queda.x - origem.x, queda.y - origem.y));
  const sigma = desvioExecucao({ atributo, pressao, distancia });
  const nDir = aleatorio.normal();
  const nVel = aleatorio.normal();
  aleatorio.normal();
  const [vMin, vMax] = TOQUES.cruzamento.velocidade;
  return {
    direcao: Math.atan2(queda.y - origem.y, queda.x - origem.x) + sigma.direcao * nDir,
    velocidade: limitar(pretendida * (1 + sigma.velocidade * nVel), vMin, vMax),
    angulo: ANGULO_CRUZAMENTO,
  };
}
