from types import SimpleNamespace
from unittest.mock import patch

from frappe.tests.utils import FrappeTestCase

from epos_restaurant_2023.api import api


class TestTableLayout(FrappeTestCase):
    def test_checked_in_sales_keep_reservation_merge_table_ids(self):
        sale = {
            "table_id": "MASTER-TABLE",
            "from_reservation": "RESERVATION-001",
        }

        with patch.object(
            api,
            "get_reservation_table_ids",
            return_value={"RESERVATION-001": ["MERGED-TABLE"]},
        ):
            api.attach_reservation_table_ids([sale])

        self.assertEqual(sale["reservation_table_ids"], ["MASTER-TABLE", "MERGED-TABLE"])

    def test_table_badges_use_cashier_shift_posting_date_for_reservations(self):
        posting_date = "2026-12-18"
        current_date = "2026-12-23"
        profile = SimpleNamespace(sale_view_by_pos_profile=[])

        with patch.object(api.frappe, "get_doc", return_value=profile), \
                patch.object(api, "get_current_cashier_shift", return_value={"posting_date": posting_date}), \
                patch.object(api.frappe.utils, "nowdate", return_value=current_date), \
                patch.object(api.frappe.db, "sql", return_value=[]), \
                patch.object(api, "get_pos_reservations", return_value=[]) as get_reservations:
            result = api.get_sale_list_table_badge({"pos_profile": "POS Profile"})

        self.assertEqual(result, [])
        get_reservations.assert_called_once_with(posting_date, current_date)

    def test_table_badges_allow_explicit_reservation_date_override(self):
        posting_date = "2026-12-18"
        current_date = "2026-12-23"
        requested_date = "2026-12-17"
        profile = SimpleNamespace(sale_view_by_pos_profile=[])

        with patch.object(api.frappe, "get_doc", return_value=profile), \
                patch.object(api, "get_current_cashier_shift", return_value={"posting_date": posting_date}), \
                patch.object(api.frappe.utils, "nowdate", return_value=current_date), \
                patch.object(api.frappe.db, "sql", return_value=[]), \
                patch.object(api, "get_pos_reservations", return_value=[]) as get_reservations:
            result = api.get_sale_list_table_badge({
                "pos_profile": "POS Profile",
                "date": requested_date,
            })

        self.assertEqual(result, [])
        get_reservations.assert_called_once_with(requested_date, requested_date)
