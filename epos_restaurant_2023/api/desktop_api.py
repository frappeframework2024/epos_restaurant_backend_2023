import numpy as np
import json
from html.parser import HTMLParser
from PIL import Image
from epos_restaurant_2023.api.product import get_product_by_menu
from epos_restaurant_2023.api.api import get_system_settings
from epos_restaurant_2023.api.printing import (
    get_print_context, 
    print_bill,
    print_kitchen_order,
    print_waiting_slip,
    print_voucher_invoice,
    print_from_print_format,
    generate_qrcode_base64
    )
import frappe


class _ReceiptSpreadsheetParser(HTMLParser):
    _BLOCK_TAGS = {
        "address", "article", "blockquote", "center", "div", "footer", "h1", "h2",
        "h3", "h4", "h5", "h6", "header", "li", "p", "pre", "section"
    }

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows = []
        self._row = None
        self._cell = None
        self._outside_text = []
        self._outside_bold = False
        self._outside_alignment = "left"
        self._skip_tags = []

    @staticmethod
    def _normalize_text(value):
        return "\n".join(" ".join(line.split()) for line in value.splitlines()).strip()

    @staticmethod
    def _alignment(attributes):
        values = dict(attributes)
        alignment = values.get("align", "").lower()
        for rule in values.get("style", "").split(";"):
            key, separator, value = rule.partition(":")
            if separator and key.strip().lower() == "text-align":
                alignment = value.strip().lower()
                break
        return alignment if alignment in {"left", "center", "right"} else ""

    def _flush_outside_text(self):
        value = self._normalize_text("".join(self._outside_text))
        if value:
            self.rows.append([{
                "value": value,
                "bold": self._outside_bold,
                "alignment": self._outside_alignment
            }])
        self._outside_text = []
        self._outside_bold = False
        self._outside_alignment = "left"

    def _flush_cell(self):
        if self._cell is None:
            return
        self._cell["value"] = self._normalize_text("".join(self._cell.pop("text")))
        self._row.append(self._cell)
        self._cell = None

    def _flush_row(self):
        self._flush_cell()
        if self._row is not None and any(cell["value"] for cell in self._row):
            self.rows.append(self._row)
        self._row = None

    def handle_starttag(self, tag, attrs):
        if self._skip_tags:
            if tag in {"script", "style"}:
                self._skip_tags.append(tag)
            return
        if tag in {"script", "style"}:
            self._skip_tags.append(tag)
            return

        attributes = dict(attrs)
        if tag == "tr":
            self._flush_outside_text()
            self._flush_row()
            self._row = []
        elif tag in {"td", "th"}:
            if self._row is None:
                self._row = []
            self._flush_cell()
            self._cell = {
                "text": [],
                "bold": tag == "th",
                "alignment": self._alignment(attrs) or "left"
            }
        elif tag == "br":
            self.handle_data("\n")
        elif tag == "img" and attributes.get("alt"):
            self.handle_data(attributes["alt"])
        elif self._cell is not None and (
            tag in {"b", "strong", "h1", "h2", "h3", "h4", "h5", "h6"}
        ):
            self._cell["bold"] = True
        elif self._cell is None and self._row is None and tag in {"b", "strong"}:
            self._outside_bold = True
        elif self._cell is None and self._row is None and tag in self._BLOCK_TAGS:
            self._flush_outside_text()
            if tag in {"h1", "h2", "h3", "h4", "h5", "h6"} or tag in {"b", "strong"}:
                self._outside_bold = True
            alignment = self._alignment(attrs)
            if alignment:
                self._outside_alignment = alignment

    def handle_endtag(self, tag):
        if self._skip_tags:
            if tag == self._skip_tags[-1]:
                self._skip_tags.pop()
            return
        if tag in {"td", "th"}:
            self._flush_cell()
        elif tag == "tr":
            self._flush_row()
        elif self._cell is None and self._row is None and tag in self._BLOCK_TAGS:
            self._flush_outside_text()

    def handle_data(self, data):
        if self._skip_tags:
            return
        if self._cell is not None:
            self._cell["text"].append(data)
        else:
            self._outside_text.append(data)

    def close(self):
        super().close()
        self._flush_row()
        self._flush_outside_text()


@frappe.whitelist()
def dome():
    return print_from_print_format(data = {
                "action" : "print_report",                
                "doc": "Working Day",
                "name":"WD2024-0008",
                "print_format": "Working Day Sale Summary",
                "pos_profile":"Main POS Profile",
                "outlet":"Main Outlet",
                "letterhead":"Downtown Letterhead"
            })

@frappe.whitelist(allow_guest=True)
def get_pos_receipt_template():
    sql = """select boldreport_report_id , name from `tabPOS Receipt Template`"""
    data = frappe.db.sql(sql,as_dict=1)
    ## pos print format
    pos_print_format_sql = """select boldreport_report_id , print_format as name from `tabPOS Print Format Setting`"""
    pos_print_format = frappe.db.sql(pos_print_format_sql,as_dict=1)    
    return data + pos_print_format

@frappe.whitelist(allow_guest=True)
def get_boldreport_setting():
    settings = frappe.db.get_value("ePOS Settings",None,["server_report_url","server_report_token"], as_dict=True)   
    return {"boldreport_url":settings.server_report_url,"boldreport_authorize":settings.server_report_token}


@frappe.whitelist(allow_guest=True)
def get_bill_template_api(name,template,seat_number = "", reprint=0):
    if not frappe.db.exists("Sale",name):
        return ""    
    doc = frappe.get_doc("Sale", name) 
    data_template,css,width,fixed_height = frappe.db.get_value(
        "POS Receipt Template",template,["template","style","width","fixed_height"]
    )
    html= frappe.render_template(data_template, get_print_context(doc=doc,seat_number=seat_number, reprint=reprint))
    return {"html":html,"css":css,"width":width,"fixed_height":fixed_height}


