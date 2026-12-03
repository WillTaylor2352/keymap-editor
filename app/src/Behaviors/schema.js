// Property schemas for custom behaviors, from https://zmk.dev/docs/config/behaviors
// and the per-behavior pages (hold-tap, mod-morph, tap-dance, sticky-key,
// caps-word, key-repeat, key-toggle, layers). Properties are stored as raw
// devicetree text; `parse`/`render` convert to and from typed values.

export const MODIFIERS = ['MOD_LCTL', 'MOD_LSFT', 'MOD_LALT', 'MOD_LGUI', 'MOD_RCTL', 'MOD_RSFT', 'MOD_RALT', 'MOD_RGUI']

const DISPLAY_NAME = {
  name: 'display-name', type: 'string', label: 'Display name', hint: 'Shown on displays and in ZMK Studio.'
}
const TOGGLE_MODE = {
  name: 'toggle-mode', type: 'enum', options: ['flip', 'on', 'off'], default: 'flip',
  hint: '"on" only turns it on, "off" only turns it off.'
}

export const BEHAVIOR_TYPES = {
  'zmk,behavior-hold-tap': {
    title: 'Hold-Tap',
    cells: 2,
    docs: 'https://zmk.dev/docs/keymaps/behaviors/hold-tap',
    summary: 'One thing when held, another when tapped (like &mt and &lt).',
    props: [
      { name: 'bindings', type: 'phandles', count: 2, labels: ['Hold', 'Tap'], required: true, initial: ['&kp', '&kp'], hint: 'Behaviors without parameters; the two values given where it is bound are passed to them.' },
      { name: 'flavor', type: 'enum', options: ['hold-preferred', 'balanced', 'tap-preferred', 'tap-unless-interrupted'], default: 'hold-preferred', hint: 'How hold vs tap is decided.' },
      { name: 'tapping-term-ms', type: 'int', label: 'Tapping term (ms)', default: 200, hint: 'Held longer than this counts as a hold.' },
      { name: 'quick-tap-ms', type: 'int', label: 'Quick tap (ms)', default: 'off', hint: 'Pressing again within this time always taps (e.g. for key repeat).' },
      { name: 'require-prior-idle-ms', type: 'int', label: 'Require prior idle (ms)', default: 'off', hint: 'If another key was pressed this recently, always tap.' },
      { name: 'hold-trigger-key-positions', type: 'positions', label: 'Hold trigger key positions', hint: 'If set, only these keys can trigger a hold when pressed during the tapping term.' },
      { name: 'hold-trigger-on-release', type: 'bool', hint: 'Check hold-trigger positions when the other key is released (recommended for home-row mods).' },
      { name: 'retro-tap', type: 'bool', hint: 'Tap on release if no other key was pressed.' },
      { name: 'hold-while-undecided', type: 'bool', hint: 'Activate the hold immediately, release it if it turns out to be a tap.' },
      { name: 'hold-while-undecided-linger', type: 'bool', hint: 'Keep holding until after the tap is released.' },
      DISPLAY_NAME
    ]
  },
  'zmk,behavior-mod-morph': {
    title: 'Mod-Morph',
    cells: 0,
    docs: 'https://zmk.dev/docs/keymaps/behaviors/mod-morph',
    summary: 'Does something different while a modifier is held (like &gresc).',
    props: [
      { name: 'bindings', type: 'bindings', count: 2, labels: ['Normally', 'With modifier'], required: true, initial: ['&kp ESC', '&kp GRAVE'] },
      { name: 'mods', type: 'mods', label: 'Modifiers', required: true, initial: ['MOD_LSFT', 'MOD_RSFT'], hint: 'Any one of these switches to the second binding.' },
      { name: 'keep-mods', type: 'mods', label: 'Keep modifiers', hint: 'Modifiers still sent along with the second binding (default: none).' },
      DISPLAY_NAME
    ]
  },
  'zmk,behavior-tap-dance': {
    title: 'Tap-Dance',
    cells: 0,
    docs: 'https://zmk.dev/docs/keymaps/behaviors/tap-dance',
    summary: 'Different results for 1, 2, 3… taps.',
    props: [
      { name: 'bindings', type: 'bindings', min: 1, labels: n => `${n} tap${n > 1 ? 's' : ''}`, required: true, initial: ['&kp A', '&kp B'] },
      { name: 'tapping-term-ms', type: 'int', label: 'Tapping term (ms)', default: 200, hint: 'Time allowed between taps.' },
      DISPLAY_NAME
    ]
  },
  'zmk,behavior-sticky-key': {
    title: 'Sticky Key',
    cells: 1,
    docs: 'https://zmk.dev/docs/keymaps/behaviors/sticky-key',
    summary: 'Stays active until the next key press (like &sk and &sl).',
    props: [
      { name: 'bindings', type: 'phandles', count: 1, labels: ['Behavior'], required: true, initial: ['&kp'] },
      { name: 'release-after-ms', type: 'int', label: 'Release after (ms)', default: 1000 },
      { name: 'quick-release', type: 'bool', hint: 'Release on the next key press instead of its release.' },
      { name: 'lazy', type: 'bool', hint: 'Activate just before the next key instead of right away.' },
      { name: 'ignore-modifiers', type: 'bool', hint: 'Sticky modifiers chain together (on for &sk).' },
      DISPLAY_NAME
    ]
  },
  'zmk,behavior-caps-word': {
    title: 'Caps Word',
    cells: 0,
    docs: 'https://zmk.dev/docs/keymaps/behaviors/caps-word',
    summary: 'Capitalizes letters until a word ends (like &caps_word).',
    props: [
      { name: 'continue-list', type: 'keycodes', label: 'Continue list', default: 'UNDERSCORE BACKSPACE DELETE', hint: 'Keys that don\'t end caps word (letters and numbers always continue).' },
      { name: 'mods', type: 'mods', label: 'Modifiers', default: 'MOD_LSFT', hint: 'Applied to letters.' },
      DISPLAY_NAME
    ]
  },
  'zmk,behavior-key-repeat': {
    title: 'Key Repeat',
    cells: 0,
    docs: 'https://zmk.dev/docs/keymaps/behaviors/key-repeat',
    summary: 'Sends the last key again (like &key_repeat).',
    props: [
      { name: 'usage-pages', type: 'raw', label: 'Usage pages', default: '<HID_USAGE_KEY>', hint: 'e.g. <HID_USAGE_KEY HID_USAGE_CONSUMER>' },
      DISPLAY_NAME
    ]
  },
  'zmk,behavior-key-toggle': {
    title: 'Key Toggle',
    cells: 1,
    docs: 'https://zmk.dev/docs/keymaps/behaviors/key-toggle',
    summary: 'Press on one tap, release on the next (like &kt).',
    props: [TOGGLE_MODE, DISPLAY_NAME]
  },
  'zmk,behavior-toggle-layer': {
    title: 'Toggle Layer',
    cells: 1,
    docs: 'https://zmk.dev/docs/keymaps/behaviors/layers',
    summary: 'Turns a layer on/off (like &tog).',
    note: 'ZMK\'s layers page uses this compatible; its configuration reference spells it "zmk,behavior-layer-toggle". Check which your ZMK version accepts if the build fails.',
    props: [
      TOGGLE_MODE,
      { name: 'locking', type: 'bool', hint: 'Can lock and unlock the layer in the on state.' },
      DISPLAY_NAME
    ]
  }
}

