// @ts-check

import { CAMPO } from '../../nucleo/campo.js';
import { limitarAoCampoMetros } from '../../nucleo/util.js';

/**
 * IA de marcação, pressão e cobertura (B6). Funções puras: quem guarda o estado
 * é a simulação. Sem DOM, sem relógio, sem aleatoriedade.
 *
 * Valem para o time que defende (o adversário teve a bola por último). O
 * goleiro fica de fora de tudo (o jogo dele é de B9). Prioridade, do mais forte
 * ao mais fraco: pressão > cobertura > marcação > posicionamento (B5).
 *
 * - Pressão: com um adversário dominando a bola em jogo, só o jogador de linha
 *   mais próximo do portador pressiona; com `time.pressao` ≥
 *   {@link LIMIAR_PRESSAO_DUPLA}, os dois mais próximos
 *   ({@link escolherPressionadores}). Alcance (D18): só pode pressionar quem tem
 *   o portador a até {@link alcancePressao} = 8 + 32·`pressao` m do seu alvo de
 *   posicionamento (B5); fora disso o jogador segue marcação, cobertura ou
 *   posicionamento ({@link aoAlcance}). Quem pressiona corre até o portador no
 *   modo sem frenagem (D12); o desarme é de B7.
 * - Cobertura: quando o companheiro indicado em `cobre` sai para pressionar,
 *   quem cobre ocupa a vaga dele (o alvo de posicionamento do coberto).
 * - Marcação individual: o marcador segue o adversário `alvo` a
 *   {@link DISTANCIA_MARCACAO} m pelo lado do gol, onde quer que ele esteja.
 * - Marcação por zona: o adversário que entra na zona (a até `raio` m do centro,
 *   o alvo de posicionamento do marcador) é marcado pelo lado do gol: o marcador
 *   fica entre ele e o centro do próprio gol, a {@link DISTANCIA_MARCACAO} m do
 *   adversário. Cada adversário tem no máximo um marcador por zona, e quem já
 *   tem marcador individual fica fora das zonas ({@link atribuirZonas}). Sem
 *   ninguém livre na zona, o marcador posiciona. Histerese (B15): quem já marca
 *   um adversário o mantém enquanto ele estiver a até
 *   `raio · (1 + {@link HISTERESE_ZONA})` do centro; para entrar na zona o
 *   adversário precisa estar a até `raio`. Sem isso, o adversário que gira em
 *   volta da disputa da bola, no limite da zona, faz o marcador alternar entre
 *   marcar e posicionar sem nunca chegar.
 * - Portador (D20): ir no portador é pressão, por qualquer motivo. Quem tem a
 *   bola (em jogo ou na reposição) fica sempre fora das zonas: só vai nele quem
 *   pressiona, isto é, quem o tem ao alcance do seu alvo. A marcação individual
 *   não muda: o marcador segue o seu homem mesmo com a bola.
 *
 * Quem vai marcar pelo lado do gol vindo de trás do adversário (ou do lado dele)
 * contorna: enquanto não está ao menos {@link LIMIAR_FRENTE} m à frente dele,
 * rumo ao gol, o alvo é um ponto ao lado e à frente dele ({@link alvoDeMarcacao});
 * sem isso o desvio de corpo do `passoJogador` deixa o marcador oscilando atrás
 * do homem.
 *
 * Os alvos de pressão e de marcação ficam dentro das linhas do campo (o
 * adversário pode estar na margem de 3 m da D15; o marcador não precisa sair).
 *
 * @typedef {import('../../nucleo/esquema.js').Esquema} Esquema
 * @typedef {import('../../nucleo/esquema.js').Lado} Lado
 * @typedef {import('../../nucleo/esquema.js').Ponto} Ponto
 * @typedef {'marcando' | 'pressionando' | 'cobrindo'} EstadoDefensivo
 *
 * @typedef {object} Posicionado
 * @property {number} num id do esquema (1-11)
 * @property {number} x m
 * @property {number} y m
 *
 * @typedef {object} OrdemDefensiva
 * @property {Ponto} alvo m
 * @property {EstadoDefensivo} estado
 * @property {boolean} passagem true no alvo sem frenagem (D12: pressionar)
 * @property {number | null} [zona] id do esquema do adversário que o marcador tem por zona (B15); `null`/ausente fora da marcação por zona
 *
 * @typedef {object} EntradaDefesa
 * @property {Esquema} esquema do time que defende
 * @property {Lado} time quem defende
 * @property {ReadonlyArray<Posicionado>} jogadores corpos do time que defende
 * @property {ReadonlyArray<Posicionado>} adversarios corpos do time que ataca
 * @property {ReadonlyMap<number, Ponto>} base alvos de posicionamento (B5) do time que defende
 * @property {Posicionado | null} portador adversário com a bola em jogo (`null`: ninguém a pressionar)
 * @property {number | null} [comBola] id do esquema do adversário que tem a bola, em jogo ou na reposição (fica fora das zonas, D20); padrão: o do `portador`
 * @property {ReadonlySet<number>} [ocupados] ids do esquema que já têm ordem (disputa, reposição): ficam de fora
 * @property {ReadonlyMap<number, number>} [zonasAnteriores] id do marcador → id do adversário que ele marcava por zona na decisão anterior (histerese, B15)
 */

