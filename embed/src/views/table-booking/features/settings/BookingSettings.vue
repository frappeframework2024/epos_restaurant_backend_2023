<template>
  <div class="feature-view">
    <div class="page-heading"><div><p class="eyebrow">Restaurant operations</p><h1>Hours &amp; Settings</h1><p class="subheading">Configure booking availability, party sizes, and service hours.</p></div><button class="button button-primary" @click="saveSettings"><i class="pi pi-save"></i> Save settings</button></div>
    <div class="settings-grid">
      <section class="panel settings-panel">
        <div class="settings-heading"><span class="settings-icon"><i class="pi pi-clock"></i></span><div><h2>Opening hours</h2><p>Set the hours guests can make a reservation.</p></div></div>
        <div v-for="day in openingHours" :key="day.name" class="hours-row">
          <label class="day-toggle"><input v-model="day.open" type="checkbox"><span>{{ day.name }}</span></label>
          <template v-if="day.open"><input v-model="day.start" type="time"><span class="time-separator">to</span><input v-model="day.end" type="time"></template><span v-else class="closed-label">Closed</span>
        </div>
      </section>
      <section class="panel settings-panel">
        <div class="settings-heading"><span class="settings-icon"><i class="pi pi-sliders-h"></i></span><div><h2>Booking rules</h2><p>Set the default booking and seating behavior.</p></div></div>
        <label class="setting-field"><span>Default booking duration</span><ThemedSelect v-model="bookingDuration" :options="durationOptions" aria-label="Default booking duration" /></label>
        <label class="setting-field"><span>Time slot interval</span><ThemedSelect v-model="slotInterval" :options="intervalOptions" aria-label="Time slot interval" /></label>
        <label class="setting-field"><span>Maximum party size</span><input v-model.number="maxPartySize" type="number" min="1" max="30"></label>
        <label class="setting-check"><input v-model="allowOnlineBookings" type="checkbox"><span><strong>Accept online bookings</strong><small>Allow guests to reserve a table online.</small></span></label>
        <label class="setting-check"><input v-model="autoAssignTables" type="checkbox"><span><strong>Auto-assign tables</strong><small>Suggest the best-fit table for each party.</small></span></label>
      </section>
      <section class="panel settings-panel seating-panel">
        <div class="settings-heading"><span class="settings-icon"><i class="pi pi-th-large"></i></span><div><h2>Table groups</h2><p>Each table group has a separate live plan and designer layout.</p></div></div>
        <div v-for="floor in floors" :key="floor.name" class="floor-setting-row"><span><i class="pi pi-map"></i>{{ floor.label || floor.name }}</span><strong>{{ tableCountForFloor(floor) }} tables</strong><button class="text-button" @click="activeFloor = floor.name; activeView = 'design'">Edit plan</button></div>
        <div class="floor-setting-total"><span>Total capacity</span><strong>{{ totalCapacity }} guests</strong></div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { toRefs } from 'vue'
import ThemedSelect from '../../components/ThemedSelect.vue'

const props = defineProps({
  model: { type: Object, required: true }
})
const {
  openingHours,
  bookingDuration,
  slotInterval,
  maxPartySize,
  allowOnlineBookings,
  autoAssignTables,
  saveSettings,
  floors,
  activeFloor,
  activeView,
  totalCapacity,
  tableCountForFloor
} = toRefs(props.model)
const durationOptions = [
  { label: '60 minutes', value: 60 },
  { label: '75 minutes', value: 75 },
  { label: '90 minutes', value: 90 },
  { label: '120 minutes', value: 120 }
]
const intervalOptions = [
  { label: '15 minutes', value: 15 },
  { label: '30 minutes', value: 30 },
  { label: '60 minutes', value: 60 }
]
</script>