/** Which schema a built-in behavior uses, for reconfigurations. */
export const BUILT_IN_TYPES = {
  mt: 'zmk,behavior-hold-tap',
  lt: 'zmk,behavior-hold-tap',
  sk: 'zmk,behavior-sticky-key',
  sl: 'zmk,behavior-sticky-key',
  caps_word: 'zmk,behavior-caps-word',
  key_repeat: 'zmk,behavior-key-repeat',
  kt: 'zmk,behavior-key-toggle',
  tog: 'zmk,behavior-toggle-layer',
  gresc: 'zmk,behavior-mod-morph'
}

// ---- raw devicetree text <-> typed values ----

function splitTopLevel (text) {
  const parts = []
  let depth = 0
  let current = ''
  for (const ch of text) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  parts.push(current)
  return parts.map(p => p.trim()).filter(Boolean)
}

function parseParam (text) {
  const match = text.match(/^([^()]+)\((.*)\)$/)
  if (!match) return { value: text, params: [] }
  return { value: match[1], params: splitTopLevel(match[2]).map(parseParam) }
}

/** "&kp LC(A)" -> { value: '&kp', params: [{ value: 'LC', params: [{ value: 'A' }] }] } */
export function parseBinding (text) {
  const tokens = String(text).trim().split(/\s+/)
  return { value: tokens[0], params: tokens.slice(1).map(parseParam) }
}

function groups (raw) {
  const found = []
  const rest = String(raw).replace(/<([^<>]*)>/g, (_, inner) => {
    found.push(inner.trim())
    return ''
  })
  return rest.replace(/[\s,]/g, '') === '' ? found : null
}

