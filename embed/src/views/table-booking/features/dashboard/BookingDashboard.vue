<template>
  <div class="feature-view">
    <div class="page-heading">
      <div><p class="eyebrow" aria-live="polite">{{ formattedSelectedDate }}</p><h1>Booking Dashboard</h1><p class="subheading">A clear view of reservations and service.</p></div>
      <div class="page-heading-actions">
        <div class="dashboard-date-navigation" aria-label="Change dashboard date">
          <button type="button" class="button button-light dashboard-date-arrow" aria-label="Previous month" title="Previous month" @click="shiftSelectedDate(-1, 'month')"><i class="pi pi-angle-double-left" aria-hidden="true"></i></button>
          <button type="button" class="button button-light dashboard-date-arrow" aria-label="Previous day" title="Previous day" @click="shiftSelectedDate(-1)"><i class="pi pi-angle-left" aria-hidden="true"></i></button>
          <button type="button" class="button button-light dashboard-today-button" :disabled="isToday" @click="selectToday">Today</button>
          <button type="button" class="button button-light dashboard-date-arrow" aria-label="Next day" title="Next day" @click="shiftSelectedDate(1)"><i class="pi pi-angle-right" aria-hidden="true"></i></button>
          <button type="button" class="button button-light dashboard-date-arrow" aria-label="Next month" title="Next month" @click="shiftSelectedDate(1, 'month')"><i class="pi pi-angle-double-right" aria-hidden="true"></i></button>
        </div>
        <button class="button button-primary dashboard-add-booking" @click="openBooking()"><i class="pi pi-plus"></i> Add booking</button>
      </div>
    </div>
    <section class="stats-grid">
      <button type="button" class="stat-card dashboard-kpi-card dashboard-kpi-bookings" aria-controls="dashboard-kpi-drawer" aria-haspopup="dialog" :aria-expanded="activeKpi === 'bookings'" @click="openKpiDrawer('bookings', $event)">
        <span>Bookings on selected date</span><div><strong>{{ selectedDateBookings.length }}</strong><small>{{ upcomingCount }} upcoming</small></div><i class="pi pi-calendar stat-icon" aria-hidden="true"></i>
      </button>
      <button type="button" class="stat-card dashboard-kpi-card dashboard-kpi-seated" aria-controls="dashboard-kpi-drawer" aria-haspopup="dialog" :aria-expanded="activeKpi === 'seated'" @click="openKpiDrawer('seated', $event)">
        <span>Occupied / seated now</span><div><strong class="green-text">{{ seatedCount }}</strong><small>{{ reservedCount }} reserved</small></div><i class="pi pi-users stat-icon" aria-hidden="true"></i>
      </button>
      <button type="button" class="stat-card dashboard-kpi-card dashboard-kpi-available" aria-controls="dashboard-kpi-drawer" aria-haspopup="dialog" :aria-expanded="activeKpi === 'available'" @click="openKpiDrawer('available', $event)">
        <span>Available tables now</span><div><strong>{{ availableTableCount }}</strong><small>of {{ physicalTableCount }} active</small></div><i class="pi pi-th-large stat-icon" aria-hidden="true"></i>
      </button>
      <button
        type="button"
        class="stat-card dashboard-kpi-card dashboard-kpi-unassigned"
        aria-controls="dashboard-kpi-drawer"
        aria-haspopup="dialog"
        :aria-expanded="activeKpi === 'unassigned'"
        @click="openKpiDrawer('unassigned', $event)"
      >
        <span>Unassigned bookings</span><div><strong>{{ unassignedBookings.length }}</strong><small>need a table</small></div><i class="pi pi-user stat-icon" aria-hidden="true"></i>
      </button>
      <button type="button" class="stat-card dashboard-kpi-card dashboard-kpi-completed" aria-controls="dashboard-kpi-drawer" aria-haspopup="dialog" :aria-expanded="activeKpi === 'completed'" @click="openKpiDrawer('completed', $event)">
        <span>Completed / cancellations</span><div><strong>{{ completedCount }}</strong><small class="red-text">{{ cancelledCount }} cancelled · {{ noShowCount }} no-show</small></div><i class="pi pi-check-circle stat-icon" aria-hidden="true"></i>
      </button>
    </section>

    <section class="panel booking-panel">
      <div class="booking-toolbar">
        <div class="status-tabs"><button v-for="status in statusFilters" :key="status.value" :class="{ selected: activeFilter === status.value }" @click="activeFilter = status.value">{{ status.label }}</button></div>
        <div class="toolbar-actions">
          <button class="button button-light" @click="listSettingsOpen = !listSettingsOpen"><i class="pi pi-cog"></i> List settings</button>
        </div>
      </div>
      <div class="filter-row">
        <label class="search-field"><i class="pi pi-search"></i><input v-model="searchQuery" placeholder="Search ref, guest name, or phone..." aria-label="Search bookings"></label>
        <div class="booking-filter-anchor">
          <button ref="filterTrigger" class="button button-light list-filter-toggle" :class="{ 'button-selected': filterPanelOpen }" :aria-expanded="filterPanelOpen" @click="filterPanelOpen = !filterPanelOpen">
            <i class="pi pi-filter"></i> Filter <span v-if="selectedListFilterCount">{{ selectedListFilterCount }}</span>
          </button>
          <div v-if="filterPanelOpen" ref="filterPopover" class="booking-list-filter-popover">
            <div class="booking-list-filter-heading"><strong>Filters</strong><button class="icon-button" aria-label="Close filters" @click="filterPanelOpen = false"><i class="pi pi-times"></i></button></div>
            <div v-for="(filter, index) in listFilters" :key="filter.id" class="booking-list-filter-row">
              <ThemedSelect
                :model-value="filter.field"
                :options="filterFieldOptions"
                aria-label="Filter field"
                @update:model-value="value => updateFilterField(filter, value)"
              />
              <ThemedSelect
                :model-value="filter.operator"
                :options="getFilterOperatorOptions(filter)"
                aria-label="Filter operator"
                @update:model-value="value => updateFilterOperator(filter, value)"
              />
              <template v-if="!['is set', 'is not set'].includes(filter.operator)">
                <div class="booking-list-filter-values" :class="{ 'has-range': filter.operator === 'between' }">
                  <ThemedSelect
                    v-if="getFilterValueOptions(filter).length"
                    v-model="filter.value"
                    :options="getFilterValueOptions(filter)"
                    aria-label="Filter value"
                  />
                  <BookingDatePicker
                    v-else-if="filterInputType(filter) === 'date'"
                    v-model="filter.value"
                    class="booking-list-filter-date"
                    calendar-class="booking-list-filter-calendar"
                    :aria-label="`Value for ${getFilterFieldLabel(filter.field)}`"
                  />
                  <input
                    v-else
                    v-model="filter.value"
                    class="booking-filter-input"
                    :type="filterInputType(filter)"
                    :aria-label="`Value for ${getFilterFieldLabel(filter.field)}`"
                  >
                  <input
                    v-if="filter.operator === 'between' && filterInputType(filter) !== 'date'"
                    v-model="filter.value2"
                    class="booking-filter-input"
                    :type="filterInputType(filter)"
                    :aria-label="`End value for ${getFilterFieldLabel(filter.field)}`"
                  >
                  <BookingDatePicker
                    v-else-if="filter.operator === 'between'"
                    v-model="filter.value2"
                    class="booking-list-filter-date"
                    calendar-class="booking-list-filter-calendar"
                    :aria-label="`End date for ${getFilterFieldLabel(filter.field)}`"
                  />
                </div>
              </template>
              <button class="icon-button" :aria-label="`Remove filter ${index + 1}`" @click="removeListFilter(index)"><i class="pi pi-times"></i></button>
            </div>
            <div class="booking-list-filter-actions">
              <button class="text-button" @click="addListFilter"><i class="pi pi-plus"></i> Add a filter</button>
              <span></span>
              <button class="button button-light" @click="clearListFilters">Clear filters</button>
              <button class="button button-primary" @click="applyDashboardFilters">Apply filters</button>
            </div>
          </div>
        </div>
        <button
          type="button"
          class="button button-light booking-list-refresh"
          :disabled="reservationListLoading || !scopeReady"
          :aria-busy="reservationListLoading"
          :title="reservationListLoading ? 'Refreshing booking list' : 'Refresh booking list'"
          @click="reloadReservationList"
        >
          <i class="pi pi-refresh" :class="{ 'pi-spin': reservationListLoading }" aria-hidden="true"></i>
          <span>Refresh</span>
        </button>
      </div>
      <div class="table-scroll">
        <table class="booking-table">
          <thead>
            <tr>
              <th class="booking-row-number-column">No</th>
              <th
                v-for="field in visibleColumnFields"
                :key="field.fieldname"
                :data-booking-column="field.fieldname"
                :class="{ 'booking-column-drop-target': dragOverColumnField === field.fieldname }"
                :aria-sort="sortAriaValue(field.fieldname)"
              >
                <div class="booking-column-heading">
                  <button
                    v-if="!isCompactViewport"
                    class="booking-column-drag-handle"
                    type="button"
                    :aria-label="'Move ' + (field.label || field.fieldname) + ' column'"
                    title="Drag to reorder"
                    @pointerdown.prevent="startColumnDrag(field.fieldname, $event)"
                  ><i class="pi pi-bars" aria-hidden="true"></i></button>
                  <button
                    class="booking-column-sort"
                    type="button"
                    :aria-pressed="sortField === field.fieldname"
                    @click="sortByColumn(field.fieldname)"
                  >
                    <span>{{ field.label || field.fieldname }}</span>
                    <i :class="sortIcon(field.fieldname)" aria-hidden="true"></i>
                  </button>
                </div>
              </th>
              <th :aria-sort="statusSortField ? sortAriaValue(statusSortField) : undefined">
                <button
                  class="booking-column-sort"
                  type="button"
                  :disabled="!statusSortField"
                  :aria-pressed="Boolean(statusSortField && sortField === statusSortField)"
                  @click="sortByColumn(statusSortField)"
                >
                  <span>Reservation Status</span>
                  <i v-if="statusSortField" :class="sortIcon(statusSortField)" aria-hidden="true"></i>
                </button>
              </th>
              <th class="booking-timeago-column" aria-label="Time ago"></th>
              <th aria-label="Actions"></th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(booking, index) in reservationListBookings"
              :key="booking.id"
              class="booking-row-edit"
              tabindex="0"
              :aria-label="`Edit booking ${booking.reference || booking.id}`"
              @click="openBooking(false, booking)"
              @keydown.enter.self.prevent="openBooking(false, booking)"
              @keydown.space.self.prevent="openBooking(false, booking)"
            >
              <td class="booking-row-number-column">{{ rowNumber(index) }}</td>
              <td
                v-for="field in visibleColumnFields"
                :key="`${booking.id}-${field.fieldname}`"
              >
                <strong :class="{ mono: ['name', 'table_id', 'arrival_time', 'check_out_time'].includes(field.fieldname) }">{{ displayBookingField(booking, field.fieldname) ?? '—' }}</strong>
              </td>
              <td><span class="status-pill" :class="statusClass(booking.status)" :style="statusStyle(booking.status)">{{ booking.status }}</span></td>
              <td class="booking-timeago-column">
                <time
                  class="booking-timeago"
                  :datetime="booking.source?.modified || undefined"
                  :title="formatModifiedDate(booking.source?.modified)"
                >{{ formatTimeAgo(booking.source?.modified) || '—' }}</time>
              </td>
              <td class="row-actions">
                <button class="icon-button booking-row-action" type="button" title="Edit booking" aria-label="Edit booking" @click.stop="openBooking(false, booking)"><i class="pi pi-pencil"></i></button>
                <button class="icon-button booking-row-action" type="button" title="View booking details" aria-label="View booking details" @click.stop="viewBookingDetails(booking)"><i class="pi pi-eye"></i></button>
              </td>
            </tr>
            <tr v-if="reservationListLoading && !reservationListBookings.length"><td :colspan="visibleColumnFields.length + 4" class="empty-state">Loading reservations...</td></tr>
            <tr v-else-if="reservationListError && !reservationListBookings.length">
              <td :colspan="visibleColumnFields.length + 4" class="empty-state reservation-list-error">
                {{ reservationListError }} <button class="text-button" @click="reloadReservationList">Retry</button>
              </td>
            </tr>
            <tr v-else-if="!reservationListBookings.length"><td :colspan="visibleColumnFields.length + 4" class="empty-state">No bookings match these filters.</td></tr>
          </tbody>
        </table>
      </div>
      <section class="booking-mobile-list" aria-label="Booking results">
        <article
          v-for="booking in reservationListBookings"
          :key="`mobile-${booking.id}`"
          class="booking-mobile-card booking-row-edit"
          tabindex="0"
          :aria-label="`Edit booking ${booking.reference || booking.id}`"
          @click="openBooking(false, booking)"
          @keydown.enter.self.prevent="openBooking(false, booking)"
          @keydown.space.self.prevent="openBooking(false, booking)"
        >
          <div class="booking-mobile-card-heading">
            <div class="booking-mobile-identity">
              <strong>{{ booking.guest || 'Guest' }}</strong>
              <span>{{ booking.reference || booking.id }}</span>
            </div>
            <span class="status-pill" :class="statusClass(booking.status)" :style="statusStyle(booking.status)">{{ booking.status }}</span>
          </div>
          <dl v-if="mobileColumnFields.length" class="booking-mobile-fields">
            <div v-for="field in mobileColumnFields" :key="`${booking.id}-${field.fieldname}`">
              <dt>{{ field.label || field.fieldname }}</dt>
              <dd>{{ displayBookingField(booking, field.fieldname) ?? '—' }}</dd>
            </div>
          </dl>
          <footer class="booking-mobile-footer">
            <div class="booking-mobile-updated">
              <i class="pi pi-clock" aria-hidden="true"></i>
              <span>Updated</span>
              <time
                :datetime="booking.source?.modified || undefined"
                :title="formatModifiedDate(booking.source?.modified)"
              >{{ formatTimeAgo(booking.source?.modified) || '—' }}</time>
            </div>
            <div class="booking-mobile-actions">
              <button class="icon-button booking-row-action" type="button" title="Edit booking" aria-label="Edit booking" @click.stop="openBooking(false, booking)"><i class="pi pi-pencil"></i></button>
              <button class="icon-button booking-row-action" type="button" title="View booking details" aria-label="View booking details" @click.stop="viewBookingDetails(booking)"><i class="pi pi-eye"></i></button>
            </div>
          </footer>
        </article>
        <div v-if="reservationListLoading && !reservationListBookings.length" class="booking-mobile-empty">Loading reservations...</div>
        <div v-else-if="reservationListError && !reservationListBookings.length" class="booking-mobile-empty reservation-list-error">
          {{ reservationListError }} <button class="text-button" @click="reloadReservationList">Retry</button>
        </div>
        <div v-else-if="!reservationListBookings.length" class="booking-mobile-empty">No bookings match these filters.</div>
      </section>
      <div v-if="!isCompactViewport" class="booking-pagination">
        <span>
          {{ paginationStart }}–{{ paginationEnd }}
          <template v-if="reservationListTotal !== null"> of {{ reservationListTotal }}</template>
        </span>
        <label class="booking-page-size"><span>Rows</span><ThemedSelect v-model="pageSize" :options="pageSizeOptions" aria-label="Rows per page" /></label>
        <div class="booking-pagination-controls">
          <button v-if="reservationListTotal !== null" class="icon-button" aria-label="First page" :disabled="currentPage <= 1 || reservationListLoading" @click="goToPage(1)"><i class="pi pi-angle-double-left"></i></button>
          <button class="icon-button" aria-label="Previous page" :disabled="currentPage <= 1 || reservationListLoading" @click="goToPage(currentPage - 1)"><i class="pi pi-angle-left"></i></button>
          <span>
            Page {{ currentPage }}
            <template v-if="pageCount !== null"> of {{ pageCount }}</template>
          </span>
          <button class="icon-button" aria-label="Next page" :disabled="!reservationListHasMore || reservationListLoading" @click="goToPage(currentPage + 1)"><i class="pi pi-angle-right"></i></button>
          <button v-if="reservationListTotal !== null" class="icon-button" aria-label="Last page" :disabled="currentPage >= pageCount || reservationListLoading" @click="goToPage(pageCount)"><i class="pi pi-angle-double-right"></i></button>
        </div>
      </div>
      <div v-else ref="loadMoreSentinel" class="booking-infinite-scroll" aria-live="polite">
        <span v-if="reservationListLoading">Loading reservations...</span>
        <button v-else-if="reservationListError" class="text-button" @click="loadNextPage">Could not load more. Tap to retry</button>
        <button v-else-if="reservationListHasMore" class="text-button" @click="loadNextPage">Load more bookings</button>
        <span v-else-if="reservationListBookings.length">All bookings loaded</span>
      </div>
    </section>
    <div v-if="listSettingsOpen" class="booking-list-settings-backdrop" @click.self="listSettingsOpen = false">
      <section class="booking-list-settings-modal" role="dialog" aria-modal="true" aria-labelledby="list-settings-title">
        <header class="booking-list-settings-heading">
          <div><h2 id="list-settings-title">List settings</h2><p>Choose a preset or customize the visible columns.</p></div>
          <button class="icon-button" aria-label="Close list settings" @click="listSettingsOpen = false"><i class="pi pi-times"></i></button>
        </header>
        <label class="booking-list-preset-select">
          <span>Column preset</span>
          <ThemedSelect v-model="activeColumnPreset" :options="columnPresetOptions" aria-label="Column preset" />
        </label>
        <div class="booking-list-column-options">
          <label v-for="field in reservationColumnOptions" :key="field.fieldname" class="booking-list-column-option">
            <input v-model="selectedColumns" type="checkbox" :value="field.fieldname">
            <span>{{ field.label || field.fieldname }}</span>
          </label>
        </div>
        <div class="booking-list-save-preset">
          <input v-model.trim="newPresetName" class="booking-filter-input" placeholder="Name this preset" aria-label="Preset name">
          <button class="button button-primary" :disabled="!newPresetName || !selectedColumns.length" @click="saveColumnPreset">Save preset</button>
        </div>
      </section>
    </div>
    <div
      v-if="detailBooking"
      class="booking-detail-backdrop"
      :class="{ 'dialog-maximized': detailDialogMaximized }"
      @click.self="closeBookingDetails"
    >
      <section
        class="booking-detail-modal booking-window"
        :class="{ maximized: detailDialogMaximized }"
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-detail-title"
        tabindex="-1"
        :style="detailDialogPositionStyle"
        @keydown.esc.stop.prevent="closeBookingDetails"
      >
        <header
          class="profile-dialog-header booking-window-header booking-detail-header"
          :class="{ dragging: detailDialogDragState, maximized: detailDialogMaximized }"
          @pointerdown="startDetailDialogDrag"
          @pointermove="moveDetailDialog"
          @pointerup="stopDetailDialogDrag"
          @pointercancel="stopDetailDialogDrag"
        >
          <div class="profile-dialog-titlebar">
            <span class="profile-dialog-title-icon" aria-hidden="true"><i class="pi pi-calendar"></i></span>
            <div class="profile-dialog-heading">
              <h2 id="booking-detail-title">Reservation details</h2>
              <p>{{ detailBooking.reference || detailBooking.id }}</p>
            </div>
          </div>
          <div class="window-actions">
            <button
              type="button"
              class="window-action"
              :aria-label="detailDialogMaximized ? 'Restore reservation details' : 'Maximize reservation details'"
              :title="detailDialogMaximized ? 'Restore down' : 'Maximize'"
              @click="toggleDetailDialogMaximize"
            >
              <i :class="detailDialogMaximized ? 'pi pi-window-minimize' : 'pi pi-window-maximize'" aria-hidden="true"></i>
            </button>
            <button type="button" class="window-action window-close" aria-label="Close booking details" @click="closeBookingDetails">
              <i class="pi pi-times" aria-hidden="true"></i>
            </button>
          </div>
        </header>
        <div class="booking-detail-body">
          <section class="booking-detail-overview">
            <div class="booking-detail-guest">
              <span class="booking-detail-guest-icon" aria-hidden="true"><i class="pi pi-user"></i></span>
              <div>
                <strong>{{ detailBooking.guest || 'Guest' }}</strong>
                <span>{{ detailBooking.phone || detailBooking.email || 'Guest contact not provided' }}</span>
              </div>
            </div>
            <span class="status-pill" :class="statusClass(detailBooking.status)" :style="statusStyle(detailBooking.status)">{{ detailBooking.status }}</span>
          </section>

          <section class="booking-detail-highlights" aria-label="Reservation summary">
            <article>
              <span><i class="pi pi-calendar" aria-hidden="true"></i> Date</span>
              <strong>{{ formatDetailDate(detailBooking.date) }}</strong>
            </article>
            <article>
              <span><i class="pi pi-clock" aria-hidden="true"></i> Time</span>
              <strong>{{ detailBooking.time || 'Not set' }}</strong>
              <small v-if="detailBooking.endTime">Until {{ detailBooking.endTime }}</small>
            </article>
            <article>
              <span><i class="pi pi-users" aria-hidden="true"></i> Party size</span>
              <strong>{{ detailBooking.party || 0 }} {{ Number(detailBooking.party) === 1 ? 'guest' : 'guests' }}</strong>
            </article>
            <article>
              <span><i class="pi pi-th-large" aria-hidden="true"></i> Table</span>
              <strong>{{ detailBooking.tables || 'Unassigned' }}</strong>
            </article>
          </section>

          <section v-if="showDetailSaleSection" class="booking-detail-sale" aria-label="Occupied sale details">
            <header>
              <span class="booking-detail-sale-icon" aria-hidden="true"><i class="pi pi-clock"></i></span>
              <div>
                <h3>Occupied sale</h3>
                <p>Arrival is taken from the related POS sale.</p>
              </div>
              <span v-if="detailSale" class="booking-detail-sale-status">{{ detailSale.saleStatus || 'Open' }}</span>
            </header>
            <dl v-if="detailSale">
              <div>
                <dt>Actual arrival</dt>
                <dd><time :datetime="detailSale.createdAt">{{ formatSaleArrivalDateTime(detailSale.createdAt) }}</time></dd>
              </div>
              <div>
                <dt>{{ detailSaleIsCheckedOut ? 'Sale duration' : 'Occupied for' }}</dt>
                <dd>{{ detailSaleOccupiedDuration }}</dd>
              </div>
              <div v-if="detailSaleIsCheckedOut">
                <dt>Checked out</dt>
                <dd>
                  <time v-if="detailSale.closedAt" :datetime="detailSale.closedAt">{{ formatSaleArrivalDateTime(detailSale.closedAt) }}</time>
                  <span v-else>Checkout time unavailable</span>
                </dd>
              </div>
              <div>
                <dt>Sale #</dt>
                <dd>
                  <button
                    type="button"
                    class="booking-detail-sale-link"
                    :aria-label="`View invoice receipt for sale ${detailSale.id}`"
                    @click="emit('view-sale-receipt', detailSale)"
                  >
                    {{ detailSale.id }} <i class="pi pi-external-link" aria-hidden="true"></i>
                  </button>
                </dd>
              </div>
              <div v-if="detailSale.billNumber">
                <dt>Bill #</dt>
                <dd>{{ detailSale.billNumber }}</dd>
              </div>
            </dl>
            <p v-else-if="detailSaleLoading" class="booking-detail-sale-message">Loading related sale details…</p>
            <p v-else-if="detailSaleError" class="booking-detail-sale-message" role="alert">
              {{ detailSaleError }}
              <button type="button" class="text-button" @click="retryDetailSaleLoad">Retry</button>
            </p>
            <p v-else class="booking-detail-sale-message">No POS Sale is linked to this occupied or checked-out booking.</p>
          </section>

          <section v-if="detailBooking.phone || detailBooking.email || detailBooking.specialRequests" class="booking-detail-contact">
            <h3><i class="pi pi-address-book" aria-hidden="true"></i> Guest information</h3>
            <dl>
              <div v-if="detailBooking.phone"><dt>Phone</dt><dd>{{ detailBooking.phone }}</dd></div>
              <div v-if="detailBooking.email"><dt>Email</dt><dd>{{ detailBooking.email }}</dd></div>
              <div v-if="detailBooking.specialRequests" class="booking-detail-request">
                <dt>Special requests</dt><dd>{{ detailBooking.specialRequests }}</dd>
              </div>
            </dl>
          </section>

          <ReservationTimeline
            :reservation-id="detailBooking.id"
            :property="selectedBusinessBranch"
          />
        </div>
      </section>
    </div>
    <Transition name="booking-drawer">
      <button
        v-if="activeKpi"
        type="button"
        class="floor-selection-scrim"
        aria-label="Close KPI details"
        @click="closeKpiDrawer"
      ></button>
    </Transition>
    <Transition name="booking-drawer">
      <aside
        v-if="activeKpi"
        id="dashboard-kpi-drawer"
        class="floor-selection-drawer dashboard-kpi-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dashboard-kpi-title"
        tabindex="-1"
        ref="kpiDrawer"
        @keydown.esc.prevent.stop="closeKpiDrawer"
        @keydown.tab="trapKpiDrawerFocus"
      >
        <header class="floor-selection-header">
          <div>
            <h2 id="dashboard-kpi-title">{{ kpiDrawerContent.title }} <span>({{ kpiDisplayItems.length }})</span></h2>
            <p>{{ kpiDrawerContent.description }}</p>
          </div>
          <button type="button" class="window-action" aria-label="Close KPI details" @click="closeKpiDrawer"><i class="pi pi-times"></i></button>
        </header>
        <div v-if="activeKpi === 'available' && kpiTableGroupFilterOptions.length > 1" class="dashboard-kpi-group-filter">
          <label>Filter by group</label>
          <ThemedSelect
            v-model="selectedKpiTableGroup"
            :options="kpiTableGroupFilterOptions"
            aria-label="Filter available tables by group"
          />
        </div>
        <div v-if="kpiDisplayItems.length" class="dashboard-kpi-detail-list">
          <article v-for="item in kpiDisplayItems" :key="item.id" class="dashboard-kpi-detail-card">
            <div class="dashboard-kpi-detail-heading">
              <div>
                <strong>{{ item.title }}</strong>
                <small>{{ item.subtitle }}</small>
              </div>
              <span v-if="item.status" class="status-pill" :class="statusClass(item.status)" :style="statusStyle(item.status)">{{ item.status }}</span>
            </div>
            <p class="dashboard-kpi-detail-meta">
              <span><i :class="item.icon" aria-hidden="true"></i>{{ item.detail }}</span>
            </p>
            <button v-if="activeKpi === 'unassigned' && item.booking" type="button" class="button button-primary unassigned-booking-assign" @click="assignUnassignedBooking(item.booking)">
              <i class="pi pi-table" aria-hidden="true"></i> Assign table
            </button>
          </article>
        </div>
        <p v-else class="unassigned-bookings-empty">
          {{ activeKpi === 'available' && kpiDrawerContent.items.length ? 'No available tables in this group.' : activeKpiEmptyMessage }}
        </p>
      </aside>
    </Transition>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, toRefs, watch } from 'vue'
