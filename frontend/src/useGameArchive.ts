import { useCallback, useEffect, useRef, useState } from 'react'
import { openAnalysis, saveAnalysisEngine, saveAnalysisText } from './api/analyses'
import type { AnalysisTarget, SavedAnalysis, SavedCoachText, SavedMoveAnalysis, SavedReportContext } from './api/analyses'
import type { GameStats } from './api/report'

// Stockfish's part of an analysis, as the screen has it.
export interface EngineSnapshot {
  moves: SavedMoveAnalysis[]
  stats: GameStats | null
  opponent_stats: GameStats | null
  report_context: SavedReportContext | null
}

// Engine results are saved this long after the last change: an imported game's analysis changes with each move.
const ENGINE_SAVE_DELAY_MS = 1000

// The saved analysis of the game on a screen (signed in only): `open` finds or creates its record and returns what
// was saved; from then on the screen's results are saved as they come. Texts written before the record exists (a
// game against Stockfish gets its id when it ends) wait for it. A failed save is reported, never thrown: the
// analysis stays on screen, and what was not saved is worked out again the next time.
export function useGameArchive() {
  const idRef = useRef<number | null>(null)
  const [attached, setAttached] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const queuedTextsRef = useRef<SavedCoachText[]>([])
  const pendingEngineRef = useRef<EngineSnapshot | null>(null)
  const timerRef = useRef<number | null>(null)

  const failed = useCallback((err: unknown) => {
    console.error('Could not save the analysis:', err)
    setSaveFailed(true)
  }, [])

  const sendText = useCallback(
    (id: number, text: SavedCoachText) => saveAnalysisText(id, text).catch(failed),
    [failed]
  )

  const flushEngine = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const snapshot = pendingEngineRef.current
    const id = idRef.current
    if (!snapshot || id === null) return
    pendingEngineRef.current = null
    saveAnalysisEngine(id, snapshot).catch(failed)
  }, [failed])

  // The game's record, with what was saved on it; null when it could not be opened (the screen then works
  // everything out, as without an account).
  const open = useCallback(
    async (target: AnalysisTarget): Promise<SavedAnalysis | null> => {
      try {
        const analysis = await openAnalysis(target)
        idRef.current = analysis.id
        setAttached(true)
        const queued = queuedTextsRef.current
        queuedTextsRef.current = []
        queued.forEach(text => void sendText(analysis.id, text))
        return analysis
      } catch (err) {
        failed(err)
        return null
      }
    },
    [failed, sendText]
  )

  const saveText = useCallback(
    (text: SavedCoachText) => {
      const id = idRef.current
      if (id === null) queuedTextsRef.current.push(text)
      else void sendText(id, text)
    },
    [sendText]
  )

  const saveEngine = useCallback(
    (snapshot: EngineSnapshot) => {
      if (idRef.current === null) return
      pendingEngineRef.current = snapshot
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(flushEngine, ENGINE_SAVE_DELAY_MS)
    },
    [flushEngine]
  )

  // Leaving the screen saves what is still waiting.
  useEffect(() => flushEngine, [flushEngine])

  return { open, attached, saveFailed, saveText, saveEngine }
}
