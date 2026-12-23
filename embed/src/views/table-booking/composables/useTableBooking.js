import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { applyWorkflow, createDoc, createUpdateDoc, getApi, getDoc, getDocList, getWorkflowTransitions, postApi, updateDoc } from '@/plugin'
import { createTableBookingData } from '../data/static-data.js'
import { FLOOR_MAP_HEIGHT, FLOOR_MAP_WIDTH, MAX_ZONE_CANVAS_PERCENT } from '../features/floor-plan/floorMapLayout.js'

export function useTableBooking() {
  const initialData = createTableBookingData()

  const navigation = [
    { id: 'dashboard', label: 'Dashboard', icon: 'pi pi-th-large' },
    { id: 'live', label: 'Floor plan live', icon: 'pi pi-map' },
    { id: 'design', label: 'Floor designer', icon: 'pi pi-palette' },
    { id: 'settings', label: 'Hours & settings', icon: 'pi pi-cog' }
  ]
  const activeView = ref('dashboard')
  const themeMode = ref('system')
  const businessBranches = ref([])
  const posProfiles = ref([])
  const selectedBusinessBranch = ref('')
  const selectedPosProfile = ref('')
  const scopeLoading = ref(true)
  const scopeReady = ref(false)
  const scopeError = ref('')
  const layoutNotice = ref('')
  const layoutSaving = ref(false)
  const activeFloor = ref('')
  const selectedTables = ref([])
  const now = new Date()
  const selectedDate = ref(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`)
  const activeFilter = ref('All bookings')
  const searchQuery = ref('')
  const defaultArrivalFilter = {
    id: 'default-arrival-today',
    field: 'arrival_date',
    operator: 'Timespan',
    value: 'Today',
    value2: ''
  }
  const listFilters = ref([{ ...defaultArrivalFilter }])
  const appliedListFilters = ref([{ ...defaultArrivalFilter }])
  const bookingDialogOpen = ref(false)
  const bookingDialogStep = ref(1)
  const bookingFloor = ref('')
  const bookingSelectedTableIds = ref([])
  const bookingCurrentDateTime = ref(new Date())
  const bookingCurrentDateKey = computed(() => {
    const now = bookingCurrentDateTime.value
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  })
  const bookingMinimumTime = computed(() => {
    const nextMinute = new Date(bookingCurrentDateTime.value.getTime() + 60_000)
    return `${String(nextMinute.getHours()).padStart(2, '0')}:${String(nextMinute.getMinutes()).padStart(2, '0')}`
  })
  const bookingDateTimeIsFuture = computed(() => {
    const now = bookingCurrentDateTime.value
    return bookingForm.editId ? isBookingDateTimeValid() : isBookingDateTimeFuture(now)
  })
  function isBookingDateTimeValid() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bookingForm.date || '') || !/^\d{2}:\d{2}$/.test(bookingForm.time || '')) return false
    const [year, month, day] = bookingForm.date.split('-').map(Number)
    const [hour, minute] = bookingForm.time.split(':').map(Number)
    const date = new Date(year, month - 1, day)
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
      && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59
  }
  function isBookingDateTimeFuture(now = new Date()) {
    if (!isBookingDateTimeValid()) return false
    const dateTime = new Date(`${bookingForm.date}T${bookingForm.time}:00`)
    return dateTime > now
  }
  const toastMessage = ref('')
  const selectedDesignTable = ref(null)
  const selectedDesignRoom = ref(null)
  const selectedDesignRoomName = ref('')
  const bookingDuration = ref(90)
  const slotInterval = ref(30)
  const maxPartySize = ref(12)
  const allowOnlineBookings = ref(true)
  const autoAssignTables = ref(true)
  let toastTimer
  let dragState = null
  const bookingClockTimer = setInterval(() => {
    bookingCurrentDateTime.value = new Date()
  }, 15_000)
  onBeforeUnmount(() => {
    clearInterval(bookingClockTimer)
    clearTimeout(toastTimer)
  })

  const floors = reactive([])

  const bookings = ref([])
  const tableSales = ref([])
  const saleStatuses = ref([])
  const liveFloorPlanRefreshing = ref(false)
  const reservationListBookings = ref([])
  const reservationListTotal = ref(null)
  const reservationListHasMore = ref(false)
  const reservationListLoading = ref(false)
  const reservationListError = ref('')
  const reservationMetaFields = ref([])
  const mergePresets = ref([])
  const floorPlanReservationCategories = new Set(['Pending', 'Reserved', 'Confirmed'])
  const mergedFloorPlanReservationCategories = new Set([...floorPlanReservationCategories, 'Seated'])
  const mergedTableGroups = computed(() => {
    return bookings.value
      .filter(booking =>
        booking.date === selectedDate.value &&
        booking.tableIds?.length > 1 &&
        mergedFloorPlanReservationCategories.has(statusCategory(booking))
      )
      .map(booking => ({
        tableIds: booking.tableIds,
        masterTable: booking.masterTable
      }))
  })
  let reservationListRequestId = 0
  const openingHours = reactive(initialData.openingHours)
  const statusFilters = computed(() => [
    { label: 'All bookings', value: 'All bookings' },
    ...reservationStatuses.value.map(status => ({
      label: status.reservation_status || status.name,
      value: status.name
    }))
  ])
  const reservationStatusOptions = computed(() => reservationStatuses.value.map(status => ({
    label: status.reservation_status || status.name,
    value: status.name
  })))
  const workflowStatusDefinitions = [
    { label: 'Pending', category: 'Pending' },
    { label: 'Reserved', category: 'Reserved' },
    { label: 'Confirmed', category: 'Confirmed' },
    { label: 'Cancelled', category: 'Cancelled' },
    { label: 'No Show', category: 'No-show' },
    { label: 'Void', category: 'Void' }
  ]
  const workflowStatusOptions = computed(() => workflowStatusDefinitions.flatMap(({ label, category }) => {
    const record = reservationStatuses.value.find(status =>
      [status.reservation_status, status.name]
        .some(value => normalizeReservationStatus(value) === category)
    )
    return record ? [{ label, value: record.name }] : []
  }))
  const reservationFilterFields = computed(() => reservationMetaFields.value.filter(field =>
    isSupportedListField(field) && (!field.hidden || field.in_filter || field.in_standard_filter)
  ))
  const reservationColumnOptions = computed(() => reservationMetaFields.value.filter(field =>
    isSupportedListField(field) && field.hidden !== 1 && field.hidden !== true && field.hidden !== '1'
  ))
  const selectedListFilterCount = computed(() => appliedListFilters.value.length)
  const businessBranchOptions = computed(() => businessBranches.value.map(branch => ({
    label: branch.business_banch_name_en || branch.name,
    value: branch.name
  })))
  const posProfileOptions = computed(() => posProfiles.value.map(profile => ({
    label: profile.pos_profile_name || profile.name,
    value: profile.name
  })))
  const reservationStatuses = ref([])

  const currentTitle = computed(() => ({
    dashboard: 'Booking Dashboard', live: 'Live Floor Plan', design: 'Floor Plan Designer', settings: 'Hours & Settings'
  })[activeView.value])
  const currentFloor = computed(() => floors.find(floor => floor.name === activeFloor.value) || floors[0] || { name: '', rooms: [] })
  const allTables = computed(() => floors.flatMap(floor => floor.rooms.flatMap(room => room.tables)))
  const floorTableCount = computed(() => currentFloor.value.rooms.reduce((count, room) => count + room.tables.length, 0))
  const physicalTableCount = computed(() => allTables.value.length)
  const totalCapacity = computed(() => allTables.value.reduce((sum, table) => sum + (Number(table.capacity) || 0), 0))
  const selectedTable = computed(() => allTables.value.find(table => table.id === selectedTables.value[0]))
  const selectedCapacity = computed(() => allTables.value.filter(table => selectedTables.value.includes(table.id)).reduce((sum, table) => sum + (Number(table.capacity) || 0), 0))
  const selectedDateBookings = computed(() => bookings.value.filter(booking => booking.date === selectedDate.value))
  const unassignedBookings = computed(() => selectedDateBookings.value
    .filter(booking => !booking.tableIds?.length && mergedFloorPlanReservationCategories.has(statusCategory(booking))))
  const upcomingCount = computed(() => selectedDateBookings.value.filter(booking => ['Confirmed', 'Pending'].includes(booking.statusCategory)).length)
  const seatedCount = computed(() => selectedDateBookings.value.filter(booking => booking.statusCategory === 'Seated').length)
  const reservedCount = computed(() => selectedDateBookings.value.filter(booking => booking.statusCategory === 'Confirmed').length)
  const availableTableCount = computed(() => allTables.value.filter(table => table.status === 'Available').length)
  const completedCount = computed(() => selectedDateBookings.value.filter(booking => booking.statusCategory === 'Completed').length)
  const cancelledCount = computed(() => selectedDateBookings.value.filter(booking => booking.statusCategory === 'Cancelled').length)
  const noShowCount = computed(() => selectedDateBookings.value.filter(booking => booking.statusCategory === 'No-show').length)

  const bookingForm = reactive({
    editId: null,
    type: 'Reservation',
    guest: '',
    phone: '',
    email: '',
    party: 2,
    date: selectedDate.value,
    time: '19:00',
    duration: bookingDuration.value,
    status: '',
    table: '',
    masterTable: '',
    specialRequests: ''
  })
  const bookingFloorData = computed(() => floors.find(floor => floor.name === bookingFloor.value) || floors[0] || { rooms: [] })
  const bookingSelectedTables = computed(() => allTables.value.filter(table => bookingSelectedTableIds.value.includes(table.id)))
  const bookingSelectedCapacity = computed(() => bookingSelectedTables.value.reduce((sum, table) => sum + (Number(table.capacity) || 0), 0))
  const bookingCapacityUnknown = computed(() => bookingSelectedTables.value.some(table => table.capacity == null))
  const bookingCanConfirm = computed(() => bookingSelectedTables.value.some(table => table.capacity == null)
    || bookingSelectedCapacity.value >= Number(bookingForm.party))
  const bookingCanSave = computed(() => bookingDateTimeIsFuture.value &&
    (bookingSelectedTableIds.value.length === 0 || bookingCanConfirm.value))
  function isSupportedListField(field) {
    const unsupportedTypes = new Set([
      'Section Break', 'Column Break', 'Tab Break', 'Table', 'Table MultiSelect',
      'HTML', 'HTML Editor', 'Button', 'Fold', 'Heading', 'Image', 'Signature'
    ])
    return Boolean(field?.fieldname && !unsupportedTypes.has(field.fieldtype))
  }
  function getListFieldValue(booking, fieldname) {
    if (fieldname === 'name') return booking.id
    if (fieldname === 'table_id') return booking.masterTable
    return booking.source?.[fieldname]
  }
  function getDateTimespan(timespan) {
    const today = new Date()
    const startOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate())
    const dateKey = date => {
      const year = date.getFullYear()
      const month = String(date.getMonth() + 1).padStart(2, '0')
      const day = String(date.getDate()).padStart(2, '0')
      return `${year}-${month}-${day}`
    }
    let start = startOfDay(today)
    let end = startOfDay(today)
    if (timespan === 'Yesterday' || timespan === 'Tomorrow') {
      const offset = timespan === 'Yesterday' ? -1 : 1
      start.setDate(start.getDate() + offset)
      end = new Date(start)
    } else if (['This Week', 'Last Week', 'Next Week'].includes(timespan)) {
      const mondayOffset = (today.getDay() + 6) % 7
      start.setDate(start.getDate() - mondayOffset)
      if (timespan === 'Last Week') start.setDate(start.getDate() - 7)
      if (timespan === 'Next Week') start.setDate(start.getDate() + 7)
      end = new Date(start)
      end.setDate(end.getDate() + 6)
    } else if (['This Month', 'Last Month', 'Next Month'].includes(timespan)) {
      const monthOffset = timespan === 'Last Month' ? -1 : timespan === 'Next Month' ? 1 : 0
      start = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1)
      end = new Date(today.getFullYear(), today.getMonth() + monthOffset + 1, 0)
    } else if (timespan === 'This Year' || timespan === 'Last Year') {
      const year = today.getFullYear() + (timespan === 'Last Year' ? -1 : 0)
      start = new Date(year, 0, 1)
      end = new Date(year, 11, 31)
    } else if (timespan !== 'Today') {
      return ['', '']
    }
    return [dateKey(start), dateKey(end)]
  }
  function getReservationListFilters(filters, status) {
    const result = [['property', '=', selectedBusinessBranch.value]]
    if (status !== 'All bookings' && reservationMetaFields.value.some(field => field.fieldname === 'reservation_status')) {
      result.push(['reservation_status', '=', status])
    }

    filters.forEach(filter => {
      const field = reservationMetaFields.value.find(item => item.fieldname === filter.field)
      if (!field || !isSupportedListField(field)) return

      if (filter.operator === 'Timespan') {
        const [start, end] = getDateTimespan(filter.value)
        if (!start || !end) return
        const startValue = field.fieldtype === 'Datetime' ? `${start} 00:00:00` : start
        const endValue = field.fieldtype === 'Datetime' ? `${end} 23:59:59` : end
        result.push([field.fieldname, 'between', [startValue, endValue]])
        return
      }
      if (filter.operator === 'between') {
        if (!filter.value || !filter.value2) return
        const normalizeDateTime = value => field.fieldtype === 'Datetime'
          ? String(value).replace('T', ' ')
          : value
        result.push([field.fieldname, 'between', [
          normalizeDateTime(filter.value),
          normalizeDateTime(filter.value2)
        ]])
        return
      }
      if (filter.operator === 'is set' || filter.operator === 'is not set') {
        result.push([field.fieldname, 'is', filter.operator === 'is set' ? 'set' : 'not set'])
        return
      }

      const allowedOperators = ['=', '!=', '>', '>=', '<', '<=', 'like', 'not like', 'in', 'not in']
      if (!allowedOperators.includes(filter.operator) || String(filter.value ?? '').trim() === '') return
      let value = filter.value
      if (['in', 'not in'].includes(filter.operator)) {
        value = String(value).split(',').map(item => item.trim()).filter(Boolean)
        if (!value.length) return
      } else if (['like', 'not like'].includes(filter.operator)) {
        value = String(value)
        if (!value.includes('%')) value = `%${value}%`
      }
      result.push([field.fieldname, filter.operator, value])
    })
    return result
  }
  async function fetchReservationPage(options) {
    const response = await postApi('pos_reservation.get_reservation_page', options, '', false)
    const page = response?.message
    if (!page || !Array.isArray(page.records)) {
      throw new Error('The reservation page response is invalid.')
    }
    return page
  }
  function mapReservationListRows(records, tables = allTables.value) {
    const tableById = new Map(tables.map(table => [table.id, table]))
    return records.map(reservation => {
      const childTableIds = (reservation.tables || []).map(row => row.table_id).filter(Boolean)
      const masterTable = reservation.table_id || ''
      const tableIds = [...new Set([...(masterTable ? [masterTable] : []), ...childTableIds])]
      const table = tableById.get(masterTable)
      const assignedTables = tableIds.map(id => tableById.get(id)).filter(Boolean)
      const displayTableLabels = tableIds.map(id => tableById.get(id)?.label || id)
      const backendStatus = reservation.reservation_status || reservation.status || 'Pending'
      const date = reservation.arrival_date || reservation.reservation_date || ''
      const party = Number(reservation.total_guest || (
        Number(reservation.adult || 0) + Number(reservation.child || 0) + Number(reservation.elderly || 0)
      ))
      return {
        id: reservation.name,
        reference: reservation.reference_number || reservation.name,
        guest: reservation.guest_name || reservation.custom_guest_name || reservation.guest || 'Guest',
        phone: reservation.phone_number || reservation.guest_phone_number || '',
        email: reservation.email_address || '',
        date,
        time: String(reservation.arrival_time || '').slice(0, 5),
        endTime: String(reservation.check_out_time || '').slice(0, 5),
        duration: getDurationMinutes(reservation.arrival_time, reservation.check_out_time),
        party,
        capacity: null,
        tables: displayTableLabels.length ? displayTableLabels.join(' + ') : 'Unassigned',
        tableIds,
        tableLabels: displayTableLabels,
        room: table?.room || assignedTables[0]?.room || 'Unassigned',
        masterTable,
        masterTableLabel: table?.label || reservation.table_number || masterTable,
        status: backendStatus,
        statusCategory: normalizeReservationStatus(backendStatus),
        backendStatus,
        workflowState: reservation.workflow_state || '',
        type: 'Reservation',
        specialRequests: reservation.note || '',
        source: reservation
      }
    })
  }
  function mapFloorPlanReservations(records, tables = allTables.value) {
    const bookedSaleStatus = saleStatuses.value.find(status => status.name === 'Booked')
    return mapReservationListRows(records, tables)
      .map(booking => ({
        ...booking,
        adult: Number(booking.source.adult || 0),
        child: Number(booking.source.child || 0),
        elderly: Number(booking.source.elderly || 0),
        saleStatus: 'Booked',
        saleStatusBackground: bookedSaleStatus?.background_color || booking.source.reservation_status_background_color || '',
        saleStatusPriority: bookedSaleStatus?.priority
      }))
      .filter(booking => booking.tables === 'Unassigned' || booking.tableIds.length > 0)
      .sort((first, second) => first.date.localeCompare(second.date) || first.time.localeCompare(second.time))
  }
  function mapTableSales(records, statuses = saleStatuses.value) {
    const statusByName = new Map(statuses.map(status => [status.name, status]))
    return records.map(sale => {
      const saleStatus = statusByName.get(sale.sale_status)
      return {
        id: sale.name,
        tableId: sale.table_id,
        reservationId: String(sale.from_reservation || ''),
        date: sale.posting_date,
        customerName: sale.customer_name || sale.customer || 'Guest',
        phone: sale.phone_number || '',
        guestCover: Number(sale.guest_cover || 0),
        saleStatus: sale.sale_status || 'Occupied',
        saleStatusBackground: saleStatus?.background_color || sale.sale_status_color || '',
        saleStatusPriority: saleStatus?.priority ?? sale.sale_status_priority,
        billNumber: sale.custom_bill_number || '',
        createdAt: String(sale.creation || ''),
        closedAt: String(sale.closed_date || ''),
        docstatus: Number(sale.docstatus),
        time: String(sale.creation || '').split(/[ T]/)[1]?.slice(0, 5) || ''
      }
    }).sort((first, second) => {
      const firstPriority = Number(first.saleStatusPriority)
      const secondPriority = Number(second.saleStatusPriority)
      return (Number.isFinite(firstPriority) ? firstPriority : Number.MAX_SAFE_INTEGER)
        - (Number.isFinite(secondPriority) ? secondPriority : Number.MAX_SAFE_INTEGER)
        || first.time.localeCompare(second.time)
    })
  }
  async function loadReservationSale(reservationId) {
    if (!reservationId) throw new Error('Reservation ID is required to load sale details.')
    if (!selectedBusinessBranch.value) throw new Error('Business branch is required to load sale details.')

    const records = await getDocList('Sale', {
      fields: [
        'name',
        'table_id',
        'from_reservation',
        'posting_date',
        'customer',
        'customer_name',
        'phone_number',
        'guest_cover',
        'sale_status',
        'sale_status_color',
        'sale_status_priority',
        'custom_bill_number',
        'creation',
        'closed_date',
        'docstatus'
      ],
      filters: [
        ['from_reservation', '=', reservationId],
        ['business_branch', '=', selectedBusinessBranch.value]
      ],
      orderBy: { field: 'creation', order: 'desc' },
      limit: 50
    })
    return mapTableSales(records.filter(sale => Number(sale.docstatus) !== 2))
      .sort((first, second) => second.createdAt.localeCompare(first.createdAt))
  }
  async function loadSaleReceiptTemplate(saleId) {
    if (!selectedPosProfile.value) throw new Error('POS Profile is required to load the receipt template.')

    const profile = await getDoc('POS Profile', selectedPosProfile.value)
    const receiptSettingName = String(profile?.default_pos_receipt || '').trim()
    if (!receiptSettingName) throw new Error('No default POS receipt is configured for this POS Profile.')

    const receiptSetting = await getDoc('POS Print Format Setting', receiptSettingName)
    const templateName = String(receiptSetting?.pos_receipt_template || '').trim()
    if (!templateName) throw new Error('The default POS receipt has no POS Receipt Template configured.')
    const result = await getApi('desktop_api.get_bill_template_api', {
      name: saleId,
      template: templateName
    })
    const receipt = result?.message || result
    if (!receipt || typeof receipt !== 'object' || !String(receipt.html || '').trim()) {
      throw new Error('The configured POS Receipt Template returned no receipt content.')
    }
    const receiptWidthIn = Number(receiptSetting?.receipt_width)
    const receiptHeightIn = Number(receiptSetting?.receipt_height)
    return {
      ...receipt,
      printerPageSize: {
        widthMm: (receiptWidthIn > 0 ? receiptWidthIn : 3.14) * 25.4,
        heightMm: (receiptHeightIn > 0 ? receiptHeightIn : 11.69) * 25.4
      },
      margins: {
        top: Math.max(Number(receiptSetting?.receipt_margin_top) || 0, 3),
        right: Math.max(Number(receiptSetting?.receipt_margin_right) || 0, 3),
        bottom: Math.max(Number(receiptSetting?.receipt_margin_bottom) || 0, 3),
        left: Math.max(Number(receiptSetting?.receipt_margin_left) || 0, 3)
      }
    }
  }
  async function refreshLiveFloorPlan() {
    if (
      liveFloorPlanRefreshing.value ||
      !scopeReady.value ||
      !selectedBusinessBranch.value ||
      !selectedPosProfile.value
    ) return false

    liveFloorPlanRefreshing.value = true
    const refreshDate = selectedDate.value
    const refreshBranch = selectedBusinessBranch.value
    const refreshProfile = selectedPosProfile.value
    try {
      const listFields = [...new Set(reservationMetaFields.value
        .filter(isSupportedListField)
        .map(field => field.fieldname))]
      if (
        reservationMetaFields.value.some(field => field.fieldname === 'workflow_state') &&
        !listFields.includes('workflow_state')
      ) listFields.push('workflow_state')
      const reservationDateFilters = ['arrival_date', 'reservation_date']
        .filter(fieldname => reservationMetaFields.value.some(field => field.fieldname === fieldname))
        .map(fieldname => [fieldname, '=', refreshDate])
      const tableIds = allTables.value.map(table => table.id)
      const [reservationPage, saleRecords] = await Promise.all([
        fetchReservationPage({
          property: refreshBranch,
          fields: listFields,
          or_filters: reservationDateFilters,
          order_field: 'modified',
          order_direction: 'desc',
          limit: 1000,
          limit_start: 0,
          include_total: false
        }),
        tableIds.length
          ? getDocList('Sale', {
            fields: [
              'name',
              'table_id',
              'from_reservation',
              'posting_date',
              'customer',
              'customer_name',
              'phone_number',
              'guest_cover',
              'sale_status',
              'sale_status_color',
              'sale_status_priority',
              'custom_bill_number',
              'creation',
              'closed_date'
            ],
            filters: [
              ['table_id', 'in', tableIds],
              ['posting_date', '=', refreshDate],
              ['business_branch', '=', refreshBranch],
              ['docstatus', '=', 0]
            ],
            orderBy: { field: 'sale_status_priority', order: 'asc' },
            limit: 1000
          })
          : Promise.resolve([])
      ])
      if (
        selectedDate.value !== refreshDate ||
        selectedBusinessBranch.value !== refreshBranch ||
        selectedPosProfile.value !== refreshProfile
      ) return false
      bookings.value = mapFloorPlanReservations(reservationPage.records)
      tableSales.value = mapTableSales(saleRecords)
      updateTableStatusesForDate()
      return true
    } catch (error) {
      console.error('Unable to refresh live floor plan data:', error)
      return false
    } finally {
      liveFloorPlanRefreshing.value = false
    }
  }
  async function loadReservationList({
    filters = [],
    status = 'All bookings',
    search = '',
    sortField = 'modified',
    sortDirection = 'desc',
    start = 0,
    limit = 20,
    append = false,
    includeTotal = true
  } = {}) {
    if (!scopeReady.value || !selectedBusinessBranch.value || !selectedPosProfile.value) return false
    const requestId = ++reservationListRequestId
    reservationListLoading.value = true
    reservationListError.value = ''
    if (!append) {
      reservationListBookings.value = []
      reservationListTotal.value = null
      reservationListHasMore.value = false
    }

    const queryFilters = getReservationListFilters(filters, status)
    const searchText = String(search || '').trim()
    const orderField = reservationMetaFields.value.some(field => field.fieldname === sortField)
      ? sortField
      : 'modified'
    const fields = [...new Set(reservationMetaFields.value
      .filter(isSupportedListField)
      .map(field => field.fieldname))]
    try {
      const page = await fetchReservationPage({
        property: selectedBusinessBranch.value,
        fields,
        filters: queryFilters,
        search: searchText,
        order_field: orderField,
        order_direction: sortDirection,
        limit,
        limit_start: start,
        include_total: includeTotal && !searchText
      })
      const mappedBookings = mapReservationListRows(page.records)
      if (requestId !== reservationListRequestId) return false
      reservationListBookings.value = append
        ? [...reservationListBookings.value, ...mappedBookings]
        : mappedBookings
      const totalCount = page.total === null ? null : Number(page.total)
      reservationListTotal.value = Number.isFinite(totalCount) ? totalCount : null
      reservationListHasMore.value = Boolean(page.has_more)
      return true
    } catch (error) {
      if (requestId === reservationListRequestId) {
        console.error('Unable to load paginated reservation list:', error)
        reservationListError.value = typeof error === 'string' ? error : error?.message || 'Unable to load reservations.'
      }
      return false
    } finally {
      if (requestId === reservationListRequestId) reservationListLoading.value = false
    }
  }
  function addListFilter() {
    const firstField = reservationFilterFields.value[0]
    if (!firstField) return
    listFilters.value.push({
      id: `${Date.now()}-${Math.random()}`,
      field: firstField.fieldname,
      operator: 'is set',
      value: '',
      value2: ''
    })
  }
  function applyListFilters() {
    appliedListFilters.value = listFilters.value.filter(filter =>
      filter.field && (['is set', 'is not set'].includes(filter.operator) || String(filter.value ?? '').trim() !== '')
    ).map(filter => ({ ...filter }))
  }
  function clearListFilters() {
    listFilters.value = []
    appliedListFilters.value = []
  }
  function normalizeReservationStatus(status) {
    const statusRecord = reservationStatuses.value.find(item => item.name === status)
    const value = String(statusRecord?.reservation_status || status || '').toLowerCase()
    if (/cancel|reject/.test(value)) return 'Cancelled'
    if (/no.?show/.test(value)) return 'No-show'
    if (/void/.test(value)) return 'Void'
    if (/complete|finish/.test(value)) return 'Completed'
    if (/seat|arriv|check.?in|occup|dine.?in/.test(value)) return 'Seated'
    if (/reserv/.test(value)) return 'Reserved'
    if (/confirm|book/.test(value)) return 'Confirmed'
    if (/pending|new|wait/.test(value)) return 'Pending'
    return status || 'Pending'
  }
  function defaultReservationStatus(category) {
    return reservationStatuses.value.find(item =>
      normalizeReservationStatus(item.reservation_status || item.name) === category
    )?.name || reservationStatuses.value[0]?.name || ''
  }
  function findBackendReservationStatus(status) {
    const directMatch = reservationStatuses.value.find(item => item.name === status)
    if (directMatch) return directMatch.name
    const matchingStatus = reservationStatuses.value.find(item =>
      normalizeReservationStatus(item.reservation_status || item.name) === status
    )
    return matchingStatus?.name
  }
  function statusCategory(booking) {
    return booking.statusCategory || normalizeReservationStatus(booking.status)
  }
  function isFloorPlanReservation(booking) {
    return floorPlanReservationCategories.has(statusCategory(booking))
  }
  function statusStyle(status) {
    const record = reservationStatuses.value.find(item => item.name === status)
    if (!record) return {}
    return {
      color: record.color || undefined,
      backgroundColor: record.background_color || undefined
    }
  }
  function getDurationMinutes(startTime, endTime) {
    if (!startTime || !endTime) return bookingDuration.value
    const [startHour, startMinute] = String(startTime).split(':').map(Number)
    const [endHour, endMinute] = String(endTime).split(':').map(Number)
    const start = startHour * 60 + startMinute
    const end = endHour * 60 + endMinute
    return (end - start + 1440) % 1440 || bookingDuration.value
  }
  function resetReservationList() {
    reservationListRequestId += 1
    reservationListBookings.value = []
    reservationListTotal.value = null
    reservationListHasMore.value = false
    reservationListLoading.value = false
    reservationListError.value = ''
  }
  async function loadBusinessBranches() {
    resetReservationList()
    scopeLoading.value = true
    scopeError.value = ''
    try {
      businessBranches.value = await getDocList('Business Branch', {
        fields: ['name', 'business_banch_name_en', 'default_pos_profile'],
        filters: [['disabled', '=', 0]],
        orderBy: { field: 'business_banch_name_en', order: 'asc' },
        limit: 1000
      })
      if (!businessBranches.value.length) {
        posProfiles.value = []
        reservationStatuses.value = []
        saleStatuses.value = []
        reservationMetaFields.value = []
        selectedBusinessBranch.value = ''
        selectedPosProfile.value = ''
        layoutNotice.value = ''
        floors.splice(0, floors.length)
        bookings.value = []
        scopeReady.value = true
        return
      }

      const savedBranch = window.localStorage.getItem('table-booking-business-branch')
      const branch = businessBranches.value.find(item => item.name === savedBranch) || businessBranches.value[0]
      await loadBusinessBranchScope(branch.name, branch.default_pos_profile)
    } catch (error) {
      if (!scopeError.value) {
        scopeError.value = 'Unable to load Business Branches or booking data. Check your Frappe permissions and try again.'
      }
      scopeReady.value = false
      throw error
    } finally {
      scopeLoading.value = false
    }
  }
  async function loadBusinessBranchScope(branchName, preferredProfile = '') {
    resetReservationList()
    scopeLoading.value = true
    scopeReady.value = false
    selectedBusinessBranch.value = branchName
    window.localStorage.setItem('table-booking-business-branch', branchName)
    scopeError.value = ''
    try {
      posProfiles.value = await getDocList('POS Profile', {
        fields: ['name', 'pos_profile_name', 'business_branch'],
        filters: [['business_branch', '=', branchName]],
        orderBy: { field: 'pos_profile_name', order: 'asc' },
        limit: 1000
      })
      if (!posProfiles.value.length) {
        selectedPosProfile.value = ''
        reservationStatuses.value = []
        saleStatuses.value = []
        reservationMetaFields.value = []
        layoutNotice.value = ''
        floors.splice(0, floors.length)
        bookings.value = []
        tableSales.value = []
        mergePresets.value = []
        scopeReady.value = true
        return
      }
      const savedProfile = window.localStorage.getItem('table-booking-pos-profile')
      const profile = posProfiles.value.find(item => item.name === savedProfile)
        || posProfiles.value.find(item => item.name === preferredProfile)
        || posProfiles.value[0]
      await loadPosProfileScope(profile.name)
    } catch (error) {
      if (!scopeError.value) {
        scopeError.value = `Unable to load POS Profiles for ${branchName}. Check Frappe permissions and try again.`
      }
      scopeReady.value = false
      throw error
    } finally {
      scopeLoading.value = false
    }
  }
  async function loadPosProfileScope(profileName) {
    resetReservationList()
    scopeLoading.value = true
    scopeReady.value = false
    scopeError.value = ''
    selectedPosProfile.value = profileName
    window.localStorage.setItem('table-booking-pos-profile', profileName)
    try {
      const [profile, reservationStatusRecords, saleStatusRecords, reservationMetaResult] = await Promise.all([
        getDoc('POS Profile', profileName),
        getDocList('POS Reservation Status', {
          fields: ['name', 'reservation_status', 'color', 'background_color', 'sort_order'],
          orderBy: { field: 'sort_order', order: 'asc' },
          limit: 1000
        }),
        getDocList('Sale Status', {
          fields: ['name', 'background_color', 'priority'],
          orderBy: { field: 'priority', order: 'asc' },
          limit: 1000
        }),
        getApi('api.get_meta', { doctype: 'POS Reservation' })
      ])
      reservationStatuses.value = reservationStatusRecords
      saleStatuses.value = saleStatusRecords
      const reservationMeta = reservationMetaResult?.message || reservationMetaResult
      const standardFields = [
        { fieldname: 'name', label: 'ID', fieldtype: 'Data', in_list_view: 1, in_standard_filter: 1 },
        { fieldname: 'owner', label: 'Owner', fieldtype: 'Link', options: 'User' },
        { fieldname: 'creation', label: 'Created On', fieldtype: 'Datetime' },
        { fieldname: 'modified', label: 'Last Updated On', fieldtype: 'Datetime' },
        { fieldname: 'modified_by', label: 'Last Updated By', fieldtype: 'Link', options: 'User' },
        { fieldname: 'docstatus', label: 'Document Status', fieldtype: 'Int' }
      ]
      const metaFields = Array.isArray(reservationMeta?.fields) ? reservationMeta.fields : []
      reservationMetaFields.value = [
        ...standardFields,
        ...metaFields.filter(field => field.fieldname !== 'name')
      ]
      const listFields = [...new Set(reservationMetaFields.value
        .filter(isSupportedListField)
        .map(field => field.fieldname))]
      if (
        reservationMetaFields.value.some(field => field.fieldname === 'workflow_state') &&
        !listFields.includes('workflow_state')
      ) listFields.push('workflow_state')
      const reservationDateFilters = ['arrival_date', 'reservation_date']
        .filter(fieldname => reservationMetaFields.value.some(field => field.fieldname === fieldname))
        .map(fieldname => [fieldname, '=', selectedDate.value])
      const reservationPage = await fetchReservationPage({
        property: selectedBusinessBranch.value,
        fields: listFields,
        or_filters: reservationDateFilters,
        order_field: 'modified',
        order_direction: 'desc',
        limit: 1000,
        limit_start: 0,
        include_total: false
      })
      const branchReservations = reservationPage.records
      const profileTableGroups = Array.isArray(profile.table_groups) ? profile.table_groups : []
      const groupNames = [...new Set(profileTableGroups
        .map(row => row.table_group)
        .filter(Boolean))]
      layoutNotice.value = !groupNames.length
        ? "No table groups are configured in this POS Profile's Table Groups list."
        : ''
      const groupRecords = groupNames.length
        ? await getDocList('Table Group', {
          fields: ['name', 'table_group_name_en', 'table_group_name_kh', 'business_branch', 'photo', 'sort_order'],
          filters: [['name', 'in', groupNames], ['disabled', '=', 0]],
          orderBy: { field: 'sort_order', order: 'asc' },
          limit: 1000
        })
        : []
      const validGroupNames = groupRecords.map(group => group.name)
      if (groupNames.length && !validGroupNames.length) {
        layoutNotice.value = 'The table groups configured on this POS Profile are missing or disabled.'
      }
      const zoneRecords = validGroupNames.length
        ? await getDocList('POS Reservation Floor Zone', {
          fields: ['name', 'table_group', 'zone_name', 'zone_type', 'x', 'y', 'width', 'height', 'background', 'desktop_size'],
          filters: [['table_group', 'in', validGroupNames]],
          limit: 1000
        })
        : []
      const zoneByGroup = new Map(zoneRecords.map(zone => [zone.table_group, zone]))
      let tableRecords = validGroupNames.length
        ? await getDocList('Tables Number', {
          fields: ['name', 'tbl_number', 'tbl_group', 'shape', 'width', 'height', 'sort_order'],
          filters: [['tbl_group', 'in', validGroupNames], ['disabled', '=', 0]],
          orderBy: { field: 'sort_order', order: 'asc' },
          limit: 1000
        })
        : []
      if (validGroupNames.length && !tableRecords.length) {
        const tablesByGroup = await Promise.all(validGroupNames.map(groupName =>
          getDocList('Tables Number', {
            fields: ['name', 'tbl_number', 'tbl_group', 'shape', 'width', 'height', 'sort_order'],
            filters: [['tbl_group', '=', groupName], ['disabled', '=', 0]],
            orderBy: { field: 'sort_order', order: 'asc' },
            limit: 1000
          })
        ))
        const uniqueTables = new Map()
        tablesByGroup.flat().forEach(table => uniqueTables.set(table.name, table))
        tableRecords = [...uniqueTables.values()]
        if (tableRecords.length) {
          console.warn('Loaded Tables Number records using per-group fallback queries.')
        }
      }
      if (validGroupNames.length && !tableRecords.length) {
        layoutNotice.value = "No active Tables Number records were found for this POS Profile's table groups."
      }
      let floorPlanRecords = validGroupNames.length
        && tableRecords.length
        ? await getDocList('POS Reservation Floor Plan', {
            fields: ['name', 'table_id', 'table_group', 'x', 'y', 'w', 'h', 'x_percentage', 'y_percentage'],
            filters: [['table_id', 'in', tableRecords.map(table => table.name)]],
            orderBy: { field: 'modified', order: 'desc' },
            limit: 1000
          })
        : []

      const tableIds = new Set(tableRecords.map(table => table.name))
      const saleRecords = tableRecords.length
        ? await getDocList('Sale', {
          fields: [
            'name',
            'table_id',
            'from_reservation',
            'posting_date',
            'customer',
            'customer_name',
            'phone_number',
            'guest_cover',
            'sale_status',
            'sale_status_color',
            'sale_status_priority',
            'custom_bill_number',
            'creation',
            'closed_date'
          ],
          filters: [
            ['table_id', 'in', tableRecords.map(table => table.name)],
            ['posting_date', '=', selectedDate.value],
            ['business_branch', '=', selectedBusinessBranch.value],
            ['docstatus', '=', 0]
          ],
          orderBy: { field: 'sale_status_priority', order: 'asc' },
          limit: 1000
        })
        : []
      tableSales.value = mapTableSales(saleRecords, saleStatusRecords)
      const selectedDateReservations = branchReservations.filter(reservation =>
        (reservation.arrival_date || reservation.reservation_date) === selectedDate.value &&
        reservation.table_id &&
        tableIds.has(reservation.table_id)
      )
      const savedTableIds = new Set(floorPlanRecords.map(position => position.table_id))
      const missingTables = tableRecords.filter(table => !savedTableIds.has(table.name))
      if (missingTables.length) {
        try {
          let createError = null
          try {
            await Promise.all(missingTables.map(table => createDoc('POS Reservation Floor Plan', {
              table_id: table.name,
              table_group: table.tbl_group,
              table_number: table.tbl_number,
              x: 0,
              y: 0
            })))
          } catch (error) {
            createError = error
          }
          floorPlanRecords = await getDocList('POS Reservation Floor Plan', {
            fields: ['name', 'table_id', 'table_group', 'x', 'y', 'w', 'h', 'x_percentage', 'y_percentage'],
            filters: [['table_id', 'in', tableRecords.map(table => table.name)]],
            orderBy: { field: 'modified', order: 'desc' },
            limit: 1000
          })
          const persistedTableIds = new Set(floorPlanRecords.map(position => position.table_id))
          const notPersisted = missingTables.filter(table => !persistedTableIds.has(table.name))
          if (notPersisted.length) {
            const detail = typeof createError === 'string' ? createError : createError?.message
            throw new Error(`Frappe did not save floor-plan records for: ${notPersisted.map(table => table.name).join(', ')}.${detail ? ` ${detail}` : ''}`)
          }
        } catch (error) {
          console.error('Unable to create missing POS Reservation Floor Plan records:', error)
          const detail = typeof error === 'string' ? error : error?.message
          scopeError.value = `Unable to create floor-plan records for ${missingTables.length} table(s). Check your Frappe create/read permission for POS Reservation Floor Plan.${detail ? ` ${detail}` : ''}`
          throw error
        }
      }
      const positions = floorPlanRecords.filter(position => tableIds.has(position.table_id))
      if (missingTables.length) {
        layoutNotice.value = `Created ${missingTables.length} missing floor-plan record(s) at x=0, y=0. Arrange them in Floor Designer.`
      } else if (positions.length) {
        layoutNotice.value = ''
      }
      const positionByTable = new Map()
      positions.forEach(position => {
        if (!positionByTable.has(position.table_id)) positionByTable.set(position.table_id, position)
      })
      const scopedFloors = groupRecords.map(group => {
        const groupTables = tableRecords.filter(table => table.tbl_group === group.name)
        const groupPositions = positions.filter(position => position.table_group === group.name)
        const maxPositionX = Math.max(1, ...groupPositions.map(position => Number(position.x) + Number(position.w || 0)))
        const maxPositionY = Math.max(1, ...groupPositions.map(position => Number(position.y) + Number(position.h || 0)))
        const tables = groupTables.map((table, index) => {
          const position = positionByTable.get(table.name)
          const fallbackX = 5 + (index % 8) * 11
          const fallbackY = 12 + Math.floor(index / 8) * 18
          const hasPlaceholderPosition = position &&
            Number(position.x) === 0 &&
            Number(position.y) === 0 &&
            (!Number(position.x_percentage) && !Number(position.y_percentage))
          const shape = String(table.shape || '').toLowerCase()
          const layoutTable = {
            id: table.name,
            label: table.tbl_number || table.name,
            room: group.table_group_name_en || group.name,
            capacity: null,
            positionDocName: position?.name || '',
            width: Number(position?.w) > 0 ? Number(position.w) : Number(table.width) || undefined,
            height: Number(position?.h) > 0 ? Number(position.h) : Number(table.height) || undefined,
            shape: shape === 'circle' || shape === 'round' ? 'round' : shape === 'rectangle' ? 'rectangle' : 'square',
            x: position && !hasPlaceholderPosition
              ? position.x_percentage !== null && position.x_percentage !== undefined && position.x_percentage !== ''
                ? Number(position.x_percentage)
                : Number(position.x) / maxPositionX * 100
              : fallbackX,
            y: position && !hasPlaceholderPosition
              ? position.y_percentage !== null && position.y_percentage !== undefined && position.y_percentage !== ''
                ? Number(position.y_percentage)
                : Number(position.y) / maxPositionY * 100
              : fallbackY,
            status: 'Available',
            rotation: 0,
            combinable: false
          }
          return layoutTable
        })
        const zoneRecord = zoneByGroup.get(group.name)
        const zoneName = zoneRecord?.zone_name || group.table_group_name_en || group.name
        tables.forEach(table => { table.room = zoneName })
        return {
          name: group.name,
          label: zoneName,
          tableGroup: group.name,
          rooms: [{
            name: zoneName,
            zoneDocName: zoneRecord?.name || '',
            type: zoneRecord?.zone_type || 'dining',
            x: Number(zoneRecord?.x ?? 1),
            y: Number(zoneRecord?.y ?? 1),
            width: Number(zoneRecord?.width) || 98,
            height: Number(zoneRecord?.height) || 98,
            background: zoneRecord?.background || '#f8fafc',
            desktopSize: zoneRecord?.desktop_size || 'custom',
            tables
          }]
        }
      })
      const liveFloorTables = scopedFloors.flatMap(floor => floor.rooms.flatMap(room => room.tables))
      const scopedBookings = mapFloorPlanReservations(branchReservations, liveFloorTables)

      floors.splice(0, floors.length, ...scopedFloors)
      bookings.value = scopedBookings
      mergePresets.value = []
      if (!scopedFloors.some(floor => floor.name === activeFloor.value)) {
        activeFloor.value = scopedFloors[0]?.name || ''
      }
      selectedTables.value = selectedTables.value.filter(id => tableIds.has(id))
      selectedDesignTable.value = null
      selectedDesignRoom.value = null
      updateTableStatusesForDate()
      scopeReady.value = true
    } catch (error) {
      if (!scopeError.value) {
        const detail = typeof error === 'string' ? error : error?.message
        scopeError.value = `Unable to load data for ${profileName}. Check Frappe permissions and the profile's table-group setup.${detail ? ` ${detail}` : ''}`
      }
      scopeReady.value = false
      throw error
    } finally {
      scopeLoading.value = false
    }
  }
  function updateTableStatusesForDate() {
    const dateBookings = bookings.value.filter(booking => booking.date === selectedDate.value)
    const dateSales = tableSales.value.filter(sale => sale.date === selectedDate.value)
    allTables.value.forEach(table => {
      const tableBookings = dateBookings.filter(booking => booking.tableIds?.includes(table.id))
      const reservations = tableBookings.filter(isFloorPlanReservation)
      const seatedReservations = tableBookings.filter(booking => statusCategory(booking) === 'Seated')
      const activeReservations = [...reservations, ...seatedReservations]
      const sales = dateSales.filter(sale => sale.tableId === table.id)
      const activeMergedGroupIds = new Set(tableBookings
        .filter(booking =>
          booking.tableIds?.length > 1 &&
          mergedFloorPlanReservationCategories.has(statusCategory(booking))
        )
        .flatMap(booking => booking.tableIds))
      const mergedGroupSales = dateSales.filter(sale => activeMergedGroupIds.has(sale.tableId))
      const occupiedSales = mergedGroupSales.length ? mergedGroupSales : sales
      const statusColors = [
        ...activeReservations.map(booking => ({
          background: booking.saleStatusBackground,
          priority: booking.saleStatusPriority
        })),
        ...sales.map(sale => ({
          background: sale.saleStatusBackground,
          priority: sale.saleStatusPriority
        }))
      ].filter(item => item.background)
      statusColors.sort((first, second) => {
        const firstPriority = Number(first.priority)
        const secondPriority = Number(second.priority)
        return (Number.isFinite(firstPriority) ? firstPriority : Number.MAX_SAFE_INTEGER)
          - (Number.isFinite(secondPriority) ? secondPriority : Number.MAX_SAFE_INTEGER)
      })

      table.reservations = activeReservations
      table.sales = sales
      table.occupiedSales = occupiedSales
      table.masterReservation = reservations.find(booking => booking.masterTable === table.id) || null
      table.masterSale = sales[0] || null
      table.status = sales.length || seatedReservations.length || mergedGroupSales.length
        ? 'Occupied'
        : reservations.length ? 'Reserved' : 'Available'
      table.statusBackground = table.status === 'Occupied'
        ? occupiedSales[0]?.saleStatusBackground || ''
        : statusColors[0]?.background || ''
      table.statusPriority = table.status === 'Occupied'
        ? occupiedSales[0]?.saleStatusPriority ?? null
        : statusColors[0]?.priority ?? null
    })
    const availableTableIds = new Set(
      allTables.value.filter(table => table.status === 'Available').map(table => table.id)
    )
    selectedTables.value = selectedTables.value.filter(id => availableTableIds.has(id))
  }
  watch(selectedDate, updateTableStatusesForDate)
  watch(selectedDate, () => {
    if (scopeReady.value && selectedPosProfile.value) {
      loadPosProfileScope(selectedPosProfile.value).catch(error =>
        console.error('Unable to reload reservations for selected date:', error)
      )
    }
  })
  function statusClass(status) {
    return String(status || '').toLowerCase().replace(/[^a-z]+/g, '-')
  }
  function tableBaseSize(table) {
    return {
      width: Number(table.width) || (table.shape === 'round' ? 68 : table.shape === 'rectangle' ? 100 : 67),
      height: Number(table.height) || (table.shape === 'round' ? 68 : 58)
    }
  }
  function tablePosition(table) {
    const { width, height } = tableBaseSize(table)
    const scaleX = table.scaleX || 1
    const scaleY = table.scaleY || 1
    return {
      left: `${table.x}%`,
      top: `${table.y}%`,
      width: `${width}px`,
      height: `${height}px`,
      transform: `rotate(${table.rotation || 0}deg) scale(${scaleX}, ${scaleY})`,
      transformOrigin: table.resizeOrigin || 'center'
    }
  }
  function tableResizeHandleStyle(table) {
    return {
      transform: `translate(-50%, -50%) scale(${1 / (table.scaleX || 1)}, ${1 / (table.scaleY || 1)})`
    }
  }
  function roomPosition(room) {
    const width = roomDisplayWidth(room)
    const height = roomDisplayHeight(room)
    return {
      left: `${room.x ?? 1}%`,
      top: `${room.y ?? 1}%`,
      width: `${width}%`,
      height: `${height}%`
    }
  }
  function roomSurfacePosition(room) {
    const scaleX = room.scaleX || 1
    const scaleY = room.scaleY || 1
    return {
      width: `${100 / scaleX}%`,
      height: `${100 / scaleY}%`,
      transform: `scale(${scaleX}, ${scaleY})`,
      transformOrigin: 'top left',
      backgroundColor: room.background || '#f8fafc'
    }
  }
  function roomDisplayWidth(room) {
    return Math.round((room.width ?? 98) * (room.scaleX || 1))
  }
  function roomDisplayHeight(room) {
    return Math.round((room.height ?? 96) * (room.scaleY || 1))
  }
  function setActiveFloor(name) {
    activeFloor.value = name
    selectedTables.value = []
    selectedDesignTable.value = null
    selectedDesignRoom.value = null
  }
  function toggleTable(table) {
    if (activeView.value === 'design') {
      selectedDesignTable.value = table
      return
    }
    if (table.status !== 'Available' && !selectedTables.value.includes(table.id)) return
    selectedTables.value = selectedTables.value.includes(table.id)
      ? selectedTables.value.filter(id => id !== table.id)
      : [...selectedTables.value, table.id]
  }
  function applyPreset(preset) {
    selectedTables.value = [...preset.tables]
  }
  function openBooking(walkIn = false, booking = null, tableIds = []) {
    bookingForm.editId = booking?.id || null
    bookingForm.type = walkIn ? 'Walk-in' : booking?.type || 'Reservation'
    bookingForm.guest = booking?.guest || ''
    bookingForm.phone = booking?.phone || ''
    bookingForm.email = booking?.email || ''
    bookingForm.party = booking?.party || 2
    bookingForm.date = booking?.date || (selectedDate.value < bookingCurrentDateKey.value ? bookingCurrentDateKey.value : selectedDate.value)
    bookingForm.time = booking?.time || '19:00'
    bookingForm.duration = booking?.duration || bookingDuration.value
    bookingForm.status = booking?.status || defaultReservationStatus(walkIn ? 'Seated' : 'Pending')
    bookingForm.specialRequests = booking?.specialRequests || ''
    const requestedIds = tableIds.length ? tableIds : booking?.tableIds || (booking?.tables || '').split(' + ')
    bookingSelectedTableIds.value = requestedIds.filter(id => allTables.value.some(table => table.id === id))
    bookingForm.table = bookingSelectedTableIds.value.join(' + ')
    bookingForm.masterTable = bookingSelectedTableIds.value.includes(booking?.masterTable)
      ? booking.masterTable
      : bookingSelectedTableIds.value[0] || ''
    const selectedFloorData = floors.find(floor => floor.rooms.some(room =>
      room.tables.some(table => bookingSelectedTableIds.value.includes(table.id))
    ))
    bookingFloor.value = selectedFloorData?.name || activeFloor.value
    bookingDialogStep.value = 1
    bookingDialogOpen.value = true
  }
  function setBookingStep(step) {
    if (step === 2 && !hasValidBookingDetails()) {
      showBookingValidationError()
      return
    }
    bookingDialogStep.value = step
  }
  function hasValidBookingDetails() {
    return Boolean(
      bookingForm.guest.trim() &&
      (bookingForm.editId ? isBookingDateTimeValid() : isBookingDateTimeFuture()) &&
      bookingForm.party >= 1 &&
      bookingForm.party <= maxPartySize.value
    )
  }
  function showBookingValidationError() {
    const scheduleIsValid = bookingForm.editId ? isBookingDateTimeValid() : isBookingDateTimeFuture()
    showToast(scheduleIsValid
      ? 'Complete the guest and schedule details first'
      : bookingForm.editId
        ? 'Enter a valid booking date and time'
        : 'Booking date and time must be later than the current time')
  }
  function toggleBookingTable(table) {
    const isSelected = bookingSelectedTableIds.value.includes(table.id)
    if (!isSelected && table.status !== 'Available') return

    bookingSelectedTableIds.value = isSelected
      ? bookingSelectedTableIds.value.filter(id => id !== table.id)
      : [...bookingSelectedTableIds.value, table.id]
    bookingForm.table = bookingSelectedTableIds.value.join(' + ')
    if (!bookingSelectedTableIds.value.includes(bookingForm.masterTable)) {
      bookingForm.masterTable = bookingSelectedTableIds.value[0] || ''
    }
  }
  async function saveBookingUnassigned() {
    if (!hasValidBookingDetails()) {
      showBookingValidationError()
      return
    }
    bookingSelectedTableIds.value = []
    bookingForm.table = ''
    bookingForm.masterTable = ''
    await saveBooking()
  }
  async function saveBooking() {
    if (!(bookingForm.editId ? isBookingDateTimeValid() : isBookingDateTimeFuture())) {
      showBookingValidationError()
      bookingDialogStep.value = 1
      return
    }
    if (bookingSelectedTableIds.value.length && !bookingCanConfirm.value) {
      bookingDialogStep.value = 2
      showToast('Selected table capacity is below the party size')
      return
    }
    const current = bookings.value.find(item => item.id === bookingForm.editId)
    const backendStatus = current?.status === bookingForm.status
      ? current.backendStatus
      : findBackendReservationStatus(bookingForm.status)
    if (!backendStatus) {
      showToast(`Frappe has no reservation status matching "${bookingForm.status}"`)
      return
    }
    const assignedTables = allTables.value.filter(table => bookingSelectedTableIds.value.includes(table.id))
    const payload = {
      property: selectedBusinessBranch.value,
      reservation_date: bookingForm.date,
      arrival_date: bookingForm.date,
      arrival_time: `${bookingForm.time}:00`,
      check_out_time: `${addMinutes(bookingForm.time, bookingForm.duration)}:00`,
      reservation_status: backendStatus,
      total_guest: Number(bookingForm.party),
      table_id: bookingForm.masterTable || '',
      tables: assignedTables
        .filter(table => table.id !== bookingForm.masterTable)
        .map(table => ({ table_id: table.id })),
      guest_name: bookingForm.guest.trim(),
      custom_guest_name: bookingForm.guest.trim(),
      phone_number: bookingForm.phone,
      email_address: bookingForm.email,
      note: bookingForm.specialRequests
    }
    if (bookingForm.editId) payload.name = bookingForm.editId
    try {
      await createUpdateDoc('POS Reservation', payload, 'Booking saved')
    } catch (error) {
      console.error('Unable to save POS Reservation:', error)
      showToast(`Unable to save booking: ${error.message || 'Frappe rejected the request'}`)
      return
    }
    bookingDialogOpen.value = false
    try {
      await loadPosProfileScope(selectedPosProfile.value)
    } catch (error) {
      console.error('Booking saved, but the refreshed POS Profile data could not be loaded:', error)
      showToast('Booking saved, but refreshing the current view failed')
    }
  }
  function addMinutes(time, minutes) {
    const [hours, mins] = time.split(':').map(Number)
    const total = ((hours * 60 + mins + Number(minutes)) % 1440 + 1440) % 1440
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
  }
  async function changeStatus(booking, status, reason = '', schedule = null) {
    const backendStatus = findBackendReservationStatus(status)
    if (!backendStatus) {
      showToast(`Frappe has no reservation status matching "${status}"`)
      return
    }
    const updatedCategory = normalizeReservationStatus(backendStatus)
    const updateFields = { reservation_status: backendStatus, status: backendStatus }
    let updatedSchedule = null
    if (updatedCategory === 'Confirmed' && schedule) {
      const date = String(schedule.date || '').trim()
      const time = String(schedule.time || '').trim()
      const [year, month, day] = date.split('-').map(Number)
      const parsedDate = new Date(year, month - 1, day)
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        parsedDate.getFullYear() === year &&
        parsedDate.getMonth() === month - 1 &&
        parsedDate.getDate() === day
      if (!validDate || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
        showToast('Choose a valid reservation date and arrival time')
        return
      }
      const duration = Number(booking.duration) > 0 ? Number(booking.duration) : bookingDuration.value
      const endTime = addMinutes(time, duration)
      updatedSchedule = { date, time, endTime, duration }
      Object.assign(updateFields, {
        reservation_date: date,
        arrival_date: date,
        arrival_time: `${time}:00`,
        check_out_time: `${endTime}:00`
      })
    }
    if (reason) {
      updateFields.workflow_reason = reason
      if (updatedCategory === 'Cancelled') updateFields.cancelled_note = reason
    }
    let statusFieldsSaved = false
    try {
      const currentDoc = await getDoc('POS Reservation', booking.id)
      const currentWorkflowState = String(currentDoc.workflow_state || '').trim()
      const statusRecord = reservationStatuses.value.find(item => item.name === backendStatus)
      const targetWorkflowStates = [
        backendStatus,
        statusRecord?.reservation_status,
        updatedCategory
      ].filter(Boolean)
      const workflowAlreadyAtTarget = currentWorkflowState && (
        targetWorkflowStates.includes(currentWorkflowState) ||
        normalizeReservationStatus(currentWorkflowState) === updatedCategory
      )
      let workflowTransition = null
      if (!workflowAlreadyAtTarget) {
        const transitionResponse = await getWorkflowTransitions(currentDoc)
        const transitions = Array.isArray(transitionResponse)
          ? transitionResponse
          : Array.isArray(transitionResponse?.message) ? transitionResponse.message : []
        workflowTransition = transitions.find(transition =>
          targetWorkflowStates.includes(transition.next_state)
        ) || transitions.find(transition =>
          transition.next_state &&
          normalizeReservationStatus(transition.next_state) === updatedCategory
        ) || transitions.find(transition =>
          transition.action &&
          normalizeReservationStatus(transition.action) === updatedCategory
        )
        if (!workflowTransition) {
          showToast(`No workflow transition is available to set this booking to ${statusRecord?.reservation_status || updatedCategory}`)
          return
        }
      }

      await updateDoc('POS Reservation', booking.id, updateFields, 'Booking status updated', false)
      statusFieldsSaved = true
      let workflowState = currentWorkflowState
      if (workflowTransition) {
        const updatedDoc = await getDoc('POS Reservation', booking.id)
        const workflowResult = await applyWorkflow(updatedDoc, workflowTransition.action)
        const workflowDoc = workflowResult?.message || workflowResult
        workflowState = workflowDoc?.workflow_state || workflowTransition.next_state || ''
      }
      window.postMessage('show_success|Booking status updated', '*')
      booking.backendStatus = backendStatus
      booking.status = backendStatus
      booking.statusCategory = updatedCategory
      booking.workflowState = workflowState
      if (booking.source) {
        booking.source.reservation_status = backendStatus
        booking.source.status = backendStatus
        booking.source.workflow_state = workflowState
      }
      if (updatedSchedule) {
        Object.assign(booking, updatedSchedule)
        if (booking.source) {
          booking.source.reservation_date = updatedSchedule.date
          booking.source.arrival_date = updatedSchedule.date
          booking.source.arrival_time = `${updatedSchedule.time}:00`
          booking.source.check_out_time = `${updatedSchedule.endTime}:00`
        }
      }
      if (reason) {
        booking.workflowReason = reason
        if (booking.source) {
          booking.source.workflow_reason = reason
          if (updatedCategory === 'Cancelled') booking.source.cancelled_note = reason
        }
      }
      const scopedBooking = bookings.value.find(item => item.id === booking.id)
      if (scopedBooking) {
        scopedBooking.backendStatus = backendStatus
        scopedBooking.status = backendStatus
        scopedBooking.statusCategory = booking.statusCategory
        scopedBooking.workflowState = workflowState
        scopedBooking.workflowReason = booking.workflowReason
        if (updatedSchedule) Object.assign(scopedBooking, updatedSchedule)
      }
      updateTableStatuses(booking)
      updateTableStatusesForDate()
      await refreshLiveFloorPlan()
    } catch (error) {
      console.error('Unable to update POS Reservation status:', error)
      if (statusFieldsSaved) await refreshLiveFloorPlan()
      showToast(`Unable to update booking: ${error.message || 'Frappe rejected the request'}`)
    }
  }
  function updateTableStatuses(booking, previousTableIds = []) {
    const tableIds = new Set([
      ...previousTableIds,
      ...(booking.tableIds || booking.tables.split(' + ').filter(id => id !== 'Unassigned'))
    ])
    allTables.value.forEach(table => {
      if (!tableIds.has(table.id)) return
      const activeBookings = bookings.value.filter(item =>
        item.id !== booking.id &&
        isFloorPlanReservation(item) &&
        (item.tableIds || item.tables.split(' + ')).includes(table.id)
      )
      if (isFloorPlanReservation(booking) &&
        (booking.tableIds || booking.tables.split(' + ')).includes(table.id)) {
        activeBookings.push(booking)
      }
      table.status = activeBookings.some(item => statusCategory(item) === 'Seated')
        ? 'Occupied'
        : activeBookings.length ? 'Reserved' : 'Available'
    })
  }
  function assignBooking(booking) {
    openBooking(false, booking)
    setBookingStep(2)
  }
  function tableCountForFloor(floor) {
    return floor.rooms.reduce((count, room) => count + room.tables.length, 0)
  }
  function selectDesignRoom(room) {
    selectedDesignRoom.value = room
    selectedDesignRoomName.value = room.name
    selectedDesignTable.value = null
  }
  function renameDesignRoom(room) {
    const previousName = selectedDesignRoomName.value
    const nextName = room.name.trim()
    const duplicate = floors.some(floor => floor.rooms.some(candidate =>
      candidate !== room && candidate.name.toLowerCase() === nextName.toLowerCase()
    ))
    if (!nextName || duplicate) {
      room.name = previousName
      showToast(nextName ? 'Zone name must be unique' : 'Zone name cannot be empty')
      return
    }
    room.name = nextName
    if (previousName !== nextName) {
      allTables.value.forEach(table => {
        if (table.room === previousName) table.room = nextName
      })
      bookings.value.forEach(booking => {
        if (booking.room === previousName) booking.room = nextName
      })
      selectedDesignRoomName.value = nextName
    }
  }
  function clampRoomPosition(room, workspaceWidth = 100, workspaceHeight = 100) {
    room.x = Math.min(Math.max(0, workspaceWidth - roomDisplayWidth(room)), Math.max(0, Number(room.x) || 0))
    room.y = Math.min(Math.max(0, workspaceHeight - roomDisplayHeight(room)), Math.max(0, Number(room.y) || 0))
  }
  function setRoomSize(room, dimension, value, workspaceWidth = 100, workspaceHeight = 100) {
    const workspaceSize = dimension === 'width'
      ? workspaceWidth - (Number(room.x) || 0)
      : workspaceHeight - (Number(room.y) || 0)
    const size = Math.min(Math.max(15, workspaceSize), Math.max(15, Number(value) || 15))
    if (dimension === 'width') {
      room.scaleX = size / (room.width || 98)
    } else {
      room.scaleY = size / (room.height || 96)
    }
    clampRoomPosition(room, workspaceWidth, workspaceHeight)
  }
  function moveTableToRoom(table) {
    const fromRoom = currentFloor.value.rooms.find(room => room.tables.includes(table))
    const toRoom = currentFloor.value.rooms.find(room => room.name === table.room)
    if (fromRoom && toRoom && fromRoom !== toRoom) {
      fromRoom.tables.splice(fromRoom.tables.indexOf(table), 1)
      toRoom.tables.push(table)
    }
  }
  function deleteTable() {
    const table = selectedDesignTable.value
    if (!table) return
    const room = currentFloor.value.rooms.find(item => item.tables.includes(table))
    if (room) room.tables.splice(room.tables.indexOf(table), 1)
    selectedTables.value = selectedTables.value.filter(id => id !== table.id)
    selectedDesignTable.value = null
    showToast('Table removed from floor')
  }
  function startTableDrag(event, table) {
    if (event.button !== 0) return
    event.preventDefault()
    selectedDesignRoom.value = null
    selectedDesignTable.value = table
    dragState = { table, x: event.clientX, y: event.clientY, startX: table.x, startY: table.y, roomElement: event.currentTarget.closest('.designer-room') }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function startTableResize(event, table, handle) {
    if (event.button !== 0) return
    event.preventDefault()
    selectedDesignRoom.value = null
    selectedDesignTable.value = table
    const { width, height } = tableBaseSize(table)
    const transformOrigins = {
      nw: '100% 100%',
      n: '50% 100%',
      ne: '0% 100%',
      e: '0% 50%',
      se: '0% 0%',
      s: '50% 0%',
      sw: '100% 0%',
      w: '100% 50%'
    }
    table.resizeOrigin = transformOrigins[handle] || 'center'
    dragState = {
      table,
      x: event.clientX,
      y: event.clientY,
      startWidth: width * (table.scaleX || 1),
      startHeight: height * (table.scaleY || 1),
      baseWidth: width,
      baseHeight: height,
      handle,
      roomElement: event.currentTarget.closest('.designer-room'), resizing: true
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function roomWorkspaceBounds(canvasElement) {
    const viewport = canvasElement?.parentElement
    const width = Math.max(FLOOR_MAP_WIDTH, viewport?.clientWidth || 0, canvasElement?.clientWidth || 0)
    const height = Math.max(FLOOR_MAP_HEIGHT, viewport?.clientHeight || 0, canvasElement?.clientHeight || 0)
    return {
      width: Math.min(MAX_ZONE_CANVAS_PERCENT, width / FLOOR_MAP_WIDTH * 100),
      height: Math.min(MAX_ZONE_CANVAS_PERCENT, height / FLOOR_MAP_HEIGHT * 100)
    }
  }
  function startRoomDrag(event, room) {
    if (event.button !== 0) return
    selectDesignRoom(room)
    const canvasElement = event.currentTarget.closest('.designer-map')
    dragState = {
      room,
      x: event.clientX,
      y: event.clientY,
      startX: room.x,
      startY: room.y,
      canvasElement,
      workspace: roomWorkspaceBounds(canvasElement)
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function startRoomResize(event, room, handle) {
    if (event.button !== 0) return
    selectDesignRoom(room)
    const canvasElement = event.currentTarget.closest('.designer-map')
    dragState = {
      room,
      resizing: true,
      x: event.clientX,
      y: event.clientY,
      startX: room.x,
      startY: room.y,
      startWidth: roomDisplayWidth(room),
      startHeight: roomDisplayHeight(room),
      handle,
      canvasElement,
      workspace: roomWorkspaceBounds(canvasElement)
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function moveDraggedTable(event) {
    if (!dragState) return
    if (dragState.room) {
      if (!dragState.canvasElement) return
      if (dragState.resizing) {
        const horizontalDirection = dragState.handle.includes('e') ? 1 : dragState.handle.includes('w') ? -1 : 0
        const verticalDirection = dragState.handle.includes('s') ? 1 : dragState.handle.includes('n') ? -1 : 0
        const width = Math.min(dragState.workspace.width - dragState.startX, Math.max(15, dragState.startWidth + horizontalDirection * (event.clientX - dragState.x) / FLOOR_MAP_WIDTH * 100))
        const height = Math.min(dragState.workspace.height - dragState.startY, Math.max(15, dragState.startHeight + verticalDirection * (event.clientY - dragState.y) / FLOOR_MAP_HEIGHT * 100))
        dragState.room.desktopSize = 'custom'
        dragState.room.scaleX = width / (dragState.room.width || 98)
        dragState.room.scaleY = height / (dragState.room.height || 96)
        dragState.room.x = horizontalDirection < 0 ? dragState.startX + dragState.startWidth - width : dragState.startX
        dragState.room.y = verticalDirection < 0 ? dragState.startY + dragState.startHeight - height : dragState.startY
        clampRoomPosition(dragState.room, dragState.workspace.width, dragState.workspace.height)
        return
      }
      const deltaX = (event.clientX - dragState.x) / FLOOR_MAP_WIDTH * 100
      const deltaY = (event.clientY - dragState.y) / FLOOR_MAP_HEIGHT * 100
      dragState.room.x = Math.min(dragState.workspace.width - roomDisplayWidth(dragState.room), Math.max(0, Math.round((dragState.startX + deltaX) / 2) * 2))
      dragState.room.y = Math.min(dragState.workspace.height - roomDisplayHeight(dragState.room), Math.max(0, Math.round((dragState.startY + deltaY) / 2) * 2))
      return
    }
    if (!dragState.roomElement) return
    if (dragState.resizing) {
      const radians = (dragState.table.rotation || 0) * Math.PI / 180
      const deltaX = event.clientX - dragState.x
      const deltaY = event.clientY - dragState.y
      const localDeltaX = deltaX * Math.cos(radians) + deltaY * Math.sin(radians)
      const localDeltaY = -deltaX * Math.sin(radians) + deltaY * Math.cos(radians)
      const horizontalDirection = dragState.handle.includes('e') ? 1 : dragState.handle.includes('w') ? -1 : 0
      const verticalDirection = dragState.handle.includes('s') ? 1 : dragState.handle.includes('n') ? -1 : 0
      const widthDelta = horizontalDirection * localDeltaX
      const heightDelta = verticalDirection * localDeltaY
      const width = dragState.startWidth + widthDelta
      const height = dragState.startHeight + heightDelta
      if (dragState.table.shape === 'round') {
        const diameterDelta = horizontalDirection && verticalDirection
          ? (widthDelta + heightDelta) / 2
          : horizontalDirection ? widthDelta : heightDelta
        const diameter = Math.min(140, Math.max(50, Math.round((dragState.startWidth + diameterDelta) / 10) * 10))
        dragState.table.scaleX = diameter / dragState.baseWidth
        dragState.table.scaleY = diameter / dragState.baseHeight
      } else {
        const resizedWidth = horizontalDirection
          ? Math.min(180, Math.max(50, Math.round(width / 10) * 10))
          : dragState.startWidth
        const resizedHeight = verticalDirection
          ? Math.min(140, Math.max(45, Math.round(height / 10) * 10))
          : dragState.startHeight
        dragState.table.scaleX = resizedWidth / dragState.baseWidth
        dragState.table.scaleY = resizedHeight / dragState.baseHeight
      }
      return
    }
    const bounds = dragState.roomElement.getBoundingClientRect()
    const deltaX = (event.clientX - dragState.x) / bounds.width * 100
    const deltaY = (event.clientY - dragState.y) / bounds.height * 100
    const tableBounds = tablePositionBounds(dragState.table, bounds)
    dragState.table.x = Math.min(tableBounds.maxX, Math.max(tableBounds.minX, dragState.startX + deltaX))
    dragState.table.y = Math.min(tableBounds.maxY, Math.max(tableBounds.minY, dragState.startY + deltaY))
  }
  function tablePositionBounds(table, roomBounds) {
    if (!roomBounds.width || !roomBounds.height) {
      return { minX: 0, minY: 0, maxX: 100, maxY: 100 }
    }

    const { width: baseWidth, height: baseHeight } = tableBaseSize(table)
    const width = baseWidth * (table.scaleX || 1)
    const height = baseHeight * (table.scaleY || 1)
    const radians = (table.rotation || 0) * Math.PI / 180
    const rotatedWidth = Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians))
    const rotatedHeight = Math.abs(width * Math.sin(radians)) + Math.abs(height * Math.cos(radians))
    const minX = Math.max(0, (rotatedWidth - width) / 2 / roomBounds.width * 100)
    const minY = Math.max(0, (rotatedHeight - height) / 2 / roomBounds.height * 100)
    const maxX = Math.max(minX, (roomBounds.width - (rotatedWidth + width) / 2) / roomBounds.width * 100)
    const maxY = Math.max(minY, (roomBounds.height - (rotatedHeight + height) / 2) / roomBounds.height * 100)

    return { minX, minY, maxX, maxY }
  }
  function endTableDrag() {
    if (dragState?.table) dragState.table.resizeOrigin = null
    dragState = null
  }
  function addMergePreset() {
    const tables = selectedDesignTable.value ? [selectedDesignTable.value.id] : ['T01', 'T02']
    mergePresets.value.push({
      name: `Custom group ${mergePresets.value.length + 1}`,
      tables,
      master: tables[0],
      capacity: allTables.value.filter(table => tables.includes(table.id)).reduce((sum, table) => sum + table.capacity, 0)
    })
    showToast('Combination added')
  }
  function removeMergePreset(preset) {
    mergePresets.value.splice(mergePresets.value.indexOf(preset), 1)
  }
  async function saveLayout() {
    const floor = currentFloor.value
    const tables = floor.rooms.flatMap(room => room.tables)
    const zone = floor.rooms[0]
    if (!floor.tableGroup || !zone) {
      showToast('Cannot save: this table group has no floor zone')
      return
    }
    const tablesWithoutPosition = tables.filter(table => !table.positionDocName)
    if (tablesWithoutPosition.length) {
      showToast(`Cannot save: ${tablesWithoutPosition.length} table(s) have no POS Reservation Floor Plan record`)
      return
    }

    layoutSaving.value = true
    try {
      const tablePositionSaves = tables.map(table => {
        const { width, height } = tableBaseSize(table)
        const xPercentage = Math.min(100, Math.max(0, Number(table.x) || 0))
        const yPercentage = Math.min(100, Math.max(0, Number(table.y) || 0))
        return updateDoc('POS Reservation Floor Plan', table.positionDocName, {
          table_id: table.id,
          table_group: floor.tableGroup,
          table_number: table.label || table.id,
          x: Math.round(xPercentage / 100 * 1024),
          y: Math.round(yPercentage / 100 * 768),
          w: Math.round(width * (table.scaleX || 1)),
          h: Math.round(height * (table.scaleY || 1)),
          x_percentage: Number(xPercentage.toFixed(2)),
          y_percentage: Number(yPercentage.toFixed(2))
        }, '', false)
      })
      const zoneData = {
        table_group: floor.tableGroup,
        zone_name: zone.name,
        zone_type: zone.type || 'dining',
        x: Number(zone.x) || 0,
        y: Number(zone.y) || 0,
        width: roomDisplayWidth(zone),
        height: roomDisplayHeight(zone),
        background: zone.background || '#f8fafc',
        desktop_size: zone.desktopSize || 'custom'
      }
      const zoneSave = zone.zoneDocName
        ? updateDoc('POS Reservation Floor Zone', zone.zoneDocName, zoneData, '', false)
        : createDoc('POS Reservation Floor Zone', zoneData).then(doc => {
          zone.zoneDocName = doc.name
        })
      await Promise.all([...tablePositionSaves, zoneSave])
      showToast(`Saved zone and ${tables.length} table position${tables.length === 1 ? '' : 's'} for ${floor.label || floor.name}`)
    } catch (error) {
      console.error(`Unable to save the ${floor.label || floor.name} floor-plan layout:`, error)
      const detail = typeof error === 'string' ? error : error?.message
      showToast(`Unable to save floor-plan layout${detail ? `: ${detail}` : '. Check Frappe write permission for POS Reservation Floor Zone and POS Reservation Floor Plan.'}`)
    } finally {
      layoutSaving.value = false
    }
  }
  function saveSettings() {
    showToast('Booking settings are not persisted to Frappe yet')
  }
  function showToast(message) {
    toastMessage.value = message
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { toastMessage.value = '' }, 2600)
  }

  return reactive({
    navigation,
    activeView,
    themeMode,
    activeFloor,
    selectedTables,
    selectedDate,
    mergedTableGroups,
    activeFilter,
    searchQuery,
    listFilters,
    appliedListFilters,
    bookingDialogOpen,
    bookingDialogStep,
    bookingFloor,
    bookingSelectedTableIds,
    toastMessage,
    selectedDesignTable,
    selectedDesignRoom,
    bookingDuration,
    slotInterval,
    maxPartySize,
    allowOnlineBookings,
    autoAssignTables,
    floors,
    bookings,
    tableSales,
    loadReservationSale,
    loadSaleReceiptTemplate,
    liveFloorPlanRefreshing,
    reservationListBookings,
    reservationListTotal,
    reservationListHasMore,
    reservationListLoading,
    reservationListError,
    mergePresets,
    openingHours,
    statusFilters,
    reservationStatusOptions,
    workflowStatusOptions,
    reservationMetaFields,
    reservationFilterFields,
    reservationColumnOptions,
    selectedListFilterCount,
    currentTitle,
    currentFloor,
    allTables,
    floorTableCount,
    physicalTableCount,
    totalCapacity,
    getListFieldValue,
    loadReservationList,
    addListFilter,
    applyListFilters,
    clearListFilters,
    selectedDateBookings,
    unassignedBookings,
    selectedTable,
    selectedCapacity,
    bookingFloorData,
    bookingSelectedTables,
    bookingSelectedCapacity,
    bookingCapacityUnknown,
    bookingCurrentDateKey,
    bookingCurrentDateTime,
    bookingMinimumTime,
    bookingDateTimeIsFuture,
    bookingCanConfirm,
    bookingCanSave,
    upcomingCount,
    seatedCount,
    reservedCount,
    availableTableCount,
    completedCount,
    cancelledCount,
    noShowCount,
    bookingForm,
    statusClass,
    statusCategory,
    statusStyle,
    roomPosition,
    roomSurfacePosition,
    roomDisplayWidth,
    roomDisplayHeight,
    tablePosition,
    tableResizeHandleStyle,
    setActiveFloor,
    toggleTable,
    applyPreset,
    openBooking,
    setBookingStep,
    assignBooking,
    toggleBookingTable,
    saveBookingUnassigned,
    saveBooking,
    addMinutes,
    changeStatus,
    updateTableStatuses,
    tableCountForFloor,
    businessBranches,
    posProfiles,
    businessBranchOptions,
    posProfileOptions,
    selectedBusinessBranch,
    selectedPosProfile,
    scopeLoading,
    scopeReady,
    scopeError,
    layoutNotice,
    layoutSaving,
    loadBusinessBranches,
    loadBusinessBranchScope,
    loadPosProfileScope,
    refreshLiveFloorPlan,
    selectDesignRoom,
    renameDesignRoom,
    clampRoomPosition,
    setRoomSize,
    moveTableToRoom,
    deleteTable,
    startTableDrag,
    startTableResize,
    startRoomDrag,
    startRoomResize,
    moveDraggedTable,
    endTableDrag,
    addMergePreset,
    removeMergePreset,
    saveLayout,
    saveSettings,
    showToast
  })
}
