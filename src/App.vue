<template>
  <RouterView />

  <Transition name="toast">
    <div v-if="state.toast" class="toast" :class="`toast--${state.toast.type}`" role="status">
      <CircleCheck v-if="state.toast.type === 'success'" :size="19" />
      <CircleAlert v-else-if="state.toast.type === 'error'" :size="19" />
      <Info v-else :size="19" />
      <span>{{ state.toast.message }}</span>
    </div>
  </Transition>

  <div v-if="state.dialog" class="dialog-backdrop" @click.self="closeDialog">
    <section class="dialog" role="alertdialog" aria-modal="true" :aria-label="state.dialog.title">
      <div class="dialog__icon"><MapPinOff :size="24" /></div>
      <h2>{{ state.dialog.title }}</h2>
      <p>{{ state.dialog.message }}</p>
      <div class="dialog__actions">
        <button v-if="state.dialog.confirm" class="button button--secondary dialog__button" type="button" @click="closeDialog">取消</button>
        <button class="button button--primary dialog__button" type="button" @click="confirmDialog">
          {{ state.dialog.confirm ? '允许定位' : '知道了' }}
        </button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { CircleAlert, CircleCheck, Info, MapPinOff } from '@lucide/vue'
import { useNotifier } from '@/services/notifier'

const { state, closeDialog } = useNotifier()

function confirmDialog() {
  const action = state.dialog?.onConfirm
  closeDialog()
  action?.()
}
</script>
