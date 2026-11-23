/**
 * Minimal reader/writer for ZMK `.keymap` devicetree source.
 *
 * The original local mode regenerated the whole `.keymap` from a JSON file and
 * a generic template, which threw away combos, macros, custom behaviours,
 * `#define`s and comments. This module instead locates the layer nodes inside
 * the `zmk,keymap` node and rewrites only the contents of each layer's
 * `bindings = < ... >;` property, leaving everything else byte-for-byte intact.
 * Conditional layers are handled the same way: only their node is rewritten,
 * and only when they changed.
 */

const isEqual = require('lodash/isEqual')
const keyBy = require('lodash/keyBy')

class KeymapSourceError extends Error {
  constructor (message) {
    super(message)
    this.name = 'KeymapSourceError'
  }
}

// Behaviours whose parameter is a layer index (used to type hold-tap params).
const LAYER_BEHAVIOURS = new Set(['&mo', '&to', '&tog', '&sl'])

/**
 * Replace comments with spaces (newlines kept) so that offsets in the masked
 * text line up exactly with the original text. String literals are skipped so
 * `//` inside a string is not treated as a comment.
 */
function maskComments (text) {
  const out = text.split('')
  let i = 0

  while (i < text.length) {
    const ch = text[i]
    const next = text[i + 1]

    if (ch === '"') {
      i++
      while (i < text.length && text[i] !== '"') {
        if (text[i] === '\\') i++
        i++
      }
      i++
    } else if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') out[i++] = ' '
    } else if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2)
      const stop = end === -1 ? text.length : end + 2
      for (; i < stop; i++) {
        if (text[i] !== '\n') out[i] = ' '
      }
    } else {
      i++
    }
  }

  return out.join('')
}

/** Index of the `}` matching the `{` at `openIndex`. */
function findBlockEnd (masked, openIndex) {
  let depth = 0
  for (let i = openIndex; i < masked.length; i++) {
    if (masked[i] === '{') depth++
    else if (masked[i] === '}') {
      depth--
      if (depth === 0) return i
    }
  }
  throw new KeymapSourceError('Unbalanced braces in keymap file')
}

/** Index of the `{` that opens the block containing `index`. */
function findEnclosingOpen (masked, index) {
  let depth = 0
  for (let i = index - 1; i >= 0; i--) {
    if (masked[i] === '}') depth++
    else if (masked[i] === '{') {
      if (depth === 0) return i
      depth--
    }
  }
  throw new KeymapSourceError('Could not find enclosing node')
}

/** Direct child nodes of the block spanning (open, close). */
function findChildNodes (masked, open, close) {
  const children = []
  let i = open + 1
  let segmentStart = i

  while (i < close) {
    const ch = masked[i]
    if (ch === ';') {
      segmentStart = i + 1
    } else if (ch === '{') {
      const header = masked.slice(segmentStart, i).trim()
      const end = findBlockEnd(masked, i)
      const nameMatch = header.match(/(?:([A-Za-z_][\w]*)\s*:\s*)?([^\s:]+)$/)

      children.push({
        label: nameMatch ? nameMatch[1] : undefined,
        name: nameMatch ? nameMatch[2] : header,
        headerStart: segmentStart + (masked.slice(segmentStart, i).length - masked.slice(segmentStart, i).trimStart().length),
        open: i,
        close: end
      })

      i = end
      segmentStart = end + 1
      // Skip the `;` that terminates the node.
    }
    i++
  }

  return children
}

function lineIndentAt (text, index) {
  const lineStart = text.lastIndexOf('\n', index - 1) + 1
  return text.slice(lineStart).match(/^[ \t]*/)[0]
}

function tokenizeBindings (raw) {
  const bindings = []
  for (const token of raw.split(/\s+/).filter(Boolean)) {
    if (token.startsWith('&') || bindings.length === 0) {
      bindings.push(token)
    } else {
      bindings[bindings.length - 1] += ` ${token}`
    }
  }
  return bindings
}

/**
 * Locate the keymap node and its layers.
 * @returns {{ keymapNode, layers: Array }}
 */
function locateLayers (text) {
  const masked = maskComments(text)
  const compat = masked.match(/compatible\s*=\s*"zmk,keymap"\s*;/)

  if (!compat) {
    throw new KeymapSourceError('No node with compatible = "zmk,keymap" was found')
  }

  const open = findEnclosingOpen(masked, compat.index)
  const close = findBlockEnd(masked, open)
  const keymapNode = { open, close }

  const layers = findChildNodes(masked, open, close).map(node => {
    const body = masked.slice(node.open + 1, node.close)
    const bindingsMatch = body.match(/\bbindings\s*=\s*</)
    if (!bindingsMatch) return null

    const bindingsStart = node.open + 1 + bindingsMatch.index + bindingsMatch[0].length
    const bindingsEnd = masked.indexOf('>', bindingsStart)
    const displayName = body.match(/\bdisplay-name\s*=\s*"([^"]*)"/)

    return {
      ...node,
      bindingsPropStart: node.open + 1 + bindingsMatch.index,
      bindingsStart,
      bindingsEnd,
      displayName: displayName ? displayName[1] : undefined,
      displayNameStart: displayName ? node.open + 1 + displayName.index + displayName[0].indexOf('"') + 1 : undefined,
      bindings: tokenizeBindings(masked.slice(bindingsStart, bindingsEnd))
    }
  }).filter(Boolean)

  return { keymapNode, layers }
}

/**
 * Read layer names and bindings from `.keymap` source.
 * @returns {{ layer_names: string[], layers: string[][] }}
 */
function readKeymap (text) {
  const { layers } = locateLayers(text)
  const conditional = locateConditionalLayers(text)
  const combos = locateCombos(text)
  return {
    layer_names: layers.map(layer => layer.displayName || layer.name),
    layers: layers.map(layer => layer.bindings),
    conditional_layers: conditional ? conditional.items.map(toConditionalItem) : [],
    combos: combos ? combos.items.map(toComboItem) : [],
    macros: locateMacros(text).macros.map(toMacroItem),
    behaviors: locateBehaviors(text).nodes.map(toBehaviorItem),
    behavior_overrides: locateOverrides(text).map(toOverrideItem)
  }
}

/*
 * Conditional layers (https://zmk.dev/docs/keymaps/conditional-layers):
 *
 *   conditional_layers {
 *       compatible = "zmk,conditional-layers";
 *       tri_layer {
 *           if-layers = <1 2>;
 *           then-layer = <3>;
 *       };
 *   };
 *
 * The editor exchanges them as { name, if_layers: [1, 2], then_layer: 3 }.
 * Layer numbers written as simple `#define NAME 3` macros are resolved for
 * display and written back as the same names. Entries using anything more
 * complex are passed through untouched as { name, unresolved: true, source }.
 */
const NODE_NAME = /^[A-Za-z][A-Za-z0-9_,.+-]*$/

function readDefines (masked) {
  const defines = {}
  const pattern = /^[ \t]*#define[ \t]+([A-Za-z_]\w*)[ \t]+(\d+)[ \t]*$/gm
  let match
  while ((match = pattern.exec(masked))) {
    defines[match[1]] = Number(match[2])
  }
  return defines
}

