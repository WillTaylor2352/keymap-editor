import { getBehaviourParams } from '../keymap'
import { hydrateTree } from '../Keyboard/Keys/util'

export const PARAM_LABELS = {
  behaviour: 'Behavior',
  code: 'Key Code',
  mod: 'Modifier',
  layer: 'Layer',
  command: 'Command'
}

export function paramLabel (type) {
  if (type && typeof type === 'object') return type.name || 'Value'
  return PARAM_LABELS[type] || 'Value'
}

/**
 * Hydrate a binding ({ value, params }) with its behaviour/keycode sources,
 * tolerating behaviours the editor doesn't know about.
 */
export function hydrate (binding, sources) {
  const behaviour = sources.behaviours[binding.value]
  if (!behaviour) {
    return { value: binding.value, source: undefined, params: [] }
  }
  return hydrateTree(binding.value, binding.params || [], sources)
}

/**
 * Flatten a hydrated binding into the editable fields shown in the popup, in
 * the same pre-order as `makeIndex` so a clicked value on a key maps straight
 * to its field: [behaviour, param 0, param 0's nested params..., param 1, ...]
 */
export function collectFields (hydrated, sources) {
  const fields = [{ path: [], type: 'behaviour', node: hydrated, depth: 0 }]
  const behaviour = sources.behaviours[hydrated.value]
  if (!behaviour) return fields

  const rootTypes = getBehaviourParams(hydrated.params, behaviour)

  ;(function walk (nodes, types, depth, prefix) {
    types.forEach((type, i) => {
      const node = nodes[i] || { value: undefined, params: [] }
      const path = [...prefix, i]
      fields.push({ path, type, node, depth })

      const childTypes = (node.source && node.source.params) || []
      if (childTypes.length) {
        walk(node.params || [], childTypes, depth + 1, path)
      }
    })
  })(hydrated.params, rootTypes, 0, [])

  return fields
}

/** Plain { value, params } tree from a hydrated one, keeping only live params. */
export function strip (node) {
  return {
    value: node.value,
    params: (node.params || []).map(strip)
  }
}

/** Return a copy of `binding` with the node at `path` set to `value` (children cleared). */
export function setAtPath (binding, path, value) {
  if (path.length === 0) {
    return { value, params: [] }
  }

  const [head, ...rest] = path
  const params = [...(binding.params || [])]
  while (params.length <= head) {
    params.push({ value: undefined, params: [] })
  }
  params[head] = rest.length === 0
    ? { value, params: [] }
    : setAtPath(params[head], rest, value)

  return { ...binding, params }
}

/** Short text for a node, e.g. "E", "LC(A)", used in the key preview. */
export function formatNode (node) {
  if (!node || node.value === undefined) return '⦸'
  const text = String(node.source?.symbol || node.value)
  const children = (node.params || []).map(formatNode)
  return children.length ? `${text}(${children.join(',')})` : text
}

/** Secondary text for a choice or a selected value (name / description). */
export function describe (source) {
  if (!source) return ''
  return source.name || source.description || ''
}
