<template>
  <div>
    <!-- 列表 -->
    <template v-if="mode === 'list'">
      <div class="between mb12">
        <span class="sm muted">共 {{ addresses.length }} 个地址</span>
        <button class="btn btn-soft btn-sm" type="button" @click="openAdd"><Icon name="plus" :size="14" /> 新增地址</button>
      </div>
      <div v-if="loading && addresses.length === 0" class="empty" style="padding: 16px">正在加载地址…</div>
      <div v-else-if="addresses.length === 0" class="card empty" style="padding: 24px 14px">
        <div class="big-ico">📍</div>
        还没有地址，添加后可用于上门取送、上门寄养和商品配送
        <div class="mt12"><button class="btn btn-primary btn-sm" type="button" @click="openAdd">新增地址</button></div>
      </div>
      <div v-else class="col gap8">
        <div v-for="a in addresses" :key="a.id" class="addr-card" :class="{ active: selectable && modelValue === a.id }" @click="onCardClick(a)">
          <div class="row" style="align-items: flex-start">
            <div class="grow">
              <div class="row wrap gap6">
                <span class="ac-name">{{ a.contact_name }}</span>
                <span class="num small muted">{{ a.contact_phone }}</span>
                <span v-if="a.is_default" class="badge badge-soft">默认</span>
                <span v-if="selectable && modelValue === a.id" class="badge badge-teal">已选</span>
              </div>
              <div class="ac-line">{{ a.address }}<template v-if="a.note">（{{ a.note }}）</template></div>
            </div>
            <span v-if="selectable && modelValue === a.id" class="text-teal" style="margin-top: 2px"><Icon name="checkcircle" :size="18" /></span>
          </div>
          <div class="row gap8 mt8" style="justify-content: flex-end" @click.stop>
            <button v-if="!a.is_default" class="btn btn-ghost btn-xs" type="button" @click="setDefault(a)">设为默认</button>
            <button class="btn btn-ghost btn-xs" type="button" @click="openEdit(a)"><Icon name="edit" :size="13" /> 编辑</button>
            <button class="btn btn-danger-ghost btn-xs" type="button" @click="remove(a)"><Icon name="trash" :size="13" /> 删除</button>
          </div>
        </div>
      </div>
      <div class="hint mt12">首条添加的地址会自动设为默认；修改或删除地址不影响已提交的预约与订单。</div>
    </template>

    <!-- 新增 / 编辑表单 -->
    <template v-else>
      <div class="col gap12">
        <div class="between">
          <span class="sm bold">{{ form.id ? '编辑地址' : '新增地址' }}</span>
          <button class="link-btn" type="button" @click="mode = 'list'">返回列表</button>
        </div>
        <div class="field">
          <label>联系人 <span class="req">*</span></label>
          <input v-model.trim="form.contact_name" class="input" maxlength="30" placeholder="收货人 / 联系人姓名" />
        </div>
        <div class="field">
          <label>联系电话 <span class="req">*</span></label>
          <input v-model.trim="form.contact_phone" class="input" maxlength="20" inputmode="tel" placeholder="手机号或座机" />
        </div>
        <div class="field">
          <label>详细地址 <span class="req">*</span></label>
          <textarea v-model.trim="form.address" class="textarea" maxlength="200" placeholder="小区 / 楼栋 / 门牌号"></textarea>
        </div>
        <div class="field">
          <label>备注（选填）</label>
          <input v-model.trim="form.note" class="input" maxlength="100" placeholder="如 门禁密码、放置位置等" />
        </div>
        <label class="check"><input v-model="form.is_default" type="checkbox" /> 设为默认地址</label>
        <div class="hint">首条添加的地址会自动成为默认地址。</div>
        <div class="row gap8">
          <button class="btn grow" type="button" @click="mode = 'list'">取消</button>
          <button class="btn btn-primary grow" type="button" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存地址' }}</button>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { get, post, put, del } from '../api';
import { toast, toastError, confirmDialog } from '../store';
import Icon from './Icon.vue';

const props = withDefaults(defineProps<{ modelValue?: number | null; selectable?: boolean }>(), {
  modelValue: null,
  selectable: false,
});
const emit = defineEmits<{ (e: 'update:modelValue', id: number | null): void; (e: 'changed'): void }>();

const addresses = ref<any[]>([]);
const loading = ref(false);
const mode = ref<'list' | 'form'>('list');
const saving = ref(false);
const form = reactive<{ id: number | null; contact_name: string; contact_phone: string; address: string; note: string; is_default: boolean }>({
  id: null,
  contact_name: '',
  contact_phone: '',
  address: '',
  note: '',
  is_default: false,
});

async function load(notify = false) {
  loading.value = true;
  try {
    addresses.value = await get('/api/pwa/addresses');
    if (props.selectable && props.modelValue !== null && !addresses.value.some((a: any) => a.id === props.modelValue)) {
      const d = addresses.value.find((a: any) => a.is_default) || addresses.value[0];
      emit('update:modelValue', d ? d.id : null);
    }
    if (notify) emit('changed');
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}

function onCardClick(a: any) {
  if (props.selectable) emit('update:modelValue', a.id);
}

function openAdd() {
  form.id = null;
  form.contact_name = '';
  form.contact_phone = '';
  form.address = '';
  form.note = '';
  form.is_default = addresses.value.length === 0;
  mode.value = 'form';
}

function openEdit(a: any) {
  form.id = a.id;
  form.contact_name = a.contact_name || '';
  form.contact_phone = a.contact_phone || '';
  form.address = a.address || '';
  form.note = a.note || '';
  form.is_default = !!a.is_default;
  mode.value = 'form';
}

async function save() {
  if (saving.value) return;
  if (!form.contact_name) return toast('请填写联系人', 'error');
  if (!/^[0-9+\-\s]{5,20}$/.test(form.contact_phone)) return toast('联系电话格式不正确', 'error');
  if (!form.address) return toast('请填写详细地址', 'error');
  const body = {
    contact_name: form.contact_name,
    contact_phone: form.contact_phone,
    address: form.address,
    note: form.note,
    is_default: form.is_default,
  };
  saving.value = true;
  try {
    let saved: any;
    if (form.id) saved = await put(`/api/pwa/addresses/${form.id}`, body);
    else saved = await post('/api/pwa/addresses', body);
    toast(form.id ? '地址已更新' : '地址已添加');
    mode.value = 'list';
    await load(true);
    if (props.selectable && props.modelValue === null && saved && saved.id) emit('update:modelValue', saved.id);
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function setDefault(a: any) {
  try {
    await put(`/api/pwa/addresses/${a.id}`, { is_default: true });
    toast('已设为默认地址');
    await load(true);
  } catch (e) {
    toastError(e);
  }
}

async function remove(a: any) {
  const ok = await confirmDialog(`确认删除「${a.contact_name} ${a.address}」这个地址？`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/pwa/addresses/${a.id}`);
    toast('地址已删除');
    await load(true);
  } catch (e) {
    toastError(e);
  }
}

onMounted(() => load());
</script>
