// @ts-check

import { funcaoEscanteio } from '../nucleo/esquema.js';
import {
  CAMPOS_ATRIBUTO,
  CAMPOS_ESTILO,
  LIMITES_ATRIBUTOS,
  RAIO_ZONA,
  alvoPadrao,
  comAtributo,
  comCobre,
  comEscanteio,
  comEstilo,
  escanteiosPermitidos,
  comFuncao,
  comMarcacaoIndividual,
  comMarcacaoZona,
  funcoesPermitidas,
  jogadorPorId,
} from './jogador-edicao.js';

/**
 * Painel do jogador selecionado (DOM). Monta o formulário uma vez por jogador e
 * depois só sincroniza os valores com o esquema; toda edição passa por uma
 * função pura de `jogador-edicao.js` e volta para quem montou o painel por
 * `aoEditar`. Não tem regra de jogo.
 */

/** @typedef {import('../nucleo/esquema.js').Esquema} Esquema */
/** @typedef {import('../nucleo/esquema.js').JogadorEsquema} JogadorEsquema */
/** @typedef {import('./editor.js').EstadoEditor} EstadoEditor */

/** Nomes na tela. */
const ROTULO_FUNCAO = Object.freeze({
  goleiro: 'Goleiro',
  zagueiro: 'Zagueiro',
  lateral: 'Lateral',
  volante: 'Volante',
  meia: 'Meia',
  ponta: 'Ponta',
  atacante: 'Atacante',
});

const ROTULO_ESCANTEIO = Object.freeze({
  area: 'Área',
  entrada: 'Entrada da área',
  fica: 'Fica',
});

const ROTULO_ATRIBUTO = Object.freeze({
  velMax: 'Velocidade máxima',
  aceleracao: 'Aceleração',
  passe: 'Passe',
  finalizacao: 'Finalização',
  desarme: 'Desarme',
  controle: 'Controle',
  goleiro: 'Goleiro',
});

const ROTULO_ESTILO = Object.freeze({
  passeCurto: 'Passe curto',
  lancamento: 'Lançamento',
  conducao: 'Condução',
  chute: 'Chute',
});

/** @param {string} funcao */
export function rotuloFuncao(funcao) {
  return Object.prototype.hasOwnProperty.call(ROTULO_FUNCAO, funcao)
    ? ROTULO_FUNCAO[/** @type {keyof typeof ROTULO_FUNCAO} */ (funcao)]
    : funcao;
}

/** @param {number} v */
const pct = (v) => `${Math.round(v * 100)}%`;

/**
 * @typedef {object} OpcoesPainel
 * @property {(edicao: (e: Esquema) => Esquema) => void} aoEditar aplica a edição ao esquema do editor
 * @property {Esquema | null} [adversario] esquema adversário (nomes dos alvos de marcação individual)
 */

/**
 * @param {HTMLElement} raiz elemento onde o formulário aparece
 * @param {OpcoesPainel} opcoes
 * @returns {{ atualizar: (estado: EstadoEditor) => void }}
 */
