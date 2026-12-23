import json
import time
import frappe
import base64
from py_linq import Enumerable
from frappe.utils import today, add_to_date
from datetime import datetime, timedelta
import calendar
from dateutil import relativedelta
from frappe import _
from epos_restaurant_2023.api.api import get_current_shift_information,update_pos_reservation_and_sale_payment

@frappe.whitelist()
def get_pos_reservation_list(property,arrival_date): 
    sql = """select name from `tabPOS Reservation` 
    where 1= 1
        and case when coalesce(property,'') = '' then %(property)s else coalesce(property,'') end = %(property)s
        and arrival_date = %(arrival_date)s
        and reservation_status in ('Confirmed')"""
        
    get_list =  frappe.db.sql(sql,{"property":property, "arrival_date":arrival_date },as_dict = 1)
    if get_list:
        result = []
        for g in get_list:
            doc = frappe.get_doc("POS Reservation", g.name)
            result.append(doc)

        return result
    
    else:
        return False


def _parse_reservation_query_list(value, label):
    if value is None:
        return []
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except (TypeError, ValueError):
            frappe.throw(_("Invalid {0}").format(label))
    if not isinstance(value, list):
        frappe.throw(_("Invalid {0}").format(label))
    return value


@frappe.whitelist("POST")
def get_reservation_page(
    property,
    fields=None,
    filters=None,
    or_filters=None,
    search="",
    order_field="modified",
    order_direction="desc",
    limit=20,
    limit_start=0,
    include_total=0,
):
    if not isinstance(property, str) or not property:
        frappe.throw(_("A business branch is required"))

    meta = frappe.get_meta("POS Reservation")
    field_types = {
        field.fieldname: field.fieldtype
        for field in meta.fields
        if field.fieldname
    }
    valid_fields = set(field_types) | {
        "name", "owner", "creation", "modified", "modified_by", "docstatus"
    }
    unsupported_field_types = {
        "Section Break", "Column Break", "Tab Break", "Table", "Table MultiSelect",
        "HTML", "HTML Editor", "Button", "Fold", "Heading", "Image", "Signature",
    }
    list_fields = {
        fieldname for fieldname in valid_fields
        if field_types.get(fieldname) not in unsupported_field_types
    }

    requested_fields = _parse_reservation_query_list(fields, _("fields"))
    if any(not isinstance(fieldname, str) for fieldname in requested_fields):
        frappe.throw(_("Invalid reservation list field"))
    requested_fields = list(dict.fromkeys(requested_fields or ["name"]))
    if any(fieldname not in list_fields for fieldname in requested_fields):
        frappe.throw(_("Invalid reservation list field"))
    if "name" not in requested_fields:
        requested_fields.append("name")

    query_filters = [["property", "=", property]]
    for filter_row in _parse_reservation_query_list(filters, _("filters")):
        if not isinstance(filter_row, (list, tuple)) or len(filter_row) != 3:
            frappe.throw(_("Invalid reservation filter"))
        fieldname, operator, value = filter_row
        operator = str(operator).lower()
        if not isinstance(fieldname, str) or fieldname not in list_fields or operator not in {
            "=", "!=", ">", ">=", "<", "<=", "like", "not like",
            "in", "not in", "between", "is",
        }:
            frappe.throw(_("Invalid reservation filter"))
        query_filters.append([fieldname, operator, value])

    query_or_filters = []
    for filter_row in _parse_reservation_query_list(or_filters, _("or filters")):
        if not isinstance(filter_row, (list, tuple)) or len(filter_row) != 3:
            frappe.throw(_("Invalid reservation filter"))
        fieldname, operator, value = filter_row
        operator = str(operator).lower()
        if not isinstance(fieldname, str) or fieldname not in list_fields or operator not in {
            "=", "!=", ">", ">=", "<", "<=", "like", "not like",
            "in", "not in", "between", "is",
        }:
            frappe.throw(_("Invalid reservation filter"))
        query_or_filters.append([fieldname, operator, value])

    search_text = str(search or "").strip()
    if search_text and query_or_filters:
        frappe.throw(_("Search cannot be combined with OR filters"))
    if search_text:
        searchable_fields = [
            "name", "reference_number", "guest_name", "custom_guest_name",
            "phone_number", "guest_phone_number",
        ]
        query_or_filters = [
            [fieldname, "like", "%{0}%".format(search_text)]
            for fieldname in searchable_fields
            if fieldname in list_fields
        ]

    if not isinstance(order_field, str) or order_field not in list_fields:
        order_field = "modified"
    order_direction = "asc" if str(order_direction).lower() == "asc" else "desc"
    try:
        page_size = min(max(int(limit), 1), 1000)
        offset = max(int(limit_start), 0)
    except (TypeError, ValueError):
        frappe.throw(_("Invalid reservation pagination"))

    records = frappe.get_list(
        "POS Reservation",
        fields=requested_fields,
        filters=query_filters,
        or_filters=query_or_filters,
        order_by="{0} {1}".format(order_field, order_direction),
        limit_start=offset,
        limit_page_length=page_size + 1,
    )
    has_more = len(records) > page_size
    records = records[:page_size]

    if records:
        names = [record.name for record in records]
        placeholders = ", ".join(["%s"] * len(names))
        child_rows = frappe.db.sql(
            """
                SELECT parent, table_id
                FROM `tabPOS Reservation Tables`
                WHERE parent IN ({0})
                    AND parenttype = %s
                    AND parentfield = %s
                ORDER BY parent, idx
            """.format(placeholders),
            tuple(names) + ("POS Reservation", "tables"),
            as_dict=True,
        )
        child_tables = {}
        for row in child_rows:
            child_tables.setdefault(row.parent, []).append({"table_id": row.table_id})
        for record in records:
            record["tables"] = child_tables.get(record.name, [])

    total = None
    if include_total and not search_text:
        count_rows = frappe.get_list(
            "POS Reservation",
            fields=["count(name) as total"],
            filters=query_filters,
            or_filters=query_or_filters,
            limit_page_length=1,
        )
        total = count_rows[0].get("total", 0) if count_rows else 0

    return {
        "records": records,
        "total": total,
        "has_more": has_more,
    }


