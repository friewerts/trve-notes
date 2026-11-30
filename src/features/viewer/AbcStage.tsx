import { memo, useCallback, useImperativeHandle, useRef, useState, type Ref } from 'react'
import type { TuneObject } from 'abcjs'
import { Minus, Pause, Play, Plus } from 'lucide-react'
import type { Piece } from '../../lib/db'
import type { Settings } from '../../lib/settings'
import { AbcSheet, useAbcPlayer } from '../../components/AbcSheet'
import { useFeedback } from '../../components/feedback'
import type { StageHandle } from './PagedStage'

interface Props {
  piece: Piece
  settings: Settings
  apiRef: Ref<StageHandle>
  onBoundary: (dir: 'next' | 'prev') => boolean
  onTapCenter: () => void
  onTurn: () => void
  onChromeInteract?: () => void
}

/** Viewer for pieces stored as ABC notation (folk tunes, generated exercises). */
function AbcStageImpl({ piece, settings, apiRef, onBoundary, onTapCenter, onTurn, onChromeInteract }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1.15)
  const [tune, setTune] = useState<TuneObject | null>(null)
  const player = useAbcPlayer()
  const { toast } = useFeedback()
  const down = useRef<{ x: number; y: number; t: number } | null>(null)

  const scrollBy = useCallback(
    (dir: 1 | -1) => {
      const el = scroller.current
      if (!el) return
      const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 2
      const atStart = el.scrollTop <= 1
      if ((dir > 0 && atEnd) || (dir < 0 && atStart)) {
        onBoundary(dir > 0 ? 'next' : 'prev')
        return
      }
      el.scrollBy({ top: dir * el.clientHeight * 0.85, behavior: 'smooth' })
      onTurn()
    },
    [onBoundary, onTurn],
  )

  useImperativeHandle(
    apiRef,
    () => ({
      next: () => scrollBy(1),
      prev: () => scrollBy(-1),
      first: () => scroller.current?.scrollTo({ top: 0, behavior: 'smooth' }),
      last: () => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }),
      goTo: () => scroller.current?.scrollTo({ top: 0 }),
      resetZoom: () => setZoom(1.15),
    }),
    [scrollBy],
  )

  const togglePlay = async () => {
    if (player.state !== 'idle') return player.stop()
    if (!tune) return
    try {
      await player.play(tune, { transpose: piece.abcTranspose ?? 0, bpm: piece.tempo || undefined })
    } catch (err) {
      toast((err as Error).message || 'Wiedergabe nicht möglich (offline?)')
    }
  }

  return (
    <>
      <div
        ref={scroller}
        className="abc-stage"
        onPointerDown={(e) => (down.current = { x: e.clientX, y: e.clientY, t: performance.now() })}
        onPointerUp={(e) => {
          const d = down.current
          down.current = null
          if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10 || performance.now() - d.t > 600) return
          const rect = e.currentTarget.getBoundingClientRect()
          const rx = (e.clientX - rect.left) / rect.width
          if (settings.tapMode === 'sides' && rx < 0.3) scrollBy(-1)
          else if (settings.tapMode === 'sides' && rx > 0.7) scrollBy(1)
          else onTapCenter()
        }}
      >
        <AbcSheet abc={piece.abc ?? ''} zoom={zoom} className="abc-sheet" onRendered={setTune} />
      </div>
      <div
        className="v-bottom"
        onPointerDown={(e) => {
          e.stopPropagation()
          onChromeInteract?.()
        }}
      >
        <div className="v-bottom-row">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void togglePlay()} disabled={!tune}>
            {player.state === 'playing' ? <Pause /> : <Play />}
            {player.state === 'loading' ? 'Lädt …' : player.state === 'playing' ? 'Stopp' : 'Anhören'}
          </button>
          <div className="stepper" role="group" aria-label="Notengröße">
            <button type="button" className="icon-btn" aria-label="Kleiner" onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.15).toFixed(2)))}>
              <Minus />
            </button>
            <output style={{ minWidth: 56 }}>{Math.round(zoom * 100)} %</output>
            <button type="button" className="icon-btn" aria-label="Größer" onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.15).toFixed(2)))}>
              <Plus />
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

/** Memoised: the viewer re-renders on every metronome beat. */
export const AbcStage = memo(AbcStageImpl)