export function criarPainel(raiz, opcoes) {
  const doc = raiz.ownerDocument;
  const { aoEditar, adversario = null } = opcoes;

  /** @type {Array<(j: JogadorEsquema, esquema: Esquema) => void>} */
  let sincronizadores = [];
  let chave = '';
  let contador = 0;

  /**
   * @template {keyof HTMLElementTagNameMap} K
   * @param {K} tag
   * @param {Record<string, string>} [attrs]
   * @param {Array<Node | string>} [filhos]
   * @returns {HTMLElementTagNameMap[K]}
   */
  const el = (tag, attrs = {}, filhos = []) => {
    const e = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    e.append(...filhos);
    return e;
  };

  /** Texto do rótulo + controle, ligados por id. */
  const campo = (/** @type {string} */ texto, /** @type {HTMLElement} */ controle, /** @type {HTMLElement[]} */ extras = []) => {
    const id = `pj-${++contador}`;
    controle.id = id;
    return el('div', { class: 'pj-linha' }, [el('label', { for: id }, [texto]), controle, ...extras]);
  };

  /**
   * Controle deslizante com valor ao lado.
   * @param {string} texto
   * @param {{ min: number, max: number, passo: number }} faixa
   * @param {(v: number) => string} formatar
   * @param {(v: number) => void} aoMudar
   * @param {(j: JogadorEsquema) => number} ler
   * @param {string} [dataset]
   */
  const deslizante = (texto, faixa, formatar, aoMudar, ler, dataset) => {
    const entrada = el('input', {
      type: 'range',
      min: String(faixa.min),
      max: String(faixa.max),
      step: String(faixa.passo),
    });
    if (dataset) entrada.dataset.campo = dataset;
    const saida = el('output', { class: 'pj-valor' });
    entrada.addEventListener('input', () => aoMudar(Number(entrada.value)));
    sincronizadores.push((j) => {
      const v = ler(j);
      entrada.value = String(v);
      saida.textContent = formatar(v);
    });
    return campo(texto, entrada, [saida]);
  };

  /** @param {JogadorEsquema} j */
  const montar = (j) => {
    sincronizadores = [];
    contador = 0;
    const id = j.id;
    /** @type {HTMLElement[]} */
    const partes = [];

    // Função
    const selFuncao = el('select', { 'data-campo': 'funcao' });
    selFuncao.addEventListener('change', () => aoEditar((e) => comFuncao(e, id, selFuncao.value)));
    sincronizadores.push((atual, esquema) => {
      const permitidas = funcoesPermitidas(esquema, id);
      selFuncao.replaceChildren(
        ...permitidas.map((f) => el('option', { value: f }, [rotuloFuncao(f)])),
      );
      selFuncao.value = atual.funcao;
      selFuncao.disabled = permitidas.length < 2;
    });
    partes.push(el('fieldset', {}, [el('legend', {}, ['Função']), campo('Função', selFuncao)]));

    // Marcação
    const tipos = el('div', { class: 'segmentos', role: 'group', 'aria-label': 'Tipo de marcação' });
    const btnZona = el('button', { type: 'button', 'data-tipo': 'zona' }, ['Zona']);
    const btnIndividual = el('button', { type: 'button', 'data-tipo': 'individual' }, ['Individual']);
    tipos.append(btnZona, btnIndividual);
    btnZona.addEventListener('click', () => aoEditar((e) => comMarcacaoZona(e, id, RAIO_ZONA.padrao)));
    btnIndividual.addEventListener('click', () =>
      aoEditar((e) => comMarcacaoIndividual(e, id, alvoPadrao(adversario))),
    );

    const linhaZona = deslizante(
      'Raio da zona',
      { min: RAIO_ZONA.min, max: RAIO_ZONA.max, passo: 1 },
      (v) => `${v} m`,
      (v) => aoEditar((e) => comMarcacaoZona(e, id, v)),
      (atual) => (atual.marcacao.tipo === 'zona' ? atual.marcacao.raio : RAIO_ZONA.padrao),
      'raio',
    );
    linhaZona.dataset.linha = 'zona';

    const selAlvo = el('select', { 'data-campo': 'alvo' });
    selAlvo.replaceChildren(
      ...Array.from({ length: 11 }, (_, i) => {
        const oponente = adversario ? jogadorPorId(adversario, i + 1) : null;
        const texto = oponente ? `${i + 1} · ${rotuloFuncao(oponente.funcao)}` : `Adversário ${i + 1}`;
        return el('option', { value: String(i + 1) }, [texto]);
      }),
    );
    selAlvo.addEventListener('change', () => aoEditar((e) => comMarcacaoIndividual(e, id, Number(selAlvo.value))));
    const linhaAlvo = campo('Marca o adversário', selAlvo);
    linhaAlvo.dataset.linha = 'individual';

    sincronizadores.push((atual) => {
      const m = atual.marcacao;
      for (const [b, tipo] of /** @type {const} */ ([[btnZona, 'zona'], [btnIndividual, 'individual']])) {
        const ativo = m.tipo === tipo;
        b.classList.toggle('ativo', ativo);
        b.setAttribute('aria-pressed', String(ativo));
      }
      linhaZona.hidden = m.tipo !== 'zona';
      linhaAlvo.hidden = m.tipo !== 'individual';
      if (m.tipo === 'individual') selAlvo.value = String(m.alvo);
    });
    partes.push(el('fieldset', {}, [el('legend', {}, ['Marcação']), tipos, linhaZona, linhaAlvo]));

    // Escanteio a favor (D27)
    const selEscanteio = el('select', { 'data-campo': 'escanteio' });
    selEscanteio.addEventListener('change', () => aoEditar((e) => comEscanteio(e, id, selEscanteio.value)));
    sincronizadores.push((atual, esquema) => {
      const permitidos = escanteiosPermitidos(esquema, id);
      const padrao = funcaoEscanteio({ funcao: atual.funcao });
      selEscanteio.replaceChildren(
        ...permitidos.map((v) =>
          el('option', { value: v }, [
            `${ROTULO_ESCANTEIO[/** @type {keyof typeof ROTULO_ESCANTEIO} */ (v)]}${v === padrao ? ' (padrão)' : ''}`,
          ]),
        ),
      );
      selEscanteio.value = funcaoEscanteio(atual);
      selEscanteio.disabled = permitidos.length < 2;
    });
    partes.push(
      el('fieldset', {}, [el('legend', {}, ['Escanteio a favor']), campo('Onde vai no escanteio', selEscanteio)]),
    );

    // Cobre
    const selCobre = el('select', { 'data-campo': 'cobre' });
    selCobre.addEventListener('change', () =>
      aoEditar((e) => comCobre(e, id, selCobre.value === '' ? null : Number(selCobre.value))),
    );
    sincronizadores.push((atual, esquema) => {
      selCobre.replaceChildren(
        el('option', { value: '' }, ['Ninguém']),
        ...esquema.jogadores
          .filter((o) => o.id !== id)
          .map((o) => el('option', { value: String(o.id) }, [`${o.id} · ${rotuloFuncao(o.funcao)}`])),
      );
      selCobre.value = atual.cobre === null ? '' : String(atual.cobre);
    });
    partes.push(el('fieldset', {}, [el('legend', {}, ['Cobertura']), campo('Cobre o companheiro', selCobre)]));

    // Estilo
    const linhasEstilo = CAMPOS_ESTILO.map((c) =>
      deslizante(
        ROTULO_ESTILO[c],
        { min: 0, max: 1, passo: 0.01 },
        pct,
        (v) => aoEditar((e) => comEstilo(e, id, c, v)),
        (atual) => atual.estilo[c],
        c,
      ),
    );
    const somaEstilo = el('p', { class: 'pj-nota' });
    sincronizadores.push((atual) => {
      const soma = CAMPOS_ESTILO.reduce((s, c) => s + atual.estilo[c], 0);
      somaEstilo.textContent = `Soma: ${pct(soma)} (os outros ajustam sozinhos)`;
    });
    partes.push(el('fieldset', {}, [el('legend', {}, ['Estilo']), ...linhasEstilo, somaEstilo]));

    // Atributos
    const linhasAtributo = CAMPOS_ATRIBUTO.map((c) => {
      const lim = LIMITES_ATRIBUTOS[c];
      const casas = lim.passo >= 0.1 ? 1 : 2;
      return deslizante(
        ROTULO_ATRIBUTO[c],
        lim,
        (v) => `${v.toFixed(casas)}${lim.unidade ? ` ${lim.unidade}` : ''}`,
        (v) => aoEditar((e) => comAtributo(e, id, c, v)),
        (atual) => atual.atributos[c],
        c,
      );
    });
    partes.push(el('fieldset', {}, [el('legend', {}, ['Atributos']), ...linhasAtributo]));

    // Passes (leitura)
    const listaPasses = el('p', { class: 'pj-nota', 'data-campo': 'passes' });
    sincronizadores.push((atual) => {
      listaPasses.textContent = atual.passes.length
        ? atual.passes.map((p) => `${p.para} (peso ${p.peso})`).join(', ')
        : 'Sem passes definidos';
    });
    partes.push(el('fieldset', {}, [el('legend', {}, ['Passes']), listaPasses]));

    raiz.replaceChildren(...partes);
  };

  return {
    /** @param {EstadoEditor} estado */
    atualizar(estado) {
      const j = jogadorPorId(estado.esquema, estado.selecionado);
      if (!j) {
        chave = '';
        sincronizadores = [];
        raiz.replaceChildren();
        return;
      }
      const nova = `${estado.esquema.formacao}|${j.id}`;
      if (nova !== chave) {
        chave = nova;
        montar(j);
      }
      for (const s of sincronizadores) s(j, estado.esquema);
    },
  };
}
