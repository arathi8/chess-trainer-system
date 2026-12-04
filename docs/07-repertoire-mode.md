# 07 — Modo "Aprender repertório"

Plano aprovado, status e decisões de implementação da feature, desenvolvida na branch `feat/learn-repertoire` e integrada à `develop` no PR #6 (`e2eb309`). As mudanças posteriores estão em "Depois do merge". Falta o **teste manual completo no navegador** (roteiro em "Verificação ao final").

> Os hashes de commit das fases abaixo são os da branch original, antes do rebase sobre a `develop`; na `develop`, os mesmos commits têm outros hashes (ex.: o `3d79911` virou `372a97c`).

## Status

| Fase | Escopo | Status | Commit |
|---|---|---|---|
| 1 | Backend: catálogo e árvore de teoria | ✅ concluída | `a719b4c` |
| 2 | Frontend: botão na tela inicial, escolha do repertório, cliente de API tipado | ✅ concluída | `49cd306` |
| 3 | Drill no frontend (inclui confirmação ao sair da teoria) | ✅ concluída | `c86cf8e` |
| 4 | LLM: apresentação da abertura e "por que esse lance?" | ✅ concluída | `0eedac7` |
| 5 | Partida contra o Stockfish a partir da posição (playout) | ✅ concluída (adiantada) | `7bcd979` |
| 6 | Documentação final | ✅ concluída | commit de docs seguinte ao `0eedac7` |

## Objetivo e decisões de produto

- **Fonte do repertório:** catálogo Lichess (`backend/resources/openings.tsv`). Repertório próprio via PGN fica para depois.
- **Mecânica:** drill de linhas (o sistema joga as respostas teóricas, o jogador acerta os lances do repertório) e, ao fim da linha, partida contra o Stockfish a partir da posição.
- **Saída da teoria:** quando o jogador faz um lance fora da teoria, o sistema **pergunta primeiro** se o jogador quer sair da teoria. Sim → o lance é mantido e começa a partida contra o Stockfish dali. Não → o lance é desfeito e o sistema orienta como se manter na teoria (dica com destaque da peça; depois, seta com o lance principal).
- **Progresso:** sem persistência no MVP; o estado vale só para a sessão. *Depois:* com login, salvo no perfil (`d353fba`).
- **LLM:** apresenta a abertura antes do treino e explica qualquer lance da linha ("por que esse lance?"). Prompts novos em **português**.
- **Invariantes mantidas:** a teoria define o lance certo, o Stockfish dá os números, a LLM só explica; requisições autossuficientes.

## Arquitetura

O backend entrega a árvore de teoria inteira numa requisição; o drill roda 100% no frontend (validar lance, escolher a resposta do oponente, detectar fim de linha). O backend só volta a ser chamado para LLM, avaliação do Stockfish e a fase de jogo.

```mermaid
stateDiagram-v2
    [*] --> picker: Aprender repertório
    picker --> intro: abertura + cor
    intro --> drill: começar (apresentação da LLM opcional)
    drill --> drill: lance teórico / oponente responde
    drill --> confirmacao: lance fora da teoria
    confirmacao --> drill: Não (desfaz + dica/seta)
    confirmacao --> playout: Sim (mantém o lance)
    drill --> line_complete: fim da linha
    line_complete --> drill: próxima linha / repetir
    line_complete --> playout: jogar a partir daqui
    playout --> summary: fim / encerrar
    summary --> [*]
```

## Fases

### Fase 1 — Backend: catálogo e árvore ✅

Ver [01-features.md F15](01-features.md) e a tabela da API em [02-architecture.md](02-architecture.md). Arquivos: `backend/app/services/repertoire_service.py`, `backend/app/services/openings_service.py` (índice com `lines`), rotas em `chess_trainer_system_server.py`, `backend/tests/test_repertoire.py`.

Diferenças em relação ao plano original: a lógica ficou num módulo próprio (`repertoire_service`) em vez de dentro do `openings_service`; a árvore é `GET /api/repertoire/tree?name=` sem `color` (a cor não muda a árvore, e o frontend decide o lado).

