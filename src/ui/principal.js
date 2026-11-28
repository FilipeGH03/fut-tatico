// @ts-check

import { criarVista } from './escala.js';
import { desenharCampo } from './desenho-campo.js';
import { desenharJogadores, desenharZona } from './desenho-jogadores.js';
import { desenharSetas, desenharSetaEmArrasto } from './desenho-setas.js';
import { criarPainel } from './painel-jogador.js';
import { editarEsquema, zonaDoJogador } from './jogador-edicao.js';
import {
  criarSetas,
  definirModo,
  sincronizar,
  apertarSeta,
  moverSeta,
  soltarSeta,
  cancelarSeta,
  removerSelecionada,
  removerNoPonto,
  setaEmArrasto,
  acharSeta,
} from './passes.js';
import { pressaoAlta442 } from '../nucleo/esquemas-prontos.js';
import { FORMACOES } from '../nucleo/esquema.js';
import {
  FASES,
  criarEditor,
  trocarFormacao,
  trocarFase,
  apertar,
  mover,
  soltar,
  acharJogador,
  jogadoresNaFase,
} from './editor.js';

/**
 * Ponto de entrada da página: monta o canvas do campo (hiDPI, redimensionável),
 * o tema claro/escuro e a gaveta do painel no celular. Não tem regra de jogo.
 */

/** @typedef {import('./escala.js').Vista} Vista */
/** @typedef {import('./desenho-campo.js').CoresCampo} CoresCampo */
/** @typedef {import('./desenho-jogadores.js').CoresJogadores} CoresJogadores */
/** @typedef {import('./editor.js').EstadoEditor} EstadoEditor */

const CHAVE_TEMA = 'futebol-tatico.tema';
const TEMAS = /** @type {const} */ (['claro', 'escuro']);

/** @type {Vista | null} */
let vistaAtual = null;

/** Vista do campo no último desenho (para as próximas tarefas: arrastar, setas). */
export function obterVista() {
  return vistaAtual;
}

/**
 * @template {Element} T
 * @param {string} id
 * @returns {T}
 */
function porId(id) {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento #${id} não encontrado em index.html`);
  return /** @type {T} */ (el);
}

/**
 * Lê as cores do tema atual nas variáveis CSS.
 * @returns {CoresCampo}
 */
function lerCores() {
  const css = getComputedStyle(document.documentElement);
  const v = (/** @type {string} */ nome) => css.getPropertyValue(nome).trim();
  return {
    fundo: v('--campo-fundo'),
    grama1: v('--campo-grama-1'),
    grama2: v('--campo-grama-2'),
    linha: v('--campo-linha'),
    rede: v('--campo-rede'),
  };
}

/**
 * @returns {CoresJogadores}
 */
function lerCoresJogadores() {
  const css = getComputedStyle(document.documentElement);
  const v = (/** @type {string} */ nome) => css.getPropertyValue(nome).trim();
  return {
    corpo: v('--jogador-corpo'),
    goleiro: v('--jogador-goleiro'),
    texto: v('--jogador-texto'),
    borda: v('--jogador-borda'),
    selecao: v('--jogador-selecao'),
  };
}

/**
 * @returns {import('./desenho-jogadores.js').CoresZona}
 */
function lerCoresZona() {
  const css = getComputedStyle(document.documentElement);
  const v = (/** @type {string} */ nome) => css.getPropertyValue(nome).trim();
  return { preenchimento: v('--zona-preenchimento'), borda: v('--zona-borda') };
}

/**
 * @returns {import('./desenho-setas.js').CoresSetas}
 */
function lerCoresSetas() {
  const css = getComputedStyle(document.documentElement);
  const v = (/** @type {string} */ nome) => css.getPropertyValue(nome).trim();
  return { seta: v('--seta-cor'), selecao: v('--seta-selecao'), fantasma: v('--seta-fantasma') };
}

/** @returns {'claro' | 'escuro' | null} */
function temaSalvo() {
  try {
    const t = localStorage.getItem(CHAVE_TEMA);
    return t === 'claro' || t === 'escuro' ? t : null;
  } catch {
    return null;
  }
}

/** @param {string} tema */
function salvarTema(tema) {
  try {
    localStorage.setItem(CHAVE_TEMA, tema);
  } catch {
    // Sem armazenamento (janela privada, bloqueio): o tema vale só nesta sessão.
  }
}

/** @returns {'claro' | 'escuro'} tema efetivo, preferência do sistema se nada foi escolhido */
function temaEfetivo() {
  const escolhido = document.documentElement.dataset.tema;
  if (escolhido === 'claro' || escolhido === 'escuro') return escolhido;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro';
}