/** Distância (m) do marcador ao adversário, pelo lado do gol. */
export const DISTANCIA_MARCACAO = 1.5;

/** O marcador que está a menos disto (m) à frente do adversário, rumo ao gol, ainda contorna. */
export const LIMIAR_FRENTE = 1;

/** Ponto de contorno: ao lado do adversário (m, perpendicular à direção do gol; além do alcance de desvio de 2,5 m do `passoJogador`) e à frente dele (m, rumo ao gol). */
export const CONTORNO_LADO = 3;
export const CONTORNO_FRENTE = DISTANCIA_MARCACAO;

/** B15: fração do raio da zona em que o adversário já marcado continua marcado (entrar exige estar dentro do raio; sair, passar de `raio · (1 + HISTERESE_ZONA)`). */
export const HISTERESE_ZONA = 0.3;

/** A partir deste `time.pressao`, dois jogadores pressionam o portador (abaixo, um só). */
export const LIMIAR_PRESSAO_DUPLA = 0.7;

/** D18: alcance da pressão (m) com `time.pressao` 0. */
export const ALCANCE_PRESSAO_MIN = 8;

/** D18: quanto o alcance da pressão cresce (m) de `time.pressao` 0 a 1. */
export const ALCANCE_PRESSAO_GANHO = 32;

/**
 * Centro do próprio gol do time, em metros (a casa defende x = 0).
 * @param {Lado} time
 * @returns {Ponto}
 */
export function golProprio(time) {
  return { x: time === 'casa' ? 0 : CAMPO.comprimento, y: CAMPO.largura / 2 };
}

/**
 * Ponto de marcação pelo lado do gol: sobre o segmento do adversário ao centro
 * do gol, a `distancia` m do adversário (ou no gol, se ele estiver mais perto que isso).
 * @param {Ponto} adversario m
 * @param {Ponto} gol m
 * @param {number} [distancia] m (padrão {@link DISTANCIA_MARCACAO})
 * @returns {Ponto}
 */
export function pontoLadoDoGol(adversario, gol, distancia = DISTANCIA_MARCACAO) {
  const dx = gol.x - adversario.x;
  const dy = gol.y - adversario.y;
  const d = Math.hypot(dx, dy);
  if (d <= distancia) return { x: gol.x, y: gol.y };
  return { x: adversario.x + (dx / d) * distancia, y: adversario.y + (dy / d) * distancia };
}

/**
 * Alvo de quem marca `adversario` pelo lado do gol: o ponto de marcação
 * ({@link pontoLadoDoGol}) se o marcador já está ao menos {@link LIMIAR_FRENTE} m
 * à frente do adversário rumo ao gol; senão, o ponto de contorno ao lado dele
 * (do lado em que o marcador está), {@link CONTORNO_LADO} m para o lado e
 * {@link CONTORNO_FRENTE} m rumo ao gol. Do contorno ao ponto de marcação o
 * adversário fica sempre mais longe que o alvo, e o desvio de corpo não atrapalha.
 * @param {Ponto} marcador m
 * @param {Ponto} adversario m
 * @param {Ponto} gol m
 * @returns {Ponto}
 */