### Fase 2 — Frontend: entrada e escolha ✅

- `LandingPage.tsx`: terceiro botão **Aprender repertório**.
- `App.tsx`: telas `repertoire-picker` e `repertoire` na máquina de estados `screen`; estado `repertoire: RepertoireSelection` (`opening` + `color`). O `RepertoireTrainer` recebe `key` = nome + cor, então trocar a seleção reinicia a sessão.
- `RepertoirePicker.tsx`: busca por nome ou ECO, sem diferenciar acentos (`Grunfeld` acha `Grünfeld`). Famílias se expandem em variantes; durante a busca, as variantes que casam aparecem já abertas. Mostra a prévia do tabuleiro no fim da linha de referência, orientado pela cor, e a escolha de cor com a sugestão marcada. Estilos `.repertoire-*` em `index.css`, com layout de uma coluna abaixo de 780 px.
- `frontend/src/repertoire/api.ts`: cliente tipado (`fetchRepertoireCatalog`, `fetchRepertoireTree`) com tipos espelhando os DTOs do backend; propaga o `detail` dos erros HTTP.
- `RepertoireTrainer.tsx`: **por enquanto só carrega a árvore** e mostra o tabuleiro inicial e um resumo (linhas e lances). A Fase 3 constrói o drill nesta tela.

Diferença em relação ao plano original: o cliente de API ficou em `frontend/src/repertoire/api.ts` (pasta da feature, junto do futuro `drill.ts`), e não em `frontend/src/api/repertoire.ts`, para não criar uma pasta `api/` ao lado do arquivo `api.ts`.

### Fase 3 — Drill ✅

**Como ficou implementado** (commit `c86cf8e`):

- [drill.ts](../frontend/src/repertoire/drill.ts), só com funções puras:
  - `classifyUserMove`, `expectedMoves`, `isUserTurn`, `sideToMove`, `isLineEnd`;
  - `pickOpponentMove(node, key, completed, forcedUci, rng)`: sorteio ponderado por popularidade, só entre filhos com linhas ainda não concluídas na sessão (cobertura), ou o lance forçado ao repetir uma linha;
  - `hintMove`: o lance mais popular entre os que levam a linhas não vistas;
  - `leafKeys`, `countLines`, `isExhausted`, `deepestOpening`, `pathKey` (um nó é identificado pelos UCIs desde a raiz).
- [RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx), fases `drill → line-complete → playout → summary`, layout em 3 colunas reaproveitando as classes do `GameBoard`. A fase `intro` fica para a Fase 4, junto com a apresentação da LLM.
  - **Drill**: o oponente responde após 450 ms. O painel diz quantos lances teóricos existem na posição. "Mostrar dica" e "Mostrar o lance" dão a mesma ajuda que um erro, e contam como não-acerto de primeira.
  - **Fora da teoria**: o lance fica no tabuleiro e um modal mostra os lances teóricos e a avaliação do Stockfish (`/api/engine-analysis`, carregada em paralelo; respostas atrasadas são descartadas por id). **Não** desfaz o lance, registra o erro e mostra a dica (1ª vez: destaque da peça; depois: seta). **Sim** mantém o lance, registra o desvio e vai para `playout`.
  - **Fim de linha**: próxima linha, repetir (o oponente reproduz os mesmos lances) ou jogar a partir dali.
  - **Resumo**: taxa de acertos de primeira, linhas concluídas e diferentes, até 5 posições com mais erros/dicas (com os lances teóricos) e o ponto de saída da teoria.
  - `playout` saiu deste commit como provisório (só uma mensagem, com o tabuleiro travado). Nos testes manuais isso pareceu um beco sem saída, por isso a Fase 5 foi adiantada (ver abaixo).
- `cloneGame`, `plyFromFen`, `moveToUci` e `moveNumberLabel` estão em [chess/utils.ts](../frontend/src/chess/utils.ts); o `GameBoard` passou a importá-los.
- `repertoire/api.ts` ganhou `fetchMoveAnalysis` e os tipos `PositionAnalysis` e `MoveAnalysis`.

