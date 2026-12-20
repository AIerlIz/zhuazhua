<template>
  <div class="page nobar">
    <div class="subbar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack"><Icon name="back" :size="19" /></button>
      <h1>地址簿</h1>
      <span class="side-btn"></span>
    </div>

    <div class="hint mb12">地址用于上门取送、上门寄养与商品配送；可新增、编辑、删除或设为默认。</div>
    <AddressBook />
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';
import Icon from '../components/Icon.vue';
import AddressBook from '../components/AddressBook.vue';

const router = useRouter();

function goBack() {
  if (window.history.length > 1) router.back();
  else router.push('/me');
}
</script>
