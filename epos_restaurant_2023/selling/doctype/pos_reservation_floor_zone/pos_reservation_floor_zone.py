# Copyright (c) 2026, Tes Pheakdey and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt

MAX_ZONE_CANVAS_PERCENT = 400


class POSReservationFloorZone(Document):
	def validate(self):
		if not self.zone_name:
			self.zone_name = self.table_group

		for fieldname, minimum in (("x", 0), ("y", 0), ("width", 15), ("height", 15)):
			value = flt(self.get(fieldname))
			if value < minimum or value > MAX_ZONE_CANVAS_PERCENT:
				message = _("{0} must be between {1}% and {2}%.").format(
					self.meta.get_label(fieldname), minimum, MAX_ZONE_CANVAS_PERCENT
				)
				frappe.throw(message)

		if flt(self.x) + flt(self.width) > MAX_ZONE_CANVAS_PERCENT:
			frappe.throw(_("Zone width and X position cannot exceed {0}%.").format(MAX_ZONE_CANVAS_PERCENT))
		if flt(self.y) + flt(self.height) > MAX_ZONE_CANVAS_PERCENT:
			frappe.throw(_("Zone height and Y position cannot exceed {0}%.").format(MAX_ZONE_CANVAS_PERCENT))

		self.desktop_size = self.desktop_size or "custom"