**Contagem de "linhas":** o catálogo conta linhas do dataset (Najdorf = 33), mas o drill conta **fins de linha** da árvore (Najdorf = 23), porque linhas que são prefixo de outras não são um fim. O painel do drill usa os fins de linha.

**Verificação:** sem framework de testes no frontend, a lógica do `drill.ts` foi exercitada com um script Node (`--experimental-strip-types`) sobre as árvores reais. Seguindo sempre a dica, cada sessão cobre uma linha nova: Najdorf 23/23 em 23 sessões, Ruy Lopez 154/154 em 154. Também confirmou o lance forçado ao repetir e a detecção de lance fora da teoria. Adicionar Vitest ao frontend é um próximo passo natural.

**Plano original da fase:**

- **Não** adicionar um terceiro modo ao `GameBoard.tsx` (débito C1).
- `frontend/src/repertoire/drill.ts` (novo, funções puras): `expectedMoves(node)` (qualquer filho teórico é acerto; o mais popular é a linha principal), `classifyUserMove(node, uci) → 'theory' | 'off-book'`, `pickOpponentMove(node, visited, rng)` (sorteio ponderado por popularidade, preferindo ramos não vistos), `isLineEnd(node)`, `nextUnvisitedLine(tree, visited)`.
- `RepertoireTrainer.tsx`: estados `intro → drill → line-complete → playout → summary`; modal de confirmação ao sair da teoria (reaproveita `Modal`); dica com `squareStyles` e depois seta com `arrows` do `react-chessboard`; opcionalmente mostra no modal a avaliação do Stockfish do lance jogado vs. o teórico (`/api/engine-analysis`); painel com o nome da variante atual e a lista de lances; resumo determinístico (linhas concluídas, acertos de primeira, lances com mais erros, ponto de saída da teoria).
- Mover `cloneGame` e `plyFromFen` de `GameBoard.tsx` para `frontend/src/chess/utils.ts`.

### Fase 4 — LLM ✅

**Como ficou implementado** (commit `0eedac7`):

- **Backend:**
  - `repertoire_service.opening_overview(name)`: linha de referência, FEN final e as 5 sub-aberturas com mais linhas, um nível abaixo (família → variantes; variante → subvariantes), cada uma com sua linha mais curta.
  - `repertoire_service.theory_move_context(name, ucis)`: posição antes do lance, o lance, as alternativas teóricas, as respostas teóricas depois dele, a variante na altura do lance e quem jogou. Levanta `NotInTheoryError` se a sequência sair da árvore.
  - `engine_service.get_position_analysis(fen)`: avaliação de uma posição isolada, no mesmo formato das metades do `get_move_analysis`.
  - `llm_service.generate_opening_intro` / `generate_theory_move_explanation`, com os prompts `generate_opening_intro_prompt` / `generate_theory_move_prompt`. São **em português**, com persona de treinador no próprio prompt (`REPERTOIRE_COACH`), proibição de inventar lances fora dos dados e limite de tamanho (300 / 150 palavras). O `SYSTEM_PROMPT` compartilhado não foi alterado.
  - Rotas `POST /api/repertoire/intro` e `POST /api/repertoire/explain-move`. Se o Stockfish falhar, o prompt segue sem a avaliação e instrui a LLM a não citar números.
- **Frontend** ([RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx)):
  - Nova fase inicial `intro`: o tabuleiro mostra a posição da linha de referência. A apresentação é pedida automaticamente se houver LLM configurada; senão aparece "Configurar LLM". Dá para pular. Durante o drill, a apresentação fica num bloco recolhível.
  - Qualquer lance da teoria na lista de lances (os do caminho atual, inclusive durante a partida fora da teoria) pode ser selecionado. O painel **Por que esse lance?** pede a explicação, guardada em cache por sequência de lances na sessão.
  - Botão "Configurar LLM" na barra superior, usando o mesmo `LLMSettings` do resto do app.
  - O pedido automático acontece no carregamento da árvore e ao salvar a configuração, não num efeito, para seguir a regra `react-hooks/set-state-in-effect`. Uma flag `active` impede o pedido em dobro do `StrictMode`.
