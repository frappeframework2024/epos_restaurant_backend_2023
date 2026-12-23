# Copyright (c) 2022, Tes Pheakdey and contributors
# For license information, please see license.txt

import base64
import frappe
from frappe.model.document import Document
from frappe import _

class Employee(Document):
	def validate(self):
	
		if self.flags.ignore_validate == True:
			return
		if self.password:
			self.pos_pin_code = str( base64.b64encode(self.password.encode("utf-8")).decode("utf-8"))
			self.encrypt_password = self.password

	def on_update(self):
		if self.is_selling_agent == 1 and self.generate_customer == 0:
			customer = frappe.new_doc("Customer")
			customer.customer_group = "General"
			customer.customer_code = self.employee_code
			customer.customer_name_en = self.employee_name
			customer.customer_name_kh = self.employee_name
			customer.gender = self.gender
			customer.phone_number_1 = self.phone_number_1
			customer.phone_number_2 = self.phone_number_2
			customer.email_address = self.email_address
			customer.province = self.province
			customer.district = self.district
			customer.commune = self.commune
			customer.village = self.village
			customer.address = self.address
			customer.insert()
			self.generate_customer = 1
		elif self.is_selling_agent == 1 and self.generate_customer == 1:
			c = frappe.db.sql("select count(name) count from `tabCustomer` where name = '{0}'".format(self.employee_code),as_dict=1)
			if c:
				if c[0].count>0:
					customer = frappe.get_doc("Customer",self.employee_code)
					customer.customer_name_en = self.employee_name
					customer.customer_name_kh = self.employee_name
					customer.gender = self.gender
					customer.phone_number_1 = self.phone_number_1
					customer.phone_number_2 = self.phone_number_2
					customer.email_address = self.email_address
					customer.province = self.province
					customer.district = self.district
					customer.commune = self.commune
					customer.village = self.village
					customer.address = self.address
					customer.save()
				else:
					self.generate_customer = 0
					self.on_update()
		else:
			pass
		
		if self.flags.ignore_on_update == True:
			return 
		 
		if self.allow_login:
			if self.user_id:
				doc = frappe.get_doc("User", self.user_id)
				
				doc.enabled = 1
				doc.username = self.username
				doc.first_name = self.employee_name
				doc.role_profile_name = self.role_profile
				doc.module_profile = self.module_profile
				doc.user_image = self.photo
				
				if self.password:
					doc.new_password = self.password

				
				doc.save()
				
				if self.password:
					self.password = None
					self.save()
					# frappe.enqueue("epos_restaurant_2023.employee_management.doctype.employee.employee.set_password", queue='short', user_id=doc.name, password = self.password)

			else:
				
				doc = frappe.get_doc({
						"doctype":"User",
						"enabled": 1,
						"email": self.email_address  if self.email_address else "{}@mail.com".format(self.username),
						"first_name": self.employee_name,
						"username": self.username,
						"language": "en",
						"time_zone": "Asia/Phnom_Penh",
						"send_welcome_email": 0,
						"role_profile_name": self.role_profile,
						"module_profile": self.module_profile,
						"user_type": "System User",
						"new_password":self.password,
						"user_image" : self.photo
						
					}
				).insert()

				# if self.password:
				# 	frappe.enqueue("epos_restaurant_2023.employee_management.doctype.employee.employee.set_password", queue='short', user_id=doc.name, password = str(self.password))

				self.password = None
				self.user_id = doc.name
				self.save()


		else:
			if self.user_id:
				doc = frappe.get_doc("User", self.user_id)
				doc.enabled = 0
				doc.save()

	# def on_trash(self):
	# 	frappe.throw("delete me")

def _get_current_user_employee():
	user = frappe.session.user
	if user == "Guest":
		frappe.throw(_("Please log in to view your employee profile."))

	employees = frappe.get_all(
		"Employee",
		filters={"user_id": user},
		fields=["name", "employee_code", "employee_name", "username", "photo", "phone_number_1", "email_address", "position"],
		limit_page_length=2,
	)
	if len(employees) > 1:
		frappe.throw(_("More than one Employee is linked to your account. Please contact an administrator."))
	return employees[0] if employees else None


@frappe.whitelist()
def get_my_profile():
	return _get_current_user_employee()


@frappe.whitelist(methods="POST")
def update_my_profile(full_name, username=None):
	if username is not None and frappe.session.user == "Administrator":
		frappe.throw(_("Administrator users cannot change their username."))
	if not isinstance(full_name, str):
		frappe.throw(_("Enter a valid full name."))
	full_name = full_name.strip()
	if not full_name:
		frappe.throw(_("Full name is required."))
	if len(full_name) > 140:
		frappe.throw(_("Full name cannot exceed 140 characters."))
	if username is not None:
		if not isinstance(username, str):
			frappe.throw(_("Enter a valid username."))
		username = username.strip()
		if not username:
			frappe.throw(_("Username is required."))
		if any(character.isspace() for character in username):
			frappe.throw(_("Username cannot contain spaces."))
		if len(username) > 140:
			frappe.throw(_("Username cannot exceed 140 characters."))

	profile = _get_current_user_employee()
	if not profile:
		frappe.throw(_("No Employee profile is linked to your account."))

	employee = frappe.get_doc("Employee", profile["name"])
	employee.employee_name = full_name
	if username is not None:
		employee.username = username
	employee.flags.ignore_permissions = True
	employee.flags.ignore_on_update = True
	employee.save()

	user = frappe.get_doc("User", frappe.session.user)
	user.first_name = full_name
	if username is not None:
		user.username = username
	user.save(ignore_permissions=True)

	return _get_current_user_employee()


@frappe.whitelist()
def get_current_employee_info():
	employee_info = frappe.db.sql("select * from `tabEmployee` where user_id='{}'".format(str(frappe.session.user)),as_dict=1)
	if employee_info:
		return employee_info[0]
	else:
		return None

@frappe.whitelist(methods="POST")
def change_password(user,password):
	doc = frappe.get_doc("User", user)
	doc.new_password = password
	doc.save()
	frappe.msgprint(_("Update password successfully"))
 
@frappe.whitelist()
def get_account_balance(posting_date="",party_type="",party="",account=""):
	if account != "":
		filters = " and posting_date <= '{0}'".format(posting_date)
		if account != "":
			filters += " and account = '{0}'".format(account)
		if party_type != "" and party != "":
			filters += " and party = '{0}' and party_type = '{1}'".format(party,party_type)
		sql = """SELECT 
					abs(sum(debit_amount) - sum(credit_amount)) balance,
					sum(credit_amount) total_amount,
					sum(debit_amount) paid_amount
					FROM `tabGeneral Ledger`
					WHERE is_cancelled=0 
					{0}""".format(filters)
		balances = frappe.db.sql(sql,as_dict=1)
		if len(balances)>0:
			return balances[0]