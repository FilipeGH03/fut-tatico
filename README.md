# Futebol Tático

Prancheta tática com simulação de futebol em 2D. HTML + CSS + JavaScript puro (ES modules), sem build e sem dependências.

## Servir a página

```
python -m http.server 8000
```

Abra http://localhost:8000.

Na Cloudflare (Workers & Pages ligado ao GitHub), não há build: o deploy é `npx wrangler deploy`, que publica a raiz como site estático pelo `wrangler.jsonc`. O `.assetsignore` deixa de fora testes, ferramentas e arquivos do repositório.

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

## Defesa atrás da linha da bola

Na fase `defesa` (depois dos 3 s de transição), o alvo de cada jogador de linha fica entre a bola e o próprio gol, a pelo menos 2 m da bola rumo ao gol (D31; `alvosDoTime` aplica `alvoAtrasDaBola`, em metros, e quem decide se o jogador recua é o predicado único `recuaAtrasDaBola`, tudo em `src/sim/ia/posicionamento.js`); vale também para a marcação por zona e a cobertura, que a simulação passa pelo mesmo predicado. Ficam isentos quem pressiona o portador, o marcador individual e até N jogadores de saída (`jogadoresDeSaida`, calculado uma vez por time e passado de fora a `alvosDoTime`), os atacantes e depois as pontas mais adiantados na foto de defesa, com N = min(round(3·s), atacantes + pontas) e s = ((1 − compactação) + altura da linha)/2. O teto da linha defensiva (D16) continua valendo. O recuo nunca leva o alvo a menos de 5,5 m da própria linha de fundo (linha da pequena área), e a regra só vale com a bola rolando (fase de jogo `jogo`): em escanteio, lateral, tiro de meta e saída manda o posicionamento da bola parada (D32).

## Atacantes seguram a linha de impedimento

Com a bola rolando (fase de jogo `jogo`) e o próprio time em ataque, quem está sem a bola não fica em posição de impedimento (D38): o alvo de posicionamento (foto de ataque, linha de passe da B30 ou ataque à área da B39) é levado para 0,5 m antes da linha de impedimento, que é a mais adiantada entre o penúltimo adversário (o goleiro conta), a bola e o meio-campo (`linhaDeImpedimento`, mesmo critério de `estaImpedido` em `src/sim/regras.js`; `alvoAteALinha` aplica a folga `FOLGA_IMPEDIMENTO`). Quem já está além do limite corre para `RECUO_VOLTA` m atrás dele, sem frear (passagem, D12), e volta ao alvo normal ao cruzar a linha (`alvoDeVolta`). Ficam de fora o portador, o goleiro, o alvo no próprio campo e a cobrança de lateral, escanteio e tiro de meta (sem impedimento até o primeiro toque, B4). A corrida para quebrar a linha no momento do passe fica fora desta regra (D39, ver adiante). A simulação aplica a regra em `decidirAlvos`, depois de escolher o alvo entre ataque à área, linha de passe e posicionamento.

## Corrida para quebrar a linha de impedimento

Com a bola rolando e o próprio time com a posse, no máximo um atacante (função `atacante` ou `ponta`) em condição e a até 3 m da linha de impedimento corre para trás dela (D39; `ia/quebra-linha.js`, `atualizarCorrida` em `simulacao.js`). A corrida só começa quando o portador (jogador de linha, inclusive no toque curto da D41) está no campo de ataque, de frente (a velocidade dele não aponta para o próprio gol; parado vale), sem adversário a menos de 3 m e com linha de passe livre (nenhum adversário a menos de 2 m) para o ponto adiante do corredor (`escolherCorredor`). Falta espaço, e ninguém corre, se a linha já está a menos de 4 m da faixa de 18 m do gol (o destino nunca fica dentro da área, onde o goleiro sai e fica com a bola). O destino é 10 m atrás da linha, em diagonal rumo ao centro do campo (até 6 m de desvio; `destinoDaCorrida`).