def _get_closed_sale_receipt_data(name):
    if not frappe.db.exists("Sale", name):
        frappe.throw("Sale not found.")

    sale = frappe.get_doc("Sale", name)
    if not frappe.has_permission("Sale", "read", doc=sale):
        frappe.throw("You do not have permission to export this Sale.", frappe.PermissionError)

    status = str(sale.get("sale_status") or sale.get("status") or "").lower().replace("-", " ").replace("_", " ")
    is_closed = bool(sale.get("closed_date")) or int(sale.docstatus or 0) == 1
    is_closed = is_closed or "closed" in status or "check out" in status
    if not is_closed:
        frappe.throw("Receipt actions are available only for closed Sales.")

    profile_name = str(sale.get("pos_profile") or "").strip()
    if not profile_name:
        frappe.throw("The Sale has no POS Profile.")
    profile = frappe.get_cached_doc("POS Profile", profile_name)
    setting_name = str(profile.get("default_pos_receipt") or "").strip()
    if not setting_name:
        frappe.throw("The POS Profile has no Default POS Receipt configured.")
    setting = frappe.get_cached_doc("POS Print Format Setting", setting_name)
    template_name = str(setting.get("pos_receipt_template") or "").strip()
    if not template_name:
        frappe.throw("The Default POS Receipt has no POS Receipt Template configured.")
    template = frappe.get_cached_doc("POS Receipt Template", template_name)
    return sale, setting, template


@frappe.whitelist()
def download_closed_sale_receipt_pdf(name):
    from epos_restaurant_2023.api.pdf import get_pdf

    sale, setting, template = _get_closed_sale_receipt_data(name)
    rendered = frappe.render_template(
        template.template,
        get_print_context(doc=sale)
    )
    css = template.style or ""
    margins = {
        "right": max(float(setting.receipt_margin_right or 0), 3),
        "left": max(float(setting.receipt_margin_left or 0), 3)
    }
    width_in = float(setting.receipt_width or 0) or 3.14
    height_in = float(setting.receipt_height or 0) or 11.69
    page_width_mm = width_in * 25.4
    page_height_mm = height_in * 25.4
    template_width_px = max(float(template.width or 570), 1)
    print_scale = min(
        1,
        max(
            0.01,
            (page_width_mm - margins["left"] - margins["right"]) * 96 / 25.4 / template_width_px
        )
    )
    page_css = (
        f"@page {{ size: {page_width_mm}mm {page_height_mm}mm; margin: 0 "
        f"{margins['right']}mm 0 {margins['left']}mm; }}\n"
        "html, body { height: auto !important; min-height: 0 !important; margin: 0 !important; }\n"
        f"@media print {{ body {{ box-sizing: content-box !important; width: {template_width_px}px !important; "
        "max-width: none !important; padding: 0 !important; } "
        "body > :first-child { margin-top: 0 !important; } }\n"
        "html, body, body * { overflow: visible !important; }"
    )
    html = (
        "<!doctype html><html><head><meta charset='utf-8'>"
        "<meta name='viewport' content='width=device-width, initial-scale=1'>"
        f"<base href='{frappe.utils.get_url()}/'>"
        f"<style>{css}\n{page_css}</style></head><body>{rendered}</body></html>"
    )
    options = {
        "margin-top": "0mm",
        "margin-right": f"{margins['right']}mm",
        "margin-bottom": "0mm",
        "margin-left": f"{margins['left']}mm",
        "disable-smart-shrinking": None,
        "no-outline": None,
        "print-media-type": None,
        "page-width": f"{page_width_mm}mm",
        "page-height": f"{page_height_mm}mm",
        "zoom": str(print_scale)
    }
    pdf = get_pdf(html, options=options)
    frappe.local.response.filename = f"{sale.name}.pdf"
    frappe.local.response.filecontent = pdf
    frappe.local.response.type = "download"


@frappe.whitelist()
def download_closed_sale_receipt_excel(name):
    from io import BytesIO
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font
    from openpyxl.utils import get_column_letter
    from openpyxl.worksheet.page import PageMargins

    sale, setting, template = _get_closed_sale_receipt_data(name)
    rendered = frappe.render_template(
        template.template,
        get_print_context(doc=sale, reprint=1)
    )
    width_in = float(setting.receipt_width or 0) or 3.14
    height_in = float(setting.receipt_height or 0) or 11.69
    margins = {
        "top": max(float(setting.receipt_margin_top or 0), 3),
        "right": max(float(setting.receipt_margin_right or 0), 3),
        "bottom": max(float(setting.receipt_margin_bottom or 0), 3),
        "left": max(float(setting.receipt_margin_left or 0), 3)
    }
    parser = _ReceiptSpreadsheetParser()
    parser.feed(rendered)
    parser.close()

    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Receipt"
    worksheet.sheet_view.showGridLines = False
    worksheet.page_setup.orientation = "portrait"
    worksheet.page_setup.paperWidth = f"{width_in}in"
    worksheet.page_setup.paperHeight = f"{height_in}in"
    worksheet.page_setup.fitToWidth = 1
    worksheet.page_setup.fitToHeight = 0
    worksheet.sheet_properties.pageSetUpPr.fitToPage = True
    worksheet.page_margins = PageMargins(
        left=margins["left"] / 25.4,
        right=margins["right"] / 25.4,
        top=0,
        bottom=0,
        header=0,
        footer=0
    )

    rows = parser.rows or [[{"value": sale.name, "bold": True, "alignment": "left"}]]
    for row_index, row in enumerate(rows, start=1):
        for column_index, item in enumerate(row, start=1):
            cell = worksheet.cell(row=row_index, column=column_index, value=item["value"])
            cell.data_type = "s"
            cell.font = Font(name="Arial", size=10, bold=item["bold"])
            cell.alignment = Alignment(
                horizontal=item["alignment"],
                vertical="center",
                wrap_text=True
            )
        if len(row) == 1 and row[0]["bold"]:
            worksheet.row_dimensions[row_index].height = 18

    column_count = max(len(row) for row in rows)
    for column_index in range(1, column_count + 1):
        max_length = max(
            (len(line) for row in rows if len(row) >= column_index
             for line in row[column_index - 1]["value"].splitlines()),
            default=10
        )
        max_width = 48 if column_count == 1 else 30
        worksheet.column_dimensions[get_column_letter(column_index)].width = min(
            max(max_length + 2, 10),
            max_width
        )

    worksheet.print_area = f"A1:{get_column_letter(column_count)}{len(rows)}"
    output = BytesIO()
    workbook.save(output)
    frappe.local.response.filename = f"{sale.name}.xlsx"
    frappe.local.response.filecontent = output.getvalue()
    frappe.local.response.content_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    frappe.local.response.type = "download"


