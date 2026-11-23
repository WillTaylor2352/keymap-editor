import PropTypes from 'prop-types'

import styles from './menus.module.css'

// Same editor modes, in the same order, as the hosted editor. Tabs not built
// yet show a placeholder.
export const EDITOR_TABS = [
  { id: 'layers', name: 'layers', built: true },
  { id: 'conditional-layers', name: 'conditional layers', built: true },
  { id: 'combos', name: 'combos', built: true },
  { id: 'macros', name: 'macros', built: true },
  { id: 'behaviors', name: 'behaviors', built: true }
]

function EditorTabs (props) {
  const { activeTab, onSelect } = props

  return (
    <ul className={styles.editorModeTabs} role="tablist">
      {EDITOR_TABS.map(tab => {
        const active = tab.id === activeTab
        const classes = [
          active ? styles.activeEditTab : '',
          tab.built ? '' : styles.notBuilt
        ].join(' ').trim()

        return (
          <li key={tab.id} role="presentation">
            <button
              type="button"
              role="tab"
              aria-selected={active}
              className={classes}
              title={tab.built ? undefined : 'Not built yet'}
              onClick={() => onSelect(tab.id)}
            >
              {tab.name}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

EditorTabs.propTypes = {
  activeTab: PropTypes.string.isRequired,
  onSelect: PropTypes.func.isRequired
}

export function NotBuiltPanel ({ tab }) {
  const { name } = EDITOR_TABS.find(({ id }) => id === tab) || { name: tab }

  return (
    <div className={styles.placeholder} role="tabpanel">
      <h2>{name}</h2>
      <p>
        Editing {name} isn&apos;t built in this editor yet. Anything already in
        your <code>.keymap</code> file stays exactly as it is when you save
        layer changes.
      </p>
    </div>
  )
}

NotBuiltPanel.propTypes = {
  tab: PropTypes.string.isRequired
}

export default EditorTabs
