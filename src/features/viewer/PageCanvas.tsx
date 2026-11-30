import { memo, useEffect, useRef, useState, type CSSProperties } from 'react'
import type { CropBox } from '../../lib/db'
import type { SheetDoc } from '../../lib/sheetdoc'
import { Spinner } from '../../components/ui'
import { pixelRatioFor, renderQueue } from './renderQueue'

interface Props {
  doc: SheetDoc
  index: number
  width: number
  height: number
  /** undefined = crop not known yet (wait), null = no crop */
  crop: CropBox | null | undefined
  priority: number
  /** Extra resolution multiplier while zoomed in. */
  quality?: number
  className?: string
  style?: CSSProperties
  showSpinner?: boolean
}

function PageCanvasImpl({ doc, index, width, height, crop, priority, quality = 1, className, style, showSpinner = true }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const priorityRef = useRef(priority)
  const [ready, setReady] = useState(false)
  priorityRef.current = priority

  const cropKey = crop === undefined ? 'pending' : crop === null ? 'none' : `${crop.x0},${crop.y0},${crop.x1},${crop.y1}`

  useEffect(() => {
    if (crop === undefined || width < 2 || height < 2) return
    const controller = new AbortController()
    renderQueue.add({
      priority: () => priorityRef.current,
      signal: controller.signal,
      run: async () => {
        if (controller.signal.aborted) return
        const size = await doc.loadPageSize(index)
        const fraction = crop ? crop.x1 - crop.x0 : 1
        const dpr = pixelRatioFor(width, height, quality)
        const scale = (width * dpr) / (size.w * fraction)
        const tmp = document.createElement('canvas')
        try {
          await doc.render(index, tmp, { scale, crop, signal: controller.signal })
          const canvas = canvasRef.current
          if (!canvas || controller.signal.aborted) return
          canvas.width = tmp.width
          canvas.height = tmp.height
          canvas.getContext('2d')?.drawImage(tmp, 0, 0)
          setReady(true)
        } finally {
          tmp.width = 0
          tmp.height = 0
        }
      },
    })
    return () => controller.abort()
  }, [doc, index, width, height, cropKey, quality])

  useEffect(() => {
    const canvas = canvasRef.current
    return () => {
      // Free the bitmap memory right away (important on iPad).
      if (canvas) {
        canvas.width = 0
        canvas.height = 0
      }
    }
  }, [])

  return (
    <div className={className} style={{ width, height, ...style }}>
      <canvas ref={canvasRef} aria-hidden />
      {!ready && showSpinner && (
        <div className="page-loading">
          <Spinner size={22} />
        </div>
      )}
    </div>
  )
}

export const PageCanvas = memo(PageCanvasImpl)
