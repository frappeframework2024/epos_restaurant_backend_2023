<template>
  <div class="feature-view floor-designer-view">
    <section class="panel design-toolbar">
      <div class="floor-switcher" aria-label="Table groups"><button v-for="floor in floors" :key="floor.name" :class="{ selected: activeFloor === floor.name }" @click="setActiveFloor(floor.name)">{{ floor.label || floor.name }}</button></div>
      <button class="button button-primary save-layout-button" :disabled="layoutSaving" title="Save zone and table positions for this table group to Frappe" @click="saveLayout"><i :class="layoutSaving ? 'pi pi-spin pi-spinner' : 'pi pi-save'"></i> {{ layoutSaving ? 'Saving…' : 'Save layout' }}</button>
      <button
        ref="propertiesToggle"
        type="button"
        class="button button-light properties-toggle"
        aria-controls="floor-designer-properties-drawer"
        :aria-expanded="propertiesDrawerOpen"
        @click="togglePropertiesDrawer"
      ><i class="pi pi-cog"></i> Properties</button>
    </section>
    <div class="designer-layout">
      <section class="panel floor-canvas designer-canvas">
        <div ref="designerMapScroll" class="designer-map-scroll">
          <div class="floor-map designer-map" :style="designerMapStyle" @pointerdown="clearDesignSelectionOutside" @pointermove="moveDraggedTable" @pointerup="endTableDrag" @pointercancel="endTableDrag">
            <section
              v-for="room in currentFloor.rooms"
              :key="room.name"
              class="room-map designer-room"
              :class="{ 'room-selected': selectedDesignRoom === room }"
              :data-room-name="room.name"
              :style="designerRoomStyle(room)"
              @pointerdown.self="startRoomDrag($event, room)"
            >
              <div class="designer-room-surface" :style="roomSurfacePosition(room)" aria-hidden="true"></div>
              <div class="room-label" @pointerdown.stop="startRoomDrag($event, room)">
                <strong>{{ room.name }}</strong><span>· {{ room.type }}</span>
              </div>
              <button v-for="table in room.tables" :key="table.id" class="floor-table design-table" :class="[table.shape, { 'table-selected': selectedDesignTable?.id === table.id }]" :style="tablePosition(table)" @pointerdown="startTableDrag($event, table)">
                <strong>{{ table.label || table.id }}</strong><span>{{ table.capacity == null ? 'Capacity unknown' : `${table.capacity}p` }} · {{ table.shape }}</span>
                <template v-if="selectedDesignTable?.id === table.id">
                  <span
                    v-for="handle in resizeHandles"
                    :key="handle"
                    class="resize-handle"
                    :class="`handle-${handle}`"
                    :style="tableResizeHandleStyle(table)"
                    aria-hidden="true"
                    @pointerdown.stop="startTableResize($event, table, handle)"
                  ></span>
                  <span class="transform-pivot" :style="tableResizeHandleStyle(table)" aria-hidden="true"></span>
                </template>
              </button>
              <template v-if="selectedDesignRoom === room">
                <span
                  v-for="handle in resizeHandles"
                  :key="handle"
                  class="zone-resize-handle"
                  :class="`handle-${handle}`"
                  aria-hidden="true"
                  @pointerdown.stop="startRoomResize($event, room, handle)"
                ></span>
                <span class="transform-pivot" aria-hidden="true"></span>
              </template>
            </section>
          </div>
        </div>
        <div class="canvas-footer"><span><i class="pi pi-arrows-alt"></i> Drag items to move · drag empty canvas to scroll · resize with handles</span><span>Floor canvas · {{ currentFloor.rooms.length }} zones · {{ floorTableCount }} tables</span></div>
      </section>
    </div>
    <Transition name="booking-drawer">
      <button
        v-if="propertiesDrawerOpen"
        type="button"
        class="properties-drawer-scrim"
        aria-label="Close properties drawer"
        @wheel.prevent
        @click="closePropertiesDrawer"
      ></button>
    </Transition>
    <Transition name="booking-drawer">
      <aside
        v-if="propertiesDrawerOpen"
        id="floor-designer-properties-drawer"
        ref="propertiesDrawer"
        class="panel properties-panel properties-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="floor-designer-properties-title"
        tabindex="-1"
        @keydown.esc.stop.prevent="closePropertiesDrawer"
        @keydown.tab="trapPropertiesFocus"
      >
        <header class="properties-drawer-header">
          <div class="panel-heading">
            <h2 id="floor-designer-properties-title">{{ selectedDesignTable ? 'Table properties' : selectedDesignRoom ? 'Zone properties' : 'Properties' }}</h2>
            <span v-if="selectedDesignTable" class="property-degree">{{ selectedDesignTable.rotation }}°</span>
          </div>
          <button type="button" class="window-action" aria-label="Close properties drawer" @click="closePropertiesDrawer"><i class="pi pi-times"></i></button>
        </header>
        <div class="properties-drawer-content">
        <template v-if="selectedDesignTable">
          <label class="form-label">Table #<input :value="selectedDesignTable.label || selectedDesignTable.id" disabled></label>
          <label class="form-label">Label<input :value="selectedDesignTable.label || selectedDesignTable.id" disabled></label>
          <div class="form-two-columns">
            <label class="form-label">Capacity<input :value="selectedDesignTable.capacity ?? 'Not configured'" disabled></label>
            <label class="form-label">Shape<ThemedSelect v-model="selectedDesignTable.shape" :options="tableShapeOptions" aria-label="Table shape" /></label>
          </div>
          <label class="form-label">Room / zone<ThemedSelect v-model="selectedDesignTable.room" :options="roomSelectOptions" aria-label="Table room or zone" @update:model-value="moveTableToRoom(selectedDesignTable)" /></label>
          <div class="form-label">Rotation</div>
          <div class="rotation-actions"><button @click="selectedDesignTable.rotation -= 15">−15°</button><button @click="selectedDesignTable.rotation += 15">↻ +15°</button><button @click="selectedDesignTable.rotation += 45">+45°</button></div>
          <div class="position-readout"><span>X: {{ Math.round(selectedDesignTable.x) }}%</span><span>Y: {{ Math.round(selectedDesignTable.y) }}%</span></div>
          <label class="checkbox-label"><input v-model="selectedDesignTable.combinable" type="checkbox"> Allow merging with adjacent tables</label>
          <button class="button button-danger full-button" @click="deleteTable"><i class="pi pi-trash"></i> Delete table</button>
        </template>
        <template v-else-if="selectedDesignRoom">
          <label class="form-label">Zone name<input v-model.trim="selectedDesignRoom.name" @change="renameDesignRoom(selectedDesignRoom)"></label>
          <label class="form-label">Zone type
            <ThemedSelect v-model="selectedDesignRoom.type" :options="zoneTypeOptions" aria-label="Zone type" />
          </label>
          <label class="form-label">Desktop screen size
            <ThemedSelect
              :model-value="selectedDesignRoom.desktopSize || 'custom'"
              :options="desktopSizeOptions"
              aria-label="Desktop screen size"
              @update:model-value="applyDesktopScreenSize(selectedDesignRoom, $event)"
            />
          </label>
          <p class="selection-section-hint">Resizes this zone to the selected screen ratio.</p>
          <label class="form-label">Background color<input v-model="selectedDesignRoom.background" type="color"></label>
          <div class="form-two-columns">
            <label class="form-label">X position (%)<input v-model.number="selectedDesignRoom.x" type="number" min="0" :max="maxRoomX(selectedDesignRoom)" @change="clampDesignRoomPosition(selectedDesignRoom)"></label>
            <label class="form-label">Y position (%)<input v-model.number="selectedDesignRoom.y" type="number" min="0" :max="maxRoomY(selectedDesignRoom)" @change="clampDesignRoomPosition(selectedDesignRoom)"></label>
            <label class="form-label">Width (%)<input :value="roomDisplayWidth(selectedDesignRoom)" type="number" min="15" :max="maxRoomWidth(selectedDesignRoom)" @change="setDesignRoomSize(selectedDesignRoom, 'width', $event.target.value)"></label>
            <label class="form-label">Height (%)<input :value="roomDisplayHeight(selectedDesignRoom)" type="number" min="15" :max="maxRoomHeight(selectedDesignRoom)" @change="setDesignRoomSize(selectedDesignRoom, 'height', $event.target.value)"></label>
          </div>
        </template>
        <div v-else class="property-empty"><i class="pi pi-mouse"></i><span>Select a zone heading or table to edit its properties.</span></div>
        </div>
      </aside>
    </Transition>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, toRefs, watch } from 'vue'
