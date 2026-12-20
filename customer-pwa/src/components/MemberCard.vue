<template>
  <div class="mcard" :class="[tierClass, { inactive: !active }]">
    <svg class="mc-paw" width="110" height="110" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
      <ellipse cx="32" cy="43" rx="15.5" ry="12.5" />
      <ellipse cx="13.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(-18 13.5 27.5)" />
      <ellipse cx="24.5" cy="15" rx="6.8" ry="9.2" transform="rotate(-6 24.5 15)" />
      <ellipse cx="39.5" cy="15" rx="6.8" ry="9.2" transform="rotate(6 39.5 15)" />
      <ellipse cx="50.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(18 50.5 27.5)" />
    </svg>
    <div class="row between" style="align-items: flex-start">
      <div>
        <div class="mc-plan">{{ planName }}</div>
        <div class="mc-pet">{{ petName }}<span v-if="memberNo"> · {{ memberNo }}</span></div>
      </div>
      <span v-if="stateLabel" class="mc-badge">{{ stateLabel }}</span>
    </div>
    <div class="mc-bottom">
      <div class="mc-rate">工作日 {{ bpLabel(weekdayBp) }} · 节假日 {{ bpLabel(holidayBp) }}</div>
      <div class="mc-exp">{{ expText }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { bpLabel } from '../utils/format';

const props = defineProps<{
  planName: string;
  level?: number | null;
  petName?: string;
  memberNo?: string;
  weekdayBp: number;
  holidayBp: number;
  expiresAt?: string | null;
  state?: string;
}>();
const active = computed(() => (props.state || 'active') === 'active');
const tierClass = computed(() => `tier-${Math.max(0, Math.min(4, Number(props.level ?? 0)))}`);
const stateLabel = computed(() => ({ active: '生效中', expired: '已过期', disabled: '已停用', upgraded: '已升级' }[props.state || 'active'] || ''));
const expText = computed(() => (props.expiresAt ? `有效期至 ${props.expiresAt.slice(0, 10)}` : '永久有效'));
</script>
