import PropTypes from 'prop-types'
import { useMemo } from 'react'

import { getComputedParams } from '../key-units'
import { formatNode } from './fields'
import styles from './styles.module.css'

const MAP_SCALE = 24 / 70 // ~24px per 1u key in the mini map

/** Mini keyboard map with the edited key highlighted, an arrow, and a large key preview. */
function KeyPreview (props) {
  const { layout, keyIndex, hydrated } = props

  const keys = useMemo(() => layout.map(key => {
    const { x, y, u, h, a, rx, ry } = getComputedParams(
      { x: key.x, y: key.y },
      { u: key.u || key.w || 1, h: key.h || 1 },
      { x: key.rx, y: key.ry, a: key.r }
    )
    return {
      left: x * MAP_SCALE,
      top: y * MAP_SCALE,
      width: u * MAP_SCALE,
      height: h * MAP_SCALE,
      transformOrigin: `${rx * MAP_SCALE}px ${ry * MAP_SCALE}px`,
      transform: `rotate(${a}deg)`
    }
  }), [layout])

  const size = keys.reduce((box, key) => ({
    width: Math.max(box.width, key.left + key.width),
    height: Math.max(box.height, key.top + key.height)
  }), { width: 0, height: 0 })

  const label = (hydrated.params || []).map(formatNode).join(' ')
  // One key (layers) or several (a combo's key positions)
  const highlighted = new Set([].concat(keyIndex))

  return (
    <div className={styles.preview}>
      <div className={styles.miniMap} style={size} aria-hidden="true">
        {keys.map((style, i) => (
          <span
            key={i}
            className={highlighted.has(i) ? styles.miniKeyActive : styles.miniKey}
            style={style}
          />
        ))}
      </div>
      <Icon />
      <div className={styles.bigKey} title={`${hydrated.value} ${label}`.trim()}>
        <span className={styles.bigKeyBehaviour}>{hydrated.value}</span>
        <span className={styles.bigKeyLabel}>{label}</span>
      </div>
    </div>
  )
}

function Icon () {
  return <span className={`fa fa-arrow-right ${styles.arrow}`} aria-hidden="true" />
}

KeyPreview.propTypes = {
  layout: PropTypes.array.isRequired,
  keyIndex: PropTypes.oneOfType([
    PropTypes.number,
    PropTypes.arrayOf(PropTypes.number)
  ]).isRequired,
  hydrated: PropTypes.object.isRequired
}

export default KeyPreview
