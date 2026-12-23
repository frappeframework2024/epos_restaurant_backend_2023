<template>
  <BookingLoginScreen v-if="!isAuthorize" />
  <div
    v-else
    class="booking-app"
    :class="{
      'theme-dark': effectiveTheme === 'dark',
      'sidebar-collapsed': sidebarCollapsed,
      'sidebar-mobile-open': sidebarMobileOpen,
      'floor-plan-active': model.activeView === 'live',
      'floor-designer-active': model.activeView === 'design'
    }"
    @keydown.esc="handleEscape"
  >
    <aside id="table-booking-navigation" class="sidebar">
      <div class="sidebar-header">
        <a class="brand" href="#" aria-label="Table Booking" @click.prevent="selectView('dashboard')">
          <span class="brand-mark"><i class="pi pi-sparkles"></i></span>
          <span><strong>Table Booking</strong><small>{{ selectedBranchLabel }}</small></span>
        </a>
        <button
          type="button"
          class="sidebar-toggle"
          aria-controls="table-booking-navigation"
          :aria-expanded="sidebarIsExpanded"
          aria-label="Toggle sidebar"
          title="Toggle sidebar"
          @click="toggleSidebar"
        >
          <span class="brand-mark sidebar-app-icon" aria-hidden="true"><i class="pi pi-sparkles"></i></span>
          <span class="sidebar-toggle-icon" aria-hidden="true"></span>
        </button>
      </div>
      <nav class="navigation" aria-label="Table booking">
        <button v-for="item in model.navigation" :key="item.id" class="nav-item" :class="{ active: model.activeView === item.id }" :aria-label="item.label" :title="sidebarIsExpanded ? null : item.label" @click="selectView(item.id)">
          <i :class="item.icon"></i><span>{{ item.label }}</span>
        </button>
      </nav>
      <div class="sidebar-summary">
        <div><span>Table groups</span><strong>{{ model.floors.length }}</strong></div>
        <div><span>Physical tables</span><strong>{{ model.physicalTableCount }}</strong></div>
        <div><span>Merge presets</span><strong>{{ model.mergePresets.length }}</strong></div>
      </div>
    </aside>

    <Transition name="sidebar-scrim">
      <button
        v-if="sidebarMobileOpen"
        type="button"
        class="sidebar-scrim"
        aria-label="Close navigation menu"
        @click="closeMobileSidebar"
      ></button>
    </Transition>

    <div class="main-shell">
      <header class="topbar">
        <div class="breadcrumb"><span>{{ selectedBranchLabel }}</span><i class="pi pi-angle-right"></i><strong>{{ model.currentTitle }}</strong></div>
        <div class="topbar-actions">
          <div class="scope-control">
            <span>Business Branch</span>
            <ThemedSelect
              v-model="model.selectedBusinessBranch"
              :options="model.businessBranchOptions"
              :disabled="model.scopeLoading || !model.businessBranchOptions.length"
              aria-label="Business Branch"
              @update:model-value="changeBusinessBranch"
            />
          </div>
          <div class="scope-control">
            <span>POS Profile</span>
            <ThemedSelect
              v-model="model.selectedPosProfile"
              :options="model.posProfileOptions"
              :disabled="model.scopeLoading || !model.posProfileOptions.length"
              aria-label="POS Profile"
              @update:model-value="changePosProfile"
            />
          </div>
          <div ref="profileControl" class="profile-control">
            <button
              ref="profileTrigger"
              type="button"
              class="profile-trigger"
              aria-haspopup="menu"
              aria-controls="table-booking-profile-menu"
              :aria-expanded="profileMenuOpen"
              :aria-label="`Open profile menu for ${profileDisplayName}`"
              title="User profile"
              @click="toggleProfileMenu"
            >
              <span class="profile-avatar" aria-hidden="true">
                <img v-if="profileImageSource" :src="profileImageSource" alt="" @error="profileImageFailed = true">
                <span v-else>{{ profileInitials }}</span>
              </span>
            </button>
            <Transition name="profile-menu">
              <div
                v-if="profileMenuOpen"
                id="table-booking-profile-menu"
                class="profile-menu"
                role="menu"
                aria-label="User profile"
                @keydown.esc.stop.prevent="closeProfileMenu(true)"
              >
                <div class="profile-menu-identity">
                  <button type="button" class="profile-menu-profile" role="menuitem" @click="openProfileDialog">
                    <span class="profile-menu-avatar" aria-hidden="true">
                      <img v-if="profileImageSource" :src="profileImageSource" alt="" @error="profileImageFailed = true">
                      <span v-else>{{ profileInitials }}</span>
                    </span>
                    <span class="profile-menu-profile-text">
                      <strong>{{ profileDisplayName }}</strong>
                      <small>@{{ profileUsernameDisplay }}</small>
                    </span>
                    <i class="pi pi-angle-right" aria-hidden="true"></i>
                  </button>
                </div>
                <div class="profile-menu-theme" role="none">
                  <span class="profile-menu-theme-label">
                    <i :class="themeIcon" aria-hidden="true"></i>
                    <span>Appearance</span>
                  </span>
                  <ThemedSelect
                    v-model="model.themeMode"
                    :options="themeOptions"
                    aria-label="Color theme"
                    menu-class="theme-mode-menu"
                  />
                </div>
                <p v-if="profileLogoutError" class="profile-menu-error" role="alert">{{ profileLogoutError }}</p>
                <button type="button" class="profile-menu-logout" role="menuitem" :disabled="logoutPending" @click="logoutFromFrappe">
                  <i :class="logoutPending ? 'pi pi-spin pi-spinner' : 'pi pi-sign-out'" aria-hidden="true"></i>
                  {{ logoutPending ? 'Signing out…' : 'Log out' }}
                </button>
              </div>
            </Transition>
          </div>
        </div>
      </header>
      <div v-if="model.scopeLoading" class="scope-state" role="status"><i class="pi pi-spin pi-spinner"></i> Loading branches, POS Profiles, tables, and reservations…</div>
      <section v-else-if="model.scopeError" class="scope-state scope-error" role="alert">
        <i class="pi pi-exclamation-triangle"></i>
        <span>{{ model.scopeError }}</span>
        <button type="button" class="button button-light" @click="retryScopeLoad">Retry</button>
      </section>
      <section v-else-if="!model.businessBranches.length" class="scope-state" role="status">No active Business Branches are available to your Frappe account.</section>
      <section v-else-if="!model.posProfileOptions.length" class="scope-state" role="status">No POS Profiles are configured for this Business Branch.</section>
      <main v-else-if="model.scopeReady" class="page-content">
        <div v-if="model.layoutNotice" class="scope-notice" role="status"><i class="pi pi-info-circle"></i>{{ model.layoutNotice }}</div>
        <component :is="activeFeature" :model="model" @view-sale-receipt="openSaleReceipt" />
      </main>
    </div>

    <BookingDialog v-if="model.scopeReady" :model="model" />
    <SaleReceiptDialog
      v-if="receiptSale"
      :sale="receiptSale"
      :load-receipt-template="model.loadSaleReceiptTemplate"
      @close="closeSaleReceipt"
    />
    <div
      v-if="profileDialogOpen"
      class="profile-dialog-backdrop dialog-backdrop"
      :class="{ 'dialog-maximized': profileDialogMaximized }"
      @click.self="closeProfileDialog"
    >
      <section
        class="profile-dialog booking-window"
        :class="{ maximized: profileDialogMaximized }"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-dialog-title"
        :style="profileDialogPositionStyle"
        @keydown.esc.stop.prevent="closeProfileDialog"
      >
        <header
          class="profile-dialog-header booking-window-header"
          :class="{ dragging: profileDialogDragState, maximized: profileDialogMaximized }"
          @pointerdown="startProfileDialogDrag"
          @pointermove="moveProfileDialog"
          @pointerup="stopProfileDialogDrag"
          @pointercancel="stopProfileDialogDrag"
        >
          <div class="profile-dialog-titlebar">
            <span class="profile-dialog-title-icon" aria-hidden="true"><i class="pi pi-user-edit"></i></span>
            <div class="profile-dialog-heading">
              <h2 id="profile-dialog-title">My profile</h2>
              <p>Manage your employee details and account password.</p>
            </div>
          </div>
          <div class="window-actions">
            <button
              type="button"
              class="window-action"
              :aria-label="profileDialogMaximized ? 'Restore profile dialog' : 'Maximize profile dialog'"
              :title="profileDialogMaximized ? 'Restore down' : 'Maximize'"
              @click="toggleProfileDialogMaximize"
            >
              <i :class="profileDialogMaximized ? 'pi pi-window-minimize' : 'pi pi-window-maximize'" aria-hidden="true"></i>
            </button>
            <button ref="profileDialogCloseButton" type="button" class="window-action window-close" aria-label="Close profile" :disabled="profileNameSaving || passwordSaving || profileReloading" @click="closeProfileDialog">
              <i class="pi pi-times" aria-hidden="true"></i>
            </button>
          </div>
        </header>

        <div class="profile-dialog-body">
          <section class="profile-dialog-section">
            <div class="profile-dialog-section-heading">
              <span class="profile-dialog-section-icon"><i class="pi pi-id-card" aria-hidden="true"></i></span>
              <div><h3>Employee details</h3><p>Your profile is connected to your Employee record.</p></div>
            </div>
            <p v-if="currentUserProfileError" class="profile-dialog-message profile-dialog-error" role="alert">
              {{ currentUserProfileError }}
              <button type="button" class="profile-inline-action" :disabled="profileReloading" @click="reloadProfile">
                {{ profileReloading ? 'Loading…' : 'Retry' }}
              </button>
            </p>
            <p v-else-if="!currentUserProfile" class="profile-dialog-message">
              No Employee record is linked to this account. Contact an administrator to link your profile.
            </p>
            <template v-else>
              <div class="profile-employee-summary">
                <span class="profile-dialog-avatar" aria-hidden="true">
                  <img v-if="profileImageSource" :src="profileImageSource" alt="" @error="profileImageFailed = true">
                  <span v-else>{{ profileInitials }}</span>
                </span>
                <div><strong>{{ currentUserProfile.employee_name || profileDisplayName }}</strong><small>@{{ profileUsernameDisplay }}</small></div>
                <span v-if="currentUserProfile.employee_code" class="profile-employee-code">{{ currentUserProfile.employee_code }}</span>
              </div>
              <form class="profile-dialog-form profile-employee-form" @submit.prevent="saveProfileChanges">
                <label class="profile-dialog-field">
                  <span>Username</span>
                  <input v-model.trim="profileUsernameDraft" type="text" autocomplete="username" maxlength="140" :disabled="isAdministrator" required>
                  <small v-if="isAdministrator" class="profile-dialog-field-hint">Administrator accounts cannot change their username.</small>
                </label>
                <label class="profile-dialog-field">
                  <span>Full name</span>
                  <input ref="profileNameInput" v-model.trim="profileNameDraft" type="text" autocomplete="name" maxlength="140" required>
                </label>
                <div class="profile-employee-contact">
                  <div><span>Phone</span><strong>{{ currentUserProfile.phone_number_1 || 'Not provided' }}</strong></div>
                  <div><span>Email</span><strong>{{ currentUserProfile.email_address || 'Not provided' }}</strong></div>
                </div>
                <p v-if="profileNameError" class="profile-dialog-message profile-dialog-error" role="alert">{{ profileNameError }}</p>
                <p v-if="profileNameSuccess" class="profile-dialog-message profile-dialog-success" role="status">{{ profileNameSuccess }}</p>
                <div class="profile-dialog-form-actions">
                  <button
                    type="submit"
                    class="profile-dialog-submit"
                    :disabled="profileNameSaving || (
                      profileNameDraft === (currentUserProfile.employee_name || '') &&
                      (isAdministrator || profileUsernameDraft === (currentUserProfile.username || currentLoginUsername || ''))
                    )"
                  >
                    <i :class="profileNameSaving ? 'pi pi-spin pi-spinner' : 'pi pi-check'" aria-hidden="true"></i>
                    {{ profileNameSaving ? 'Saving…' : 'Save changes' }}
                  </button>
                </div>
              </form>
            </template>
          </section>

          <section class="profile-dialog-section">
            <div class="profile-dialog-section-heading">
              <span class="profile-dialog-section-icon"><i class="pi pi-lock" aria-hidden="true"></i></span>
              <div><h3>Change password</h3><p>Confirm your current password before choosing a new one.</p></div>
            </div>
            <form class="profile-dialog-form" @submit.prevent="changeProfilePassword">
              <label class="profile-dialog-field">
                <span>Current password</span>
                <input v-model="currentPassword" type="password" autocomplete="current-password" required>
              </label>
              <div class="profile-password-grid">
                <label class="profile-dialog-field">
                  <span>New password</span>
                  <input v-model="newPassword" type="password" autocomplete="new-password" required>
                </label>
                <label class="profile-dialog-field">
                  <span>Confirm new password</span>
                  <input v-model="confirmPassword" type="password" autocomplete="new-password" required>
                </label>
              </div>
              <p v-if="passwordError" class="profile-dialog-message profile-dialog-error" role="alert">{{ passwordError }}</p>
              <p v-if="passwordSuccess" class="profile-dialog-message profile-dialog-success" role="status">{{ passwordSuccess }}</p>
              <div class="profile-dialog-form-actions">
                <button type="submit" class="profile-dialog-submit" :disabled="passwordSaving">
                  <i :class="passwordSaving ? 'pi pi-spin pi-spinner' : 'pi pi-key'" aria-hidden="true"></i>
                  {{ passwordSaving ? 'Updating…' : 'Update password' }}
                </button>
              </div>
            </form>
          </section>
        </div>
      </section>
    </div>
    <div v-if="model.toastMessage" class="toast-message"><i class="pi pi-check-circle"></i>{{ model.toastMessage }}</div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useAuth } from '@/hooks/useAuth'
