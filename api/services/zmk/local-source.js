const childProcess = require('child_process')
const fs = require('fs')
const path = require('path')

const config = require('../../config')
const { parseKeymap, encodeKeymap, parseKeyBinding } = require('./keymap')
const { validateInfoJson } = require('./layout')
const { readKeymap, writeKeymap, readCustomBehaviours } = require('./devicetree')

const ZMK_PATH = path.resolve(
  config.ZMK_CONFIG_PATH || path.join(__dirname, '..', '..', '..', 'zmk-config')
)
const CONFIG_DIR = path.join(ZMK_PATH, 'config')

function readJson (filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

/**
 * The `.keymap` file to edit: `config/<ZMK_KEYBOARD>.keymap` if set, otherwise
 * the only `.keymap` file in `config/`.
 */
function findKeymapFile () {
  if (config.ZMK_KEYBOARD) {
    const file = path.join(CONFIG_DIR, `${config.ZMK_KEYBOARD}.keymap`)
    if (!fs.existsSync(file)) {
      throw new Error(`Keymap file not found: ${file}`)
    }
    return file
  }

  const files = fs.readdirSync(CONFIG_DIR).filter(file => file.endsWith('.keymap'))
  if (files.length !== 1) {
    throw new Error(
      `Expected exactly one .keymap file in ${CONFIG_DIR} but found ${files.length}. ` +
      'Set ZMK_KEYBOARD in .env to choose one.'
    )
  }
  return path.join(CONFIG_DIR, files[0])
}

function keyboardName () {
  return config.ZMK_KEYBOARD || path.basename(findKeymapFile(), '.keymap')
}

/**
 * The layout metadata file: `config/info.json` if present, otherwise
 * `config/<keyboard>.json` (e.g. `config/StagErgo.json`).
 */
function findLayoutFile () {
  const candidates = [
    path.join(CONFIG_DIR, 'info.json'),
    path.join(CONFIG_DIR, `${keyboardName()}.json`)
  ]

  const found = candidates.find(file => fs.existsSync(file))
  if (!found) {
    throw new Error(`No layout file found. Looked for: ${candidates.join(', ')}`)
  }
  return found
}

function selectLayoutName (info) {
  const names = Object.keys(info.layouts)
  if (config.ZMK_LAYOUT) {
    if (!info.layouts[config.ZMK_LAYOUT]) {
      throw new Error(`Layout "${config.ZMK_LAYOUT}" not found. Available: ${names.join(', ')}`)
    }
    return config.ZMK_LAYOUT
  }
  return info.layouts.LAYOUT ? 'LAYOUT' : names[0]
}

function loadLayout () {
  const info = readJson(findLayoutFile())
  validateInfoJson(info)
  return info.layouts[selectLayoutName(info)].layout
}

function loadBehaviors () {
  const builtIn = readJson(path.join(__dirname, 'data', 'zmk-behaviors.json'))
  const known = new Set(builtIn.map(behaviour => behaviour.code))

  let custom = []
  try {
    custom = readCustomBehaviours(fs.readFileSync(findKeymapFile(), 'utf8'))
      .filter(behaviour => !known.has(behaviour.code))
  } catch (err) {
    console.warn('Could not read custom behaviours from keymap:', err.message)
  }

  return builtIn.concat(custom)
}

function loadKeycodes () {
  return readJson(path.join(__dirname, 'data', 'zmk-keycodes.json'))
}

function loadKeymap () {
  const source = readKeymap(fs.readFileSync(findKeymapFile(), 'utf8'))
  const layout = loadLayout()

  source.layers.forEach((layer, i) => {
    if (layer.length !== layout.length) {
      console.warn(`Layer ${i} (${source.layer_names[i]}) has ${layer.length} bindings; layout has ${layout.length} keys`)
    }
  })

  return parseKeymap({
    keyboard: keyboardName(),
    keymap: 'default',
    layout: 'default',
    ...source,
    // Combo bindings go to the app parsed, like layer bindings.
    combos: source.combos.map(combo => {
      if (combo.unresolved) return combo
      try {
        return { ...combo, binding: parseKeyBinding(combo.binding) }
      } catch (err) {
        return { id: combo.id, name: combo.name, unresolved: true, source: `${combo.name} { bindings = <${combo.binding}>; … }` }
      }
    }),
    // Macro steps go to the app parsed, too.
    macros: source.macros.map(macro => {
      if (macro.unresolved) return macro
      try {
        return { ...macro, bindings: macro.bindings.map(parseKeyBinding) }
      } catch (err) {
        return { id: macro.id, label: macro.label, unresolved: true, source: `${macro.label}: bindings = <${macro.bindings.join(' ')}>` }
      }
    })
  })
}

/**
 * Write edited bindings back into the existing `.keymap` file, changing only
 * what was edited: layer bindings, layer names / appended layers,
 * conditional layers and combos.
 * @param {Object} keymap parsed keymap as sent by the app
 */
function saveKeymap (keymap, callback) {
  const keymapFile = findKeymapFile()
  const original = fs.readFileSync(keymapFile, 'utf8')
  const updated = writeKeymap(original, loadLayout(), encodeKeymap(keymap))

  fs.writeFileSync(keymapFile, updated)

  // Writing to the zmk-config checkout and relying on its GitHub Actions
  // workflow to build is the intended flow; show what changed.
  return childProcess.execFile('git', ['status', '--short'], { cwd: ZMK_PATH }, callback)
}

module.exports = {
  loadBehaviors,
  loadKeycodes,
  loadLayout,
  loadKeymap,
  saveKeymap
}
