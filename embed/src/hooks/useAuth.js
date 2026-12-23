import { ref } from "vue"
import { FrappeApp } from 'frappe-js-sdk';
const isAuthorize = ref(false)
const currentLoginUsername = ref()
const currentUserProfile = ref(null)
const currentUserProfileError = ref('')


export function useAuth() {
    async function logout() {
        const frappe = new FrappeApp();
        await frappe.auth().logout();
        currentLoginUsername.value = undefined;
        currentUserProfile.value = null;
        currentUserProfileError.value = '';
        isAuthorize.value = false;
    }

    async function checkUserLogin(){
        const frappe = new FrappeApp();
       const auth = frappe.auth()
       
        await auth
            .getLoggedInUser()
            .then(async (user) =>{
                currentLoginUsername.value = user;
                isAuthorize.value = true;
                try {
                    await refreshCurrentUserProfile();
                } catch (error) {
                    console.error('Unable to load Employee profile:', error);
                }
            })
            .catch((error) => {
                if(error.httpStatus == 403){
                    isAuthorize.value = false;
                }
                
            });

      
    }

    async function refreshCurrentUserProfile() {
        const frappe = new FrappeApp();
        try {
            const result = await frappe.call().get(
                'epos_restaurant_2023.employee_management.doctype.employee.employee.get_my_profile'
            );
            currentUserProfile.value = result.message || null;
            currentUserProfileError.value = '';
            return currentUserProfile.value;
        } catch (error) {
            currentUserProfileError.value = 'Unable to load Employee profile. Please try again.';
            throw error;
        }
    }

    return {
        isAuthorize,
        currentLoginUsername,
        currentUserProfile,
        currentUserProfileError,
        checkUserLogin,
        refreshCurrentUserProfile,
        logout
    }
}