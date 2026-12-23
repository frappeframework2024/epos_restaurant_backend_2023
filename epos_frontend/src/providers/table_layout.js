import Enumerable from 'linq'

import { createResource, i18n } from "@/plugin"
import { createToaster } from "@meforma/vue-toaster";
import { FrappeApp } from 'frappe-js-sdk';

const frappe = new FrappeApp();
const call = frappe.call()
const { t: $t } = i18n.global;


const toaster = createToaster({ position: "top-right" });

function getSalesForTable(data, group, table) {
    return data.filter((row) => {
        if (row.is_reservation || row.from_reservation) {
            const tableIds = row.reservation_table_ids || [row.table_id];
            return tableIds.some((tableId) => tableId == table.id);
        }

        return row.tbl_group == group.table_group && row.table_id == table.id;
    });
}

export default class TableLayout {
    
    constructor() {
        this.isLoading = false;
        this.setting = null;
        this.tab = null;
        this.currentView = "table_group";
        this.table_groups = [];  
        this.tempTableGroups =[];
        this.canArrangeTable = false;
        this.getTableGroups();
        this.saleList = [];
        this.saleLoading = true;
        this.saveTablePositionResource = null;
        this.initSaveTablePositionResource();
        this.submittedOnlineOrderCount =0;
    }

    //end constructor
    initSaveTablePositionResource() {
        const parent = this;
        this.saveTablePositionResource = createResource({
            url: "epos_restaurant_2023.api.api.save_table_position",
            onSuccess(d) {
                toaster.success($t("msg.Save successfully"));
                localStorage.setItem("table_groups", JSON.stringify(parent.table_groups));
                parent.onEnableArrangeTable(false);
            }
        })
    }

    getSaleList(pos_profile = "") {
        const parent = this;
        this.saleLoading = true;
        let body = {
            data:{
                pos_profile: pos_profile == ""? localStorage.getItem("pos_profile") : pos_profile,
            }
        }
        
        call.post("epos_restaurant_2023.api.api.get_sale_list_table_badge",body).then((resp)=>{
            const data = resp.message;
            parent.table_groups.forEach(function (g) {
                g.tables.forEach(function (t) { 
                    t.sales = getSalesForTable(data, g, t)
                    if (t.sales.length > 0) {
                        let priority =  t.sales.sort((a, b) => a.sale_status_priority - b.sale_status_priority)[0];
                        t.guest_cover = t.sales.reduce((n, r) => n + r.guest_cover, 0)
                        t.grand_total = t.sales.reduce((n, r) => n + r.grand_total, 0)
                        t.background_color = priority.sale_status_color;
                        t.customer_name = priority.customer_name;
                        t.phone_number = priority.phone_number;
                        t.creation = Enumerable.from(t.sales).orderBy("$.creation").select("$.creation").toArray()[0];
                        t.is_reservation = priority.is_reservation;
                    } else {
                        t.guest_cover = 0;
                        t.grand_total = 0;
                        t.creation = null;
                        t.background_color = t.default_bg_color;
                    } 
                }) 
            })

            if(parent.tempTableGroups){
                parent.tempTableGroups.forEach(function (g) {
                    g.tables.forEach(function (t) {
                        t.sales = getSalesForTable(data, g, t)
                        if (t.sales.length > 0) {
                            let priority =  t.sales.sort((a, b) => a.sale_status_priority - b.sale_status_priority)[0];
                            t.guest_cover = t.sales.reduce((n, r) => n + r.guest_cover, 0)
                            t.grand_total = t.sales.reduce((n, r) => n + r.grand_total, 0)
                            t.background_color = priority.sale_status_color;
                            t.customer_name = priority.customer_name;
                            t.phone_number = priority.phone_number;
                            t.creation = Enumerable.from(t.sales).orderBy("$.creation").select("$.creation").toArray()[0];
                            t.is_reservation = priority.is_reservation;
                        } else {
                            t.guest_cover = 0;
                            t.grand_total = 0;
                            t.creation = null;
                            t.background_color = t.default_bg_color;
                        } 
                    }) 
                })
            } 
            this.saleList = data;
            this.saleLoading = false;
        }) 
    }

    getReservationTables(reservation) {
        const masterTableId = String(reservation.table_id || "");
        const tableIds = [...new Set(
            [reservation.table_id, ...(reservation.reservation_table_ids || [])]
                .filter(Boolean)
                .map(tableId => String(tableId))
        )];
        const tables = [...(this.table_groups || []), ...(this.tempTableGroups || [])]
            .flatMap(group => group.tables || []);

        return tableIds.map(tableId => {
            const table = tables.find(item => String(item.id) === tableId);
            return {
                id: tableId,
                tbl_no: table?.tbl_no || (tableId === masterTableId ? reservation.tbl_number : tableId),
                is_master: tableId === masterTableId,
            };
        });
    }


    getTempTableGroup(table_groups = undefined, pos_profile=""){ 
        if(pos_profile==""){
            this.getTableGroups();            
        }else{
            this.tempTableGroups = table_groups
        }
    }

    getTableGroups() { 
        if (localStorage.getItem("table_groups") != 'null' && localStorage.getItem("table_groups") != 'undefined') {
            this.table_groups = JSON.parse(localStorage.getItem("table_groups"));
            this.tempTableGroups = this.table_groups;
        }
    }

    onResizeEnd(t) {
        return function (d) {
            t.h = d.h;
            t.w = d.w;
            t.x = d.x;
            t.y = d.y;

        }
    }

    onEnableArrangeTable(status) {
        this.canArrangeTable = status;
    }
    
    getTodayIsoDate() {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    async  fetchSubmittedOnlineOrderCount() {
         this.submittedOnlineOrderCount = 0;
        try {
            const res = await app.postApi(
            'emenu_integration.order.get_order',
            {
                context: {
                status: 'submitted',
                posting_date: this.getTodayIsoDate(),
                page: 1,
                page_size: 1,
                },
            },
            '',
            false
            );

            const result = res?.data ?? res?.message ?? res;
            if (Number.isInteger(result?.total_record) && result.total_record >= 0) {
                this.submittedOnlineOrderCount = result.total_record;
            }
        } catch {
             this.submittedOnlineOrderCount = 0
            // Keep existing badge count if silent fetch fails
        }
}


   async validateNewtowkSaleLock(table,sale=undefined){ 
        if(this.setting.device_setting.use_sale_network_lock == 1){      
            let param = {
                "table_id":table.id, 
                "sale":sale,
                "table_name":table.tbl_no, 
                "pos_station":localStorage.getItem("device_name"), 
                "pos_profile": localStorage.getItem("pos_profile")
            }
           const resp = await call.post("epos_restaurant_2023.api.api.validate_sale_network_lock",{"param": param})     
           if(resp.message.status == 0){
                toaster.warning($t(resp.message.message))
                return true
           }else{
                return false;
           }
        }
        return false
    }
}


