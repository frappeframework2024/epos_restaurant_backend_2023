<template>
  <div ref="root" class="booking-date-picker" :class="{ 'date-picker-open': isOpen, 'date-picker-open-up': openUp }">
    <div class="booking-date-input-wrap">
      <input
        ref="trigger"
        type="text"
        :required="required"
        :autofocus="autofocus"
        :value="formattedDate"
        :aria-label="ariaLabel"
        aria-readonly="true"
        aria-haspopup="dialog"
        :aria-expanded="isOpen"
        :aria-controls="calendarId"
        placeholder="Select a date"
        inputmode="none"
        @click="toggle"
        @keydown="onTriggerKeydown"
        @beforeinput.prevent
        @paste.prevent
      >
      <button type="button" class="booking-date-toggle" :aria-label="isOpen ? 'Close calendar' : 'Open calendar'" @click="toggle">
        <i class="pi pi-calendar" aria-hidden="true"></i>
      </button>
    </div>
  </div>
  <Teleport to="body">
    <section v-if="isOpen" ref="calendar" :id="calendarId" class="booking-calendar" :class="[calendarClass, { 'theme-dark': isDark }]" role="dialog" :aria-label="`Choose date, ${monthHeading}`" :style="calendarPosition">
      <header class="booking-calendar-header">
        <button type="button" aria-label="Previous month" :disabled="isPreviousMonthUnavailable" @click="changeMonth(-1)"><i class="pi pi-angle-left"></i></button>
        <strong>{{ monthHeading }}</strong>
        <button type="button" aria-label="Next month" @click="changeMonth(1)"><i class="pi pi-angle-right"></i></button>
      </header>
      <div class="booking-calendar-weekdays" aria-hidden="true">
        <span v-for="weekday in weekdays" :key="weekday">{{ weekday }}</span>
      </div>
      <div class="booking-calendar-days" role="grid" :aria-label="monthHeading">
        <button
          v-for="day in calendarDays"
          :key="day.key"
          :ref="element => setDayRef(element, day.key)"
          type="button"
          role="gridcell"
          class="booking-calendar-day"
          :class="{ 'outside-month': !day.inMonth, selected: day.key === modelValue, today: day.key === todayKey }"
          :disabled="isBeforeMinimumDate(day.key)"
          :aria-label="day.date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })"
          :aria-selected="day.key === modelValue"
          :tabindex="day.key === focusedDate ? 0 : -1"
          @click="selectDate(day)"
          @keydown="onDayKeydown($event, day)"
        >{{ day.date.getDate() }}</button>
      </div>
    </section>
  </Teleport>
</template>

<script setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  ariaLabel: { type: String, default: 'Choose date' },
  required: { type: Boolean, default: false },
  autofocus: { type: Boolean, default: false },
  calendarClass: { type: String, default: '' },
  minDate: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue'])
const root = ref(null)
const trigger = ref(null)
const calendar = ref(null)
const isOpen = ref(false)
const openUp = ref(false)
const calendarPosition = ref({})
const dayRefs = ref({})
const effectiveTheme = inject('tableBookingTheme', ref('light'))
const isDark = computed(() => effectiveTheme.value === 'dark')
const minimumDate = computed(() => props.minDate)
const todayKey = dateKey(new Date())
const initialDate = dateFromValue(props.modelValue)
const viewMonth = ref(initialDate && !isBeforeMinimumDate(dateKey(initialDate)) ? initialDate : dateFromValue(minimumDate.value) || new Date())
const focusedDate = ref(props.modelValue && !isBeforeMinimumDate(props.modelValue) ? props.modelValue : minimumDate.value || todayKey)
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const calendarId = `booking-calendar-${Math.random().toString(36).slice(2)}`
const isPreviousMonthUnavailable = computed(() => {
  if (!minimumDate.value) return false
  const firstDayOfViewMonth = new Date(viewMonth.value.getFullYear(), viewMonth.value.getMonth(), 1)
  const firstDayOfMinimumMonth = new Date(`${minimumDate.value}T00:00:00`)
  return firstDayOfViewMonth <= new Date(firstDayOfMinimumMonth.getFullYear(), firstDayOfMinimumMonth.getMonth(), 1)
})
const monthHeading = computed(() => viewMonth.value.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))
const formattedDate = computed(() => {
  const date = dateFromValue(props.modelValue)
  return date ? date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : ''
})
const calendarDays = computed(() => {
  const year = viewMonth.value.getFullYear()
  const month = viewMonth.value.getMonth()
  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const count = Math.ceil((firstWeekday + daysInMonth) / 7) * 7
  const start = new Date(year, month, 1 - firstWeekday)
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    return { date, key: dateKey(date), inMonth: date.getMonth() === month }
  })
})

