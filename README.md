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

## Saída de bola

A partida começa em fase `saida`: bola parada no centro, com o jogador de linha da casa mais perto do centro como cobrador, durante 1 s. O primeiro toque é sempre um passe (mesmo sem nenhum passe pontuado, ele passa ao companheiro mais próximo atrás da bola). Depois de um gol vale o mesmo, e cobra o time que sofreu o gol. Até o primeiro toque (pausa do gol, pausa da saída e o instante do passe), todos ficam no próprio campo e os adversários de quem cobra ficam fora do círculo central (9,15 m da bola): o alvo de cada jogador é recolocado (`restringirNaSaida`, `src/sim/regras.js`) e o corpo também, se algo o tirou do lugar.

## Escanteio

Da marcação até a cobrança, cada jogador do time que cobra vai para o lugar da sua marca `escanteio` (D27; sem o campo, o padrão pela função): `area` se espalha na grande área (primeiro pau, segundo pau, marca do pênalti, pequena área e outros pontos, a 4 m ou mais uns dos outros), `entrada` na meia-lua e `fica` guarda o contra-ataque, fora da área. O time que defende marca por zona na própria grande área com todos os jogadores de linha, menos até 2 atacantes que ficam perto do meio-campo. Os lugares de cada grupo são casados com os jogadores pela ordem em y, para ninguém cruzar o caminho do outro (`src/sim/ia/escanteio.js`). Como o caminho é reto, quem tem alguém na frente contorna pela direita (ou pela esquerda, se a direita estiver ocupada) e quem fica travado, sem chegar 0,5 m mais perto em 1 s, dá voltas cada vez maiores e, se ainda assim não chegar, vai direto ao lugar. A bola espera parada de 1 s até 25 s: sai quando todos chegaram (no fim do prazo, quem faltar vai para o lugar). A cobrança é um cruzamento alto (25°) para o lugar do companheiro `area` mais livre (sem nenhum, o `entrada` mais livre), com a queda pretendida entre 7 m e 13 m da linha de fundo; vira um evento `passe`.

## Regras

- `src/nucleo`, `src/sim` e `src/analise` não usam DOM nem `localStorage`.
- Toda aleatoriedade passa por `src/nucleo/aleatorio.js` (proibido `Math.random`, `Date.now`, `performance.now` em `src/sim` e `src/analise`).
- Cada arquivo de `src/` começa com `// @ts-check` e usa JSDoc.
