# Copyright (c) 2022, Tes Pheakdey and Contributors
# See license.txt

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import frappe
from frappe.tests.utils import FrappeTestCase

from epos_restaurant_2023.employee_management.doctype.employee import employee as employee_controller


class TestEmployee(FrappeTestCase):
    def test_get_my_profile_is_scoped_to_the_logged_in_user(self):
        profile = {"name": "EMP-0001", "employee_name": "Staff"}

        with patch.object(employee_controller.frappe.session, "user", "staff@example.com"):
            with patch.object(employee_controller.frappe, "get_all", return_value=[profile]) as get_all:
                result = employee_controller.get_my_profile()

        self.assertEqual(get_all.call_args.kwargs["filters"], {"user_id": "staff@example.com"})
        self.assertIn("username", get_all.call_args.kwargs["fields"])
        self.assertNotIn("password", get_all.call_args.kwargs["fields"])
        self.assertEqual(result, profile)

    def test_update_my_profile_updates_only_the_linked_employee_and_user(self):
        profile = {"name": "EMP-0001", "employee_name": "Old Name", "username": "old-user"}
        employee_doc = MagicMock()
        employee_doc.flags = SimpleNamespace()
        user_doc = MagicMock()

        with patch.object(employee_controller.frappe.session, "user", "staff@example.com"):
            with patch.object(employee_controller, "_get_current_user_employee", return_value=profile):
                with patch.object(employee_controller.frappe, "get_doc", side_effect=[employee_doc, user_doc]) as get_doc:
                    result = employee_controller.update_my_profile("  New Name  ", " new-user ")

        self.assertEqual(employee_doc.employee_name, "New Name")
        self.assertEqual(employee_doc.username, "new-user")
        self.assertTrue(employee_doc.flags.ignore_permissions)
        self.assertTrue(employee_doc.flags.ignore_on_update)
        employee_doc.save.assert_called_once_with()
        get_doc.assert_any_call("Employee", "EMP-0001")
        get_doc.assert_any_call("User", "staff@example.com")
        self.assertEqual(user_doc.first_name, "New Name")
        self.assertEqual(user_doc.username, "new-user")
        user_doc.save.assert_called_once_with(ignore_permissions=True)
        self.assertEqual(result, profile)

    def test_update_my_profile_rejects_an_empty_name(self):
        with patch.object(employee_controller, "_get_current_user_employee") as get_profile:
            with self.assertRaises(frappe.ValidationError):
                employee_controller.update_my_profile("  ")

        get_profile.assert_not_called()

    def test_update_my_profile_rejects_an_empty_username(self):
        with patch.object(employee_controller, "_get_current_user_employee") as get_profile:
            with self.assertRaises(frappe.ValidationError):
                employee_controller.update_my_profile("Staff", "  ")

        get_profile.assert_not_called()

    def test_update_my_profile_rejects_username_with_spaces(self):
        with patch.object(employee_controller, "_get_current_user_employee") as get_profile:
            with self.assertRaises(frappe.ValidationError):
                employee_controller.update_my_profile("Staff", "staff user")

        get_profile.assert_not_called()

    def test_administrator_cannot_change_username(self):
        with patch.object(employee_controller.frappe.session, "user", "Administrator"):
            with patch.object(employee_controller, "_get_current_user_employee") as get_profile:
                with self.assertRaises(frappe.ValidationError):
                    employee_controller.update_my_profile("Administrator", "new-admin")

        get_profile.assert_not_called()
