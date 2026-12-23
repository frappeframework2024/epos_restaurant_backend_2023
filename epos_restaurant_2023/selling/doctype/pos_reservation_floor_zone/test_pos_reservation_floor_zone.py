# Copyright (c) 2026, Tes Pheakdey and contributors
# For license information, please see license.txt

import frappe
from frappe.tests.utils import FrappeTestCase


class TestPOSReservationFloorZone(FrappeTestCase):
	def test_zone_layout_round_trip(self):
		table_group = frappe.get_doc({
			"doctype": "Table Group",
			"table_group_name_en": f"Test Zone {frappe.generate_hash(length=8)}",
		}).insert(ignore_permissions=True)
		zone = frappe.get_doc({
			"doctype": "POS Reservation Floor Zone",
			"table_group": table_group.name,
			"zone_name": "Main Dining",
			"zone_type": "dining",
			"desktop_size": "1920x1080",
			"x": 0,
			"y": 0,
			"width": 100,
			"height": 75,
			"background": "#f8fafc",
		}).insert(ignore_permissions=True)

		saved_zone = frappe.get_doc("POS Reservation Floor Zone", zone.name)
		self.assertEqual(saved_zone.table_group, table_group.name)
		self.assertEqual(saved_zone.zone_name, "Main Dining")
		self.assertEqual(saved_zone.desktop_size, "1920x1080")
		self.assertEqual(saved_zone.width, 100)
		self.assertEqual(saved_zone.height, 75)

	def test_zone_layout_can_use_expanded_workspace(self):
		table_group = frappe.get_doc({
			"doctype": "Table Group",
			"table_group_name_en": f"Expanded Zone {frappe.generate_hash(length=8)}",
		}).insert(ignore_permissions=True)
		zone = frappe.get_doc({
			"doctype": "POS Reservation Floor Zone",
			"table_group": table_group.name,
			"zone_name": "Expanded Dining",
			"x": 30,
			"y": 10,
			"width": 150,
			"height": 125,
		}).insert(ignore_permissions=True)

		saved_zone = frappe.get_doc("POS Reservation Floor Zone", zone.name)
		self.assertEqual(saved_zone.x, 30)
		self.assertEqual(saved_zone.width, 150)
		self.assertEqual(saved_zone.height, 125)

	def test_zone_layout_cannot_exceed_expanded_workspace_limit(self):
		table_group = frappe.get_doc({
			"doctype": "Table Group",
			"table_group_name_en": f"Invalid Zone {frappe.generate_hash(length=8)}",
		}).insert(ignore_permissions=True)
		zone = frappe.get_doc({
			"doctype": "POS Reservation Floor Zone",
			"table_group": table_group.name,
			"zone_name": "Outside Canvas",
			"x": 390,
			"y": 0,
			"width": 15,
			"height": 75,
		})

		with self.assertRaises(frappe.ValidationError):
			zone.insert(ignore_permissions=True)