import ThemedSelect from '../../components/ThemedSelect.vue'
import BookingDatePicker from '../../components/BookingDatePicker.vue'
import ReservationTimeline from './ReservationTimeline.vue'
import { usePageScrollLock } from '../../composables/usePageScrollLock.js'
import { formatSaleArrivalDateTime, formatSaleDuration, formatSaleOccupiedDuration } from '../../composables/saleArrival.js'

const props = defineProps({
  model: { type: Object, required: true }
})
const emit = defineEmits(['view-sale-receipt'])
const {
  selectedBusinessBranch,
  selectedPosProfile,
  selectedDateBookings,
  unassignedBookings,
  upcomingCount,
  seatedCount,
  reservedCount,
  availableTableCount,
  physicalTableCount,
  completedCount,
  cancelledCount,
  noShowCount,
  statusFilters,
  activeFilter,
  searchQuery,
  selectedDate,
  listFilters,
  appliedListFilters,
  reservationMetaFields,
  reservationFilterFields,
  reservationColumnOptions,
  selectedListFilterCount,
  reservationListBookings,
  reservationListTotal,
  reservationListHasMore,
  reservationListLoading,
  reservationListError,
  scopeReady,
  loadReservationList,
  getListFieldValue,
  addListFilter,
  applyListFilters,
  clearListFilters,
  allTables,
  tableSales,
  loadReservationSale,
  bookingCurrentDateTime,
  reservationStatusOptions,
  statusClass,
  statusStyle,
  openBooking,
  assignBooking,
} = toRefs(props.model)
const isToday = computed(() => selectedDate.value === dateKey(new Date()))
const activeKpi = ref('')
const selectedKpiTableGroup = ref('all')
const kpiTrigger = ref(null)
const kpiDrawer = ref(null)
let restoreKpiFocus = true
const kpiDrawerContent = computed(() => {
  const bookingItem = booking => ({
    id: booking.id,
    title: booking.guest || 'Guest',
    subtitle: booking.reference || booking.id,
    status: booking.status,
    detail: [
      booking.time || 'Time not set',
      `${booking.party || 0} guests`,
      booking.tables && booking.tables !== 'Unassigned' ? `Table ${booking.tables}` : 'No table assigned'
    ].join(' · '),
    icon: 'pi pi-clock',
    booking
  })

  if (activeKpi.value === 'bookings') {
    return {
      title: 'Bookings on selected date',
      description: `Reservation details for ${formattedSelectedDate.value}.`,
      items: selectedDateBookings.value.map(bookingItem)
    }
  }
  if (activeKpi.value === 'seated') {
    return {
      title: 'Occupied / seated now',
      description: `${seatedCount.value} seated · ${reservedCount.value} reserved on ${formattedSelectedDate.value}.`,
      items: selectedDateBookings.value
        .filter(booking => ['Seated', 'Confirmed'].includes(booking.statusCategory))
        .map(bookingItem)
    }
  }
  if (activeKpi.value === 'available') {
    return {
      title: 'Available tables',
      description: `Tables available on ${formattedSelectedDate.value}.`,
      items: allTables.value
        .filter(table => table.status === 'Available')
        .map(table => ({
          id: table.id,
          title: table.label || table.id,
          subtitle: table.room || 'Table',
          group: table.room || 'Other',
          status: 'Available',
          detail: table.capacity == null ? 'Capacity not configured' : `${table.capacity} seats`,
          icon: 'pi pi-users'
        }))
    }
  }
  if (activeKpi.value === 'unassigned') {
    return {
      title: 'Unassigned bookings',
      description: `Bookings for ${formattedSelectedDate.value} that still need a table.`,
      items: unassignedBookings.value.map(bookingItem)
    }
  }
  if (activeKpi.value === 'completed') {
    return {
      title: 'Completed / cancellations',
      description: `${completedCount.value} completed · ${cancelledCount.value} cancelled · ${noShowCount.value} no-show.`,
      items: selectedDateBookings.value
        .filter(booking => ['Completed', 'Cancelled', 'No-show'].includes(booking.statusCategory))
        .map(bookingItem)
    }
  }
  return { title: '', description: '', items: [] }
})
const kpiTableGroupFilterOptions = computed(() => {
  const groups = [...new Set(kpiDrawerContent.value.items
    .map(item => item.group)
    .filter(group => typeof group === 'string' && group.trim()))]
    .sort((left, right) => left.localeCompare(right))
  return [
    { label: 'All groups', value: 'all' },
    ...groups.map(group => ({ label: group, value: group }))
  ]
})
const kpiDisplayItems = computed(() => {
  const items = kpiDrawerContent.value.items
  if (activeKpi.value !== 'available' || selectedKpiTableGroup.value === 'all') return items
  return items.filter(item => item.group === selectedKpiTableGroup.value)
})
const activeKpiEmptyMessage = computed(() => activeKpi.value === 'available'
  ? 'No tables are available for this date.'
  : activeKpi.value === 'completed'
    ? 'No completed, cancelled, or no-show bookings for this date.'
    : 'No bookings match this KPI for the selected date.')
