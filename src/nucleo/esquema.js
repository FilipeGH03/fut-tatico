// @ts-check

import { CAMPO } from './campo.js';
import { limitar01 } from './util.js';

/**
 * Esquema tático (contrato 1.1). Coordenadas normalizadas 0-1 sempre atacando
 * para a direita: x 0 = linha do próprio gol, 1 = gol adversário;
 * y 0 = lateral direita de quem ataca, 1 = lateral esquerda.
 */

/**
 * @typedef {object} Ponto
 * @property {number} x
 * @property {number} y
 */

/**
 * @typedef {object} Atributos
 * @property {number} velMax m/s (6-10)
 * @property {number} aceleracao m/s² (2-5)
 * @property {number} passe 0-1
 * @property {number} finalizacao 0-1
 * @property {number} desarme 0-1
 * @property {number} controle 0-1
 * @property {number} goleiro 0-1
 */

/**
 * @typedef {{ tipo: 'zona', raio: number } | { tipo: 'individual', alvo: number }} Marcacao
 */

/**
 * @typedef {object} Passe
 * @property {number} para id do companheiro
 * @property {number} peso 1, 2 ou 3
 */

/**
 * @typedef {object} Estilo
 * @property {number} passeCurto
 * @property {number} lancamento
 * @property {number} conducao
 * @property {number} chute
 */

/**
 * @typedef {object} JogadorEsquema
 * @property {number} id 1-11
 * @property {string} nome
 * @property {string} funcao
 * @property {Atributos} atributos
 * @property {{ ataque: Ponto, defesa: Ponto, transicao: Ponto }} posicoes
 * @property {Marcacao} marcacao
 * @property {number | null} cobre
 * @property {Passe[]} passes
 * @property {Estilo} estilo
 * @property {Escanteio} [escanteio] onde vai no escanteio a favor (D27); ausente = padrão pela função
 */

/**
 * @typedef {object} TimeEsquema
 * @property {number} alturaLinha
 * @property {number} compactacao
 * @property {number} largura
 * @property {number} pressao
 * @property {number} [progressao] 0-1 (D40); ausente em esquema antigo vale 0
 */

/**
 * @typedef {object} Esquema
 * @property {number} versao
 * @property {string} nome
 * @property {string} formacao
 * @property {TimeEsquema} time
 * @property {JogadorEsquema[]} jogadores
 */

/** @typedef {'area' | 'entrada' | 'fica'} Escanteio */

/** @typedef {'casa' | 'visitante'} Lado */

/** Tamanho máximo do nome do esquema, após trim (D17). */
export const NOME_MAX = 60;

export const FUNCOES = Object.freeze([
  'goleiro',
  'zagueiro',
  'lateral',
  'volante',
  'meia',
  'ponta',
  'atacante',
]);

export const ESTILO_SOMA_TOLERANCIA = 0.01;

/** Valores aceitos em `escanteio` (D27). */
export const ESCANTEIOS = Object.freeze(['area', 'entrada', 'fica']);

/** @type {Readonly<Record<string, Escanteio>>} */
const ESCANTEIO_PADRAO = Object.freeze({
  atacante: 'area',
  ponta: 'area',
  zagueiro: 'area',
  meia: 'entrada',
  goleiro: 'fica',
  lateral: 'fica',
  volante: 'fica',
});

/**
 * Onde o jogador vai no escanteio a favor: o campo `escanteio` ou, se ausente,
 * o padrão da função (D27).
 * @param {{ funcao: string, escanteio?: string }} jogador
 * @returns {Escanteio}
 */
export function funcaoEscanteio(jogador) {
  if (jogador.escanteio !== undefined && ESCANTEIOS.includes(jogador.escanteio)) {
    return /** @type {Escanteio} */ (jogador.escanteio);
  }
  return ESCANTEIO_PADRAO[jogador.funcao] ?? 'fica';
}

/**
 * Posição-base (fase de transição) de cada jogador por formação: [funcao, x, y].
 * O índice + 1 é o id do jogador; o id 1 é sempre o goleiro.
 * @type {Readonly<Record<string, ReadonlyArray<readonly [string, number, number]>>>}
 */