def _format_reservation_audit_value(value):
    if value is None or value == "":
        return _("Empty")
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False, sort_keys=True)
    return str(value)


def _get_reservation_version_changes(version_data):
    if not isinstance(version_data, dict):
        frappe.throw(_("Reservation history contains invalid version data"))

    changes = []
    reservation_meta = frappe.get_meta("POS Reservation")
    child_meta = frappe.get_meta("POS Reservation Tables")

    for changed in version_data.get("changed") or []:
        if not isinstance(changed, (list, tuple)) or len(changed) < 3:
            continue
        fieldname, old_value, new_value = changed[:3]
        if not isinstance(fieldname, str):
            continue
        field = reservation_meta.get_field(fieldname)
        changes.append({
            "fieldname": fieldname,
            "label": field.label if field and field.label else fieldname.replace("_", " ").title(),
            "old_value": _format_reservation_audit_value(old_value),
            "new_value": _format_reservation_audit_value(new_value),
        })

    for row_change in version_data.get("row_changed") or []:
        if not isinstance(row_change, dict):
            continue
        row_data = row_change.get("data") or {}
        for changed in row_data.get("changed") or []:
            if not isinstance(changed, (list, tuple)) or len(changed) < 3:
                continue
            fieldname, old_value, new_value = changed[:3]
            if not isinstance(fieldname, str):
                continue
            field = child_meta.get_field(fieldname)
            label = field.label if field and field.label else fieldname.replace("_", " ").title()
            changes.append({
                "fieldname": "tables",
                "label": _("Table · {0}").format(label),
                "old_value": _format_reservation_audit_value(old_value),
                "new_value": _format_reservation_audit_value(new_value),
            })

    for key, action in (("added", _("Table assigned")), ("removed", _("Table removed"))):
        for row in version_data.get(key) or []:
            if not isinstance(row, dict):
                continue
            row_doctype = row.get("doctype")
            if row_doctype and row_doctype != "POS Reservation Tables":
                continue
            table_id = row.get("table_id") or row.get("table_number")
            if not row_doctype and not table_id:
                continue
            changes.append({
                "fieldname": "tables",
                "label": action,
                "old_value": _format_reservation_audit_value(table_id) if key == "removed" else _("Empty"),
                "new_value": _format_reservation_audit_value(table_id) if key == "added" else _("Empty"),
            })

    return changes


