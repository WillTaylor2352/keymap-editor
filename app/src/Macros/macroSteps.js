import { behaviourUsage, renameEverywhere } from '../references'

// Macro control steps and checks, from https://zmk.dev/docs/keymaps/behaviors/macros

export const DEFAULT_WAIT_MS = 15 // CONFIG_ZMK_MACRO_DEFAULT_WAIT_MS
export const DEFAULT_TAP_MS = 30 // CONFIG_ZMK_MACRO_DEFAULT_TAP_MS
export const DEFAULT_QUEUE_SIZE = 64 // CONFIG_ZMK_BEHAVIORS_QUEUE_SIZE

export const CONTROLS = {
  '&macro_tap': { name: 'Tap mode', description: 'Steps after this are pressed and released (the default).' },
  '&macro_press': { name: 'Press mode', description: 'Steps after this are only pressed (held down).' },
  '&macro_release': { name: 'Release mode', description: 'Steps after this are only released.' },
  '&macro_pause_for_release': { name: 'Pause for release', description: 'Steps after this run when the macro key is released.' },
  '&macro_wait_time': { name: 'Wait time', description: 'Delay before each following step.', number: true },
  '&macro_tap_time': { name: 'Tap time', description: 'How long each following tap is held.', number: true },
  '&macro_param_1to1': { name: 'Parameter 1 → 1', description: "The macro's 1st parameter replaces the next step's 1st parameter.", needsParams: 1 },
  '&macro_param_1to2': { name: 'Parameter 1 → 2', description: "The macro's 1st parameter replaces the next step's 2nd parameter.", needsParams: 1 },
  '&macro_param_2to1': { name: 'Parameter 2 → 1', description: "The macro's 2nd parameter replaces the next step's 1st parameter.", needsParams: 2 },
  '&macro_param_2to2': { name: 'Parameter 2 → 2', description: "The macro's 2nd parameter replaces the next step's 2nd parameter.", needsParams: 2 }
}

export const isControl = step => Boolean(step && CONTROLS[step.value])

/**
 * For each step: the activation mode in effect (tap/press/release) and the
 * phase (press = when the macro key goes down, release = after a pause).
 */
export function annotateSteps (steps) {
  let mode = 'tap'
  let phase = 'press'
  return steps.map(step => {
    if (step.value === '&macro_tap') mode = 'tap'
    if (step.value === '&macro_press') mode = 'press'
    if (step.value === '&macro_release') mode = 'release'
    if (step.value === '&macro_pause_for_release') phase = 'release'
    return { mode, phase }
  })
}

/** Rough count of behavior queue slots: taps use two, presses/releases one. */
export function queueSlots (steps) {
  const notes = annotateSteps(steps)
  return steps.reduce((total, step, i) => (
    isControl(step) ? total : total + (notes[i].mode === 'tap' ? 2 : 1)
  ), 0)
}

const LABEL = /^[A-Za-z_][A-Za-z0-9_]*$/

export function validLabel (label) {
  return LABEL.test(label || '')
}

/** "error" blocks saving; "warning" is allowed but probably unintended. */
export function checkMacro (macro, macros) {
  if (macro.unresolved) return []
  const problems = []
  const steps = macro.bindings || []
  const params = macro.params || 0

  if (!validLabel(macro.label)) {
    problems.push({ level: 'error', text: 'The name must use only letters, numbers and _ and not start with a number.' })
  } else if (macros.filter(other => other.label === macro.label).length > 1) {
    problems.push({ level: 'error', text: 'Another macro has the same name.' })
  }
  if (steps.length === 0) {
    problems.push({ level: 'error', text: 'Add at least one step.' })
  }
  if (steps.some(step => step.value === `&${macro.label}`)) {
    problems.push({ level: 'error', text: 'The macro uses itself as a step.' })
  }

  steps.forEach((step, i) => {
    const control = CONTROLS[step.value]
    if (!control) return
    if (control.number) {
      const value = Number(step.params && step.params[0] && step.params[0].value)
      if (!Number.isInteger(value) || value < 0) {
        problems.push({ level: 'error', text: `Step ${i + 1}: ${control.name} needs a number of milliseconds.` })
      }
    }
    if (control.needsParams && params < control.needsParams) {
      problems.push({ level: 'warning', text: `Step ${i + 1}: ${control.name} only works in a macro that takes ${control.needsParams === 1 ? 'at least 1 parameter' : '2 parameters'}.` })
    }
    if (control.needsParams && !steps.slice(i + 1).some(next => !isControl(next))) {
      problems.push({ level: 'warning', text: `Step ${i + 1}: ${control.name} has no following key binding to pass the parameter to.` })
    }
  })

  const slots = queueSlots(steps)
  if (slots > DEFAULT_QUEUE_SIZE) {
    problems.push({
      level: 'warning',
      text: `This macro may queue about ${slots} actions, more than ZMK's default limit of ${DEFAULT_QUEUE_SIZE} (CONFIG_ZMK_BEHAVIORS_QUEUE_SIZE). Raise that setting in your .conf file or shorten the macro.`
    })
  }

  const notes = annotateSteps(steps)
  const typedKeys = steps.filter((step, i) => step.value === '&kp' && notes[i].mode === 'tap').length
  const wait = macro.wait_ms ?? DEFAULT_WAIT_MS
  const tap = macro.tap_ms ?? DEFAULT_TAP_MS
  if (typedKeys >= 3 && (wait < 30 || tap < 30)) {
    problems.push({
      level: 'warning',
      text: `For typing sequences ZMK recommends wait and tap times of at least 30 ms (this macro uses ${wait} / ${tap} ms). Shorter times can make keys arrive out of order over Bluetooth.`
    })
  }

  return problems
}

// Usage and renaming are shared with the behaviors tab (they also look inside
// custom behaviors' properties and reconfigurations).
export { describeUsage } from '../references'

export function macroUsage (keymap, label) {
  return behaviourUsage(keymap, label, { exceptMacro: label })
}

export function renameReferences (keymap, from, to) {
  return renameEverywhere(keymap, from, to)
}