- **Testes:** `test_repertoire.py` substitui o Stockfish por análises fixas (`monkeypatch` em `chess_trainer_system_server`, hoje `app.main`) e verifica os prompts (português, ECO, linha, avaliação, "aluno" × "oponente") e os erros (400 sem chave, 404 abertura desconhecida, 400 lance fora da teoria). Total do backend: 33 testes.

**Plano original da fase:**

- `POST /api/repertoire/intro` → `generate_opening_intro` em `llm_service.py`. Dados: ECO, nome, cor do aluno, linha de referência, 3–5 variantes mais populares da árvore, avaliação do Stockfish da posição final da linha. Pede ideias, planos, estrutura de peões, armadilhas.
- `POST /api/repertoire/explain-move` → `generate_theory_move_explanation`. Dados: linha até o lance, o lance, alternativas teóricas naquele ponto, nome da variante e `get_move_analysis(fen, move)` formatado com `format_analysis_block`.
- Padrão de `generate_move_evaluation` → `complete_prompt` (BYOK + somente prompt); erros 400/502/500. Testes com `provider: "prompt"`.

### Fase 5 — Playout ✅ (adiantada antes da Fase 4)

**Motivo:** no teste manual da Fase 3, ao fim da teoria (por escolha ou porque a linha acabou) não dava para continuar jogando, e não ficava claro o que fazer. A partida de verdade resolve isso, enquanto a LLM não bloqueia nada.

**Como ficou implementado** (commit `7bcd979`, em [RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx)):

- `enterPlayout(game, theoryPlies)` é chamado de dois lugares: o **Sim** do modal fora da teoria e o botão **Jogar a partir daqui contra o Stockfish**. Se for a vez do motor, ele joga primeiro.
- Respostas via `fetchEngineMove` (`/api/engine-move`, `training: true`: variedade, e leniência até o lance 12).
- Os lances do usuário depois da teoria são classificados em segundo plano (`fetchMoveAnalysis`). O lance que saiu da teoria reaproveita a avaliação já mostrada no modal, se ela chegou.
- Fim: xeque-mate, empate, ou o botão **Encerrar partida**. As análises pendentes são aguardadas e `fetchGameStats` (`/api/game-stats`) devolve a precisão e as contagens por classificação **só dos lances fora da teoria**.
- Na lista de lances, os que vêm depois da teoria ficam em dourado. O resumo da sessão inclui o resultado e a precisão.
- Ao fim de uma linha, as opções (jogar, próxima linha, repetir) aparecem **abaixo do tabuleiro**, e não só no painel lateral, para ficar claro como continuar.
- Concorrência: `playoutRunRef` (id da partida) descarta respostas e análises de uma partida abandonada; `finishedRunRef` impede que uma resposta do motor chegada depois de "Encerrar partida" mexa no tabuleiro.

**Verificado:** lint, `tsc` e build; chamadas de ponta a ponta contra o backend real (resposta do Stockfish a partir de uma posição da Najdorf, análise do lance fora da teoria, `/game-stats` com precisão, abertura e desvio). Falta o teste manual no navegador.

**Plano original da fase:**

- Entrada pelo fim da linha ou pela saída da teoria confirmada.
- Alterna o usuário com `POST /api/engine-move` (`training: true`); classifica os lances do usuário em segundo plano com `/api/engine-analysis` (*fire-and-track*, como no `GameBoard`). Ao encerrar: resultado e precisão média. Integração com `/api/game-stats` fica para depois.

### Melhoria — Progresso por variante ✅ (commit `beca22e`)

**Motivo:** treinando a Najdorf, o drill explorava as subvariantes, mas só mostrava "X de N linhas"; não dava para saber quais tinham sido concluídas.

**Como ficou:**

