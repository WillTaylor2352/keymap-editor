import times from 'lodash/times'
import PropTypes from 'prop-types'
import { useMemo, useState } from 'react'

import KeyboardLayout from './KeyboardLayout'
import LayerSelector from './LayerSelector'
import { useFitScale, useKeymapSources, useLayoutBox } from '../hooks'
import { SearchContext } from '../providers'
import styles from './styles.module.css'

function Keyboard(props) {
  const { layout, keymap, onUpdate } = props
  const [activeLayer, setActiveLayer] = useState(0)
  const { sources, getSearchTargets, isReady } = useKeymapSources(keymap)

  // Scale the keyboard to fill the space beside the layer list (bigger on
  // large/high-DPI screens, smaller on narrow ones).
  const bbox = useLayoutBox(layout)
  const { stageRef, scale } = useFitScale(bbox)

  const handleCreateLayer = useMemo(() => function () {
    const layer = keymap.layers.length
    const binding = '&trans'
    const makeKeycode = () => ({ value: binding, params: [] })

    const newLayer = times(layout.length, makeKeycode)
    const updatedLayerNames = [ ...keymap.layer_names, `Layer #${layer}` ]
    const layers = [ ...keymap.layers, newLayer ]

    onUpdate({ ...keymap, layer_names: updatedLayerNames, layers })
  }, [keymap, layout, onUpdate])

  const handleUpdateLayer = useMemo(() => function(layerIndex, updatedLayer) {
    const original = keymap.layers
    const layers = [
      ...original.slice(0, layerIndex),
      updatedLayer,
      ...original.slice(layerIndex + 1)
    ]

    onUpdate({ ...keymap, layers })
  }, [keymap, onUpdate])

  const handleRenameLayer = useMemo(() => function (layerName) {
    const layer_names = [
      ...keymap.layer_names.slice(0, activeLayer),
      layerName,
      ...keymap.layer_names.slice(activeLayer + 1)
    ]

    onUpdate({ ...keymap, layer_names })
  }, [keymap, activeLayer, onUpdate])

  const handleDeleteLayer = useMemo(() => function (layerIndex) {
    const layer_names = [...keymap.layer_names]
    layer_names.splice(layerIndex, 1)

    const layers = [...keymap.layers]
    layers.splice(layerIndex, 1)

    if (activeLayer > layers.length - 1) {
      setActiveLayer(Math.max(0, layers.length - 1))
    }

    onUpdate({ ...keymap, layers, layer_names })
  }, [keymap, activeLayer, setActiveLayer, onUpdate])

  return (
    <div className={styles.workspace}>
      <LayerSelector
        layers={keymap.layer_names}
        activeLayer={activeLayer}
        onSelect={setActiveLayer}
        onNewLayer={handleCreateLayer}
        onRenameLayer={handleRenameLayer}
        onDeleteLayer={handleDeleteLayer}
      />
      <SearchContext.Provider value={{ getSearchTargets, sources }}>
        <div className={styles.stage} ref={stageRef}>
          {/* Outer box takes the scaled size so the page flows around it */}
          <div style={{ width: `${bbox.x * scale}px`, height: `${bbox.y * scale}px` }}>
            <div
              style={{
                width: `${bbox.x}px`,
                height: `${bbox.y}px`,
                transform: `scale(${scale})`,
                transformOrigin: 'top left'
              }}
            >
              {isReady && (
                <KeyboardLayout
                  data-layer={activeLayer}
                  layout={layout}
                  bindings={keymap.layers[activeLayer]}
                  onUpdate={event => handleUpdateLayer(activeLayer, event)}
                />
              )}
            </div>
          </div>
        </div>
      </SearchContext.Provider>
    </div>
  )
}

Keyboard.propTypes = {
  layout: PropTypes.array.isRequired,
  keymap: PropTypes.object.isRequired,
  onUpdate: PropTypes.func.isRequired
}

export default Keyboard