import ThemedSelect from '../../components/ThemedSelect.vue'
import { FLOOR_MAP_HEIGHT, FLOOR_MAP_WIDTH, MAX_ZONE_CANVAS_PERCENT, floorMapCanvasStyle, floorMapRoomStyle } from '../floor-plan/floorMapLayout.js'

const resizeHandles = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const props = defineProps({
  model: { type: Object, required: true }
})
const propertiesDrawerOpen = ref(false)
const propertiesToggle = ref(null)
const propertiesDrawer = ref(null)
const designerMapScroll = ref(null)
const {
  activeFloor,
  floors,
  setActiveFloor,
  saveLayout,
  currentFloor,
  moveDraggedTable,
  endTableDrag,
  roomPosition,
  roomSurfacePosition,
  roomDisplayWidth,
  roomDisplayHeight,
  tablePosition,
  tableResizeHandleStyle,
  startTableDrag,
  startTableResize,
  startRoomDrag,
  startRoomResize,
  selectedDesignTable,
  selectedDesignRoom,
  layoutSaving,
  moveTableToRoom,
  deleteTable,
  renameDesignRoom,
  clampRoomPosition,
  setRoomSize,
  floorTableCount
} = toRefs(props.model)
watch([selectedDesignTable, selectedDesignRoom], ([table, room]) => {
  if (!table && !room) propertiesDrawerOpen.value = false
}, { immediate: true })
watch(propertiesDrawerOpen, async (isOpen, wasOpen) => {
  await nextTick()
  if (isOpen) propertiesDrawer.value?.focus()
  else if (wasOpen) propertiesToggle.value?.focus()
}, { immediate: true })
const tableShapeOptions = [
  { label: 'Square', value: 'square' },
  { label: 'Round', value: 'round' },
  { label: 'Rectangle', value: 'rectangle' }
]
const zoneTypeOptions = [
  { label: 'Dining', value: 'dining' },
  { label: 'Window', value: 'window' },
  { label: 'Private', value: 'private' },
  { label: 'Outdoor', value: 'outdoor' },
  { label: 'Bar', value: 'bar' }
]
const desktopSizeOptions = [
  { label: 'Custom size', value: 'custom' },
  { label: '1024 × 768 (XGA, 4:3)', value: '1024x768', width: 1024, height: 768 },
  { label: '1280 × 720 (HD, 16:9)', value: '1280x720', width: 1280, height: 720 },
  { label: '1280 × 800 (WXGA, 16:10)', value: '1280x800', width: 1280, height: 800 },
  { label: '1280 × 1024 (SXGA, 5:4)', value: '1280x1024', width: 1280, height: 1024 },
  { label: '1366 × 768 (HD+, 16:9)', value: '1366x768', width: 1366, height: 768 },
  { label: '1440 × 900 (WXGA+, 16:10)', value: '1440x900', width: 1440, height: 900 },
  { label: '1600 × 900 (HD+, 16:9)', value: '1600x900', width: 1600, height: 900 },
  { label: '1680 × 1050 (WSXGA+, 16:10)', value: '1680x1050', width: 1680, height: 1050 },
  { label: '1920 × 1080 (Full HD, 16:9)', value: '1920x1080', width: 1920, height: 1080 },
  { label: '1920 × 1200 (WUXGA, 16:10)', value: '1920x1200', width: 1920, height: 1200 },
  { label: '2560 × 1080 (Ultrawide, 21:9)', value: '2560x1080', width: 2560, height: 1080 },
  { label: '2560 × 1440 (QHD, 16:9)', value: '2560x1440', width: 2560, height: 1440 },
  { label: '2560 × 1600 (WQXGA, 16:10)', value: '2560x1600', width: 2560, height: 1600 },
  { label: '3440 × 1440 (Ultrawide QHD, 21:9)', value: '3440x1440', width: 3440, height: 1440 },
  { label: '3840 × 2160 (4K UHD, 16:9)', value: '3840x2160', width: 3840, height: 2160 }
]
const roomSelectOptions = computed(() => currentFloor.value.rooms.map(room => ({ label: room.name, value: room.name })))
const roomPositionForDesigner = room => roomPosition.value(room)
const designerMapStyle = computed(() => floorMapCanvasStyle(currentFloor.value.rooms, roomPositionForDesigner))
function designerRoomStyle(room) {
  return floorMapRoomStyle(room, currentFloor.value.rooms, roomPositionForDesigner)
}
function applyDesktopScreenSize(room, value) {
  room.desktopSize = value
  const preset = desktopSizeOptions.find(option => option.value === value)
  if (!preset?.width || !preset?.height) return

  const canvasAspectRatio = 1024 / 768
  const targetAspectRatio = preset.width / preset.height
  let width = 100
  let height = 100
  if (targetAspectRatio > canvasAspectRatio) {
    height = width * canvasAspectRatio / targetAspectRatio
  } else {
    width = height * targetAspectRatio / canvasAspectRatio
  }
  room.x = 0
  room.y = 0
  setRoomSize.value(room, 'width', width)
  setRoomSize.value(room, 'height', height)
}
function setDesignRoomSize(room, dimension, value) {
  room.desktopSize = 'custom'
  const workspace = designerWorkspaceBounds()
  setRoomSize.value(room, dimension, value, workspace.width, workspace.height)
}
function designerWorkspaceBounds() {
  const scroll = designerMapScroll.value
  return {
    width: Math.min(MAX_ZONE_CANVAS_PERCENT, Math.max(100, (scroll?.clientWidth || FLOOR_MAP_WIDTH) / FLOOR_MAP_WIDTH * 100)),
    height: Math.min(MAX_ZONE_CANVAS_PERCENT, Math.max(100, (scroll?.clientHeight || FLOOR_MAP_HEIGHT) / FLOOR_MAP_HEIGHT * 100))
  }
}
function maxRoomX(room) {
  return Math.max(0, designerWorkspaceBounds().width - roomDisplayWidth.value(room))
}
function maxRoomY(room) {
  return Math.max(0, designerWorkspaceBounds().height - roomDisplayHeight.value(room))
}
function maxRoomWidth(room) {
  return Math.max(15, designerWorkspaceBounds().width - (Number(room.x) || 0))
}
function maxRoomHeight(room) {
  return Math.max(15, designerWorkspaceBounds().height - (Number(room.y) || 0))
}
function clampDesignRoomPosition(room) {
  const workspace = designerWorkspaceBounds()
  clampRoomPosition.value(room, workspace.width, workspace.height)
}
function togglePropertiesDrawer() {
  propertiesDrawerOpen.value = !propertiesDrawerOpen.value
}
function closePropertiesDrawer() {
  propertiesDrawerOpen.value = false
}
function clearDesignSelectionOutside(event) {
  const target = event.target
  if (!(target instanceof Element)) return
  if (target.closest('.design-table, .room-label, .resize-handle, .zone-resize-handle')) return
  const clickedRoom = target.closest('.designer-room')
  if (clickedRoom && clickedRoom.dataset.roomName === selectedDesignRoom.value?.name) return
  selectedDesignTable.value = null
  selectedDesignRoom.value = null
}
function trapPropertiesFocus(event) {
  const drawer = propertiesDrawer.value
  if (!drawer) return
  const focusable = drawer.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (!first) {
    event.preventDefault()
    drawer.focus()
  } else if (event.shiftKey && (document.activeElement === first || document.activeElement === drawer)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}
</script>
