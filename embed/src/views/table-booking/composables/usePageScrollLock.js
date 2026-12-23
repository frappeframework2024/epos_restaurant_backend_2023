import { onBeforeUnmount, watch } from 'vue'

let activeLocks = 0
let originalStyles = null

export function usePageScrollLock(isLocked) {
  let releaseLock = null

  function lockPageScroll() {
    if (releaseLock || typeof document === 'undefined') return

    if (activeLocks === 0) {
      const body = document.body
      const root = document.documentElement
      const scrollbarWidth = window.innerWidth - root.clientWidth
      originalStyles = {
        bodyOverflow: body.style.overflow,
        bodyPaddingRight: body.style.paddingRight,
        bodyOverscrollBehavior: body.style.overscrollBehavior,
        rootOverflow: root.style.overflow,
        rootOverscrollBehavior: root.style.overscrollBehavior
      }
      body.style.overflow = 'hidden'
      body.style.overscrollBehavior = 'none'
      if (scrollbarWidth > 0) {
        body.style.paddingRight = `calc(${getComputedStyle(body).paddingRight} + ${scrollbarWidth}px)`
      }
      root.style.overflow = 'hidden'
      root.style.overscrollBehavior = 'none'
    }

    activeLocks += 1
    releaseLock = () => {
      activeLocks -= 1
      if (activeLocks > 0 || !originalStyles) return

      document.body.style.overflow = originalStyles.bodyOverflow
      document.body.style.paddingRight = originalStyles.bodyPaddingRight
      document.body.style.overscrollBehavior = originalStyles.bodyOverscrollBehavior
      document.documentElement.style.overflow = originalStyles.rootOverflow
      document.documentElement.style.overscrollBehavior = originalStyles.rootOverscrollBehavior
      originalStyles = null
    }
  }

  function unlockPageScroll() {
    if (!releaseLock) return
    const release = releaseLock
    releaseLock = null
    release()
  }

  watch(isLocked, locked => {
    if (locked) lockPageScroll()
    else unlockPageScroll()
  }, { immediate: true, flush: 'sync' })

  onBeforeUnmount(unlockPageScroll)
}
