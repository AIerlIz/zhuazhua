<template>
  <div class="mcard" :class="[tierClass, { inactive: !active }]">
    <svg class="mc-paw" width="96" height="96" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
      <ellipse cx="32" cy="42" rx="15" ry="12" />
      <ellipse cx="14" cy="27" rx="6.5" ry="8.5" transform="rotate(-18 14 27)" />
      <ellipse cx="25" cy="15" rx="6.5" ry="9" transform="rotate(-6 25 15)" />
      <ellipse cx="40" cy="15" rx="6.5" ry="9" transform="rotate(6 40 15)" />
      <ellipse cx="51" cy="27" rx="6.5" ry="8.5" transform="rotate(18 51 27)" />
    </svg>
    <div class="row between" style="align-items: flex-start">
      <div>
        <div class="mc-plan">{{ planName }}</div>
        <div class="mc-pet">{{ petName }}<span v-if="memberNo"> · {{ memberNo }}</span></div>
      </div>
      <span v-if="stateLabel" class="badge badge-lg" :class="stateBadge">{{ stateLabel }}</span>
    </div>
    <div class="row between" style="margin-top: 14px">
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
const stateLabel = computed(() => {
  const map: Record<string, string> = { active: '生效中', expired: '已过期', disabled: '已停用', upgraded: '已升级' };
  return map[props.state || 'active'] || '';
});
const stateBadge = computed(() => ({
  active: 'badge-ok',
  expired: 'badge-muted',
  disabled: 'badge-danger',
  upgraded: 'badge-muted',
}[props.state || 'active'] || 'badge-muted'));
const expText = computed(() => {
  if (!props.expiresAt) return '永久有效';
  return `有效期至 ${props.expiresAt.slice(0, 10)}`;
});
</script>
