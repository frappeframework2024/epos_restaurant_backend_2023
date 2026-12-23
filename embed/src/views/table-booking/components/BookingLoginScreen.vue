<template>
  <main class="booking-login">
    <section class="booking-login-card" aria-labelledby="booking-login-title">
      <div class="booking-login-brand" aria-hidden="true">
        <span class="booking-login-mark"><i class="pi pi-sparkles"></i></span>
        <span>Table Booking</span>
      </div>

      <div class="booking-login-heading">
        <p class="booking-login-eyebrow">RESTAURANT OPERATIONS</p>
        <h1 id="booking-login-title">Welcome back</h1>
        <p>Sign in with your ePOS account to manage reservations and tables.</p>
      </div>

      <form class="booking-login-form" @submit.prevent="submitLogin">
        <label for="booking-login-username">Username</label>
        <input
          id="booking-login-username"
          v-model.trim="username"
          name="username"
          type="text"
          autocomplete="username"
          placeholder="Enter your username"
          required
          :disabled="submitting"
        >

        <label for="booking-login-password">Password</label>
        <div class="booking-login-password">
          <input
            id="booking-login-password"
            v-model="password"
            name="password"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="current-password"
            placeholder="Enter your password"
            required
            :disabled="submitting"
          >
          <button
            type="button"
            class="booking-login-password-toggle"
            :aria-label="showPassword ? 'Hide password' : 'Show password'"
            :disabled="submitting"
            @click="showPassword = !showPassword"
          >
            <i :class="showPassword ? 'pi pi-eye-slash' : 'pi pi-eye'" aria-hidden="true"></i>
          </button>
        </div>

        <p v-if="error" class="booking-login-error" role="alert">{{ error }}</p>
        <button class="booking-login-submit" type="submit" :disabled="submitting || !username || !password">
          <i :class="submitting ? 'pi pi-spin pi-spinner' : 'pi pi-arrow-right'" aria-hidden="true"></i>
          {{ submitting ? 'Signing in…' : 'Sign in' }}
        </button>
      </form>

      <p class="booking-login-footer">Secure access for your restaurant team</p>
    </section>
  </main>
</template>

<script setup>
import { ref } from 'vue'
import { useAuth } from '@/hooks/useAuth'

const { login } = useAuth()
const username = ref('')
const password = ref('')
const showPassword = ref(false)
const submitting = ref(false)
const error = ref('')

async function submitLogin() {
  if (submitting.value) return
  error.value = ''
  submitting.value = true
  try {
    await login(username.value, password.value)
  } catch (loginError) {
    console.error('Unable to sign in to Table Booking:', loginError)
    error.value = loginError?.message || 'Unable to sign in. Check your username and password, then try again.'
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.booking-login {
  --login-ink: #1d2b45;
  --login-muted: #687891;
  --login-line: #dce4ef;
  --login-accent: #3859b7;
  display: grid;
  min-height: 100vh;
  min-height: 100dvh;
  place-items: center;
  box-sizing: border-box;
  padding: 28px 18px;
  color: var(--login-ink);
  background:
    radial-gradient(ellipse at 18% 16%, rgba(84, 125, 220, .12), transparent 34%),
    radial-gradient(ellipse at 88% 84%, rgba(76, 182, 170, .1), transparent 32%),
    #f5f7fb;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
}

.booking-login-card {
  width: min(100%, 410px);
  box-sizing: border-box;
  padding: 34px;
  border: 1px solid rgba(220, 228, 239, .9);
  border-radius: 18px;
  background: rgba(255, 255, 255, .96);
  box-shadow: 0 24px 70px rgba(27, 45, 80, .1), 0 2px 8px rgba(27, 45, 80, .04);
}

.booking-login-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #263b67;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: .01em;
}

.booking-login-mark {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: 10px;
  color: #fff;
  background: linear-gradient(145deg, #5778d2, #344f9e);
  box-shadow: 0 5px 12px rgba(56, 89, 183, .2);
}

.booking-login-heading {
  margin: 32px 0 24px;
}

.booking-login-eyebrow {
  margin: 0 0 8px;
  color: var(--login-accent);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .12em;
}

.booking-login-heading h1 {
  margin: 0;
  color: var(--login-ink);
  font-size: 27px;
  font-weight: 700;
  letter-spacing: -.035em;
}

.booking-login-heading > p:last-child {
  margin: 9px 0 0;
  color: var(--login-muted);
  font-size: 13px;
  line-height: 1.55;
}

.booking-login-form {
  display: grid;
  gap: 9px;
}

.booking-login-form label {
  margin-top: 6px;
  color: #33435d;
  font-size: 12px;
  font-weight: 600;
}

.booking-login-form input {
  width: 100%;
  height: 44px;
  box-sizing: border-box;
  padding: 0 12px;
  border: 1px solid var(--login-line);
  border-radius: 9px;
  outline: none;
  color: var(--login-ink);
  background: #fff;
  font: inherit;
  font-size: 13px;
  transition: border-color .16s ease, box-shadow .16s ease;
}

.booking-login-form input::placeholder {
  color: #9aa7b9;
}

.booking-login-form input:focus {
  border-color: #7089d1;
  box-shadow: 0 0 0 3px rgba(56, 89, 183, .12);
}

.booking-login-form input:disabled {
  background: #f7f8fb;
}

.booking-login-password {
  position: relative;
}

.booking-login-password input {
  padding-right: 44px;
}

.booking-login-password-toggle {
  position: absolute;
  top: 0;
  right: 3px;
  display: grid;
  width: 38px;
  height: 44px;
  place-items: center;
  border: 0;
  color: #7d8ba0;
  background: transparent;
  cursor: pointer;
}

.booking-login-password-toggle:disabled {
  cursor: default;
}

.booking-login-error {
  margin: 3px 0 0;
  color: #b42332;
  font-size: 12px;
  line-height: 1.45;
}

.booking-login-submit {
  display: flex;
  height: 45px;
  align-items: center;
  justify-content: center;
  gap: 9px;
  margin-top: 14px;
  border: 0;
  border-radius: 9px;
  color: #fff;
  background: linear-gradient(100deg, #405fbd, #324e9f);
  box-shadow: 0 7px 16px rgba(56, 89, 183, .2);
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
  transition: transform .16s ease, box-shadow .16s ease, opacity .16s ease;
}

.booking-login-submit:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 9px 20px rgba(56, 89, 183, .25);
}

.booking-login-submit:disabled {
  opacity: .65;
  cursor: not-allowed;
}

.booking-login-footer {
  margin: 24px 0 0;
  padding-top: 16px;
  border-top: 1px solid #edf0f5;
  color: #8a97aa;
  font-size: 11px;
  text-align: center;
}

@media (max-width: 480px) {
  .booking-login {
    padding: 18px 14px;
  }

  .booking-login-card {
    padding: 26px 22px;
    border-radius: 15px;
  }

  .booking-login-heading {
    margin-top: 27px;
  }
}
</style>
