import PropTypes from 'prop-types'
import { useEffect, useMemo, useState } from 'react'

import Icon from '../Common/Icon'
import { useKeymapSources } from '../hooks'
import { SearchContext } from '../providers'
import { behaviourUsage, describeUsage, renameEverywhere } from '../references'
import PropertyField from './PropertyField'
import {
  BEHAVIOR_TYPES,
  BUILT_IN_TYPES,
  checkBehavior,
  initialProperties,
  setProperty
} from './schema'
import styles from './styles.module.css'

const LABEL = /^[A-Za-z_][A-Za-z0-9_]*$/

function uniqueLabel (taken, base) {
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base}_${n}`)) n++
  return `${base}_${n}`
}

function typeTitle (compatible) {
  return BEHAVIOR_TYPES[compatible] ? BEHAVIOR_TYPES[compatible].title : compatible
}

/**
 * Behaviors tab, like the hosted editor's: "Custom Behaviors" (new behaviors
 * built from ZMK's behavior types) and "Reconfigurations" (overriding
 * properties of existing behaviors). Property meanings and defaults come
 * from the ZMK docs.
 */
function Behaviors (props) {
  const { layout, keymap, onUpdate } = props
  const { sources, getSearchTargets } = useKeymapSources(keymap)
  const behaviors = useMemo(() => keymap.behaviors || [], [keymap.behaviors])
  const overrides = useMemo(() => keymap.behavior_overrides || [], [keymap.behavior_overrides])

  // { kind: 'behavior' | 'override', index }
  const [selected, setSelected] = useState(
    behaviors.length ? { kind: 'behavior', index: 0 } : overrides.length ? { kind: 'override', index: 0 } : null
  )
  const [newType, setNewType] = useState(null)
  const [nameDraft, setNameDraft] = useState(null)
  const [nameError, setNameError] = useState(null)
  const [rawDraft, setRawDraft] = useState({ name: '', value: '' })

  const list = selected && (selected.kind === 'behavior' ? behaviors : overrides)
  const item = selected && list[selected.index]

  useEffect(() => {
    if (selected && !item) {
      const fallback = behaviors.length ? { kind: 'behavior', index: 0 } : overrides.length ? { kind: 'override', index: 0 } : null
      setSelected(fallback)
    }
  }, [selected, item, behaviors.length, overrides.length])

  useEffect(() => {
    setNameDraft(null)
    setNameError(null)
    setRawDraft({ name: '', value: '' })
  }, [selected])

  const behaviourCodes = useMemo(() => Object.keys(sources.behaviours).sort(), [sources.behaviours])
  const context = { layout, keymap, sources, behaviourCodes }

  function update (changes) {
    onUpdate({ ...keymap, ...changes })
  }

  function updateItem (changes) {
    if (selected.kind === 'behavior') {
      update({ behaviors: behaviors.map((b, i) => (i === selected.index ? { ...b, ...changes } : b)) })
    } else {
      update({ behavior_overrides: overrides.map((o, i) => (i === selected.index ? { ...o, ...changes } : o)) })
    }
  }

  function changeProperty (name, next) {
    updateItem({ properties: setProperty(item.properties, name, next) })
  }

  const takenLabels = () => new Set([
    ...Object.keys(sources.behaviours).map(code => code.slice(1)),
    ...behaviors.map(b => b.label)
  ])

  function addBehavior (compatible) {
    const type = BEHAVIOR_TYPES[compatible]
    const base = `my_${(type ? type.title : 'behavior').toLowerCase().replace(/[^a-z0-9]+/g, '_')}`
    const behavior = {
      label: uniqueLabel(takenLabels(), base),
      compatible,
      cells: type ? type.cells : 0,
      properties: initialProperties(compatible)
    }
    update({ behaviors: [...behaviors, behavior] })
    setSelected({ kind: 'behavior', index: behaviors.length })
    setNewType(null)
  }

  function duplicateBehavior (behavior) {
    const copy = {
      ...behavior,
      id: undefined,
      node_name: undefined,
      label: uniqueLabel(takenLabels(), `${behavior.label}_copy`),
      properties: (behavior.properties || []).filter(p => p.name !== 'label')
    }
    update({ behaviors: [...behaviors, copy] })
    setSelected({ kind: 'behavior', index: behaviors.length })
  }

  function deleteBehavior (index) {
    const target = behaviors[index]
    const usage = behaviourUsage(keymap, target.label, { exceptBehavior: target.label })
    if (usage.total) {
      window.alert(`"${target.label}" can't be deleted yet. ${describeUsage(usage)} Change those first.`)
      return
    }
    if (window.confirm(`Delete behavior "${target.label}"?`)) {
      update({ behaviors: behaviors.filter((_, i) => i !== index) })
    }
  }

  function addOverride () {
    const used = new Set(overrides.map(o => o.target))
    const target = ['mt', 'lt', 'sk', 'caps_word', 'kt', 'tog'].find(t => !used.has(t)) || 'mt'
    update({ behavior_overrides: [...overrides, { target, properties: [] }] })
    setSelected({ kind: 'override', index: overrides.length })
  }

  function deleteOverride (index) {
    if (window.confirm(`Remove the reconfiguration of &${overrides[index].target}? Its properties go back to their defaults.`)) {
      update({ behavior_overrides: overrides.filter((_, i) => i !== index) })
    }
  }

  function commitName () {
    if (nameDraft === null || !item) return
    const next = nameDraft.trim()
    if (next === item.label) {
      setNameDraft(null)
      return
    }
    if (!LABEL.test(next)) {
      setNameError('Use only letters, numbers and _, not starting with a number.')
      return
    }
    if (takenLabels().has(next)) {
      setNameError(`"${next}" is already used by another behavior or macro.`)
      return
    }
    const renamed = renameEverywhere(keymap, item.label, next)
    renamed.behaviors = renamed.behaviors.map((b, i) => (i === selected.index ? { ...b, label: next } : b))
    onUpdate(renamed)
    setNameDraft(null)
    setNameError(null)
  }

  function addRawProperty () {
    const name = rawDraft.name.trim()
    if (!name) return
    changeProperty(name, rawDraft.value.trim() === '' ? { name, value: true } : { name, value: rawDraft.value.trim() })
    setRawDraft({ name: '', value: '' })
  }

  // Properties shown with typed fields, and any others shown raw.
  const compatible = item && (selected.kind === 'behavior' ? item.compatible : BUILT_IN_TYPES[item.target])
  const schema = compatible && BEHAVIOR_TYPES[compatible]
  const schemaNames = new Set(schema ? schema.props.map(p => p.name) : [])
  const otherProperties = item && !item.unresolved ? (item.properties || []).filter(p => p.raw || !schemaNames.has(p.name)) : []
  const problems = item && selected.kind === 'behavior' ? checkBehavior(item, behaviors) : []
  const usage = item && selected.kind === 'behavior' && !item.unresolved
    ? behaviourUsage(keymap, item.label, { exceptBehavior: item.label })
    : null

  function renderRow (entry, index, kind) {
    const isSelected = selected && selected.kind === kind && selected.index === index
    const name = kind === 'behavior' ? `&${entry.label}` : `&${entry.target}`
    const detail = kind === 'behavior'
      ? (entry.unresolved ? 'not editable here' : typeTitle(entry.compatible))
      : `${(entry.properties || []).length} propert${(entry.properties || []).length === 1 ? 'y' : 'ies'}`
    const hasError = kind === 'behavior' && checkBehavior(entry, behaviors).some(p => p.level === 'error')

    return (
      <li key={`${kind}-${index}`} className={isSelected ? styles.rowSelected : styles.row}>
        <button type="button" className={styles.item} aria-current={isSelected ? 'true' : undefined} onClick={() => setSelected({ kind, index })}>
          <span className={styles.itemName}>
            {hasError && <Icon name="circle-exclamation" className={styles.itemError} />} {name}
          </span>
          <span className={styles.itemDetail}>{detail}</span>
        </button>
        <span className={styles.rowActions}>
          {kind === 'behavior' && !entry.unresolved && (
            <button type="button" className={styles.rowAction} title={`Create new behavior with configuration from ${entry.label}`} aria-label={`Duplicate ${name}`} onClick={() => duplicateBehavior(entry)}>
              <Icon name="copy" />
            </button>
          )}
          <button
            type="button"
            className={`${styles.rowAction} ${styles.rowDelete}`}
            title={kind === 'behavior' ? `Delete behavior ${entry.label}` : `Remove reconfiguration of ${name}`}
            aria-label={`Delete ${name}`}
            onClick={() => (kind === 'behavior' ? deleteBehavior(index) : deleteOverride(index))}
          >
            <Icon name="trash-can" />
          </button>
        </span>
      </li>
    )
  }

  return (
    <SearchContext.Provider value={{ getSearchTargets, sources }}>
      <div className={styles.panel} role="tabpanel">
        <aside className={styles.sidebar}>
          <h2 className={styles.sidebarHeading}>Custom Behaviors</h2>
          <ul className={styles.list}>{behaviors.map((b, i) => renderRow(b, i, 'behavior'))}</ul>
          {newType === null ? (
            <button type="button" className={styles.add} onClick={() => setNewType('zmk,behavior-hold-tap')}>
              <Icon name="plus" /> Add New Behavior
            </button>
          ) : (
            <div className={styles.newType}>
              <select value={newType} onChange={event => setNewType(event.target.value)} aria-label="Behavior type">
                {Object.entries(BEHAVIOR_TYPES).map(([code, type]) => (
                  <option key={code} value={code}>{type.title}</option>
                ))}
              </select>
              <span className={styles.hint}>{BEHAVIOR_TYPES[newType].summary}</span>
              <span className={styles.newTypeActions}>
                <button type="button" className={styles.primary} onClick={() => addBehavior(newType)}>Create</button>
                <button type="button" className={styles.secondary} onClick={() => setNewType(null)}>Cancel</button>
              </span>
            </div>
          )}

          <h2 className={`${styles.sidebarHeading} ${styles.secondHeading}`}>Reconfigurations</h2>
          <ul className={styles.list}>{overrides.map((o, i) => renderRow(o, i, 'override'))}</ul>
          <button type="button" className={styles.add} onClick={addOverride}>
            <Icon name="plus" /> Add Behavior Reconfiguration
          </button>
        </aside>

        <section className={styles.detail}>
          {!item && (
            <div className={styles.intro}>
              <p><strong>Custom Behaviors:</strong> create customized ZMK behaviors that you can use without conflicting with existing bindings.</p>
              <p><strong>Reconfigurations:</strong> update/override configured properties for pre-defined ZMK behaviors.</p>
            </div>
          )}

          {item && item.unresolved && (
            <div className={styles.unresolved}>
              <h3>&amp;{item.label}</h3>
              <p>This behavior uses values the editor can&apos;t read, so it&apos;s shown as written and kept unchanged when you save:</p>
              <code>{item.source}</code>
            </div>
          )}

          {item && !item.unresolved && selected.kind === 'behavior' && (
            <>
              <div className={styles.header}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>Name</span>
                  <span className={styles.nameRow}>
                    <span className={styles.ampersand}>&amp;</span>
                    <input
                      type="text"
                      className={styles.nameInput}
                      value={nameDraft ?? item.label}
                      spellCheck={false}
                      onChange={event => {
                        setNameDraft(event.target.value.replace(/\s+/g, '_'))
                        setNameError(null)
                      }}
                      onBlur={commitName}
                      onKeyDown={event => {
                        if (event.key === 'Enter') commitName()
                        if (event.key === 'Escape') setNameDraft(null)
                      }}
                    />
                  </span>
                  {nameError
                    ? <span className={styles.fieldError}>{nameError}</span>
                    : <span className={styles.hint}>Renaming updates everything that uses it.</span>}
                </label>
                <div className={styles.field}>
                  <span className={styles.fieldLabel}>Type</span>
                  <span>
                    <strong>{typeTitle(item.compatible)}</strong>{' '}
                    <code className={styles.propName}>{item.compatible}</code>
                  </span>
                  {schema && (
                    <span className={styles.hint}>
                      {schema.summary} <a href={schema.docs} target="_blank" rel="noreferrer">ZMK docs</a>
                    </span>
                  )}
                  {schema && schema.note && <span className={styles.note}><Icon name="triangle-exclamation" /> {schema.note}</span>}
                </div>
              </div>
              <p className={styles.usage}><Icon name="link" /> {describeUsage(usage)}</p>
            </>
          )}

          {item && selected.kind === 'override' && (
            <div className={styles.header}>
              <label className={styles.field}>
                <span className={styles.fieldLabel}>Behavior</span>
                <select value={item.target} onChange={event => updateItem({ target: event.target.value })}>
                  {!behaviourCodes.includes(`&${item.target}`) && <option value={item.target}>&amp;{item.target}</option>}
                  {behaviourCodes.map(code => <option key={code} value={code.slice(1)}>{code}</option>)}
                </select>
                <span className={styles.hint}>
                  Update/override configured properties for pre-defined ZMK behaviors. This changes it everywhere it&apos;s used;
                  for different settings on only some keys, create a custom behavior instead.
                </span>
              </label>
              <div className={styles.field}>
                <span className={styles.fieldLabel}>Type</span>
                <span>{schema ? <strong>{schema.title}</strong> : <em>Unknown to the editor: properties are edited as raw text</em>}</span>
              </div>
            </div>
          )}

          {item && !item.unresolved && (
            <>
              <h3 className={styles.sectionHeading}>Configuration</h3>
              {schema && (
                <div className={styles.fields}>
                  {schema.props.map(prop => (
                    <PropertyField
                      key={prop.name}
                      prop={prop}
                      property={(item.properties || []).find(p => !p.raw && p.name === prop.name)}
                      mode={selected.kind === 'behavior' ? 'custom' : 'override'}
                      context={context}
                      onChange={next => changeProperty(prop.name, next)}
                    />
                  ))}
                </div>
              )}

              {(otherProperties.length > 0 || !schema) && (
                <>
                  <h4 className={styles.subHeading}>{schema ? 'Other properties' : 'Properties'}</h4>
                  <table className={styles.rawTable}>
                    <thead>
                      <tr><th>Property</th><th>Value</th><th aria-label="Actions" /></tr>
                    </thead>
                    <tbody>
                      {otherProperties.map((p, i) => (
                        <tr key={`${p.name || 'raw'}-${i}`}>
                          <td><code>{p.raw ? '—' : p.deleted ? `/delete-property/ ${p.name}` : p.name}</code></td>
                          <td>
                            {p.raw || p.deleted || p.value === true
                              ? <code title="Raw property value">{p.raw || (p.deleted ? '(removed)' : 'true')}</code>
                              : (
                                <input
                                  type="text"
                                  className={styles.rawInput}
                                  title="Raw property value"
                                  value={p.value}
                                  spellCheck={false}
                                  onChange={event => updateItem({
                                    properties: item.properties.map(q => (q === p ? { ...p, value: event.target.value } : q))
                                  })}
                                />
                                )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className={styles.iconButton}
                              title="Remove property"
                              aria-label={`Remove ${p.name || 'property'}`}
                              onClick={() => updateItem({ properties: item.properties.filter(q => q !== p) })}
                            >
                              <Icon name="trash-can" />
                            </button>
                          </td>
                        </tr>
                      ))}
                      <tr>
                        <td>
                          <input
                            type="text"
                            className={styles.rawInput}
                            placeholder="property-name"
                            value={rawDraft.name}
                            spellCheck={false}
                            onChange={event => setRawDraft({ ...rawDraft, name: event.target.value.trim() })}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            className={styles.rawInput}
                            placeholder="<value>  (empty = true flag)"
                            value={rawDraft.value}
                            spellCheck={false}
                            onChange={event => setRawDraft({ ...rawDraft, value: event.target.value })}
                            onKeyDown={event => event.key === 'Enter' && addRawProperty()}
                          />
                        </td>
                        <td>
                          <button type="button" className={styles.iconButton} title="Add property" aria-label="Add property" onClick={addRawProperty}>
                            <Icon name="plus" />
                          </button>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <p className={styles.hint}>Values are devicetree text, e.g. <code>&lt;200&gt;</code>, <code>&quot;balanced&quot;</code>, <code>&lt;&amp;kp&gt;, &lt;&amp;kp&gt;</code>.</p>
                </>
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
            </>
          )}
        </section>
      </div>
    </SearchContext.Provider>
  )
}

Behaviors.propTypes = {
  layout: PropTypes.array.isRequired,
  keymap: PropTypes.shape({
    layers: PropTypes.array.isRequired,
    behaviors: PropTypes.array,
    behavior_overrides: PropTypes.array
  }).isRequired,
  onUpdate: PropTypes.func.isRequired
}

export default Behaviors
