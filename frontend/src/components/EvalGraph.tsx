import { useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { classificationOf } from '../chess/classifications'
import { evaluationBar, moveNumberLabel, winPercent } from '../chess/utils'
import { evaluationLabel } from '../i18n/labels'

// One position of the game for the graph: the start (ply -1) or the one after the move at `ply`.
export interface EvalGraphPoint {
  ply: number
  san: string | null
  fen: string
  // Stockfish's evaluation of the position (White's point of view); null where the engine has not looked.
  evaluation: string | null
  // The move's classification code, when it is one the report is about (a dot marks the weaker ones).
  classification: string | null
}

interface EvalGraphProps {
  points: EvalGraphPoint[]
  // The position on the board (its ply), marked with a line; null when the board is off the game's moves.
  currentPly: number | null
  onSelect: (ply: number) => void
}

// Plot geometry, in the SVG's own units (it scales to the report's width).
const W = 360
const H = 128
const LEFT = 24
const RIGHT = 6
const TOP = 6
const BOTTOM = 18
const PLOT_W = W - LEFT - RIGHT
const PLOT_H = H - TOP - BOTTOM

// The evaluations labelled on the y axis, in pawns; placed by the same Win% curve the bar and the area use.
const Y_TICKS = [5, 2, 0, -2, -5]
// The classifications a dot marks, as lichess marks them.
const MARKED = new Set(['Inaccuracy', 'Mistake', 'Blunder'])

const yOf = (white: number) => TOP + PLOT_H * (1 - white / 100)

// Every so many moves, a labelled tick on the x axis (at most about eight).
const moveStep = (moves: number) => [1, 2, 5, 10, 20, 50].find(step => moves / step <= 8) ?? 100

// The game's evaluation move by move, as on lichess: White's winning chances as a light area rising from the
// bottom (the midline is equality), the weaker moves marked, a crosshair with the move and its evaluation, and a
// click (or Enter) that shows the position. Positions the engine has not looked at leave a gap.
export default function EvalGraph({ points, currentPly, onSelect }: EvalGraphProps) {
  const { t } = useTranslation()
  const [hover, setHover] = useState<number | null>(null)

  const bars = points.map(point => (point.evaluation ? evaluationBar(point.evaluation, point.fen) : null))
  if (bars.filter(Boolean).length < 2) return null

  const last = points.length - 1
  const xOf = (index: number) => LEFT + (last > 0 ? (PLOT_W * index) / last : 0)

  // Runs of consecutive evaluated positions: each one an area and a line; a missing evaluation breaks them.
  const runs: number[][] = []
  bars.forEach((bar, index) => {
    if (!bar) return
    const run = runs[runs.length - 1]
    if (run && run[run.length - 1] === index - 1) run.push(index)
    else runs.push([index])
  })
  const line = (run: number[]) => run.map((index, i) => `${i ? 'L' : 'M'}${xOf(index)},${yOf(bars[index]!.white)}`).join('')
  const area = (run: number[]) =>
    `M${xOf(run[0])},${yOf(0)}${run.map(index => `L${xOf(index)},${yOf(bars[index]!.white)}`).join('')}L${xOf(run[run.length - 1])},${yOf(0)}Z`

  // Full-move ticks: White's move n is the point after ply 2n-2.
  const moves = Math.ceil((points[last].ply + 1) / 2)
  const step = moveStep(moves)
  const xTicks: { index: number; move: number }[] = []
  for (let move = step; move <= moves; move += step) {
    const index = points.findIndex(point => point.ply === 2 * move - 2)
    if (index >= 0) xTicks.push({ index, move })
  }

  // The pointer picks the nearest position: aiming at a column, never at the line.
  const pick = (event: MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - box.left) / box.width) * W
    return Math.max(0, Math.min(last, Math.round(((x - LEFT) / PLOT_W) * last)))
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = hover ?? 0
    if (event.key === 'ArrowRight') setHover(Math.min(last, at + 1))
    else if (event.key === 'ArrowLeft') setHover(Math.max(0, at - 1))
    else if (event.key === 'Enter' && hover !== null) onSelect(points[hover].ply)
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  const shown = hover !== null ? points[hover] : null
  const shownBar = hover !== null ? bars[hover] : null
  const shownClass = shown?.classification ? classificationOf(shown.classification) : undefined
  const currentIndex = currentPly === null ? -1 : points.findIndex(point => point.ply === currentPly)
  const hasGaps = bars.some(bar => !bar)

  return (
    <div className="eval-graph">
      <span className="eyebrow small">{t('report.evalGraph')}</span>
      <div
        className="eval-graph-plot"
        tabIndex={0}
        role="img"
        aria-label={t('report.evalGraphLabel')}
        onKeyDown={onKeyDown}
        onBlur={() => setHover(null)}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          onPointerMove={event => setHover(pick(event))}
          onPointerLeave={() => setHover(null)}
          onClick={event => onSelect(points[pick(event)].ply)}
        >
          <rect className="eval-graph-black" x={LEFT} y={TOP} width={PLOT_W} height={PLOT_H} />
          {runs.map(run => <path key={`a${run[0]}`} className="eval-graph-white" d={area(run)} />)}
          {Y_TICKS.map(pawns => (
            <g key={pawns}>
              <line
                className={pawns === 0 ? 'eval-graph-mid' : 'eval-graph-grid'}
                x1={LEFT}
                x2={W - RIGHT}
                y1={yOf(winPercent(pawns * 100))}
                y2={yOf(winPercent(pawns * 100))}
              />
              <text className="eval-graph-axis" x={LEFT - 4} y={yOf(winPercent(pawns * 100)) + 3} textAnchor="end">
                {pawns > 0 ? `+${pawns}` : pawns}
              </text>
            </g>
          ))}
          {xTicks.map(({ index, move }) => (
            <text key={move} className="eval-graph-axis" x={xOf(index)} y={H - 5} textAnchor="middle">{move}</text>
          ))}
          {runs.map(run => <path key={`l${run[0]}`} className="eval-graph-line" d={line(run)} />)}
          {currentIndex >= 0 && (
            <line className="eval-graph-current" x1={xOf(currentIndex)} x2={xOf(currentIndex)} y1={TOP} y2={TOP + PLOT_H} />
          )}
          {hover !== null && (
            <line className="eval-graph-cross" x1={xOf(hover)} x2={xOf(hover)} y1={TOP} y2={TOP + PLOT_H} />
          )}
          {points.map((point, index) => {
            const bar = bars[index]
            const marked = bar && point.classification && MARKED.has(point.classification) && classificationOf(point.classification)
            return marked ? (
              <circle key={point.ply} className={`eval-graph-dot ${marked.countClass}`} cx={xOf(index)} cy={yOf(bar.white)} r={3.2} />
            ) : null
          })}
        </svg>
        {shown && (
          <div
            className={`eval-graph-tip${hover !== null && hover > last / 2 ? ' left' : ''}`}
            style={{ left: `${(xOf(hover!) / W) * 100}%` }}
          >
            <b>{shownBar && shown.evaluation ? evaluationLabel(t, shown.evaluation) : t('report.evalGraphMissing')}</b>
            <span>
              {shown.san ? `${moveNumberLabel(shown.ply)} ${shown.san}` : t('report.evalGraphStart')}
              {shownClass && ` · ${t(`classification.${shownClass.id}`)}`}
            </span>
          </div>
        )}
      </div>
      <small className="eval-graph-note">{t(hasGaps ? 'report.evalGraphGaps' : 'report.evalGraphHint')}</small>
    </div>
  )
}
