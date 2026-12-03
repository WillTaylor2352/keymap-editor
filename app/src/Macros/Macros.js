import PropTypes from 'prop-types'
import { useEffect, useMemo, useState } from 'react'

import BindingEditor from '../BindingEditor/BindingEditor'
import Icon from '../Common/Icon'
import { bindingText } from '../Combos/comboChecks'
import { useKeymapSources } from '../hooks'
import { SearchContext } from '../providers'
import {
  CONTROLS,
  DEFAULT_TAP_MS,
  DEFAULT_WAIT_MS,
  annotateSteps,
  checkMacro,
  describeUsage,
  macroUsage,
  renameReferences,
  validLabel
} from './macroSteps'
import { textToSteps } from './typing'
import styles from './styles.module.css'

const EMPTY_BINDING = { value: '&kp', params: [] }

function parseOptionalInt (value) {
  if (value === '' || value === null || value === undefined) return null
  const number = Number(value)
  return Number.isInteger(number) ? number : null
}

function uniqueLabel (macros, base) {
  const labels = new Set(macros.map(m => m.label))
  if (!labels.has(base)) return base
  let n = 2
  while (labels.has(`${base}_${n}`)) n++
  return `${base}_${n}`
}

/**
 * Macros tab: a list of macros on the left; the selected macro's name,
 * parameters, timing and steps on the right. Wording follows the hosted
 * editor; behavior follows the ZMK macro docs.
 */