const filterPanelOpen = ref(false)
const filterTrigger = ref(null)
const filterPopover = ref(null)
const listSettingsOpen = ref(false)
const detailBooking = ref(null)
const detailSale = ref(null)
const detailSaleLoading = ref(false)
const detailSaleError = ref('')
let detailSaleLoadSequence = 0
function isSaleCheckedOut(sale) {
  return Boolean(sale && (
    sale.closedAt ||
    Number(sale.docstatus) === 1 ||
    /closed|check(?:ed)?[\s-]*out/i.test(String(sale.saleStatus || ''))
  ))
}
const showDetailSaleSection = computed(() => {
  const status = [
    detailBooking.value?.status,
    detailBooking.value?.statusCategory,
    detailBooking.value?.backendStatus
  ].filter(Boolean).join(' ')
  return Boolean(detailSale.value || detailSaleLoading.value || detailSaleError.value || /dine[\s-]*in|seat|occup|check(?:ed)?[\s-]*out/i.test(status))
})
const detailSaleIsCheckedOut = computed(() => isSaleCheckedOut(detailSale.value))
const detailSaleOccupiedDuration = computed(() => {
  if (!detailSale.value) return ''
  if (detailSaleIsCheckedOut.value) {
    return detailSale.value.closedAt
      ? formatSaleDuration(detailSale.value.createdAt, detailSale.value.closedAt)
      : 'Checkout time unavailable'
  }
  return formatSaleOccupiedDuration(detailSale.value.createdAt, bookingCurrentDateTime.value.getTime())
})
const detailDialogOffset = ref({ x: 0, y: 0 })
const detailDialogDragState = ref(null)
const detailDialogMaximized = ref(false)
const detailDialogPositionStyle = computed(() => ({
  transform: `translate(${detailDialogOffset.value.x}px, ${detailDialogOffset.value.y}px)`
}))
const detailDialogOpen = computed(() => Boolean(detailBooking.value))
usePageScrollLock(detailDialogOpen)
const newPresetName = ref('')
const currentPage = ref(1)
const pageSize = ref(20)
const pageSizeOptions = [20, 50, 100].map(value => ({ label: String(value), value }))
const sortField = ref('modified')
const sortDirection = ref('desc')
const isCompactViewport = ref(typeof window !== 'undefined' && window.matchMedia('(max-width: 1024px)').matches)
const draggedColumnField = ref('')
const dragOverColumnField = ref('')
const loadMoreSentinel = ref(null)
let viewportMediaQuery
let loadMoreObserver
let searchDebounce
let columnDragPointerMove
let columnDragPointerUp
let columnDragPointerCancel
const builtInColumnPresets = [
  { id: 'reservation-overview', label: 'Reservation overview', fields: ['name', 'guest_name', 'phone_number', 'table_id', 'arrival_date', 'arrival_time'] },
  { id: 'guest-contact', label: 'Guest contact', fields: ['name', 'guest_name', 'guest', 'phone_number', 'total_guest'] },
  { id: 'service-details', label: 'Service details', fields: ['name', 'arrival_date', 'arrival_time', 'check_out_time', 'table_id', 'total_guest', 'note'] }
]
function readSavedListSettings() {
  try {
    const saved = JSON.parse(window.localStorage.getItem('table-booking-list-column-presets') || '{}')
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  } catch (error) {
    console.error('Unable to read saved booking list settings:', error)
    return {}
  }
}
const savedListSettings = readSavedListSettings()
function restoreSavedFilters(filters) {
  if (!Array.isArray(filters)) return null
  const allowedOperators = new Set([
    '=', '!=', '>', '>=', '<', '<=', 'like', 'not like', 'in', 'not in',
    'between', 'Timespan', 'is set', 'is not set'
  ])
  return filters
    .filter(filter => filter && typeof filter.field === 'string' && allowedOperators.has(filter.operator))
    .map((filter, index) => ({
      id: typeof filter.id === 'string' ? filter.id : `restored-${index}`,
      field: filter.field,
      operator: filter.operator,
      value: ['string', 'number'].includes(typeof filter.value) ? filter.value : '',
      value2: ['string', 'number'].includes(typeof filter.value2) ? filter.value2 : ''
    }))
}
const savedAppliedFilters = restoreSavedFilters(savedListSettings.appliedFilters)
const savedDraftFilters = restoreSavedFilters(savedListSettings.draftFilters)
if (savedAppliedFilters) appliedListFilters.value = savedAppliedFilters
if (savedDraftFilters) {
  listFilters.value = savedDraftFilters
} else if (savedAppliedFilters) {
  listFilters.value = savedAppliedFilters.map(filter => ({ ...filter }))
}
if (typeof savedListSettings.sortField === 'string') sortField.value = savedListSettings.sortField
if (['asc', 'desc'].includes(savedListSettings.sortDirection)) sortDirection.value = savedListSettings.sortDirection
if ([20, 50, 100].includes(savedListSettings.pageSize)) pageSize.value = savedListSettings.pageSize
if (typeof savedListSettings.activeFilter === 'string') activeFilter.value = savedListSettings.activeFilter
if (typeof savedListSettings.searchQuery === 'string') searchQuery.value = savedListSettings.searchQuery
const customColumnPresets = ref(Array.isArray(savedListSettings.presets)
  ? savedListSettings.presets
    .filter(preset => typeof preset?.id === 'string' && typeof preset.label === 'string' && Array.isArray(preset.fields))
    .map(preset => ({ ...preset, fields: preset.fields.filter(fieldname => fieldname !== 'time_ago') }))
  : [])