const LAYOUTS = Object.freeze({
  '4-4-2': [
    ['goleiro', 0.05, 0.5],
    ['lateral', 0.28, 0.1],
    ['zagueiro', 0.22, 0.36],
    ['zagueiro', 0.22, 0.64],
    ['lateral', 0.28, 0.9],
    ['meia', 0.46, 0.1],
    ['volante', 0.42, 0.38],
    ['volante', 0.42, 0.62],
    ['meia', 0.46, 0.9],
    ['atacante', 0.68, 0.38],
    ['atacante', 0.68, 0.62],
  ],
  '4-3-3': [
    ['goleiro', 0.05, 0.5],
    ['lateral', 0.28, 0.1],
    ['zagueiro', 0.22, 0.36],
    ['zagueiro', 0.22, 0.64],
    ['lateral', 0.28, 0.9],
    ['volante', 0.4, 0.5],
    ['meia', 0.5, 0.3],
    ['meia', 0.5, 0.7],
    ['ponta', 0.68, 0.12],
    ['atacante', 0.72, 0.5],
    ['ponta', 0.68, 0.88],
  ],
  '3-5-2': [
    ['goleiro', 0.05, 0.5],
    ['zagueiro', 0.22, 0.25],
    ['zagueiro', 0.2, 0.5],
    ['zagueiro', 0.22, 0.75],
    ['lateral', 0.45, 0.06],
    ['volante', 0.4, 0.5],
    ['meia', 0.47, 0.3],
    ['meia', 0.47, 0.7],
    ['lateral', 0.45, 0.94],
    ['atacante', 0.7, 0.38],
    ['atacante', 0.7, 0.62],
  ],
  '4-2-3-1': [
    ['goleiro', 0.05, 0.5],
    ['lateral', 0.28, 0.1],
    ['zagueiro', 0.22, 0.36],
    ['zagueiro', 0.22, 0.64],
    ['lateral', 0.28, 0.9],
    ['volante', 0.38, 0.38],
    ['volante', 0.38, 0.62],
    ['ponta', 0.58, 0.12],
    ['meia', 0.56, 0.5],
    ['ponta', 0.58, 0.88],
    ['atacante', 0.74, 0.5],
  ],
  '5-4-1': [
    ['goleiro', 0.05, 0.5],
    ['lateral', 0.3, 0.07],
    ['zagueiro', 0.22, 0.28],
    ['zagueiro', 0.2, 0.5],
    ['zagueiro', 0.22, 0.72],
    ['lateral', 0.3, 0.93],
    ['meia', 0.45, 0.12],
    ['volante', 0.42, 0.38],
    ['volante', 0.42, 0.62],
    ['meia', 0.45, 0.88],
    ['atacante', 0.68, 0.5],
  ],
});

export const FORMACOES = Object.freeze(Object.keys(LAYOUTS));

const NOMES_FUNCAO = Object.freeze({
  goleiro: 'Goleiro',
  zagueiro: 'Zagueiro',
  lateral: 'Lateral',
  volante: 'Volante',
  meia: 'Meia',
  ponta: 'Ponta',
  atacante: 'Atacante',
});

/** @param {number} v */
function arredondar(v) {
  return Math.round(v * 1000) / 1000;
}

/**
 * Ataque sobe a linha, defesa recua e fecha um pouco para o centro.
 * @param {string} funcao
 * @param {number} x
 * @param {number} y
 * @returns {{ ataque: Ponto, defesa: Ponto, transicao: Ponto }}
 */
function posicoesDaFormacao(funcao, x, y) {
  const goleiro = funcao === 'goleiro';
  const dxAtaque = goleiro ? 0.05 : 0.1;
  const dxDefesa = goleiro ? 0 : 0.1;
  return {
    ataque: { x: arredondar(limitar01(x + dxAtaque)), y: arredondar(limitar01(y)) },
    defesa: {
      x: arredondar(limitar01(Math.max(0.03, x - dxDefesa))),
      y: arredondar(limitar01(0.5 + (y - 0.5) * 0.85)),
    },
    transicao: { x: arredondar(limitar01(x)), y: arredondar(limitar01(y)) },
  };
}

/**
 * Cria um esquema válido para uma das formações conhecidas.
 * @param {string} formacao `4-4-2`, `4-3-3`, `3-5-2`, `4-2-3-1` ou `5-4-1`
 * @param {string} [nome] padrão: o nome da formação
 * @returns {Esquema}
 */
