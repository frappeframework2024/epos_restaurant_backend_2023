<template>
  <div
    class="floor-map"
    :style="floorMapStyle"
    :class="[
      { 'single-floor-zone': rooms.length === 1 },
      { 'booking-floor-map': mode === 'booking' }
    ]"
    @click.self="activeWorkflowTableId = ''"
  >
    <section
      v-for="room in rooms"
      :key="room.name"
      class="room-map"
      :class="{ 'room-map-tooltip-open': room.tables.some(table => table.id === hoveredTableId || table.id === activeWorkflowTableId) }"
      :style="rooms.length === 1 ? roomLayoutStyle(room) : undefined"
      @mouseleave="clearHoveredTable"
      @click.self="activeWorkflowTableId = ''"
      @keydown.esc.prevent.stop="activeWorkflowTableId = ''"
    >
      <div class="room-label">
        <strong>{{ room.name }}</strong>
        <span v-if="mode === 'live'">· {{ room.type }}</span>
      </div>
      <svg
        v-if="mergedLinesByRoom[room.name]?.length"
        class="floor-merge-connectors"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <line
          v-for="line in mergedLinesByRoom[room.name]"
          :key="line.key"
          :x1="line.x1"
          :y1="line.y1"
          :x2="line.x2"
          :y2="line.y2"
        />
      </svg>
      <template v-for="table in room.tables" :key="table.id">
        <button
          type="button"
          class="floor-table"
          :class="[
            table.shape,
            `table-${String(table.status || '').toLowerCase()}`,
            {
              'table-selected': selectedTableIds.includes(table.id),
              'floor-table-colored': !!table.statusBackground && !selectedTableIds.includes(table.id),
              'booking-master-table': mode === 'booking' && masterTableId === table.id,
              'booking-child-table': mode === 'booking' && selectedTableIds.includes(table.id) && masterTableId !== table.id
            }
          ]"
          :style="[
            tablePosition(table),
            table.statusBackground && !selectedTableIds.includes(table.id)
              ? { backgroundColor: table.statusBackground, borderColor: table.statusBackground, color: '#fff' }
              : null
          ]"
          :disabled="mode === 'booking' && table.status !== 'Available' && !selectedTableIds.includes(table.id)"
          :aria-pressed="selectedTableIds.includes(table.id)"
          :aria-haspopup="mode === 'live' && (table.masterReservation || hasTableDetails(table)) ? 'dialog' : undefined"
          :aria-expanded="mode === 'live' && hasTableDetails(table)
            ? hoveredTableId === table.id
            : mode === 'live' && table.masterReservation ? activeWorkflowTableId === table.id : undefined"
          :aria-controls="mode === 'live' && hoveredTableId === table.id && hasTableDetails(table)
            ? tooltipId(table.id)
            : mode === 'live' && table.masterReservation ? workflowMenuId(table.id) : undefined"
          :aria-describedby="hoveredTableId === table.id ? tooltipId(table.id) : undefined"
          @mouseenter="showTableTooltip(table, $event)"
          @focus="showTableTooltip(table, $event)"
          @blur="clearHoveredTable"
          @click="handleTableClick(table)"
        >
          <strong>{{ table.label || table.id }}</strong>
          <span>{{ table.capacity == null ? '—' : `${table.capacity}p` }}</span>
          <small
            v-if="mode === 'live' && table.masterReservation"
            class="floor-table-booking-summary"
          >
            <span>{{ table.masterReservation.guest }}</span>
            <span>{{ timeSlot(table.masterReservation) }}</span>
          </small>
          <small
            v-else-if="mode === 'live' && table.masterSale"
            class="floor-table-booking-summary"
          >
            <span>{{ table.masterSale.customerName }}</span>
            <span>{{ table.masterSale.time || 'Occupied' }}</span>
          </small>
          <span
            v-if="mode === 'live' && table.masterReservation"
            class="floor-table-reservation-badge"
            :style="reservationStatusStyle(table.masterReservation.status)"
          >{{ table.masterReservation.status }}</span>
          <small v-else>{{ mode === 'booking'
            ? masterTableId === table.id ? 'Master' : selectedTableIds.includes(table.id) ? 'Selected' : table.status
            : selectedTableIds.includes(table.id) ? 'Selected' : table.status }}</small>
        </button>
        <div
          v-if="mode === 'live' && hoveredTableId === table.id && hasTableDetails(table)"
          :id="tooltipId(table.id)"
          class="floor-table-tooltip"
          role="dialog"
          aria-label="Table sale and booking details"
          :style="hoverTooltipPosition"
        >
          <article
            v-for="sale in (table.status === 'Occupied' && table.occupiedSales?.length ? table.occupiedSales : table.sales)"
            :key="`sale-${sale.id}`"
            class="floor-table-tooltip-entry"
          >
            <header
              :style="{ backgroundColor: table.status === 'Occupied' ? table.statusBackground || sale.saleStatusBackground || '#64748b' : sale.saleStatusBackground || table.statusBackground || '#64748b' }"
            >
              <strong>{{ sale.customerName || 'Guest' }} · {{ sale.guestCover }} pax</strong>
              <span>{{ sale.saleStatus }}</span>
            </header>
            <div class="floor-table-tooltip-details">
              <div><strong>Sale #:</strong><span>{{ sale.id }}</span></div>
              <div><strong>Customer:</strong><span>{{ sale.customerName || 'Guest' }}</span></div>
              <div><strong>Phone:</strong><span>{{ sale.phone || '-' }}</span></div>
              <div><strong>Sale Status:</strong><span>{{ sale.saleStatus }}</span></div>
              <div><strong>Actual arrival:</strong><time :datetime="sale.createdAt">{{ formatSaleArrivalDateTime(sale.createdAt) }}</time></div>
              <div><strong>Occupied for:</strong><span>{{ formatSaleOccupiedDuration(sale.createdAt, currentTime) }}</span></div>
              <div><strong>Guest Cover:</strong><span>{{ sale.guestCover }}</span></div>
              <div v-if="sale.billNumber"><strong>Bill #:</strong><span>{{ sale.billNumber }}</span></div>
              <button
                type="button"
                class="floor-table-tooltip-sale-action"
                :aria-label="`View sale receipt for ${sale.id}`"
                @click.stop="emit('view-sale-receipt', sale)"
              >
                View sale receipt <i class="pi pi-arrow-up-right" aria-hidden="true"></i>
              </button>
            </div>
          </article>
          <article
            v-for="booking in table.reservations"
            :key="`booking-${booking.id}`"
            class="floor-table-tooltip-entry"
          >
            <header class="floor-table-tooltip-booking-header">
              <strong>{{ booking.guest || 'Guest' }} · {{ booking.party || 0 }} pax</strong>
              <span>{{ timeSlot(booking) }}</span>
            </header>
            <div class="floor-table-tooltip-details">
              <div><strong>Booking #:</strong><span>{{ booking.reference || booking.id || '-' }}</span></div>
              <div><strong>Guest Name:</strong><span>{{ booking.guest || 'Guest' }}</span></div>
              <div><strong>Phone:</strong><span>{{ booking.phone || '-' }}</span></div>
              <div><strong>Arrival Time:</strong><span>{{ booking.time || '-' }}</span></div>
              <div><strong>Check Out Time:</strong><span>{{ booking.endTime || '-' }}</span></div>
              <div><strong>Adult:</strong><span>{{ booking.adult ?? 0 }}</span></div>
              <div><strong>Child:</strong><span>{{ booking.child ?? 0 }}</span></div>
              <div><strong>Elderly:</strong><span>{{ booking.elderly ?? 0 }}</span></div>
              <div><strong>Total Pax:</strong><span>{{ booking.party ?? 0 }}</span></div>
              <div><strong>Special Request:</strong><span>{{ booking.specialRequests || '-' }}</span></div>
            </div>
          </article>
        </div>
        <div
          v-if="mode === 'live' && activeWorkflowTableId === table.id && table.masterReservation"
          :id="workflowMenuId(table.id)"
          class="floor-table-status-menu"
          role="dialog"
          aria-label="Update reservation status"
          :style="tooltipPosition(table)"
          @keydown.esc.prevent.stop="activeWorkflowTableId = ''"
        >
          <header class="floor-table-status-menu-header">
            <div>
              <strong>Booking status</strong>
              <small>{{ table.masterReservation.guest || 'Guest' }} · {{ table.masterReservation.reference || table.masterReservation.id }}</small>
            </div>
            <div class="floor-table-status-menu-actions">
              <button
                type="button"
                class="floor-table-status-menu-edit"
                :aria-label="`Edit booking ${table.masterReservation.reference || table.masterReservation.id}`"
                title="Edit this booking"
                @click.stop="editBooking(table.masterReservation)"
              ><i class="pi pi-pencil" aria-hidden="true"></i></button>
              <button
                type="button"
                class="floor-table-status-menu-close"
                aria-label="Close booking status menu"
                @click.stop="activeWorkflowTableId = ''"
              ><i class="pi pi-times" aria-hidden="true"></i></button>
            </div>
          </header>
          <div class="floor-table-status-options" role="none">
            <button
              v-for="status in workflowStatusOptions"
              :key="status.value"
              type="button"
              class="floor-table-status-option"
              :class="{ 'is-current': status.value === table.masterReservation.status }"
              :aria-current="status.value === table.masterReservation.status ? 'true' : undefined"
              @click.stop="selectReservationStatus(table.masterReservation, status)"
            >
              <i
                class="floor-table-status-option-dot"
                :style="{ backgroundColor: reservationStatusStyle(status.value).backgroundColor || '#94a3b8' }"
                aria-hidden="true"
              ></i>
              <span>{{ status.label }}</span>
              <i v-if="status.value === table.masterReservation.status" class="pi pi-check floor-table-status-option-check" aria-hidden="true"></i>
            </button>
          </div>
        </div>
      </template>
    </section>
    <Teleport to="body">
      <div
        v-if="pendingWorkflowChange"
        class="floor-table-workflow-confirm-backdrop"
        @click.self="closeWorkflowConfirmation"
        @keydown.esc.prevent.stop="closeWorkflowConfirmation"
      >
        <section
          class="floor-table-workflow-confirm"
          :class="{ 'is-destructive': pendingWorkflowChange.requiresReason }"
          role="dialog"
          aria-modal="true"
          aria-labelledby="floor-table-workflow-confirm-title"
        >
          <header class="floor-table-workflow-confirm-header">
            <span class="floor-table-workflow-confirm-icon">
              <i
                :class="pendingWorkflowChange.requiresReason ? 'pi pi-exclamation-triangle' : 'pi pi-question-circle'"
                aria-hidden="true"
              ></i>
            </span>
            <button type="button" aria-label="Close confirmation" @click="closeWorkflowConfirmation">
              <i class="pi pi-times" aria-hidden="true"></i>
            </button>
          </header>
          <form @submit.prevent="confirmWorkflowChange">
            <div class="floor-table-workflow-confirm-copy">
              <h2 id="floor-table-workflow-confirm-title">{{ workflowConfirmationTitle }}</h2>
              <p>
                {{ pendingWorkflowChange.booking.guest || 'This guest' }}
                · {{ pendingWorkflowChange.booking.reference || pendingWorkflowChange.booking.id }}
                will be marked as <strong>{{ pendingWorkflowChange.label }}</strong>.
              </p>
            </div>
            <div v-if="pendingWorkflowChange.updateSchedule" class="workflow-schedule-fields">
              <label class="workflow-schedule-field">
                <span>Reservation date <b>Required</b></span>
                <BookingDatePicker
                  v-model="workflowDate"
                  aria-label="Reservation date"
                  required
                  autofocus
                  calendar-class="workflow-booking-calendar"
                />
              </label>
              <div class="workflow-schedule-field">
                <span>Arrival time <b>Required</b></span>
                <ThemedSelect
                  v-model="workflowTime"
                  :options="workflowTimeOptions"
                  aria-label="Arrival time"
                  placeholder="Select arrival time"
                  menu-class="workflow-time-menu"
                  :menu-max-height="240"
                  trigger-icon="pi-clock"
                  focus-selected-on-open
                  required
                />
              </div>
              <small>Checkout time will keep the current booking duration.</small>
            </div>
            <label v-if="pendingWorkflowChange.requiresReason" for="floor-table-workflow-reason">Reason <span>Required</span></label>
            <textarea
              v-if="pendingWorkflowChange.requiresReason"
              id="floor-table-workflow-reason"
              v-model="workflowReason"
              rows="4"
              maxlength="140"
              required
              autofocus
              placeholder="Enter the reason for this status change"
            ></textarea>
            <small v-if="pendingWorkflowChange.requiresReason" class="floor-table-workflow-reason-hint">A reason is required (up to 140 characters).</small>
            <footer>
              <button type="button" class="workflow-confirm-cancel" @click="closeWorkflowConfirmation">Keep booking</button>
              <button
                type="submit"
                class="workflow-confirm-submit"
                :disabled="!workflowCanSubmit"
                :autofocus="!pendingWorkflowChange.requiresReason && !pendingWorkflowChange.updateSchedule"
              >
                Confirm {{ pendingWorkflowChange.label }}
              </button>
            </footer>
          </form>
        </section>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import BookingDatePicker from './BookingDatePicker.vue'