const activeColumnPreset = ref(typeof savedListSettings.activePreset === 'string' ? savedListSettings.activePreset : 'reservation-overview')
const selectedColumns = ref(Array.isArray(savedListSettings.columns)
  ? savedListSettings.columns.filter(fieldname => typeof fieldname === 'string' && fieldname !== 'time_ago')
  : builtInColumnPresets[0].fields)
const columnPresetOptions = computed(() => [...builtInColumnPresets, ...customColumnPresets.value]
  .map(preset => ({ label: preset.label, value: preset.id })))
const statusSortField = computed(() => ['reservation_status', 'status']
  .find(fieldname => reservationMetaFields.value.some(field => field.fieldname === fieldname)) || '')
const sortFieldOptions = computed(() => {
  const options = reservationColumnOptions.value.map(field => ({
    label: field.label || field.fieldname,
    value: field.fieldname
  }))
  const statusField = reservationMetaFields.value.find(field => field.fieldname === statusSortField.value)
  if (statusField && !options.some(option => option.value === statusField.fieldname)) {
    options.push({ label: statusField.label || statusField.fieldname, value: statusField.fieldname })
  }
  return options
})
const visibleColumnFields = computed(() => selectedColumns.value
  .map(fieldname => reservationColumnOptions.value.find(field => field.fieldname === fieldname))
  .filter(Boolean))
