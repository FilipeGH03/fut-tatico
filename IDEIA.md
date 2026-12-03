# Prancheta Tática com Simulação de Futebol

Documento de ideia, referências e especificação, para ler e ajustar antes de começar a implementação.

---

## 1. Ideia

Um jogo de navegador em que **você é o treinador**. Você monta o esquema do seu time (formação, posicionamento, coberturas, marcação e rede de passes) e aperta **Play**. A partir daí, os dois times jogam sozinhos, seguindo as regras definidas, com física simples de bola e de jogadores.

Depois da simulação você vê o que funcionou e o que falhou: por onde a bola passou, quem ficou livre, onde a marcação abriu buraco.

**Ciclo do jogo:** montar o esquema → simular → analisar → ajustar → simular de novo.

### O que este projeto não é
- Não é um jogo em que você controla um jogador em tempo real. Isso pode virar uma fase futura.
- Não é um Football Manager, então não tem elenco, mercado, temporada nem finanças.
- Não é uma simulação física de laboratório. O objetivo é ter física plausível e legível, não exata.

---

## 2. Fontes e referências

### Simuladores e jogos existentes (inspiração)
| Projeto | O que aproveitar |
|---|---|
| [Google Research Football](https://github.com/google-research/football) ([blog](https://research.google/blog/introducing-google-research-football-a-novel-reinforcement-learning-environment/), [paper](https://arxiv.org/pdf/1907.11180v1.pdf)) | Simulador 3D com física. Serve de referência para a estrutura de "cenários" (Football Academy) e para o loop de simulação. |
| [RoboCup Soccer Simulator – rcssserver](https://www.github.com/rcsoccersim/rcssserver) | Modelo 2D clássico: jogadores com stamina, velocidade máxima, raio de chute e ruído. Os parâmetros do servidor são uma boa referência de números. |
| [RobocupGym](https://arxiv.org/html/2407.14516v1) | Versão 3D, com foco em controle contínuo. |
| [MuJoCo](https://deepmind.google/blog/open-sourcing-mujoco/) / DeepMind Soccer (`dm_control`) | Física de corpos. É complexa demais para este projeto e fica só como referência. |
| Unity ML-Agents, exemplo *SoccerTwos* | Exemplo simples de IA de posicionamento em 2v2. |

### Física da bola
| Fonte | Uso |
|---|---|
| [Spinning ball – Théo Palagi](https://theoplg.github.io/projects/spinning-ball-spiral) | Gravidade, arrasto e Magnus integrados com RK4. É a base para chutes com efeito. |
| [Bend It like Magnus – College of Wooster](https://physics.wooster.edu/wp-content/uploads/2021/08/Junior-IS-Thesis-Web_2011_Ahmad.pdf) | Coeficientes e um caso real (a falta do Roberto Carlos). |
| [Wolfram – Free Kick](https://reference.wolfram.com/system-modeler/libraries/EducationExamples/EducationExamples.Physics.FreeKick.FreeKickScenario.html) | Equações de arrasto e Magnus (baseadas em *Physics for Game Programmers*, Grant Palmer, 2005). |
| [MagnusFX – Grinnell](https://softarchitech.cs.grinnell.edu/?p=738) | Exemplo de como deixar o efeito visual e ajustável pelo usuário. |

### Análise tática (para os mapas de cobertura e de passes)
Estas referências vêm do meu conhecimento prévio, não da pesquisa web, então vale confirmar os links:
- **Pitch Control**: W. Spearman, *Beyond Expected Goals* (2018). Calcula qual time "domina" cada ponto do campo a partir de tempo de chegada. É a base para mostrar zonas de cobertura.
- **Wide Open Spaces**: J. Fernández & L. Bornn (2018). Trata do valor do espaço e é útil para avaliar o posicionamento.
- **Friends of Tracking** / repositório *LaurieOnTracking* (Laurie Shaw, GitHub): implementação em Python do pitch control. Serve de referência de código.
- **Redes de passe**: grafo com jogadores como nós e passes como arestas, em que a espessura da aresta é a frequência. É o padrão usado em análise de desempenho.

---

## 3. Escopo da primeira versão (MVP)

### 3.1 Editor tático
- Campo 2D visto de cima, na proporção 105 × 68 m.
- Escolha de **formação-base** (4-4-2, 4-3-3, 3-5-2, 4-2-3-1), com os 11 jogadores podendo ser **arrastados** livremente depois.
- **Três "fotos" de posicionamento** por jogador:
  1. **Com a bola** (fase ofensiva)
  2. **Sem a bola** (fase defensiva)
  3. **Transição** (logo após perder ou recuperar a bola)
- Por jogador, também se define:
  - **Função**: goleiro, zagueiro, lateral, volante, meia, ponta ou atacante.
  - **Marcação**: por zona, que tem um raio de responsabilidade desenhado no campo, ou individual, onde ele segue um adversário específico.
  - **Cobertura**: qual companheiro ele cobre quando esse sai para pressionar.
  - **Linhas de passe preferidas**: setas desenhadas para os companheiros, com peso de 1 a 3.
  - **Comportamento com bola**: prefere passe curto, lançamento, condução ou chute.
- **Parâmetros do time**: altura da linha defensiva, compactação (distância entre linhas), largura, intensidade de pressão e quantidade de jogadores que sobem.
- Os esquemas podem ser salvos e carregados como JSON, com opção de exportar e importar texto.

### 3.2 Adversário
- Vem com 3 esquemas prontos: um time retrancado (5-4-1 baixo), um de posse (4-3-3) e um de pressão alta (4-4-2).
- Também dá para montar o esquema do adversário no mesmo editor.

### 3.3 Simulação
- Botões de Play, Pausa, velocidade (0,5× / 1× / 2× / 4×) e Reiniciar.
- **Cenários** de início (ideia do Football Academy):
  - Saída de bola do goleiro
  - Ataque posicional no meio-campo
  - Contra-ataque 3v2
  - Defesa contra a pressão alta
  - Partida corrida (tempo configurável, por exemplo 5 minutos simulados)
- Uma **seed** fixa permite repetir exatamente a mesma jogada depois de ajustar o esquema.

### 3.4 Análise (após a simulação ou durante a pausa)
- **Rede de passes**: nós na posição média de cada jogador, com arestas mais grossas para pares que trocaram mais passes.
- **Mapa de cobertura (pitch control)**: um heatmap mostra qual time chega primeiro a cada ponto do campo.
- **Buracos na marcação**: mostra adversários sem marcador a menos de X metros.
- **Linhas de passe livres e bloqueadas** no instante pausado.
- **Estatísticas**: posse, passes certos/errados, finalizações, recuperações e distância percorrida.
- **Replay** com uma linha do tempo navegável.

---

## 4. Especificação técnica

### 4.1 Plataforma e arquitetura
- **HTML + JavaScript puro**, em uma página só, desenhada em **Canvas 2D**, sem build e sem servidor.
- Publicada como artifact com link compartilhável. Os esquemas ficam salvos no navegador (localStorage), e exportar/importar JSON serve para compartilhar.
- Módulos:
  - `fisica` – bola e movimento dos jogadores
  - `ia` – decisão de cada jogador (posicionamento, marcação, passe)
  - `tatica` – modelo de dados do esquema
  - `editor` – interação de arrastar, desenhar setas e configurar
  - `analise` – pitch control, rede de passes, estatísticas
  - `render` – desenho do campo, jogadores, bola e overlays
- **Loop**: física com passo fixo de **60 Hz** (dt = 1/60 s) e decisões da IA a **10 Hz**, para ficar mais leve e menos "nervoso".

### 4.2 Física da bola
Modelo 2,5D: posição (x, y) no campo e altura z.

| Grandeza | Valor inicial |
|---|---|
| Massa | 0,43 kg |
| Raio | 0,11 m |
| Densidade do ar ρ | 1,2 kg/m³ |
| Área frontal A | 0,038 m² |
| Coef. de arrasto Cd | 0,25 |
| Coef. de sustentação (Magnus) CL | 0,2 a 0,3, proporcional ao giro |
| Desaceleração de rolagem na grama | ~1,0 m/s² (ajustável) |
| Coef. de restituição no quique | 0,6 |
| Gravidade | 9,81 m/s² |

- **No ar**: gravidade + arrasto `Fd = ½·ρ·Cd·A·v²` (contrário à velocidade) + Magnus `Fm = ½·ρ·CL·A·v²` (perpendicular, conforme o giro).
- **Rolando**: desaceleração constante de atrito mais um arrasto leve.
- **Integração**: semi-implícita de Euler a 60 Hz, que basta para jogo. RK4 fica como opção se as curvas ficarem instáveis.

| Tipo de toque | Velocidade inicial | Ângulo vertical |
|---|---|---|
| Passe curto rasteiro | 8–14 m/s | 0° |
| Passe longo / lançamento | 18–25 m/s | 20–35° |
| Cruzamento | 18–24 m/s | 15–25° + giro |
| Chute | 22–32 m/s | 0–15° |

- **Erro de execução**: um desvio aleatório de direção e força, que cresce com a pressão do marcador e com a distância.

### 4.3 Física dos jogadores
| Grandeza | Valor inicial |
|---|---|
| Velocidade máxima (sprint) | 8–9 m/s, varia por jogador |
| Velocidade de trote | 4 m/s |
| Aceleração | 3–4 m/s² |
| Raio de controle da bola | 0,8 m |
| Raio de disputa / desarme | 1,2 m |
| Raio do corpo (colisão) | 0,4 m |

- Movimento com **steering** (seek/arrive): o jogador acelera até o alvo e freia ao chegar.
- Há uma colisão simples entre jogadores, para ninguém atravessar ninguém.
- **Stamina** fica fora do MVP.

### 4.4 IA dos jogadores
Cada jogador tem uma máquina de estados simples:

```
SEM_BOLA_TIME_ATACANDO → busca posição ofensiva + abre linha de passe
SEM_BOLA_TIME_DEFENDENDO → busca posição defensiva / marca / cobre
COM_BOLA → decide: passar | conduzir | chutar
DISPUTANDO → vai na bola (só o mais próximo de cada time)
TRANSICAO → caminha para a posição de transição por N segundos
```

**Posição-alvo** = posição da "foto" da fase atual + deslocamento conforme a bola:
- Todo o bloco desliza em direção à bola, em x e y, com um fator de compactação.
- A linha defensiva respeita a altura configurada e a regra de impedimento.
- O resultado é limitado à zona de responsabilidade do jogador.

**Marcação**:
- *Zona*: se um adversário entra no raio do jogador, ele se posiciona entre o adversário e o gol.
- *Individual*: ele segue o adversário designado, a ~1,5 m, pelo lado do gol.
- *Cobertura*: quando um companheiro sai para pressionar, o jogador designado ocupa a vaga dele.

**Pressão**: o jogador mais próximo da bola pressiona, e o segundo mais próximo só entra se a intensidade estiver alta.

**Escolha do passe**: para cada companheiro, calcula-se uma pontuação

```
score = peso_da_seta_definida_pelo_técnico
      + progressão (quanto avança em direção ao gol)
      − risco (adversários perto da linha de passe / tempo de interceptação)
      − distância excessiva
```

- O jogador passa se a melhor pontuação superar um limiar. Se não superar, conduz para o espaço livre (avançando e se afastando do adversário mais próximo, com as direções avaliadas até 12 m; o jogador de linha já segue nessa direção enquanto olha o jogo, nos primeiros 0,3 s com a bola), com duas exceções em que passa mesmo abaixo do limiar: canto sem saída (parado e a condução não leva a lugar nenhum) e parado há 1,5 s sem progresso. Perto da área, com ângulo, ele chuta.
- O **risco de interceptação** vem da mesma conta do pitch control: tempo do adversário até a linha × tempo da bola.

### 4.5 Regras do jogo (simplificadas)
- Lateral, escanteio e tiro de meta, com reposição automática simples.
- Gol.
- Impedimento só na linha de passe, verificado no momento do passe.
- Faltas, cartões e substituições ficam fora do MVP.

### 4.6 Modelo de dados do esquema (JSON)
```json
{
  "nome": "4-3-3 posse",
  "time": {
    "alturaLinha": 0.55,
    "compactacao": 0.7,
    "largura": 0.8,
    "pressao": 0.6
  },
  "jogadores": [
    {
      "id": 7,
      "nome": "Ponta D",
      "funcao": "ponta",
      "velMax": 8.8,
      "posicoes": {
        "ataque":    { "x": 0.82, "y": 0.12 },
        "defesa":    { "x": 0.55, "y": 0.18 },
        "transicao": { "x": 0.65, "y": 0.15 }
      },
      "marcacao": { "tipo": "zona", "raio": 12 },
      "cobre": 2,
      "passes": [ { "para": 9, "peso": 3 }, { "para": 8, "peso": 2 } ],
      "estilo": { "passeCurto": 0.5, "lancamento": 0.1, "conducao": 0.3, "chute": 0.1 }
    }
  ]
}
```
As coordenadas são normalizadas de 0 a 1, com o time sempre atacando para a direita. O sistema espelha para o adversário.

### 4.7 Interface
```
┌──────────────────────────────────────────────────────────┐
│ [Esquema ▾] [Adversário ▾] [Cenário ▾]  ▶ ⏸ 1× ⟲  [Fase: Ataque|Defesa|Transição] │
├───────────────────────────────────────────┬──────────────┤
│                                           │ Jogador #7   │
│              CAMPO (canvas)               │ função       │
│   arrastar jogadores / desenhar setas     │ marcação     │
│                                           │ cobre        │
│                                           │ passes       │
│                                           │ estilo       │
├───────────────────────────────────────────┴──────────────┤
│ Overlays: [Rede de passes] [Cobertura] [Linhas livres] [Buracos] │ Estatísticas │
└──────────────────────────────────────────────────────────┘
```
- No celular, o painel lateral vira uma gaveta embaixo do campo.
- Os temas claro e escuro usam gramado com faixas e linhas brancas.

---

## 5. Roadmap

| Fase | Entrega |
|---|---|
| **1** | Campo, formações, arrastar jogadores, as três fotos por fase, salvar/carregar |
| **2** | Física da bola e dos jogadores, IA de posicionamento e marcação, simulação com Play |
| **3** | Passes com pontuação, chute, gol, laterais, cenários prontos |
| **4** | Análise: rede de passes, pitch control, buracos, estatísticas, replay |
| **5 (futuro)** | Stamina, atributos por jogador, faltas, controlar um jogador, torneio entre esquemas |

---

## 6. Perguntas em aberto
1. Basta o **2D visto de cima**, ou você quer alguma visão em perspectiva?
2. Os jogadores devem ter **atributos individuais** (velocidade, passe, finalização) desde o início, ou todos iguais no MVP?
3. Prefere controlar a **altura da bola** (passe por cima) já no MVP, ou começar só com passes rasteiros?
4. Os esquemas precisam ser **compartilhados** com outras pessoas pelo link (o que exige armazenamento compartilhado), ou salvar só no seu navegador basta?
5. Algum time ou estilo de jogo específico você quer recriar como primeiro teste?
