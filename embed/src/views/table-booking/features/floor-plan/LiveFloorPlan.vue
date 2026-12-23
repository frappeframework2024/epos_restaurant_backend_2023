<template>
  <div class="feature-view floor-plan-view">
    <section class="panel floor-toolbar">
      <div class="floor-switcher" aria-label="Table groups"><button v-for="floor in floors" :key="floor.name" :class="{ selected: activeFloor === floor.name }" @click="changeFloor(floor.name)">{{ floor.label || floor.name }}</button></div>
      <BookingDatePicker v-model="selectedDate" aria-label="Floor plan date" />
      <div class="floor-actions">
        <button
          type="button"
          class="button button-light floor-refresh"
          :disabled="liveFloorPlanRefreshing"
          aria-label="Refresh floor plan"
          title="Refresh floor plan"
          @click="refreshLiveFloorPlan"
        ><i :class="liveFloorPlanRefreshing ? 'pi pi-spin pi-spinner' : 'pi pi-refresh'" aria-hidden="true"></i></button>
        <button type="button" class="button button-primary floor-new-booking" aria-label="New booking" @click="openBooking()"><i class="pi pi-plus" aria-hidden="true"></i><span>New booking</span></button>
        <button
          type="button"
          class="button button-light floor-unassigned-toggle"
          :class="{ 'button-selected': unassignedDrawerOpen }"
          aria-controls="floor-unassigned-drawer"
          :aria-expanded="unassignedDrawerOpen"
          :aria-label="`Unassigned bookings, ${unassignedBookings.length}`"
          @click="openUnassignedDrawer"
          ref="unassignedToggle"
        >
          <i class="pi pi-user" aria-hidden="true"></i><span class="floor-unassigned-label">Unassigned</span><span class="floor-unassigned-count">{{ unassignedBookings.length }}</span>
        </button>
        <button
          type="button"
          class="button button-light floor-selection-toggle"
          :class="{ 'button-selected': selectionDrawerOpen }"
          aria-controls="floor-selection-drawer"
          :aria-expanded="selectionDrawerOpen"
          :aria-label="`Seat or merge selection, ${selectedTables.length} tables selected`"
          title="Seat / Merge selection"
          @click="openSelectionDrawer"
          ref="selectionToggle"
        >
          <i class="pi pi-list"></i><span class="floor-selection-count">{{ selectedTables.length }}</span>
        </button>
      </div>
    </section>
    <div class="floor-layout">
      <section class="panel floor-canvas">
        <FloorMapCanvas
          :rooms="currentFloor.rooms"
          :selected-table-ids="selectedTables"
          :merged-groups="mergedTableGroups"
          :room-position="roomPosition"
          :table-position="tablePosition"
          :workflow-status-options="workflowStatusOptions"
          :reservation-status-style="statusStyle"
          @table-select="toggleTable"
          @change-reservation-status="changeStatus"
          @edit-booking="editBooking"
          @view-sale-receipt="emit('view-sale-receipt', $event)"
        />
      </section>
      <Transition name="booking-drawer">
        <button
          v-if="selectionDrawerOpen"
          type="button"
          class="floor-selection-scrim"
          aria-label="Close seat and merge selection"
          @wheel.prevent
          @click="closeSelectionDrawer"
        ></button>
      </Transition>
      <Transition name="booking-drawer">
      <aside
        v-if="selectionDrawerOpen"
        id="floor-selection-drawer"
        class="floor-selection-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="floor-selection-title"
        tabindex="-1"
        ref="selectionDrawer"
        @keydown.esc="closeSelectionDrawer"
        @keydown.tab="trapDrawerFocus"
      >
        <header class="floor-selection-header">
          <div>
            <h2 id="floor-selection-title">Seat / Merge Selection</h2>
            <p>Review selected tables and available combinations.</p>
          </div>
          <button type="button" class="window-action" aria-label="Close seat and merge selection" @click="closeSelectionDrawer"><i class="pi pi-times"></i></button>
        </header>
        <section class="panel selection-panel">
          <div class="panel-heading">
            <h3>Selected tables <span>({{ selectedTables.length }})</span></h3>
            <button type="button" class="text-button" :disabled="!selectedTables.length" @click="selectedTables = []">Clear</button>
          </div>
          <div v-if="selectedTables.length" class="selection-summary" aria-label="Selected table IDs">
            <span v-for="tableId in selectedTables" :key="tableId" class="selection-chip">{{ allTables.find(table => table.id === tableId)?.label || tableId }}</span>
          </div>
          <p v-else class="selection-empty">Choose available tables on the floor plan to build a seating group.</p>
        </section>
        <section class="panel presets-panel">
          <div class="panel-heading"><h3><i class="pi pi-clone"></i> Floor combinations</h3></div>
          <p class="selection-section-hint">Apply a saved seating group to this floor.</p>
          <button v-for="preset in mergePresets" :key="preset.name" type="button" class="preset-card" @click="applyPreset(preset)">
            <span><strong>{{ preset.name }}</strong><small>Master: {{ preset.master }} · Available now</small></span><b>{{ preset.capacity }}p</b>
          </button>
        </section>
        <section v-if="selectedTable" class="panel table-info">
          <div class="info-title"><strong class="mono">{{ selectedTable.label || selectedTable.id }}</strong><span>{{ selectedTable.room }}</span><strong>{{ selectedTable.capacity == null ? 'Capacity unknown' : `${selectedCapacity} seats` }}</strong></div>
          <p>{{ selectedTable.room }} · {{ selectedTable.shape }} · Combinable</p>
        </section>
        <footer class="floor-selection-footer">
          <div class="capacity-line"><span>Combined capacity</span><strong>{{ selectedTables.some(id => allTables.find(table => table.id === id)?.capacity == null) ? 'Capacity unknown' : `${selectedCapacity} seats` }}</strong></div>
          <button type="button" class="button button-primary full-button" :disabled="!selectedTables.length" @click="bookSelectedTables"><i class="pi pi-plus"></i> Create booking</button>
        </footer>
      </aside>
      </Transition>
      <Transition name="booking-drawer">
        <button
          v-if="unassignedDrawerOpen"
          type="button"
          class="floor-selection-scrim"
          aria-label="Close unassigned bookings"
          @wheel.prevent
          @click="closeUnassignedDrawer"
        ></button>
      </Transition>
      <Transition name="booking-drawer">
        <aside
          v-if="unassignedDrawerOpen"
          id="floor-unassigned-drawer"
          class="floor-selection-drawer unassigned-bookings-drawer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="floor-unassigned-title"
          tabindex="-1"
          ref="unassignedDrawer"
          @keydown.esc="closeUnassignedDrawer"
          @keydown.tab="trapUnassignedDrawerFocus"
        >
          <header class="floor-selection-header">
            <div>
              <h2 id="floor-unassigned-title">Unassigned bookings <span>({{ unassignedBookings.length }})</span></h2>
              <p>Bookings for this date that still need a table.</p>
            </div>
            <button type="button" class="window-action" aria-label="Close unassigned bookings" @click="closeUnassignedDrawer"><i class="pi pi-times"></i></button>
          </header>
          <div v-if="unassignedBookings.length" class="unassigned-booking-list">
            <article v-for="booking in unassignedBookings" :key="booking.id" class="unassigned-booking-card">
              <div class="unassigned-booking-heading">
                <div>
                  <strong>{{ booking.guest || 'Guest' }}</strong>
                  <small>{{ booking.reference || booking.id }}</small>
                </div>
                <span class="status-pill" :class="statusClass(booking.status)" :style="statusStyle(booking.status)">{{ booking.status }}</span>
              </div>
              <p class="unassigned-booking-meta">
                <span><i class="pi pi-clock" aria-hidden="true"></i>{{ booking.time || 'Time not set' }}</span>
                <span><i class="pi pi-users" aria-hidden="true"></i>{{ booking.party }} guests</span>
              </p>
              <button type="button" class="button button-primary unassigned-booking-assign" @click="assignUnassignedBooking(booking)">
                <i class="pi pi-table" aria-hidden="true"></i> Assign table
              </button>
            </article>
          </div>
          <p v-else class="unassigned-bookings-empty">All active bookings for this date have a table assigned.</p>
        </aside>
      </Transition>
    </div>
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, toRefs, watch } from 'vue'
import BookingDatePicker from '../../components/BookingDatePicker.vue'
import FloorMapCanvas from '../../components/FloorMapCanvas.vue'