## WINDOW SERVER PRINTING GENERATE HTML
@frappe.whitelist(allow_guest=True, methods="POST")
def get_bill_template(name,template,seat_number = "", reprint=0):
    if not frappe.db.exists("Sale",name):
        return ""    
    doc = frappe.get_doc("Sale", name) 
    data_template,css = frappe.db.get_value("POS Receipt Template",template,["template","style"])
    html= frappe.render_template(data_template, get_print_context(doc=doc,seat_number=seat_number, reprint=reprint))
    return {"html":html,"css":css}


## print waiting slip
@frappe.whitelist(allow_guest=True,methods='POST')
def get_waiting_slip_template(name):
    if not frappe.db.exists("Sale",name):
        return ""    
    doc = frappe.get_doc("Sale", name)
    data_template,css = frappe.db.get_value("POS Receipt Template","Waiting Slip",["template","style"])
    html= frappe.render_template(data_template, get_print_context(doc))
    return {"html":html,"css":css}


@frappe.whitelist(allow_guest=True, methods="POST")
def get_voucher_template(name):
    if not frappe.db.exists("Voucher",name):
        return ""    
    doc = frappe.get_doc("Voucher", name) 
    working_day = frappe.get_doc("Working Day",doc.working_day)

    doc.pos_profile = working_day.pos_profile
    data_template,css = frappe.db.get_value("POS Receipt Template","Voucher Reciept",["template","style"])
    html= frappe.render_template(data_template, get_print_context(doc))
    return {"html":html,"css":css}


@frappe.whitelist(allow_guest=True, methods="POST")
def get_unpaid_customer_template(name):
    if not frappe.db.exists("Sale", {"customer": name}):
        return ""   
    doc = frappe.get_doc("Customer", name) 
   
    data_template,css = frappe.db.get_value("POS Receipt Template","Receipt List SARA",["template","style"])
    html= frappe.render_template(data_template, get_print_context(doc))
    return {"html":html,"css":css}


@frappe.whitelist(allow_guest=True,methods='POST')
def get_kot_template(sale, printer_name, products, version = "v1"): 
    if not frappe.db.exists("Sale",sale):
        return ""    
    doc_sale = frappe.get_doc("Sale", sale)
    _products = products
    if type(products) is str:
        _products  = json.loads(products)
     
    if version == "v1":
        data_template,css = frappe.db.get_value("POS Receipt Template","Kitchen Order",["template","style"])           
        product_query = """select name from `tabProduct` where is_coupon = 1 and name in %(product_codes)s"""
        product_data = frappe.db.sql(product_query, {"product_codes": [_p["product_code"] for _p in _products]}, as_dict=1)    
        coupon_products = [d["name"] for d in product_data] 
        for _p in _products: 
            if _p["product_code"] in coupon_products:
                _p["is_coupon"] = 1
                _p["qr_code_base64"] =  ""              
                if _p.get("sale_product_name"):
                    _p["qr_code_base64"] = generate_qrcode_base64(_p["sale_product_name"])       
                    
                
        html = frappe.render_template(data_template, get_print_context(doc=doc_sale,sale_products = _products,printer_name=printer_name))    
        result =  {"html":html,"css":css}
        return result
    
    elif version == "v2":
        return []
        def parse_combo(combo_menu, combo_menu_data):
            if not combo_menu:
                return None

            if not combo_menu_data:
                return None

            try:
                if isinstance(combo_menu_data, str):
                    _data = json.loads(combo_menu_data)
                    return _data
                return combo_menu_data
            except Exception:
                
                return None
        
        def get_kot_html_template(doc_sale, products ):
            d =  products[0]
            data = {
                "actual_printer_name": d.get("actual_printer_name"),
                "ip_address": d.get("ip_address"),
                "is_reprint": 0,
                "order_by": d.get("order_by"),
                "order_time": d.get("order_time"),
                "port": str(d.get("port")),
                "pos_profile": doc_sale.pos_profile,
                "pos_station_name": doc_sale.pos_station_name,
                "printer_name": d.get("printer"),
                "sale": doc_sale.name,
                "tbl_number": doc_sale.tbl_number,
                "sale_products": [
                    {
                        **_p,
                        "product_name": _p.get("product_name_en"),
                        "combo_menu_data": parse_combo(
                            _p.get("combo_menu"),
                            _p.get("combo_menu_data")
                        )
                    }
                    for _p in products
                ]
            }                
            print_data = add_print_queue(sale=doc_sale.name, data= data)    
            data_template,css = frappe.db.get_value("POS Receipt Template","Default Kitchen Order",["template","style"])   
            html = frappe.render_template(data_template, {"doc":print_data,"data":print_data.get("data")})          
            result = {"print_queue_id": print_data.name, "printer_name": data.get("actual_printer_name"), "html":html,"css":css}        
            
            return result
    
        template_data = []
        for pro in _products:
            product_printers = pro.get("products") or []
            if product_printers:
                doc_queue = get_kot_html_template(doc_sale= doc_sale, products=product_printers )
                if doc_queue:
                    template_data.append(doc_queue)  
                
                
        return template_data 


        