export function criarEsquema(formacao, nome) {
  const layout = Object.prototype.hasOwnProperty.call(LAYOUTS, formacao) ? LAYOUTS[formacao] : null;
  if (!layout) {
    throw new Error(`Formação desconhecida: ${formacao}. Use: ${FORMACOES.join(', ')}.`);
  }

  /** @type {JogadorEsquema[]} */
  const jogadores = layout.map(([funcao, x, y], i) => {
    const goleiro = funcao === 'goleiro';
    return {
      id: i + 1,
      nome: `${NOMES_FUNCAO[/** @type {keyof typeof NOMES_FUNCAO} */ (funcao)]} ${i + 1}`,
      funcao,
      atributos: {
        velMax: 8.5,
        aceleracao: 3.5,
        passe: 0.5,
        finalizacao: 0.5,
        desarme: 0.5,
        controle: 0.5,
        goleiro: 0.5,
      },
      posicoes: posicoesDaFormacao(funcao, x, y),
      marcacao: { tipo: 'zona', raio: 12 },
      cobre: null,
      passes: [],
      estilo: goleiro
        ? { passeCurto: 0.4, lancamento: 0.5, conducao: 0, chute: 0.1 }
        : { passeCurto: 0.55, lancamento: 0.1, conducao: 0.2, chute: 0.15 },
    };
  });

  // Passes iniciais: os dois companheiros mais próximos na foto de ataque.
  for (const j of jogadores) {
    const proximos = jogadores
      .filter((o) => o.id !== j.id)
      .map((o) => ({
        id: o.id,
        d: Math.hypot(
          (o.posicoes.ataque.x - j.posicoes.ataque.x) * CAMPO.comprimento,
          (o.posicoes.ataque.y - j.posicoes.ataque.y) * CAMPO.largura,
        ),
      }))
      .sort((a, b) => a.d - b.d || a.id - b.id)
      .slice(0, 2);
    j.passes = proximos.map((p, k) => ({ para: p.id, peso: k === 0 ? 2 : 1 }));
  }

  return {
    versao: 1,
    nome: nome ?? formacao,
    formacao,
    time: { alturaLinha: 0.5, compactacao: 0.5, largura: 0.5, pressao: 0.5, progressao: 0 },
    jogadores,
  };
}

/**
 * D40: esquema salvo ou importado sem `time.progressao` ganha 0. Devolve cópia
 * (não altera o recebido); esquema que já tem o campo volta igual. Chame depois
 * de validarEsquema.
 * @param {any} e
 * @returns {any}
 */
export function normalizarEsquema(e) {
  if (!ehObjeto(e) || !ehObjeto(e.time) || e.time.progressao !== undefined) return e;
  return { ...e, time: { ...e.time, progressao: 0 } };
}

