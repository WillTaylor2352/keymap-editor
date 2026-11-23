// Checks based on https://zmk.dev/docs/keymaps/combos

const NODE_NAME = /^[A-Za-z][A-Za-z0-9_,.+-]*$/

/** "&kp LA(F4)" style text for a parsed binding ({ value, params }). */
export function bindingText (binding) {
  if (!binding || !binding.value) return ''
  const encode = node => {
    const children = (node.params || []).map(encode)
    return `${node.value}${children.length ? `(${children.join(',')})` : ''}`
  }
  return [binding.value, ...(binding.params || []).map(encode)].join(' ')
}

const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x))
const layersOverlap = (a, b) => !a || !b || a.some(layer => b.includes(layer))

/**
 * Problems for one combo. "error" blocks saving; "warning" is allowed by
 * ZMK but probably not intended.
 */
export function checkCombo (combo, combos, layerCount) {
  if (combo.unresolved) return []
  const problems = []
  const positions = combo.key_positions || []

  if (!NODE_NAME.test(combo.name || '')) {
    problems.push({ level: 'error', text: 'The name must start with a letter and use only letters, numbers, _ , . + -' })
  } else if (combos.filter(other => other.name === combo.name).length > 1) {
    problems.push({ level: 'error', text: 'Another combo has the same name.' })
  }
  if (!combo.binding || !combo.binding.value) {
    problems.push({ level: 'error', text: 'Choose what the combo does (Binding).' })
  }
  if (positions.length === 0) {
    problems.push({ level: 'error', text: 'Click keys on the keyboard to add them to the combo.' })
  } else if (positions.length === 1) {
    problems.push({ level: 'warning', text: 'A combo usually needs at least two keys.' })
  }
  if ((combo.layers || []).some(layer => layer >= layerCount)) {
    problems.push({ level: 'error', text: 'This combo is limited to a layer that no longer exists.' })
  }

  const duplicate = combos.find(other => (
    other !== combo && !other.unresolved &&
    positions.length > 0 && sameSet(positions, other.key_positions || []) &&
    layersOverlap(combo.layers, other.layers)
  ))
  if (duplicate) {
    problems.push({
      level: 'warning',
      text: `"${duplicate.name}" uses the same keys on an overlapping set of layers, so only one of them can trigger.`
    })
  }

  return problems
}