O estado da corrida (quem corre, quem a motivou e desde quando) fica na simulação, como a memória de fases. Enquanto dura, o corredor vai ao destino sem frear (passagem, D12) e o limite da D38 não o puxa de volta. Ela acaba em 1,5 s sem passe, quando o corredor fica impedido (`estaImpedido` com a bola onde está o portador), quando quem leva a bola muda (passe, chute, perda) ou quando a bola para de rolar; então ele volta para a linha pela D38. O impedimento continua apitado no instante do passe (B4): `pontuarPasses` não considera quem já está impedido.

O portador pontua o passe em profundidade com antecipação própria (`ANTECIPACAO_PROFUNDIDADE`, 2 s, contra 1 s do passe comum): a mira (`miraEmProfundidade`, `com-bola.js`) é o ponto que o corredor alcança, correndo para o destino, quando a bola chegar (a conta do tempo da bola se repete 3 vezes, porque a mira depende dele). Só a mira muda; a pontuação do passe segue a mesma (`BONUS_PROFUNDIDADE` fica em 0) e o passe em profundidade concorre com os demais.

Na prova de 12 seeds × 300 s (4-3-3 × 4-4-2, `test/fixtures/quebra-linha.js`): passes recebidos atrás da linha defensiva adversária (domínio mais adiantado que o penúltimo adversário) de 1 para 5; passes com a mira atrás dela no toque de 9 para 19; impedimentos apitados 0 → 0; finalizações 17 → 25.

## Progressão do time

`time.progressao` (0 a 1, D40; ausente vale 0) diz quanto o time arrisca para frente mesmo quando não é a melhor opção. Tudo fica em `ia/progressao.js` e é proporcional a ela; com 0 nada muda (a partida da seed 42, 4-3-3 × 4-4-2, 300 s, sai idêntica à de antes). Com a progressão `p`: o passe que ganha terreno ganha até `1,6·p` pontos (`bonusPasse`, proporcional ao avanço até 30 m, em `pontuarPasses`); o passo da condução que avança ganha até `1·p` ponto (`bonusConducao`, em `avaliarConducao`); quem está sem a bola no ataque tem o alvo de posicionamento adiantado até `8·p` m (`alvoAdiantado`, só o alvo base, sem o da linha de passe nem o do ataque à área), e depois disso a linha de impedimento da D38 limita como sempre; a corrida da D39 parte de até `3 + 3·p` m da linha e com o portador a pelo menos `3 − p` m de qualquer adversário (`escolherCorredor`); e o teto de posse do jogador de linha (D44, `tetoDePosse`) vai de 6 s com 0 a 12 s com 1, linear. Na prova de 12 seeds × 300 s (`test/fixtures/progressao.js`, casa com 1 contra casa com 0): passes para frente (a mira ganha 3 m ou mais de x) de 39,9% para 59,6% dos passes, ganho médio de x por passe de 1,39 para 6,64 m, impedimentos apitados 0 → 0, finalizações 14 → 28.

## Condução em velocidade

Com campo livre à frente (nenhum adversário a menos de 5 m do caminho, do jogador ao alvo da condução e dele até onde retomará a bola), o jogador de linha que conduz não leva a bola colada, devagar: dá um toque rasteiro que a põe de 2 a 4 m à frente dele (o afastamento máximo entre os dois enquanto ela rola, sorteado com a seed), corre até ela sem frear e a domina de novo, repetindo enquanto houver espaço (D41; `ia/conducao-rapida.js`, `tocarAdiante` em `simulacao.js`). A velocidade do toque sai de um ensaio com a mesma física da bola e do steering sem frenagem (`ensaiarToque`, achada por bissecção em `velocidadeDoToque`), e a direção é a do alvo puxada para a direção em que ele já corre. Com adversário perto, ou se a retomada ficaria a menos de 2 m das linhas, ele conduz colada como antes (e com o campo livre mas sem toque corre sem frear rumo ao alvo).

Durante o toque `bola.dono` é `null`, mas a posse segue com o time (`posse`, e o jogador segue em `com_bola`), nada vira evento (nem `passe`, nem `recuperacao`) e a IA não decide: o jogador corre à bola, os companheiros seguem abrindo linha de passe, e o adversário que chega antes a ganha pelas regras normais de disputa. Retomar a própria bola (`retomarToque`) não é domínio novo: o relógio da posse (`inicioPosse`) e o critério de avanço da B38 seguem contando desde o primeiro domínio (D44). A bola do toque freia nas linhas (`conterComBola`, como o portador na B23) e, se o jogador for barrado e não a alcançar no tempo previsto mais 1 s, ela vira disputa comum. Na prova de 12 seeds × 300 s a velocidade média do portador conduzindo com campo livre foi de 50% para 74% da velocidade máxima, com as perdas na condução de 59 para 52.