function Macros (props) {
  const { layout, keymap, onUpdate } = props
  const { sources, getSearchTargets } = useKeymapSources(keymap)
  const macros = useMemo(() => keymap.macros || [], [keymap.macros])

  const [selected, setSelected] = useState(macros.length ? 0 : null)
  const [nameDraft, setNameDraft] = useState(null)
  const [nameError, setNameError] = useState(null)
  // { index } to edit a step, { index: null } to add one
  const [editingStep, setEditingStep] = useState(null)
  const [controlChoice, setControlChoice] = useState('&macro_tap')
  const [typing, setTyping] = useState(null)

  useEffect(() => {
    if (selected !== null && selected >= macros.length) {
      setSelected(macros.length ? macros.length - 1 : null)
    }
  }, [selected, macros.length])

  const macro = selected !== null ? macros[selected] : null

  // Reset per-macro editing state when switching macros.
  useEffect(() => {
    setNameDraft(null)
    setNameError(null)
    setEditingStep(null)
    setTyping(null)
  }, [selected])

  function updateKeymap (next) {
    onUpdate(next)
  }

  function updateMacro (changes) {
    updateKeymap({ ...keymap, macros: macros.map((m, i) => (i === selected ? { ...m, ...changes } : m)) })
  }

  function setSteps (steps) {
    updateMacro({ bindings: steps })
  }

  function handleAdd (template) {
    const base = template
      ? { ...template, id: undefined, node_name: undefined, unresolved: undefined, label: uniqueLabel(macros, `${template.label}_copy`), extra: (template.extra || []).filter(s => !/^label\s*=/.test(s)) }
      : { label: uniqueLabel(macros, 'new_macro'), params: 0, wait_ms: null, tap_ms: null, bindings: [], extra: [] }
    updateKeymap({ ...keymap, macros: [...macros, base] })
    setSelected(macros.length)
  }

  function handleDelete (index) {
    const target = macros[index]
    const usage = macroUsage(keymap, target.label)
    if (usage.total) {
      window.alert(`"${target.label}" can't be deleted yet. ${describeUsage(usage)} Change those bindings first.`)
      return
    }
    if (window.confirm(`Delete macro "${target.label}"?`)) {
      updateKeymap({ ...keymap, macros: macros.filter((_, i) => i !== index) })
      if (selected !== null && index < selected) setSelected(selected - 1)
    }
  }

  // Renames are applied when the name field is committed (blur / Enter), and
  // every key, combo and macro step that used the old name is updated.
  function commitName () {
    if (nameDraft === null || !macro) return
    const next = nameDraft.trim()
    if (next === macro.label) {
      setNameDraft(null)
      setNameError(null)
      return
    }
    if (!validLabel(next)) {
      setNameError('Use only letters, numbers and _, not starting with a number.')
      return
    }
    if (macros.some((m, i) => i !== selected && m.label === next) || sources.behaviours[`&${next}`]) {
      setNameError(`"${next}" is already used by another macro or behavior.`)
      return
    }
    const renamed = renameReferences(keymap, macro.label, next)
    renamed.macros = renamed.macros.map((m, i) => (i === selected ? { ...m, label: next } : m))
    updateKeymap(renamed)
    setNameDraft(null)
    setNameError(null)
  }

  function moveStep (index, offset) {
    const steps = [...macro.bindings]
    const [step] = steps.splice(index, 1)
    steps.splice(index + offset, 0, step)
    setSteps(steps)
  }

  function removeStep (index) {
    setSteps(macro.bindings.filter((_, i) => i !== index))
  }

  function updateControl (index, value) {
    const control = CONTROLS[value]
    const previous = macro.bindings[index]
    const keepNumber = control.number && CONTROLS[previous.value]?.number
    const params = control.number
      ? [keepNumber ? previous.params[0] : { value: '30', params: [] }]
      : []
    setSteps(macro.bindings.map((s, i) => (i === index ? { value, params } : s)))
  }

  function updateControlNumber (index, value) {
    setSteps(macro.bindings.map((s, i) => (
      i === index ? { ...s, params: [{ value: String(value), params: [] }] } : s
    )))
  }

  function addControl () {
    const control = CONTROLS[controlChoice]
    setSteps([...(macro.bindings || []), {
      value: controlChoice,
      params: control.number ? [{ value: '30', params: [] }] : []
    }])
  }

  const usage = macro && !macro.unresolved ? macroUsage(keymap, macro.label) : null
  const problems = macro ? checkMacro(macro, macros) : []
  const notes = macro && !macro.unresolved ? annotateSteps(macro.bindings || []) : []
  const typed = typing !== null ? textToSteps(typing) : null

  return (
    <SearchContext.Provider value={{ getSearchTargets, sources }}>
      <div className={styles.panel} role="tabpanel">
        <aside className={styles.sidebar}>
          <h2 className={styles.sidebarHeading}>Macros</h2>
          <ul className={styles.list}>
            {macros.map((m, i) => {
              const hasError = checkMacro(m, macros).some(p => p.level === 'error')
              return (
                <li key={i} className={i === selected ? styles.rowSelected : styles.row}>
                  <button
                    type="button"
                    className={styles.item}
                    onClick={() => setSelected(i)}
                    aria-current={i === selected ? 'true' : undefined}
                  >
                    <span className={styles.itemName}>
                      {hasError && <Icon name="circle-exclamation" className={styles.itemError} />} &amp;{m.label}
                    </span>
                    <span className={styles.itemDetail}>
                      {m.unresolved
                        ? 'not editable here'
                        : `${(m.bindings || []).length} steps${m.params ? ` · ${m.params} param${m.params > 1 ? 's' : ''}` : ''}`}
                    </span>
                  </button>
                  <span className={styles.rowActions}>
                    {!m.unresolved && (
                      <button
                        type="button"
                        className={styles.rowAction}
                        title={`Create new macro with configuration from ${m.label}`}
                        aria-label={`Duplicate macro ${m.label}`}
                        onClick={() => handleAdd(m)}
                      >
                        <Icon name="copy" />
                      </button>
                    )}
                    <button
                      type="button"
                      className={`${styles.rowAction} ${styles.rowDelete}`}
                      title={`Delete macro ${m.label}`}
                      aria-label={`Delete macro ${m.label}`}
                      onClick={() => handleDelete(i)}
                    >
                      <Icon name="trash-can" />
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>
          {macros.length === 0 && <p className={styles.empty}>No macros yet.</p>}
          <button type="button" className={styles.add} onClick={() => handleAdd()}>
            <Icon name="plus" /> Add New Macro
          </button>
        </aside>

        <section className={styles.detail}>
          {!macro && <p className={styles.empty}>Select a macro, or add a new one.</p>}

          {macro && macro.unresolved && (
            <div className={styles.unresolved}>
              <h3>&amp;{macro.label}</h3>
              <p>
                This macro uses values the editor can&apos;t read, so it&apos;s
                shown as written and kept unchanged when you save:
              </p>
              <code>{macro.source}</code>
            </div>
          )}

          {macro && !macro.unresolved && (
            <>
              <div className={styles.settings}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Name</span>
                  <span className={styles.nameRow}>
                    <span className={styles.ampersand}>&amp;</span>
                    <input
                      type="text"
                      className={styles.nameInput}
                      value={nameDraft ?? macro.label}
                      spellCheck={false}
                      onChange={event => {
                        setNameDraft(event.target.value.replace(/\s+/g, '_'))
                        setNameError(null)
                      }}
                      onBlur={commitName}
                      onKeyDown={event => {
                        if (event.key === 'Enter') commitName()
                        if (event.key === 'Escape') {
                          setNameDraft(null)
                          setNameError(null)
                        }
                      }}
                    />
                  </span>
                  {nameError
                    ? <span className={styles.fieldError}>{nameError}</span>
                    : <span className={styles.hint}>Renaming updates every key, combo and macro that uses it.</span>}
                </label>

                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Parameters</span>
                  <select
                    value={macro.params || 0}
                    onChange={event => updateMacro({ params: Number(event.target.value) })}
                  >
                    <option value={0}>None</option>
                    <option value={1}>1 parameter</option>
                    <option value={2}>2 parameters</option>
                  </select>
                  <span className={styles.hint}>Values given where the macro is bound, passed on with the parameter controls.</span>
                </label>

                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Wait (ms)</span>
                  <input
                    type="number"
                    min="0"
                    placeholder={`Default (${DEFAULT_WAIT_MS})`}
                    value={macro.wait_ms ?? ''}
                    onChange={event => updateMacro({ wait_ms: parseOptionalInt(event.target.value) })}
                  />
                  <span className={styles.hint}>Delay before each step.</span>
                </label>

                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Tap (ms)</span>
                  <input
                    type="number"
                    min="0"
                    placeholder={`Default (${DEFAULT_TAP_MS})`}
                    value={macro.tap_ms ?? ''}
                    onChange={event => updateMacro({ tap_ms: parseOptionalInt(event.target.value) })}
                  />
                  <span className={styles.hint}>How long each tapped key is held.</span>
                </label>
              </div>

              <p className={styles.usage}><Icon name="link" /> {describeUsage(usage)}</p>

              <h3 className={styles.stepsHeading}>Steps</h3>
              {(macro.bindings || []).length === 0 && (
                <p className={styles.empty}>No steps yet. Add a key binding, a control, or type some text.</p>
              )}
              <ol className={styles.steps}>
                {(macro.bindings || []).map((step, i) => {
                  const control = CONTROLS[step.value]
                  const last = i === macro.bindings.length - 1
                  return (
                    <li key={i} className={control ? styles.controlStep : styles.keyStep}>
                      <span className={styles.stepNumber}>{i + 1}</span>

                      {control ? (
                        <span className={styles.stepBody}>
                          <select
                            value={step.value}
                            aria-label={`Step ${i + 1} control`}
                            onChange={event => updateControl(i, event.target.value)}
                          >
                            {Object.entries(CONTROLS).map(([code, c]) => (
                              <option key={code} value={code}>{c.name}</option>
                            ))}
                          </select>
                          {control.number && (
                            <span className={styles.numberField}>
                              <input
                                type="number"
                                min="0"
                                aria-label={`Step ${i + 1} milliseconds`}
                                value={step.params && step.params[0] ? step.params[0].value : ''}
                                onChange={event => updateControlNumber(i, event.target.value)}
                              />
                              ms
                            </span>
                          )}
                          <span className={styles.stepNote}>{control.description}</span>
                        </span>
                      ) : (
                        <span className={styles.stepBody}>
                          <button
                            type="button"
                            className={styles.stepBinding}
                            title="Edit this step"
                            onClick={() => setEditingStep({ index: i })}
                          >
                            <code>{bindingText(step)}</code>
                          </button>
                          <span className={styles.stepNote}>
                            {notes[i].mode}{notes[i].phase === 'release' ? ' · on release' : ''}
                          </span>
                        </span>
                      )}

                      <span className={styles.stepActions}>
                        <button type="button" disabled={i === 0} title="Move up" aria-label={`Move step ${i + 1} up`} onClick={() => moveStep(i, -1)}>
                          <Icon name="arrow-up" />
                        </button>
                        <button type="button" disabled={last} title="Move down" aria-label={`Move step ${i + 1} down`} onClick={() => moveStep(i, 1)}>
                          <Icon name="arrow-down" />
                        </button>
                        {!control && (
                          <button type="button" title="Edit" aria-label={`Edit step ${i + 1}`} onClick={() => setEditingStep({ index: i })}>
                            <Icon name="pencil" />
                          </button>
                        )}
                        <button type="button" className={styles.stepDelete} title="Remove" aria-label={`Remove step ${i + 1}`} onClick={() => removeStep(i)}>
                          <Icon name="trash-can" />
                        </button>
                      </span>
                    </li>
                  )
                })}
              </ol>

              <div className={styles.addRow}>
                <button type="button" className={styles.addButton} onClick={() => setEditingStep({ index: null })}>
                  <Icon name="plus" /> Add Key Binding
                </button>

                <span className={styles.controlAdder}>
                  <select value={controlChoice} aria-label="Control to add" onChange={event => setControlChoice(event.target.value)}>
                    {Object.entries(CONTROLS).map(([code, c]) => (
                      <option key={code} value={code}>{c.name}</option>
                    ))}
                  </select>
                  <button type="button" className={styles.addButton} onClick={addControl}>
                    <Icon name="plus" /> Add Control Binding
                  </button>
                </span>

                <button type="button" className={styles.addButton} onClick={() => setTyping(typing === null ? '' : null)}>
                  <Icon name="keyboard" /> Create Typing Sequence
                </button>
              </div>

              {typed && (
                <div className={styles.typing}>
                  <label className={styles.field}>
                    <span className={styles.fieldLabel}>Text to type</span>
                    <textarea
                      rows={3}
                      value={typing}
                      placeholder="Type a message to generate a sequence of bindings in the macro."
                      onChange={event => setTyping(event.target.value)}
                    />
                  </label>
                  <p className={styles.hint}>
                    {typed.steps.length} key{typed.steps.length === 1 ? '' : 's'}
                    {typed.unsupported.length > 0 && (
                      <span className={styles.fieldError}> · Can&apos;t type: {typed.unsupported.map(ch => JSON.stringify(ch)).join(' ')}</span>
                    )}
                  </p>
                  <div className={styles.typingActions}>
                    <button
                      type="button"
                      className={styles.primary}
                      disabled={!typed.steps.length || typed.unsupported.length > 0}
                      onClick={() => {
                        setSteps([...(macro.bindings || []), ...typed.steps])
                        setTyping(null)
                      }}
                    >
                      Add to macro
                    </button>
                    <button type="button" className={styles.secondary} onClick={() => setTyping(null)}>Cancel</button>
                  </div>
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

              {editingStep && (
                <BindingEditor
                  layout={layout}
                  keyIndex={[]}
                  binding={editingStep.index === null ? EMPTY_BINDING : macro.bindings[editingStep.index]}
                  onApply={binding => {
                    const steps = [...(macro.bindings || [])]
                    if (editingStep.index === null) steps.push(binding)
                    else steps[editingStep.index] = binding
                    setSteps(steps)
                    setEditingStep(null)
                  }}
                  onCancel={() => setEditingStep(null)}
                />
              )}
            </>
          )}
        </section>
      </div>
    </SearchContext.Provider>
  )
}

Macros.propTypes = {
  layout: PropTypes.array.isRequired,
  keymap: PropTypes.shape({
    layers: PropTypes.array.isRequired,
    combos: PropTypes.array,
    macros: PropTypes.array
  }).isRequired,
  onUpdate: PropTypes.func.isRequired
}

export default Macros
