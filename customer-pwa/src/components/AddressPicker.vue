<template>
  <div class="field">
    <label v-if="label">{{ label }}<span v-if="required" class="req">*</span></label>
    <button type="button" class="addr-trigger" :class="{ empty: !selected }" @click="open = true">
      <span class="ai"><Icon name="map" :size="17" /></span>
      <span v-if="selected" class="grow">
        <span class="sm bold">{{ selected.contact_name }} <span class="num" style="font-weight: 600">{{ selected.contact_phone }}</span> <span v-if="selected.is_default" class="badge badge-soft">默认</span></span>
        <span class="small muted">{{ selected.address }}<template v-if="selected.note">（{{ selected.note }}）</template></span>
      </span>
      <span v-else class="grow sm muted">{{ placeholder || '请选择地址' }}</span>
      <Icon name="chevron" :size="16" style="color: var(--muted); flex: 0 0 16px" />
    </button>
    <div v-if="!selected && addresses.length === 0" class="hint">还没有地址，点击上方新增地址</div>

    <Sheet v-if="open" title="选择地址" tall @close="open = false">
      <AddressBook :model-value="modelValue" selectable @update:model-value="onSelect" @changed="emit('changed')" />
    </Sheet>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import Icon from './Icon.vue';
import Sheet from './Sheet.vue';
import AddressBook from './AddressBook.vue';

const props = withDefaults(
  defineProps<{
    modelValue?: number | null;
    addresses: any[];
    label?: string;
    placeholder?: string;
    required?: boolean;
  }>(),
  { modelValue: null, label: '', placeholder: '', required: false }
);
const emit = defineEmits<{ (e: 'update:modelValue', id: number | null): void; (e: 'changed'): void }>();

const open = ref(false);
const selected = computed(() => props.addresses.find((a: any) => a.id === props.modelValue) || null);

function onSelect(id: number | null) {
  emit('update:modelValue', id);
  if (id !== null) open.value = false;
}
</script>
