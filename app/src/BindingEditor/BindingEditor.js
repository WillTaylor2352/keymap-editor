import PropTypes from 'prop-types'
import { Fragment, useContext, useEffect, useMemo, useState } from 'react'

import Modal from '../Common/Modal'
import { SearchContext } from '../providers'
import ChoiceList from './ChoiceList'
import KeyPreview from './KeyPreview'
import {
  collectFields,
  describe,
  hydrate,
  paramLabel,
  setAtPath,
  strip
} from './fields'
import styles from './styles.module.css'

// Built-in behaviours alphabetically, deprecated ones after them, then the
// keymap's own behaviours (macros, hold-taps) in file order.
function sortBehaviours (behaviours) {
  const rank = b => (b.custom ? 2 : b.deprecated ? 1 : 0)
  return [...behaviours].sort((a, b) => (
    rank(a) - rank(b) || (rank(a) === 2 ? 0 : a.code.localeCompare(b.code))
  ))
}

/**
 * Popup for editing one key's binding, modelled on the hosted editor:
 * left pane = preview, behavior and parameters, Apply/Cancel;
 * right pane = searchable list of choices for the selected field.
 */
function BindingEditor (props) {
  const { layout, keyIndex, binding, initialField, onApply, onCancel } = props
  const { getSearchTargets, sources } = useContext(SearchContext)

  const [draft, setDraft] = useState(() => strip(binding))
  const [activeField, setActiveField] = useState(initialField)
  const [listOpen, setListOpen] = useState(true)

  const hydrated = useMemo(() => hydrate(draft, sources), [draft, sources])
  const fields = useMemo(() => collectFields(hydrated, sources), [hydrated, sources])
  const field = fields[Math.min(activeField, fields.length - 1)]
  const complete = fields.every(({ node }) => node.value !== undefined)

  const choices = useMemo(() => {
    if (field.type === 'behaviour') {
      return sortBehaviours(getSearchTargets('behaviour', draft.value) || [])
    }
    return getSearchTargets(field.type, draft.value) || []
  }, [field.type, draft.value, getSearchTargets])

  useEffect(() => {
    function handleKey (event) {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [onCancel])

  function selectField (index) {
    setActiveField(index)
    setListOpen(true)
  }

  function handleChoose (choice) {
    const next = setAtPath(draft, field.path, choice.code)
    setDraft(next)

    // Move on to the next field that still needs a value, if any.
    const nextFields = collectFields(hydrate(next, sources), sources)
    const position = fields.indexOf(field)
    const empty = nextFields.findIndex((f, i) => i > position && f.node.value === undefined)
    if (empty !== -1) setActiveField(empty)
  }

  function handleApply () {
    if (complete) onApply(strip(hydrated))
  }

  function renderValue (f) {
    const { node, type } = f
    if (node.value === undefined) {
      return <span className={styles.missing}>Choose…</span>
    }
    const secondary = type === 'behaviour' ? describe(node.source) : (node.source?.description || describe(node.source))
    return (
      <>
        <span className={styles.valueCode}>{String(node.value)}</span>
        {secondary && secondary !== String(node.value) && (
          <span className={styles.valueDescription}>| {secondary}</span>
        )}
      </>
    )
  }

  const paramFields = fields.slice(1)

  return (
    <Modal onBackdropClick={onCancel}>
      <div
        className={styles.editor}
        role="dialog"
        aria-modal="true"
        aria-label="Edit key binding"
        data-list-open={listOpen}
      >
        <section className={styles.main}>
          <KeyPreview layout={layout} keyIndex={keyIndex} hydrated={hydrated} />

          {/* Labels in one column, values in the other, centered as a block */}
          <div className={styles.fields}>
            <span className={styles.fieldHeading}>Behavior</span>
            <button
              type="button"
              className={[styles.value, activeField === 0 ? styles.activeValue : ''].join(' ')}
              onClick={() => selectField(0)}
            >
              {renderValue(fields[0])}
            </button>

            {!sources.behaviours[draft.value] && (
              <p className={styles.note}>
                This behavior isn&apos;t known to the editor, so its parameters
                can&apos;t be edited here. Pick another behavior to replace it.
              </p>
            )}

            {paramFields.length > 0 && (
              <>
                <span className={styles.sectionHeading}>Parameters</span>
                {paramFields.map((f, i) => (
                  <Fragment key={f.path.join('.')}>
                    <span
                      className={styles.paramLabel}
                      style={{ paddingLeft: `${f.depth * 20}px` }}
                    >
                      {f.depth > 0 && <span className={styles.nested} aria-hidden="true">↳ </span>}
                      {paramLabel(f.type)}
                    </span>
                    <button
                      type="button"
                      className={[styles.value, activeField === i + 1 ? styles.activeValue : ''].join(' ')}
                      onClick={() => selectField(i + 1)}
                    >
                      {renderValue(f)}
                    </button>
                  </Fragment>
                ))}
              </>
            )}

            {sources.behaviours[draft.value] && paramFields.length === 0 && (
              <p className={styles.note}>This behavior has no parameters.</p>
            )}
          </div>

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.apply}
              disabled={!complete}
              title={complete ? undefined : 'Choose a value for every parameter first'}
              onClick={handleApply}
            >
              Apply
            </button>
            <button type="button" className={styles.cancel} onClick={onCancel}>
              Cancel
            </button>
          </div>
        </section>

        <button
          type="button"
          className={styles.toggleList}
          onClick={() => setListOpen(open => !open)}
          aria-expanded={listOpen}
        >
          {listOpen ? 'Close' : 'Open'}
        </button>

        {listOpen && (
          <section className={styles.side} aria-label={`Choose ${paramLabel(field.type)}`}>
            <ChoiceList
              choices={choices}
              value={field.node.value}
              onSelect={handleChoose}
            />
          </section>
        )}
      </div>
    </Modal>
  )
}

BindingEditor.propTypes = {
  layout: PropTypes.array.isRequired,
  // A key index, or several for a combo
  keyIndex: PropTypes.oneOfType([
    PropTypes.number,
    PropTypes.arrayOf(PropTypes.number)
  ]).isRequired,
  binding: PropTypes.shape({
    value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
    params: PropTypes.array
  }).isRequired,
  initialField: PropTypes.number,
  onApply: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired
}

BindingEditor.defaultProps = {
  initialField: 0
}

export default BindingEditor
