function parseSaleCreation(value) {
  if (!value) return null
  const date = new Date(String(value).replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatSaleArrivalDateTime(value) {
  const date = parseSaleCreation(value)
  return date
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
    : '—'
}

function formatElapsedMinutes(elapsedMinutes) {
  if (elapsedMinutes < 1) return 'Less than a minute'
  if (elapsedMinutes < 60) return `${elapsedMinutes} min`

  const hours = Math.floor(elapsedMinutes / 60)
  const minutes = elapsedMinutes % 60
  if (hours < 24) return minutes ? `${hours} hr ${minutes} min` : `${hours} hr`

  const days = Math.floor(hours / 24)
  const remainingHours = hours % 24
  const dayLabel = days === 1 ? 'day' : 'days'
  const hourLabel = remainingHours === 1 ? 'hr' : 'hrs'
  return remainingHours
    ? `${days} ${dayLabel} ${remainingHours} ${hourLabel}`
    : `${days} ${dayLabel}`
}

export function formatSaleDuration(startValue, endValue) {
  const start = parseSaleCreation(startValue)
  const end = parseSaleCreation(endValue)
  if (!start || !end) return '—'
  const elapsedMinutes = Math.max(0, Math.floor((end.getTime() - start.getTime()) / 60_000))
  return formatElapsedMinutes(elapsedMinutes)
}

export function formatSaleOccupiedDuration(value, now = Date.now()) {
  const date = parseSaleCreation(value)
  if (!date) return '—'

  const elapsedMinutes = Math.max(0, Math.floor((now - date.getTime()) / 60_000))
  if (elapsedMinutes < 1) return 'Just now'
  return `${formatElapsedMinutes(elapsedMinutes)} ago`
}
