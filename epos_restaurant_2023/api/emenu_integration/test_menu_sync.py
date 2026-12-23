"""Unit coverage for automatic POS Menu catalog synchronization."""

import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import UUID

from epos_restaurant_2023.api.emenu_integration import sync
from epos_restaurant_2023.hooks import doc_events


class TestMenuSync(unittest.TestCase):
    def setUp(self):
        self.frappe_patch = patch.object(sync, "frappe")
        self.frappe = self.frappe_patch.start()
        self.addCleanup(self.frappe_patch.stop)
        self.frappe.conf = {"emenu_integration": {"api_url": "https://emenu.example"}}
        self.doc = SimpleNamespace(doctype="POS Menu", name="Drinks", flags={})

    def test_hooks_cover_new_documents_updates_and_renames(self):
        hooks = doc_events["POS Menu"]
        self.assertTrue(hooks["before_save"].endswith(".set_emenu_integration_id"))
        for event in ("on_update", "after_rename"):
            self.assertTrue(hooks[event].endswith(".enqueue_menu_emenu_sync"))

    def test_save_and_rename_enqueue_after_commit_without_capturing_old_state(self):
        # Frappe invokes on_update after both insert and update.
        for event, args in (("on_update", ()), ("after_rename", ("Old", "Drinks", False)),
                            ("after_rename", ("Old", "Drinks", True))):
            with self.subTest(event=event, args=args):
                self.frappe.enqueue.reset_mock()
                sync.enqueue_menu_emenu_sync(self.doc, event, *args)
                self.frappe.enqueue.assert_called_once_with(
                    sync.sync_product_to_menu, queue="default", timeout=600,
                    enqueue_after_commit=True,
                )

    def test_unconfigured_site_does_not_enqueue(self):
        self.frappe.conf = {}
        sync.enqueue_menu_emenu_sync(self.doc, "on_update")
        sync.enqueue_menu_emenu_sync(self.doc, "after_rename", "Old", "Drinks", False)
        self.frappe.enqueue.assert_not_called()

    def test_ignored_updates_and_renames_do_not_enqueue(self):
        for event, flag in (("on_update", "ignore_on_update"),
                            ("after_rename", "ignore_after_rename")):
            with self.subTest(event=event):
                self.doc.flags = {flag: True}
                sync.enqueue_menu_emenu_sync(self.doc, event)
        self.frappe.enqueue.assert_not_called()

    def test_unpublished_menu_change_still_queues_snapshot(self):
        # Turning is_emenu off must remove old membership through the snapshot.
        self.doc.is_emenu = 0
        sync.enqueue_menu_emenu_sync(self.doc, "on_update")
        self.frappe.enqueue.assert_called_once()

    def test_catalog_is_read_and_delivered_inside_shared_lock(self):
        cache = self.frappe.cache.return_value
        cache.make_key.return_value = "site:emenu:catalog-sync"
        lock = cache.lock.return_value
        calls = []
        lock.__enter__.side_effect = lambda: calls.append("enter")
        lock.__exit__.side_effect = lambda *args: calls.append("exit")
        with patch.object(sync, "_sync_catalog_to_emenu", side_effect=lambda: calls.append("sync") or "ok"):
            self.assertEqual(sync.sync_product_to_menu(), "ok")
        cache.lock.assert_called_once_with("site:emenu:catalog-sync", timeout=300, blocking_timeout=120)
        self.assertEqual(calls, ["enter", "sync", "exit"])

    def test_catalog_preserves_full_payload_and_commits_ids_before_delivery(self):
        products = [{"id": "product-id"}]
        categories = [{"id": "category-id"}]
        menus = [{"id": "menu-id", "name_en": "Renamed menu"}]
        links = [{"menu_id": "menu-id", "product_id": "product-id"}]
        calls = []
        self.frappe.db.commit.side_effect = lambda: calls.append("commit")
        with patch.object(sync, "_emenu_connection", return_value=("https://emenu.example", "key")), \
             patch.object(sync, "_validate_integration_id"), \
             patch.object(sync, "prepare_category", return_value=categories), \
             patch.object(sync, "prepare_product", return_value=products), \
             patch.object(sync, "_prepare_menu_snapshot", return_value=(menus, links)) as snapshot, \
             patch.object(sync, "_post_emenu_sync", side_effect=lambda *args: calls.append("post") or "ok") as post:
            self.assertEqual(sync._sync_catalog_to_emenu(), "ok")
        snapshot.assert_called_once_with(products)
        self.assertEqual(calls, ["commit", "post"])
        self.assertEqual(post.call_args.args[:3], ("https://emenu.example", "key", sync.CATALOG_SYNC_PATH))
        payload = post.call_args.args[3]
        for key, value in (("categories", categories), ("products", products), ("menus", menus), ("menu_products", links)):
            self.assertEqual(payload[key], value)
        self.assertIn("source_updated_at", payload)

    def test_rename_preserves_menu_and_root_section_ids(self):
        menu_id = "11111111-1111-4111-8111-111111111111"
        product_id = "22222222-2222-4222-8222-222222222222"
        section_ids = []
        for name in ("Drinks", "Beverages"):
            self.frappe.db.sql.return_value = [{
                "name": name, "integration_id": menu_id, "parent_link": None,
                "parent_name": None, "name_en": name, "name_km": "", "image_url": "/photo.png",
                "sort_order": 3, "disabled": 0,
            }]
            with patch.object(sync, "_menu_assignments", return_value=[{"product_id": product_id, "menu_name": name}]):
                menus, links = sync._prepare_menu_snapshot([{"id": product_id}])
            self.assertEqual(menus[0]["id"], menu_id)
            self.assertEqual(menus[0]["name_en"], name)
            self.assertEqual(menus[1]["name_en"], name)
            self.assertEqual(menus[1]["parent_id"], menu_id)
            self.assertEqual(links, [{"menu_id": menus[1]["id"], "product_id": product_id}])
            section_ids.append(menus[1]["id"])
        self.assertEqual(section_ids[0], section_ids[1])
        self.frappe.db.set_value.assert_not_called()

    def test_menu_id_is_assigned_on_creation_and_preserved_on_edit(self):
        doc = MagicMock(doctype="POS Menu")
        doc.get_doc_before_save.return_value = None
        doc.get.return_value = None
        sync.set_emenu_integration_id(doc)
        assigned_id = doc.integration_id
        self.assertEqual(str(UUID(assigned_id)), assigned_id)
        doc.get_doc_before_save.return_value = {"integration_id": assigned_id}
        # Clearing the field on an existing menu recovers the prior ID.
        sync.set_emenu_integration_id(doc)
        self.assertEqual(doc.integration_id, assigned_id)

    def test_duplicated_menu_gets_a_new_id(self):
        copied_id = "11111111-1111-4111-8111-111111111111"
        doc = MagicMock(doctype="POS Menu")
        doc.get_doc_before_save.return_value = None
        doc.get.return_value = copied_id
        self.frappe.db.exists.return_value = True
        sync.set_emenu_integration_id(doc)
        self.assertNotEqual(doc.integration_id, copied_id)
        self.assertEqual(str(UUID(doc.integration_id)), doc.integration_id)
