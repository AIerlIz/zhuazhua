<template>
  <router-view />
  <div class="toasts" aria-live="polite">
    <div v-for="t in store.toasts" :key="t.id" class="toast" :class="t.type">{{ t.text }}</div>
  </div>
  <Sheet v-if="store.confirmState" :title="store.confirmState.title" @close="store.confirmState.resolve(false)">
    <p style="white-space: pre-line; line-height: 1.65; font-size: 15px">{{ store.confirmState.message }}</p>
    <template #foot>
      <button class="btn" @click="store.confirmState.resolve(false)">{{ store.confirmState.cancelText }}</button>
      <button class="btn" :class="store.confirmState.danger ? 'btn-danger' : 'btn-primary'" @click="store.confirmState.resolve(true)">{{ store.confirmState.confirmText }}</button>
    </template>
  </Sheet>
</template>

<script setup lang="ts">
import { store } from './store';
import Sheet from './components/Sheet.vue';
</script>
