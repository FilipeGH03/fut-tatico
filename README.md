# Futebol Tático

Prancheta tática com simulação de futebol em 2D. HTML + CSS + JavaScript puro (ES modules), sem build e sem dependências.

## Servir a página

```
python -m http.server 8000
```

Abra http://localhost:8000.

## Testar

Requer Node 22 ou superior.

```
node --test
```

Um arquivo só: `node --test test/nucleo/aleatorio.test.js`.

## Estrutura

- `src/nucleo/`: gerador com seed, constantes do campo e da física, esquema tático, cinemática, utilitários numéricos (`util.js`: `limitar`, `limitar01`) (sem DOM).
- `src/sim/`: simulação (bola, jogadores, regras, IA).
- `src/analise/`: análises sobre a simulação.
- `src/ui/`: interface (Canvas 2D).
- `test/<area>/*.test.js`: testes; `test/fixtures/`: dados de teste.
- `tools/simular.js`: roda uma partida sem tela.

## Regras

- `src/nucleo`, `src/sim` e `src/analise` não usam DOM nem `localStorage`.
- Toda aleatoriedade passa por `src/nucleo/aleatorio.js` (proibido `Math.random`, `Date.now`, `performance.now` em `src/sim` e `src/analise`).
- Cada arquivo de `src/` começa com `// @ts-check` e usa JSDoc.