const mobileColumnFields = computed(() => visibleColumnFields.value.filter(field =>
  !['name', 'reference_number', 'guest', 'guest_name', 'custom_guest_name', 'reservation_status', 'status'].includes(field.fieldname)
))
const filterFieldOptions = computed(() => reservationFilterFields.value.map(field => ({
  label: field.label || field.fieldname,
  value: field.fieldname
})))
const filterFieldByName = fieldname => reservationFilterFields.value.find(field => field.fieldname === fieldname)
const getFilterFieldLabel = fieldname => filterFieldByName(fieldname)?.label || fieldname
function displayBookingField(booking, fieldname) {
  const displayValues = {
    name: booking.id,
    reference_number: booking.reference,
    reservation_date: booking.date,
    arrival_date: booking.date,
    arrival_time: booking.time,
    check_out_time: booking.endTime,
    reservation_status: booking.status,
    table_id: formatMasterTable(booking),
    guest: booking.guest,
    guest_name: booking.guest,
    custom_guest_name: booking.guest,
    phone_number: booking.phone,
    guest_phone_number: booking.phone,
    total_guest: booking.party
  }
  return Object.prototype.hasOwnProperty.call(displayValues, fieldname)
    ? displayValues[fieldname]
    : getListFieldValue.value(booking, fieldname)
}
function formatDetailDate(value) {
  if (!value) return 'Date not set'
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}
function formatMasterTable(booking) {
  const masterLabel = booking.masterTableLabel || booking.masterTable
  if (!masterLabel) return ''

  const tableIds = Array.isArray(booking.tableIds) ? booking.tableIds : []
  const childLabels = tableIds
    .map((tableId, index) => ({
      tableId,
      label: booking.tableLabels?.[index] || tableId
    }))
    .filter(table => table.tableId !== booking.masterTable)
    .map(table => table.label)

  return childLabels.length ? `${masterLabel} (${childLabels.join(', ')})` : masterLabel
}
function rowNumber(index) {
  const pageOffset = isCompactViewport.value ? 0 : (currentPage.value - 1) * pageSize.value
  return pageOffset + index + 1
}
function parseFrappeDateTime(value) {
  if (!value) return null
  const parsed = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(parsed.getTime()) ? null : parsed
}
function formatTimeAgo(value) {
  const date = parseFrappeDateTime(value)
  if (!date) return ''
  const deltaSeconds = Math.round((date.getTime() - Date.now()) / 1000)
  const absoluteSeconds = Math.abs(deltaSeconds)
  if (absoluteSeconds < 60) return 'now'
  const units = [
    ['y', 365 * 24 * 60 * 60],
    ['M', 30 * 24 * 60 * 60],
    ['d', 24 * 60 * 60],
    ['h', 60 * 60],
    ['m', 60]
  ]
  const [unit, unitSeconds] = units.find(([, size]) => absoluteSeconds >= size)
  const amount = Math.max(1, Math.floor(absoluteSeconds / unitSeconds))
  return deltaSeconds > 0 ? `in ${amount} ${unit}` : `${amount} ${unit}`
}
function formatModifiedDate(value) {
  const date = parseFrappeDateTime(value)
  return date
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
    : ''
}
function sortByColumn(fieldname) {
  if (!fieldname) return
  if (sortField.value === fieldname) {
    sortDirection.value = sortDirection.value === 'asc' ? 'desc' : 'asc'
  } else {
    sortField.value = fieldname
    sortDirection.value = 'asc'
  }
}
function startColumnDrag(fieldname, event) {
  if (isCompactViewport.value || event.button !== 0) return
  clearColumnDrag()
  event.currentTarget.setPointerCapture(event.pointerId)
  draggedColumnField.value = fieldname
  dragOverColumnField.value = fieldname
  columnDragPointerMove = pointerEvent => {
    dragOverColumnField.value = getColumnFieldAtPointer(pointerEvent)
  }
  columnDragPointerUp = pointerEvent => {
    const targetFieldname = getColumnFieldAtPointer(pointerEvent)
    if (targetFieldname) dropColumn(targetFieldname)
    else clearColumnDrag()
  }
  columnDragPointerCancel = clearColumnDrag
  window.addEventListener('pointermove', columnDragPointerMove)
  window.addEventListener('pointerup', columnDragPointerUp)
  window.addEventListener('pointercancel', columnDragPointerCancel)
}
function getColumnFieldAtPointer(event) {
  const target = document.elementFromPoint(event.clientX, event.clientY)
  return target instanceof Element
    ? target.closest('[data-booking-column]')?.getAttribute('data-booking-column') || ''
    : ''
}
function dropColumn(targetFieldname) {
  const sourceFieldname = draggedColumnField.value
  clearColumnDrag()
  if (!sourceFieldname || sourceFieldname === targetFieldname) return
  const nextColumns = [...selectedColumns.value]
  const sourceIndex = nextColumns.indexOf(sourceFieldname)
  const targetIndex = nextColumns.indexOf(targetFieldname)
  if (sourceIndex < 0 || targetIndex < 0) return
  nextColumns.splice(sourceIndex, 1)
  nextColumns.splice(targetIndex, 0, sourceFieldname)
  selectedColumns.value = nextColumns
}
function clearColumnDrag() {
  if (columnDragPointerMove) window.removeEventListener('pointermove', columnDragPointerMove)
  if (columnDragPointerUp) window.removeEventListener('pointerup', columnDragPointerUp)
  if (columnDragPointerCancel) window.removeEventListener('pointercancel', columnDragPointerCancel)
  columnDragPointerMove = null
  columnDragPointerUp = null
  columnDragPointerCancel = null
  draggedColumnField.value = ''
  dragOverColumnField.value = ''
}
function sortAriaValue(fieldname) {
  if (sortField.value !== fieldname) return 'none'
  return sortDirection.value === 'asc' ? 'ascending' : 'descending'
}
function sortIcon(fieldname) {
  if (sortField.value !== fieldname) return 'pi pi-sort-alt'
  return sortDirection.value === 'asc' ? 'pi pi-arrow-up' : 'pi pi-arrow-down'
}
const pageCount = computed(() => reservationListTotal.value === null
  ? null
  : Math.max(1, Math.ceil(reservationListTotal.value / pageSize.value)))