def add_print_queue(sale, data = None):    
    queue_doc = {
        "doctype":"Print Queue",
        "document_type":"Sale",
        "document_name":sale,
        "printer_name":data.get("actual_printer_name"),
        "data":data or "{}"
    }
    
    doc = frappe.get_doc(queue_doc).insert(ignore_permissions = True)
    return doc


## get Sticker Lable 
@frappe.whitelist(allow_guest=True,methods='POST')
def get_lable_order_template(sale, printer_name, products, version="v1"): 
    if version == "v1":
        if not frappe.db.exists("Sale",sale):
            return ""    
        doc_sale = frappe.get_doc("Sale", sale)
        _products = products
        if type(products) is str:
            _products  = json.loads(products)
            
        data_template,css = frappe.db.get_value("POS Receipt Template","Lable Sticker",["template","style"])   
        html = frappe.render_template(data_template, get_print_context(doc=doc_sale,sale_products = _products,printer_name=printer_name))    
        return {"html":html,"css":css}
    
    elif version == "v2":
        return get_kot_template(sale=sale, printer_name=printer_name, products=products, version= version)

## print waiting slip
@frappe.whitelist(allow_guest=True,methods='POST')
def get_wifi_template(password):    
    data_template,css = frappe.db.get_value("POS Receipt Template","WiFi",["template","style"]) 
    html= frappe.render_template(data_template, {"password":password})
    return {"html":html,"css":css}

## print report Print Format
@frappe.whitelist(allow_guest=True,methods='POST')
def get_report_from_print_format_template(data):    
    return print_from_print_format(data,is_html=True)

