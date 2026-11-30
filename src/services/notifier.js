import { reactive } from 'vue'

const state = reactive({
  toast: null,
  dialog: null
})

let toastTimer

export function useNotifier() {
  const showToast = (message, type = 'info', duration = 2600) => {
    window.clearTimeout(toastTimer)
    state.toast = { message, type }
    toastTimer = window.setTimeout(() => {
      state.toast = null
    }, duration)
  }

  const showDialog = (title, message, options = {}) => {
    state.dialog = { title, message, ...options }
  }

  const showConfirm = (title, message, onConfirm) => {
    state.dialog = { title, message, confirm: true, onConfirm }
  }

  const closeDialog = () => {
    state.dialog = null
  }

  return { state, showToast, showDialog, showConfirm, closeDialog }
}
