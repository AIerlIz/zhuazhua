<template>
  <!-- 首页：问候 + 概览卡片 + 列表 -->
  <div v-if="type === 'home'" class="sk-page">
    <div class="card card-pad">
      <span class="sk sk-line w40"></span>
      <span class="sk sk-line w60" style="height: 22px"></span>
      <span class="sk sk-line w80"></span>
    </div>
    <div class="sk-grid mt12">
      <div v-for="i in 2" :key="i" class="card card-pad">
        <span class="sk sk-line w40"></span>
        <span class="sk sk-line w60" style="height: 20px"></span>
        <span class="sk sk-line w80"></span>
      </div>
    </div>
    <div class="card card-pad mt12">
      <span class="sk sk-title-sm"></span>
      <div v-for="i in 3" :key="i" class="sk-row">
        <span class="sk sk-circle"></span>
        <div class="grow"><span class="sk sk-line w60"></span><span class="sk sk-line w40"></span></div>
        <span class="sk sk-line" style="width: 48px"></span>
      </div>
    </div>
  </div>

  <!-- 卡片网格 -->
  <div v-else-if="type === 'cards'" class="sk-page">
    <div v-for="i in cards || 3" :key="i" class="card card-pad">
      <div class="row gap10">
        <span class="sk sk-circle lg"></span>
        <div class="grow"><span class="sk sk-line w60"></span><span class="sk sk-line w40"></span></div>
      </div>
      <span class="sk sk-line w80 mt8"></span>
      <div class="row gap8 mt8"><span class="sk sk-line" style="width: 96px; height: 30px"></span><span class="sk sk-line" style="width: 96px; height: 30px"></span></div>
    </div>
  </div>

  <!-- 详情 -->
  <div v-else-if="type === 'detail'" class="sk-page">
    <div class="card card-pad">
      <span class="sk sk-line w40"></span>
      <span class="sk sk-line w60" style="height: 20px"></span>
      <span class="sk sk-line w80"></span>
    </div>
    <div class="card card-pad mt12">
      <span class="sk sk-title-sm"></span>
      <div v-for="i in 4" :key="i" class="sk-row"><div class="grow"><span class="sk sk-line w60"></span><span class="sk sk-line w40"></span></div><span class="sk sk-line" style="width: 52px"></span></div>
    </div>
  </div>

  <!-- 默认：列表卡片 -->
  <div v-else class="sk-page">
    <div v-for="i in rows || 4" :key="i" class="card card-pad">
      <div class="row gap10">
        <span class="sk sk-circle"></span>
        <div class="grow">
          <span class="sk sk-line w60"></span>
          <span class="sk sk-line w80"></span>
          <span class="sk sk-line w40"></span>
        </div>
        <span class="sk sk-line" style="width: 46px; height: 20px"></span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ type?: 'list' | 'cards' | 'home' | 'detail'; rows?: number; cards?: number }>(), {
  type: 'list',
  rows: 4,
  cards: 3,
});
</script>
