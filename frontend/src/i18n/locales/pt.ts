// The interface in Portuguese. This file defines the keys: en.ts must have the same ones (it is typed by
// `Messages`), and t() only accepts keys that exist here (see ../i18next.d.ts).
export const pt = {
  common: {
    cancel: 'Cancelar',
    close: 'Fechar',
    save: 'Salvar',
    loading: 'Carregando...',
    wait: 'Aguarde...',
    backHome: 'Voltar ao início',
    white: 'Brancas',
    black: 'Pretas'
  },
  landing: {
    login: 'Entrar',
    title: 'Jogue melhor.<br/><em>Entenda</em> mais.',
    subtitle: 'Treine xadrez com feedback em tempo real. Cada lance é uma oportunidade de aprender.',
    newGame: 'Novo jogo',
    loadPgn: 'Carregar PGN',
    learnRepertoire: 'Aprender repertório',
    liveAnalysis: 'Análise ao vivo',
    withEngines: 'com Stockfish e LLM'
  },
  pgnLoader: {
    eyebrow: 'ANALISAR PARTIDA',
    title: 'Carregue seu PGN',
    description: 'Cole a notação da sua partida abaixo ou faça upload de um arquivo para analisar seus lances.',
    placeholder: '[Event "Minha partida"]\n[White "Você"]\n[Black "Oponente"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5',
    submit: 'Carregar e analisar',
    readError: 'Erro ao ler o arquivo.',
    empty: 'Por favor, insira um PGN válido.',
    invalid: 'PGN inválido. Verifique o formato e tente novamente.'
  },
  colorSelector: {
    newGameEyebrow: 'NOVO JOGO',
    newGameTitle: 'Escolha sua cor',
    newGameDescription: 'Selecione com qual cor você deseja jogar nesta partida.',
    importedEyebrow: 'PARTIDA IMPORTADA',
    importedTitle: 'Com quais peças você jogou?',
    importedDescription: 'Selecione o seu lado na partida: apenas os seus lances serão analisados.',
    playWhite: 'Jogar com Brancas',
    playBlack: 'Jogar com Pretas'
  },
  boardControls: {
    first: 'Início (↑ / Home)',
    previous: 'Lance anterior (←)',
    next: 'Próximo lance (→)',
    last: 'Último lance (↓ / End)'
  },
  coachLinks: {
    title: 'Ver esta posição no tabuleiro'
  },
  llm: {
    eyebrow: 'TREINADOR',
    title: 'Configurar LLM',
    description: 'Use sua própria chave para gerar o feedback do treinador. Modelo e URL em branco usam o padrão do provedor.',
    provider: 'Provedor',
    promptOnlyProvider: 'Somente prompt (sem LLM)',
    apiKey: 'Chave de API',
    apiKeyPlaceholder: 'Sua chave de API',
    apiKeyNotNeeded: 'Não necessária',
    apiKeySaved: 'Chave salva. Deixe em branco para manter',
    model: 'Modelo',
    baseUrl: 'URL base',
    promptOnly: 'Nenhuma LLM será chamada: o treinador exibirá o prompt gerado para você copiar.',
    remove: 'Remover configuração',
    profileInUse: 'O treinador está usando a configuração salva no seu perfil. O que você salvar aqui vale só nesta aba e tem prioridade sobre ela.',
    tabOverridesProfile: 'Esta configuração vale só nesta aba e tem prioridade sobre a salva no seu perfil. Remova-a para voltar a usar a do perfil.',
    loadingProviders: 'Carregando provedores...',
    providersFailed: 'Não foi possível carregar os provedores do servidor.',
    profileEyebrow: 'TREINADOR',
    profileTitle: 'Configuração da LLM',
    profileDescription: 'Guardada no servidor com a chave criptografada. Vale para todas as suas partidas quando você está logado. A configuração feita na partida, em "Configurar LLM", tem prioridade enquanto a aba estiver aberta.',
    saved: 'Configuração salva.',
    removed: 'Configuração removida.',
    confirmRemove: 'Remover a configuração de LLM salva (inclusive a chave de API)?'
  },
  auth: {
    eyebrow: 'CONTA',
    loginTitle: 'Entrar',
    registerTitle: 'Criar conta',
    loginDescription: 'Entre com seu email e senha para acessar seu perfil.',
    registerDescription: 'Crie um perfil para guardar seu histórico de partidas e adicionar amigos.',
    username: 'Nome de jogador',
    usernameHint: 'De 3 a 20 caracteres: letras, números e _',
    usernamePlaceholder: 'ex.: magnus_fan',
    realName: 'Nome real',
    age: 'Idade',
    email: 'Email',
    password: 'Senha',
    passwordPlaceholder: 'Mínimo de 8 caracteres',
    login: 'Entrar',
    register: 'Criar conta',
    haveAccount: 'Já tenho conta',
    createAccount: 'Criar uma conta'
  },
  profile: {
    home: 'Início',
    logout: 'Sair',
    eyebrow: 'PERFIL',
    memberSince: '{{email}} · membro desde {{date}}',
    addPhoto: 'Adicionar foto',
    changePhoto: 'Trocar foto',
    removePhoto: 'Remover foto',
    saving: 'Salvando...',
    saveChanges: 'Salvar alterações',
    updated: 'Perfil atualizado.',
    friendsEyebrow: 'AMIGOS',
    friendsTitle: 'Seus amigos',
    friendPlaceholder: 'Nome de jogador do amigo',
    sendRequest: 'Enviar solicitação',
    requestSent: 'Solicitação enviada para {{username}}. A amizade começa quando ela for aceita.',
    friends: 'Amigos',
    noFriends: 'Você ainda não tem amigos. Envie uma solicitação para começar.',
    confirmRemoveFriend: 'Remover {{username}} dos seus amigos?',
    removeFriend: 'Remover',
    historyEyebrow: 'HISTÓRICO',
    historyTitle: 'Suas partidas',
    noGames: 'Suas partidas contra o Stockfish aparecem aqui quando terminam.',
    review: 'Revisar',
    deleteGame: 'Excluir',
    confirmDeleteGame: 'Excluir esta partida do histórico?'
  },
  friends: {
    title: 'Amigos',
    received: 'Solicitações recebidas',
    sent: 'Solicitações enviadas',
    yours: 'Seus amigos',
    accept: 'Aceitar',
    decline: 'Recusar',
    waiting: 'Aguardando resposta',
    online: 'Online',
    offline: 'Offline',
    onlineCount: '{{online}} online de {{total}}',
    close: 'Fechar lista de amigos',
    none: 'Você ainda não tem amigos. Envie uma solicitação abaixo.',
    usernamePlaceholder: 'Nome de jogador',
    usernameLabel: 'Nome de jogador para enviar a solicitação',
    add: 'Adicionar',
    sentTo: 'Solicitação enviada para {{username}}.',
    pending_one: '{{count}} solicitação pendente',
    pending_other: '{{count}} solicitações pendentes'
  },
  image: {
    notAnImage: 'Escolha um arquivo de imagem.',
    unreadable: 'Não foi possível ler esta imagem.',
    unprocessable: 'Não foi possível processar a imagem.'
  },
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
