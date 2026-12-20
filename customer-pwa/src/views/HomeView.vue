<template>
  <div class="page">
    <!-- 顶部 -->
    <div class="home-top">
      <svg class="paw-bg" width="170" height="170" viewBox="0 0 64 64" fill="#fff" aria-hidden="true">
        <ellipse cx="32" cy="43" rx="15.5" ry="12.5" />
        <ellipse cx="13.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(-18 13.5 27.5)" />
        <ellipse cx="24.5" cy="15" rx="6.8" ry="9.2" transform="rotate(-6 24.5 15)" />
        <ellipse cx="39.5" cy="15" rx="6.8" ry="9.2" transform="rotate(6 39.5 15)" />
        <ellipse cx="50.5" cy="27.5" rx="6.8" ry="8.8" transform="rotate(18 50.5 27.5)" />
      </svg>
      <div class="between" style="align-items: flex-start">
        <div>
          <div class="home-greet">欢迎回来</div>
          <div class="home-name">{{ h?.customer?.name || store.customer?.name || '' }}</div>
          <div class="home-store">
            <Icon name="clock" :size="13" />
            <span>{{ h?.store?.name || '爪爪宠物' }} · 营业 {{ h?.store?.open_time || '09:00' }}–{{ h?.store?.close_time || '20:00' }}</span>
          </div>
        </div>
        <button class="bell-btn" type="button" aria-label="消息通知" @click="router.push('/notifications')">
          <Icon name="bell" :size="21" />
          <span v-if="store.unread > 0" class="dot">{{ store.unread > 99 ? '99+' : store.unread }}</span>
        </button>
      </div>
    </div>

    <!-- 积分卡 -->
    <div class="points-card">
      <span class="pc-ico"><Icon name="gift" :size="24" /></span>
      <div class="grow">
        <div class="pc-label">我的积分</div>
        <div class="pc-num">{{ h ? h.points_balance : store.customer?.points_balance ?? '—' }} <span style="font-size: 13px; font-weight: 600; color: var(--muted); font-family: var(--font)">分</span></div>
      </div>
      <button class="btn btn-soft btn-sm" type="button" @click="router.push('/rewards')">去兑换</button>
    </div>

    <!-- 快捷入口 -->
    <div class="quick-grid five">
      <button class="quick-item" type="button" @click="router.push({ path: '/appointments', query: { new: '1' } })">
        <span class="qi c1"><Icon name="calendar" :size="21" /></span>
        预约洗护
      </button>
      <button class="quick-item" type="button" @click="router.push({ path: '/boardings', query: { new: '1' } })">
        <span class="qi c2"><Icon name="boarding" :size="21" /></span>
        申请寄养
      </button>
      <button class="quick-item" type="button" @click="router.push('/goods')">
        <span class="qi c5"><Icon name="bag" :size="21" /></span>
        商品下单
      </button>
      <button class="quick-item" type="button" @click="router.push('/memberships')">
        <span class="qi c3"><Icon name="card" :size="21" /></span>
        会员卡
      </button>
      <button class="quick-item" type="button" @click="router.push('/rewards')">
        <span class="qi c4"><Icon name="star" :size="21" /></span>
        积分兑换
      </button>
    </div>

    <div v-if="h && h.store.announcement" class="announce">
      <Icon name="info" :size="17" style="flex: 0 0 17px; margin-top: 1px" />
      <span>{{ h.store.announcement }}</span>
    </div>

    <div v-if="h && h.pending_card_orders.length > 0" class="alert-banner" @click="router.push('/memberships')">
      <Icon name="card" :size="18" />
      <span class="grow">您有 {{ h.pending_card_orders.length }} 笔会员卡订单待门店确认收款</span>
      <Icon name="chevron" :size="16" />
    </div>
    <div v-if="h && (h.pending_goods_orders || []).length > 0" class="alert-banner" @click="router.push({ path: '/goods', query: { tab: 'orders' } })">
      <Icon name="bag" :size="18" />
      <span class="grow">您有 {{ h.pending_goods_orders.length }} 笔商品订单待付款，合计 {{ yuan(pendingGoodsTotal) }}，请到店付款</span>
      <Icon name="chevron" :size="16" />
    </div>
    <div v-if="h && h.expiring_memberships.length > 0" class="alert-banner" @click="router.push('/memberships')">
      <Icon name="clock" :size="18" />
      <span class="grow">
        {{ h.expiring_memberships[0].pet_name }}的{{ h.expiring_memberships[0].plan_name }}将于 {{ h.expiring_memberships[0].expires_at }} 到期，记得续费
      </span>
      <Icon name="chevron" :size="16" />
    </div>

    <!-- 即将到来的预约 -->
    <template v-if="h && h.next_appointment">
      <div class="section-title"><h2>即将到来的预约</h2><button class="link" type="button" @click="router.push('/appointments')">全部预约</button></div>
      <div class="card appt-card" style="cursor: pointer" @click="router.push('/appointments')">
        <div class="row nowrap" style="align-items: stretch; gap: 12px">
          <div class="appt-date-badge">
            <span class="m">{{ monthDay(h.next_appointment.start_at.slice(0, 10)) }}</span>
            <span class="d">{{ dayNum(h.next_appointment.start_at.slice(0, 10)) }}</span>
            <span class="m">{{ weekdayShort(h.next_appointment.start_at.slice(0, 10)) }}</span>
          </div>
          <div class="grow">
            <div class="row wrap gap6">
              <span class="bold" style="font-size: 16px">{{ h.next_appointment.pet_name }}</span>
              <span class="badge" :class="apptBadge(h.next_appointment.status)">{{ h.next_appointment.status_label || APPT_STATUS_LABELS[h.next_appointment.status] }}</span>
            </div>
            <div class="sm muted mt4 num">{{ h.next_appointment.start_at.slice(11, 16) }} 开始 · 约 {{ h.next_appointment.duration_minutes }} 分钟</div>
            <div class="sm muted">{{ (h.next_appointment.items || []).map((it: any) => it.service_name + '·' + it.variant_name).join('、') || '洗护服务' }}</div>
            <div class="small muted mt4">美容师：{{ h.next_appointment.groomer_name || '到店安排' }}</div>
          </div>
        </div>
      </div>
    </template>

    <!-- 在住寄养 / 上门寄养服务中 -->
    <template v-if="h && h.active_boarding">
      <div class="section-title"><h2>{{ h.active_boarding.boarding_type === 'home' ? '上门寄养服务中' : '正在寄养' }}</h2><button class="link" type="button" @click="router.push('/boardings')">全部寄养</button></div>
      <div class="card card-pad" style="background: linear-gradient(135deg, #e6f4f0, #f3faf8); border-color: #cfe6e1; cursor: pointer" @click="router.push('/boardings')">
        <div class="row nowrap">
          <div class="pet-avatar cat">{{ h.active_boarding.pet_name.slice(0, 1) }}</div>
          <div class="grow">
            <div class="row wrap gap6">
              <span class="bold" style="font-size: 15.5px">{{ h.active_boarding.pet_name }} {{ h.active_boarding.boarding_type === 'home' ? '上门寄养服务中' : '正在寄养中' }}</span>
              <span v-if="h.active_boarding.boarding_type === 'home'" class="badge badge-teal">上门寄养</span>
              <span v-if="h.active_boarding.status === 'in_service'" class="badge badge-ok">服务中</span>
              <span v-if="h.active_boarding.overdue_days > 0" class="badge badge-danger">已超期 {{ h.active_boarding.overdue_days }} 天</span>
            </div>
            <div v-if="h.active_boarding.boarding_type === 'home'" class="sm muted">
              每日 {{ h.active_boarding.visit_time }} 上门 · 预计 {{ h.active_boarding.expected_checkout_date }} 结束
            </div>
            <div v-else class="sm muted">{{ h.active_boarding.room_type_name }}<template v-if="h.active_boarding.cage_code"> · 笼位 {{ h.active_boarding.cage_code }}</template> · 预计 {{ h.active_boarding.expected_checkout_date }} 退房</div>
            <div v-if="h.active_boarding.boarding_type === 'home' && h.active_boarding.address_text" class="small muted mt4">上门地址：{{ h.active_boarding.address_text }}</div>
            <div class="small mt4" :class="h.active_boarding.today_care_logged ? 'text-ok' : 'text-warn'">
              {{ h.active_boarding.today_care_logged ? '今日已有护理记录，点击查看' : '今日护理记录待更新，点击查看' }}
            </div>
          </div>
          <Icon name="chevron" :size="18" style="color: var(--muted)" />
        </div>
      </div>
    </template>

    <!-- 我的宠物 -->
    <div class="section-title">
      <h2>我的宠物</h2>
      <button class="link" type="button" @click="openPetForm()">+ 添加宠物</button>
    </div>
    <div class="card card-pad" style="padding-top: 4px; padding-bottom: 4px">
      <Skeleton v-if="!h" type="home" />
      <div v-else-if="h.pets.length === 0" class="empty">
        <div class="big-ico">🐾</div>
        还没有登记宠物，点击右上角「添加宠物」吧
      </div>
      <div v-for="p in h?.pets || []" :key="p.id" class="pet-row" style="cursor: pointer" @click="openPetSheet(p)">
        <div class="pet-avatar" :class="p.species === 'cat' ? 'cat' : p.species === 'other' ? 'other' : ''">{{ p.name.slice(0, 1) }}</div>
        <div class="grow">
          <div class="row gap6">
            <span class="pet-name">{{ p.name }}</span>
            <span class="pet-meta">{{ SPECIES_LABELS[p.species] || '' }} {{ p.breed || '' }}</span>
          </div>
          <div class="mini-card-row">
            <template v-if="p.active_membership">
              <span class="badge badge-soft">会员 · {{ p.active_membership.plan_name }} 工作日{{ bpLabel(p.active_membership.weekday_discount_bp) }} / 节假日{{ bpLabel(p.active_membership.holiday_discount_bp) }}</span>
            </template>
            <span v-else class="badge badge-muted">暂无会员卡</span>
            <span class="badge badge-teal">积分通用</span>
          </div>
        </div>
        <Icon name="chevron" :size="17" style="color: #c4b8ad" />
      </div>
    </div>

    <div class="hint center mt16">会员卡绑定在宠物身上 · 积分归主人所有，名下宠物通用</div>

    <!-- 宠物档案 Sheet -->
    <Sheet v-if="petSheet" :title="petSheet.name + ' 的档案'" tall @close="petSheet = null">
      <Skeleton v-if="!petDetail" type="detail" />
      <template v-else>
        <div class="row gap12 mb12">
          <div class="pet-avatar" :class="petDetail.species === 'cat' ? 'cat' : petDetail.species === 'other' ? 'other' : ''" style="width: 58px; height: 58px; flex-basis: 58px; font-size: 22px; border-radius: 19px">{{ petDetail.name.slice(0, 1) }}</div>
          <div class="grow">
            <div style="font-size: 18px; font-weight: 800">{{ petDetail.name }}</div>
            <div class="sm muted">{{ SPECIES_LABELS[petDetail.species] || '' }} {{ petDetail.breed || '' }} {{ petDetail.gender ? '· ' + GENDER_LABELS[petDetail.gender] : '' }}</div>
          </div>
          <button class="btn btn-soft btn-sm" type="button" @click="openPetFormFromSheet"><Icon name="edit" :size="14" /> 编辑</button>
        </div>
        <div class="card card-pad mb12" style="box-shadow: none">
          <div class="row wrap gap12 sm">
            <span><span class="muted">生日：</span>{{ petDetail.birthday || '未登记' }}</span>
            <span><span class="muted">体重：</span>{{ petDetail.weight_kg !== null && petDetail.weight_kg !== undefined ? petDetail.weight_kg + ' kg' : '未登记' }}</span>
            <span><span class="muted">毛色：</span>{{ petDetail.color || '未登记' }}</span>
            <span><span class="muted">绝育：</span>{{ petDetail.neutered === true ? '已绝育' : petDetail.neutered === false ? '未绝育' : '未登记' }}</span>
          </div>
          <div v-if="petDetail.notes" class="sm muted mt8">备注：{{ petDetail.notes }}</div>
        </div>

        <div class="section-title" style="margin-top: 14px"><h2>会员卡</h2></div>
        <div v-if="(petDetail.memberships || []).length === 0" class="card card-pad sm muted center" style="box-shadow: none">暂无会员卡，可在「会员卡」中为 {{ petDetail.name }} 开卡</div>
        <div v-for="m in petDetail.memberships || []" :key="m.id" class="mb12">
          <MemberCard
            :plan-name="m.plan_name"
            :level="m.plan_level"
            :pet-name="petDetail.name"
            :member-no="m.member_no"
            :weekday-bp="m.weekday_discount_bp"
            :holiday-bp="m.holiday_discount_bp"
            :expires-at="m.expires_at"
            :state="membershipState(m)"
          />
        </div>

        <div class="section-title" style="margin-top: 14px">
          <h2>疫苗 / 驱虫记录</h2>
          <button class="link" type="button" @click="vaccineOpen = !vaccineOpen">+ 添加记录</button>
        </div>
        <div v-if="vaccineOpen" class="card card-pad mb12" style="box-shadow: none; background: var(--surface-2)">
          <div class="form-grid">
            <div class="field">
              <label>类型</label>
              <select v-model="vaccineForm.type" class="select input-sm">
                <option value="vaccine">疫苗</option><option value="rabies">狂犬疫苗</option><option value="deworm">驱虫</option><option value="other">其他</option>
              </select>
            </div>
            <div class="field"><label>名称</label><input v-model.trim="vaccineForm.name" class="input input-sm" maxlength="60" placeholder="如 四联疫苗" /></div>
            <div class="field"><label>接种日期</label><input v-model="vaccineForm.record_date" class="input input-sm" type="date" /></div>
            <div class="field"><label>下次到期</label><input v-model="vaccineForm.next_due_date" class="input input-sm" type="date" /></div>
          </div>
          <div class="row gap8 mt12" style="justify-content: flex-end">
            <button class="btn btn-sm" type="button" @click="vaccineOpen = false">取消</button>
            <button class="btn btn-primary btn-sm" type="button" :disabled="savingVaccine" @click="addVaccine">保存记录</button>
          </div>
        </div>
        <div class="card card-pad" style="box-shadow: none; padding-top: 4px; padding-bottom: 4px">
          <div v-if="(petDetail.vaccines || []).length === 0" class="empty" style="padding: 16px">暂无疫苗记录</div>
          <div v-for="v in petDetail.vaccines || []" :key="v.id" class="list-row">
            <div>
              <div class="sm bold">{{ v.name }} <span class="badge badge-teal" style="margin-left: 4px">{{ VACCINE_TYPE_LABELS[v.type] || v.type }}</span></div>
              <div class="small muted">接种 {{ v.record_date }}<template v-if="v.next_due_date"> · 下次到期 <span :class="dueClass(v.next_due_date)">{{ v.next_due_date }}</span></template></div>
            </div>
            <button class="btn btn-danger-ghost btn-xs" type="button" aria-label="删除记录" @click="removeVaccine(v)"><Icon name="trash" :size="14" /></button>
          </div>
        </div>

        <button class="btn btn-danger-ghost btn-block mt16" type="button" @click="removePet">删除 {{ petDetail.name }} 的档案</button>
        <div class="hint center mt8">已有会员卡、预约、寄养或消费记录的宠物不能删除</div>
      </template>
    </Sheet>

    <!-- 宠物表单 Sheet -->
    <Sheet v-if="petForm" :title="petForm.id ? '编辑宠物' : '添加宠物'" @close="petForm = null">
      <div class="col gap12">
        <div class="field"><label>名字 <span class="req">*</span></label><input v-model.trim="petForm.name" class="input" maxlength="40" placeholder="毛孩子的名字" /></div>
        <div class="field">
          <label>类型</label>
          <div class="chips">
            <button v-for="s in ['dog', 'cat', 'other']" :key="s" type="button" class="chip" :class="{ active: petForm.species === s }" @click="petForm.species = s">{{ SPECIES_LABELS[s] }}</button>
          </div>
        </div>
        <div class="form-grid">
          <div class="field"><label>品种</label><input v-model.trim="petForm.breed" class="input" maxlength="60" placeholder="如 柯基 / 英短" /></div>
          <div class="field"><label>性别</label><select v-model="petForm.gender" class="select"><option value="">未登记</option><option value="male">公</option><option value="female">母</option></select></div>
          <div class="field"><label>生日</label><input v-model="petForm.birthday" class="input" type="date" /></div>
          <div class="field"><label>体重（kg）</label><input v-model="petForm.weight_kg" class="input" inputmode="decimal" placeholder="选填" /></div>
          <div class="field"><label>毛色</label><input v-model.trim="petForm.color" class="input" maxlength="40" placeholder="选填" /></div>
          <div class="field"><label>绝育情况</label><select v-model="petForm.neutered" class="select"><option value="">未登记</option><option value="yes">已绝育</option><option value="no">未绝育</option></select></div>
        </div>
        <div class="field"><label>备注</label><textarea v-model.trim="petForm.notes" class="textarea" maxlength="500" placeholder="性格、过敏史、洗护注意事项等" /></div>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="petForm = null">取消</button>
        <button class="btn btn-primary" type="button" :disabled="savingPet" @click="savePet">{{ savingPet ? '保存中…' : '保存' }}</button>
      </template>
    </Sheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { get, post, put, del } from '../api';