export function alvoDeMarcacao(marcador, adversario, gol) {
  const p = pontoLadoDoGol(adversario, gol);
  const dx = gol.x - adversario.x;
  const dy = gol.y - adversario.y;
  const d = Math.hypot(dx, dy);
  if (d <= DISTANCIA_MARCACAO) return p;
  const ux = dx / d;
  const uy = dy / d;
  const frente = (marcador.x - adversario.x) * ux + (marcador.y - adversario.y) * uy;
  if (frente >= LIMIAR_FRENTE) return p;
  // Lado do marcador em relação à reta adversário → gol (empate: à esquerda dela).
  const cruz = ux * (marcador.y - adversario.y) - uy * (marcador.x - adversario.x);
  const lado = cruz >= 0 ? 1 : -1;
  return {
    x: adversario.x + ux * CONTORNO_FRENTE - uy * lado * CONTORNO_LADO,
    y: adversario.y + uy * CONTORNO_FRENTE + ux * lado * CONTORNO_LADO,
  };
}

/**
 * @typedef {object} Zona
 * @property {number} num id do esquema do marcador
 * @property {Ponto} centro m
 * @property {number} raio m
 */

/**
 * Atribui adversários às zonas: cada par (zona, adversário a até `raio` m do
 * centro) entra por ordem de distância ao centro, e cada zona e cada adversário
 * são usados uma vez só (empate: a zona e o adversário que vêm primeiro na
 * lista). Assim dois marcadores por zona não disputam o mesmo homem.
 *
 * Histerese (B15): com `anteriores`, o marcador que já marcava um adversário o
 * mantém enquanto ele estiver a até `raio · (1 + {@link HISTERESE_ZONA})` do
 * centro, e esses pares vêm antes dos novos. Só entra um adversário novo quem
 * está a até `raio`.
 * @template {Posicionado} T
 * @param {ReadonlyArray<Zona>} zonas
 * @param {ReadonlyArray<T>} adversarios livres para marcar por zona
 * @param {ReadonlyMap<number, number>} [anteriores] id do marcador → id do adversário marcado na decisão anterior
 * @returns {Map<number, T>} id do marcador → adversário marcado
 */
export function atribuirZonas(zonas, adversarios, anteriores = new Map()) {
  /** @type {{ z: number, a: number, d: number, retido: boolean }[]} */
  const pares = [];
  zonas.forEach((zona, z) => {
    adversarios.forEach((adv, a) => {
      const d = Math.hypot(adv.x - zona.centro.x, adv.y - zona.centro.y);
      const retido = anteriores.get(zona.num) === adv.num && d <= zona.raio * (1 + HISTERESE_ZONA);
      if (retido || d <= zona.raio) pares.push({ z, a, d, retido });
    });
  });
  pares.sort((p, q) => Number(q.retido) - Number(p.retido) || p.d - q.d || p.z - q.z || p.a - q.a);
  /** @type {Map<number, T>} */
  const atribuidos = new Map();
  const marcados = new Set();
  for (const { z, a } of pares) {
    const num = zonas[z].num;
    if (atribuidos.has(num) || marcados.has(a)) continue;
    atribuidos.set(num, adversarios[a]);
    marcados.add(a);
  }
  return atribuidos;
}

/**
 * Quantos pressionam o portador para o parâmetro `pressao` (0-1).
 * @param {number} pressao
 */
export function quantosPressionam(pressao) {
  return pressao >= LIMIAR_PRESSAO_DUPLA ? 2 : 1;
}

/**
 * Alcance da pressão (D18), em metros: um jogador só pressiona o portador que
 * está a até esta distância do seu alvo de posicionamento (pressão 0 → 8 m,
 * 0,5 → 24 m, 1 → 40 m).
 * @param {number} pressao `time.pressao` (0-1)
 * @returns {number} m
 */
export function alcancePressao(pressao) {
  return ALCANCE_PRESSAO_MIN + ALCANCE_PRESSAO_GANHO * pressao;
}

/**
 * Os candidatos que podem pressionar (D18): os que têm o portador a até
 * {@link alcancePressao} m do seu alvo de posicionamento. Quem não tem alvo em
 * `base` fica de fora. Mantém a ordem da lista.
 * @template {Posicionado} T
 * @param {ReadonlyArray<T>} candidatos
 * @param {ReadonlyMap<number, Ponto>} base alvos de posicionamento (B5)
 * @param {Ponto} portador m
 * @param {number} pressao
 * @returns {T[]}
 */
