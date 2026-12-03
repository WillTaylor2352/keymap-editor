// Checks based on https://zmk.dev/docs/keymaps/conditional-layers

const NODE_NAME = /^[A-Za-z][A-Za-z0-9_,.+-]*$/

/**
 * Key bindings that switch `layer` directly (e.g. &mo 3, &lt 3 X, a custom
 * hold-tap whose first parameter is a layer). Returns [{ layer, key, text }].
 */
export function findLayerReferences (keymap, behaviours, layer) {
  const references = []
  keymap.layers.forEach((bindings, layerIndex) => {
    bindings.forEach((binding, keyIndex) => {
      const behaviour = behaviours[binding.value]
      if (!behaviour) return
      ;(behaviour.params || []).forEach((type, i) => {
        const param = (binding.params || [])[i]
        if (type === 'layer' && param && Number(param.value) === layer) {
          references.push({
            layer: layerIndex,
            key: keyIndex,
            text: [binding.value, ...(binding.params || []).map(p => p.value)].join(' ')
          })
        }
      })
    })
  })
  return references
}

/**
 * Problems for one conditional layer. `level` is "error" (can't be saved) or
 * "warning" (allowed by ZMK but probably not intended).
 */
export function checkConditionalLayer (item, allItems, keymap, behaviours) {
  if (item.unresolved) return []

  const problems = []
  const ifLayers = item.if_layers || []
  const then = item.then_layer

  if (!NODE_NAME.test(item.name || '')) {
    problems.push({ level: 'error', text: 'The name must start with a letter and use only letters, numbers, _ , . + -' })
  } else if (allItems.filter(other => other.name === item.name).length > 1) {
    problems.push({ level: 'error', text: 'Another conditional layer has the same name.' })
  }
  if (ifLayers.length === 0) {
    problems.push({ level: 'error', text: 'Choose at least one layer under "When these layers are active".' })
  }
  if (then === null || then === undefined) {
    problems.push({ level: 'error', text: 'Choose a layer to activate.' })
  }
  if (then === null || then === undefined || ifLayers.length === 0) {
    return problems
  }

  if (ifLayers.includes(then)) {
    problems.push({ level: 'warning', text: 'The layer to activate is also one of its own conditions.' })
  }
  if (then <= Math.max(...ifLayers)) {
    problems.push({
      level: 'warning',
      text: 'ZMK processes higher-numbered layers first, so the activated layer should usually have a higher number than the layers in its condition.'
    })
  }

  const references = findLayerReferences(keymap, behaviours, then)
  if (references.length) {
    const examples = references.slice(0, 3).map(r => `${r.text} (layer ${r.layer})`).join(', ')
    problems.push({
      level: 'warning',
      text: `Layer ${then} is also switched by ${references.length} key binding${references.length > 1 ? 's' : ''}: ${examples}${references.length > 3 ? ', …' : ''}. ZMK turns a conditional layer off whenever its condition isn't met, even if a key turned it on.`
    })
  }

  return problems
}

export function uniqueName (items, base = 'conditional_layer') {
  const names = new Set(items.map(item => item.name))
  let n = items.length + 1
  while (names.has(`${base}_${n}`)) n++
  return `${base}_${n}`
}