import { store, toast, toastError, confirmDialog, refreshUnread } from '../store';
import { yuan, bpLabel, monthDay, dayNum, weekdayShort, todayStr, addDaysStr, SPECIES_LABELS, GENDER_LABELS, APPT_STATUS_LABELS, VACCINE_TYPE_LABELS } from '../utils/format';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import MemberCard from '../components/MemberCard.vue';
import Skeleton from '../components/Skeleton.vue';

const router = useRouter();
const h = ref<any>(null);
const pendingGoodsTotal = computed(() => (h.value?.pending_goods_orders || []).reduce((s: number, o: any) => s + Number(o.total_cents || 0), 0));

const petSheet = ref<any>(null);
const petDetail = ref<any>(null);
const vaccineOpen = ref(false);
const savingVaccine = ref(false);
const vaccineForm = reactive({ type: 'vaccine', name: '', record_date: todayStr(), next_due_date: '' });

const petForm = ref<any>(null);
const savingPet = ref(false);

function apptBadge(s: string) {
  return { pending: 'badge-warn', booked: 'badge-teal', arrived: 'badge-soft', in_service: 'badge-ok' }[s] || 'badge-muted';
}
function membershipState(m: any) {
  if (m.status !== 'active') return m.status;
  if (m.expires_at && m.expires_at < todayStr()) return 'expired';
  return 'active';
}
function dueClass(date: string) {
  if (date < todayStr()) return 'text-danger bold';
  if (date <= addDaysStr(todayStr(), 30)) return 'text-warn bold';
  return '';
}