/** @param {unknown} v */
function ehObjeto(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** @param {unknown} v @returns {v is number} */
function ehNumero(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * @param {unknown} v
 * @param {number} min
 * @param {number} max
 */
function emFaixa(v, min, max) {
  return ehNumero(v) && v >= min && v <= max;
}

/** @param {unknown} v */
function ehIdValido(v) {
  return Number.isInteger(v) && /** @type {number} */ (v) >= 1 && /** @type {number} */ (v) <= 11;
}

/**
 * Valida um esquema contra o contrato 1.1.
 * @param {unknown} e
 * @returns {{ ok: boolean, erros: string[] }}
 */
export function validarEsquema(e) {
  /** @type {string[]} */
  const erros = [];

  if (!ehObjeto(e)) {
    return { ok: false, erros: ['O esquema deve ser um objeto.'] };
  }
  const esq = /** @type {Record<string, any>} */ (e);

  if (esq.versao !== 1) erros.push('A versão do esquema deve ser 1.');

  // D17: nome é string não vazia de até 60 caracteres após trim.
  if (typeof esq.nome !== 'string' || esq.nome.trim() === '') {
    erros.push('O nome do esquema deve ser um texto não vazio.');
  } else if (esq.nome.trim().length > NOME_MAX) {
    erros.push(`O nome do esquema deve ter no máximo ${NOME_MAX} caracteres (tem ${esq.nome.trim().length}).`);
  }

  if (ehObjeto(esq.time)) {
    for (const campo of ['alturaLinha', 'compactacao', 'largura', 'pressao']) {
      if (!emFaixa(esq.time[campo], 0, 1)) {
        erros.push(`Time: "${campo}" deve estar entre 0 e 1.`);
      }
    }
    // D40: progressao é opcional (ausente vale 0); quando existe, fica em 0-1.
    if (esq.time.progressao !== undefined && !emFaixa(esq.time.progressao, 0, 1)) {
      erros.push('Time: "progressao" deve estar entre 0 e 1.');
    }
  } else {
    erros.push('Time: faltam os parâmetros do time.');
  }

  if (!Array.isArray(esq.jogadores)) {
    erros.push('O esquema deve ter a lista "jogadores".');
    return { ok: false, erros };
  }
  const jogadores = /** @type {any[]} */ (esq.jogadores);

  if (jogadores.length !== 11) {
    erros.push(`O esquema deve ter exatamente 11 jogadores (tem ${jogadores.length}).`);
  }

  // Ids: inteiros 1-11, únicos.
  /** @type {Set<number>} */
  const vistos = new Set();
  /** @type {Set<number>} */
  const repetidos = new Set();
  for (const j of jogadores) {
    const id = ehObjeto(j) ? j.id : undefined;
    if (!ehIdValido(id)) {
      erros.push(`Jogador com id inválido (${String(id)}): o id deve ser um inteiro de 1 a 11.`);
    } else if (vistos.has(id)) {
      repetidos.add(id);
    } else {
      vistos.add(id);
    }
  }
  for (const id of repetidos) erros.push(`Id ${id} repetido: os ids devem ser únicos.`);

  const goleiros = jogadores.filter((j) => ehObjeto(j) && j.funcao === 'goleiro').length;
  if (goleiros !== 1) {
    erros.push(`O time deve ter exatamente 1 goleiro (tem ${goleiros}).`);
  }

  for (const j of jogadores) {
    if (!ehObjeto(j)) {
      erros.push('Jogador inválido: deve ser um objeto.');
      continue;
    }
    validarJogador(j, vistos, erros);
  }

  return { ok: erros.length === 0, erros };
}

/**
 * @param {Record<string, any>} j
 * @param {Set<number>} ids
 * @param {string[]} erros
 */
function validarJogador(j, ids, erros) {
  const rotulo = `Jogador ${ehIdValido(j.id) ? j.id : '?'}${j.nome ? ` (${j.nome})` : ''}`;

  if (!FUNCOES.includes(j.funcao)) {
    erros.push(`${rotulo}: função "${String(j.funcao)}" inválida (use ${FUNCOES.join(', ')}).`);
  }

  if (ehObjeto(j.atributos)) {
    const a = j.atributos;
    if (!emFaixa(a.velMax, 6, 10)) erros.push(`${rotulo}: velMax deve estar entre 6 e 10 m/s.`);
    if (!emFaixa(a.aceleracao, 2, 5)) erros.push(`${rotulo}: aceleracao deve estar entre 2 e 5 m/s².`);
    for (const campo of ['passe', 'finalizacao', 'desarme', 'controle', 'goleiro']) {
      if (!emFaixa(a[campo], 0, 1)) erros.push(`${rotulo}: atributo "${campo}" deve estar entre 0 e 1.`);
    }
  } else {
    erros.push(`${rotulo}: faltam os atributos.`);
  }

  if (ehObjeto(j.posicoes)) {
    for (const fase of ['ataque', 'defesa', 'transicao']) {
      const p = j.posicoes[fase];
      if (!ehObjeto(p)) {
        erros.push(`${rotulo}: falta a posição de ${fase}.`);
        continue;
      }
      if (!emFaixa(p.x, 0, 1)) erros.push(`${rotulo}: x da posição de ${fase} deve estar entre 0 e 1.`);
      if (!emFaixa(p.y, 0, 1)) erros.push(`${rotulo}: y da posição de ${fase} deve estar entre 0 e 1.`);
    }
  } else {
    erros.push(`${rotulo}: faltam as posições.`);
  }

  const m = j.marcacao;
  if (!ehObjeto(m)) {
    erros.push(`${rotulo}: falta a marcação.`);
  } else if (m.tipo === 'zona') {
    if (!emFaixa(m.raio, 3, 30)) erros.push(`${rotulo}: raio da marcação por zona deve estar entre 3 e 30 m.`);
  } else if (m.tipo === 'individual') {
    if (!ehIdValido(m.alvo)) {
      erros.push(`${rotulo}: alvo da marcação individual deve ser um id de 1 a 11 do adversário.`);
    }
  } else {
    erros.push(`${rotulo}: tipo de marcação "${String(m.tipo)}" inválido (use zona ou individual).`);
  }

  if (j.cobre !== null) {
    if (!ehIdValido(j.cobre) || !ids.has(j.cobre)) {
      erros.push(`${rotulo}: "cobre" deve ser o id de um companheiro ou null (veio ${String(j.cobre)}).`);
    } else if (j.cobre === j.id) {
      erros.push(`${rotulo}: não pode cobrir a si mesmo.`);
    }
  }

  if (Array.isArray(j.passes)) {
    /** @type {Set<number>} */
    const paras = new Set();
    for (const p of j.passes) {
      if (!ehObjeto(p)) {
        erros.push(`${rotulo}: passe inválido.`);
        continue;
      }
      if (!ehIdValido(p.para) || !ids.has(p.para)) {
        erros.push(`${rotulo}: passe para o id ${String(p.para)}, que não é de um companheiro existente.`);
      } else if (p.para === j.id) {
        erros.push(`${rotulo}: não pode passar para si mesmo.`);
      } else if (paras.has(p.para)) {
        erros.push(`${rotulo}: passe repetido para o id ${p.para}.`);
      }
      paras.add(p.para);
      if (![1, 2, 3].includes(p.peso)) {
        erros.push(`${rotulo}: peso do passe para o id ${String(p.para)} deve ser 1, 2 ou 3 (veio ${String(p.peso)}).`);
      }
    }
  } else {
    erros.push(`${rotulo}: falta a lista de passes.`);
  }

  if (ehObjeto(j.estilo)) {
    let valido = true;
    let soma = 0;
    for (const campo of ['passeCurto', 'lancamento', 'conducao', 'chute']) {
      const v = j.estilo[campo];
      if (!ehNumero(v) || v < 0) {
        erros.push(`${rotulo}: estilo "${campo}" deve ser um número maior ou igual a 0.`);
        valido = false;
      } else {
        soma += v;
      }
    }
    if (valido && Math.abs(soma - 1) > ESTILO_SOMA_TOLERANCIA) {
      erros.push(`${rotulo}: os valores de estilo devem somar 1 (somam ${arredondar(soma)}).`);
    }
  } else {
    erros.push(`${rotulo}: falta o estilo.`);
  }

  if (j.escanteio !== undefined) {
    if (!ESCANTEIOS.includes(j.escanteio)) {
      erros.push(`${rotulo}: escanteio "${String(j.escanteio)}" inválido (use ${ESCANTEIOS.join(', ')}).`);
    } else if (j.funcao === 'goleiro' && j.escanteio !== 'fica') {
      erros.push(`${rotulo}: o goleiro só pode ter escanteio "fica".`);
    }
  }
}

/** @param {string} lado */
function conferirLado(lado) {
  if (lado !== 'casa' && lado !== 'visitante') {
    throw new Error(`Lado inválido: ${String(lado)}. Use "casa" ou "visitante".`);
  }
}

/**
 * Converte ponto normalizado (0-1, atacando para a direita) em metros no campo.
 * @param {Ponto} pos
 * @param {Lado} lado
 * @returns {Ponto}
 */
export function paraMetros(pos, lado) {
  conferirLado(lado);
  if (lado === 'casa') {
    return { x: pos.x * CAMPO.comprimento, y: pos.y * CAMPO.largura };
  }
  return {
    x: CAMPO.comprimento * (1 - pos.x),
    y: CAMPO.largura * (1 - pos.y),
  };
}

/**
 * Inversa de {@link paraMetros}.
 * @param {Ponto} ponto em metros
 * @param {Lado} lado
 * @returns {Ponto}
 */
export function deMetros(ponto, lado) {
  conferirLado(lado);
  if (lado === 'casa') {
    return { x: ponto.x / CAMPO.comprimento, y: ponto.y / CAMPO.largura };
  }
  return {
    x: 1 - ponto.x / CAMPO.comprimento,
    y: 1 - ponto.y / CAMPO.largura,
  };
}
