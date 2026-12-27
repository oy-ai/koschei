/** Native viewBox side of the Koschei mark (square, user units). */
export const KOSCHEI_MARK_VIEWBOX = 24

/** Egg outline of the mark: the egg of koschei/branding/assets/icon.svg, wider at the bottom. */
export const KOSCHEI_MARK_EGG_PATH = 'M12 5.5C8.9 5.5 6.6 9.6 6.6 13.3C6.6 17.2 8.9 19.9 12 19.9C15.1 19.9 17.4 17.2 17.4 13.3C17.4 9.6 15.1 5.5 12 5.5Z'

/** Needle stroke of the mark, from the point at the lower left to the eye at the upper right. */
export const KOSCHEI_MARK_NEEDLE = { x1: 7.2, y1: 18.7, x2: 17.3, y2: 5.3 } as const

/** Presentation a host slot requests for the mark. */
export interface KoscheiMarkProps {
  /** Width and height in px (default 24). */
  size?: number | undefined
  /** Host class preserving the surrounding geometry. */
  className?: string | undefined
}

/**
 * Render the Koschei mark: an egg pierced by a needle, drawn in `currentColor`.
 * @param props - Requested size and host class.
 * @returns the mark svg (aria-hidden; the product name carries the accessible label).
 */
export function KoscheiMark({ size = 24, className }: KoscheiMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      className={className}
      viewBox={`0 0 ${KOSCHEI_MARK_VIEWBOX} ${KOSCHEI_MARK_VIEWBOX}`}
      fill="none"
      aria-hidden="true"
    >
      <path d={KOSCHEI_MARK_EGG_PATH} stroke="currentColor" strokeWidth={1.8} />
      <line {...KOSCHEI_MARK_NEEDLE} stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" />
    </svg>
  )
}

/**
 * Render the product name beside the sidebar mark.
 * @returns the product name.
 */
export function KoscheiName() {
  return <span style={{ fontSize: 17, fontWeight: 600, letterSpacing: '0.01em', lineHeight: '24px' }}>Koschei</span>
}
