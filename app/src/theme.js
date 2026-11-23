import { useCallback, useEffect, useState } from 'react'

// Same model as the hosted editor: an explicit light/dark choice, or follow
// the operating system's setting. The choice is stored per browser.
export const THEMES = ['light', 'dark', 'system']

export const THEME_ICONS = {
  light: 'sun',
  dark: 'moon',
  system: 'circle-half-stroke'
}

export const THEME_LABELS = {
  light: 'Light',
  dark: 'Dark',
  system: 'Match system'
}

const STORAGE_KEY = 'theme'

export function getStoredTheme () {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return THEMES.includes(value) ? value : 'system'
  } catch (err) {
    return 'system'
  }
}

function storeTheme (theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme)
  } catch (err) {
    // Storage can be unavailable (private window, blocked site data); the
    // theme still applies for this session.
  }
}

/** Set the theme on <body>, where the CSS tokens in index.css pick it up. */
export function applyTheme (theme) {
  document.body.dataset.theme = theme
}

export function useTheme () {
  const [theme, setThemeState] = useState(getStoredTheme)

  useEffect(() => applyTheme(theme), [theme])

  const setTheme = useCallback(next => {
    storeTheme(next)
    setThemeState(next)
  }, [])

  const cycleTheme = useCallback(() => {
    setTheme(THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length])
  }, [theme, setTheme])

  return { theme, setTheme, cycleTheme }
}
