<template>
  <router-view />
  <!-- toasts -->
  <div class="toasts" aria-live="polite">
    <div v-for="t in store.toasts" :key="t.id" class="toast" :class="t.type">{{ t.text }}</div>
  </div>
  <!-- confirm -->
  <Modal v-if="store.confirmState" :title="store.confirmState.title" size="sm" @close="store.confirmState.resolve(false)">
    <p style="white-space: pre-line; line-height: 1.6">{{ store.confirmState.message }}</p>
    <template #foot>
      <button class="btn" @click="store.confirmState.resolve(false)">取消</button>
      <button class="btn" :class="store.confirmState.danger ? 'btn-danger' : 'btn-primary'" @click="store.confirmState.resolve(true)">
        {{ store.confirmState.confirmText }}
      </button>
    </template>
  </Modal>
</template>

<script setup lang="ts">
import { store } from './store';
import Modal from './components/Modal.vue';
</script>
