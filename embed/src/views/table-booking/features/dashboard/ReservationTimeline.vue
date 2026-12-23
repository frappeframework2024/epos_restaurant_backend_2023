<template>
  <section class="reservation-timeline" aria-label="Reservation activity history">
    <header class="reservation-timeline-heading">
      <div>
        <h3>Activity history</h3>
        <p>Reservation changes and comments</p>
      </div>
      <button class="icon-button" type="button" aria-label="Refresh reservation history" :disabled="loading" @click="loadHistory">
        <i :class="loading ? 'pi pi-spin pi-spinner' : 'pi pi-refresh'" aria-hidden="true"></i>
      </button>
    </header>

    <p v-if="loading && !events.length" class="reservation-timeline-message" role="status">Loading reservation history…</p>
    <div v-else-if="error" class="reservation-timeline-message reservation-timeline-error" role="alert">
      <span>{{ error }}</span>
      <button class="text-button" type="button" @click="loadHistory">Retry</button>
    </div>
    <p v-else-if="!visibleEvents.length" class="reservation-timeline-message">No important activity recorded yet.</p>
    <ol v-else class="reservation-timeline-list">
      <li v-for="event in visibleEvents" :key="event.name" class="reservation-timeline-item" :class="`is-${event.kind}`">
        <span class="reservation-timeline-marker" aria-hidden="true"><i :class="eventIcon(event.kind)"></i></span>
        <article class="reservation-timeline-event">
          <header>
            <strong>{{ event.title }}</strong>
            <time :datetime="event.timestamp">{{ formatTimestamp(event.timestamp) }}</time>
          </header>
          <p class="reservation-timeline-actor">By {{ event.actor }}</p>
          <dl v-if="event.changes?.length" class="reservation-timeline-changes">
            <div v-for="(change, index) in event.changes" :key="`${change.fieldname}-${index}`">
              <dt>{{ change.label }}</dt>
              <dd><span>{{ change.old_value }}</span><i class="pi pi-arrow-right" aria-hidden="true"></i><span>{{ change.new_value }}</span></dd>
            </div>
          </dl>
          <p v-if="event.content" class="reservation-timeline-comment">{{ event.content }}</p>
        </article>
      </li>
    </ol>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { getApi } from '@/plugin'

const importantFields = new Set([
  'reservation_status',
  'status',
  'reservation_date',
  'arrival_date',
  'arrival_time',
  'total_guest',
  'tables',
  'table_id',
  'table_number',
  'guest_name',
  'custom_guest_name',
  'phone_number',
  'guest_phone_number'
])
const reservationStatusFields = new Set(['reservation_status', 'status'])

const props = defineProps({
  reservationId: { type: String, required: true },
  property: { type: String, required: true }
})

const events = ref([])
const visibleEvents = computed(() => events.value.flatMap((event) => {
  if (event.kind === 'created') return [event]
  if (event.kind === 'comment') return String(event.content || '').trim() ? [event] : []
  if (event.kind !== 'updated') return []

  const importantChanges = (event.changes || []).filter((change) => importantFields.has(change.fieldname))
  const hasReservationStatus = importantChanges.some((change) => change.fieldname === 'reservation_status')
  const changes = importantChanges.filter((change) => (
    !(hasReservationStatus && change.fieldname === 'status')
  ))
  if (!changes.length) return []

  return [{
    ...event,
    title: changes.some((change) => reservationStatusFields.has(change.fieldname))
      ? 'Reservation status changed'
      : event.title,
    changes
  }]
}))
const loading = ref(false)
const error = ref('')
let requestId = 0

async function loadHistory() {
  const currentRequestId = ++requestId
  events.value = []
  error.value = ''
  if (!props.reservationId || !props.property) {
    loading.value = false
    error.value = 'Select a business branch to view reservation history.'
    return
  }

  loading.value = true
  try {
    const response = await getApi('pos_reservation.get_reservation_audit_trail', {
      reservation_id: props.reservationId,
      property: props.property
    })
    if (currentRequestId !== requestId) return
    const result = response?.message ?? response
    if (!Array.isArray(result?.events)) throw new Error('The server returned an invalid reservation history.')
    events.value = result.events
  } catch (loadError) {
    if (currentRequestId !== requestId) return
    console.error('Unable to load reservation audit history:', loadError)
    error.value = loadError?.message || 'Unable to load reservation history.'
  } finally {
    if (currentRequestId === requestId) loading.value = false
  }
}

function eventIcon(kind) {
  return {
    created: 'pi pi-plus',
    updated: 'pi pi-pencil',
    comment: 'pi pi-comment'
  }[kind] || 'pi pi-history'
}

function formatTimestamp(timestamp) {
  const dateValue = String(timestamp || '')
    .replace(' ', 'T')
    .replace(/(\.\d{3})\d+$/, '$1')
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return timestamp || ''
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(date)
}

watch(
  [() => props.reservationId, () => props.property],
  loadHistory,
  { immediate: true }
)

onBeforeUnmount(() => {
  requestId += 1
})
</script>