@frappe.whitelist(allow_guest=True)
def get_working_day_info(name,pos_profile):
    result = []

    working_day = frappe.get_doc("Working Day",name)
    exch = frappe.db.sql("select exchange_rate,exchange_rate_input,from_currency,to_currency from `tabCurrency Exchange` where docstatus = 1 and posting_date <= '{}' and from_currency <> to_currency order by posting_date  desc limit 1".format(working_day.posting_date),as_dict=1)
    main = frappe.get_doc("Currency",frappe.db.get_default("currency"))
    second = frappe.get_doc("Currency",frappe.db.get_default("second_currency"))
 
    result.append({
            "categroy":'working_day_info',
            'title':'Working Day',
            'value': working_day.name
        })
    result.append({
            "categroy":'working_day_info',
            'title':'Business Branch',
            'value': working_day.business_branch
        })
    result.append({
            "categroy":'working_day_info',
            'title':'Outlet',
            'value': working_day.outlet
        })
    result.append({
            "categroy":'working_day_info',
            'title':'POS Profile',
            'value': pos_profile
        })
    result.append({
            "categroy":'working_day_info',
            'title':'Created Date',
            'value': frappe.format(working_day.creation,{'fieldtype':'Datetime'})
        })
    result.append({
            "categroy":'working_day_info',
            'title':'Opened By',
            'value': frappe.get_doc("User", working_day.owner).full_name
        })
    result.append({
        "categroy":'working_day_info',
        'title':'Status',
        'value': "Opened" if working_day.is_closed == 1 else "Closed"
    })
    result.append({
        "categroy":'working_day_info',
        'title':'Closed Date',
        'value': frappe.format(working_day.modified,{'fieldtype':'Datetime'})
    })
    result.append({
        "categroy":'working_day_info',
        'title':'Closed By',
        'value': frappe.get_doc("User", working_day.modified_by).full_name
    })
    result.append({
        "categroy":'working_day_info',
        'title':'Exchange Rate',
        'value':  (frappe.utils.fmt_money(1,currency=exch[0].from_currency, precision = main.custom_currency_precision)) + " = " + frappe.utils.fmt_money(exch[0].exchange_rate_input,currency=exch[0].to_currency, precision=second.custom_currency_precision)
    })

    close_cashier = frappe.db.sql("""
    select count(name) as total_shift  from `tabCashier Shift`
    where working_day='{}'""".format(working_day.name),as_dict=1)
    result.append({
            "categroy":'sale_transactions',
            'title': "Total Cashier Shift",
            'value': str(close_cashier[0].total_shift)
        })
    sale_transactions = frappe.db.sql("""
    select sale_type, count(name) as total_transaction, count(name) as total_display from `tabSale` where working_day = '{0}' and docstatus = 1 and is_foc=0 and pos_profile = '{1}' group by sale_type
    union 
    select 'FOC' as sale_type, count(name) as total_transaction, count(name) as total_display from `tabSale` where working_day = '{0}' and docstatus = 1 and is_foc=1 
    union
    select 'Voucher Claim' as sale_type,count(name) as total_transaction,count(name) as total_voucher_claim from `tabSale Payment` where working_day = '{0}' and docStatus = 1
    union
    select 'Voucher Top Up' as sale_type,count(name) as total_transaction,count(name) as total_voucher_claim from `tabVoucher` where working_day = '{0}' and docStatus = 1
    union
    select 'Void Transaction' as sale_type, 0 as total_transaction, count(name) as total_display from `tabSale` where working_day = '{0}' and docstatus = 2
    union
    select 'Total Guest Cover' as sale_type, 0 as total_display, sum(guest_cover) as total_transaction from `tabSale` where working_day = '{0}'""".format(working_day.name,pos_profile),as_dict=1)
    result.append({
            "categroy":'sale_transactions',
            'title': "# Transactions",
            'value': str(sum(a.total_transaction for a in sale_transactions))
        })
    for a in sale_transactions:
        if (a["total_display"] or 0)>0:
            result.append({
                "categroy":'sale_transactions',
                'title': a["sale_type"],
                'value': str(a["total_display"])
            })

    sale_summary = frappe.db.sql("""select 
    coalesce(sum(if(is_foc=0,sub_total,0)),0) as `Sub Total`,
    coalesce(sum(if(is_foc=0,total_discount,0)),0) as `Total Discount`,
    coalesce(sum(if(is_foc=0,sub_total,0)),0)- coalesce(sum(if(is_foc=0,total_discount,0)),0)-  coalesce(sum(commission_amount),0) `Total Net Sale`,
    coalesce(sum(if(is_foc=0,tax_1_amount,0)),0) as `Tax 1`,
    coalesce(sum(if(is_foc=0,tax_2_amount,0)),0) as `Tax 2`,
    coalesce(sum(if(is_foc=0,tax_3_amount,0)),0) as `Tax 3`,
    coalesce(sum(if(is_foc = 1,grand_total,0)),0) as `Total FOC Amount`,
    coalesce(sum(if(is_foc = 0,grand_total,0)),0)-coalesce(sum(commission_amount),0) as `Total Sale Revenue`,
    coalesce(sum(commission_amount),0) as `Total Commission Amount`
    from `tabSale` where working_day = '{0}' and docstatus = 1 and pos_profile = '{1}'""".format(working_day.name,pos_profile),as_dict=1)
    for k in sale_summary[0].keys():
        if (sale_summary[0][k] or 0)>0:
            result.append({
                "categroy":'sale_summary',
                'title':k,
                'value': frappe.utils.fmt_money(sale_summary[0][k],currency=main.name, precision=main.custom_currency_precision)
            })
     
    sale_by_revenue_group = frappe.db.sql("""
    select 
        revenue_group,
        coalesce(sum(sp.quantity),0) as total_qty,
        coalesce(sum(total_revenue),0) as amount 
    from `tabSale Product` sp
        inner join tabSale s on s.name = sp.parent
    where 
        s.working_day = '{0}' and 
        s.is_foc=0 and 
        s.docstatus = 1 and
        s.pos_profile = '{1}'
    group by revenue_group
    union
    select
        'Voucher Top Up' revenue_group,
        count(name) as total_qty,
        coalesce(sum(actual_amount),0) as amount
    from `tabVoucher`
    where working_day = '{0}' and docstatus=1
    """.format(working_day.name,pos_profile),as_dict=1)
    for a in sale_by_revenue_group:
        if (a["amount"] or 0)>0:
            result.append({
                "categroy":'sale_by_revenue_group',
                'title': a["revenue_group"],
                'value': str(a["total_qty"])+"/"+frappe.utils.fmt_money(a["amount"],currency=main.name, precision=main.custom_currency_precision)
            })

    foc_by_revenue_group = frappe.db.sql("""
    select revenue_group,
    sum(total_revenue) as amount 
    from `tabSale Product` sp
    inner join tabSale s on s.name = sp.parent
    where s.working_day = '{0}' and s.is_foc=1 and s.docstatus=1 and
    s.pos_profile = '{1}' group by revenue_group""".format(working_day.name,pos_profile),as_dict=1)
    for a in foc_by_revenue_group:
        if (a["amount"] or 0)>0:
            result.append({
                "categroy":'foc_by_revenue_group',
                'title': a["revenue_group"],
                'value': frappe.utils.fmt_money(a["amount"],currency=main.name, precision=main.custom_currency_precision)
            })
    
    payment_breakdown = frappe.db.sql("""
    select 
        payment_type,
        currency,
        currency_precision,
        exchange_rate,
        sum(fee_amount) as fee_amount ,
        sum(input_amount) as input_amount ,
        sum(payment_amount) as payment_amount
    from `tabSale Payment`
    where working_day = '{0}' and docstatus = 1 and pos_profile = '{1}'
    group by 
        payment_type,
        currency,
        currency_precision,
        exchange_rate""".format(working_day.name,pos_profile),as_dict=1)
    for a in payment_breakdown:
        result.append({
            "categroy":'payment_breakdown',
            'title': a["payment_type"],
            'value': frappe.utils.fmt_money(a["input_amount"] + (a["fee_amount"] * a["exchange_rate"]),currency=a["currency"],precision=a["currency_precision"])
        })
    if(sum((c["payment_amount"] or 0) for c in payment_breakdown)>0):
        result.append({
                "categroy":'payment_breakdown',
                'title': "Total Payment Amount",
                'value': frappe.utils.fmt_money(sum(c["payment_amount"] for c in payment_breakdown),currency=main.name, precision=main.custom_currency_precision)+"\n"+frappe.utils.fmt_money(sum(c["payment_amount"] for c in payment_breakdown)* exch[0].exchange_rate, currency=second.name, precision=second.custom_currency_precision)
            })

    voucher_payments = frappe.db.sql("""
    select sum(input_amount) as input_amount,
    sum(payment_amount) as payment_amount,
    payment_type,
    currency 
    from `tabVoucher Payment` 
    where working_day = '{}' and docstatus=1 GROUP BY 
	payment_type, currency """.format(working_day.name),as_dict=1) 
    for a in voucher_payments:
        custom_currency_precision= frappe.db.get_value("Currency",a["currency"],"custom_currency_precision")
        result.append({
            "categroy":'voucher_payments',
            'title': a["payment_type"],
            'value': frappe.utils.fmt_money(a["input_amount"],currency=a["currency"],precision=custom_currency_precision)
        })

    on_account = frappe.db.sql("""
    select 
        payment_type,
        currency,
        sum(input_amount) as input_amount ,
        sum(amount) as payment_amount 
        from `tabSale` a
        inner join `tabPOS Sale Payment` b on b.parent = a.name
        where working_day = '{0}' and a.pos_profile = '{1}' and payment_type='On Account'
    group by
        payment_type,currency""".format(working_day.name,pos_profile),as_dict=1)
    for a in on_account:
        custom_currency_precision= frappe.db.get_value("Currency",a["currency"],"custom_currency_precision")
        result.append({
            "categroy":'on_account',
            'title': a["payment_type"],
            'value': frappe.utils.fmt_money(a["input_amount"] + (a["fee_amount"] * a["exchange_rate"]),currency=a["currency"],precision=a["currency_precision"])
    })
    if(sum((c["payment_amount"] or 0) for c in on_account)>0):
        result.append({
                "categroy":'on_account',
                'title': "Total On Account",
                'value': frappe.utils.fmt_money(sum(c["payment_amount"] for c in on_account),currency=main.name, precision=main.custom_currency_precision)
            })
    
    return {"working_day":result}

