export function createTableBookingData() {
  const data = {
    floors: [
      {
        name: 'Ground floor',
        rooms: [
          { name: 'Main Dining Hall', type: 'dining', x: 1, y: 2, width: 65, height: 59, background: '#f8fafc', tables: [
            { id: 'T01', label: 'Center West', room: 'Main Dining Hall', capacity: 4, shape: 'square', x: 7, y: 12, status: 'Available', rotation: 0, combinable: true },
            { id: 'T02', label: 'Center Mid', room: 'Main Dining Hall', capacity: 4, shape: 'square', x: 25, y: 12, status: 'Available', rotation: 0, combinable: true },
            { id: 'T03', label: 'Center East', room: 'Main Dining Hall', capacity: 4, shape: 'square', x: 43, y: 12, status: 'Available', rotation: 0, combinable: true },
            { id: 'T04', label: 'Window 1', room: 'Main Dining Hall', capacity: 4, shape: 'round', x: 68, y: 12, status: 'Available', rotation: 0, combinable: true },
            { id: 'T05', label: 'Window 2', room: 'Main Dining Hall', capacity: 2, shape: 'round', x: 12, y: 58, status: 'Available', rotation: 0, combinable: false },
            { id: 'T06', label: 'Center Booth', room: 'Main Dining Hall', capacity: 6, shape: 'rectangle', x: 42, y: 58, status: 'Occupied', rotation: 0, combinable: true }
          ] },
          { name: 'Window Alcove', type: 'window', x: 67, y: 2, width: 32, height: 59, background: '#f1f5f9', tables: [
            { id: 'T07', label: 'Window 3', room: 'Window Alcove', capacity: 2, shape: 'square', x: 12, y: 16, status: 'Occupied', rotation: 0, combinable: true },
            { id: 'T08', label: 'Window 4', room: 'Window Alcove', capacity: 4, shape: 'square', x: 55, y: 16, status: 'Available', rotation: 0, combinable: true },
            { id: 'T09', label: 'Window 5', room: 'Window Alcove', capacity: 4, shape: 'rectangle', x: 24, y: 60, status: 'Available', rotation: 0, combinable: true }
          ] },
          { name: 'Private Salon', type: 'private', x: 1, y: 62, width: 98, height: 36, background: '#f0f4f8', tables: [
            { id: 'T10', label: 'Salon Round', room: 'Private Salon', capacity: 6, shape: 'round', x: 10, y: 18, status: 'Available', rotation: 0, combinable: true },
            { id: 'T11', label: 'Salon 1', room: 'Private Salon', capacity: 6, shape: 'rectangle', x: 44, y: 18, status: 'Available', rotation: 0, combinable: true },
            { id: 'T12', label: 'Salon 2', room: 'Private Salon', capacity: 6, shape: 'rectangle', x: 68, y: 18, status: 'Available', rotation: 0, combinable: true }
          ] }
        ]
      },
      {
        name: 'Rooftop terrace',
        rooms: [
          { name: 'Terrace Lounge', type: 'outdoor', x: 1, y: 2, width: 98, height: 96, background: '#f0f4f8', tables: [
            { id: 'R01', label: 'Terrace 1', room: 'Terrace Lounge', capacity: 2, shape: 'round', x: 10, y: 18, status: 'Available', rotation: 0, combinable: true },
            { id: 'R02', label: 'Terrace 2', room: 'Terrace Lounge', capacity: 4, shape: 'square', x: 34, y: 18, status: 'Occupied', rotation: 0, combinable: true },
            { id: 'R03', label: 'Terrace 3', room: 'Terrace Lounge', capacity: 4, shape: 'rectangle', x: 60, y: 18, status: 'Available', rotation: 0, combinable: true },
            { id: 'R04', label: 'Lounge 1', room: 'Terrace Lounge', capacity: 6, shape: 'round', x: 25, y: 62, status: 'Available', rotation: 0, combinable: true }
          ] }
        ]
      }
    ],
    bookings: [
      { id: 1, reference: 'MV-261130-5011', guest: 'Sophia Alvarez', phone: '+1 (415) 555-0165', date: '2026-12-03', time: '12:30', endTime: '14:00', duration: 90, party: 3, capacity: 4, tables: 'T09', room: 'Window Alcove', status: 'Completed', type: 'Reservation' },
      { id: 2, reference: 'MV-261130-7740', guest: 'Julian Mercer', phone: '+1 (415) 555-0127', date: '2026-12-03', time: '17:00', endTime: '18:00', duration: 60, party: 2, capacity: 2, tables: 'T08', room: 'Window Alcove', status: 'No-show', type: 'Reservation' },
      { id: 3, reference: 'MV-261130-6092', guest: 'Julian Mercer', phone: '+1 (415) 555-0127', date: '2026-12-03', time: '17:30', endTime: '19:00', duration: 90, party: 2, capacity: 2, tables: 'T05', room: 'Main Dining Hall', status: 'Cancelled', type: 'Reservation' },
      { id: 4, reference: 'MV-261130-2088', guest: 'Elena Rostova', phone: '+1 (415) 555-0142', date: '2026-12-03', time: '18:30', endTime: '20:00', duration: 90, party: 5, capacity: 6, tables: 'T06', room: 'Main Dining Hall', status: 'Seated', type: 'Reservation' },
      { id: 5, reference: 'MV-261130-3105', guest: 'Devon Brooks', phone: '+1 (415) 555-0119', date: '2026-12-03', time: '19:00', endTime: '20:15', duration: 75, party: 2, capacity: 2, tables: 'T07', room: 'Window Alcove', status: 'Seated', type: 'Walk-in' },
      { id: 6, reference: 'MV-261130-1042', guest: 'Claire Chen-Moreau', phone: '+1 (415) 555-0193', date: '2026-12-03', time: '19:00', endTime: '21:00', duration: 120, party: 10, capacity: 12, tables: 'T01 + T02 + T03', room: 'Grand Hall Row', status: 'Confirmed', type: 'Reservation' },
      { id: 7, reference: 'MV-261130-4419', guest: 'Marcus Vance', phone: '+1 (415) 555-0188', date: '2026-12-03', time: '20:00', endTime: '21:30', duration: 90, party: 4, capacity: 4, tables: 'T04', room: 'Main Dining Hall', status: 'Pending', type: 'Reservation' }
    ],
    mergePresets: [
      { name: 'Grand Hall Row', tables: ['T01', 'T02', 'T03'], master: 'T01', capacity: 12 },
      { name: 'Center Duo Merge', tables: ['T01', 'T02'], master: 'T01', capacity: 8 },
      { name: 'Private Salon Long Table', tables: ['T11', 'T12'], master: 'T11', capacity: 12 }
    ],
    openingHours: [
      { name: 'Monday', open: true, start: '11:00', end: '22:00' },
      { name: 'Tuesday', open: true, start: '11:00', end: '22:00' },
      { name: 'Wednesday', open: true, start: '11:00', end: '22:00' },
      { name: 'Thursday', open: true, start: '11:00', end: '22:00' },
      { name: 'Friday', open: true, start: '11:00', end: '23:00' },
      { name: 'Saturday', open: true, start: '10:00', end: '23:00' },
      { name: 'Sunday', open: false, start: '10:00', end: '21:00' }
    ]
  }

  const floorByTableId = new Map()
  data.floors.forEach(floor => {
    const sourceRooms = floor.rooms
    const zone = {
      name: floor.name,
      type: sourceRooms[0]?.type || 'dining',
      x: 1,
      y: 1,
      width: 98,
      height: 98,
      background: sourceRooms[0]?.background || '#f8fafc',
      tables: []
    }

    sourceRooms.forEach(room => {
      const roomX = Number(room.x ?? 0)
      const roomY = Number(room.y ?? 0)
      const roomWidth = Number(room.width ?? 100)
      const roomHeight = Number(room.height ?? 100)
      room.tables.forEach(table => {
        const floorX = roomX + roomWidth * Number(table.x ?? 0) / 100
        const floorY = roomY + roomHeight * Number(table.y ?? 0) / 100
        table.x = (floorX - zone.x) / zone.width * 100
        table.y = (floorY - zone.y) / zone.height * 100
        table.room = floor.name
        floorByTableId.set(table.id, floor.name)
        zone.tables.push(table)
      })
    })

    floor.rooms = [zone]
  })

  data.bookings.forEach(booking => {
    const firstTableId = booking.tables.split(' + ')[0]
    if (floorByTableId.has(firstTableId)) booking.room = floorByTableId.get(firstTableId)
  })

  return data
}
