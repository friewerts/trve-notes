import { Music2 } from 'lucide-react'
import type { Piece } from '../../lib/db'
import { useThumbUrl } from '../../lib/hooks'

/** Thumbnail of the first page; ABC pieces get a drawn "mini score". */
export function PieceThumb({ piece, className = 'card-thumb', children }: { piece: Piece; className?: string; children?: React.ReactNode }) {
  const url = useThumbUrl(piece.id)
  return (
    <div className={className}>
      {url ? (
        <img src={url} alt="" loading="lazy" decoding="async" draggable={false} />
      ) : piece.kind === 'abc' ? (
        <div className="thumb-abc" aria-hidden>
          {className === 'card-thumb' && <div className="t">{piece.title}</div>}
          <div className="staff" />
          <div className="staff" />
          <div className="staff" />
          <div className="staff" />
        </div>
      ) : (
        <div className="thumb-fallback" aria-hidden>
          <Music2 />
        </div>
      )}
      {children}
    </div>
  )
}