/** Typed value from raw text, or undefined if it doesn't fit the type. */
export function parseValue (prop, raw) {
  if (raw === undefined || raw === null) return undefined
  switch (prop.type) {
    case 'bool':
      return raw === true
    case 'int': {
      const match = String(raw).match(/^<\s*\(?\s*(-?\d+)\s*\)?\s*>$/)
      return match ? Number(match[1]) : undefined
    }
    case 'enum':
    case 'string': {
      const match = String(raw).match(/^"((?:[^"\\]|\\.)*)"$/)
      if (!match) return undefined
      const value = match[1].replace(/\\"/g, '"')
      return prop.type === 'enum' && !prop.options.includes(value) ? undefined : value
    }
    case 'positions': {
      const match = String(raw).match(/^<([\d\s]*)>$/)
      return match ? match[1].trim().split(/\s+/).filter(Boolean).map(Number) : undefined
    }
    case 'phandles': {
      const list = groups(raw)
      return list && list.every(g => /^&\w+$/.test(g)) ? list : undefined
    }
    case 'bindings': {
      const list = groups(raw)
      return list && list.every(g => /^&\w+/.test(g) && !/\s&/.test(g)) ? list.map(parseBinding) : undefined
    }
    case 'mods': {
      const match = String(raw).match(/^<\s*\(?\s*([A-Z_|\s]*?)\s*\)?\s*>$/)
      if (!match) return undefined
      const names = match[1].split('|').map(s => s.trim()).filter(Boolean)
      return names.every(n => MODIFIERS.includes(n)) ? names : undefined
    }
    case 'keycodes': {
      const match = String(raw).match(/^<([A-Z0-9_\s]*)>$/)
      return match ? match[1].trim().split(/\s+/).filter(Boolean) : undefined
    }
    default:
      return String(raw)
  }
}

/** Raw text for a typed value (bools are handled by the caller). */
export function renderValue (prop, value) {
  switch (prop.type) {
    case 'int': return value < 0 ? `<(${value})>` : `<${value}>`
    case 'enum':
    case 'string': return `"${String(value).replace(/"/g, '\\"')}"`
    case 'positions': return `<${value.join(' ')}>`
    case 'phandles': return value.map(v => `<${v}>`).join(', ')
    case 'bindings': return value.map(v => `<${bindingToText(v)}>`).join(', ')
    case 'mods': return value.length === 1 ? `<${value[0]}>` : `<(${value.join('|')})>`
    case 'keycodes': return `<${value.join(' ')}>`
    default: return String(value)
  }
}

export function bindingToText (binding) {
  if (!binding || !binding.value) return ''
  const encode = node => {
    const children = (node.params || []).map(encode)
    return `${node.value}${children.length ? `(${children.join(',')})` : ''}`
  }
  return [binding.value, ...(binding.params || []).map(encode)].join(' ')
}

/** Initial properties for a new behavior of `compatible`. */
export function initialProperties (compatible) {
  const type = BEHAVIOR_TYPES[compatible]
  if (!type) return []
  return type.props.filter(p => p.required).map(p => ({
    name: p.name,
    value: p.type === 'bindings' ? p.initial.map(b => `<${b}>`).join(', ') : renderValue(p, p.initial)
  }))
}

/** Replace, add (at the end) or remove (null) the property called `name`. */
export function setProperty (properties, name, next) {
  const list = properties || []
  const index = list.findIndex(p => !p.raw && p.name === name)
  if (next === null) return index === -1 ? list : list.filter((_, i) => i !== index)
  if (index === -1) return [...list, next]
  return list.map((p, i) => (i === index ? next : p))
}

/** Problems for a custom behavior. "error" blocks saving. */
export function checkBehavior (behavior, allBehaviors) {
  if (behavior.unresolved) return []
  const problems = []
  const type = BEHAVIOR_TYPES[behavior.compatible]
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(behavior.label || '')) {
    problems.push({ level: 'error', text: 'The name must use only letters, numbers and _ and not start with a number.' })
  } else if (allBehaviors.filter(b => b.label === behavior.label).length > 1) {
    problems.push({ level: 'error', text: 'Another behavior has the same name.' })
  }
  if (!type) return problems

  type.props.forEach(prop => {
    const property = (behavior.properties || []).find(p => !p.raw && p.name === prop.name)
    if (!property || property.deleted) {
      if (prop.required) problems.push({ level: 'error', text: `"${prop.label || prop.name}" is required.` })
      return
    }
    const value = parseValue(prop, property.value)
    if (value === undefined) {
      problems.push({ level: 'warning', text: `"${prop.name}" has a value the editor can't read; it's shown as raw text.` })
      return
    }
    if (prop.count && Array.isArray(value) && value.length !== prop.count) {
      problems.push({ level: 'error', text: `"${prop.name}" needs exactly ${prop.count} entr${prop.count > 1 ? 'ies' : 'y'}.` })
    }
    if (prop.min && Array.isArray(value) && value.length < prop.min) {
      problems.push({ level: 'error', text: `"${prop.name}" needs at least ${prop.min} entr${prop.min > 1 ? 'ies' : 'y'}.` })
    }
    if (prop.required && Array.isArray(value) && value.length === 0) {
      problems.push({ level: 'error', text: `"${prop.label || prop.name}" is required.` })
    }
  })

  if (behavior.compatible === 'zmk,behavior-hold-tap') {
    const bindings = parseValue(type.props[0], ((behavior.properties || []).find(p => p.name === 'bindings') || {}).value) || []
    const twoParam = ['&bt', '&rgb_ug', '&bl', '&out', '&ext_power']
    if (bindings.some(b => twoParam.includes(b))) {
      problems.push({ level: 'warning', text: 'ZMK\'s hold-tap can\'t use behaviors that take two parameters (like &bt or &rgb_ug); use a macro instead.' })
    }
  }
  return problems
}