@frappe.whitelist(allow_guest=True)
def cashier_shift_info(name,pos_profile):
    result = []

    cashier_shift = frappe.get_doc("Cashier Shift",name)
    exch = frappe.db.sql("select exchange_rate,exchange_rate_input,from_currency,to_currency from `tabCurrency Exchange` where docstatus = 1 and posting_date <= '{}' and from_currency <> to_currency order by posting_date  desc limit 1".format(cashier_shift.posting_date),as_dict=1)
    main = frappe.get_doc("Currency",frappe.db.get_default("currency"))
    second = frappe.get_doc("Currency",frappe.db.get_default("second_currency"))

    result.append({
            "categroy":'cashier_shift_info',
            'title':'Working Day',
            'value': cashier_shift.working_day
        })
    result.append({
            "categroy":'cashier_shift_info',
            'title':'Cashier Shift',
            'value': cashier_shift.name
        })
    result.append({
            "categroy":'cashier_shift_info',
            'title':'Business Branch',
            'value': cashier_shift.business_branch
        })
    result.append({
            "categroy":'cashier_shift_info',
            'title':'Outlet',
            'value': cashier_shift.outlet
        })
    result.append({
            "categroy":'cashier_shift_info',
            'title':'POS Profile',
            'value': pos_profile
        })
    result.append({
            "categroy":'cashier_shift_info',
            'title':'Created Date',
            'value': frappe.format(cashier_shift.creation,{'fieldtype':'Datetime'})
        })
    result.append({
            "categroy":'cashier_shift_info',
            'title':'Opened By',
            'value': frappe.get_doc("User", cashier_shift.owner).full_name
        })
    result.append({
        "categroy":'cashier_shift_info',
        'title':'Status',
        'value': "Opened" if cashier_shift.is_closed == 1 else "Closed"
    })
    result.append({
        "categroy":'cashier_shift_info',
        'title':'Closed Date',
        'value': frappe.format(cashier_shift.modified,{'fieldtype':'Datetime'})
    })
    result.append({
        "categroy":'cashier_shift_info',
        'title':'Closed By',
        'value': frappe.get_doc("User", cashier_shift.modified_by).full_name
    })
    result.append({
        "categroy":'cashier_shift_info',
        'title':'Exchange Rate',
        'value':  (frappe.utils.fmt_money(1,currency=exch[0].from_currency, precision = main.custom_currency_precision)) + " = " + frappe.utils.fmt_money(exch[0].exchange_rate_input,currency=exch[0].to_currency, precision=second.custom_currency_precision)
    })

    sale_transactions = frappe.db.sql("""
    select  sale_type, count(name) as total_transaction , count(name) as total_display from `tabSale` 
    where cashier_shift = '{0}' and docstatus = 1 and is_foc=0 group by sale_type
    union 
    select  'FOC', count(name) as total_transaction, count(name) as total_display from `tabSale` where cashier_shift = '{0}' and docstatus = 1 and is_foc=1
    union
    select   'Total Guest Cover' as sale_type, 0 as total_display, sum(guest_cover)  as total_transaction from `tabSale` 
    where cashier_shift = '{0}' and docstatus = 1 """.format(cashier_shift.name),as_dict=1)
    result.append({
        "categroy":'sale_transactions',
        'title': "# Cash Float",
        'value': str(sum(a.total_transaction for a in sale_transactions))
    })
    sale_transactions_cash_float = frappe.db.sql("""
    SELECT currency,input_amount,currency_precision,payment_method FROM `tabCashier Shift Cash Float` WHERE payment_type_group='Cash' AND parent='{0}'""".format(cashier_shift.name),as_dict=1)
    for a in sale_transactions_cash_float:
        if a["input_amount"]>0:
            result.append({
                "categroy":'sale_transactions',
                'title': a["payment_method"],
                'value': frappe.utils.fmt_money(a["input_amount"],currency=a["currency"],precision=a["currency_precision"])
            })
    result.append({
        "categroy":'sale_transactions',
        'title': "# Transactions",
        'value': str(sum(a.total_transaction for a in sale_transactions))
    })
    for a in sale_transactions:
        if a["total_display"]>0:
            result.append({
                "categroy":'sale_transactions',
                'title': a["sale_type"],
                'value': str(a["total_display"])
            })

    cash_float = frappe.db.sql("""
    SELECT 
    currency,
    input_amount,
    currency_precision,
    input_close_amount,
    close_amount,
    system_close_amount,
    different_amount 
    FROM `tabCashier Shift Cash Float` 
    WHERE payment_type_group='Cash' AND parent='{0}'""".format(cashier_shift.name),as_dict=1)
    if cash_float:
        for a in cash_float:
            result.append({
                "categroy":'cash_drawer',
                'title': 'Starting Amount' + '(' + a["currency"] + ')',
                'value': frappe.utils.fmt_money(a["input_amount"],currency=a["currency"],precision=a["currency_precision"])
            })
    cash_drawer_transactions = frappe.db.sql("""
    select 
        ct.transaction_status,
        ct.currency,
        ct.symbol,
        c.custom_currency_precision,
    sum(ct.input_amount) as total_amount
    from `tabCash Transaction` ct
    inner join `tabCurrency` c on c.name = ct.currency
    where cashier_shift = '{}'
    group by
        ct.transaction_status,
        ct.currency,
        ct.symbol,
        c.custom_currency_precision""".format(cashier_shift.name),as_dict=1)
    if cashier_shift.total_opening_amount>0:
        result.append({
            "categroy":'cash_drawer',
            'title': 'Total Opening Amount',
            'value': frappe.utils.fmt_money(cashier_shift.total_opening_amount,currency=main.name, precision= main.custom_currency_precision)
        })
    if cash_drawer_transactions:
        for a in cash_drawer_transactions:
            result.append({
                "categroy":'cash_drawer',
                'title': a["transaction_status"]+'('+a["currency"]+')',
                'value': frappe.utils.fmt_money(a["total_amount"],currency=a["currency"],  precision= a["custom_currency_precision"])
            })
    cash_sale = frappe.db.sql("""select sum(payment_amount) as payment_amount from `tabSale Payment` where cashier_shift = '{}' and payment_type_group='Cash'""".format(cashier_shift.name),as_dict=1)
    result.append({
        "categroy":'cash_drawer',
        'title': 'Total Cash Sale'+'('+frappe.db.get_default("currency")+')',
        'value': frappe.utils.fmt_money(cash_sale[0].payment_amount,currency=main.name,  precision= main.custom_currency_precision)
    })
    for a in cash_float:
        result.append({
            "categroy":'cash_drawer',
            'title': 'Close Amount' + '(' + a["currency"] + ')',
            'value': frappe.utils.fmt_money(a["input_close_amount"],currency=a["currency"],  precision= a["currency_precision"])
        })
    result.append({
        "categroy":'cash_drawer',
        'title': 'Total Closed Amount'+'('+frappe.db.get_default("currency")+')',
        'value': frappe.utils.fmt_money(sum(a.close_amount for a in cash_float),currency=main.name, precision= main.custom_currency_precision)
    })
    result.append({
        "categroy":'cash_drawer',
        'title': 'Expected Cash',
        'value': frappe.utils.fmt_money(sum(a.system_close_amount for a in cash_float),currency=main.name, precision= main.custom_currency_precision)
    })
    result.append({
        "categroy":'cash_drawer',
        'title': 'Different Amount'+'('+frappe.db.get_default("currency")+')',
        'value': frappe.utils.fmt_money(sum(a.different_amount for a in cash_float),currency=main.name, precision= main.custom_currency_precision)
    })
    sale_summary = frappe.db.sql("""
    select 
    coalesce(sum(if(is_foc=0,sub_total,0)),0) as `Sale Sub Total`,
    coalesce(sum(if(is_foc=0,total_discount,0)),0) as `Total Discount`,
    coalesce(sum(if(is_foc = 0,grand_total,0)),0) as `Total Net Sale`,
    coalesce(sum(if(is_foc=0,tax_1_amount,0)),0) as `Tax 1`,
    coalesce(sum(if(is_foc=0,tax_2_amount,0)),0) as `Tax 2`,
    coalesce(sum(if(is_foc=0,tax_3_amount,0)),0) as `Tax 3`,
    coalesce(sum(if(is_foc = 0,grand_total,0)),0)-coalesce(sum(commission_amount),0) as `Total Sale Revenue`,
    coalesce(sum(changed_amount),0) as `Total Change Amount`,
    coalesce(sum(if(is_foc = 1,grand_total,0)),0) as `Total FOC Amount`,
    coalesce(sum(commission_amount),0) as `Commission Amount`
    from `tabSale`
    where cashier_shift = '{}' and docstatus=1""".format(cashier_shift.name),as_dict=1)
    for k in sale_summary[0].keys():
        if sale_summary[0][k]>0:
            result.append({
                "categroy":'sale_summary',
                'title':k,
                'value': frappe.utils.fmt_money(sale_summary[0][k],currency=main.name, precision=main.custom_currency_precision)
            })

    sale_by_revenue_group = frappe.db.sql("""
    select 
    revenue_group,
    sum(total_revenue) as amount ,
    coalesce(sum(quantity),0) as total_qty
    from `tabSale Product` sp
    inner join tabSale s on s.name = sp.parent
    where s.cashier_shift = '{}' and s.is_foc=0 and s.docstatus=1 and sp.docstatus=1
    group by revenue_group""".format(cashier_shift.name),as_dict=1)
    for a in sale_by_revenue_group:
        result.append({
            "categroy":'sale_by_revenue_group',
            'title': a["revenue_group"],
            'value': str(a["total_qty"])+"/"+frappe.utils.fmt_money(a["amount"],currency=main.name, precision=main.custom_currency_precision)
        })
    
    foc_revenue_group = frappe.db.sql("""
    select 
    revenue_group,
    sum(total_revenue) as amount,
    coalesce(sum(quantity),0) as total_qty
    from `tabSale Product` sp
    inner join tabSale s on s.name = sp.parent
    where s.cashier_shift = '{}' and s.is_foc=1
    group by revenue_group""".format(cashier_shift.name),as_dict=1)
    if foc_revenue_group:
        for a in foc_revenue_group:
            result.append({
                "categroy":'foc_revenue_group',
                'title': a["revenue_group"],
                'value': str(a["total_qty"])+"/"+frappe.utils.fmt_money(a["amount"],currency=main.name, precision=main.custom_currency_precision)
            })
    
    voucher_payments = frappe.db.sql("""
    select 
    sum(input_amount) as input_amount,
    payment_type,currency 
    from `tabVoucher Payment` 
    where cashier_shift = '{}' 
    GROUP BY payment_type,currency """.format(cashier_shift.name),as_dict=1)
    if voucher_payments:
        for a in voucher_payments:
            custom_currency_precision= frappe.db.get_value("Currency",a["currency"],"custom_currency_precision")
            result.append({
                "categroy":'voucher_payments',
                'title': a["payment_type"],
                'value': frappe.utils.fmt_money(a["input_amount"],currency=a["currency"],precision=custom_currency_precision)
            })
    
    payment_breakdown = frappe.db.sql("""
    select 
        payment_type,
        symbol,
        exchange_rate,
        currency,
        currency_precision,
        coalesce(sum(fee_amount),0) as fee_amount,
        coalesce(sum(input_amount),0) as input_amount ,
        coalesce(sum(payment_amount),0) as payment_amount 
    from `tabSale Payment`
    where cashier_shift = '{}'
    group by
        symbol,
        exchange_rate,
        currency,
        currency_precision,
        payment_type""".format(cashier_shift.name),as_dict=1)
    for a in payment_breakdown:
        result.append({
            "categroy":'payment_breakdown',
            'title': a["payment_type"],
            'value': frappe.utils.fmt_money(a["input_amount"] + (a["fee_amount"] * a["exchange_rate"]),currency=a["currency"],precision=a["currency_precision"])
        })
    sale_tip = frappe.db.sql("""
    select 
    coalesce(sum(tip_amount),0) as tip_amount
    from `tabSale`
    where cashier_shift = '{}'
    """.format(cashier_shift.name),as_dict=1)
    if sum(a.tip_amount for a in sale_tip)>0:
        result.append({
            "categroy":'payment_breakdown',
            'title': 'Tip Amount',
            'value': frappe.utils.fmt_money(sum(a.tip_amount for a in sale_tip), currency=main.name, precision=main.custom_currency_precision)
        })
    result.append({
        "categroy":'payment_breakdown',
        'title': 'Total Payment',
        'value': frappe.utils.fmt_money(sum(a.payment_amount+a.fee_amount for a in payment_breakdown), currency=main.name, precision=main.custom_currency_precision)+' = '+
                 frappe.utils.fmt_money(sum(a.payment_amount+a.fee_amount for a in payment_breakdown)* exch[0].exchange_rate, currency=second.name, precision=second.custom_currency_precision)
    })

    revenue_cash_transaction = frappe.db.sql("""
    select 
        ct.transaction_status, 
        ct.input_amount,
        ct.amount,
        ct.payment_type, 
        ct.note,
        ct.symbol
    from `tabCash Transaction` ct
    where 
        ct.cashier_shift = '{}'
    """.format(cashier_shift.name),as_dict=1)
    revenue_sale_transactions = frappe.db.sql("""
    select 
        payment_type,
        symbol,
        sum(input_amount) as input_amount ,
        sum(fee_amount) as fee_amount ,
        sum(payment_amount) as payment_amount 
    from `tabSale Payment`
    where cashier_shift = '{}'
    group by
        symbol,
        payment_type""".format(cashier_shift.name),as_dict=1)
    result.append({
    "categroy":'total_revenue',
    'title': 'Total Revenue',
    'value': frappe.utils.fmt_money(cashier_shift.total_opening_amount + sum(a.payment_amount+a.fee_amount for a in revenue_sale_transactions)+sum(a.amount if a.transaction_status == "Cash In" else 0 for a in revenue_cash_transaction)-sum(a.amount if a.transaction_status == "Cash Out" else 0 for a in revenue_cash_transaction), currency=main.name, precision=main.custom_currency_precision)+' = '+
             frappe.utils.fmt_money((cashier_shift.total_opening_amount + sum(a.payment_amount+a.fee_amount for a in revenue_sale_transactions)+sum(a.amount if a.transaction_status == "Cash In" else 0 for a in revenue_cash_transaction)-sum(a.amount if a.transaction_status == "Cash Out" else 0 for a in revenue_cash_transaction))* exch[0].exchange_rate, currency=second.name, precision=second.custom_currency_precision)
    })

    on_account = frappe.db.sql("""
    select 
        payment_type,
        currency_symbol,
        sum(input_amount) as input_amount ,
        sum(amount) as payment_amount 
        from `tabSale` a
        inner join `tabPOS Sale Payment` b on b.parent = a.name
        where cashier_shift = '{}' and payment_type='On Account'
    group by
        currency_symbol,
        payment_type""".format(cashier_shift.name),as_dict=1)
    if sum(a.payment_amount for a in on_account)>0:
        result.append({
        "categroy":'on_account',
        'title': 'Total On Account'+'('+frappe.db.get_default("currency")+')',
        'value': frappe.format_value(sum(a.payment_amount for a in on_account),"Currency")
        })

    return {"cashier_shift":result}