const props = defineProps({
  model: { type: Object, required: true }
})
const emit = defineEmits(['view-sale-receipt'])
const selectionDrawerOpen = ref(false)
const unassignedDrawerOpen = ref(false)
const selectionToggle = ref(null)
const selectionDrawer = ref(null)
const unassignedToggle = ref(null)
const unassignedDrawer = ref(null)
let restoreSelectionFocus = true
let restoreUnassignedFocus = true
const {
  activeFloor,
  floors,
  setActiveFloor,
  selectedDate,
  mergedTableGroups,
  currentFloor,
  allTables,
  selectedTables,
  unassignedBookings,
  roomPosition,
  tablePosition,
  workflowStatusOptions,
  statusStyle,
  changeStatus,
  refreshLiveFloorPlan,
  liveFloorPlanRefreshing,
  toggleTable,
  selectedCapacity,
  openBooking,
  mergePresets,
  applyPreset,
  selectedTable,
  statusClass,
  assignBooking
} = toRefs(props.model)
let liveRefreshInterval
function refreshWhenVisible() {
  if (document.visibilityState === 'visible') refreshLiveFloorPlan.value()
}
onMounted(() => {
  liveRefreshInterval = window.setInterval(refreshWhenVisible, 30_000)
  document.addEventListener('visibilitychange', refreshWhenVisible)
})
onBeforeUnmount(() => {
  window.clearInterval(liveRefreshInterval)
  document.removeEventListener('visibilitychange', refreshWhenVisible)
})
watch(selectionDrawerOpen, async isOpen => {
  await nextTick()
  if (isOpen) selectionDrawer.value?.focus()
  else if (restoreSelectionFocus) selectionToggle.value?.focus()
  restoreSelectionFocus = true
})
watch(unassignedDrawerOpen, async isOpen => {
  await nextTick()
  if (isOpen) unassignedDrawer.value?.focus()
  else if (restoreUnassignedFocus) unassignedToggle.value?.focus()
  restoreUnassignedFocus = true
})
function openSelectionDrawer() {
  if (unassignedDrawerOpen.value) {
    restoreUnassignedFocus = false
    unassignedDrawerOpen.value = false
  }
  selectionDrawerOpen.value = true
}
function closeSelectionDrawer() {
  selectionDrawerOpen.value = false
}
function openUnassignedDrawer() {
  if (selectionDrawerOpen.value) {
    restoreSelectionFocus = false
    selectionDrawerOpen.value = false
  }
  unassignedDrawerOpen.value = true
}
function closeUnassignedDrawer() {
  unassignedDrawerOpen.value = false
}
function trapDrawerFocus(event, drawer = selectionDrawer.value) {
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
function trapUnassignedDrawerFocus(event) {
  trapDrawerFocus(event, unassignedDrawer.value)
}
function changeFloor(name) {
  setActiveFloor.value(name)
  closeSelectionDrawer()
}
function bookSelectedTables() {
  const tableIds = [...selectedTables.value]
  restoreSelectionFocus = false
  selectionDrawerOpen.value = false
  openBooking.value(false, null, tableIds)
}
function editBooking(booking) {
  openBooking.value(false, booking)
}
function assignUnassignedBooking(booking) {
  restoreUnassignedFocus = false
  closeUnassignedDrawer()
  assignBooking.value(booking)
}
</script>
