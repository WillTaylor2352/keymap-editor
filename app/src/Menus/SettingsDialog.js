import PropTypes from 'prop-types'

import DialogBox from '../Common/DialogBox'
import Modal from '../Common/Modal'
import { THEMES, THEME_LABELS } from '../theme'
import styles from './menus.module.css'

function SettingsDialog (props) {
  const { theme, onChangeTheme, onClose } = props

  return (
    <Modal>
      <DialogBox dismissText="Close" onDismiss={onClose}>
        <div className={styles.settings}>
          <h2>Settings</h2>

          <fieldset>
            <legend>Appearance</legend>
            {THEMES.map(value => (
              <label key={value} htmlFor={`theme-${value}`}>
                <input
                  id={`theme-${value}`}
                  type="radio"
                  name="theme"
                  value={value}
                  checked={theme === value}
                  onChange={() => onChangeTheme(value)}
                />
                {' '}{THEME_LABELS[value]}
              </label>
            ))}
            <p className={styles.description}>
              The sun/moon button in the top-right corner cycles through these too.
              Your choice is saved in this browser.
            </p>
          </fieldset>
        </div>
      </DialogBox>
    </Modal>
  )
}

SettingsDialog.propTypes = {
  theme: PropTypes.oneOf(THEMES).isRequired,
  onChangeTheme: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired
}

export default SettingsDialog
