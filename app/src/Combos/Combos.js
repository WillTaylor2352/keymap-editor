import PropTypes from 'prop-types'
import { useEffect, useState } from 'react'

import BindingEditor from '../BindingEditor/BindingEditor'
import Icon from '../Common/Icon'
import { uniqueName } from '../ConditionalLayers/warnings'
import { useKeymapSources } from '../hooks'
import { SearchContext } from '../providers'
import ComboKeyboard from './ComboKeyboard'
import { bindingText, checkCombo } from './comboChecks'
import styles from './styles.module.css'

const EMPTY_BINDING = { value: '&kp', params: [] }

function parseOptionalInt (value) {
  if (value === '' || value === null || value === undefined) return null
  const number = Number(value)
  return Number.isInteger(number) ? number : null
}

/**
 * Combos tab (zmk,combos): a list of combos on the left; the selected combo's
 * keys, binding and options on the right. Wording follows the hosted editor.
 */
function Combos (props) {
  const { layout, keymap, onUpdate } = props
  const { sources, getSearchTargets } = useKeymapSources(keymap)
  const combos = keymap.combos || []
  const layerNames = keymap.layer_names || []

  const [selected, setSelected] = useState(combos.length ? 0 : null)
  const [legendLayer, setLegendLayer] = useState(0)
  const [editingBinding, setEditingBinding] = useState(false)

  useEffect(() => {
    if (selected !== null && selected >= combos.length) {
      setSelected(combos.length ? combos.length - 1 : null)
    }
  }, [selected, combos.length])

  const combo = selected !== null ? combos[selected] : null

  function update (nextCombos) {
    onUpdate({ ...keymap, combos: nextCombos })
  }

  function updateCombo (changes) {
    update(combos.map((c, i) => (i === selected ? { ...c, ...changes } : c)))
  }

  function handleAdd (template) {
    const base = template
      ? { ...template, id: undefined, unresolved: undefined, name: uniqueName(combos, template.name.replace(/_\d+$/, '')) }
      : {
          name: uniqueName(combos, 'combo'),
          binding: null,
          key_positions: [],
          timeout_ms: null,
          require_prior_idle_ms: null,
          layers: null,
          slow_release: false,
          extra: []
        }
    update([...combos, base])
    setSelected(combos.length)
  }

  function handleDelete (index) {
    if (window.confirm(`Delete combo "${combos[index].name}"?`)) {
      update(combos.filter((_, i) => i !== index))
      // Keep the same combo selected when one above it is deleted.
      if (selected !== null && index < selected) setSelected(selected - 1)
    }
  }

  function toggleKey (position) {
    const current = combo.key_positions || []
    updateCombo({
      key_positions: current.includes(position)
        ? current.filter(p => p !== position)
        : [...current, position]
    })
  }

  function toggleLayer (layer) {
    const current = combo.layers || []
    const next = current.includes(layer)
      ? current.filter(l => l !== layer)
      : [...current, layer].sort((a, b) => a - b)
    updateCombo({ layers: next.length ? next : null })
  }

  const problems = combo ? checkCombo(combo, combos, layerNames.length) : []

  return (
    <SearchContext.Provider value={{ getSearchTargets, sources }}>
      <div className={styles.panel} role="tabpanel">
        <aside className={styles.sidebar}>
          <h2 className={styles.sidebarHeading}>Combos</h2>
          <ul className={styles.list}>
            {combos.map((c, i) => {
              const hasError = checkCombo(c, combos, layerNames.length).some(p => p.level === 'error')
              return (
                <li key={i} className={i === selected ? styles.rowSelected : styles.row}>
                  <button
                    type="button"
                    className={styles.item}
                    onClick={() => setSelected(i)}
                    title={`Configure combo ${c.name}`}
                    aria-current={i === selected ? 'true' : undefined}
                  >
                    <span className={styles.itemName}>
                      {hasError && <Icon name="circle-exclamation" className={styles.itemError} />} {c.name}
                    </span>
                    <span className={styles.itemDetail}>
                      {c.unresolved
                        ? 'not editable here'
                        : `${bindingText(c.binding) || 'no binding'} · ${(c.key_positions || []).length} keys`}
                    </span>
                  </button>
                  {/* Shown on hover / keyboard focus of the row */}
                  <span className={styles.rowActions}>
                    {!c.unresolved && (
                      <button
                        type="button"
                        className={styles.rowAction}
                        title={`Create new combo with configuration from ${c.name}`}
                        aria-label={`Duplicate combo ${c.name}`}
                        onClick={() => handleAdd(c)}
                      >
                        <Icon name="copy" />
                      </button>
                    )}
                    <button
                      type="button"
                      className={`${styles.rowAction} ${styles.rowDelete}`}
                      title={`Delete combo ${c.name}`}
                      aria-label={`Delete combo ${c.name}`}
                      onClick={() => handleDelete(i)}
                    >
                      <Icon name="trash-can" />
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>
          {combos.length === 0 && <p className={styles.empty}>No combos yet.</p>}
          <button type="button" className={styles.add} onClick={() => handleAdd()}>
            <Icon name="plus" /> Add New Combo
          </button>
        </aside>

        <section className={styles.detail}>
          {!combo && (
            <p className={styles.empty}>Select a combo, or add a new one.</p>
          )}

          {combo && combo.unresolved && (
            <div className={styles.unresolved}>
              <h3>{combo.name}</h3>
              <p>
                This combo uses values the editor can&apos;t read, so it&apos;s
                shown as written and kept unchanged when you save:
              </p>
              <code>{combo.source}</code>
            </div>
          )}

          {combo && !combo.unresolved && (
            <>
              <div className={styles.detailHeader}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Name</span>
                  <input
                    type="text"
                    className={styles.nameInput}
                    value={combo.name}
                    spellCheck={false}
                    onChange={event => updateCombo({ name: event.target.value.replace(/\s+/g, '_') })}
                  />
                </label>
              </div>

              <div className={styles.keysHeader}>
                <span className={styles.instructions}>
                  <Icon name="hand-pointer" /> Click on a key to add it to the combo
                </span>
                <label className={styles.legendPicker}>
                  Show keys from
                  <select value={legendLayer} onChange={event => setLegendLayer(Number(event.target.value))}>
                    {layerNames.map((name, i) => (
                      <option key={i} value={i}>{i} · {name}</option>
                    ))}
                  </select>
                </label>
              </div>

              <ComboKeyboard
                layout={layout}
                bindings={keymap.layers[legendLayer] || []}
                sources={sources}
                selected={combo.key_positions || []}
                onToggle={toggleKey}
              />

              <div className={styles.settings}>
                <div className={styles.field}>
                  <span className={styles.fieldLabel}>Binding<span className={styles.required}>*required</span></span>
                  <button
                    type="button"
                    className={styles.bindingButton}
                    onClick={() => setEditingBinding(true)}
                  >
                    {combo.binding && combo.binding.value
                      ? <code>{bindingText(combo.binding)}</code>
                      : <em>Choose…</em>}
                  </button>
                </div>

                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Timeout (ms)</span>
                  <input
                    type="number"
                    min="1"
                    placeholder="Default (50)"
                    value={combo.timeout_ms ?? ''}
                    onChange={event => updateCombo({ timeout_ms: parseOptionalInt(event.target.value) })}
                  />
                </label>

                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Require Prior Idle (ms)</span>
                  <input
                    type="number"
                    min="-1"
                    placeholder="Default (off)"
                    value={combo.require_prior_idle_ms ?? ''}
                    onChange={event => updateCombo({ require_prior_idle_ms: parseOptionalInt(event.target.value) })}
                  />
                </label>

                <label className={`${styles.field} ${styles.checkboxField}`}>
                  <input
                    type="checkbox"
                    checked={!!combo.slow_release}
                    onChange={event => updateCombo({ slow_release: event.target.checked })}
                  />
                  <span>
                    <span className={styles.fieldLabel}>Slow Release</span>
                    <span className={styles.hint}>Release only after all combo keys are released</span>
                  </span>
                </label>

                <div className={`${styles.field} ${styles.layersField}`}>
                  <span className={styles.fieldLabel}>Layers</span>
                  <div className={styles.chips}>
                    {layerNames.map((name, i) => {
                      const on = (combo.layers || []).includes(i)
                      return (
                        <button
                          key={i}
                          type="button"
                          className={on ? styles.chipSelected : styles.chip}
                          aria-pressed={on}
                          onClick={() => toggleLayer(i)}
                        >
                          {on && <Icon name="check" />} {i} · {name}
                        </button>
                      )
                    })}
                  </div>
                  <span className={styles.hint}>
                    {combo.layers && combo.layers.length
                      ? 'Only active on the selected layers.'
                      : 'None selected: the combo works on all layers.'}
                  </span>
                </div>
              </div>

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

              {editingBinding && (
                <BindingEditor
                  layout={layout}
                  keyIndex={combo.key_positions || []}
                  binding={combo.binding && combo.binding.value ? combo.binding : EMPTY_BINDING}
                  onApply={binding => {
                    updateCombo({ binding })
                    setEditingBinding(false)
                  }}
                  onCancel={() => setEditingBinding(false)}
                />
              )}
            </>
          )}
        </section>
      </div>
    </SearchContext.Provider>
  )
}

Combos.propTypes = {
  layout: PropTypes.array.isRequired,
  keymap: PropTypes.shape({
    layer_names: PropTypes.array,
    layers: PropTypes.array.isRequired,
    combos: PropTypes.array
  }).isRequired,
  onUpdate: PropTypes.func.isRequired
}

export default Combos