async function load() {
  try {
    const r = await get('/api/pwa/home');
    h.value = r;
    store.customer = r.customer;
    store.storeInfo = r.store;
    refreshUnread(r.unread);
  } catch (e) {
    toastError(e);
  }
}

async function loadPetDetail(id: number) {
  try {
    petDetail.value = await get(`/api/pwa/pets/${id}`);
  } catch (e) {
    toastError(e);
  }
}

async function openPetSheet(p: any) {
  petSheet.value = p;
  petDetail.value = null;
  vaccineOpen.value = false;
  await loadPetDetail(p.id);
}

function openPetForm(p?: any) {
  petForm.value = p
    ? {
        id: p.id,
        name: p.name,
        species: p.species || 'dog',
        breed: p.breed || '',
        gender: p.gender || '',
        birthday: p.birthday || '',
        weight_kg: p.weight_kg ?? '',
        color: p.color || '',
        neutered: p.neutered === true ? 'yes' : p.neutered === false ? 'no' : '',
        notes: p.notes || '',
      }
    : { id: null, name: '', species: 'dog', breed: '', gender: '', birthday: '', weight_kg: '', color: '', neutered: '', notes: '' };
}

function openPetFormFromSheet() {
  if (!petDetail.value) return;
  const d = petDetail.value;
  petSheet.value = null;
  openPetForm(d);
}

