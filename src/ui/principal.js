// @ts-check

import { criarVista } from './escala.js';
import { desenharCampo } from './desenho-campo.js';

/**
 * Ponto de entrada da página: monta o canvas do campo (hiDPI, redimensionável),
 * o tema claro/escuro e a gaveta do painel no celular. Não tem regra de jogo.
 */

/** @typedef {import('./escala.js').Vista} Vista */
/** @typedef {import('./desenho-campo.js').CoresCampo} CoresCampo */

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
  };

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