import ThemedSelect from './ThemedSelect.vue'
import { floorMapCanvasStyle, floorMapRoomStyle } from '../features/floor-plan/floorMapLayout.js'
import { formatSaleArrivalDateTime, formatSaleOccupiedDuration } from '../composables/saleArrival.js'

const props = defineProps({
  rooms: { type: Array, required: true },
  selectedTableIds: { type: Array, required: true },
  mergedGroups: { type: Array, default: () => [] },
  roomPosition: { type: Function, required: true },
  tablePosition: { type: Function, required: true },
  workflowStatusOptions: { type: Array, default: () => [] },
  reservationStatusStyle: { type: Function, default: () => ({}) },
  mode: { type: String, default: 'live' },
  masterTableId: { type: String, default: '' }
})

const emit = defineEmits(['table-select', 'change-reservation-status', 'edit-booking', 'view-sale-receipt'])

const hoveredTableId = ref('')
const hoveredTableElement = ref(null)
const hoverTooltipPosition = ref({ visibility: 'hidden' })
const currentTime = ref(Date.now())
const activeWorkflowTableId = ref('')
const pendingWorkflowChange = ref(null)
const workflowReason = ref('')
const workflowDate = ref('')
const workflowTime = ref('')
let currentTimeTimer
const workflowTimeOptions = computed(() => {
  const times = new Set(Array.from({ length: 96 }, (_, index) => {
    const minutes = index * 15
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  }))
  if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(workflowTime.value)) times.add(workflowTime.value)
  return [...times].sort().map(value => ({
    value,
    label: formatWorkflowTime(value)
  }))
})
const workflowCanSubmit = computed(() => {
  const change = pendingWorkflowChange.value
  if (!change) return false
  if (change.requiresReason && !workflowReason.value.trim()) return false
  if (change.updateSchedule && (!workflowDate.value || !workflowTime.value)) return false
  return true
})
const floorMapStyle = computed(() => {
  if (props.mode !== 'live' && props.mode !== 'booking') return undefined
  return floorMapCanvasStyle(props.rooms, props.roomPosition)
})
const workflowConfirmationTitle = computed(() => ({
  Cancelled: 'Cancel this booking?',
  'No Show': 'Mark as no show?',
  Void: 'Void this booking?',
  Pending: 'Move booking to Pending?',
  Reserved: 'Mark this booking as Reserved?',
  Confirmed: 'Confirm this booking?'
}[pendingWorkflowChange.value?.label] || 'Confirm status change'))
const mergedLinesByRoom = computed(() => Object.fromEntries(props.rooms.map(room => {
  const roomStyle = props.roomPosition(room)
  const roomWidth = 1024 * (Number.parseFloat(roomStyle.width) || 100) / 100
  const roomHeight = 768 * (Number.parseFloat(roomStyle.height) || 100) / 100
  const tablesById = new Map(room.tables.map(table => [table.id, table]))
  const lines = props.mergedGroups.flatMap((group, groupIndex) => {
    const tableIds = [...new Set(group.tableIds || [])].filter(id => tablesById.has(id))
    if (tableIds.length < 2) return []

    const masterId = tableIds.includes(group.masterTable) ? group.masterTable : tableIds[0]
    const master = tableCenter(tablesById.get(masterId), roomWidth, roomHeight)
    return tableIds.filter(id => id !== masterId).map((id, tableIndex) => {
      const child = tableCenter(tablesById.get(id), roomWidth, roomHeight)
      return {
        key: `${groupIndex}:${tableIndex}`,
        x1: master.x,
        y1: master.y,
        x2: child.x,
        y2: child.y
      }
    })
  })
  return [room.name, lines]
})))

