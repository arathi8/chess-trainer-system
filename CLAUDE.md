# Chess Trainer System

Treinador de xadrez web (MC857A, UNICAMP 2026/2): React + TypeScript (`frontend/`), FastAPI + Python (`backend/`), Stockfish local via UCI e LLM com chave do próprio usuário (BYOK). Três modos: **Novo jogo** (treino contra o Stockfish), **Carregar PGN** (análise de partida) e **Aprender repertório** (drill de aberturas do catálogo Lichess).

## Antes de começar

1. Leia [docs/06-guia-para-ia.md](docs/06-guia-para-ia.md): contexto, invariantes, mapa de onde mexer, como rodar e testar, armadilhas.
2. Confira se a documentação está em dia: o último commit coberto está em [docs/README.md](docs/README.md). Rode `git log --oneline <commit>..HEAD`; se houver commits novos, leve isso em conta e, se a tarefa envolver a documentação, atualize `docs/` seguindo a seção 6.7 do guia.
3. Modo **Aprender repertório**: decisões e implementação em [docs/07-modo-repertorio.md](docs/07-modo-repertorio.md).
4. Para detalhes: [features](docs/01-features.md), [arquitetura e API](docs/02-arquitetura.md), [fluxos](docs/03-fluxos.md), [design patterns](docs/04-design-patterns.md), [débitos técnicos](docs/05-observacoes-tecnicas.md).

## Regras essenciais

- **Stockfish decide, LLM explica.** Avaliações, classificações e estatísticas são determinísticas e vão prontas no prompt; a LLM só traduz em linguagem didática e não pode inventar lances fora dos dados. Nas rotas: só `/api/engine/*` roda o Stockfish e só `/api/coach/*` chama a LLM, recebendo a análise do motor na requisição e respondendo `{text}`.
- **Requisições autossuficientes**: o servidor não guarda nada em memória entre requisições; tudo vem na requisição, e o que persiste (conta, histórico, progresso no repertório, amigos, LLM salva) fica no banco, encontrado pelo token. **BYOK**: a chave da LLM vem da requisição ou, sem ela, da configuração salva no perfil (criptografada, nunca devolvida ao cliente); nunca é lida do ambiente.
- **Feedback oculto durante a partida de treino**; tudo aparece no fim. Estatísticas (`/api/report/stats`) aparecem antes da narrativa (`/api/coach/report`).
- Mudanças em formatos de dados que cruzam frontend ↔ backend (`PositionAnalysis`, `stats`, códigos de classificação e de temas) precisam ser feitas dos dois lados: contratos em `backend/app/schemas.py`, cliente em `frontend/src/api/` (o único lugar que chama `fetch`).
- `frontend/src/components/GameBoard.tsx` serve aos modos `training` e `review` (PGN importado): teste os dois fluxos. O modo repertório tem tela própria (`RepertoireTrainer.tsx`); não o misture no `GameBoard`. O que os dois têm em comum fica em componentes e hooks compartilhados (`ChessBoardView`, `MoveList`, `BoardControls`, `MoveCoachPanel`/`CoachTextView`, `StatsSummary`, `useMoveNavigation`, `useEngineGame`, `useCoachTexts`): mude ali e teste os três modos, em vez de copiar código.
- No modo repertório, **a teoria define o lance certo** (árvore do `repertoire_service`); um lance fora dela sempre pede confirmação antes de sair da teoria.

## Convenções

- **Português e inglês**: nenhum texto de interface direto no componente; tudo em `frontend/src/i18n/locales/` (`pt.ts` define as chaves, `en.ts` é tipado com a mesma forma). Prompts de LLM escritos uma vez, em inglês, em `backend/app/services/` (`llm_service.py`, `report_service.py`), e cada um diz em que idioma responder (`services/language.py`: o idioma da requisição). Erros do backend são `ApiError` com código, traduzido no frontend. Código, comentários e commits em inglês.
- Commits: Conventional Commits (`feat:`, `fix:`, `perf:`, `refactor:`, `chore:`), imperativo, corpo explicando o porquê.
- Backend: `cd backend && python -m app.main` (o app fica em `backend/app/`; dados locais em `backend/data/`, arquivos do projeto em `backend/resources/`, caminhos só em `app/paths.py`).
- Testes: `cd backend && python -m pytest tests -q` (dependências em `requirements-dev.txt`; testes com motor são pulados sem Stockfish; o `conftest.py` usa um banco temporário).
- Frontend: `cd frontend && yarn dev` (Yarn, não npm).
