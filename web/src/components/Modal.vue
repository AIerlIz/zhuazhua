<template>
  <div class="modal-mask" @mousedown.self="onMask">
    <div class="modal" :class="sizeClass" role="dialog" aria-modal="true">
      <div class="modal-head">
        <h3>{{ title }}</h3>
        <button class="modal-close" type="button" aria-label="关闭" @click="emit('close')">×</button>
      </div>
      <div class="modal-body">
        <slot />
      </div>
      <div v-if="$slots.foot" class="modal-foot">
        <slot name="foot" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';

const props = defineProps<{ title: string; size?: 'sm' | 'md' | 'lg' | 'xl'; closeOnMask?: boolean }>();
const emit = defineEmits<{ (e: 'close'): void }>();

const sizeClass = computed(() => (props.size && props.size !== 'md' ? `modal-${props.size}` : ''));
function onMask() {
  if (props.closeOnMask !== false) emit('close');
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close');
}
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>