onMounted(() => {
  window.addEventListener('resize', updateHoverTooltipPosition)
  document.addEventListener('scroll', updateHoverTooltipPosition, true)
  currentTimeTimer = window.setInterval(() => {
    currentTime.value = Date.now()
  }, 15_000)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', updateHoverTooltipPosition)
  document.removeEventListener('scroll', updateHoverTooltipPosition, true)
  window.clearInterval(currentTimeTimer)
})

function tableCenter(table, roomWidth, roomHeight) {
  const width = Number(table.width) || (table.shape === 'round' ? 68 : table.shape === 'rectangle' ? 100 : 67)
  const height = Number(table.height) || (table.shape === 'round' ? 68 : 58)
  return {
    x: Number(table.x || 0) + width / roomWidth * 50,
    y: Number(table.y || 0) + height / roomHeight * 50
  }
}

function roomLayoutStyle(room) {
  if (props.mode !== 'live' && props.mode !== 'booking') return props.roomPosition(room)
  return {
    ...floorMapRoomStyle(room, props.rooms, props.roomPosition),
    backgroundColor: room.background || '#f8fafc'
  }
}

function hasTableDetails(table) {
  return Boolean(table.reservations?.length || table.sales?.length)
}

function showTableTooltip(table, event) {
  if (!hasTableDetails(table)) {
    clearHoveredTable()
    return
  }
  hoveredTableId.value = table.id
  hoveredTableElement.value = event.currentTarget
  hoverTooltipPosition.value = { visibility: 'hidden' }
  nextTick(updateHoverTooltipPosition)
}

