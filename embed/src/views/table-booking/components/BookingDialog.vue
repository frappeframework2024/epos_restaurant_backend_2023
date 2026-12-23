<template>
  <div v-if="bookingDialogOpen" class="dialog-backdrop" :class="{ 'dialog-maximized': isMaximized }" @click.self="bookingDialogOpen = false">
    <section class="booking-dialog booking-window" :class="{ maximized: isMaximized, 'booking-window-step-one': bookingDialogStep === 1 }" role="dialog" aria-modal="true" aria-labelledby="dialog-title" :style="dialogPositionStyle">
      <header
        class="booking-window-header"
        :class="{ dragging: dragState, maximized: isMaximized }"
        @pointerdown="startDialogDrag"
        @pointermove="moveDialog"
        @pointerup="stopDialogDrag"
        @pointercancel="stopDialogDrag"
      >
        <div class="window-title">
          <h2 id="dialog-title">{{ bookingForm.editId ? 'Edit Table Booking' : 'New Table Booking' }}</h2>
        </div>
        <div class="window-actions">
          <button
            class="window-action"
            type="button"
            :aria-label="isMaximized ? 'Restore booking dialog' : 'Maximize booking dialog'"
            :title="isMaximized ? 'Restore down' : 'Maximize'"
            @click="toggleDialogMaximize"
          >
            <i :class="isMaximized ? 'pi pi-window-minimize' : 'pi pi-window-maximize'"></i>
          </button>
          <button class="window-action window-close" type="button" aria-label="Close booking dialog" title="Close" @click="bookingDialogOpen = false"><i class="pi pi-times"></i></button>
        </div>
      </header>

      <div v-if="bookingDialogStep === 1" class="booking-dialog-body">
        <form class="booking-step-one" @submit.prevent="handleStepOneSubmit">
          <div class="booking-mode-row">
            <span class="booking-mode-label">
              <i :class="bookingForm.type === 'Walk-in' ? 'pi pi-bolt' : 'pi pi-calendar'"></i>
              {{ bookingForm.type === 'Walk-in' ? 'Quick booking' : 'Advance reservation' }}
            </span>
            <span class="turnaround-note"><i class="pi pi-clock"></i> Turnaround buffer: 15 min</span>
          </div>

          <div class="booking-section-title">
            <div><h3>Guest &amp; reservation details</h3><p>Add contact information, party size and visit time.</p></div>
            <span class="booking-required-note"><b>*</b> Required</span>
          </div>

          <div class="booking-fields">
            <label class="booking-field guest-field">
              <span>Guest full name <b>*</b></span>
              <input v-model.trim="bookingForm.guest" autocomplete="name" required placeholder="Guest name">
            </label>
            <label class="booking-field phone-field">
              <span>Phone</span>
              <input v-model.trim="bookingForm.phone" autocomplete="tel" type="tel" placeholder="+1 (415) 555-0100">
            </label>
            <label class="booking-field email-field">
              <span>Email</span>
              <input v-model.trim="bookingForm.email" autocomplete="email" type="email" placeholder="guest@example.com">
            </label>

            <label class="booking-field party-field">
              <span><i class="pi pi-users"></i> Guests <b>*</b></span>
              <input v-model.number="bookingForm.party" type="number" min="1" :max="maxPartySize" required>
            </label>
            <label class="booking-field date-field">
              <span><i class="pi pi-calendar"></i> Date <b>*</b></span>
              <BookingDatePicker v-model="bookingForm.date" :min-date="bookingForm.editId ? '' : bookingCurrentDateKey" aria-label="Booking date" required />
            </label>
            <label class="booking-field time-field">
              <span><i class="pi pi-clock"></i> Start time <b>*</b></span>
              <input v-model="bookingForm.time" type="time" :min="bookingForm.date === bookingCurrentDateKey ? bookingMinimumTime : undefined" :aria-invalid="!bookingDateTimeIsFuture" required>
              <small v-if="!bookingDateTimeIsFuture" class="booking-validation-hint">{{ bookingForm.editId ? 'Choose a valid date and time.' : 'Choose a future date and time.' }}</small>
            </label>
            <label class="booking-field duration-field">
              <span>Duration</span>
              <ThemedSelect v-model="bookingForm.duration" :options="durationOptions" menu-class="booking-form-menu" aria-label="Booking duration" />
            </label>
            <label class="booking-field status-field">
              <span>Status</span>
              <ThemedSelect v-model="bookingForm.status" :options="reservationStatusOptions" menu-class="booking-form-menu" aria-label="Booking status" />
            </label>

            <label class="booking-field requests-field">
              <span>Special requests</span>
              <input v-model.trim="bookingForm.specialRequests" placeholder="Allergies, celebration, seating preferences...">
            </label>
          </div>

          <footer class="booking-dialog-footer">
            <button type="button" class="button button-light" @click="bookingDialogOpen = false">Cancel</button>
            <button type="submit" class="button button-light" name="booking-action" value="save-unassigned">Save unassigned</button>
            <button type="submit" class="button button-primary" name="booking-action" value="choose-table"><span>Choose table</span><i class="pi pi-arrow-right"></i></button>
          </footer>
        </form>
      </div>

      <div v-else class="booking-dialog-body booking-step-two">
        <div class="booking-floor-column">
          <div class="booking-floor-toolbar">
            <div class="floor-switcher">
              <button v-for="floor in floors" :key="floor.name" type="button" :class="{ selected: bookingFloor === floor.name }" @click="bookingFloor = floor.name">{{ floor.label || floor.name }}</button>
            </div>
            <div class="booking-floor-tools">
              <div class="booking-floor-legend">
                <span><i class="legend-dot available-dot"></i>Available</span>
                <span><i class="legend-dot master-dot"></i>Master</span>
                <span><i class="legend-dot child-dot"></i>Selected</span>
                <span><i class="legend-dot blocked-dot"></i>Reserved / blocked</span>
              </div>
              <button
                type="button"
                class="selected-tables-toggle"
                aria-controls="selected-tables-drawer"
                :aria-expanded="selectedTablesDrawerOpen"
                @click="selectedTablesDrawerOpen = true"
              >
                <i class="pi pi-list"></i> Selected tables <span>{{ bookingSelectedTables.length }}</span>
              </button>
            </div>
          </div>

          <div class="booking-floor-map-scroll">
            <FloorMapCanvas
              v-if="bookingFloorRooms.length"
              mode="booking"
              :rooms="bookingFloorRooms"
              :selected-table-ids="bookingSelectedTableIds"
              :master-table-id="bookingForm.masterTable"
              :room-position="roomPosition"
              :table-position="tablePosition"
              @table-select="toggleBookingTable"
            />
            <div v-else class="floor-map booking-floor-map booking-floor-empty-map">
              <p class="booking-floor-empty">No tables are available for this POS Profile.</p>
            </div>
          </div>

        </div>

        <Transition name="booking-drawer">
          <button
            v-if="selectedTablesDrawerOpen"
            class="booking-drawer-scrim"
            type="button"
            aria-label="Close selected tables drawer"
            @click="selectedTablesDrawerOpen = false"
          ></button>
        </Transition>
        <Transition name="booking-drawer">
        <aside v-if="selectedTablesDrawerOpen" id="selected-tables-drawer" class="booking-summary-column" aria-label="Selected tables and booking summary">
          <header class="booking-drawer-header">
            <div><h2>Booking details</h2><p>Review your tables and booking summary.</p></div>
            <button type="button" class="window-action" aria-label="Close selected tables drawer" @click="selectedTablesDrawerOpen = false"><i class="pi pi-times"></i></button>
          </header>
          <section class="booking-summary-card selected-summary-card">
            <div class="summary-card-heading">
              <h3>Selected tables <span>({{ bookingSelectedTables.length }})</span></h3>
              <strong :class="{ 'capacity-short': bookingSelectedTableIds.length > 0 && !bookingCanConfirm }">{{ !bookingSelectedTableIds.length ? 'Not assigned' : bookingCapacityUnknown ? 'Capacity not configured' : `${bookingSelectedCapacity} / ${bookingForm.party} seats` }}</strong>
            </div>
            <p v-if="!bookingSelectedTables.length" class="summary-empty">No table assigned yet. Save this booking unassigned and assign a table later.</p>
            <div v-else class="selected-table-list">
              <div v-for="table in bookingSelectedTables" :key="table.id" class="selected-table-row">
                <span class="selected-table-icon" :class="{ master: bookingForm.masterTable === table.id }"><i class="pi pi-th-large"></i></span>
                <span class="selected-table-name"><strong>{{ table.label || table.id }}</strong><small>{{ table.room }} · {{ table.capacity == null ? 'Capacity not configured' : `${table.capacity} seats` }}</small></span>
                <button type="button" class="master-choice" :class="{ active: bookingForm.masterTable === table.id }" :aria-label="`Set ${table.label || table.id} as master table`" @click="bookingForm.masterTable = table.id">
                  {{ bookingForm.masterTable === table.id ? 'Master' : 'Set master' }}
                </button>
                <button type="button" class="remove-table" :aria-label="`Remove ${table.id}`" @click="toggleBookingTable(table)"><i class="pi pi-times"></i></button>
              </div>
            </div>
            <label class="master-table-select">
              <span>Master table</span>
              <ThemedSelect v-model="bookingForm.masterTable" :options="masterTableOptions" :disabled="!bookingSelectedTables.length" aria-label="Master table" />
            </label>
          </section>

          <section class="booking-summary-card booking-details-summary">
            <h3><i class="pi pi-receipt"></i> Booking summary</h3>
            <dl>
              <div><dt>Guest &amp; party</dt><dd>{{ bookingForm.guest || 'Guest name' }} · {{ bookingForm.party }} guests</dd></div>
              <div><dt>Date &amp; time</dt><dd>{{ bookingForm.date }} · {{ bookingForm.time }} ({{ bookingForm.duration }}m)</dd></div>
              <div><dt>Master table</dt><dd>{{ bookingSelectedTables.find(table => table.id === bookingForm.masterTable)?.label || bookingForm.masterTable || 'Not assigned' }}</dd></div>
              <div><dt>Merged / child tables</dt><dd>{{ bookingSelectedTables.length > 1 ? bookingSelectedTables.filter(table => table.id !== bookingForm.masterTable).map(table => table.label || table.id).join(', ') : bookingSelectedTables.length ? 'None (single table)' : 'Not assigned' }}</dd></div>
            </dl>
            <div class="capacity-total" :class="{ 'capacity-short': bookingSelectedTableIds.length > 0 && !bookingCanConfirm }">
              <span>Combined total capacity</span>
              <strong v-if="bookingSelectedTableIds.length">{{ bookingCapacityUnknown ? 'Capacity not configured' : `${bookingSelectedCapacity} seats` }}<span v-if="!bookingCanConfirm"> · Need {{ Math.max(0, bookingForm.party - bookingSelectedCapacity) }} more</span></strong>
              <strong v-else>No table assigned</strong>
            </div>
          </section>
        </aside>
        </Transition>
      </div>

      <footer v-if="bookingDialogStep === 2" class="booking-dialog-footer booking-step-two-footer">
        <button type="button" class="button button-light back-button" @click="setBookingStep(1)"><i class="pi pi-arrow-left"></i> Back to guest details</button>
        <div>
          <button v-if="bookingSelectedTableIds.length" type="button" class="button button-light" @click="saveBookingUnassigned">Unassign tables &amp; save</button>
          <button type="button" class="button button-light" @click="bookingDialogOpen = false">Cancel</button>
          <button type="button" class="button button-primary confirm-booking-button" :disabled="!bookingCanSave" @click="saveBooking">
            <i class="pi pi-check"></i>{{ bookingSelectedTableIds.length ? (bookingForm.editId ? 'Save changes' : 'Confirm & Save Booking') : 'Save unassigned booking' }}
          </button>
        </div>
      </footer>
    </section>
  </div>