## Escanteio

Da marcação até a cobrança, cada jogador do time que cobra vai para o lugar da sua marca `escanteio` (D27; sem o campo, o padrão pela função): `area` se espalha na grande área (primeiro pau, segundo pau, marca do pênalti, pequena área e outros pontos, a 4 m ou mais uns dos outros), `entrada` na meia-lua e `fica` guarda o contra-ataque, fora da área. O time que defende marca por zona na própria grande área com todos os jogadores de linha, menos até 2 atacantes que ficam perto do meio-campo. Os lugares de cada grupo são casados com os jogadores pela ordem em y, para ninguém cruzar o caminho do outro (`src/sim/ia/escanteio.js`). Como o caminho é reto, quem tem alguém na frente contorna pela direita (ou pela esquerda, se a direita estiver ocupada) e quem fica travado, sem chegar 0,5 m mais perto em 1 s, dá voltas cada vez maiores e, se ainda assim não chegar, vai direto ao lugar. A bola espera parada de 1 s até 25 s: sai quando todos chegaram (no fim do prazo, quem faltar vai para o lugar). A cobrança é um cruzamento alto (25°) para o lugar do companheiro `area` mais livre (sem nenhum, o `entrada` mais livre), com a queda pretendida entre 7 m e 13 m da linha de fundo; vira um evento `passe`.

## Escanteio sai do jogo

O escanteio não depende só de a bola sair por acaso: o jogo o gera de três jeitos (D35), cada um com a sua função pura e o seu teste em `test/sim/escanteio-fontes.test.js`.

- **Goleiro espalma** (`espalmarChute`, `src/sim/ia/goleiro.js`): chute forte (15 m/s ou mais em relação ao goleiro) ao alcance dele que ele não segura é espalmado com chance de 60%. Em 60% das espalmadas a bola vai para a linha de fundo, cruzando-a fora das traves (nunca vira gol); no resto, sai para o lado e continua em jogo. O goleiro toca na bola: o chute fecha como `defesa` e a bola que sai pelo fundo é escanteio de quem chutou.
- **Ataque cruza mais na área** (`atacarAreaPeloLado`, `src/sim/ia/ataque-area.js`, e `pontuarPasses`, `src/sim/ia/com-bola.js`): com o portador aberto no último terço (x ≥ 70 m, a 14 m ou mais do meio em y), até 2 companheiros de ataque (atacante, ponta ou meia, fora da linha defensiva) vão para a grande área adversária (marca do pênalti e segundo pau). O cruzamento ganha 0,35 ponto e o risco de interceptação pesa 0,5 em vez de 1,2 (a área é sempre disputada).
- **Defensor corta o cruzamento** (`cortarCruzamento`, `src/sim/ia/corte.js`): com um cruzamento em jogo, o jogador de linha do time que defende, dentro da própria grande área, a até 1,5 m da bola e com ela a até 3 m de altura, tenta cortar (45% com `desarme` 0,5, ±0,4 por ponto de `desarme`). Cortou: o passe fecha como `interceptado` e, em 50% dos cortes, a bola vai para a linha de fundo fora das traves (escanteio do atacante); senão é afastada para dentro do campo.

Em 12 seeds × 600 s (4-3-3 × 4-4-2) o jogo passou de 3 para 13 escanteios (8 de espalmada, 3 de corte, 2 de outros jeitos) e de 12 para 42 cruzamentos; os gols foram de 8 para 17 nessas seeds e de 34 para 21 nas seeds 13 a 36 (sem disparar).

## Regras

- `src/nucleo`, `src/sim` e `src/analise` não usam DOM nem `localStorage`.
- Toda aleatoriedade passa por `src/nucleo/aleatorio.js` (proibido `Math.random`, `Date.now`, `performance.now` em `src/sim` e `src/analise`).
- Cada arquivo de `src/` começa com `// @ts-check` e usa JSDoc.
