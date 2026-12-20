<template>
  <!-- 仪表盘 / 报表：指标卡 + 列表 -->
  <div v-if="type === 'dashboard'" class="sk-page">
    <div class="sk-grid">
      <div v-for="i in 4" :key="i" class="sk-card">
        <span class="sk sk-line w40"></span>
        <span class="sk sk-title" style="width: 55%; height: 26px"></span>
        <span class="sk sk-line w60"></span>
      </div>
    </div>
    <div class="sk-card mt16">
      <span class="sk sk-title"></span>
      <div v-for="i in rows || 5" :key="i" class="sk-row">
        <span class="sk sk-avatar"></span>
        <div class="grow"><span class="sk sk-line w60"></span><span class="sk sk-line w40"></span></div>
        <span class="sk sk-line" style="width: 70px"></span>
      </div>
    </div>
  </div>

  <!-- 详情页：头部 + 卡片 + 分栏 -->
  <div v-else-if="type === 'detail'" class="sk-page">
    <div class="sk-grid">
      <div v-for="i in 4" :key="i" class="sk-card">
        <span class="sk sk-line w40"></span>
        <span class="sk sk-title" style="width: 45%; height: 24px"></span>
        <span class="sk sk-line w60"></span>
      </div>
    </div>
    <div class="sk-card mt16">
      <span class="sk sk-title"></span>
      <span class="sk sk-line w60"></span>
      <span class="sk sk-line w40"></span>
    </div>
    <div class="mt16" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px">
      <div v-for="i in 2" :key="i" class="sk-card">
        <span class="sk sk-title"></span>
        <div v-for="j in 4" :key="j" class="sk-row">
          <span class="sk sk-avatar" style="border-radius: 10px"></span>
          <div class="grow"><span class="sk sk-line w60"></span><span class="sk sk-line w40"></span></div>
        </div>
      </div>
    </div>
  </div>

  <!-- 卡片网格（会员卡 / 商品 / 服务） -->
  <div v-else-if="type === 'cards'" class="sk-grid">
    <div v-for="i in cards || 4" :key="i" class="sk-card">
      <span class="sk sk-line w25"></span>
      <span class="sk sk-title" style="width: 62%"></span>
      <span class="sk sk-line w80"></span>
      <span class="sk sk-line w40"></span>
      <div class="mt12" style="display: flex; gap: 8px">
        <span class="sk sk-line" style="width: 64px; height: 22px"></span>
        <span class="sk sk-line" style="width: 64px; height: 22px"></span>
      </div>
    </div>
  </div>

  <!-- 表格 -->
  <div v-else-if="type === 'table'" class="sk-card">
    <span class="sk sk-title"></span>
    <div v-for="i in rows || 6" :key="i" class="sk-row">
      <span class="sk sk-line" style="width: 64px"></span>
      <div class="grow"><span class="sk sk-line w60" style="height: 14px"></span><span class="sk sk-line w40"></span></div>
      <span class="sk sk-line" style="width: 76px; height: 14px"></span>
      <span class="sk sk-line" style="width: 90px; height: 26px"></span>
    </div>
  </div>

  <!-- 表单 / 设置卡片 -->
  <div v-else-if="type === 'form'" class="sk-page">
    <div class="sk-card">
      <span class="sk sk-title"></span>
      <div class="sk-grid">
        <div v-for="i in rows || 6" :key="i">
          <span class="sk sk-line w40"></span>
          <span class="sk sk-line" style="height: 36px; width: 100%"></span>
        </div>
      </div>
      <div class="mt12"><span class="sk sk-line" style="width: 120px; height: 34px"></span></div>
    </div>
  </div>

  <!-- 收银台：左侧项目 + 右侧结算 -->
  <div v-else-if="type === 'pos'" class="pos-layout">
    <div class="pos-main">
      <div class="sk-card"><span class="sk sk-line" style="height: 38px; width: 140px"></span></div>
      <div class="sk-card mt12">
        <span class="sk sk-title"></span>
        <div class="sk-grid">
          <div v-for="i in 8" :key="i" class="sk-card" style="box-shadow: none">
            <span class="sk sk-line w60"></span>
            <span class="sk sk-line w40"></span>
            <span class="sk sk-line w40" style="height: 16px"></span>
          </div>
        </div>
      </div>
    </div>
    <div class="pos-side">
      <div class="sk-card">
        <span class="sk sk-title"></span>
        <div v-for="i in 5" :key="i" class="sk-row"><div class="grow"><span class="sk sk-line w60"></span><span class="sk sk-line w40"></span></div><span class="sk sk-line" style="width: 56px"></span></div>
        <span class="sk sk-line" style="height: 42px; width: 100%; margin-top: 14px"></span>
      </div>
    </div>
  </div>

  <!-- 默认：列表 -->
  <div v-else class="sk-page">
    <div class="sk-card">
      <div v-for="i in rows || 6" :key="i" class="sk-row">
        <span class="sk sk-avatar" style="border-radius: 10px"></span>
        <div class="grow"><span class="sk sk-line w60" style="height: 14px"></span><span class="sk sk-line w40"></span></div>
        <span class="sk sk-line" style="width: 64px"></span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ type?: 'list' | 'cards' | 'table' | 'dashboard' | 'detail' | 'form' | 'pos'; rows?: number; cards?: number }>(), {
  type: 'list',
  rows: 6,
  cards: 4,
});
</script>
