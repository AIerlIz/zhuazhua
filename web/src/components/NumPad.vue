<template>
  <div class="sheet-mask" @mousedown.self="emit('close')">
    <div class="sheet-panel numpad-panel" role="dialog" aria-modal="true" :aria-label="title">
      <div class="sheet-head">
        <h3>{{ title }}</h3>
        <button class="modal-close" type="button" aria-label="关闭" @click="emit('close')">×</button>
      </div>
      <div class="numpad-display">
        <span class="np-val">{{ current || '0' }}</span>
        <span v-if="unit" class="np-unit">{{ unit }}</span>
      </div>
      <div v-if="hint" class="hint numpad-hint">{{ hint }}</div>
      <div class="keypad-grid">
        <button v-for="d in ['1', '2', '3']" :key="d" type="button" class="key-btn" @click="press(d)">{{ d }}</button>
        <button type="button" class="key-btn key-fn" aria-label="退格" @click="backspace">⌫</button>

        <button v-for="d in ['4', '5', '6']" :key="d" type="button" class="key-btn" @click="press(d)">{{ d }}</button>
        <button type="button" class="key-btn key-fn" @click="clear">清空</button>

        <button v-for="d in ['7', '8', '9']" :key="d" type="button" class="key-btn" @click="press(d)">{{ d }}</button>
        <button type="button" class="key-btn key-ok" style="grid-row: span 2" @click="ok">确认</button>

        <template v-if="decimal">
          <button type="button" class="key-btn" @click="press('.')">.</button>
          <button type="button" class="key-btn" style="grid-column: span 2" @click="press('0')">0</button>
        </template>
        <template v-else>
          <button type="button" class="key-btn" style="grid-column: span 3" @click="press('0')">0</button>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';

const props = withDefaults(
  defineProps<{
    title: string;
    value?: string;
    mode?: 'decimal' | 'int' | 'phone';
    unit?: string;
    hint?: string;
    maxLength?: number;
  }>(),
  { value: '', mode: 'decimal', unit: '', hint: '', maxLength: 0 },
);
const emit = defineEmits<{ (e: 'close'): void; (e: 'confirm', value: string): void }>();

const current = ref(String(props.value ?? ''));
const decimal = computed(() => props.mode === 'decimal');
const limit = computed(() => {
  if (props.maxLength > 0) return props.maxLength;
  if (props.mode === 'phone') return 11;
  if (props.mode === 'int') return 3;
  return 9;
});

function press(d: string) {
  if (d === '.') {
    if (!decimal.value || current.value.includes('.')) return;
    current.value = current.value === '' ? '0.' : current.value + '.';
    return;
  }
  if (current.value.length >= limit.value) return;
  if (current.value === '0') {
    current.value = d;
    return;
  }
  if (decimal.value && current.value.includes('.')) {
    const dec = current.value.split('.')[1] || '';
    if (dec.length >= 2) return;
  }
  current.value += d;
}

function backspace() {
  current.value = current.value.slice(0, -1);
}
function clear() {
  current.value = '';
}
function ok() {
  let v = current.value;
  if (v.endsWith('.')) v = v.slice(0, -1);
  emit('confirm', v);
}

function onKey(e: KeyboardEvent) {
  if (e.key >= '0' && e.key <= '9') {
    e.preventDefault();
    press(e.key);
  } else if (e.key === '.') {
    e.preventDefault();
    press('.');
  } else if (e.key === 'Backspace') {
    e.preventDefault();
    backspace();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    emit('close');
  } else if (e.key === 'Enter') {
    e.preventDefault();
    ok();
  }
}

onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>
