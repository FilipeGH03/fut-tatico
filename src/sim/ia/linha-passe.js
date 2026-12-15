// @ts-check

import { limitarAoCampoMetros, limitar01 } from '../../nucleo/util.js';

/**
 * Companheiros abrem linha de passe (B30, D28). Funções puras, sem DOM, sem relógio e
 * sem aleatoriedade: quem guarda o estado e move os jogadores é a simulação.
 *
 * Com a bola em jogo e o time na fase de ataque, até {@link MAX_ABRIDORES} companheiros
 * mais próximos do portador (fora da linha defensiva e sem o goleiro) conferem a linha
 * portador→alvo de posicionamento: se algum adversário passa a menos de {@link FOLGA_LINHA}
 * m do segmento, o jogador procura, a até {@link RAIO_BUSCA} m do alvo, um ponto de linha
 * livre ({@link pontoDeLinhaLivre}) e vai para lá. Sem ponto livre (ou com a linha já livre)
 * o alvo continua o de posicionamento.
 *
 * @typedef {import('../../nucleo/esquema.js').Ponto} Ponto
 *
 * @typedef {object} JogadorLinha
 * @property {number} num id do esquema (1-11)
 * @property {string} funcao
 * @property {number} x m
 * @property {number} y m
 *
 * @typedef {object} EntradaLinhaPasse
 * @property {Ponto} portador m
 * @property {ReadonlyArray<JogadorLinha>} companheiros sem o portador
 * @property {ReadonlyArray<Ponto>} adversarios os 11, com o goleiro
 * @property {ReadonlySet<number>} linhaDefensiva ids do esquema que não saem da linha ({@link linhaDefensiva})
 * @property {ReadonlyMap<number, Ponto>} alvos alvo de posicionamento de cada um (m), por id do esquema
 * @property {ReadonlyMap<number, Ponto>} [anteriores] pontos que {@link abrirLinhasDePasse} devolveu na decisão anterior (histerese)
 */

/** Distância mínima (m) de qualquer adversário à reta portador→ponto para a linha de passe contar como livre. */
export const FOLGA_LINHA = 2;
/** Folga (m) tentada primeiro na busca: sobra {@link FOLGA_LINHA} + 0,5 m para a linha não fechar assim que o adversário se mexe. */
export const FOLGA_BUSCA = 2.5;
/** Distância máxima (m) entre o ponto escolhido e o alvo de posicionamento. */
export const RAIO_BUSCA = 10;
/** Quantos companheiros (os mais próximos do portador) abrem linha ao mesmo tempo. */
export const MAX_ABRIDORES = 3;
/** Anéis (m) em torno do alvo, do mais perto ao mais longe, e direções por anel. */
export const ANEIS = Object.freeze([2.5, 5, 7.5, RAIO_BUSCA]);
export const DIRECOES_BUSCA = 16;
/** Peso da distância ao alvo de posicionamento no custo do ponto (a distância à posição atual pesa 1). */
export const PESO_ALVO = 2;
/** Vantagem (m) do ponto escolhido na decisão anterior sobre os demais. */
export const BONUS_ANTERIOR = 1.5;

/**
 * Menor distância (m) dos adversários ao segmento `origem`→`ponto`.
 * @param {Ponto} origem
 * @param {Ponto} ponto
 * @param {ReadonlyArray<Ponto>} adversarios
 * @returns {number} `Infinity` sem adversários
 */
export function folgaDaLinha(origem, ponto, adversarios) {
  const dx = ponto.x - origem.x;
  const dy = ponto.y - origem.y;
  const c = dx * dx + dy * dy;
  let menor = Infinity;
  for (const a of adversarios) {
    const u = c < 1e-12 ? 0 : limitar01(((a.x - origem.x) * dx + (a.y - origem.y) * dy) / c);
    menor = Math.min(menor, Math.hypot(a.x - (origem.x + dx * u), a.y - (origem.y + dy * u)));
  }
  return menor;
}

/**
 * A linha de passe `origem`→`ponto` está livre: nenhum adversário a menos de `folga` m do segmento.
 * @param {Ponto} origem
 * @param {Ponto} ponto
 * @param {ReadonlyArray<Ponto>} adversarios
 * @param {number} [folga]
 * @returns {boolean}
 */
export function linhaLivre(origem, ponto, adversarios, folga = FOLGA_LINHA) {
  return folgaDaLinha(origem, ponto, adversarios) >= folga;
}

