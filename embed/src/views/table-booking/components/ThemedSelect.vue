<template>
  <div ref="root" class="booking-select" :class="{ 'select-open': isOpen, 'select-open-up': openUp, 'select-disabled': disabled }">
    <button
      :id="id"
      ref="trigger"
      type="button"
      class="booking-select-trigger"
      :disabled="disabled"
      :aria-label="ariaLabel"
      :aria-required="required || undefined"
      aria-haspopup="listbox"
      :aria-expanded="isOpen"
      :aria-controls="listboxId"
      @click="toggle"
      @keydown="onTriggerKeydown"
    >
      <span>{{ selectedOption?.label ?? placeholder }}</span>
      <i class="pi" :class="[triggerIcon, { 'select-chevron': triggerIcon === 'pi-chevron-down' }]" aria-hidden="true"></i>
    </button>
  </div>
  <Teleport to="body">
    <div v-if="isOpen" ref="menu" :id="listboxId" class="booking-select-menu" :class="[menuClass, { 'theme-dark': isDark }]" role="listbox" :aria-labelledby="id" :style="menuPosition">
      <button
        v-for="(option, index) in options"
        :key="`${index}-${String(option.value)}`"
        :ref="element => setOptionRef(element, index)"
        type="button"
        class="booking-select-option"
        :class="{ selected: option.value === modelValue }"
        role="option"
        :aria-selected="option.value === modelValue"
        :disabled="option.disabled"
        @click="selectOption(option)"
      >
        <span>{{ option.label }}</span>
        <i v-if="option.value === modelValue" class="pi pi-check" aria-hidden="true"></i>
      </button>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  options: { type: Array, required: true },
  disabled: { type: Boolean, default: false },
  required: { type: Boolean, default: false },
  ariaLabel: { type: String, default: undefined },
  placeholder: { type: String, default: 'Select an option' },
  menuClass: { type: String, default: '' },
  menuMaxHeight: { type: Number, default: 260 },
  triggerIcon: { type: String, default: 'pi-chevron-down' },
  focusSelectedOnOpen: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue'])
const root = ref(null)
const trigger = ref(null)
const menu = ref(null)
const optionRefs = ref([])
const isOpen = ref(false)
const openUp = ref(false)
const menuPosition = ref({})
const effectiveTheme = inject('tableBookingTheme', ref('light'))
const isDark = computed(() => effectiveTheme.value === 'dark')
const id = `booking-select-${Math.random().toString(36).slice(2)}`
const listboxId = `${id}-listbox`
const selectedOption = computed(() => props.options.find(option => option.value === props.modelValue))

function setOptionRef(element, index) {
  if (element) optionRefs.value[index] = element
}

function focusOption(index) {
  const enabledOptions = props.options
    .map((option, optionIndex) => ({ option, optionIndex }))
    .filter(({ option }) => !option.disabled)
  if (!enabledOptions.length) return
  const target = enabledOptions.find(({ optionIndex }) => optionIndex >= index) || enabledOptions[enabledOptions.length - 1]
  nextTick(() => optionRefs.value[target.optionIndex]?.focus())
}

function show(focusSelected = false) {
  if (props.disabled) return
  updatePosition()
  isOpen.value = true
  document.addEventListener('scroll', updatePosition, true)
  window.addEventListener('resize', updatePosition)
  if (focusSelected) {
    const selectedIndex = props.options.findIndex(option => option.value === props.modelValue)
    focusOption(selectedIndex < 0 ? 0 : selectedIndex)
  }
}

function toggle() {
  if (isOpen.value) {
    close()
    return
  }
  show(props.focusSelectedOnOpen)
}

function updatePosition() {
  const bounds = root.value.getBoundingClientRect()
  const viewportPadding = 12
  const width = Math.min(Math.max(bounds.width, 180), window.innerWidth - viewportPadding * 2)
  const left = Math.max(viewportPadding, Math.min(bounds.left, window.innerWidth - width - viewportPadding))
  const form = root.value.closest('.booking-step-one')
  const footer = form?.querySelector('.booking-dialog-footer')
  const body = form?.closest('.booking-dialog-body')
  const viewportBottom = window.innerHeight - viewportPadding
  const bottomBoundary = Math.min(viewportBottom, footer ? footer.getBoundingClientRect().top - viewportPadding : viewportBottom)
  const topBoundary = Math.max(viewportPadding, body ? body.getBoundingClientRect().top + viewportPadding : viewportPadding)
  const below = Math.max(0, bottomBoundary - bounds.bottom - 5)
  const above = Math.max(0, bounds.top - topBoundary - 5)
  const desiredHeight = Math.min(props.menuMaxHeight, props.options.length * 35 + 12)
  openUp.value = below < desiredHeight && above > below
  const availableHeight = openUp.value ? above : below
  menuPosition.value = {
    left: `${left}px`,
    width: `${width}px`,
    top: openUp.value ? 'auto' : `${bounds.bottom + 5}px`,
    bottom: openUp.value ? `${window.innerHeight - bounds.top + 5}px` : 'auto',
    maxHeight: `${Math.max(60, Math.min(props.menuMaxHeight, availableHeight))}px`
  }
}

function close() {
  isOpen.value = false
  document.removeEventListener('scroll', updatePosition, true)
  window.removeEventListener('resize', updatePosition)
}

function selectOption(option) {
  if (option.disabled) return
  emit('update:modelValue', option.value)
  close()
  trigger.value?.focus()
}

function onTriggerKeydown(event) {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    show(true)
  } else if (event.key === 'Escape') {
    close()
  }
}

function onDocumentPointerdown(event) {
  if (isOpen.value && !root.value?.contains(event.target) && !menu.value?.contains(event.target)) close()
}

function onDocumentKeydown(event) {
  if (!isOpen.value) return
  if (event.key === 'Tab') {
    close()
    return
  }
  if (event.target === trigger.value) return
  if (event.key === 'Escape') {
    close()
    trigger.value?.focus()
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    const currentIndex = optionRefs.value.indexOf(document.activeElement)
    const direction = event.key === 'ArrowDown' ? 1 : -1
    event.preventDefault()
    focusOption(Math.max(0, Math.min(props.options.length - 1, currentIndex + direction)))
  } else if (event.key === 'Home') {
    event.preventDefault()
    focusOption(0)
  } else if (event.key === 'End') {
    event.preventDefault()
    focusOption(props.options.length - 1)
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerdown)
  document.addEventListener('keydown', onDocumentKeydown)
})
onBeforeUnmount(() => {
  close()
  document.removeEventListener('pointerdown', onDocumentPointerdown)
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>