</template>

<script setup>
import { computed, ref, toRefs, watch } from 'vue'
import BookingDatePicker from './BookingDatePicker.vue'
import FloorMapCanvas from './FloorMapCanvas.vue'
import ThemedSelect from './ThemedSelect.vue'
import { usePageScrollLock } from '../composables/usePageScrollLock.js'

const props = defineProps({
  model: { type: Object, required: true }
})
const {
  bookingDialogOpen,
  bookingDialogStep,
  bookingFloor,
  bookingFloorData,
  floors,
  allTables,
  bookingSelectedTableIds,
  bookingSelectedTables,
  bookingSelectedCapacity,
  bookingCapacityUnknown,
  bookingCurrentDateKey,
  bookingMinimumTime,
  bookingDateTimeIsFuture,
  bookingCanConfirm,
  bookingCanSave,
  bookingForm,
  roomPosition,
  reservationStatusOptions,
  setBookingStep,
  toggleBookingTable,
  tablePosition,
  saveBooking,
  saveBookingUnassigned,
  maxPartySize
} = toRefs(props.model)
const bookingFloorRooms = computed(() => {
  const configuredRooms = bookingFloorData.value?.rooms || []
  if (configuredRooms.some(room => room.tables?.length)) return configuredRooms

  const floor = floors.value.find(item => item.name === bookingFloor.value) || floors.value[0]
  const floorLabel = floor?.label || floor?.name
  const floorTables = allTables.value.filter(table => table.room === floorLabel)
  if (floorTables.length) {
    return [{ name: floorLabel, type: 'dining', tables: floorTables }]
  }
  if (allTables.value.length) {
    return [{ name: 'Available tables', type: 'dining', tables: allTables.value }]
  }
  return []
})
const durationOptions = [
  { label: '60 min', value: 60 },
  { label: '75 min', value: 75 },
  { label: '90 min', value: 90 },
  { label: '120 min', value: 120 },
  { label: '180 min', value: 180 }
]
const masterTableOptions = computed(() => bookingSelectedTables.value.map(table => ({
  label: `${table.label || table.id} · ${table.room}`,
  value: table.id
})))