/**
 * Ponto de linha livre para quem tem `alvo` de posicionamento, a até {@link RAIO_BUSCA} m dele: o próprio
 * alvo se a linha dele já é livre; senão, entre os pontos da grade em volta do alvo (anéis de {@link ANEIS},
 * {@link DIRECOES_BUSCA} direções), a posição atual do jogador e o ponto escolhido na decisão anterior (se
 * ainda servem), o de menor custo `|atual − p| + PESO_ALVO·|alvo − p|` (o ponto que ele alcança mais
 * depressa sem se afastar do lugar dele), com {@link BONUS_ANTERIOR} m a menos para o ponto anterior (histerese:
 * sem isso o jogador troca de lado a cada decisão). A busca tenta a folga de {@link FOLGA_BUSCA} m e, sem
 * ponto, a de {@link FOLGA_LINHA} m. Os pontos ficam dentro das linhas do campo. `null` se nada serve.
 * @param {Ponto} origem portador, m
 * @param {Ponto} alvo alvo de posicionamento, m
 * @param {ReadonlyArray<Ponto>} adversarios
 * @param {Ponto} [atual] posição atual do jogador (padrão: o alvo)
 * @param {Ponto} [anterior] ponto escolhido na decisão anterior
 * @returns {Ponto | null}
 */
export function pontoDeLinhaLivre(origem, alvo, adversarios, atual = alvo, anterior = undefined) {
  if (linhaLivre(origem, alvo, adversarios)) return { x: alvo.x, y: alvo.y };
  /** @type {{ p: Ponto, bonus: number }[]} */
  const pontos = [];
  for (const raio of ANEIS) {
    for (let k = 0; k < DIRECOES_BUSCA; k++) {
      const ang = (2 * Math.PI * k) / DIRECOES_BUSCA;
      pontos.push({ p: limitarAoCampoMetros({ x: alvo.x + raio * Math.cos(ang), y: alvo.y + raio * Math.sin(ang) }), bonus: 0 });
    }
  }
  pontos.push({ p: limitarAoCampoMetros(atual), bonus: 0 });
  if (anterior) pontos.push({ p: limitarAoCampoMetros(anterior), bonus: BONUS_ANTERIOR });
  for (const folga of [FOLGA_BUSCA, FOLGA_LINHA]) {
    /** @type {Ponto | null} */
    let melhor = null;
    let melhorCusto = Infinity;
    for (const { p, bonus } of pontos) {
      const dAlvo = Math.hypot(p.x - alvo.x, p.y - alvo.y);
      if (dAlvo > RAIO_BUSCA + 1e-9 || folgaDaLinha(origem, p, adversarios) < folga) continue;
      const custo = Math.hypot(p.x - atual.x, p.y - atual.y) + PESO_ALVO * dAlvo - bonus;
      if (custo < melhorCusto - 1e-12) {
        melhorCusto = custo;
        melhor = p;
      }
    }
    if (melhor) return melhor;
  }
  return null;
}

/**
 * Para onde vão os companheiros que abrem linha de passe: até {@link MAX_ABRIDORES} dos mais
 * próximos do portador, fora da linha defensiva e sem o goleiro (empate: menor id). Só entra no
 * resultado quem muda de alvo (linha cortada e ponto livre encontrado).
 * @param {EntradaLinhaPasse} entrada
 * @returns {Map<number, Ponto>} id do esquema → ponto (m)
 */
export function abrirLinhasDePasse({ portador, companheiros, adversarios, linhaDefensiva, alvos, anteriores }) {
  const candidatos = companheiros
    .filter((c) => c.funcao !== 'goleiro' && !linhaDefensiva.has(c.num) && alvos.has(c.num))
    .map((c) => ({ c, d: Math.hypot(c.x - portador.x, c.y - portador.y) }))
    .sort((p, q) => p.d - q.d || p.c.num - q.c.num)
    .slice(0, MAX_ABRIDORES);
  /** @type {Map<number, Ponto>} */
  const pontos = new Map();
  for (const { c } of candidatos) {
    const alvo = /** @type {Ponto} */ (alvos.get(c.num));
    const p = pontoDeLinhaLivre(portador, alvo, adversarios, { x: c.x, y: c.y }, anteriores?.get(c.num));
    if (p && (p.x !== alvo.x || p.y !== alvo.y)) pontos.set(c.num, p);
  }
  return pontos;
}
