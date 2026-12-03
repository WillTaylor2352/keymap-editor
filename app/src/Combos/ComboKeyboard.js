import PropTypes from 'prop-types'
import { useMemo } from 'react'

import { formatNode, hydrate } from '../BindingEditor/fields'
import { getKeyStyles } from '../key-units'
import { useFitScale, useLayoutBox } from '../hooks'
import styles from './styles.module.css'

function legend (binding, sources) {
  if (!binding) return ''
  const hydrated = hydrate(binding, sources)
  const params = (hydrated.params || []).map(formatNode).join(' ')
  return params || String(binding.value || '').replace(/^&/, '')
}

/**
 * Keyboard for picking a combo's keys: each key shows its legend on the
 * chosen layer; keys in the combo are highlighted. Click toggles a key.
 */
function ComboKeyboard (props) {
  const { layout, bindings, sources, selected, onToggle, disabled } = props
  const bbox = useLayoutBox(layout)
  const { stageRef, scale } = useFitScale(bbox, { padding: 8, bottomReserve: 360, min: 0.5, max: 1.6 })
  const selectedSet = useMemo(() => new Set(selected), [selected])

  return (
    <div className={styles.keyboardStage} ref={stageRef}>
      <div style={{ width: `${bbox.x * scale}px`, height: `${bbox.y * scale}px` }}>
        <div
          className={styles.keyboard}
          style={{
            width: `${bbox.x}px`,
            height: `${bbox.y}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left'
          }}
        >
          {layout.map((key, i) => {
            const isSelected = selectedSet.has(i)
            const text = legend(bindings[i], sources)
            return (
              <button
                key={i}
                type="button"
                disabled={disabled}
                className={isSelected ? styles.comboKeySelected : styles.comboKey}
                style={getKeyStyles(
                  { x: key.x, y: key.y },
                  { u: key.u || key.w || 1, h: key.h || 1 },
                  { x: key.rx, y: key.ry, a: key.r }
                )}
                aria-pressed={isSelected}
                title={`Key ${i}: ${text}`}
                onClick={() => onToggle(i)}
              >
                <span className={styles.keyIndex}>{i}</span>
                <span className={styles.keyLegend}>{text}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

ComboKeyboard.propTypes = {
  layout: PropTypes.array.isRequired,
  bindings: PropTypes.array.isRequired,
  sources: PropTypes.object.isRequired,
  selected: PropTypes.arrayOf(PropTypes.number).isRequired,
  onToggle: PropTypes.func.isRequired,
  disabled: PropTypes.bool
}

export default ComboKeyboard