function parseCells (raw, defines) {
  const tokens = String(raw || '').trim().split(/\s+/).filter(Boolean)
  const values = tokens.map(token => (
    /^\d+$/.test(token) ? Number(token) : (token in defines ? defines[token] : null)
  ))
  return { tokens, values, resolved: values.every(value => value !== null) }
}

function locateConditionalLayers (text) {
  const masked = maskComments(text)
  const compat = masked.match(/compatible\s*=\s*"zmk,conditional-layers"\s*;/)
  if (!compat) return null

  const open = findEnclosingOpen(masked, compat.index)
  const close = findBlockEnd(masked, open)
  const defines = readDefines(masked)

  const items = findChildNodes(masked, open, close).map(node => {
    const body = masked.slice(node.open + 1, node.close)
    const ifMatch = body.match(/\bif-layers\s*=\s*<([^>]*)>/)
    const thenMatch = body.match(/\bthen-layer\s*=\s*<([^>]*)>/)
    return {
      name: node.name,
      ifCells: parseCells(ifMatch && ifMatch[1], defines),
      thenCells: parseCells(thenMatch && thenMatch[1], defines),
      raw: text.slice(node.headerStart, node.close + 1)
    }
  })

  return { open, close, items }
}

function toConditionalItem (item) {
  const { name, ifCells, thenCells, raw } = item
  const resolved = (
    ifCells.resolved && ifCells.values.length > 0 &&
    thenCells.resolved && thenCells.values.length === 1
  )

  return resolved
    ? { name, if_layers: ifCells.values, then_layer: thenCells.values[0] }
    : { name, if_layers: [], then_layer: null, unresolved: true, source: raw.replace(/\s+/g, ' ') }
}

function validateConditionalLayers (items, layerCount, originalByName) {
  const seen = new Set()
  const isLayer = value => Number.isInteger(value) && value >= 0 && value < layerCount

  items.forEach((item, i) => {
    const label = item && item.name ? `"${item.name}"` : `#${i + 1}`
    if (!item || !NODE_NAME.test(item.name || '')) {
      throw new KeymapSourceError(
        `Conditional layer ${label} needs a name that starts with a letter and uses only letters, numbers, _ , . + -`
      )
    }
    if (seen.has(item.name)) {
      throw new KeymapSourceError(`Two conditional layers are named ${label}; names must be unique`)
    }
    seen.add(item.name)

    if (item.unresolved) {
      if (!originalByName[item.name]) {
        throw new KeymapSourceError(`Conditional layer ${label} can't be written: its original definition wasn't found`)
      }
      return
    }

    const ifLayers = item.if_layers || []
    if (ifLayers.length === 0 || !ifLayers.every(isLayer)) {
      throw new KeymapSourceError(`Conditional layer ${label} needs at least one valid "when these layers are active" layer`)
    }
    if (!isLayer(item.then_layer)) {
      throw new KeymapSourceError(`Conditional layer ${label} needs a valid layer to activate`)
    }
  })
}

/** Edits that bring the file's conditional_layers node in line with `items`. */
function conditionalLayerEdits (text, keymapNode, items, layerCount) {
  if (!Array.isArray(items)) return []

  const located = locateConditionalLayers(text)
  const originals = located ? located.items : []
  if (isEqual(originals.map(toConditionalItem), items)) return []

  const originalByName = keyBy(originals, 'name')
  validateConditionalLayers(items, layerCount, originalByName)

  // Reuse #define names for layer numbers that the file already writes that way.
  const tokenFor = {}
  originals.forEach(({ ifCells, thenCells }) => {
    ;[ifCells, thenCells].forEach(({ tokens, values }) => {
      tokens.forEach((token, i) => {
        if (!/^\d+$/.test(token) && values[i] !== null) tokenFor[values[i]] = token
      })
    })
  })
  const cell = value => tokenFor[value] || String(value)

  const outer = lineIndentAt(text, located ? located.open : keymapNode.open)
  const inner = `${outer}    `
  const children = items.map(item => {
    const original = originalByName[item.name]
    if (original && (item.unresolved || isEqual(toConditionalItem(original), item))) {
      return `${inner}${original.raw};`
    }
    return [
      `${inner}${item.name} {`,
      `${inner}    if-layers = <${item.if_layers.map(cell).join(' ')}>;`,
      `${inner}    then-layer = <${cell(item.then_layer)}>;`,
      `${inner}};`
    ].join('\n')
  })

  const body = items.length
    ? `\n${inner}compatible = "zmk,conditional-layers";\n\n${children.join('\n\n')}\n${outer}`
    : ' compatible = "zmk,conditional-layers"; '

  if (located) {
    return [{ start: located.open + 1, end: located.close, text: body }]
  }
  if (!items.length) return []

  // No conditional_layers node yet: add one right after the keymap node.
  const insertAt = keymapNode.close + text.slice(keymapNode.close).indexOf(';') + 1
  return [{ start: insertAt, end: insertAt, text: `\n\n${outer}conditional_layers {${body}};` }]
}

/*
 * Combos (https://zmk.dev/docs/keymaps/combos):
 *
 *   combos {
 *       compatible = "zmk,combos";
 *       combo_esc {
 *           bindings = <&kp ESC>;
 *           key-positions = <0 1>;
 *           timeout-ms = <50>;               // optional, ZMK default 50
 *           require-prior-idle-ms = <150>;   // optional, default off
 *           layers = <0 1>;                  // optional, default all layers
 *           slow-release;                    // optional flag
 *       };
 *   };
 *
 * Exchanged as { id, name, binding, key_positions, timeout_ms,
 * require_prior_idle_ms, layers, slow_release, extra } where `id` is the
 * node name in the file (so renames can be matched up), unset options are
 * null, and `extra` holds any other properties verbatim. Combos the editor
 * can't read are passed through as { id, name, unresolved: true, source }.
 */
const COMBO_PROPS = ['bindings', 'key-positions', 'timeout-ms', 'require-prior-idle-ms', 'layers', 'slow-release']

/** Top-level `name = value;` / `flag;` statements between start and end. */
function splitStatements (masked, start, end) {
  const statements = []
  let depth = 0
  let segmentStart = start
  for (let i = start; i < end; i++) {
    const ch = masked[i]
    if (ch === '{') depth++
    else if (ch === '}') depth--
    else if (ch === ';' && depth === 0) {
      statements.push(masked.slice(segmentStart, i + 1).trim().replace(/\s+/g, ' '))
      segmentStart = i + 1
    }
  }
  return statements
}

function angleCells (value) {
  const match = typeof value === 'string' && value.trim().match(/^<([^<>]*)>$/)
  return match ? match[1] : null
}

function parseInteger (value) {
  const inner = angleCells(value)
  const match = inner !== null && inner.trim().match(/^\(?\s*(-?\d+)\s*\)?$/)
  return match ? Number(match[1]) : undefined
}