async function savePet() {
  const f = petForm.value;
  if (!f.name) return toast('请输入宠物名字', 'error');
  if (f.weight_kg !== '' && f.weight_kg !== null && !Number.isFinite(Number(f.weight_kg))) return toast('体重格式不正确', 'error');
  const body: any = {
    name: f.name,
    species: f.species,
    breed: f.breed || undefined,
    gender: f.gender || undefined,
    birthday: f.birthday || undefined,
    weight_kg: f.weight_kg === '' ? undefined : Number(f.weight_kg),
    color: f.color || undefined,
    neutered: f.neutered === '' ? undefined : f.neutered === 'yes',
    notes: f.notes || undefined,
  };
  savingPet.value = true;
  try {
    if (f.id) await put(`/api/pwa/pets/${f.id}`, body);
    else await post('/api/pwa/pets', body);
    toast('宠物档案已保存');
    petForm.value = null;
    await load();
  } catch (e) {
    toastError(e);
  } finally {
    savingPet.value = false;
  }
}

async function removePet() {
  if (!petDetail.value) return;
  const ok = await confirmDialog(`确认删除 ${petDetail.value.name} 的档案？已有会员卡、预约、寄养或消费记录的宠物不能删除。`, { danger: true, confirmText: '删除档案' });
  if (!ok) return;
  try {
    await del(`/api/pwa/pets/${petDetail.value.id}`);
    toast('已删除');
    petSheet.value = null;
    await load();
  } catch (e) {
    toastError(e);
  }
}

async function addVaccine() {
  if (!petDetail.value) return;
  if (!vaccineForm.name) return toast('请填写疫苗 / 驱虫名称', 'error');
  if (!vaccineForm.record_date) return toast('请选择接种日期', 'error');
  savingVaccine.value = true;
  try {
    await post(`/api/pwa/pets/${petDetail.value.id}/vaccines`, {
      type: vaccineForm.type,
      name: vaccineForm.name,
      record_date: vaccineForm.record_date,
      next_due_date: vaccineForm.next_due_date || undefined,
    });
    toast('记录已保存');
    vaccineForm.name = '';
    vaccineForm.next_due_date = '';
    vaccineOpen.value = false;
    await loadPetDetail(petDetail.value.id);
  } catch (e) {
    toastError(e);
  } finally {
    savingVaccine.value = false;
  }
}

async function removeVaccine(v: any) {
  if (!petDetail.value) return;
  const ok = await confirmDialog(`确认删除「${v.name}」这条记录？`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/pwa/vaccines/${v.id}`);
    toast('已删除');
    await loadPetDetail(petDetail.value.id);
  } catch (e) {
    toastError(e);
  }
}

onMounted(load);
</script>