- **Painel "Progresso"** no lado direito (todas as fases depois da apresentação), recolhido por padrão desde `3d79911`: barra e porcentagem geral, e as linhas **agrupadas um nível abaixo da abertura treinada**. Para uma família, os grupos são as variantes (Siciliana → Najdorf, Dragon…); para uma variante, as subvariantes (Najdorf → English Attack, Opocensky…).
- Cada grupo mostra concluídas/total e porcentagem. Cada linha mostra ✓/○, o nome mais específico (ex.: "Anti-English" dentro de "English Attack") e os lances a partir de onde ela se separa da linha de referência (ex.: `6. Be3 e5 7. Nb3 Be6 8. f3`).
- **Clicar numa linha treina essa linha:** o oponente a reproduz e a dica aponta para ela. O painel do drill mostra "Treinando a linha …".
- Os grupos começam abertos quando são poucos (até 20, como numa variante) e recolhidos quando são muitos (família inteira: a Siciliana tem 78 grupos e 259 linhas).
- O cabeçalho do painel também mostra a porcentagem.
- Lógica pura em `drill.ts`: `listLines`, `groupLines`, `subOpeningName` (o mesmo critério de `sub_opening_name` no backend). `formatMoves` foi para `chess/utils.ts`.

**Observação sobre os dados:** na Najdorf, a base do Lichess tem 23 fins de linha em 17 grupos, quase todos com 1 linha; só "English Attack" (5) e "Opocensky" (3) têm várias. É a granularidade do dataset, não um problema de agrupamento.

### Correções do primeiro teste manual ✅ (commit `3d79911`)

Feedback do teste rápido no navegador (2026-11-12):

| Problema relatado | Causa | Correção |
|---|---|---|
| "O progresso da linha ficou confuso" | O painel abria com a lista completa de grupos e linhas | Começa **recolhido**: só a barra e a porcentagem, com "ver detalhes ▾" para expandir |
| "Não consegui sair do treino e ir jogar com o Stockfish; fica parado" | (1) No meio do drill só dava para ir ao Stockfish fazendo um lance fora da teoria ou chegando ao fim da linha. (2) "Encerrar treino" levava a um resumo cujas ações só recomeçavam o drill ou trocavam a abertura | (1) Botão **"Jogar contra o Stockfish a partir daqui"** no painel do drill. (2) O botão virou **"Resumo da sessão"**, e o resumo oferece **voltar de onde parou** (posição do drill ou partida em andamento) e **jogar a posição atual contra o Stockfish**, além de começar uma nova linha ou trocar a abertura |

Também foi descartada uma causa técnica: o `chess.js` 1.4.0 aplica normalmente o lance do Stockfish com `promotion: 'q'` num lance que não é promoção, que é como o playout aplica as respostas.

### Fase 6 — Documentação ✅

Documentos sincronizados com o `0eedac7`; a feature saiu de "em desenvolvimento" e o `CLAUDE.md` passou a citar os três modos.

## Depois do merge