function locateCombos (text) {
  const masked = maskComments(text)
  const compat = masked.match(/compatible\s*=\s*"zmk,combos"\s*;/)
  if (!compat) return null

  const open = findEnclosingOpen(masked, compat.index)
  const close = findBlockEnd(masked, open)
  const defines = readDefines(masked)

  const items = findChildNodes(masked, open, close).map(node => {
    const props = {}
    const extra = []
    splitStatements(masked, node.open + 1, node.close).forEach(statement => {
      const match = statement.match(/^([#\w,.+-]+)\s*(?:=\s*([\s\S]*?))?\s*;$/)
      if (match && COMBO_PROPS.includes(match[1])) {
        props[match[1]] = match[2] === undefined ? true : match[2]
      } else {
        extra.push(statement)
      }
    })

    return {
      ...node,
      props,
      extra,
      defines,
      positionCells: parseCells(angleCells(props['key-positions']), defines),
      layerCells: parseCells(angleCells(props.layers), defines),
      raw: text.slice(node.headerStart, node.close + 1)
    }
  })

  return { open, close, items }
}

function toComboItem (node) {
  const { name, props, extra, positionCells, layerCells, raw } = node
  const unresolved = { id: name, name, unresolved: true, source: raw.replace(/\s+/g, ' ') }

  const bindingCells = angleCells(props.bindings)
  const bindings = bindingCells === null ? [] : tokenizeBindings(bindingCells)
  if (bindings.length !== 1) return unresolved
  if (!positionCells.resolved || positionCells.values.length === 0) return unresolved
  if (props.layers !== undefined && !layerCells.resolved) return unresolved

  const timeout = props['timeout-ms'] === undefined ? null : parseInteger(props['timeout-ms'])
  const idle = props['require-prior-idle-ms'] === undefined ? null : parseInteger(props['require-prior-idle-ms'])
  if (timeout === undefined || idle === undefined) return unresolved

  return {
    id: name,
    name,
    binding: bindings[0],
    key_positions: positionCells.values,
    timeout_ms: timeout,
    require_prior_idle_ms: idle,
    layers: props.layers === undefined || layerCells.values.length === 0 ? null : layerCells.values,
    slow_release: props['slow-release'] === true,
    extra
  }
}

/** Comparable form of a combo, ignoring formatting differences. */
function normalizeCombo (item) {
  if (item.unresolved) return { id: item.id, name: item.name, unresolved: true }
  return {
    id: item.id === undefined ? null : item.id,
    name: item.name,
    binding: String(item.binding || '').trim().replace(/\s+/g, ' '),
    key_positions: item.key_positions || [],
    timeout_ms: item.timeout_ms ?? null,
    require_prior_idle_ms: item.require_prior_idle_ms ?? null,
    layers: item.layers && item.layers.length ? item.layers : null,
    slow_release: !!item.slow_release,
    extra: item.extra || []
  }
}

function validateCombos (items, layerCount, keyCount, originalById) {
  const seen = new Set()
  const inRange = (value, count) => Number.isInteger(value) && value >= 0 && value < count

  items.forEach((item, i) => {
    const label = item && item.name ? `"${item.name}"` : `#${i + 1}`
    if (!item || !NODE_NAME.test(item.name || '')) {
      throw new KeymapSourceError(
        `Combo ${label} needs a name that starts with a letter and uses only letters, numbers, _ , . + -`
      )
    }
    if (seen.has(item.name)) {
      throw new KeymapSourceError(`Two combos are named ${label}; names must be unique`)
    }
    seen.add(item.name)

    if (item.unresolved) {
      if (!originalById[item.id]) {
        throw new KeymapSourceError(`Combo ${label} can't be written: its original definition wasn't found`)
      }
      return
    }

    if (!/^&\S/.test(String(item.binding || '').trim())) {
      throw new KeymapSourceError(`Combo ${label} needs a binding`)
    }
    const positions = item.key_positions || []
    if (positions.length === 0 || !positions.every(p => inRange(p, keyCount))) {
      throw new KeymapSourceError(`Combo ${label} needs at least one valid key position`)
    }
    if (new Set(positions).size !== positions.length) {
      throw new KeymapSourceError(`Combo ${label} lists the same key more than once`)
    }
    if (item.timeout_ms != null && !(Number.isInteger(item.timeout_ms) && item.timeout_ms > 0)) {
      throw new KeymapSourceError(`Combo ${label}: timeout must be a whole number of milliseconds above 0`)
    }
    if (item.require_prior_idle_ms != null && !(Number.isInteger(item.require_prior_idle_ms) && item.require_prior_idle_ms >= -1)) {
      throw new KeymapSourceError(`Combo ${label}: require prior idle must be a whole number of milliseconds (or -1 to disable)`)
    }
    if (item.layers && item.layers.length && !item.layers.every(l => inRange(l, layerCount))) {
      throw new KeymapSourceError(`Combo ${label} refers to a layer that doesn't exist`)
    }
  })
}

/** Start of the line containing `index`. */
function lineStart (text, index) {
  return text.lastIndexOf('\n', index - 1) + 1
}

/** Edit removing a node's lines (header to `};`), plus one blank line before it if present. */
function removeNodeEdit (text, node) {
  let start = lineStart(text, node.headerStart)
  let end = node.close + text.slice(node.close).indexOf(';') + 1
  const newline = text.slice(end).match(/^[ \t]*\r?\n/)
  if (newline) end += newline[0].length
  const blank = text.slice(0, start).match(/\r?\n[ \t]*\r?\n$/)
  if (blank) start -= blank[0].replace(/^\r?\n/, '').length
  return { start, end, text: '' }
}

/** Edits that bring the file's combos node in line with `items`. */
function comboEdits (text, keymapNode, items, layerCount, keyCount) {
  if (!Array.isArray(items)) return []

  const located = locateCombos(text)
  const originals = located ? located.items : []
  if (isEqual(originals.map(toComboItem).map(normalizeCombo), items.map(normalizeCombo))) return []

  const originalById = keyBy(originals, 'name')
  validateCombos(items, layerCount, keyCount, originalById)

  // Reuse #define names for numbers the file already writes that way.
  const tokenFor = {}
  originals.forEach(({ positionCells, layerCells }) => {
    ;[positionCells, layerCells].forEach(({ tokens, values }) => {
      tokens.forEach((token, i) => {
        if (!/^\d+$/.test(token) && values[i] !== null) tokenFor[values[i]] = token
      })
    })
  })
  const cell = value => tokenFor[value] || String(value)
  const integer = value => (value < 0 ? `(${value})` : String(value))

  const outer = lineIndentAt(text, located ? located.open : keymapNode.open)
  const inner = originals.length ? lineIndentAt(text, originals[0].headerStart) : `${outer}    `
  const prop = `${inner}    `

  // Node text starting at the node name (no leading indent), ending at `}`.
  function render (item, label) {
    const lines = [
      `${label ? `${label}: ` : ''}${item.name} {`,
      `${prop}bindings = <${String(item.binding).trim()}>;`,
      `${prop}key-positions = <${item.key_positions.map(cell).join(' ')}>;`
    ]
    if (item.timeout_ms != null) lines.push(`${prop}timeout-ms = <${integer(item.timeout_ms)}>;`)
    if (item.require_prior_idle_ms != null) lines.push(`${prop}require-prior-idle-ms = <${integer(item.require_prior_idle_ms)}>;`)
    if (item.layers && item.layers.length) lines.push(`${prop}layers = <${item.layers.map(cell).join(' ')}>;`)
    if (item.slow_release) lines.push(`${prop}slow-release;`)
    ;(item.extra || []).forEach(statement => lines.push(`${prop}${statement}`))
    lines.push(`${inner}}`)
    return lines.join('\n')
  }

  const keptIds = new Set(items.filter(item => item.id != null).map(item => item.id))
  const added = items.filter(item => item.id == null || !originalById[item.id])
  const edits = []

  // No combos node yet: add one just before the keymap node.
  if (!located) {
    if (!added.length) return []
    const children = added.map(item => `${inner}${render(item)};`).join('\n\n')
    const insertAt = lineStart(text, keymapNode.open)
    return [{ start: insertAt, end: insertAt, text: `${outer}combos {\n${inner}compatible = "zmk,combos";\n\n${children}\n${outer}};\n\n` }]
  }

  // A one-line node (`combos { compatible = "zmk,combos"; };`): rebuild its body.
  if (!text.slice(located.open, located.close).includes('\n')) {
    const children = items.map(item => {
      const original = originalById[item.id]
      if (original && (item.unresolved || isEqual(normalizeCombo(toComboItem(original)), normalizeCombo(item)))) {
        return `${inner}${original.raw};`
      }
      return `${inner}${render(item, original && original.label)};`
    })
    const body = items.length
      ? `\n${inner}compatible = "zmk,combos";\n\n${children.join('\n\n')}\n${outer}`
      : ' compatible = "zmk,combos"; '
    return [{ start: located.open + 1, end: located.close, text: body }]
  }

  originals.forEach(original => {
    if (!keptIds.has(original.name)) {
      edits.push(removeNodeEdit(text, original))
      return
    }

    const item = items.find(candidate => candidate.id === original.name)
    if (item.unresolved || isEqual(normalizeCombo(toComboItem(original)), normalizeCombo(item))) return
    edits.push({ start: original.headerStart, end: original.close + 1, text: render(item, original.label) })
  })

  if (added.length) {
    const insertAt = lineStart(text, located.close)
    const children = added.map(item => `\n${inner}${render(item)};\n`).join('')
    edits.push({ start: insertAt, end: insertAt, text: children })
  }

  return edits
}

/*
 * Macros (https://zmk.dev/docs/keymaps/behaviors/macros):
 *
 *   macros {
 *       zed_em_kay: zed_em_kay {
 *           compatible = "zmk,behavior-macro";   // -one-param / -two-param
 *           #binding-cells = <0>;                // 0 / 1 / 2 to match
 *           wait-ms = <30>;                      // optional (Kconfig default 15)
 *           tap-ms = <40>;                       // optional (Kconfig default 30)
 *           bindings
 *               = <&macro_press &kp LSHFT>
 *               , <&macro_tap &kp Z &kp M &kp K>
 *               , <&macro_release &kp LSHFT>
 *               ;
 *       };
 *   };
 *
 * Macros are found by compatible wherever they are (some keymaps keep them
 * in `behaviors`). Exchanged as { id, label, params: 0|1|2, wait_ms, tap_ms,
 * bindings: ['&macro_press', '&kp LSHFT', ...], extra } where `id` is the
 * label in the file (so renames can be matched up) and `extra` keeps other
 * properties (e.g. `label = "..."`) verbatim. The <...> grouping is cosmetic,
 * so bindings are a flat list. Macros the editor can't read are passed
 * through as { id, label, unresolved: true, source }.
 */
const MACRO_COMPATIBLES = ['zmk,behavior-macro', 'zmk,behavior-macro-one-param', 'zmk,behavior-macro-two-param']
const MACRO_PROPS = ['compatible', '#binding-cells', 'bindings', 'wait-ms', 'tap-ms']
const DT_LABEL = /^[A-Za-z_][A-Za-z0-9_]*$/
const BUILT_IN_BEHAVIOURS = new Set(
  require('./data/zmk-behaviors.json').map(behaviour => behaviour.code)
    .concat(['&macro_tap', '&macro_press', '&macro_release', '&macro_pause_for_release',
      '&macro_wait_time', '&macro_tap_time', '&macro_param_1to1', '&macro_param_1to2',
      '&macro_param_2to1', '&macro_param_2to2'])
)

/** Header (label, name, position) of the node whose `{` is at `open`. */
function nodeHeader (masked, open) {
  const segmentStart = Math.max(
    masked.lastIndexOf(';', open - 1),
    masked.lastIndexOf('{', open - 1),
    masked.lastIndexOf('}', open - 1)
  ) + 1
  const segment = masked.slice(segmentStart, open)
  const header = segment.trim()
  const match = header.match(/^(?:([A-Za-z_][\w]*)\s*:\s*)?([^\s:]+)$/)
  return {
    label: match ? match[1] : undefined,
    name: match ? match[2] : header,
    headerStart: segmentStart + (segment.length - segment.trimStart().length)
  }
}

function locateMacros (text) {
  const masked = maskComments(text)
  const pattern = /compatible\s*=\s*"(zmk,behavior-macro(?:-one-param|-two-param)?)"\s*;/g
  const macros = []
  let match

  while ((match = pattern.exec(masked))) {
    const open = findEnclosingOpen(masked, match.index)
    const close = findBlockEnd(masked, open)
    const props = {}
    const extra = []
    splitStatements(masked, open + 1, close).forEach(statement => {
      const prop = statement.match(/^([#\w,.+-]+)\s*(?:=\s*([\s\S]*?))?\s*;$/)
      if (prop && MACRO_PROPS.includes(prop[1])) {
        props[prop[1]] = prop[2] === undefined ? true : prop[2]
      } else {
        extra.push(statement)
      }
    })

    macros.push({
      ...nodeHeader(masked, open),
      open,
      close,
      compatible: match[1],
      props,
      extra,
      raw: text.slice(nodeHeader(masked, open).headerStart, close + 1)
    })
  }

  // Where new macros go: the root-level `macros { ... }` node, if any.
  const container = masked.match(/(^|[;{}\s])macros\s*\{/)
  let containerNode = null
  if (container) {
    const open = masked.indexOf('{', container.index + container[1].length)
    containerNode = { open, close: findBlockEnd(masked, open) }
  }

  return { macros, container: containerNode }
}

function toMacroItem (node) {
  const { label, name, compatible, props, extra, raw } = node
  const id = label || name
  const unresolved = { id, label: id, unresolved: true, source: raw.replace(/\s+/g, ' ') }
  if (!label) return unresolved

  const params = MACRO_COMPATIBLES.indexOf(compatible)
  const cells = parseInteger(props['#binding-cells'])
  if (params < 0 || (cells !== undefined && cells !== params)) return unresolved

  const groups = []
  const bindingsValue = typeof props.bindings === 'string' ? props.bindings : ''
  const rest = bindingsValue.replace(/<([^<>]*)>/g, (_, inner) => {
    groups.push(inner)
    return ''
  })
  if (rest.replace(/[\s,]/g, '') !== '') return unresolved
  const bindings = groups.flatMap(tokenizeBindings)
  if (!bindings.every(binding => /^&\S/.test(binding))) return unresolved

  const wait = props['wait-ms'] === undefined ? null : parseInteger(props['wait-ms'])
  const tap = props['tap-ms'] === undefined ? null : parseInteger(props['tap-ms'])
  if (wait === undefined || tap === undefined) return unresolved

  return {
    id,
    label,
    node_name: name,
    params,
    wait_ms: wait,
    tap_ms: tap,
    bindings,
    extra
  }
}

function normalizeMacro (item) {
  if (item.unresolved) return { id: item.id, label: item.label, unresolved: true }
  return {
    id: item.id === undefined ? null : item.id,
    label: item.label,
    params: item.params || 0,
    wait_ms: item.wait_ms ?? null,
    tap_ms: item.tap_ms ?? null,
    bindings: (item.bindings || []).map(b => String(b).trim().replace(/\s+/g, ' ')),
    extra: item.extra || []
  }
}

/** Every `&name` used by layer keys, combos and macro steps. */
function referencedBehaviours (keymap) {
  const used = new Set()
  const add = binding => {
    const match = String(binding || '').trim().match(/^&[\w-]+/)
    if (match) used.add(match[0])
  }
  ;(keymap.layers || []).forEach(layer => layer.forEach(add))
  ;(keymap.combos || []).forEach(combo => !combo.unresolved && add(combo.binding))
  ;(keymap.macros || []).forEach(macro => !macro.unresolved && (macro.bindings || []).forEach(add))
  // Custom behaviors refer to others inside property values (e.g. a
  // tap-dance's bindings), and reconfigurations target one by name.
  const addAll = value => (String(value).match(/&[A-Za-z_]\w*/g) || []).forEach(code => used.add(code))
  ;(keymap.behaviors || []).forEach(behavior => (behavior.properties || []).forEach(p => typeof p.value === 'string' && addAll(p.value)))
  ;(keymap.behavior_overrides || []).forEach(override => used.add(`&${override.target}`))
  return used
}

function validateMacros (items, originalsById, keymap, otherCustomCodes) {
  const seen = new Set()
  items.forEach((item, i) => {
    const name = item && item.label ? `"${item.label}"` : `#${i + 1}`
    if (!item || !DT_LABEL.test(item.label || '')) {
      throw new KeymapSourceError(`Macro ${name} needs a name made of letters, numbers and _ (not starting with a number)`)
    }
    const code = `&${item.label}`
    if (seen.has(item.label)) {
      throw new KeymapSourceError(`Two macros are named ${name}; names must be unique`)
    }
    if (BUILT_IN_BEHAVIOURS.has(code) || otherCustomCodes.has(code)) {
      throw new KeymapSourceError(`Macro ${name} has the same name as another behavior (${code})`)
    }
    seen.add(item.label)

    if (item.unresolved) {
      if (!originalsById[item.id]) {
        throw new KeymapSourceError(`Macro ${name} can't be written: its original definition wasn't found`)
      }
      return
    }
    if (![0, 1, 2].includes(item.params)) {
      throw new KeymapSourceError(`Macro ${name} must take 0, 1 or 2 parameters`)
    }
    if (!(item.bindings || []).length) {
      throw new KeymapSourceError(`Macro ${name} needs at least one step`)
    }
    if (!item.bindings.every(binding => /^&\S/.test(String(binding).trim()))) {
      throw new KeymapSourceError(`Macro ${name} has an empty step`)
    }
    ;[['wait_ms', 'wait'], ['tap_ms', 'tap']].forEach(([key, label]) => {
      if (item[key] != null && !(Number.isInteger(item[key]) && item[key] >= 0)) {
        throw new KeymapSourceError(`Macro ${name}: ${label} time must be a whole number of milliseconds (0 or more)`)
      }
    })
  })

  // A macro removed from the list must not still be used somewhere.
  const used = referencedBehaviours(keymap)
  const kept = new Set(items.map(item => `&${item.label}`))
  Object.values(originalsById).forEach(original => {
    const code = `&${original.label || original.name}`
    if (!kept.has(code) && used.has(code)) {
      throw new KeymapSourceError(`Macro "${original.label || original.name}" was deleted but is still used (${code})`)
    }
  })
}

/** Edits that bring the file's macros in line with `items`. */
function macroEdits (text, keymapNode, items, keymap) {
  if (!Array.isArray(items)) return []

  const { macros: originals, container } = locateMacros(text)
  if (isEqual(originals.map(toMacroItem).map(normalizeMacro), items.map(normalizeMacro))) return []

  const originalsById = keyBy(originals, node => node.label || node.name)
  const macroCodes = new Set(originals.map(node => `&${node.label || node.name}`))
  const otherCustomCodes = new Set(
    readCustomBehaviours(text).map(behaviour => behaviour.code).filter(code => !macroCodes.has(code))
  )
  validateMacros(items, originalsById, keymap, otherCustomCodes)

  const integer = value => (value < 0 ? `(${value})` : String(value))
  const firstInContainer = container && originals.find(node => node.open > container.open && node.close < container.close)
  const outer = lineIndentAt(text, container ? container.open : keymapNode.open)
  const newInner = firstInContainer ? lineIndentAt(text, firstInContainer.headerStart) : `${outer}    `

  function render (item, inner, nodeName) {
    const prop = `${inner}    `
    const steps = item.bindings.map(b => String(b).trim().replace(/\s+/g, ' '))
    const hasControls = steps.some(step => step.startsWith('&macro_'))
    const lines = [
      `${item.label}: ${nodeName || item.label} {`,
      `${prop}compatible = "${MACRO_COMPATIBLES[item.params]}";`,
      `${prop}#binding-cells = <${item.params}>;`
    ]
    if (item.wait_ms != null) lines.push(`${prop}wait-ms = <${integer(item.wait_ms)}>;`)
    if (item.tap_ms != null) lines.push(`${prop}tap-ms = <${integer(item.tap_ms)}>;`)
    if (!hasControls && steps.length <= 6) {
      lines.push(`${prop}bindings = <${steps.join(' ')}>;`)
    } else {
      // One step per line, like `<&macro_press>, <&mo 1>, ...`
      lines.push(`${prop}bindings =`)
      steps.forEach((step, i) => {
        lines.push(`${prop}    <${step}>${i === steps.length - 1 ? ';' : ','}`)
      })
    }
    ;(item.extra || []).forEach(statement => lines.push(`${prop}${statement}`))
    lines.push(`${inner}}`)
    return lines.join('\n')
  }

  const edits = []
  const itemsById = keyBy(items.filter(item => item.id != null), 'id')

  originals.forEach(original => {
    const id = original.label || original.name
    const item = itemsById[id]
    if (!item) {
      edits.push(removeNodeEdit(text, original))
      return
    }
    if (item.unresolved || isEqual(normalizeMacro(toMacroItem(original)), normalizeMacro(item))) return

    // Keep a distinct node name; otherwise follow the new label.
    const nodeName = original.name !== original.label ? original.name : item.label
    const inner = lineIndentAt(text, original.headerStart)
    edits.push({ start: original.headerStart, end: original.close + 1, text: render(item, inner, nodeName) })
  })

  const added = items.filter(item => item.id == null || !originalsById[item.id])
  if (!added.length) return edits

  if (!container) {
    // No `macros` node: add one just before the keymap node.
    const children = added.map(item => `${newInner}${render(item, newInner)};`).join('\n\n')
    const insertAt = lineStart(text, keymapNode.open)
    edits.push({ start: insertAt, end: insertAt, text: `${outer}macros {\n${children}\n${outer}};\n\n` })
  } else if (!text.slice(container.open, container.close).includes('\n')) {
    // One-line `macros { };`
    const children = added.map(item => `${newInner}${render(item, newInner)};`).join('\n\n')
    edits.push({ start: container.open + 1, end: container.close, text: `\n${children}\n${outer}` })
  } else {
    const insertAt = lineStart(text, container.close)
    edits.push({ start: insertAt, end: insertAt, text: added.map(item => `\n${newInner}${render(item, newInner)};\n`).join('') })
  }

  return edits
}

/*
 * Custom behaviors and reconfigurations
 * (https://zmk.dev/docs/config/behaviors, .../keymaps/behaviors/hold-tap etc.)
 *
 *   behaviors {
 *       my_mt: my_mod_tap {                     // custom behavior
 *           compatible = "zmk,behavior-hold-tap";
 *           #binding-cells = <2>;
 *           flavor = "hold-preferred";
 *           tapping-term-ms = <200>;
 *           bindings = <&kp>, <&kp>;
 *       };
 *   };
 *
 *   &sk {                                       // reconfiguration (root level)
 *       release-after-ms = <2000>;
 *       quick-release;
 *       /delete-property/ ignore-modifiers;
 *   };
 *
 * Properties are exchanged generically and kept as raw devicetree text:
 *   { name, value: '<200>' }          name = value;
 *   { name, value: true }             name;          (boolean flag)
 *   { name, deleted: true }           /delete-property/ name;
 *   { raw: '...' }                    anything else, verbatim
 * The app turns known properties into typed fields; the server only checks
 * the text is safe to write. Custom behaviors are
 * { id, label, node_name, compatible, cells, properties } (macros excluded:
 * they have their own tab); reconfigurations are { id, target, properties }.
 */
function parseStatement (statement) {
  const deleted = statement.match(/^\/delete-property\/\s+([#\w,.+-]+)\s*;$/)
  if (deleted) return { name: deleted[1], deleted: true }
  const prop = statement.match(/^([#\w,.+-]+)\s*(?:=\s*([\s\S]*?))?\s*;$/)
  if (prop) return { name: prop[1], value: prop[2] === undefined ? true : prop[2] }
  return { raw: statement }
}

function renderStatement (property) {
  if (property.raw) return property.raw
  if (property.deleted) return `/delete-property/ ${property.name};`
  if (property.value === true) return `${property.name};`
  return `${property.name} = ${String(property.value).trim()};`
}

function normalizeProperties (properties) {
  return (properties || []).map(p => {
    if (p.raw) return { raw: String(p.raw).trim().replace(/\s+/g, ' ') }
    if (p.deleted) return { name: p.name, deleted: true }
    return { name: p.name, value: p.value === true ? true : String(p.value).trim().replace(/\s+/g, ' ') }
  })
}

function isRootNode (masked, index) {
  let depth = 0
  for (let i = 0; i < index; i++) {
    if (masked[i] === '{') depth++
    else if (masked[i] === '}') depth--
  }
  return depth === 0
}

function locateBehaviors (text) {
  const masked = maskComments(text)
  const pattern = /compatible\s*=\s*"(zmk,behavior-[^"]+)"\s*;/g
  const nodes = []
  let match

  while ((match = pattern.exec(masked))) {
    if (match[1].startsWith('zmk,behavior-macro')) continue
    const open = findEnclosingOpen(masked, match.index)
    const close = findBlockEnd(masked, open)
    const header = nodeHeader(masked, open)
    if (masked[header.headerStart] === '&') continue // a reconfiguration, not a definition

    let cells = null
    const properties = []
    splitStatements(masked, open + 1, close).forEach(statement => {
      const parsed = parseStatement(statement)
      if (parsed.name === 'compatible') return
      if (parsed.name === '#binding-cells') {
        cells = parseInteger(parsed.value)
        return
      }
      properties.push(parsed)
    })

    nodes.push({ ...header, open, close, compatible: match[1], cells, properties, raw: text.slice(header.headerStart, close + 1) })
  }

  const container = masked.match(/(^|[;{}\s])behaviors\s*\{/)
  let containerNode = null
  if (container) {
    const open = masked.indexOf('{', container.index + container[1].length)
    containerNode = { open, close: findBlockEnd(masked, open) }
  }
  return { nodes, container: containerNode }
}

function toBehaviorItem (node) {
  const id = node.label || node.name
  if (!node.label || node.cells == null) {
    return { id, label: id, unresolved: true, source: node.raw.replace(/\s+/g, ' ') }
  }
  return {
    id,
    label: node.label,
    node_name: node.name,
    compatible: node.compatible,
    cells: node.cells,
    properties: node.properties
  }
}

function normalizeBehavior (item) {
  if (item.unresolved) return { id: item.id, label: item.label, unresolved: true }
  return {
    id: item.id === undefined ? null : item.id,
    label: item.label,
    compatible: item.compatible,
    cells: item.cells ?? null,
    properties: normalizeProperties(item.properties)
  }
}

/** Root-level `&label { ... };` reconfiguration nodes. */
function locateOverrides (text) {
  const masked = maskComments(text)
  const overrides = []
  const pattern = /&([A-Za-z_]\w*)\s*\{/g
  let match
  while ((match = pattern.exec(masked))) {
    if (!isRootNode(masked, match.index)) continue
    const open = match.index + match[0].length - 1
    const close = findBlockEnd(masked, open)
    overrides.push({
      target: match[1],
      headerStart: match.index,
      open,
      close,
      properties: splitStatements(masked, open + 1, close).map(parseStatement),
      raw: text.slice(match.index, close + 1)
    })
    pattern.lastIndex = close
  }
  // Ids stay stable if the same behavior is reconfigured more than once.
  const seen = {}
  overrides.forEach(override => {
    seen[override.target] = (seen[override.target] || 0) + 1
    override.id = seen[override.target] > 1 ? `${override.target}#${seen[override.target]}` : override.target
  })
  return overrides
}

const toOverrideItem = node => ({ id: node.id, target: node.target, properties: node.properties })
const normalizeOverride = item => ({ id: item.id ?? null, target: item.target, properties: normalizeProperties(item.properties) })

function validateProperties (properties, where) {
  ;(properties || []).forEach(p => {
    const text = p.raw ? String(p.raw) : renderStatement(p)
    if (!p.raw && !/^[#\w,.+-]+$/.test(p.name || '')) {
      throw new KeymapSourceError(`${where}: "${p.name}" isn't a valid property name`)
    }
    if (!p.raw && !p.deleted && p.value !== true && String(p.value || '').trim() === '') {
      throw new KeymapSourceError(`${where}: property "${p.name}" needs a value`)
    }
    // Keep values from breaking out of their node.
    const outsideQuotes = text.replace(/"(?:[^"\\]|\\.)*"/g, '""').replace(/;\s*$/, '')
    if (/[;{}]/.test(outsideQuotes)) {
      throw new KeymapSourceError(`${where}: property "${p.name || p.raw}" contains ; { or } outside quotes`)
    }
  })
}

/** Edits for custom behavior definitions. */
function behaviorEdits (text, keymapNode, items, keymap) {
  if (!Array.isArray(items)) return []
  const { nodes: originals, container } = locateBehaviors(text)
  if (isEqual(originals.map(toBehaviorItem).map(normalizeBehavior), items.map(normalizeBehavior))) return []

  const originalsById = keyBy(originals, node => node.label || node.name)
  const macroCodes = new Set(locateMacros(text).macros.map(node => `&${node.label || node.name}`))
  const seen = new Set()

  items.forEach((item, i) => {
    const name = item && item.label ? `"${item.label}"` : `#${i + 1}`
    if (!item || !DT_LABEL.test(item.label || '')) {
      throw new KeymapSourceError(`Behavior ${name} needs a name made of letters, numbers and _ (not starting with a number)`)
    }
    const code = `&${item.label}`
    if (seen.has(item.label)) throw new KeymapSourceError(`Two behaviors are named ${name}; names must be unique`)
    if (BUILT_IN_BEHAVIOURS.has(code)) throw new KeymapSourceError(`Behavior ${name} has the same name as a built-in behavior (${code})`)
    if (macroCodes.has(code) || (keymap.macros || []).some(m => m.label === item.label)) {
      throw new KeymapSourceError(`Behavior ${name} has the same name as a macro (${code})`)
    }
    seen.add(item.label)
    if (item.unresolved) {
      if (!originalsById[item.id]) throw new KeymapSourceError(`Behavior ${name} can't be written: its original definition wasn't found`)
      return
    }
    if (!/^zmk,behavior-[a-z0-9-]+$/.test(item.compatible || '') || item.compatible.startsWith('zmk,behavior-macro')) {
      throw new KeymapSourceError(`Behavior ${name} needs a behavior type (compatible)`)
    }
    if (![0, 1, 2].includes(item.cells)) throw new KeymapSourceError(`Behavior ${name}: #binding-cells must be 0, 1 or 2`)
    validateProperties(item.properties, `Behavior ${name}`)
  })

  const used = referencedBehaviours(keymap)
  const kept = new Set(items.map(item => `&${item.label}`))
  originals.forEach(original => {
    const code = `&${original.label || original.name}`
    if (original.label && !kept.has(code) && used.has(code)) {
      throw new KeymapSourceError(`Behavior "${original.label}" was deleted but is still used (${code})`)
    }
  })

  const firstInContainer = container && originals.find(node => node.open > container.open && node.close < container.close)
  const outer = lineIndentAt(text, container ? container.open : keymapNode.open)
  const newInner = firstInContainer ? lineIndentAt(text, firstInContainer.headerStart) : `${outer}    `

  function render (item, inner, nodeName) {
    const prop = `${inner}    `
    return [
      `${item.label}: ${nodeName || item.label} {`,
      `${prop}compatible = "${item.compatible}";`,
      `${prop}#binding-cells = <${item.cells}>;`,
      ...(item.properties || []).map(p => `${prop}${renderStatement(p)}`),
      `${inner}}`
    ].join('\n')
  }

  const edits = []
  const itemsById = keyBy(items.filter(item => item.id != null), 'id')
  originals.forEach(original => {
    const id = original.label || original.name
    const item = itemsById[id]
    if (!item) {
      edits.push(removeNodeEdit(text, original))
      return
    }
    if (item.unresolved || isEqual(normalizeBehavior(toBehaviorItem(original)), normalizeBehavior(item))) return
    const nodeName = original.name !== original.label ? original.name : item.label
    edits.push({ start: original.headerStart, end: original.close + 1, text: render(item, lineIndentAt(text, original.headerStart), nodeName) })
  })

  const added = items.filter(item => item.id == null || !originalsById[item.id])
  if (!added.length) return edits
  if (!container) {
    const children = added.map(item => `${newInner}${render(item, newInner)};`).join('\n\n')
    const insertAt = lineStart(text, keymapNode.open)
    edits.push({ start: insertAt, end: insertAt, text: `${outer}behaviors {\n${children}\n${outer}};\n\n` })
  } else if (!text.slice(container.open, container.close).includes('\n')) {
    const children = added.map(item => `${newInner}${render(item, newInner)};`).join('\n\n')
    edits.push({ start: container.open + 1, end: container.close, text: `\n${children}\n${outer}` })
  } else {
    const insertAt = lineStart(text, container.close)
    edits.push({ start: insertAt, end: insertAt, text: added.map(item => `\n${newInner}${render(item, newInner)};\n`).join('') })
  }
  return edits
}

/** Edits for root-level `&label { ... };` reconfigurations. */
function overrideEdits (text, items) {
  if (!Array.isArray(items)) return []
  const originals = locateOverrides(text)
  if (isEqual(originals.map(toOverrideItem).map(normalizeOverride), items.map(normalizeOverride))) return []

  items.forEach(item => {
    if (!DT_LABEL.test(item.target || '')) {
      throw new KeymapSourceError(`A reconfiguration needs a behavior to apply to (got "${item.target || ''}")`)
    }
    validateProperties(item.properties, `Reconfiguration of &${item.target}`)
  })

  const render = item => [
    `&${item.target} {`,
    ...(item.properties || []).map(p => `    ${renderStatement(p)}`),
    '}'
  ].join('\n')

  const edits = []
  const itemsById = keyBy(items.filter(item => item.id != null), 'id')
  originals.forEach(original => {
    const item = itemsById[original.id]
    if (!item) {
      edits.push(removeNodeEdit(text, original))
      return
    }
    if (isEqual(normalizeOverride(toOverrideItem(original)), normalizeOverride(item))) return
    edits.push({ start: original.headerStart, end: original.close + 1, text: render(item) })
  })

  const added = items.filter(item => item.id == null || !originals.some(o => o.id === item.id))
  if (added.length) {
    // New reconfigurations go just before the root `/ {` node (after the #includes).
    const masked = maskComments(text)
    let root = -1
    const rootPattern = /\/\s*\{/g
    let match
    while ((match = rootPattern.exec(masked))) {
      if (isRootNode(masked, match.index)) { root = match.index; break }
    }
    const insertAt = root === -1 ? text.length : lineStart(text, root)
    edits.push({ start: insertAt, end: insertAt, text: added.map(item => `${render(item)};\n\n`).join('') })
  }
  return edits
}

/**
 * Render a layer as a grid using the layout's row/col positions:
 * left-aligned columns, two spaces between columns, empty cells padded so
 * split halves and thumb clusters stay aligned.
 */
function renderLayer (layout, bindings) {
  const rows = []
  bindings.forEach((binding, i) => {
    const key = layout[i]
    if (!key) return
    const row = key.row ?? 0
    rows[row] = rows[row] || []
    rows[row][key.col ?? rows[row].length] = binding
  })

  const table = rows.filter(Boolean)
  const columns = Math.max(...table.map(row => row.length))
  const widths = Array.from({ length: columns }, (_, c) => (
    Math.max(0, ...table.map(row => (row[c] || '').length))
  ))

  return table.map(row => (
    widths.map((width, c) => (row[c] || '').padEnd(width)).join('  ').replace(/\s+$/, '')
  )).join('\n')
}

function toNodeName (name, index) {
  const cleaned = String(name || '').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '')
  return cleaned ? `${cleaned}_layer` : `layer_${index}`
}

/**
 * Write edited layers back into the original `.keymap` source.
 *
 * @param {String} text original `.keymap` source
 * @param {Array} layout layout key list (from info.json / <keyboard>.json)
 * @param {{ layer_names: string[], layers: string[][] }} keymap encoded bindings
 * @returns {String} updated source
 */
function writeKeymap (text, layout, keymap) {
  const { keymapNode, layers: existing } = locateLayers(text)
  const { layers, layer_names: names = [] } = keymap

  if (layers.length < existing.length) {
    throw new KeymapSourceError(
      `The keymap file has ${existing.length} layers but ${layers.length} were submitted. ` +
      'Deleting layers is not supported yet; remove the layer from the .keymap file by hand.'
    )
  }

  layers.forEach((layer, i) => {
    if (layer.length !== layout.length) {
      throw new KeymapSourceError(
        `Layer ${i} has ${layer.length} bindings but the layout has ${layout.length} keys`
      )
    }
  })

  const edits = []

  existing.forEach((node, i) => {
    const closingIndent = lineIndentAt(text, node.bindingsEnd)
    const rendered = renderLayer(layout, layers[i])
    edits.push({ start: node.bindingsStart, end: node.bindingsEnd, text: `\n${rendered}\n${closingIndent}` })

    const newName = names[i]
    const currentName = node.displayName || node.name
    if (newName && newName !== currentName) {
      if (node.displayName !== undefined) {
        edits.push({ start: node.displayNameStart, end: node.displayNameStart + node.displayName.length, text: newName.replace(/"/g, '\\"') })
      } else {
        const indent = lineIndentAt(text, node.bindingsPropStart)
        edits.push({ start: node.bindingsPropStart, end: node.bindingsPropStart, text: `display-name = "${newName.replace(/"/g, '\\"')}";\n${indent}` })
      }
    }
  })

  // Append any new layers just before the keymap node's closing brace.
  if (layers.length > existing.length) {
    const lastNode = existing[existing.length - 1]
    const nodeIndent = lastNode ? lineIndentAt(text, lastNode.headerStart) : '        '
    const propIndent = lastNode ? lineIndentAt(text, lastNode.bindingsPropStart) : `${nodeIndent}    `
    const closeIndent = lastNode ? lineIndentAt(text, lastNode.bindingsEnd) : propIndent

    const added = layers.slice(existing.length).map((layer, offset) => {
      const index = existing.length + offset
      const name = names[index] || `Layer ${index}`
      return [
        '',
        '',
        `${nodeIndent}${toNodeName(name, index)} {`,
        `${propIndent}display-name = "${name.replace(/"/g, '\\"')}";`,
        `${propIndent}bindings = <`,
        renderLayer(layout, layer),
        `${closeIndent}>;`,
        `${nodeIndent}};`
      ].join('\n')
    }).join('')

    const insertAt = lastNode ? lastNode.close + text.slice(lastNode.close).indexOf(';') + 1 : keymapNode.close
    edits.push({ start: insertAt, end: insertAt, text: added })
  }

  edits.push(...conditionalLayerEdits(text, keymapNode, keymap.conditional_layers, layers.length))
  edits.push(...comboEdits(text, keymapNode, keymap.combos, layers.length, layout.length))
  edits.push(...macroEdits(text, keymapNode, keymap.macros, keymap))
  edits.push(...behaviorEdits(text, keymapNode, keymap.behaviors, keymap))
  edits.push(...overrideEdits(text, keymap.behavior_overrides))

  // Keep the file's existing line endings (Windows checkouts are often CRLF).
  const eol = text.includes('\r\n') ? '\r\n' : '\n'

  return edits
    .sort((a, b) => b.start - a.start)
    .reduce((source, edit) => (
      source.slice(0, edit.start) + edit.text.replace(/\r?\n/g, eol) + source.slice(edit.end)
    ), text)
}

/**
 * Find user-defined behaviours (macros, hold-taps, mod-morphs, ...) declared
 * with a label in the keymap so the editor can display and assign them.
 * @returns {Array} behaviour definitions in the same shape as zmk-behaviors.json
 */
function readCustomBehaviours (text) {
  const masked = maskComments(text)
  const pattern = /([A-Za-z_][\w]*)\s*:\s*[^\s{;]+\s*\{/g
  const behaviours = []
  let match

  while ((match = pattern.exec(masked))) {
    const open = match.index + match[0].length - 1
    const close = findBlockEnd(masked, open)
    const body = masked.slice(open + 1, close)
    const compatible = body.match(/\bcompatible\s*=\s*"(zmk,behavior-[^"]+)"/)
    if (!compatible) continue

    const cells = Number((body.match(/#binding-cells\s*=\s*<\s*(\d+)\s*>/) || [])[1] || 0)
    const label = (text.slice(open + 1, close).match(/\blabel\s*=\s*"([^"]*)"/) || [])[1]
    const refs = ((body.match(/\bbindings\s*=\s*([^;]*);/) || [])[1] || '').match(/&[\w]+/g) || []

    let params = []
    if (cells === 1) {
      params = ['code']
    } else if (cells === 2) {
      params = [0, 1].map(i => LAYER_BEHAVIOURS.has(refs[i]) ? 'layer' : 'code')
    } else if (cells > 2) {
      params = Array(cells).fill('code')
    }

    // Named like the hosted editor: Custom macro "LABEL" / Custom behavior: "LABEL"
    const isMacro = compatible[1].startsWith('zmk,behavior-macro')
    const shown = label ? `"${label}"` : match[1]
    const name = isMacro ? `Custom macro ${shown}` : `Custom behavior: ${shown}`

    behaviours.push({
      code: `&${match[1]}`,
      name,
      description: name,
      custom: true,
      compatible: compatible[1],
      params
    })
  }

  return behaviours
}

module.exports = {
  KeymapSourceError,
  maskComments,
  readKeymap,
  writeKeymap,
  readCustomBehaviours
}
