import fuzzysort from 'fuzzysort'
import PropTypes from 'prop-types'
import { useEffect, useMemo, useRef, useState } from 'react'

import Icon from '../Common/Icon'
import { describe } from './fields'
import styles from './styles.module.css'

/**
 * Searchable list for the right-hand pane: code on the first line, name or
 * description underneath (like the hosted editor). Arrow keys move the
 * highlight, Enter picks it.
 */
function ChoiceList (props) {
  const { choices, value, onSelect } = props
  const [query, setQuery] = useState('')
  const [highlighted, setHighlighted] = useState(-1)
  const listRef = useRef(null)
  const inputRef = useRef(null)

  const items = useMemo(() => choices.map(choice => ({
    choice,
    code: String(choice.code),
    secondary: describe(choice)
  })), [choices])

  const results = useMemo(() => {
    if (!query.trim()) return items
    return fuzzysort
      .go(query.trim(), items, { keys: ['code', 'secondary'], limit: 200 })
      .map(result => result.obj)
  }, [items, query])

  // Start with the current value highlighted and scrolled into view.
  useEffect(() => {
    const current = results.findIndex(item => item.code === String(value))
    setHighlighted(query ? (results.length ? 0 : -1) : current)
  }, [results, value, query])

  useEffect(() => {
    const element = listRef.current?.querySelector(`[data-result-index="${highlighted}"]`)
    element?.scrollIntoView({ block: 'nearest' })
  }, [highlighted])

  useEffect(() => {
    setQuery('')
    inputRef.current?.focus()
  }, [choices])

  function handleKeyDown (event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!results.length) return
      const step = event.key === 'ArrowDown' ? 1 : -1
      setHighlighted(index => (index + step + results.length) % results.length)
    } else if (event.key === 'Enter' && results[highlighted]) {
      event.preventDefault()
      onSelect(results[highlighted].choice)
    }
  }

  return (
    <div className={styles.choices}>
      <div className={styles.search}>
        <Icon name="magnifying-glass" />
        <input
          ref={inputRef}
          type="text"
          aria-label="Search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        {query && (
          <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>
            <Icon name="xmark" />
          </button>
        )}
      </div>

      <ul className={styles.results} ref={listRef} role="listbox">
        {results.map((item, i) => (
          <li
            key={`${item.code}-${i}`}
            role="option"
            aria-selected={item.code === String(value)}
            data-result-index={i}
            title={item.choice.deprecated || item.choice.description || item.secondary}
            className={[
              i === highlighted ? styles.highlighted : '',
              item.code === String(value) ? styles.current : '',
              item.choice.deprecated ? styles.deprecated : ''
            ].join(' ').trim()}
            onMouseEnter={() => setHighlighted(i)}
            onClick={() => onSelect(item.choice)}
          >
            <span className={styles.resultCode}>{item.code}</span>
            {item.secondary && item.secondary !== item.code && (
              <p className={styles.resultDescription}>{item.secondary}</p>
            )}
          </li>
        ))}
        {results.length === 0 && (
          <li className={styles.empty}>No matches</li>
        )}
      </ul>
    </div>
  )
}

ChoiceList.propTypes = {
  choices: PropTypes.array.isRequired,
  value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  onSelect: PropTypes.func.isRequired
}

export default ChoiceList