| Commit | Mudança |
|---|---|
| `ab665b6` | Os lances que o treinador cita em PGN viram links: o clique mostra a posição no tabuleiro sem mexer no drill (aviso abaixo do tabuleiro com "Voltar ao treino"). Os prompts do repertório passaram a pedir notação PGN numerada, e as alternativas e respostas teóricas vão numeradas no prompt |
| `4694e18` | Rotas padronizadas: `/api/repertoire/intro` e `/explain-move` viraram `/api/coach/opening-intro` e `/api/coach/theory-move`, que **não chamam mais o Stockfish**: o frontend pede antes `/api/engine/position` (apresentação) ou `/api/engine/analysis` (lance) e manda o resultado. Todas as respostas do treinador são `{text}`. O resto do modo usa `/api/engine/move`, `/api/engine/analysis` e `/api/report/stats` |
| `b60ea63` | `repertoire/api.ts` foi dividido no cliente único `frontend/src/api/` (`repertoire.ts`, `engine.ts`, `coach.ts`, `report.ts`) |
| `201052c` | A apresentação da abertura também é pedida automaticamente para quem só tem a configuração de LLM salva no perfil (`useCoachSettings`) |
| `402e676` | Apresentação e "por que esse lance?" guardadas por idioma (`useCoachTexts`) e traduzidas ao trocar de idioma; o painel do "por que esse lance?" é o `MoveCoachPanel`, o mesmo da explicação de lance |
| `adc9f50` | Precisão e contagens do play-out e do resumo da sessão com os blocos do relatório (`StatsSummary`) |
| `b7cc78f` | O play-out usa o `useEngineGame`, a mesma partida contra o Stockfish do treino (só os lances do usuário são classificados). Passa a registrar `grace_applied`, sem efeito visível, já que o repertório não tem relatório da LLM |
| `d3242e7` | Tabuleiro, lista de lances e navegação compartilhados (ver abaixo) |
| `ae8f7f4` | No drill, a linha citada aberta a partir da posição atual sai da lista ao voltar a ela, para não mostrar a resposta |
| `eb6ea2a` | Com login, o play-out vai para o histórico (a partida inteira, com `Event`, `Opening`, `ECO` e `*` se foi encerrado antes do fim), desde que algo tenha sido jogado fora da teoria |
| `e30e080`, `d353fba` | Progresso salvo no perfil: ao abrir a abertura, as linhas já concluídas (`/users/me/repertoire-progress/lines`) entram no `completed`, que alimenta o painel de progresso e a cobertura das respostas do oponente; cada linha concluída é enviada na hora. Linhas = fins de linha da árvore (`line_keys`), as mesmas que o drill conta |
| `b0f4bdd` | Seção "Repertório" no perfil (aberturas treinadas, X de Y linhas, último treino) com botão que abre o treino |

**Tabuleiro e navegação (`d3242e7`):**

- O tabuleiro é o `ChessBoardView` (mover clicando, destaque do último lance, tamanho que cabe), e a lista é o `MoveList` com `BoardControls` e o teclado.
- Árvores do tabuleiro: na apresentação, a linha de referência; no drill, a linha jogada (`BoardLine {tree, tip}` no componente); no play-out, a do `useEngineGame`. Em cada uma, a ponta (`tip`) é o lance atual da linha, e a navegação a segue (`useMoveNavigation(tree, tip)`).
- Vendo outra posição, o tabuleiro só mostra; um aviso abaixo dele leva de volta à posição atual. Dica e seta só aparecem na posição atual.
- "Por que esse lance?" explica o lance do tabuleiro se ele estiver na teoria (`theoryNodes`). Ao clicar num link da resposta, o painel continua nesse lance enquanto o tabuleiro mostra a linha citada.
- Lances fora da teoria ficam em dourado na lista (`MoveList` com `marked`), no drill e no play-out.
- Links: a sequência citada é procurada na árvore do tabuleiro (a partir do lance explicado) e, se não estiver lá, em toda a teoria (`theoryMoveTree`), trazendo os lances que levam até ela. Saíram a prévia separada (`Preview`) e a busca em listas de SAN (`resolvePgnOnLines`). Antes do play-out, a linha aberta é descartada quando o usuário volta à posição atual (`keepLine`): se ficasse na lista, mostraria os próximos lances da teoria, justamente a resposta que o drill pede.
- O lance fora da teoria que espera confirmação aparece no tabuleiro, mas só entra na árvore se o usuário sair da teoria.

## Fora do MVP

- ~~Persistência~~ (feita para quem tem login: `repertoire_progress`, `d353fba`) e repetição espaçada.
- Repertório próprio via PGN com variantes (mesmo formato de árvore).
- Explicação da LLM ao errar e relatório da sessão pela LLM.
- Cache por FEN das análises do Stockfish (débito P2).

## Verificação ao final

1. `cd backend && python -m pytest tests -q`.
2. Swagger: `repertoire/catalog`, `repertoire/tree` (Najdorf), `coach/opening-intro` e `coach/theory-move` com `provider=prompt`.
3. `cd frontend && yarn lint && yarn build`.
4. Manual: Najdorf de pretas (drill, variedade do oponente, "por que esse lance?", saída da teoria com Não e com Sim), Ruy Lopez de brancas (orientação, quem joga primeiro) e regressão de Novo jogo e Carregar PGN.
