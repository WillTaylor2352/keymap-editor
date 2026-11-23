import get from 'lodash/get'
import PropTypes from 'prop-types'
import { useContext } from 'react'

import { SearchContext } from '../../providers'
import { getBehaviourParams } from '../../keymap'
import { getKeyStyles } from '../../key-units'

import KeyParamlist from './KeyParamlist'
import * as keyPropTypes from './keyPropTypes'
import {
  hydrateTree,
  isSimple,
  isComplex,
  makeIndex
} from './util'
import styles from './styles.module.css'

/**
 * One key on the keyboard. Clicking anywhere on the key opens the binding
 * editor on the behavior; clicking a specific value on the key opens it on
 * that parameter.
 */
function Key(props) {
  const { sources } = useContext(SearchContext)
  const { position, rotation, size } = props
  const { label, value, params, onEdit } = props

  const behaviour = get(sources.behaviours, value)
  const behaviourParams = behaviour ? getBehaviourParams(params, behaviour) : []
  const normalized = behaviour
    ? hydrateTree(value, params, sources)
    : { value, params: [] }

  const index = makeIndex(normalized)
  const positioningStyle = getKeyStyles(position, size, rotation)

  function handleSelectCode(event) {
    onEdit(event.codeIndex)
  }
  function handleSelectBehaviour(event) {
    event.stopPropagation()
    onEdit(0)
  }
  function handleKeyDown(event) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onEdit(0)
    }
  }

  return (
    <div
      className={styles.key}
      role="button"
      tabIndex={0}
      aria-label={`Edit key: ${value} ${(params || []).map(p => p.value).join(' ')}`.trim()}
      data-label={label}
      data-u={size.u}
      data-h={size.h}
      data-simple={isSimple(normalized)}
      data-long={isComplex(normalized, behaviourParams)}
      style={positioningStyle}
      onClick={() => onEdit(0)}
      onKeyDown={handleKeyDown}
    >
    {behaviour ? (
      <span
        className={styles['behaviour-binding']}
        onClick={handleSelectBehaviour}
      >
        {behaviour.code}
      </span>
    ) : (
      <span className={styles['behaviour-binding']}>{value}</span>
    )}
    <KeyParamlist
      root={true}
      index={index}
      params={behaviourParams}
      values={normalized.params}
      onSelect={handleSelectCode}
    />
  </div>
  )
}

Key.propTypes = {
  position: PropTypes.shape({
    x: PropTypes.number.isRequired,
    y: PropTypes.number.isRequired
  }),
  rotation: PropTypes.shape({
    a: PropTypes.number,
    rx: PropTypes.number,
    ry: PropTypes.number
  }),
  size: PropTypes.shape({
    u: PropTypes.number.isRequired,
    h: PropTypes.number.isRequired
  }),
  label: PropTypes.string,
  value: keyPropTypes.value.isRequired,
  params: PropTypes.arrayOf(keyPropTypes.node),
  onEdit: PropTypes.func.isRequired
}

export default Key