function updateHoverTooltipPosition() {
  const anchor = hoveredTableElement.value
  const tooltip = hoveredTableId.value
    ? document.getElementById(tooltipId(hoveredTableId.value))
    : null
  if (!anchor || !tooltip) return

  const bounds = anchor.getBoundingClientRect()
  const margin = 12
  const gap = 10
  const width = tooltip.offsetWidth
  const height = tooltip.offsetHeight
  const spaceRight = window.innerWidth - bounds.right - margin
  const spaceLeft = bounds.left - margin
  let left = spaceRight >= width + gap || spaceRight >= spaceLeft
    ? bounds.right + gap
    : bounds.left - width - gap
  left = Math.max(margin, Math.min(left, window.innerWidth - width - margin))
  const top = Math.max(margin, Math.min(bounds.top, window.innerHeight - height - margin))

  hoverTooltipPosition.value = {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`
  }
}

function clearHoveredTable() {
  hoveredTableId.value = ''
  hoveredTableElement.value = null
  hoverTooltipPosition.value = { visibility: 'hidden' }
}

function handleTableClick(table) {
  if (props.mode === 'live' && table.masterReservation) {
    activeWorkflowTableId.value = activeWorkflowTableId.value === table.id ? '' : table.id
    clearHoveredTable()
    return
  }
  activeWorkflowTableId.value = ''
  clearHoveredTable()
  emit('table-select', table)
}

function editBooking(booking) {
  activeWorkflowTableId.value = ''
  emit('edit-booking', booking)
}

function selectReservationStatus(booking, status) {
  activeWorkflowTableId.value = ''
  const requiresReason = ['Cancelled', 'No Show', 'Void'].includes(status.label)
  pendingWorkflowChange.value = {
    booking,
    value: status.value,
    label: status.label,
    requiresReason,
    updateSchedule: status.label === 'Confirmed'
  }
  workflowReason.value = ''
  workflowDate.value = String(booking.date || '').slice(0, 10)
  workflowTime.value = String(booking.time || '').slice(0, 5)
}

function closeWorkflowConfirmation() {
  pendingWorkflowChange.value = null
  workflowReason.value = ''
  workflowDate.value = ''
  workflowTime.value = ''
}

function confirmWorkflowChange() {
  const reason = workflowReason.value.trim()
  const change = pendingWorkflowChange.value
  if (!change || !workflowCanSubmit.value) return
  const schedule = change.updateSchedule
    ? { date: workflowDate.value, time: workflowTime.value }
    : undefined
  closeWorkflowConfirmation()
  emit('change-reservation-status', change.booking, change.value, reason, schedule)
}

function tooltipId(tableId) {
  return `floor-table-tooltip-${String(tableId).replace(/[^a-zA-Z0-9_-]/g, '-')}`
}

function workflowMenuId(tableId) {
  return `floor-table-status-menu-${String(tableId).replace(/[^a-zA-Z0-9_-]/g, '-')}`
}

function timeSlot(booking) {
  return [booking.time, booking.endTime].filter(Boolean).join(' - ') || 'Time not set'
}

function formatWorkflowTime(value) {
  const [hours, minutes] = value.split(':').map(Number)
  const period = hours >= 12 ? 'PM' : 'AM'
  const displayHours = hours % 12 || 12
  return `${String(displayHours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${period}`
}

function tooltipPosition(table) {
  const width = Number(table.width) || (table.shape === 'round' ? 68 : table.shape === 'rectangle' ? 100 : 67)
  const left = Number(table.x) || 0
  const placeRight = left < 60
  return {
    left: `${left}%`,
    top: `${Number(table.y) || 0}%`,
    transform: placeRight
      ? `translate(${width + 10}px, 0)`
      : `translate(calc(-100% - ${width + 10}px), 0)`
  }
}
</script>
