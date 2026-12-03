import { useState } from 'react'

import Icon from '../Common/Icon'
import { THEMES, THEME_ICONS, THEME_LABELS, useTheme } from '../theme'
import SettingsDialog from './SettingsDialog'
import styles from './menus.module.css'

function SettingsBar () {
  const { theme, setTheme, cycleTheme } = useTheme()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const nextTheme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]

  return (
    <div className={styles.settingsBar}>
      <button
        type="button"
        title={`Theme: ${THEME_LABELS[theme]} (click for ${THEME_LABELS[nextTheme]})`}
        aria-label="Toggle theme"
        onClick={cycleTheme}
      >
        <Icon name={THEME_ICONS[theme]} />
      </button>
      <button
        type="button"
        title="Settings"
        aria-label="Settings"
        onClick={() => setSettingsOpen(true)}
      >
        <Icon name="gear" />
      </button>

      {settingsOpen && (
        <SettingsDialog
          theme={theme}
          onChangeTheme={setTheme}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  )
}

export default SettingsBar