export function iniciar() {
  const area = porId('campo-area');
  const canvas = /** @type {HTMLCanvasElement} */ (porId('campo'));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível neste navegador');

  /** Estado do editor (formação, fase, seleção e arrasto); só `editor.js` o altera. */
  let editor = criarEditor();
  /** Estado do modo "setas de passe" (arrasto da seta e seta selecionada); só `passes.js` o altera. */
  let setas = criarSetas();

  const redesenhar = () => {
    const caixa = area.getBoundingClientRect();
    if (caixa.width < 1 || caixa.height < 1) return;
    const vista = criarVista({
      largura: caixa.width,
      altura: caixa.height,
      dpr: window.devicePixelRatio || 1,
    });
    if (canvas.width !== vista.larguraDispositivo) canvas.width = vista.larguraDispositivo;
    if (canvas.height !== vista.alturaDispositivo) canvas.height = vista.alturaDispositivo;
    vistaAtual = vista;
    desenharCampo(ctx, vista, lerCores());
    const zona = zonaDoJogador(editor.esquema, editor.fase, editor.selecionado);
    if (zona) desenharZona(ctx, vista, zona, lerCoresZona());
    const coresSetas = lerCoresSetas();
    desenharSetas(ctx, vista, editor.esquema, editor.fase, coresSetas, { selecionada: setas.selecionada });
    const emArrasto = setaEmArrasto(setas, editor, vista);
    if (emArrasto) desenharSetaEmArrasto(ctx, vista, emArrasto, coresSetas);
    desenharJogadores(ctx, vista, jogadoresNaFase(editor.esquema, editor.fase), lerCoresJogadores(), {
      selecionado: editor.selecionado,
      arrastando: editor.arrasto !== null,
    });
  };

  // Painel do jogador selecionado: toda edição vira um esquema novo no editor.
  const formulario = porId('painel-form');
  const aviso = porId('painel-vazio');
  const painelJogador = criarPainel(formulario, {
    aoEditar: (edicao) => aplicar(editarEsquema(editor, edicao)),
    adversario: pressaoAlta442(),
  });
  const atualizarPainel = () => {
    painelJogador.atualizar(editor);
    aviso.hidden = editor.selecionado !== null;
  };

  const botaoPasses = /** @type {HTMLButtonElement} */ (porId('modo-passes'));
  const botaoRemover = /** @type {HTMLButtonElement} */ (porId('passe-remover'));
  const atualizarBotoesPasses = () => {
    botaoPasses.setAttribute('aria-pressed', String(setas.ativo));
    botaoRemover.disabled = setas.selecionada === null;
    canvas.classList.toggle('modo-passes', setas.ativo);
  };

  /**
   * Aplica um editor novo e/ou um estado de setas novo e redesenha uma vez.
   * @param {EstadoEditor} novo
   * @param {import('./passes.js').EstadoSetas} [novasSetas]
   */
  const aplicar = (novo, novasSetas = setas) => {
    const sincronizadas = sincronizar(novasSetas, novo.esquema);
    if (novo === editor && sincronizadas === setas) return;
    editor = novo;
    setas = sincronizadas;
    atualizarPainel();
    atualizarBotoesPasses();
    redesenhar();
  };
  /** @param {{ setas: import('./passes.js').EstadoSetas, editor: EstadoEditor }} r */
  const aplicarResultado = (r) => aplicar(r.editor, r.setas);

  botaoPasses.addEventListener('click', () => {
    aplicar(editor, definirModo(setas, !setas.ativo));
    canvas.classList.remove('arrastando', 'sobre-seta');
  });
  botaoRemover.addEventListener('click', () => aplicarResultado(removerSelecionada(setas, editor)));
  document.addEventListener('keydown', (ev) => {
    const alvo = /** @type {Element | null} */ (ev.target);
    if (alvo && ['INPUT', 'SELECT', 'TEXTAREA'].includes(alvo.tagName)) return;
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && setas.selecionada) {
      ev.preventDefault();
      aplicarResultado(removerSelecionada(setas, editor));
    } else if (ev.key === 'Escape' && setas.origem !== null) {
      aplicar(editor, cancelarSeta(setas));
    }
  });

  // Formação: troca o esquema da casa.
  const seletorEsquema = /** @type {HTMLSelectElement} */ (porId('esquema-escolha'));
  seletorEsquema.replaceChildren(
    ...FORMACOES.map((f) => {
      const o = document.createElement('option');
      o.value = f;
      o.textContent = f;
      return o;
    }),
  );
  seletorEsquema.value = editor.esquema.formacao;
  seletorEsquema.addEventListener('change', () => aplicar(trocarFormacao(editor, seletorEsquema.value)));

  // Fase: Ataque, Defesa ou Transição (cada uma é uma foto do esquema).
  const botoesFase = new Map(FASES.map((f) => [f, /** @type {HTMLButtonElement} */ (porId(`fase-${f}`))]));
  const marcarFase = () => {
    for (const [f, b] of botoesFase) {
      const ativa = f === editor.fase;
      b.classList.toggle('ativo', ativa);
      b.setAttribute('aria-pressed', String(ativa));
    }
  };
  for (const [f, b] of botoesFase) {
    b.addEventListener('click', () => {
      aplicar(trocarFase(editor, f));
      marcarFase();
    });
  }
  marcarFase();

  // Arrastar jogadores no campo (mouse, toque e caneta pelo mesmo evento).
  /** @param {PointerEvent} ev */
  const pontoDoEvento = (ev) => {
    const caixa = canvas.getBoundingClientRect();
    return { x: ev.clientX - caixa.left, y: ev.clientY - caixa.top };
  };
  canvas.addEventListener('pointerdown', (ev) => {
    if (!vistaAtual || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    if (setas.ativo) {
      const r = apertarSeta(setas, editor, vistaAtual, pontoDoEvento(ev));
      if (r.setas.origem !== null) {
        canvas.setPointerCapture(ev.pointerId);
        ev.preventDefault();
      }
      aplicarResultado(r);
      return;
    }
    const novo = apertar(editor, vistaAtual, pontoDoEvento(ev));
    if (novo.arrasto) {
      canvas.setPointerCapture(ev.pointerId);
      canvas.classList.add('arrastando');
      ev.preventDefault();
    }
    aplicar(novo);
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (!vistaAtual) return;
    const p = pontoDoEvento(ev);
    if (setas.ativo) {
      aplicar(editor, moverSeta(setas, p));
      if (setas.origem === null) {
        const sobreJogador = acharJogador(editor.esquema, editor.fase, vistaAtual, p) !== null;
        canvas.classList.toggle('sobre-jogador', sobreJogador);
        canvas.classList.toggle('sobre-seta', !sobreJogador && acharSeta(editor.esquema, editor.fase, vistaAtual, p) !== null);
      }
    } else if (editor.arrasto) {
      aplicar(mover(editor, vistaAtual, p));
    } else {
      const sobre = acharJogador(editor.esquema, editor.fase, vistaAtual, p) !== null;
      canvas.classList.toggle('sobre-jogador', sobre);
    }
  });
  const terminarArrasto = () => {
    canvas.classList.remove('arrastando');
    aplicar(soltar(editor));
  };
  canvas.addEventListener('pointerup', (ev) => {
    if (setas.ativo && vistaAtual) {
      aplicarResultado(soltarSeta(setas, editor, vistaAtual, pontoDoEvento(ev)));
    } else {
      terminarArrasto();
    }
  });
  canvas.addEventListener('pointercancel', () => {
    if (setas.ativo) aplicar(editor, cancelarSeta(setas));
    else terminarArrasto();
  });
  // Botão direito sobre uma seta a remove (só no modo setas).
  canvas.addEventListener('contextmenu', (ev) => {
    if (!setas.ativo || !vistaAtual) return;
    ev.preventDefault();
    aplicarResultado(removerNoPonto(setas, editor, vistaAtual, pontoDoEvento(ev)));
  });

  atualizarPainel();
  atualizarBotoesPasses();

  // Tema: escolha salva > preferência do sistema.
  const inicial = temaSalvo();
  if (inicial) document.documentElement.dataset.tema = inicial;

  const botaoTema = /** @type {HTMLButtonElement} */ (porId('tema-alternar'));
  const atualizarBotaoTema = () => {
    const efetivo = temaEfetivo();
    const proximo = efetivo === 'escuro' ? 'claro' : 'escuro';
    botaoTema.textContent = efetivo === 'escuro' ? 'Tema escuro' : 'Tema claro';
    botaoTema.setAttribute('aria-label', `Trocar para o tema ${proximo}`);
    botaoTema.setAttribute('aria-pressed', String(efetivo === 'escuro'));
  };
  botaoTema.addEventListener('click', () => {
    const proximo = TEMAS[temaEfetivo() === 'escuro' ? 0 : 1];
    document.documentElement.dataset.tema = proximo;
    salvarTema(proximo);
    atualizarBotaoTema();
    redesenhar();
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    atualizarBotaoTema();
    redesenhar();
  });
  atualizarBotaoTema();

  // Gaveta do painel (só aparece abaixo de 700 px, ver estilo.css).
  const painel = porId('painel');
  const botaoGaveta = /** @type {HTMLButtonElement} */ (porId('gaveta-alternar'));
  botaoGaveta.addEventListener('click', () => {
    const aberta = painel.classList.toggle('aberta');
    botaoGaveta.setAttribute('aria-expanded', String(aberta));
  });

  // Redimensionar a janela, a área ou a densidade de pixels (zoom, trocar de monitor).
  new ResizeObserver(redesenhar).observe(area);
  window.addEventListener('resize', redesenhar);
  redesenhar();
}

if (typeof document !== 'undefined') iniciar();
