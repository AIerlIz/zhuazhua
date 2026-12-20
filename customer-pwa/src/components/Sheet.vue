<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet" :class="{ tall }" role="dialog" aria-modal="true">
      <div class="sheet-handle"></div>
      <div class="sheet-head">
        <h3>{{ title }}</h3>
        <button class="sheet-close" type="button" aria-label="关闭" @click="emit('close')"><Icon name="close" :size="18" /></button>
      </div>
      <div class="sheet-body">
        <slot />
      </div>
      <div v-if="$slots.foot" class="sheet-foot">
        <slot name="foot" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import Icon from './Icon.vue';
defineProps<{ title: string; tall?: boolean }>();
const emit = defineEmits<{ (e: 'close'): void }>();
</script>
