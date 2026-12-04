# 05 — Observações técnicas

Pontos encontrados durante a análise que valem considerar antes das próximas alterações. Os itens resolvidos ficam marcados com o commit que os resolveu.

## 5.1 Alinhamento com o objetivo didático

| # | Observação | Onde | Impacto |
|---|---|---|---|
| D1 | ~~O prompt do relatório pedia saída "in English" com a interface em português, e o prompt de lance não definia idioma.~~ **Resolvido na fase de i18n** (`bbe934a`): os prompts são escritos uma vez, em inglês, e pedem a resposta no idioma da interface (`services/language.py`) | `services/language.py` | Resolvido |
| D2 | O `SYSTEM_PROMPT` é genérico ("chess expert assistant"). Não define persona de professor, nível do aluno, tom, tamanho ou formato | [llm_service.py:7](../backend/app/services/llm_service.py#L7) | Médio — é a principal alavanca de didática |
| D3 | A explicação de lance recebe avaliação e linhas, mas **não** recebe os temas táticos (`error_tags`), a fase do jogo nem a abertura, que já são calculados para o relatório | `generate_prompt` vs. `report_service.error_tags` | Médio — a LLM tem menos fatos concretos para ancorar a explicação |
| D4 | Durante a partida de treino não há nenhum feedback; o aprendizado acontece só no fim. É uma decisão de produto consciente (avaliar o nível). ~~O README descrevia "Avaliar lance" durante o jogo.~~ **README corrigido** na sincronização de 2026-12-03 | [GameBoard.tsx](../frontend/src/components/GameBoard.tsx), [README.md](../README.md) | Resolvido na documentação |
| D5 | Lances de livro (teoria) que não coincidem com o 1º lance do Stockfish podem ser classificados como Good Move ou até Inaccuracy, sem marcação de "lance teórico" | `get_move_classification` | Baixo/médio |

## 5.2 Qualidade de código e manutenção

| # | Observação | Onde |
|---|---|---|
| C1 | `GameBoard.tsx` (~600 linhas) ainda concentra a fila de análise do PGN, a montagem do relatório, o modo revisão e a UI do treinador. Já saíram dele a navegação (`moveTree`, `MoveList`, `BoardControls`, `useMoveNavigation`), o tabuleiro (`ChessBoardView`), a partida contra o Stockfish (`useEngineGame`), os textos do treinador (`useCoachTexts`) e as chamadas HTTP (`api/`) | [GameBoard.tsx](../frontend/src/components/GameBoard.tsx) |
| C2 | ~~Não há camada de API no frontend: `fetch` espalhado e payloads montados à mão.~~ **Resolvido em `b60ea63`**: cliente único em `frontend/src/api/`, uma função tipada por endpoint | [api/](../frontend/src/api) |
| C3 | ~~Tipos duplicados entre arquivos (`MoveDetail`, `MoveRow`, `PlayerColor`…).~~ **Resolvido**: a árvore de lances substituiu `MoveDetail`/`MoveRow` (`39afe66`), e `Color`, `PositionAnalysis` e `MoveAnalysis` ficam só em `api/types.ts` (`b60ea63`) | [api/types.ts](../frontend/src/api/types.ts) |
| C4 | ~~`HomePage.tsx` não é usado em lugar nenhum.~~ **Resolvido**: removido em `7532b78` | — |
| C5 | Acoplamento por strings formatadas: o motor gera `"e2e4 (e4)"` e `"Mate in -3 moves"`, e o `report_service` desfaz isso com regex (`parse_uci_prefix`, `is_mate_for`). Campos estruturados (`best_move_uci`, `score_cp`, `mate_in`) eliminariam esse parsing | `stringfy_engine_analysis` ↔ `report_service` |
| C6 | `stats` (em `GameStatsResponse` e `CoachReportRequest`) ainda é `dict` sem esquema no backend; no frontend, `GameStats` é tipado em `api/report.ts`. As análises de posição já são tipadas dos dois lados (`PositionAnalysis`, desde `4694e18`) | [schemas.py](../backend/app/schemas.py) |
| C9 | `/coach/report` confia nas estatísticas reenviadas pelo cliente; só detecta chaves ausentes (`KeyError` → 400). Valores incoerentes chegariam ao prompt sem validação | `routers/coach.py` |
| C7 | Logs via `print(..., file=sys.stderr)` em vez de `logging`; `get_move_analysis` engole exceções e retorna `None`, e a rota responde 400 genérico mesmo quando o problema é o binário do Stockfish | [engine_service.py](../backend/app/services/engine_service.py) |
| C8 | ~~Mistura de idiomas nas mensagens de erro do backend.~~ **Resolvido** (`5228d6d`): erros com código (`ApiError`), traduzidos no frontend; nenhum texto de interface no backend | [routers/errors.py](../backend/app/routers/errors.py) |
| C10 | ~~`GameBoard` e `RepertoireTrainer` duplicam o tabuleiro, o painel do treinador por lance e a partida contra o Stockfish.~~ **Resolvido** (`68c49ae` … `d3242e7`): `ChessBoardView`, `MoveList`/`BoardControls` com `useMoveNavigation`, `MoveCoachPanel`, `StatsSummary` e `useEngineGame` servem aos dois; o play-out passou a registrar `grace_applied` | [GameBoard.tsx](../frontend/src/components/GameBoard.tsx), [RepertoireTrainer.tsx](../frontend/src/components/RepertoireTrainer.tsx) |
| C11 | Não há migrações: o banco é criado com `create_all`, que cria tabelas novas mas não altera as existentes. Por isso dados novos vão em tabelas próprias (`user_preferences`, `repertoire_progress`) ou são lidos do que já existe (abertura do play-out lida do PGN), em vez de colunas novas. Mudar uma tabela existente exige recriar o banco local ou alterá-la à mão | [database.py](../backend/app/database.py) |

## 5.3 Dependências e ambiente

| # | Observação |
|---|---|
| A1 | ~~`requests` (usado pela CLI) e `httpx` (exigido pelo `TestClient` nos testes) não estão em `requirements.txt`.~~ **Resolvido** (`51abefc`): `requirements-dev.txt`, com `httpx2`, que o Starlette 1.6 usa no lugar do `httpx` |
| A2 | ~~`requirements.txt` não inclui `pytest` (nem há `requirements-dev.txt`).~~ **Resolvido** (`51abefc`): `pytest` está no `requirements-dev.txt`; a configuração do pytest fica em `backend/pyproject.toml` |
| A3 | A pasta `diagramas/` (não versionada) tem diagramas desatualizados: citam `/api/engine-feedback`, que não existe, e o `diagram_5_semantic_explain.png` é uma cópia do diagrama 4. Os diagramas desta pasta `docs/` os substituem |
| A4 | Existem arquivos não versionados na raiz: `package-lock.json` (o frontend usa Yarn) e `input/` (FENs, lances e PGNs de exemplo, diferente de `backend/inputs/` que a CLI lê) |
| A5 | Provedor Ollama (LLM local) **planejado para depois**: foi testado localmente, não funcionou e foi removido de propósito. Hoje só há Gemini e "Somente prompt". Ao retomar, partir de uma entrada em `PROVIDER_DEFAULTS` (`base_url` `http://localhost:11434/v1/`) e investigar por que a primeira tentativa falhou |
| A7 | O catálogo de repertório (`/api/repertoire/catalog`) tem ~220 KB, porque traz a linha de referência de todas as 1.306 variantes. Se pesar no carregamento da tela, dá para enviar só nomes e buscar detalhes sob demanda |
| A6 | URLs fixas: `API_BASE_URL = http://localhost:8000/api` no frontend e CORS só para `localhost:5173`. Não há variáveis de ambiente (`VITE_API_URL`) |

## 5.4 Desempenho e robustez

| # | Observação |
|---|---|
| P1 | Um processo do Stockfish é aberto e fechado a cada requisição. Em uma partida de 40 lances (treino ou PGN) são ~80 processos de análise e ~160 buscas de profundidade 20; no treino somam-se ~40 processos de `/engine/move`, com até 3 processos simultâneos |
| P2 | Cada `/engine/analysis` faz duas buscas (antes e depois). Como agora os lances dos dois lados são analisados (desde `2247f0c`, também durante o treino), a posição "depois" do meio-lance N é sempre a mesma "antes" do meio-lance N+1, e a busca "antes" da análise do lance do motor repete a que o `/engine/move` acabou de fazer na mesma posição. Um cache por FEN no backend reduziria quase pela metade o custo |
| P3 | Promoção sempre vira dama (`promotion: 'q'`), sem opção de subpromoção |
| P4 | Se uma análise falhar durante a partida, ela é logada no console e reprocessada uma vez no fim (`analyseMoves` só enfileira lances sem análise). Se falhar de novo, o relatório considera só os lances analisados (mostra "X de Y lances analisados") |
| P5 | Não há timeout explícito na busca do motor além da profundidade; o timeout da LLM é 60 s |

## 5.5 Segurança (contexto local)

- A chave de API da aba passa pelo backend em cada requisição e não é persistida nem logada; no navegador fica em `sessionStorage`. A chave salva no perfil fica no banco criptografada (Fernet) e nunca volta ao navegador; quem tiver o banco **e** a `ENCRYPTION_KEY` (ou `backend/data/encryption.key`) consegue lê-la. Adequado para uso local; em deploy público exigiria HTTPS, cuidado com logs e a chave de criptografia separada do banco.
- Senhas com Argon2; tokens de login guardados só como hash SHA-256; o login no navegador fica em `localStorage`.
- `base_url` é livre: o backend fará requisições para qualquer URL informada pelo usuário (SSRF), irrelevante em uso local, relevante se o backend for exposto.
