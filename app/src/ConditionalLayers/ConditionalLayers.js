import PropTypes from 'prop-types'
import { useContext } from 'react'

import Icon from '../Common/Icon'
import { DefinitionsContext } from '../providers'
import { checkConditionalLayer, uniqueName } from './warnings'
import styles from './styles.module.css'

/**
 * Conditional layers tab: "when these layers are active → activate this
 * layer" (zmk,conditional-layers). Wording follows the hosted editor.
 */
function ConditionalLayers (props) {
  const { keymap, onUpdate } = props
  const { behaviours } = useContext(DefinitionsContext)
  const items = keymap.conditional_layers || []
  const layerNames = keymap.layer_names || []

  function update (nextItems) {
    onUpdate({ ...keymap, conditional_layers: nextItems })
  }

  function updateItem (index, changes) {
    update(items.map((item, i) => (i === index ? { ...item, ...changes } : item)))
  }

  function toggleIfLayer (index, layer) {
    const current = items[index].if_layers || []
    const next = current.includes(layer)
      ? current.filter(l => l !== layer)
      : [...current, layer].sort((a, b) => a - b)
    updateItem(index, { if_layers: next })
  }

  function handleAdd () {
    update([...items, { name: uniqueName(items), if_layers: [], then_layer: null }])
  }

  function handleDelete (index) {
    const name = items[index].name
    if (window.confirm(`Delete conditional layer "${name}"?`)) {
      update(items.filter((_, i) => i !== index))
    }
  }

  const layerLabel = i => `${i} · ${layerNames[i] || `Layer ${i}`}`

  return (
    <div className={styles.panel} role="tabpanel">
      <header className={styles.intro}>
        <h2>Conditional layers</h2>
        <p>
          A conditional layer turns on automatically while <em>all</em> of the
          layers in its condition are active, and turns off as soon as any of
          them isn&apos;t. The classic use is a &quot;tri-layer&quot;: holding
          Lower and Raise together activates an Adjust layer.
        </p>
      </header>

      {items.length === 0 && (
        <p className={styles.empty}>This keymap has no conditional layers yet.</p>
      )}

      <ol className={styles.list}>
        {items.map((item, index) => {
          const problems = checkConditionalLayer(item, items, keymap, behaviours.indexed)

          return (
            <li key={index} className={styles.card}>
              <div className={styles.cardHeader}>
                <label className={styles.nameField}>
                  <span className={styles.fieldLabel}>Condition name</span>
                  <input
                    type="text"
                    value={item.name}
                    disabled={item.unresolved}
                    spellCheck={false}
                    onChange={event => updateItem(index, {
                      name: event.target.value.replace(/\s+/g, '_')
                    })}
                  />
                </label>
                <button
                  type="button"
                  className={styles.delete}
                  title="Delete this conditional layer"
                  aria-label={`Delete conditional layer ${item.name}`}
                  onClick={() => handleDelete(index)}
                >
                  <Icon name="trash-can" />
                </button>
              </div>

              {item.unresolved ? (
                <div className={styles.unresolved}>
                  <p>
                    This entry uses values the editor can&apos;t read, so it&apos;s
                    shown as written and kept unchanged when you save:
                  </p>
                  <code>{item.source}</code>
                </div>
              ) : (
                <div className={styles.rule}>
                  <div className={styles.condition}>
                    <span className={styles.fieldLabel}>When these layers are active</span>
                    <div className={styles.chips} role="group" aria-label="Condition layers">
                      {layerNames.map((_, layer) => {
                        const selected = (item.if_layers || []).includes(layer)
                        return (
                          <button
                            key={layer}
                            type="button"
                            className={selected ? styles.chipSelected : styles.chip}
                            aria-pressed={selected}
                            onClick={() => toggleIfLayer(index, layer)}
                          >
                            {selected && <Icon name="check" />} {layerLabel(layer)}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <Icon name="arrow-right" className={styles.arrow} />

                  <label className={styles.target}>
                    <span className={styles.fieldLabel}>Activate this layer</span>
                    <select
                      value={item.then_layer ?? ''}
                      onChange={event => updateItem(index, {
                        then_layer: event.target.value === '' ? null : Number(event.target.value)
                      })}
                    >
                      <option value="">Choose a layer…</option>
                      {layerNames.map((_, layer) => (
                        <option key={layer} value={layer}>{layerLabel(layer)}</option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {problems.length > 0 && (
                <ul className={styles.problems}>
                  {problems.map((problem, i) => (
                    <li key={i} className={problem.level === 'error' ? styles.error : styles.warning}>
                      <Icon name={problem.level === 'error' ? 'circle-exclamation' : 'triangle-exclamation'} />
                      <span>{problem.text}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ol>

      <button type="button" className={styles.add} onClick={handleAdd}>
        <Icon name="plus" /> Add conditional layer
      </button>
    </div>
  )
}

ConditionalLayers.propTypes = {
  keymap: PropTypes.shape({
    layer_names: PropTypes.array,
    layers: PropTypes.array.isRequired,
    conditional_layers: PropTypes.array
  }).isRequired,
  onUpdate: PropTypes.func.isRequired
}

export default ConditionalLayers