import { FrappeApp } from 'frappe-js-sdk'
import { postApi } from '@/plugin'
import { useRoute, useRouter } from 'vue-router'
import { usePageScrollLock } from './composables/usePageScrollLock.js'
import BookingDashboard from './features/dashboard/BookingDashboard.vue'
import LiveFloorPlan from './features/floor-plan/LiveFloorPlan.vue'
import FloorPlanDesigner from './features/floor-design/FloorPlanDesigner.vue'
import BookingSettings from './features/settings/BookingSettings.vue'
import BookingDialog from './components/BookingDialog.vue'
import BookingLoginScreen from './components/BookingLoginScreen.vue'
import SaleReceiptDialog from './components/SaleReceiptDialog.vue'
import ThemedSelect from './components/ThemedSelect.vue'
import { useTableBooking } from './composables/useTableBooking.js'
import './styles/table-booking.css'

const model = useTableBooking()
const receiptSale = ref(null)
const route = useRoute()
const router = useRouter()
const {
  isAuthorize,
  currentLoginUsername,
  currentUserProfile,
  currentUserProfileError,
  refreshCurrentUserProfile,
  logout
} = useAuth()
const viewByRouteName = {
  TableBooking: 'dashboard',
  TableBookingLive: 'live',
  TableBookingDesign: 'design',
  TableBookingSettings: 'settings'
}
const routeNameByView = {
  dashboard: 'TableBooking',
  live: 'TableBookingLive',
  design: 'TableBookingDesign',
  settings: 'TableBookingSettings'
}
const themeOptions = [
  { label: 'System', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' }
]
const themeStorageKey = 'table-booking-theme-mode'
const sidebarStorageKey = 'table-booking-sidebar-collapsed'
const effectiveTheme = ref('light')
const sidebarCollapsed = ref(false)
const sidebarMobileOpen = ref(false)
const isCompactViewport = ref(false)
const profileControl = ref(null)
const profileTrigger = ref(null)
const profileMenuOpen = ref(false)
const profileLogoutError = ref('')
const logoutPending = ref(false)
const profileDialogOpen = ref(false)
const profileDialogOffset = ref({ x: 0, y: 0 })
const profileDialogDragState = ref(null)
const profileDialogMaximized = ref(false)
const profileDialogCloseButton = ref(null)
const profileNameInput = ref(null)
const profileNameDraft = ref('')
const profileUsernameDraft = ref('')
const profileNameSaving = ref(false)
const profileNameError = ref('')
const profileNameSuccess = ref('')
const profileReloading = ref(false)
const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const passwordSaving = ref(false)
const passwordError = ref('')
const passwordSuccess = ref('')
const profileImageFailed = ref(false)
let sidebarMediaQuery
usePageScrollLock(profileDialogOpen)
provide('tableBookingTheme', effectiveTheme)
const sidebarIsExpanded = computed(() => isCompactViewport.value
  ? sidebarMobileOpen.value
  : !sidebarCollapsed.value)
const themeIcon = computed(() => model.themeMode === 'system'
  ? 'pi pi-desktop'
  : model.themeMode === 'dark' ? 'pi pi-moon' : 'pi pi-sun')
const selectedBranchLabel = computed(() => model.businessBranchOptions.find(option =>
  option.value === model.selectedBusinessBranch
)?.label || 'Select a Business Branch')
const profileDisplayName = computed(() => currentUserProfile.value?.employee_name || currentLoginUsername.value || 'Frappe User')
const profileUsernameDisplay = computed(() => currentUserProfile.value?.username || currentLoginUsername.value || '')
const isAdministrator = computed(() => currentLoginUsername.value === 'Administrator')
const profileDialogPositionStyle = computed(() => ({
  transform: `translate(${profileDialogOffset.value.x}px, ${profileDialogOffset.value.y}px)`
}))
const profileImageSource = computed(() => profileImageFailed.value ? '' : currentUserProfile.value?.photo || '')
const profileInitials = computed(() => profileDisplayName.value
  .trim()
  .split(/[\s._@-]+/)
  .filter(Boolean)
  .slice(0, 2)
  .map(part => part.charAt(0).toUpperCase())
  .join('') || 'U')
watch(() => currentUserProfile.value?.photo, () => {
  profileImageFailed.value = false
})
watch(profileDialogOpen, isOpen => {
  if (!isOpen) return
  profileDialogOffset.value = { x: 0, y: 0 }
  profileDialogMaximized.value = false
  profileDialogDragState.value = null
})
let colorSchemeQuery
function syncSidebarViewport() {
  if (!sidebarMediaQuery) return
  isCompactViewport.value = sidebarMediaQuery.matches
  if (!isCompactViewport.value) sidebarMobileOpen.value = false
}
function syncTheme() {
  effectiveTheme.value = model.themeMode === 'system'
    ? colorSchemeQuery && colorSchemeQuery.matches ? 'dark' : 'light'
    : model.themeMode
}
function toggleSidebar() {
  if (isCompactViewport.value) {
    sidebarMobileOpen.value = !sidebarMobileOpen.value
    return
  }
  sidebarCollapsed.value = !sidebarCollapsed.value
}
function closeMobileSidebar() {
  sidebarMobileOpen.value = false
}
function handleEscape() {
  if (profileDialogOpen.value) {
    closeProfileDialog()
    return
  }
  if (profileMenuOpen.value) {
    closeProfileMenu(true)
    return
  }
  closeMobileSidebar()
}
function toggleProfileMenu() {
  profileLogoutError.value = ''
  profileMenuOpen.value = !profileMenuOpen.value
}
function closeProfileMenu(restoreFocus = false) {
  profileMenuOpen.value = false
  if (restoreFocus) nextTick(() => profileTrigger.value?.focus())
}
function openProfileDialog() {
  profileMenuOpen.value = false
  profileNameDraft.value = currentUserProfile.value?.employee_name || ''
  profileUsernameDraft.value = currentUserProfile.value?.username || currentLoginUsername.value || ''
  profileNameError.value = ''
  profileNameSuccess.value = ''
  passwordError.value = ''
  passwordSuccess.value = ''
  currentPassword.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
  profileDialogOffset.value = { x: 0, y: 0 }
  profileDialogMaximized.value = false
  profileDialogDragState.value = null
  profileDialogOpen.value = true
  nextTick(() => (profileNameInput.value || profileDialogCloseButton.value)?.focus())
}
function toggleProfileDialogMaximize() {
  profileDialogMaximized.value = !profileDialogMaximized.value
  profileDialogOffset.value = { x: 0, y: 0 }
  profileDialogDragState.value = null
}
function startProfileDialogDrag(event) {
  if (profileDialogMaximized.value || event.button !== 0 || event.target.closest('button')) return
  const dialog = event.currentTarget.closest('.profile-dialog')
  if (!dialog) return

  event.preventDefault()
  event.currentTarget.setPointerCapture(event.pointerId)
  profileDialogDragState.value = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: profileDialogOffset.value.x,
    offsetY: profileDialogOffset.value.y,
    rect: dialog.getBoundingClientRect()
  }
}
function moveProfileDialog(event) {
  if (!profileDialogDragState.value || profileDialogDragState.value.pointerId !== event.pointerId) return

  const { rect, startX, startY, offsetX, offsetY } = profileDialogDragState.value
  const minX = 80 - rect.right
  const maxX = window.innerWidth - 80 - rect.left
  const minY = -rect.top
  const maxY = window.innerHeight - 48 - rect.top
  profileDialogOffset.value = {
    x: Math.max(minX, Math.min(maxX, offsetX + event.clientX - startX)),
    y: Math.max(minY, Math.min(maxY, offsetY + event.clientY - startY))
  }
}
function stopProfileDialogDrag(event) {
  if (!profileDialogDragState.value || profileDialogDragState.value.pointerId !== event.pointerId) return
  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
    event.currentTarget.releasePointerCapture(event.pointerId)
  }
  profileDialogDragState.value = null
}
function closeProfileDialog() {
  if (profileNameSaving.value || passwordSaving.value || profileReloading.value) return
  profileDialogOpen.value = false
  nextTick(() => profileTrigger.value?.focus())
}
async function reloadProfile() {
  profileReloading.value = true
  try {
    await refreshCurrentUserProfile()
    profileNameDraft.value = currentUserProfile.value?.employee_name || ''
    profileUsernameDraft.value = currentUserProfile.value?.username || currentLoginUsername.value || ''
  } catch (error) {
    console.error('Unable to reload Employee profile:', error)
  } finally {
    profileReloading.value = false
  }
}
async function saveProfileChanges() {
  const fullName = profileNameDraft.value.trim()
  const username = profileUsernameDraft.value.trim()
  if (!fullName || (!isAdministrator.value && !username) || !currentUserProfile.value) return
  profileNameError.value = ''
  profileNameSuccess.value = ''
  profileNameSaving.value = true
  try {
    const frappe = new FrappeApp()
    const changes = { full_name: fullName }
    if (!isAdministrator.value) changes.username = username
    const result = await frappe.call().post(
      'epos_restaurant_2023.employee_management.doctype.employee.employee.update_my_profile',
      changes
    )
    currentUserProfile.value = result.message || { ...currentUserProfile.value, employee_name: fullName }
    profileNameDraft.value = currentUserProfile.value.employee_name || fullName
    profileUsernameDraft.value = currentUserProfile.value.username || username
    profileNameSuccess.value = 'Your profile has been updated.'
  } catch (error) {
    profileNameError.value = error?.message || 'Unable to update your name. Please try again.'
  } finally {
    profileNameSaving.value = false
  }
}
async function changeProfilePassword() {
  passwordError.value = ''
  passwordSuccess.value = ''
  if (newPassword.value !== confirmPassword.value) {
    passwordError.value = 'New password and confirmation do not match.'
    return
  }
  passwordSaving.value = true
  try {
    await postApi('management_coupon.change_password', {
      old_password: currentPassword.value,
      new_password: newPassword.value,
      confirm_password: confirmPassword.value
    }, '', false)
    currentPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
    passwordSuccess.value = 'Your password has been updated.'
  } catch (error) {
    passwordError.value = error?.message || 'Unable to update your password. Please try again.'
  } finally {
    passwordSaving.value = false
  }
}
function handleProfileOutsidePointerDown(event) {
  const isThemeOptionMenu = event.target instanceof Element && event.target.closest('.theme-mode-menu')
  if (profileMenuOpen.value && !profileControl.value?.contains(event.target) && !isThemeOptionMenu) closeProfileMenu()
}
async function logoutFromFrappe() {
  if (logoutPending.value) return
  profileLogoutError.value = ''
  logoutPending.value = true
  try {
    await logout()
  } catch (error) {
    console.error('Unable to log out of Frappe:', error)
    profileLogoutError.value = 'Unable to log out. Please try again.'
  } finally {
    logoutPending.value = false
  }
}
function selectView(view) {
  model.activeView = view
  closeMobileSidebar()
}
function changeBusinessBranch(branchName) {
  model.loadBusinessBranchScope(branchName).catch(error => console.error('Unable to change Business Branch:', error))
}
function changePosProfile(profileName) {
  model.loadPosProfileScope(profileName).catch(error => console.error('Unable to change POS Profile:', error))
}
function retryScopeLoad() {
  model.loadBusinessBranches().catch(error => console.error('Unable to reload Table Booking data:', error))
}
watch(() => route.name, routeName => {
  const view = viewByRouteName[routeName]
  if (view && model.activeView !== view) model.activeView = view
}, { immediate: true })
watch(() => model.activeView, view => {
  const routeName = routeNameByView[view]
  if (routeName && route.name !== routeName) router.push({ name: routeName })
})
watch(() => model.themeMode, mode => {
  syncTheme()
  window.localStorage.setItem(themeStorageKey, mode)
}, { flush: 'sync' })
watch(sidebarCollapsed, collapsed => {
  window.localStorage.setItem(sidebarStorageKey, String(collapsed))
}, { flush: 'sync' })
onMounted(() => {
  if (isAuthorize.value) {
    model.loadBusinessBranches().catch(error => console.error('Unable to load Table Booking data:', error))
  }
  document.addEventListener('pointerdown', handleProfileOutsidePointerDown)
  const savedThemeMode = window.localStorage.getItem(themeStorageKey)
  if (themeOptions.some(option => option.value === savedThemeMode)) {
    model.themeMode = savedThemeMode
  }
  sidebarCollapsed.value = window.localStorage.getItem(sidebarStorageKey) === 'true'
  sidebarMediaQuery = window.matchMedia('(max-width: 800px)')
  syncSidebarViewport()
  sidebarMediaQuery.addEventListener('change', syncSidebarViewport)
  colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)')
  syncTheme()
  colorSchemeQuery.addEventListener('change', syncTheme)
})
watch(isAuthorize, authenticated => {
  if (authenticated) {
    model.loadBusinessBranches().catch(error => console.error('Unable to load Table Booking data:', error))
  }
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleProfileOutsidePointerDown)
  if (sidebarMediaQuery) sidebarMediaQuery.removeEventListener('change', syncSidebarViewport)
  if (colorSchemeQuery) colorSchemeQuery.removeEventListener('change', syncTheme)
})
const activeFeature = computed(() => ({
  dashboard: BookingDashboard,
  live: LiveFloorPlan,
  design: FloorPlanDesigner,
  settings: BookingSettings
})[model.activeView])
function openSaleReceipt(sale) {
  const id = String(sale?.id || sale?.name || '').trim()
  if (id) receiptSale.value = { ...sale, id }
}
function closeSaleReceipt() {
  receiptSale.value = null
}
</script>
