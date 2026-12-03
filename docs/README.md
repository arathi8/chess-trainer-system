# Documentação — Chess Trainer System

Documentação técnica do estado atual do projeto, extraída diretamente da leitura do código. Serve como base comum para o time e como contexto para sessões futuras com assistentes de IA (Claude ou outros).

| Sincronização | |
|---|---|
| Branch | `refactor/backend-layout` (empilhada sobre `feat/repertoire-profile` → `refactor/shared-board` → `feat/i18n` → `refactor/coach-settings` → `develop`) |
| Último commit coberto | `51abefc` — *chore: list the development dependencies in requirements-dev.txt* |
| Data | 2026-12-03 |
| Alterações não commitadas consideradas | nenhuma |
| Situação | Os três modos usam o mesmo tabuleiro, navegação e painel do treinador; treino e play-out do repertório usam a mesma partida contra o Stockfish (débito C10 resolvido). Os textos do treinador são traduzidos ao trocar de idioma. Com login, os play-outs do repertório vão para o histórico e o progresso das linhas fica salvo no perfil. O backend está no layout esperado pelo FastAPI (`backend/app/`, `resources/` × `data/`). Todas as fases do plano de integração estão concluídas |

Para saber o que mudou no código desde esta documentação: `git log --oneline 51abefc..HEAD` e `git diff 51abefc HEAD --stat`.

## Princípio central

> **O Stockfish é a fonte da verdade; a LLM é o professor que traduz.**

Toda afirmação que chega ao jogador nasce de um dado concreto calculado de forma determinística (avaliação do Stockfish, probabilidade de vitória, heurísticas táticas do `python-chess`, base de aberturas do Lichess). A LLM recebe esses dados já prontos em um prompt estruturado e tem a única função de explicá-los de forma didática. Ela nunca é a responsável por decidir se um lance é bom ou ruim.

```mermaid
flowchart LR
    SF["Stockfish<br/>(avaliação numérica)"] --> DET["Camada determinística<br/>classificação · estatísticas · aberturas · temas táticos"]
    DB[("openings.tsv<br/>Lichess")] --> DET
    DET --> PR["Prompt estruturado<br/>(dados ancorados)"]
    PR --> LLM["LLM<br/>(narrativa didática)"]
    LLM --> J(["Jogador"])
    DET -- "badges, precisão, tabelas" --> J
```

## Índice

| Documento | Conteúdo |
|---|---|
| [01-features.md](01-features.md) | Catálogo de funcionalidades extraídas do código, com regras e parâmetros |
| [02-arquitetura.md](02-arquitetura.md) | Visão de contexto, containers, componentes, contratos da API e modelo de dados |
| [03-fluxos.md](03-fluxos.md) | Diagramas de sequência e de estados dos fluxos principais |
| [04-design-patterns.md](04-design-patterns.md) | Padrões de projeto e arquiteturais identificados (backend e frontend) |
| [05-observacoes-tecnicas.md](05-observacoes-tecnicas.md) | Débitos técnicos, inconsistências e pontos de atenção antes de evoluir |
| [arquitetura.html](arquitetura.html) | Versão visual (abre no navegador) com todos os diagramas renderizados |
| [06-guia-para-ia.md](06-guia-para-ia.md) | Contexto condensado, invariantes e convenções para assistentes de IA trabalharem no projeto |
| [07-modo-repertorio.md](07-modo-repertorio.md) | Plano, decisões e implementação do modo "Aprender repertório" |
| [CHANGELOG.md](CHANGELOG.md) | Registro de cada sincronização da documentação com o código |

Os diagramas estão em [Mermaid](https://mermaid.js.org/): renderizam no GitHub, no VS Code (extensão *Markdown Preview Mermaid Support*) e no [arquitetura.html](arquitetura.html).

## Resumo em uma página

| Camada | Tecnologia | Responsabilidade |
|---|---|---|
| Frontend (SPA) | React 19 + TypeScript + Vite, `chess.js`, `react-chessboard`, `react-markdown` | Tabuleiro interativo com navegação e variantes, validação local de lances, orquestração das chamadas (cliente único em `src/api/`), relatório, perfil e amigos |
| API | FastAPI + Pydantic (`backend/app/routers/`, contratos em `backend/app/schemas.py`) | Grupos `/engine` (só ele roda o Stockfish), `/coach` (só ele chama a LLM), `/report`, `/repertoire`, `/auth` e `/users/me`; tradução de erros em HTTP; pré-carga das aberturas na inicialização |
| Serviços | Python (`backend/app/services/`) | `engine_service` (Stockfish), `report_service` (estatísticas + prompt do relatório), `openings_service` (teoria), `repertoire_service` (catálogo e árvore), `llm_service` (provedores LLM e prompts), `llm_settings_service` (configuração da requisição ou do perfil), serviços de conta (`auth`, `crypto`, `presence`, `photo`, `game`) |
| Banco | SQLAlchemy; SQLite em `backend/data/` por padrão (`DATABASE_URL` para outro) | Contas, logins, histórico de partidas, amigos, presença, foto e configuração de LLM salva (chave criptografada) |
| Motor | Stockfish via protocolo UCI (`python-chess`) | Jogar e avaliar posições (profundidade 20) |
| LLM | Qualquer API compatível com OpenAI (Gemini configurado por padrão) — chave do próprio usuário (BYOK), da aba ou salva no perfil | Explicação de lance, relatório pós-partida, apresentação da abertura e "por que esse lance?" |
| Dados | `backend/resources/openings.tsv` (Lichess chess-openings, CC0) | Identificação de abertura e desvio da teoria |

Pontos de entrada:

- **Novo jogo** → partida de treino contra o Stockfish, todos os lances analisados durante o jogo mas com feedback oculto até o fim → estatísticas imediatas + narrativa do treinador.
- **Carregar PGN** → importação de partida → análise automática de todos os lances → relatório.
- **Aprender repertório** → escolher abertura/defesa do catálogo Lichess → apresentação pelo treinador (LLM) → drill das linhas teóricas (com confirmação ao sair da teoria e "por que esse lance?") → partida contra o Stockfish a partir da posição → resumo da sessão.
- **Idioma** → seletor PT | EN em todas as telas; o treinador responde no idioma escolhido, que fica salvo no perfil.
- **Conta (opcional)** → cadastro e login → perfil com histórico de partidas (abre no modo análise), amigos com status online e configuração de LLM salva.
- **CLI** (`backend/cli.py`) → avaliação de um lance (FEN + UCI) via API, interativa ou por arquivos.