function dateFromValue(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

function dateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function isBeforeMinimumDate(key) {
  return Boolean(minimumDate.value && key < minimumDate.value)
}

function setDayRef(element, key) {
  if (element) dayRefs.value[key] = element
}

function show() {
  const selectedDate = dateFromValue(props.modelValue)
  const selectedIsAllowed = selectedDate && !isBeforeMinimumDate(dateKey(selectedDate))
  viewMonth.value = selectedIsAllowed ? selectedDate : dateFromValue(minimumDate.value) || new Date()
  updatePosition()
  isOpen.value = true
  document.addEventListener('scroll', updatePosition, true)
  window.addEventListener('resize', updatePosition)
  focusedDate.value = selectedIsAllowed ? props.modelValue : minimumDate.value || todayKey
  focusDate(focusedDate.value)
}

function toggle() {
  if (isOpen.value) close()
  else show()
}

function changeMonth(offset) {
  if (offset < 0 && isPreviousMonthUnavailable.value) return
  viewMonth.value = new Date(viewMonth.value.getFullYear(), viewMonth.value.getMonth() + offset, 1)
  focusedDate.value = isBeforeMinimumDate(dateKey(viewMonth.value)) ? minimumDate.value : dateKey(viewMonth.value)
  nextTick(updatePosition)
}

function selectDate(day) {
  if (isBeforeMinimumDate(day.key)) return
  emit('update:modelValue', day.key)
  close()
  trigger.value?.focus()
}

function updatePosition() {
  const bounds = root.value.getBoundingClientRect()
  const viewportPadding = 12
  const width = Math.min(300, window.innerWidth - viewportPadding * 2)
  const left = Math.max(viewportPadding, Math.min(bounds.left, window.innerWidth - width - viewportPadding))
  const below = window.innerHeight - bounds.bottom - viewportPadding
  const above = bounds.top - viewportPadding
  const desiredHeight = Math.min(310, calendarDays.value.length * 31 + 74)
  openUp.value = below < desiredHeight && above > below
  const availableHeight = openUp.value ? above : below
  calendarPosition.value = {
    left: `${left}px`,
    width: `${width}px`,
    top: openUp.value ? 'auto' : `${bounds.bottom + 7}px`,
    bottom: openUp.value ? `${window.innerHeight - bounds.top + 7}px` : 'auto',
    maxHeight: `${Math.max(160, Math.min(310, availableHeight))}px`
  }
}

function close() {
  isOpen.value = false
  document.removeEventListener('scroll', updatePosition, true)
  window.removeEventListener('resize', updatePosition)
}

function focusDate(key) {
  nextTick(() => dayRefs.value[key]?.focus())
}

function onTriggerKeydown(event) {
  if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    if (!isOpen.value) show()
  } else if (event.key === 'Escape') {
    close()
  }
}

function onDayKeydown(event, day) {
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]
  if (offset) {
    event.preventDefault()
    let target = new Date(day.date.getFullYear(), day.date.getMonth(), day.date.getDate() + offset)
    if (isBeforeMinimumDate(dateKey(target))) target = dateFromValue(minimumDate.value)
    const key = dateKey(target)
    if (target.getMonth() !== viewMonth.value.getMonth()) viewMonth.value = target
    focusedDate.value = key
    focusDate(key)
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    selectDate(day)
  } else if (event.key === 'Escape') {
    close()
    trigger.value?.focus()
  } else if (event.key === 'Tab') {
    close()
  }
}

function onDocumentPointerdown(event) {
  if (isOpen.value && !root.value?.contains(event.target) && !calendar.value?.contains(event.target)) close()
}

watch(() => props.modelValue, value => {
  const date = dateFromValue(value)
  if (date && isOpen.value) viewMonth.value = date
})

onMounted(() => document.addEventListener('pointerdown', onDocumentPointerdown))
onBeforeUnmount(() => {
  close()
  document.removeEventListener('pointerdown', onDocumentPointerdown)
})
</script>
