# Copyright (c) 2023, Tes Pheakdey and Contributors
# See license.txt

from epos_restaurant_2023.api.pos_reservation import _get_reservation_version_changes
from frappe.tests.utils import FrappeTestCase


class TestPOSReservation(FrappeTestCase):
    def test_version_changes_include_status_and_table_assignments(self):
        changes = _get_reservation_version_changes({
            "changed": [["reservation_status", "Pending", "Confirmed"]],
            "added": [{
                "doctype": "POS Reservation Tables",
                "table_id": "TABLE-001",
            }],
            "removed": [{
                "doctype": "POS Reservation Tables",
                "table_id": "TABLE-002",
            }],
        })

        self.assertEqual(changes[0]["label"], "Reservation Status")
        self.assertEqual(changes[0]["old_value"], "Pending")
        self.assertEqual(changes[0]["new_value"], "Confirmed")
        self.assertEqual(changes[1]["label"], "Table assigned")
        self.assertEqual(changes[1]["new_value"], "TABLE-001")
        self.assertEqual(changes[2]["label"], "Table removed")
        self.assertEqual(changes[2]["old_value"], "TABLE-002")
