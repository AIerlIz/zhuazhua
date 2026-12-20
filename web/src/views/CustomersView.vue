<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">客户管理</div>
        <div class="page-sub">客户档案、宠物、会员卡与积分都按「主人」归集，积分可在名下宠物间通用。</div>
      </div>
      <button class="btn btn-primary" @click="openCreate"><Icon name="plus" :size="15" /> 新建客户</button>
    </div>

    <div class="card card-pad">
      <div class="row gap8 mb12">
        <div class="input-group" style="max-width: 340px">
          <input v-model.trim="q" class="input input-sm" placeholder="搜索姓名或手机号" @keyup.enter="load(1)" />
          <button class="addon" style="cursor: pointer" @click="load(1)"><Icon name="search" :size="15" /></button>
        </div>
        <span class="small muted">共 {{ total }} 位客户</span>
      </div>

      <Skeleton v-if="loading" type="table" :rows="8" />
      <div v-else-if="items.length === 0" class="empty">
        <div class="big-ico">👤</div>
        还没有客户档案，点击右上角「新建客户」开始
      </div>
      <div v-else class="table-wrap">
        <table class="tbl">
          <thead>
            <tr>
              <th>客户</th><th>手机号</th><th>宠物</th><th class="right">积分</th><th>客户 App</th><th>建档时间</th><th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in items" :key="c.id">
              <td>
                <router-link :to="`/customers/${c.id}`" class="bold" style="font-size: 14px">{{ c.name }}</router-link>
                <span v-if="c.wechat" class="small muted" style="margin-left: 6px">微信 {{ c.wechat }}</span>
              </td>
              <td class="num">{{ c.phone }}</td>
              <td>
                <span v-for="p in c.pets" :key="p.id" class="pill-tag" style="margin-right: 4px">{{ p.name }} · {{ SPECIES_LABELS[p.species] || '' }}</span>
                <span v-if="!c.pets.length" class="small muted">暂无宠物</span>
              </td>
              <td class="right num bold">{{ c.points_balance }}</td>
              <td>
                <span v-if="c.app_enabled" class="badge badge-ok">已开通</span>
                <span v-else-if="c.has_app_password" class="badge badge-muted">已停用</span>
                <span v-else class="badge badge-muted">未开通</span>
              </td>
              <td class="num small muted">{{ (c.created_at || '').slice(0, 10) }}</td>
              <td class="right nowrap">
                <router-link class="btn btn-soft btn-xs" :to="`/customers/${c.id}`">档案</router-link>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="total > pageSize" class="row between mt12">
        <span class="small muted">第 {{ page }} / {{ totalPages }} 页</span>
        <div class="row gap6">
          <button class="btn btn-sm" :disabled="page <= 1" @click="load(page - 1)">上一页</button>
          <button class="btn btn-sm" :disabled="page >= totalPages" @click="load(page + 1)">下一页</button>
        </div>
      </div>
    </div>

    <Modal v-if="createOpen" title="新建客户" size="sm" @close="createOpen = false">
      <div class="col gap12">
        <div class="field"><label>姓名 <span class="req">*</span></label><input v-model.trim="form.name" class="input" maxlength="40" placeholder="客户姓名" /></div>
        <div class="field"><label>手机号 <span class="req">*</span></label><input v-model.trim="form.phone" class="input" inputmode="tel" maxlength="11" placeholder="11 位手机号" /></div>
        <div class="field"><label>微信号</label><input v-model.trim="form.wechat" class="input" maxlength="60" placeholder="选填" /></div>
        <div class="field"><label>备注</label><textarea v-model.trim="form.notes" class="textarea" maxlength="500" placeholder="选填，如宠物偏好、注意事项" /></div>
      </div>
      <template #foot>
        <button class="btn" @click="createOpen = false">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submit">保存并查看档案</button>
      </template>
    </Modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { get, post } from '../api';
import { toast, toastError } from '../store';
import { SPECIES_LABELS } from '../utils/format';
import Modal from '../components/Modal.vue';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';

const router = useRouter();
const q = ref('');
const items = ref<any[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = 20;
const loading = ref(false);
const saving = ref(false);
const createOpen = ref(false);
const form = reactive({ name: '', phone: '', wechat: '', notes: '' });
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));

async function load(p = 1) {
  page.value = p;
  loading.value = true;
  try {
    const r = await get('/api/customers', { q: q.value, page: p, page_size: pageSize });
    items.value = r.items;
    total.value = r.total;
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  form.name = '';
  form.phone = '';
  form.wechat = '';
  form.notes = '';
  createOpen.value = true;
}

async function submit() {
  if (!form.name) return toast('请输入客户姓名', 'error');
  if (!/^1\d{10}$/.test(form.phone)) return toast('请输入正确的 11 位手机号', 'error');
  saving.value = true;
  try {
    const c = await post('/api/customers', { name: form.name, phone: form.phone, wechat: form.wechat || undefined, notes: form.notes || undefined });
    toast('客户已创建');
    createOpen.value = false;
    router.push(`/customers/${c.id}`);
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

onMounted(() => load(1));
</script>