@frappe.whitelist()
def get_reservation_audit_trail(reservation_id, property):
    if not isinstance(reservation_id, str) or not reservation_id:
        frappe.throw(_("A reservation is required"))
    if not isinstance(property, str) or not property:
        frappe.throw(_("A business branch is required"))

    reservation = frappe.get_doc("POS Reservation", reservation_id)
    reservation.check_permission("read")
    if reservation.property != property:
        frappe.throw(_("You do not have permission to view this reservation history"), frappe.PermissionError)

    actor_names = {}

    def get_actor_name(user):
        if not user:
            return _("Unknown user")
        if user not in actor_names:
            actor_names[user] = frappe.db.get_value("User", user, "full_name") or user
        return actor_names[user]

    events = [{
        "name": "created",
        "kind": "created",
        "title": _("Reservation created"),
        "actor": get_actor_name(reservation.owner),
        "timestamp": reservation.creation,
        "changes": [],
        "content": "",
    }]

    versions = frappe.get_all(
        "Version",
        filters={"ref_doctype": "POS Reservation", "docname": reservation_id},
        fields=["name", "owner", "creation", "data"],
        order_by="creation desc",
        limit_page_length=0,
    )
    for version in versions:
        try:
            version_data = json.loads(version.data or "{}")
        except (TypeError, ValueError):
            frappe.throw(_("Reservation history contains invalid version data"))

        changes = _get_reservation_version_changes(version_data)
        if not changes:
            continue
        changed_fields = {change["fieldname"] for change in changes}
        title = _("Reservation status changed") if "reservation_status" in changed_fields else _("Reservation updated")
        events.append({
            "name": version.name,
            "kind": "updated",
            "title": title,
            "actor": get_actor_name(version.owner),
            "timestamp": version.creation,
            "changes": changes,
            "content": "",
        })

    comment_fields = ["name", "owner", "creation", "content"]
    if frappe.get_meta("Comment").has_field("subject"):
        comment_fields.append("subject")
    comments = frappe.get_all(
        "Comment",
        filters={"reference_doctype": "POS Reservation", "reference_name": reservation_id},
        fields=comment_fields,
        order_by="creation desc",
        limit_page_length=0,
    )
    for comment in comments:
        events.append({
            "name": comment.name,
            "kind": "comment",
            "title": comment.get("subject") or _("Comment"),
            "actor": get_actor_name(comment.owner),
            "timestamp": comment.creation,
            "changes": [],
            "content": comment.content or "",
        })

    events.sort(key=lambda event: str(event["timestamp"] or ""), reverse=True)
    return {"events": events}


@frappe.whitelist()
def pos_reservation_check_in(business_branch,pos_profile,device_name,reservation_id):
    if  frappe.request.method != "POST":        
        frappe.local.response.update({
            "message": _("Method Not Allowed"),
            "http_status_code": 405 
        }) 
        return
    
    # check working day information
    
    shift_information = get_current_shift_information(business_branch,pos_profile)
    if not shift_information:
        frappe.local.response.update({
            "message": _("No Shift Information Found"),
            "http_status_code": 404
        })
        return

    if not shift_information.get("working_day" , None):
        frappe.local.response.update({
            "message": _("No Working Day Information Found"),
            "http_status_code": 404
        })
        return
        
    if not shift_information.get("cashier_shift" , None):   
        frappe.local.response.update({
            "message": _("No Cashier Shift Information Found"),
            "http_status_code": 404
        })
        return
        
    
    
    reservation_doc = frappe.get_doc("POS Reservation", reservation_id)
    if reservation_doc.docstatus != 1:
        frappe.local.response.update({
            "message": _("Invalid Reservation"),
            "http_status_code": 404
        })
        return
    
    working_day = shift_information.get("working_day")
    # if reservation_doc.arrival_date != working_day.get("posting_date"):
    #     frappe.local.response.update({
    #         "message": _("Reservation Arrival Date is not match with Working Day"),
    #         "http_status_code": 404
    #     })
    #     return
    
    table = frappe.db.exists("Tables Number", reservation_doc.table_id)
    if not table:
        frappe.local.response.update({
            "message": _("Table Not Found"),
            "http_status_code": 404
        })
        return
    
    # check customer
    customer = frappe.db.exists("Customer", reservation_doc.guest)
    if not customer:
        frappe.local.response.update({
            "message": _("Customer Not Found"),
            "http_status_code": 404
        })
        return
    
    customer = frappe.get_doc("Customer", reservation_doc.guest)
    table = frappe.get_doc("Tables Number", reservation_doc.table_id) 
    pos_profile = frappe.get_doc("POS Profile", pos_profile)
    cashier_shift = shift_information.get("cashier_shift")
    

    sale_json = prepare_sale_doc(device_name=device_name,
                                pos_profile=pos_profile,                                
                                working_day=working_day,
                                cashier_shift=cashier_shift,
                                customer=customer,
                                reservation=reservation_doc,
                                table=table
                            )
 
    sale_doc = frappe.get_doc(sale_json)
    sale_doc.insert(ignore_permissions=True)
    
    update_pos_reservation_and_sale_payment(reservation_name=reservation_doc.name,reservation_status="Dine-in",sale=sale_doc.name, is_commit=True)
                     
    
    return sale_doc



