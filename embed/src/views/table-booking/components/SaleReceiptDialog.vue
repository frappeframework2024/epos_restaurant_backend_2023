<template>
  <div
    v-if="saleId"
    class="booking-detail-backdrop booking-sale-receipt-backdrop"
    :class="{ 'dialog-maximized': dialogMaximized }"
    @click.self="close"
  >
    <section
      ref="dialogElement"
      class="booking-detail-modal booking-sale-receipt-modal booking-window"
      :class="{ maximized: dialogMaximized }"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-sale-receipt-title"
      tabindex="-1"
      :style="dialogPositionStyle"
      @keydown.esc.stop.prevent="close"
    >
      <header
        class="booking-sale-receipt-header booking-window-header"
        :class="{ dragging: dialogDragState, maximized: dialogMaximized }"
        @pointerdown="startDialogDrag"
        @pointermove="moveDialog"
        @pointerup="stopDialogDrag"
        @pointercancel="stopDialogDrag"
      >
        <div>
          <h2 id="booking-sale-receipt-title">Sale receipt</h2>
          <p>Invoice paper preview · {{ saleId }}</p>
        </div>
        <div class="window-actions">
          <button
            type="button"
            class="window-action"
            :aria-label="dialogMaximized ? 'Restore sale receipt' : 'Maximize sale receipt'"
            :title="dialogMaximized ? 'Restore down' : 'Maximize'"
            @click="toggleDialogMaximize"
          >
            <i :class="dialogMaximized ? 'pi pi-window-minimize' : 'pi pi-window-maximize'" aria-hidden="true"></i>
          </button>
          <button type="button" class="window-action window-close" aria-label="Close sale receipt" @click="close">
            <i class="pi pi-times" aria-hidden="true"></i>
          </button>
        </div>
      </header>
      <div v-if="receiptHtml && actionsVisible" class="booking-sale-receipt-actions">
        <button type="button" class="button button-light" :disabled="Boolean(actionLoading)" @click="printSaleReceipt">
          <i class="pi pi-print" aria-hidden="true"></i> Print
        </button>
        <button type="button" class="button button-light" :disabled="Boolean(actionLoading)" @click="downloadSaleReceiptExport('pdf')">
          <i class="pi pi-file-pdf" aria-hidden="true"></i>
          {{ actionLoading === 'pdf' ? 'Exporting PDF…' : 'Export PDF' }}
        </button>
        <button type="button" class="button button-light" :disabled="Boolean(actionLoading)" @click="downloadSaleReceiptExport('excel')">
          <i class="pi pi-file-excel" aria-hidden="true"></i>
          {{ actionLoading === 'excel' ? 'Exporting Excel…' : 'Export Excel' }}
        </button>
        <p v-if="actionError" class="booking-sale-receipt-action-error" role="alert">
          {{ actionError }}
        </p>
      </div>
      <div class="booking-sale-receipt-content">
        <p v-if="receiptLoading" class="booking-sale-receipt-message" role="status">Loading receipt…</p>
        <div v-else-if="receiptError" class="booking-sale-receipt-message" role="alert">
          <p>{{ receiptError }}</p>
          <button type="button" class="button button-light" @click="loadReceipt">Retry</button>
        </div>
        <div v-else-if="receiptHtml" class="booking-sale-receipt-paper-stage">
          <div class="booking-sale-receipt-paper" :style="paperStyle">
            <iframe
              ref="receiptFrame"
              :srcdoc="receiptHtml"
              :style="{ width: `${frameWidth}px`, height: `${frameHeight}px` }"
              :title="`Receipt for sale ${saleId}`"
              sandbox="allow-same-origin allow-modals"
              scrolling="no"
              @load="resizeReceiptFrame"
            ></iframe>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { usePageScrollLock } from '../composables/usePageScrollLock.js'
import { createSaleReceiptPreview } from '../composables/saleReceiptPreview.js'

const props = defineProps({
  sale: { type: Object, default: null },
  loadReceiptTemplate: { type: Function, required: true }
})
const emit = defineEmits(['close'])
const dialogElement = ref(null)
const dialogOffset = ref({ x: 0, y: 0 })
const dialogDragState = ref(null)
const dialogMaximized = ref(false)
const receiptHtml = ref('')
const receiptFrame = ref(null)
const frameWidth = ref(570)
const frameHeight = ref(500)
const paperWidth = ref(null)
const paperHeight = ref(null)
const receiptLoading = ref(false)
const receiptError = ref('')
const actionLoading = ref('')
const actionError = ref('')
const saleId = computed(() => String(props.sale?.id || props.sale?.name || '').trim())
const actionsVisible = computed(() => {
  const sale = props.sale
  const status = sale?.saleStatus || sale?.sale_status || sale?.status || ''
  return Boolean(sale && (
    sale.closedAt ||
    sale.closed_date ||
    Number(sale.docstatus) === 1 ||
    /closed|check(?:ed)?[\s-]*out/i.test(String(status))
  ))
})
const dialogPositionStyle = computed(() => ({
  transform: dialogMaximized.value
    ? 'none'
    : `translate(${dialogOffset.value.x}px, ${dialogOffset.value.y}px)`
}))
const paperStyle = computed(() => ({
  '--sale-receipt-paper-width': Number(paperWidth.value) > 0 ? `${paperWidth.value}px` : '570px',
  '--sale-receipt-paper-height': Number(paperHeight.value) > 0 ? `${paperHeight.value}px` : '500px'
}))
let loadSequence = 0

usePageScrollLock(computed(() => Boolean(saleId.value)))