function handleStepOneSubmit(event) {
  if (event.submitter?.value === 'save-unassigned') {
    saveBookingUnassigned.value()
    return
  }
  setBookingStep.value(2)
}

const dialogOffset = ref({ x: 0, y: 0 })
const dragState = ref(null)
const isMaximized = ref(false)
const selectedTablesDrawerOpen = ref(false)
const dialogPositionStyle = computed(() => ({
  transform: `translate(${dialogOffset.value.x}px, ${dialogOffset.value.y}px)`
}))

usePageScrollLock(bookingDialogOpen)

watch(bookingDialogOpen, isOpen => {
  if (isOpen) {
    dialogOffset.value = { x: 0, y: 0 }
    isMaximized.value = false
    selectedTablesDrawerOpen.value = false
  }
}, { flush: 'sync', immediate: true })

watch(bookingDialogStep, step => {
  if (step !== 2) selectedTablesDrawerOpen.value = false
})

function toggleDialogMaximize() {
  isMaximized.value = !isMaximized.value
  dialogOffset.value = { x: 0, y: 0 }
  dragState.value = null
}

function startDialogDrag(event) {
  if (isMaximized.value || event.button !== 0 || event.target.closest('button')) return

  const dialog = event.currentTarget.closest('.booking-window')
  if (!dialog) return

  event.preventDefault()
  event.currentTarget.setPointerCapture(event.pointerId)
  dragState.value = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: dialogOffset.value.x,
    offsetY: dialogOffset.value.y,
    rect: dialog.getBoundingClientRect()
  }
}

function moveDialog(event) {
  if (!dragState.value || dragState.value.pointerId !== event.pointerId) return

  const { rect, startX, startY, offsetX, offsetY } = dragState.value
  const minX = 80 - rect.right
  const maxX = window.innerWidth - 80 - rect.left
  const minY = -rect.top
  const maxY = window.innerHeight - 48 - rect.top
  dialogOffset.value = {
    x: Math.max(minX, Math.min(maxX, offsetX + event.clientX - startX)),
    y: Math.max(minY, Math.min(maxY, offsetY + event.clientY - startY))
  }
}

function stopDialogDrag(event) {
  if (!dragState.value || dragState.value.pointerId !== event.pointerId) return
  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
    event.currentTarget.releasePointerCapture(event.pointerId)
  }
  dragState.value = null
}
</script>