def prepare_sale_doc(device_name, pos_profile, working_day, cashier_shift, customer, reservation, table): 
    now = datetime.now()
    user = frappe.get_doc("User", frappe.session.user)    
    price_rule = table.price_rule if table.price_rule else (customer.price_rule if customer.price_rule else pos_profile.price_rule)
    exchange_rate = get_exchange_rate()
    
    sale_json = {
        "doctype": "Sale",
        "modified": now,
        "creation": now,
        "sale_status": "Hold Order",
        "cashier_shift": cashier_shift.get("name"),
        "shift_name": cashier_shift.get("shift_name"),
        "working_day": working_day.get("name"),
        "exchange_rate": exchange_rate.get("exchange_rate"),
        "change_exchange_rate": exchange_rate.get("change_exchange_rate"),
        "outlet": pos_profile.outlet,
        "stock_location": pos_profile.stock_location,
        "table_id": table.name,
        "tbl_number": table.tbl_number,
        "pos_profile": pos_profile.name,
        "pos_station_name": device_name,
        "price_rule": price_rule,
        "business_branch": pos_profile.business_branch,
        "sale_type": pos_profile.default_sale_type,
        "discount_type": "Percent",
        "grand_total": 0,
        "guest_cover": reservation.total_guest,
        "discount": 0,
        "sub_total": 0,
        "payment": [], 
        "commission_type": "Percent",
        "commission": 0,
        "commission_note": '',
        "commission_amount": 0,
        "created_by": user.full_name,
        "new_sale_default_pos_menu": "",
        "submitted_default_pos_menu": "",
        "sale_products": [],
        "product_variants": [],
        "from_reservation": reservation.name,        
        "posting_date" : working_day.get("posting_date"),
        "customer" : reservation.guest,
        "customer_photo" : reservation.guest_photo,
        "customer_name" : reservation.guest_name,
        "customer_group" : reservation.guest_type,
        "deposit" : reservation.total_deposit,
        
    }
    
    return sale_json
    
    
    
def get_exchange_rate():
    #main currency information
    main_currency = frappe.get_doc("Currency",frappe.db.get_default("currency"))
    second_currency = frappe.get_doc("Currency",frappe.db.get_default("second_currency"))
    exchange_rate_main_currency = frappe.db.get_default("exchange_rate_main_currency")
    
    to_currency = second_currency.name
    if (exchange_rate_main_currency != main_currency.name):
        to_currency = main_currency.name  

    sql = """select 
                posting_date,
                exchange_rate,
                exchange_rate_input,
                change_exchange_rate,
                change_exchange_rate_input 
            from `tabCurrency Exchange` 
            where docstatus=1 
            and from_currency= %(from_currency)s
            and to_currency=%(to_currency) s
            order by posting_date desc
            limit 1"""
            

    exchange_rate = frappe.db.sql(sql,{
                                        "from_currency":exchange_rate_main_currency,
                                        "to_currency":to_currency,
                                    }, as_dict= 1)
    
    return exchange_rate[0] if  exchange_rate else {
        "posting_date": None,
        "exchange_rate":1,
        "exchange_rate_input":1,
        "change_exchange_rate":1,
        "change_exchange_rate_input":1 
    }