const paginationStart = computed(() => reservationListBookings.value.length
  ? (currentPage.value - 1) * pageSize.value + 1
  : 0)
const paginationEnd = computed(() => reservationListBookings.value.length
  ? paginationStart.value + reservationListBookings.value.length - 1
  : 0)
const filterOperatorOptionsByType = {
  text: ['=', '!=', 'like', 'not like', 'in', 'not in', 'is set', 'is not set'],
  choice: ['=', '!=', 'in', 'not in', 'is set', 'is not set'],
  ordered: ['=', '!=', '>', '>=', '<', '<=', 'between', 'is set', 'is not set'],
  date: ['=', '!=', '>', '>=', '<', '<=', 'between', 'Timespan', 'is set', 'is not set']
}
function getFilterOperatorOptions(filter) {
  const field = filterFieldByName(filter.field)
  const numericTypes = ['Int', 'Long Int', 'Float', 'Currency', 'Percent']
  const dateTypes = ['Date', 'Datetime']
  const orderedTypes = [...numericTypes, ...dateTypes, 'Time']
  const choiceTypes = ['Select', 'Check']
  const operators = dateTypes.includes(field?.fieldtype)
    ? filterOperatorOptionsByType.date
    : orderedTypes.includes(field?.fieldtype)
      ? filterOperatorOptionsByType.ordered
      : choiceTypes.includes(field?.fieldtype)
        ? filterOperatorOptionsByType.choice
        : filterOperatorOptionsByType.text
  return operators.map(operator => ({ label: operator, value: operator }))
}
function getFilterValueOptions(filter) {
  const field = filterFieldByName(filter.field)
  if (filter.operator === 'Timespan') {
    return ['Today', 'Yesterday', 'Tomorrow', 'This Week', 'Last Week', 'Next Week', 'This Month', 'Last Month', 'Next Month', 'This Year', 'Last Year']
      .map(value => ({ label: value, value }))
  }
  if (field?.fieldtype === 'Select') {
    return String(field.options || '').split('\n').filter(Boolean).map(option => ({ label: option, value: option }))
  }
  if (field?.fieldtype === 'Check') {
    return [{ label: 'Yes', value: '1' }, { label: 'No', value: '0' }]
  }
  if (field?.fieldtype === 'Link' && field.options === 'POS Reservation Status') {
    return reservationStatusOptions.value
  }
  if (field?.fieldtype === 'Link' && field.options === 'Tables Number') {
    return allTables.value.map(table => ({ label: table.label || table.id, value: table.id }))
  }
  return []
}
function filterInputType(filter) {
  const field = filterFieldByName(filter.field)
  if (['Int', 'Long Int', 'Float', 'Currency', 'Percent'].includes(field?.fieldtype)) return 'number'
  if (field?.fieldtype === 'Date') return 'date'
  if (field?.fieldtype === 'Datetime') return 'datetime-local'
  if (field?.fieldtype === 'Time') return 'time'
  return 'text'
}
function updateFilterField(filter, fieldname) {
  filter.field = fieldname
  filter.value = ''
  filter.value2 = ''
  filter.operator = getFilterOperatorOptions(filter)[0]?.value || '='
}
function updateFilterOperator(filter, operator) {
  filter.operator = operator
  filter.value = operator === 'Timespan' ? 'Today' : ''
  filter.value2 = ''
}
function removeListFilter(index) {
  listFilters.value.splice(index, 1)
}
function applyDashboardFilters() {
  applyListFilters.value()
  filterPanelOpen.value = false
}
function saveColumnPreset() {
  const label = newPresetName.value.trim()
  if (!label || !selectedColumns.value.length) return
  const id = `custom-${Date.now()}-${Math.random()}`
  customColumnPresets.value.push({ id, label, fields: [...selectedColumns.value] })
  activeColumnPreset.value = id
  newPresetName.value = ''
}
watch(activeColumnPreset, presetId => {
  const preset = [...builtInColumnPresets, ...customColumnPresets.value].find(item => item.id === presetId)
  if (preset) selectedColumns.value = [...preset.fields]
})
watch([
  activeColumnPreset,
  selectedColumns,
  customColumnPresets,
  listFilters,
  appliedListFilters,
  sortField,
  sortDirection,
  pageSize,
  activeFilter,
  searchQuery
], () => {
  try {
    window.localStorage.setItem('table-booking-list-column-presets', JSON.stringify({
      activePreset: activeColumnPreset.value,
      columns: selectedColumns.value,
      presets: customColumnPresets.value,
      draftFilters: listFilters.value,
      appliedFilters: appliedListFilters.value,
      sortField: sortField.value,
      sortDirection: sortDirection.value,
      pageSize: pageSize.value,
      activeFilter: activeFilter.value,
      searchQuery: searchQuery.value
    }))
  } catch (error) {
    console.error('Unable to save booking list settings:', error)
  }
}, { deep: true })
watch(sortFieldOptions, options => {
  if (!options.length) return
  if (!options.some(option => option.value === sortField.value)) {
    sortField.value = options.find(option => option.value === 'modified')?.value || options[0]?.value || ''
  }
}, { immediate: true })
watch(statusFilters, options => {
  if (options.length && !options.some(option => option.value === activeFilter.value)) {
    activeFilter.value = 'All bookings'
  }
})
watch(reservationFilterFields, fields => {
  if (!fields.length) return
  const availableFields = new Set(fields.map(field => field.fieldname))
  const validFilters = filters => filters.filter(filter => availableFields.has(filter.field))
  listFilters.value = validFilters(listFilters.value)
  appliedListFilters.value = validFilters(appliedListFilters.value)
})
function getReservationListQuery(start = 0, append = false) {
  return {
    filters: appliedListFilters.value.map(filter => ({ ...filter })),
    status: activeFilter.value,
    search: searchQuery.value.trim(),
    sortField: sortField.value,
    sortDirection: sortDirection.value,
    start,
    limit: pageSize.value,
    append,
    includeTotal: !isCompactViewport.value
  }
}
function reloadReservationList() {
  clearTimeout(searchDebounce)
  currentPage.value = 1
  if (!scopeReady.value) return Promise.resolve(false)
  return loadReservationList.value(getReservationListQuery())
}
function viewBookingDetails(booking) {
  detailDialogOffset.value = { x: 0, y: 0 }
  detailDialogDragState.value = null
  detailDialogMaximized.value = false
  detailBooking.value = booking
  detailSale.value = tableSales.value.find(sale => sale.reservationId === String(booking.id)) || null
  loadRelatedSale(booking)
}
async function loadRelatedSale(booking) {
  const requestSequence = ++detailSaleLoadSequence
  detailSaleLoading.value = true
  detailSaleError.value = ''
  try {
    const sales = await loadReservationSale.value(booking.id)
    if (requestSequence !== detailSaleLoadSequence || detailBooking.value?.id !== booking.id) return
    detailSale.value = sales[0] || null
  } catch (error) {
    console.error('Unable to load sale details for reservation:', error)
    if (requestSequence === detailSaleLoadSequence && detailBooking.value?.id === booking.id) {
      detailSaleError.value = 'Unable to load related sale details.'
    }
  } finally {
    if (requestSequence === detailSaleLoadSequence) detailSaleLoading.value = false
  }
}
function retryDetailSaleLoad() {
  if (detailBooking.value) loadRelatedSale(detailBooking.value)
}
function closeBookingDetails() {
  detailSaleLoadSequence += 1
  detailDialogDragState.value = null
  detailDialogMaximized.value = false
  detailBooking.value = null
  detailSale.value = null
  detailSaleLoading.value = false
  detailSaleError.value = ''
}
function toggleDetailDialogMaximize() {
  detailDialogMaximized.value = !detailDialogMaximized.value
  detailDialogOffset.value = { x: 0, y: 0 }
  detailDialogDragState.value = null
}
function startDetailDialogDrag(event) {
  if (detailDialogMaximized.value || event.button !== 0 || event.target.closest('button')) return
  const dialog = event.currentTarget.closest('.booking-detail-modal')
  if (!dialog) return

  event.preventDefault()
  event.currentTarget.setPointerCapture(event.pointerId)
  detailDialogDragState.value = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: detailDialogOffset.value.x,
    offsetY: detailDialogOffset.value.y,
    rect: dialog.getBoundingClientRect()
  }
}
function moveDetailDialog(event) {
  if (!detailDialogDragState.value || detailDialogDragState.value.pointerId !== event.pointerId) return

  const { rect, startX, startY, offsetX, offsetY } = detailDialogDragState.value
  const left = rect.left - offsetX
  const right = rect.right - offsetX
  const top = rect.top - offsetY
  const minX = 80 - right
  const maxX = window.innerWidth - 80 - left
  const minY = -top
  const maxY = window.innerHeight - 48 - top
  detailDialogOffset.value = {
    x: Math.max(minX, Math.min(maxX, offsetX + event.clientX - startX)),
    y: Math.max(minY, Math.min(maxY, offsetY + event.clientY - startY))
  }
}
function stopDetailDialogDrag(event) {
  if (!detailDialogDragState.value || detailDialogDragState.value.pointerId !== event.pointerId) return
  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
    event.currentTarget.releasePointerCapture(event.pointerId)
  }
  detailDialogDragState.value = null
}
async function goToPage(page) {
  if (page < 1 || reservationListLoading.value || !scopeReady.value) return
  if (pageCount.value !== null && page > pageCount.value) return
  if (page > currentPage.value + 1 && page !== pageCount.value) return
  const loaded = await loadReservationList.value(
    getReservationListQuery((page - 1) * pageSize.value)
  )
  if (loaded) currentPage.value = page
}
async function loadNextPage() {
  if (!reservationListHasMore.value || reservationListLoading.value || !scopeReady.value) return
  const nextPage = currentPage.value + 1
  const loaded = await loadReservationList.value(
    getReservationListQuery(reservationListBookings.value.length, true)
  )
  if (loaded) currentPage.value = nextPage
}
watch(
  [scopeReady, activeFilter, appliedListFilters, sortField, sortDirection, pageSize, isCompactViewport],
  () => {
    if (scopeReady.value) reloadReservationList()
  },
  { immediate: true, flush: 'post' }
)
watch(searchQuery, () => {
  clearTimeout(searchDebounce)
  if (!scopeReady.value) return
  searchDebounce = setTimeout(reloadReservationList, 300)
})
watch(loadMoreSentinel, sentinel => {
  loadMoreObserver?.disconnect()
  if (!sentinel || typeof IntersectionObserver === 'undefined') return
  loadMoreObserver = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) loadNextPage()
  }, { rootMargin: '240px' })
  loadMoreObserver.observe(sentinel)
}, { flush: 'post' })
function syncViewportMode() {
  if (viewportMediaQuery) isCompactViewport.value = viewportMediaQuery.matches
}
function onDocumentPointerdown(event) {
  if (event.target instanceof Element && event.target.closest('.booking-select-menu, .booking-list-filter-calendar')) return
  if (filterPanelOpen.value &&
    !filterTrigger.value?.contains(event.target) &&
    !filterPopover.value?.contains(event.target)) {
    filterPanelOpen.value = false
  }
}
function onDocumentKeydown(event) {
  if (event.key === 'Escape') {
    filterPanelOpen.value = false
    listSettingsOpen.value = false
  }
}
onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerdown)
  document.addEventListener('keydown', onDocumentKeydown)
  viewportMediaQuery = window.matchMedia('(max-width: 1024px)')
  viewportMediaQuery.addEventListener('change', syncViewportMode)
  syncViewportMode()
})
onBeforeUnmount(() => {
  clearColumnDrag()
  document.removeEventListener('pointerdown', onDocumentPointerdown)
  document.removeEventListener('keydown', onDocumentKeydown)
  viewportMediaQuery?.removeEventListener('change', syncViewportMode)
  loadMoreObserver?.disconnect()
  clearTimeout(searchDebounce)
})
const formattedSelectedDate = computed(() => {
  const date = new Date(`${selectedDate.value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? selectedDate.value : new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(date)
})
function dateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
function shiftSelectedDate(offset, unit = 'day') {
  const [year, month, day] = selectedDate.value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  if (Number.isNaN(date.getTime())) return
  if (unit === 'month') {
    date.setDate(1)
    date.setMonth(date.getMonth() + offset)
    date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()))
  } else {
    date.setDate(date.getDate() + offset)
  }
  selectedDate.value = dateKey(date)
}
function selectToday() {
  selectedDate.value = dateKey(new Date())
}
watch(activeKpi, async selectedKpi => {
  selectedKpiTableGroup.value = 'all'
  await nextTick()
  if (selectedKpi) kpiDrawer.value?.focus()
  else if (restoreKpiFocus) kpiTrigger.value?.focus()
  restoreKpiFocus = true
})
function openKpiDrawer(key, event) {
  kpiTrigger.value = event.currentTarget
  activeKpi.value = key
}
function closeKpiDrawer() {
  activeKpi.value = ''
}
function trapKpiDrawerFocus(event) {
  const drawer = kpiDrawer.value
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
function assignUnassignedBooking(booking) {
  restoreKpiFocus = false
  closeKpiDrawer()
  assignBooking.value(booking)
}
</script>
