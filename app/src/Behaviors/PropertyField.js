import PropTypes from 'prop-types'
import { useState } from 'react'

import BindingEditor from '../BindingEditor/BindingEditor'
import Icon from '../Common/Icon'
import ComboKeyboard from '../Combos/ComboKeyboard'
import { MODIFIERS, bindingToText, parseValue, renderValue } from './schema'
import styles from './styles.module.css'

const EMPTY_BINDING = { value: '&kp', params: [] }

/**
 * One property of a behavior, edited according to its schema type. Calls
 * onChange with the new property ({ name, value } / { name, deleted }) or
 * null to remove it (= use the default).
 *
 * mode "custom": booleans are present/absent.
 * mode "override": booleans can be left alone, set on, or turned off with
 * /delete-property/ (the only way to turn off a property that's on).
 */
function PropertyField (props) {
  const { prop, property, mode, context, onChange } = props
  const { layout, keymap, sources, behaviourCodes } = context
  const [picking, setPicking] = useState(false)
  const [editingBinding, setEditingBinding] = useState(null)

  const label = prop.label || prop.name
  const raw = property && !property.deleted ? property.value : undefined
  const value = parseValue(prop, raw)
  const unreadable = raw !== undefined && value === undefined
  const set = typed => onChange({ name: prop.name, value: renderValue(prop, typed) })
  const defaultText = prop.default !== undefined ? `Default (${prop.default})` : 'Not set'

  let input
  if (unreadable || prop.type === 'raw') {
    input = (
      <input
        type="text"
        className={styles.rawInput}
        value={raw ?? ''}
        placeholder={defaultText}
        spellCheck={false}
        onChange={event => onChange(event.target.value.trim() === '' ? null : { name: prop.name, value: event.target.value })}
      />
    )
  } else if (prop.type === 'bool') {
    input = mode === 'override'
      ? (
        <select
          value={property ? (property.deleted ? 'off' : 'on') : ''}
          onChange={event => onChange(
            event.target.value === '' ? null
              : event.target.value === 'on' ? { name: prop.name, value: true }
                : { name: prop.name, deleted: true }
          )}
        >
          <option value="">Not changed</option>
          <option value="on">On</option>
          <option value="off">Off (delete property)</option>
        </select>
        )
      : (
        <label className={styles.checkbox}>
          <input
            type="checkbox"
            checked={raw === true}
            onChange={event => onChange(event.target.checked ? { name: prop.name, value: true } : null)}
          />
          {raw === true ? 'On' : 'Off'}
        </label>
        )
  } else if (prop.type === 'int') {
    input = (
      <input
        type="number"
        value={value ?? ''}
        placeholder={defaultText}
        onChange={event => {
          const n = Number(event.target.value)
          onChange(event.target.value === '' || !Number.isInteger(n) ? null : { name: prop.name, value: renderValue(prop, n) })
        }}
      />
    )
  } else if (prop.type === 'enum') {
    input = (
      <select value={value ?? ''} onChange={event => (event.target.value === '' ? onChange(null) : set(event.target.value))}>
        <option value="">{defaultText}</option>
        {prop.options.map(option => <option key={option} value={option}>{option}</option>)}
      </select>
    )
  } else if (prop.type === 'string') {
    input = (
      <input
        type="text"
        value={value ?? ''}
        placeholder={defaultText}
        onChange={event => (event.target.value === '' ? onChange(null) : set(event.target.value))}
      />
    )
  } else if (prop.type === 'mods') {
    const selected = value || []
    input = (
      <span className={styles.mods}>
        {MODIFIERS.map(mod => (
          <label key={mod} className={styles.checkbox}>
            <input
              type="checkbox"
              checked={selected.includes(mod)}
              onChange={event => {
                const next = event.target.checked
                  ? MODIFIERS.filter(m => m === mod || selected.includes(m))
                  : selected.filter(m => m !== mod)
                next.length ? set(next) : onChange(null)
              }}
            />
            {mod.replace('MOD_', '')}
          </label>
        ))}
        {!selected.length && <span className={styles.hint}>{defaultText}</span>}
      </span>
    )
  } else if (prop.type === 'keycodes') {
    input = (
      <input
        type="text"
        value={(value || []).join(' ')}
        placeholder={defaultText}
        spellCheck={false}
        onChange={event => {
          const names = event.target.value.toUpperCase().split(/[\s,]+/).filter(Boolean)
          names.length ? set(names) : onChange(null)
        }}
      />
    )
  } else if (prop.type === 'positions') {
    const positions = value || []
    input = (
      <span className={styles.positions}>
        <span>{positions.length ? positions.join(', ') : <em>{defaultText}</em>}</span>
        <button type="button" className={styles.smallButton} onClick={() => setPicking(open => !open)}>
          <Icon name="keyboard" /> {picking ? 'Done' : 'Pick keys'}
        </button>
        {positions.length > 0 && (
          <button type="button" className={styles.smallButton} onClick={() => onChange(null)}>Clear</button>
        )}
      </span>
    )
  } else if (prop.type === 'phandles') {
    const list = value || prop.initial || []
    const count = prop.count || list.length
    input = (
      <span className={styles.phandles}>
        {Array.from({ length: count }, (_, i) => (
          <label key={i} className={styles.inline}>
            <span className={styles.hint}>{prop.labels ? prop.labels[i] : `#${i + 1}`}</span>
            <select
              value={list[i] || ''}
              onChange={event => set(Array.from({ length: count }, (__, j) => (j === i ? event.target.value : list[j] || '&kp')))}
            >
              {!behaviourCodes.includes(list[i]) && list[i] && <option value={list[i]}>{list[i]}</option>}
              {behaviourCodes.map(code => <option key={code} value={code}>{code}</option>)}
            </select>
          </label>
        ))}
      </span>
    )
  } else if (prop.type === 'bindings') {
    const list = value || []
    const labelFor = i => (typeof prop.labels === 'function' ? prop.labels(i + 1) : prop.labels ? prop.labels[i] : `#${i + 1}`)
    const canRemove = !prop.count && list.length > (prop.min || 0)
    input = (
      <span className={styles.bindingList}>
        {list.map((binding, i) => (
          <span key={i} className={styles.inline}>
            <span className={styles.hint}>{labelFor(i)}</span>
            <button type="button" className={styles.bindingButton} onClick={() => setEditingBinding({ index: i })}>
              <code>{bindingToText(binding)}</code>
            </button>
            {canRemove && (
              <button type="button" className={styles.iconButton} title="Remove" aria-label={`Remove ${labelFor(i)}`} onClick={() => set(list.filter((_, j) => j !== i))}>
                <Icon name="xmark" />
              </button>
            )}
          </span>
        ))}
        {!prop.count && (
          <button type="button" className={styles.smallButton} onClick={() => setEditingBinding({ index: null })}>
            <Icon name="plus" /> Add {labelFor(list.length).toLowerCase()}
          </button>
        )}
        {editingBinding && (
          <BindingEditor
            layout={layout}
            keyIndex={[]}
            binding={editingBinding.index === null ? EMPTY_BINDING : list[editingBinding.index]}
            onApply={binding => {
              const next = [...list]
              if (editingBinding.index === null) next.push(binding)
              else next[editingBinding.index] = binding
              set(next)
              setEditingBinding(null)
            }}
            onCancel={() => setEditingBinding(null)}
          />
        )}
      </span>
    )
  }

  return (
    <div className={prop.type === 'positions' || prop.type === 'bindings' || prop.type === 'mods' ? styles.wideField : styles.field}>
      <span className={styles.fieldLabel}>
        {label}
        {prop.required && <span className={styles.required}>*required</span>}
        <code className={styles.propName}>{prop.name}</code>
      </span>
      {input}
      {unreadable && <span className={styles.hint}>Shown as raw devicetree text (the editor can&apos;t read this value).</span>}
      {prop.hint && <span className={styles.hint}>{prop.hint}</span>}
      {picking && prop.type === 'positions' && (
        <ComboKeyboard
          layout={layout}
          bindings={keymap.layers[0] || []}
          sources={sources}
          selected={value || []}
          onToggle={position => {
            const current = value || []
            const next = current.includes(position)
              ? current.filter(p => p !== position)
              : [...current, position].sort((a, b) => a - b)
            next.length ? set(next) : onChange(null)
          }}
        />
      )}
    </div>
  )
}

PropertyField.propTypes = {
  prop: PropTypes.object.isRequired,
  property: PropTypes.object,
  mode: PropTypes.oneOf(['custom', 'override']).isRequired,
  context: PropTypes.shape({
    layout: PropTypes.array.isRequired,
    keymap: PropTypes.object.isRequired,
    sources: PropTypes.object.isRequired,
    behaviourCodes: PropTypes.array.isRequired
  }).isRequired,
  onChange: PropTypes.func.isRequired
}

export default PropertyField
