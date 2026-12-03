// The interface in Portuguese. This file defines the keys: en.ts must have the same ones (it is typed by
// `Messages`), and t() only accepts keys that exist here (see ../i18next.d.ts).
export const pt = {
  language: {
    label: 'Idioma',
    pt: 'Português',
    en: 'English'
  },
  // Names of the engine's move classifications (chess/classifications.ts).
  classification: {
    best: 'Melhor lance',
    good: 'Bom lance',
    inaccuracy: 'Imprecisão',
    mistake: 'Erro',
    blunder: 'Erro grave'
  },
  phase: {
    opening: 'Abertura',
    middlegame: 'Meio-jogo',
    endgame: 'Final'
  },
  // Error themes of the report (backend report_service.error_tags).
  tag: {
    hung_piece: 'peça desprotegida',
    missed_capture: 'captura perdida',
    missed_check: 'xeque perdido',
    missed_mate: 'mate perdido',
    allowed_mate: 'permitiu mate',
    walked_into_tactic: 'caiu em tática'
  },
  evaluation: {
    mate: 'Mate em {{moves}}'
  },
  // How a game ended (chess/outcome.ts).
  outcome: {
    checkmate_won: 'Xeque-mate: você venceu!',
    checkmate_lost: 'Xeque-mate: você perdeu',
    stalemate: 'Empate por afogamento',
    threefold_repetition: 'Empate por repetição',
    insufficient_material: 'Empate por material insuficiente',
    draw: 'Empate',
    resignation: 'Você abandonou a partida',
    stopped: 'Partida encerrada por você',
    ended: 'Partida encerrada',
    imported_white: 'Partida importada: vitória das brancas',
    imported_black: 'Partida importada: vitória das pretas',
    imported_draw: 'Partida importada: empate',
    imported: 'Partida importada'
  },
  // Codes the backend answers errors with (backend/routers/errors.py), plus the client's own.
  errors: {
    generic: 'Algo deu errado. Tente novamente.',
    network: 'Não foi possível conectar ao servidor.',
    unexpected: 'Erro inesperado do servidor ({{status}}).',
    validation_error: 'Verifique os campos: {{fields}}.',
    invalid_position: 'Posição inválida ou partida já encerrada.',
    engine_error: 'O Stockfish falhou ao responder.',
    analysis_failed: 'Não foi possível analisar o lance. Verifique a posição, o lance ou a instalação do Stockfish.',
    no_analysed_moves: 'Não há lances analisados para o relatório.',
    invalid_move_data: 'Os dados dos lances analisados são inválidos.',
    invalid_game_stats: 'As estatísticas da partida estão incompletas.',
    unknown_opening: 'Abertura desconhecida: {{name}}.',
    not_in_theory: 'Esse lance não faz parte da teoria desta abertura.',
    llm_not_configured: 'Configure uma LLM (provedor e chave de API) para usar o treinador.',
    llm_provider_error: 'O provedor da LLM recusou a requisição: {{message}}',
    llm_configuration_error: 'A configuração da LLM é inválida: {{message}}',
    email_taken: 'Este email já está cadastrado.',
    username_taken: 'Este nome de jogador já está em uso.',
    account_taken: 'Email ou nome de jogador já cadastrado.',
    invalid_credentials: 'Email ou senha inválidos.',
    not_authenticated: 'Sua sessão expirou. Entre novamente.',
    null_fields: 'Os campos enviados não podem ficar vazios.',
    game_not_found: 'Partida não encontrada.',
    invalid_pgn: 'PGN inválido.',
    user_not_found: 'Usuário não encontrado.',
    friend_not_found: 'Amigo não encontrado.',
    cannot_befriend_self: 'Você não pode adicionar a si mesmo como amigo.',
    already_friends: 'Vocês já são amigos.',
    request_already_sent: 'Você já enviou uma solicitação para este usuário.',
    request_already_received: '{{username}} já enviou uma solicitação para você. Aceite-a nas solicitações recebidas.',
    request_not_found: 'Solicitação não encontrada.',
    request_not_received: 'Só quem recebeu a solicitação pode aceitá-la.',
    photo_too_large: 'A foto deve ter no máximo {{max_mb}} MB.',
    photo_type: 'Envie uma imagem JPEG, PNG ou WebP.',
    no_photo: 'Você não tem foto de perfil.',
    unknown_provider: 'Provedor desconhecido.',
    invalid_base_url: 'A URL base deve começar com http:// ou https://.',
    api_key_required: 'Informe a chave de API deste provedor.'
  },
  // Request fields named by validation errors.
  fields: {
    username: 'nome de jogador',
    real_name: 'nome',
    age: 'idade',
    email: 'email',
    password: 'senha',
    provider: 'provedor',
    api_key: 'chave de API',
    model: 'modelo',
    base_url: 'URL base'
  }
}

export type Messages = typeof pt