watch(saleId, name => {
  if (name) {
    dialogOffset.value = { x: 0, y: 0 }
    dialogDragState.value = null
    dialogMaximized.value = false
    nextTick(() => dialogElement.value?.focus())
    loadReceipt(name)
  } else {
    loadSequence += 1
    receiptHtml.value = ''
    receiptLoading.value = false
    receiptError.value = ''
    actionLoading.value = ''
    actionError.value = ''
  }
}, { immediate: true })

onBeforeUnmount(() => {
  loadSequence += 1
})

async function loadReceipt(name = saleId.value) {
  const sequence = ++loadSequence
  if (!name) return

  receiptLoading.value = true
  receiptError.value = ''
  receiptHtml.value = ''
  try {
    const receipt = await props.loadReceiptTemplate(name)
    if (sequence !== loadSequence || name !== saleId.value) return
    const preview = createSaleReceiptPreview(receipt)
    paperWidth.value = preview.paperWidth
    paperHeight.value = preview.paperHeight
    frameWidth.value = preview.frameWidth
    frameHeight.value = preview.frameHeight
    receiptHtml.value = preview.html
  } catch (error) {
    console.error(`Unable to load the Sale receipt template for ${name}:`, error)
    if (sequence === loadSequence && name === saleId.value) {
      receiptError.value = error?.message || 'Unable to load the Sale receipt template.'
    }
  } finally {
    if (sequence === loadSequence) receiptLoading.value = false
  }
}

function resizeReceiptFrame() {
  const document = receiptFrame.value?.contentDocument
  if (!document) return
  document.documentElement.style.setProperty('overflow', 'visible', 'important')
  document.documentElement.style.setProperty('height', 'auto', 'important')
  document.body?.style.setProperty('overflow', 'visible', 'important')
  document.body?.style.setProperty('height', 'auto', 'important')
  const elements = [document.documentElement, document.body, ...Array.from(document.body?.querySelectorAll('*') || [])]
  const contentSize = elements.reduce((size, element) => ({
    width: Math.max(size.width, element.scrollWidth, element.offsetWidth),
    height: Math.max(size.height, element.scrollHeight, element.offsetHeight)
  }), {
    width: Number(paperWidth.value) || 570,
    height: Number(paperHeight.value) || 500
  })
  paperWidth.value = contentSize.width
  paperHeight.value = contentSize.height
  frameWidth.value = contentSize.width
  frameHeight.value = contentSize.height
}

function close() {
  emit('close')
}

function toggleDialogMaximize() {
  dialogMaximized.value = !dialogMaximized.value
  dialogOffset.value = { x: 0, y: 0 }
  dialogDragState.value = null
}

function startDialogDrag(event) {
  if (dialogMaximized.value || event.button !== 0 || event.target.closest('button')) return
  const dialog = event.currentTarget.closest('.booking-sale-receipt-modal')
  if (!dialog) return

  event.preventDefault()
  event.currentTarget.setPointerCapture(event.pointerId)
  dialogDragState.value = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: dialogOffset.value.x,
    offsetY: dialogOffset.value.y,
    rect: dialog.getBoundingClientRect()
  }
}

function moveDialog(event) {
  if (!dialogDragState.value || dialogDragState.value.pointerId !== event.pointerId) return

  const { rect, startX, startY, offsetX, offsetY } = dialogDragState.value
  const left = rect.left - offsetX
  const right = rect.right - offsetX
  const top = rect.top - offsetY
  const minX = 80 - right
  const maxX = window.innerWidth - 80 - left
  const minY = -top
  const maxY = window.innerHeight - 48 - top
  dialogOffset.value = {
    x: Math.max(minX, Math.min(maxX, offsetX + event.clientX - startX)),
    y: Math.max(minY, Math.min(maxY, offsetY + event.clientY - startY))
  }
}

function stopDialogDrag(event) {
  if (!dialogDragState.value || dialogDragState.value.pointerId !== event.pointerId) return
  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
    event.currentTarget.releasePointerCapture(event.pointerId)
  }
  dialogDragState.value = null
}

function printSaleReceipt() {
  actionError.value = ''
  if (!actionsVisible.value) return
  const printWindow = receiptFrame.value?.contentWindow
  if (!printWindow) {
    actionError.value = 'The receipt is not ready to print.'
    return
  }
  try {
    printWindow.focus()
    printWindow.print()
  } catch (error) {
    console.error('Unable to print the Sale receipt:', error)
    actionError.value = error?.message || 'Unable to open the print dialog.'
  }
}

async function downloadSaleReceiptExport(format) {
  if (!actionsVisible.value || !saleId.value || actionLoading.value) return
  const isPdf = format === 'pdf'
  const extension = isPdf ? 'pdf' : 'xlsx'
  const method = isPdf
    ? 'download_closed_sale_receipt_pdf'
    : 'download_closed_sale_receipt_excel'
  actionLoading.value = format
  actionError.value = ''
  try {
    const query = new URLSearchParams({ name: saleId.value })
    const response = await fetch(
      `${window.location.origin}/api/method/epos_restaurant_2023.api.desktop_api.${method}?${query}`,
      { credentials: 'same-origin' }
    )
    const contentType = response.headers.get('content-type') || ''
    if (!response.ok || contentType.includes('application/json')) {
      let message = `Unable to export the Sale receipt as ${extension.toUpperCase()}.`
      if (contentType.includes('application/json')) {
        const result = await response.json()
        message = String(result.message || message)
      }
      throw new Error(message)
    }
    const blob = await response.blob()
    if (!blob.size) throw new Error(`The ${extension.toUpperCase()} export is empty.`)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${saleId.value}.${extension}`
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (error) {
    console.error(`Unable to export the Sale receipt as ${extension.toUpperCase()}:`, error)
    actionError.value = error?.message || `Unable to export the Sale receipt as ${extension.toUpperCase()}.`
  } finally {
    actionLoading.value = ''
  }
}
</script>
