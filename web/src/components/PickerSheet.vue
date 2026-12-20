<template>
  <div class="sheet-mask" @mousedown.self="emit('close')">
    <div class="sheet-panel picker-panel" role="dialog" aria-modal="true" :aria-label="title">
      <div class="sheet-head">
        <h3>{{ title }}</h3>
        <button class="modal-close" type="button" aria-label="关闭" @click="emit('close')">×</button>
      </div>
      <div class="picker-list">
        <div v-if="options.length === 0" class="empty">暂无可选项</div>
        <button
          v-for="o in options"
          :key="String(o.value)"
          type="button"
          class="picker-opt"
          :class="{ active: o.value === value }"
          :disabled="o.disabled"
          @click="pick(o.value)"
        >
          <span class="po-main">
            <span class="po-label">{{ o.label }}</span>
            <span v-if="o.sub" class="po-sub">{{ o.sub }}</span>
          </span>
          <Icon v-if="o.value === value" name="check" :size="18" />
        </button>
      </div>
      <div v-if="clearLabel" class="sheet-foot">
        <button type="button" class="btn btn-block btn-touch" @click="pick(null)">{{ clearLabel }}</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import Icon from './Icon.vue';

interface PickerOption {
  label: string;
  value: any;
  sub?: string;
  disabled?: boolean;
}

const props = defineProps<{ title: string; options: PickerOption[]; value?: any; clearLabel?: string }>();
const emit = defineEmits<{ (e: 'close'): void; (e: 'select', value: any): void }>();

function pick(v: any) {
  emit('select', v);
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close');
}
onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>
