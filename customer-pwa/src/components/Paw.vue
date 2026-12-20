<template>
  <svg :width="size" :height="size" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
    <ellipse cx="32" cy="43" rx="15.5" ry="12.5" />
    <ellipse cx="13.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(-18 13.5 27.5)" />
    <ellipse cx="24.5" cy="15" rx="6.8" ry="9.2" transform="rotate(-6 24.5 15)" />
    <ellipse cx="39.5" cy="15" rx="6.8" ry="9.2" transform="rotate(6 39.5 15)" />
    <ellipse cx="50.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(18 50.5 27.5)" />
  </svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 22 });
</script>
