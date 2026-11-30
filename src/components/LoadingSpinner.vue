<template>
  <LoaderCircle class="spinner" :size="size" aria-hidden="true" />
</template>

<script setup>
import { LoaderCircle } from '@lucide/vue'

defineProps({
  size: {
    type: Number,
    default: 18
  }
})
</script>
