// Where a behavior (&name) is used across the keymap, and renaming it everywhere.

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const mentions = (value, code) => new RegExp(`${escape(code)}(?![\\w])`).test(String(value))

/** Counts of keys, combos, macros and custom behaviors that use `&name`. */
export function behaviourUsage (keymap, name, { exceptMacro, exceptBehavior } = {}) {
  const code = `&${name}`
  const keys = (keymap.layers || []).reduce((n, layer) => n + layer.filter(b => b && b.value === code).length, 0)
  const combos = (keymap.combos || []).filter(c => !c.unresolved && c.binding && c.binding.value === code).length
  const macros = (keymap.macros || []).filter(m => (
    !m.unresolved && m.label !== exceptMacro && (m.bindings || []).some(s => s.value === code)
  )).length
  const behaviors = (keymap.behaviors || []).filter(b => (
    !b.unresolved && b.label !== exceptBehavior &&
    (b.properties || []).some(p => typeof p.value === 'string' && mentions(p.value, code))
  )).length
  const overrides = (keymap.behavior_overrides || []).filter(o => o.target === name).length
  return { keys, combos, macros, behaviors, overrides, total: keys + combos + macros + behaviors + overrides }
}

export function describeUsage ({ keys, combos, macros, behaviors, overrides, total }) {
  if (!total) return 'Not used by any key, combo, macro or behavior yet.'
  const parts = []
  const add = (n, word) => n && parts.push(`${n} ${word}${n > 1 ? 's' : ''}`)
  add(keys, 'key')
  add(combos, 'combo')
  add(macros, 'macro')
  add(behaviors, 'behavior')
  add(overrides, 'reconfiguration')
  return `Used by ${parts.join(', ')}.`
}

/** Replace `&from` with `&to` everywhere: keys, combos, macro steps, behavior properties, reconfigurations. */
export function renameEverywhere (keymap, from, to) {
  const code = `&${from}`
  const swap = binding => (binding && binding.value === code ? { ...binding, value: `&${to}` } : binding)
  const pattern = new RegExp(`${escape(code)}(?![\\w])`, 'g')
  return {
    ...keymap,
    layers: keymap.layers.map(layer => layer.map(swap)),
    combos: (keymap.combos || []).map(c => (c.unresolved ? c : { ...c, binding: swap(c.binding) })),
    macros: (keymap.macros || []).map(m => (m.unresolved ? m : { ...m, bindings: (m.bindings || []).map(swap) })),
    behaviors: (keymap.behaviors || []).map(b => (b.unresolved ? b : {
      ...b,
      properties: (b.properties || []).map(p => (
        typeof p.value === 'string' ? { ...p, value: p.value.replace(pattern, `&${to}`) } : p
      ))
    })),
    behavior_overrides: (keymap.behavior_overrides || []).map(o => (o.target === from ? { ...o, target: to } : o))
  }
}
