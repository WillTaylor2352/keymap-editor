import filter from 'lodash/filter'
import get from 'lodash/get'
import isEmpty from 'lodash/isEmpty'
import keyBy from 'lodash/keyBy'
import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { getKeyBoundingBox } from './key-units'
import { DefinitionsContext } from './providers'

/**
 * Lookup tables used to display and edit bindings (behaviours, keycodes,
 * layers) plus `getSearchTargets(param, behaviour)` for the binding editor's
 * choice list. Shared by the layers and combos editors.
 */
const isMacroBehaviour = behaviour => (
  behaviour.custom && String(behaviour.compatible || '').startsWith('zmk,behavior-macro')
)

/** "Custom macro "LABEL"" (from a label = "..." property) or "Custom macro name". */
export function macroDisplayName (macro) {
  const property = (macro.extra || []).map(s => s.match(/^label\s*=\s*"([^"]*)"\s*;$/)).find(Boolean)
  return property ? `Custom macro "${property[1]}"` : `Custom macro ${macro.label}`
}

/**
 * Behaviour definitions with the keymap's macros taken from the keymap being
 * edited (so macros added or renamed in the app can be bound right away).
 */
const LAYER_REFS = ['&mo', '&to', '&tog', '&sl']

/** Parameter types a custom behavior takes when bound (from its type and bindings). */
function customParams (behavior) {
  const refs = ((behavior.properties || []).find(p => p.name === 'bindings') || {}).value
  const bound = String(refs || '').match(/&[A-Za-z_]\w*/g) || []
  if (behavior.compatible === 'zmk,behavior-toggle-layer' || behavior.compatible === 'zmk,behavior-layer-toggle') {
    return ['layer']
  }
  return Array.from({ length: behavior.cells || 0 }, (_, i) => (LAYER_REFS.includes(bound[i]) ? 'layer' : 'code'))
}

export function customBehaviourName (behavior) {
  const shown = (behavior.properties || []).find(p => ['display-name', 'label'].includes(p.name) && typeof p.value === 'string')
  return `Custom behavior: ${shown ? shown.value : behavior.label}`
}

function useBehaviours (behaviours, macros, customs) {
  return useMemo(() => {
    if (!Array.isArray(macros) && !Array.isArray(customs)) return behaviours
    const unreadable = new Set(
      (macros || []).concat(customs || []).filter(m => m.unresolved).map(m => `&${m.label}`)
    )
    const replaced = b => (
      (Array.isArray(macros) && isMacroBehaviour(b)) ||
      (Array.isArray(customs) && b.custom && !isMacroBehaviour(b))
    )
    const merged = behaviours
      .filter(b => !replaced(b) || unreadable.has(b.code))
      .concat((customs || []).filter(b => !b.unresolved).map(behavior => ({
        code: `&${behavior.label}`,
        name: customBehaviourName(behavior),
        description: customBehaviourName(behavior),
        custom: true,
        compatible: behavior.compatible,
        params: customParams(behavior)
      })))
      .concat((macros || []).filter(m => !m.unresolved).map(macro => ({
        code: `&${macro.label}`,
        name: macroDisplayName(macro),
        description: macroDisplayName(macro),
        custom: true,
        compatible: ['zmk,behavior-macro', 'zmk,behavior-macro-one-param', 'zmk,behavior-macro-two-param'][macro.params || 0],
        params: Array(macro.params || 0).fill('code')
      })))
    merged.indexed = keyBy(merged, 'code')
    return merged
  }, [behaviours, macros, customs])
}

export function useKeymapSources (keymap) {
  const definitions = useContext(DefinitionsContext)
  const { keycodes } = definitions
  const behaviours = useBehaviours(definitions.behaviours, keymap && keymap.macros, keymap && keymap.behaviors)

  const availableLayers = useMemo(() => isEmpty(keymap) ? [] : (
    keymap.layers.map((_, i) => ({
      code: i,
      description: keymap.layer_names[i] || `Layer ${i}`
    }))
  ), [keymap])

  const sources = useMemo(() => ({
    kc: keycodes.indexed,
    code: keycodes.indexed,
    mod: keyBy(filter(keycodes, 'isModifier'), 'code'),
    behaviours: behaviours.indexed,
    layer: keyBy(availableLayers, 'code')
  }), [keycodes, behaviours, availableLayers])

  const searchTargets = useMemo(() => ({
    behaviour: behaviours,
    layer: availableLayers,
    mod: filter(keycodes, 'isModifier'),
    code: keycodes
  }), [behaviours, keycodes, availableLayers])

  const getSearchTargets = useMemo(() => function (param, behaviour) {
    // Behaviour commands can add another parameter that isn't defined at the
    // root of the behaviour (e.g. `&bt BT_SEL 0`), represented as an enum.
    if (param.enum) {
      return param.enum.map(v => ({ code: v }))
    }
    if (param === 'command') {
      return get(sources, ['behaviours', behaviour, 'commands'], [])
    }
    if (!searchTargets[param]) {
      console.log('cannot find target for', param)
    }
    return searchTargets[param]
  }, [searchTargets, sources])

  const isReady = (
    Object.keys(keycodes.indexed).length > 0 &&
    Object.keys(behaviours.indexed).length > 0 &&
    get(keymap, 'layers.length', 0) > 0
  )

  return { sources, getSearchTargets, isReady }
}

/** Pixel bounding box ({ x, y }) of a layout at 1× scale. */
export function useLayoutBox (layout) {
  return useMemo(() => layout.map(key => getKeyBoundingBox(
    { x: key.x, y: key.y },
    { u: key.u || key.w || 1, h: key.h || 1 },
    { x: key.rx, y: key.ry, a: key.r }
  )).reduce(({ x, y }, { max }) => ({
    x: Math.max(x, max.x),
    y: Math.max(y, max.y)
  }), { x: 0, y: 0 }), [layout])
}

/**
 * Scale a box of size `bbox` to fit the element `stageRef` points at (its
 * width, and the window height below it), within [min, max].
 */
export function useFitScale (bbox, options = {}) {
  const { padding = 24, bottomReserve = 72, min = 0.6, max = 2 } = options
  const stageRef = useRef(null)
  const [scale, setScale] = useState(1)

  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage || !bbox.x || !bbox.y) return

    function fit () {
      const availableWidth = stage.clientWidth - 2 * padding
      const top = stage.getBoundingClientRect().top + window.scrollY
      const availableHeight = window.innerHeight - top - bottomReserve
      const next = Math.min(availableWidth / bbox.x, availableHeight / bbox.y)
      setScale(Math.max(min, Math.min(max, next)))
    }

    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(stage)
    window.addEventListener('resize', fit)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', fit)
    }
  }, [bbox, padding, bottomReserve, min, max])

  return { stageRef, scale }
}