export function aoAlcance(candidatos, base, portador, pressao) {
  const alcance = alcancePressao(pressao);
  return candidatos.filter((c) => {
    const alvo = base.get(c.num);
    return alvo !== undefined && Math.hypot(alvo.x - portador.x, alvo.y - portador.y) <= alcance;
  });
}

/**
 * Os jogadores que pressionam: os {@link quantosPressionam} mais próximos do
 * portador (empate de distância: o primeiro da lista).
 * @param {ReadonlyArray<Posicionado>} candidatos jogadores de linha livres do time que defende
 * @param {Ponto} portador m
 * @param {number} pressao
 * @returns {number[]} ids do esquema, do mais perto ao mais longe
 */
export function escolherPressionadores(candidatos, portador, pressao) {
  return candidatos
    .map((c, i) => ({ num: c.num, i, d: Math.hypot(c.x - portador.x, c.y - portador.y) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .slice(0, quantosPressionam(pressao))
    .map((c) => c.num);
}

/**
 * Ordens de pressão, cobertura e marcação do time que defende. Quem não aparece
 * no resultado (goleiro, `ocupados`, quem não tem a quem marcar) segue o
 * posicionamento.
 * @param {EntradaDefesa} entrada
 * @returns {Map<number, OrdemDefensiva>} id do esquema → ordem
 */
export function ordensDefensivas({
  esquema,
  time,
  jogadores,
  adversarios,
  base,
  portador,
  comBola = portador?.num ?? null,
  ocupados = new Set(),
  zonasAnteriores = new Map(),
}) {
  /** @type {Map<number, OrdemDefensiva>} */
  const ordens = new Map();
  const gol = golProprio(time);
  const goleiros = new Set(esquema.jogadores.filter((j) => j.funcao === 'goleiro').map((j) => j.id));
  const livres = jogadores.filter((j) => !goleiros.has(j.num) && !ocupados.has(j.num));

  const pressao = esquema.time.pressao;
  const pressionam = new Set(
    portador ? escolherPressionadores(aoAlcance(livres, base, portador, pressao), portador, pressao) : [],
  );
  if (portador) {
    for (const num of pressionam) {
      ordens.set(num, { alvo: limitarAoCampoMetros(portador), estado: 'pressionando', passagem: true });
    }
  }

  const livresIds = new Set(livres.map((l) => l.num));
  const posicao = new Map(livres.map((l) => [l.num, l]));
  /**
   * @param {number} num marcador
   * @param {Ponto} marcado
   * @returns {OrdemDefensiva}
   */
  const marcar = (num, marcado) => ({
    alvo: limitarAoCampoMetros(alvoDeMarcacao(/** @type {Posicionado} */ (posicao.get(num)), marcado, gol)),
    estado: 'marcando',
    passagem: false,
  });
  /** @type {Zona[]} */
  const zonas = [];
  /** Adversários com marcador individual: ficam fora das zonas. */
  const individuais = new Set();
  for (const j of esquema.jogadores) {
    if (!livresIds.has(j.id) || ordens.has(j.id)) continue;

    if (j.cobre !== null && pressionam.has(j.cobre)) {
      const vaga = base.get(j.cobre);
      if (vaga) {
        ordens.set(j.id, { alvo: { x: vaga.x, y: vaga.y }, estado: 'cobrindo', passagem: false });
        continue;
      }
    }

    const m = j.marcacao;
    if (m.tipo === 'individual') {
      const marcado = adversarios.find((a) => a.num === m.alvo);
      if (marcado) {
        ordens.set(j.id, marcar(j.id, marcado));
        individuais.add(marcado.num);
      }
    } else {
      const centro = base.get(j.id);
      if (centro) zonas.push({ num: j.id, centro, raio: m.raio });
    }
  }

  // D20: ir no portador é pressão. Quem tem a bola fica sempre fora das zonas: em
  // jogo, quem o tem ao alcance (D18) já entrou na escolha dos pressionadores e
  // quem não tem não vai nele; na reposição ninguém pressiona.
  const naZona = adversarios.filter((a) => !individuais.has(a.num) && a.num !== portador?.num && a.num !== comBola);
  for (const [num, marcado] of atribuirZonas(zonas, naZona, zonasAnteriores)) {
    ordens.set(num, { ...marcar(num, marcado), zona: marcado.num });
  }
  return ordens;
}
