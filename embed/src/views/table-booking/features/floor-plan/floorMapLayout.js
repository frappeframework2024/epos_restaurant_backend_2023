export const FLOOR_MAP_WIDTH = 1024
export const FLOOR_MAP_HEIGHT = 768
export const MAX_ZONE_CANVAS_PERCENT = 400

export function floorMapCanvasStyle(rooms, getRoomPosition) {
  if (rooms.length !== 1) return undefined

  const position = getRoomPosition(rooms[0])
  const right = percentValue(position.left, 0) + percentValue(position.width, 100)
  const bottom = percentValue(position.top, 0) + percentValue(position.height, 100)
  const minWidth = Math.ceil(right * FLOOR_MAP_WIDTH / 100)
  const minHeight = Math.ceil(bottom * FLOOR_MAP_HEIGHT / 100)

  return {
    width: `max(100%, ${minWidth}px)`,
    minWidth: `${minWidth}px`,
    height: `max(100%, ${minHeight}px)`,
    minHeight: `${minHeight}px`
  }
}

export function floorMapRoomStyle(room, rooms, getRoomPosition) {
  const position = getRoomPosition(room)
  if (rooms.length !== 1) return position

  return {
    ...position,
    left: `${percentValue(position.left, 0) * FLOOR_MAP_WIDTH / 100}px`,
    top: `${percentValue(position.top, 0) * FLOOR_MAP_HEIGHT / 100}px`,
    width: `${percentValue(position.width, 100) * FLOOR_MAP_WIDTH / 100}px`,
    height: `${percentValue(position.height, 100) * FLOOR_MAP_HEIGHT / 100}px`
  }
}

function percentValue(value, fallback) {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : fallback
}
