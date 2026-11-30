import { useCallback, useEffect, useRef, useState } from 'react'
import type { TuneObject, MidiBuffer, TimingCallbacks } from 'abcjs'
import { KEEP_LINES_MARKER, loadAbcjs } from '../lib/abc'
import { useElementSize } from '../lib/hooks'

interface Props {
  abc: string
  /** 1 = fit to width; larger values give bigger notes and fewer bars per line. */
  zoom?: number
  className?: string
  onRendered?: (tune: TuneObject | null) => void
}

/** Renders ABC notation as engraved sheet music that reflows with the screen width. */
export function AbcSheet({ abc, zoom = 1, className = 'paper', onRendered }: Props) {
  const [wrapRef, size] = useElementSize<HTMLDivElement>()
  const target = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const onRenderedRef = useRef(onRendered)
  onRenderedRef.current = onRendered

  useEffect(() => {
    const el = target.current
    if (!el || size.width < 50) return
    let cancelled = false
    void loadAbcjs().then((abcjs) => {
      if (cancelled) return
      const keepLines = abc.includes(KEEP_LINES_MARKER)
      const staffwidth = Math.max(260, Math.floor(size.width / zoom) - 24)
      const perLine = staffwidth < 380 ? 2 : staffwidth < 640 ? 3 : 4
      try {
        const tunes = abcjs.renderAbc(el, abc, {
          add_classes: true,
          responsive: 'resize',
          staffwidth,
          paddingtop: 4,
          paddingbottom: 8,
          paddingleft: 0,
          paddingright: 0,
          ...(keepLines ? {} : { wrap: { minSpacing: 1.7, maxSpacing: 2.7, preferredMeasuresPerLine: perLine } }),
        })
        setError(null)
        onRenderedRef.current?.(tunes[0] ?? null)
      } catch (err) {
        console.error(err)
        setError('Diese Noten konnten nicht dargestellt werden.')
        onRenderedRef.current?.(null)
      }
    })
    return () => {
      cancelled = true
    }
  }, [abc, zoom, size.width])

  return (
    <div ref={wrapRef} className={className}>
      <div ref={target} />
      {error && <p className="hint">{error}</p>}
    </div>
  )
}

type PlayState = 'idle' | 'loading' | 'playing'

/** Plays rendered ABC with a trombone sound and highlights the current notes. */
export function useAbcPlayer() {
  const [state, setState] = useState<PlayState>('idle')
  const synth = useRef<MidiBuffer | null>(null)
  const timing = useRef<TimingCallbacks | null>(null)
  const highlighted = useRef<Element[]>([])
  const token = useRef(0)

  const clearHighlight = () => {
    highlighted.current.forEach((el) => el.classList.remove('abcjs-note_playing'))
    highlighted.current = []
  }

  const stop = useCallback(() => {
    token.current++
    try {
      synth.current?.stop()
    } catch {
      /* already stopped */
    }
    timing.current?.stop()
    synth.current = null
    timing.current = null
    clearHighlight()
    setState('idle')
  }, [])

  const play = useCallback(
    async (tune: TuneObject, opts: { transpose?: number; bpm?: number } = {}) => {
      stop()
      const my = ++token.current
      setState('loading')
      try {
        const abcjs = await loadAbcjs()
        if (!abcjs.synth.supportsAudio()) throw new Error('Audio wird von diesem Browser nicht unterstützt.')
        const buffer = new abcjs.synth.CreateSynth()
        const qpm = opts.bpm && opts.bpm > 0 ? opts.bpm : undefined
        await buffer.init({
          visualObj: tune,
          options: {
            program: 57, // trombone
            midiTranspose: opts.transpose ?? 0,
            ...(qpm ? { qpm } : {}),
            onEnded: () => {
              if (token.current === my) stop()
            },
          },
        })
        await buffer.prime()
        if (token.current !== my) return
        synth.current = buffer
        const t = new abcjs.TimingCallbacks(tune, {
          ...(qpm ? { qpm } : {}),
          eventCallback: (ev) => {
            clearHighlight()
            if (!ev) return undefined
            for (const group of ev.elements ?? []) {
              for (const el of group) {
                el.classList.add('abcjs-note_playing')
                highlighted.current.push(el)
              }
            }
            return undefined
          },
        })
        timing.current = t
        buffer.start()
        t.start()
        setState('playing')
      } catch (err) {
        if (token.current === my) {
          setState('idle')
          throw err
        }
      }
    },
    [stop],
  )

  useEffect(() => () => stop(), [stop])

  return { state, play, stop }
}
