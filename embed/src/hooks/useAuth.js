import { ref } from "vue"
import { FrappeApp } from 'frappe-js-sdk';
const isAuthorize = ref(false)
const currentLoginUsername = ref()
const currentUserProfile = ref(null)
const currentUserProfileError = ref('')


export function useAuth() {
    async function login(username, password) {
        const frappe = new FrappeApp();
        await frappe.auth().loginWithUsernamePassword({
            username,
            password,
            device: 'Table Booking'
        });

        const user = await frappe.auth().getLoggedInUser();
        if (!user || user === 'Guest') {
            throw new Error('The login was not authenticated. Please check your credentials and try again.');
        }

        currentLoginUsername.value = user;
        isAuthorize.value = true;
        try {
            await refreshCurrentUserProfile();
        } catch (error) {
            console.error('Unable to load Employee profile:', error);
        }
        return user;
    }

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
        try {
            const user = await frappe.auth().getLoggedInUser();
            if (!user || user === 'Guest') {
                currentLoginUsername.value = undefined;
                currentUserProfile.value = null;
                isAuthorize.value = false;
                return false;
            }

            currentLoginUsername.value = user;
            isAuthorize.value = true;
            try {
                await refreshCurrentUserProfile();
            } catch (error) {
                console.error('Unable to load Employee profile:', error);
            }
            return true;
        } catch {
            currentLoginUsername.value = undefined;
            currentUserProfile.value = null;
            isAuthorize.value = false;
            return false;
        }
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
        login,
        checkUserLogin,
        refreshCurrentUserProfile,
        logout
    }
}