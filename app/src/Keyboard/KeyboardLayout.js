import pick from 'lodash/pick'
import PropTypes from 'prop-types'
import { useCallback, useMemo, useState } from 'react'

import BindingEditor from '../BindingEditor/BindingEditor'
import Key from './Keys/Key'

const position = key => pick(key, ['x', 'y'])
const rotation = key => {
  const { rx, ry, r } = key
  return { x: rx, y: ry, a: r }
}
const size = key => {
  const { w = 1, u = w, h = 1 } = key
  return { u, h }
}

function KeyboardLayout(props) {
  const { layout, bindings, onUpdate } = props
  // { keyIndex, field } while the binding editor popup is open
  const [editing, setEditing] = useState(null)

  const normalized = layout.map((_, i) => (
    bindings[i] || {
      value: '&none',
      params: []
    }
  ))

  const handleUpdateBind = useMemo(() => function(keyIndex, updateBinding) {
    onUpdate([
      ...normalized.slice(0, keyIndex),
      updateBinding,
      ...normalized.slice(keyIndex + 1)
    ])
  }, [normalized, onUpdate])

  const handleCancel = useCallback(() => setEditing(null), [])

  return (
    <div style={{ position: 'relative' }}>
      {layout.map((key, i) => (
        <Key
          key={i}
          position={position(key)}
          rotation={rotation(key)}
          size={size(key)}
          label={key.label}
          value={normalized[i].value}
          params={normalized[i].params}
          onEdit={field => setEditing({ keyIndex: i, field })}
        />
      ))}

      {editing && (
        <BindingEditor
          layout={layout}
          keyIndex={editing.keyIndex}
          binding={normalized[editing.keyIndex]}
          initialField={editing.field}
          onApply={binding => {
            handleUpdateBind(editing.keyIndex, binding)
            setEditing(null)
          }}
          onCancel={handleCancel}
        />
      )}
    </div>
  )
}

KeyboardLayout.propTypes = {
  layout: PropTypes.array.isRequired,
  bindings: PropTypes.array.isRequired,
  onUpdate: PropTypes.func.isRequired
}

export default KeyboardLayout
