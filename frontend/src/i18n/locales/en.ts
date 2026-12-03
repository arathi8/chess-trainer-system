import type { Messages } from './pt'

// The interface in English: the same keys as pt.ts, which the type enforces.
export const en: Messages = {
  language: {
    label: 'Language',
    pt: 'Português',
    en: 'English'
  },
  classification: {
    best: 'Best move',
    good: 'Good move',
    inaccuracy: 'Inaccuracy',
    mistake: 'Mistake',
    blunder: 'Blunder'
  },
  phase: {
    opening: 'Opening',
    middlegame: 'Middlegame',
    endgame: 'Endgame'
  },
  tag: {
    hung_piece: 'hanging piece',
    missed_capture: 'missed capture',
    missed_check: 'missed check',
    missed_mate: 'missed mate',
    allowed_mate: 'allowed mate',
    walked_into_tactic: 'walked into a tactic'
  },
  evaluation: {
    mate: 'Mate in {{moves}}'
  },
  outcome: {
    checkmate_won: 'Checkmate: you won!',
    checkmate_lost: 'Checkmate: you lost',
    stalemate: 'Draw by stalemate',
    threefold_repetition: 'Draw by repetition',
    insufficient_material: 'Draw by insufficient material',
    draw: 'Draw',
    resignation: 'You resigned',
    stopped: 'You ended the game',
    ended: 'Game over',
    imported_white: 'Imported game: White won',
    imported_black: 'Imported game: Black won',
    imported_draw: 'Imported game: draw',
    imported: 'Imported game'
  },
  errors: {
    generic: 'Something went wrong. Please try again.',
    network: 'Could not connect to the server.',
    unexpected: 'Unexpected server error ({{status}}).',
    validation_error: 'Check these fields: {{fields}}.',
    invalid_position: 'Invalid position, or the game is already over.',
    engine_error: 'Stockfish failed to answer.',
    analysis_failed: 'The move could not be analysed. Check the position, the move or the Stockfish installation.',
    no_analysed_moves: 'There are no analysed moves for the report.',
    invalid_move_data: 'The data of the analysed moves is invalid.',
    invalid_game_stats: 'The game statistics are incomplete.',
    unknown_opening: 'Unknown opening: {{name}}.',
    not_in_theory: 'That move is not part of this opening\'s theory.',
    llm_not_configured: 'Set up an LLM (provider and API key) to use the coach.',
    llm_provider_error: 'The LLM provider rejected the request: {{message}}',
    llm_configuration_error: 'The LLM settings are invalid: {{message}}',
    email_taken: 'This email is already registered.',
    username_taken: 'This player name is already in use.',
    account_taken: 'Email or player name already registered.',
    invalid_credentials: 'Invalid email or password.',
    not_authenticated: 'Your session has expired. Please log in again.',
    null_fields: 'The fields sent cannot be empty.',
    game_not_found: 'Game not found.',
    invalid_pgn: 'Invalid PGN.',
    user_not_found: 'User not found.',
    friend_not_found: 'Friend not found.',
    cannot_befriend_self: 'You cannot add yourself as a friend.',
    already_friends: 'You are already friends.',
    request_already_sent: 'You already sent a request to this user.',
    request_already_received: '{{username}} already sent you a request. Accept it among the received ones.',
    request_not_found: 'Request not found.',
    request_not_received: 'Only the user who received the request can accept it.',
    photo_too_large: 'The photo must be at most {{max_mb}} MB.',
    photo_type: 'Send a JPEG, PNG or WebP image.',
    no_photo: 'You have no profile photo.',
    unknown_provider: 'Unknown provider.',
    invalid_base_url: 'The base URL must start with http:// or https://.',
    api_key_required: "Enter this provider's API key."
  },
  fields: {
    username: 'player name',
    real_name: 'name',
    age: 'age',
    email: 'email',
    password: 'password',
    provider: 'provider',
    api_key: 'API key',
    model: 'model',
    base_url: 'base URL'
  }
}
