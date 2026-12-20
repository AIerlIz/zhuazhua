<template>
  <div class="page">
    <div class="between page-head">
      <div>
        <div class="page-title">宠物寄养</div>
        <div class="page-sub">专业照护，每天都看得到护理记录</div>
      </div>
      <button class="btn btn-primary btn-sm" type="button" @click="openNew"><Icon name="plus" :size="15" /> 申请寄养</button>
    </div>

    <Skeleton v-if="loading" type="list" :rows="4" />
    <template v-else>
      <div v-if="boardings.length === 0" class="card empty">
        <div class="big-ico">🏠</div>
        还没有寄养记录，出门时可把毛孩子交给我们
        <div class="mt12"><button class="btn btn-primary btn-sm" type="button" @click="openNew">申请寄养</button></div>
      </div>

      <template v-if="activeList.length > 0">
        <div class="section-title"><h2>进行中的寄养</h2></div>
        <div class="col gap12">
          <div v-for="b in activeList" :key="b.id" class="card card-pad">
            <div class="row nowrap gap12" style="align-items: flex-start">
              <div class="pet-avatar" :class="b.pet_species === 'cat' ? 'cat' : b.pet_species === 'other' ? 'other' : ''">{{ (b.pet_name || '?').slice(0, 1) }}</div>
              <div class="grow">
                <div class="row wrap gap6">
                  <span class="bold" style="font-size: 16px">{{ b.pet_name }}</span>
                  <span class="badge" :class="statusBadge(b.status)">{{ statusLabel(b.status) }}</span>
                  <span v-if="b.boarding_type === 'home'" class="badge badge-teal">上门寄养</span>
                  <span v-if="(b.status === 'in_house' || b.status === 'in_service') && b.overdue_days > 0" class="badge badge-danger">已超期 {{ b.overdue_days }} 天</span>
                </div>
                <template v-if="b.boarding_type === 'home'">
                  <div class="sm muted mt4">{{ b.room_type_name || '上门寄养' }}<template v-if="Number(b.daily_rate_cents) > 0"> · {{ yuan(b.daily_rate_cents) }}/天</template></div>
                  <div class="sm num mt4">{{ b.checkin_date }} 至 {{ b.expected_checkout_date }}（{{ homeDays(b) }} 天）</div>
                  <div class="sm muted mt4">每日 <span class="num bold">{{ b.visit_time }}</span> 上门</div>
                  <div v-if="b.address_text" class="small muted mt4">上门地址：{{ b.address_text }}</div>
                </template>
                <template v-else>
                  <div class="sm muted mt4">{{ b.room_type_name }} · {{ yuan(b.daily_rate_cents) }}/天</div>
                  <div class="sm num mt4">{{ b.checkin_date }} 入住 → {{ b.expected_checkout_date }} 退房（{{ nights(b) }} 晚）</div>
                </template>
                <div class="row wrap gap6 mt8">
                  <span v-if="b.cage_code" class="cage-chip"><Icon name="home" :size="12" /> 笼位 {{ b.cage_code }}</span>
                  <span v-if="b.deposit_cents > 0" class="badge badge-soft">押金 {{ yuan(b.deposit_cents) }}</span>
                  <span v-if="b.order_no" class="badge badge-teal">结算单 {{ b.order_no }}</span>
                </div>
                <div v-if="b.belongings" class="small muted mt8">随身物品：{{ b.belongings }}</div>
                <div v-if="b.notes" class="small muted mt4">备注：{{ b.notes }}</div>
              </div>
            </div>

            <!-- 在住 / 上门服务中：护理记录 -->
            <template v-if="b.status === 'in_house' || b.status === 'in_service'">
              <hr class="dashed" />
              <button class="btn btn-teal-soft btn-sm btn-block" type="button" @click="toggleLogs(b)">
                <Icon name="camera" :size="15" />
                {{ isOpen(b.id) ? '收起护理记录' : (logsState(b.id).loaded ? '查看护理记录' : '查看护理记录') }}
                <span v-if="!b.today_care_logged" class="badge badge-warn" style="margin-left: 4px">今日暂无记录</span>
                <span v-else class="badge badge-ok" style="margin-left: 4px">今日已记录</span>
              </button>
              <div v-if="isOpen(b.id)" class="mt12">
                <div v-if="logsState(b.id).loading" class="sk-page" style="padding: 6px 0"><div v-for="i in 2" :key="i" class="card card-pad"><div class="row gap10"><span class="sk sk-circle"></span><div class="grow"><span class="sk sk-line w60"></span><span class="sk sk-line w80"></span></div></div></div></div>
                <div v-else-if="logsState(b.id).logs.length === 0" class="empty" style="padding: 14px">还没有护理记录，店员记录后会显示在这里</div>
                <div v-else>
                  <div v-for="l in logsState(b.id).logs" :key="l.id" class="care-log">
                    <div class="row gap6 wrap">
                      <span class="sm bold">{{ shortTime(l.logged_at) }}</span>
                      <span class="small muted">记录人：{{ l.creator_name || '店员' }}</span>
                    </div>
                    <div class="care-tags">
                      <span v-if="l.food"><span class="ct-label">进食：</span>{{ l.food }}</span>
                      <span v-if="l.water"><span class="ct-label">饮水：</span>{{ l.water }}</span>
                      <span v-if="l.poop"><span class="ct-label">排便：</span>{{ l.poop }}</span>
                      <span v-if="l.walk"><span class="ct-label">活动：</span>{{ l.walk }}</span>
                      <span v-if="l.mood"><span class="ct-label">心情：</span>{{ l.mood }}</span>
                    </div>
                    <div v-if="l.notes" class="sm mt4" style="color: var(--ink-2)">{{ l.notes }}</div>
                    <div v-if="(l.photo_ids || []).length > 0" class="photo-grid">
                      <img v-for="pid in l.photo_ids" :key="pid" :src="'/api/pwa/care-photos/' + pid" alt="护理照片" loading="lazy" @click="previewPhoto = '/api/pwa/care-photos/' + pid" />
                    </div>
                    <div v-if="(l.videos || []).length > 0" class="video-list">
                      <video
                        v-for="v in l.videos"
                        :key="v.id"
                        class="care-video"
                        controls
                        playsinline
                        preload="metadata"
                        :src="'/api/pwa/care-videos/' + v.id"
                      ></video>
                    </div>
                  </div>
                </div>
                <div class="row mt12" style="justify-content: flex-end">
                  <button class="btn btn-sm" type="button" :disabled="logsState(b.id).loading" @click="loadLogs(b.id, true)"><Icon name="refresh" :size="14" /> 刷新</button>
                </div>
              </div>
            </template>

            <!-- 待确认 / 已确认：改期、取消 -->
            <template v-else>
              <hr class="dashed" />
              <div class="row gap8" style="justify-content: flex-end">
                <button class="btn btn-sm" type="button" @click="openReschedule(b)">改期</button>
                <button class="btn btn-danger-ghost btn-sm" type="button" @click="cancelBoarding(b)">取消申请</button>
              </div>
              <div class="hint mt8">
                <template v-if="b.boarding_type === 'home'">{{ b.status === 'pending' ? '门店确认后会通过消息通知您，上门当天请保持电话畅通' : '请保持电话畅通，按约定日期与每日上门时段等待服务' }}</template>
                <template v-else>{{ b.status === 'pending' ? '门店确认并分配笼位后会通过消息通知您' : '请按预约日期带宠物及随身物品到店办理入住' }}</template>
              </div>
            </template>
          </div>
        </div>
      </template>

      <template v-if="historyList.length > 0">
        <div class="section-title"><h2>历史寄养</h2></div>
        <div class="col gap12">
          <div v-for="b in historyList" :key="b.id" class="card card-pad">
            <div class="row nowrap gap12" style="align-items: flex-start">
              <div class="pet-avatar" :class="b.pet_species === 'cat' ? 'cat' : b.pet_species === 'other' ? 'other' : ''" style="opacity: 0.75">{{ (b.pet_name || '?').slice(0, 1) }}</div>
              <div class="grow">
                <div class="row wrap gap6">
                  <span class="bold">{{ b.pet_name }}</span>
                  <span class="badge" :class="statusBadge(b.status)">{{ statusLabel(b.status) }}</span>
                  <span v-if="b.boarding_type === 'home'" class="badge badge-teal">上门寄养</span>
                </div>
                <template v-if="b.boarding_type === 'home'">
                  <div class="sm muted mt4">{{ b.checkin_date }} 至 {{ b.expected_checkout_date }}（{{ homeDays(b) }} 天）· 每日 {{ b.visit_time }} 上门</div>
                  <div v-if="b.address_text" class="small muted mt4">上门地址：{{ b.address_text }}</div>
                </template>
                <div v-else class="sm muted mt4">{{ b.room_type_name }} · {{ b.checkin_date }} → {{ b.expected_checkout_date }}（{{ nights(b) }} 晚）</div>
                <div class="row wrap gap6 mt8">
                  <span v-if="b.order_no" class="badge badge-teal">结算单 {{ b.order_no }}</span>
                  <span v-if="b.order_total_cents !== null && b.order_total_cents !== undefined" class="badge badge-soft">实付 {{ yuan(b.order_total_cents) }}</span>
                </div>
                <div v-if="b.cancelled_reason || b.cancel_reason" class="small muted mt8">原因：{{ b.cancelled_reason || b.cancel_reason }}</div>
              </div>
            </div>
          </div>
        </div>
      </template>
    </template>

    <!-- ============ 申请寄养 Sheet ============ -->
    <Sheet v-if="newOpen" title="申请寄养" tall @close="newOpen = false">
      <div v-if="pets.length === 0" class="card empty">
        <div class="big-ico">🐾</div>
        还没有登记宠物，先到首页添加宠物吧
        <div class="mt12"><button class="btn btn-primary btn-sm" type="button" @click="goAddPet">回首页添加宠物</button></div>
      </div>
      <div v-else class="col gap12">
        <div>
          <div class="label mb8">寄养类型</div>
          <div class="seg">
            <button type="button" :class="{ active: nf.type === 'store' }" @click="nf.type = 'store'">到店寄养</button>
            <button type="button" :class="{ active: nf.type === 'home' }" @click="nf.type = 'home'">上门寄养</button>
          </div>
          <div class="hint mt8">
            <template v-if="nf.type === 'home'">上门寄养：照护人员每日按约定时段上门照护，按天计费，具体价格以门店确认为准。</template>
            <template v-else>到店寄养：宠物入住门店笼位，由门店照护并每日记录护理情况。</template>
          </div>
        </div>
        <div>
          <div class="label mb8">选择宠物</div>
          <div class="chips">
            <button v-for="p in pets" :key="p.id" type="button" class="chip" :class="{ active: nf.petId === p.id }" @click="nf.petId = p.id">{{ p.name }}</button>
          </div>
        </div>

        <!-- 到店寄养 -->
        <template v-if="nf.type === 'store'">
          <div class="form-grid">
            <div class="field">
              <label>入住日期 <span class="req">*</span></label>
              <input v-model="nf.checkin" class="input" type="date" :min="today" />
            </div>
            <div class="field">
              <label>预计退房 <span class="req">*</span></label>
              <input v-model="nf.checkout" class="input" type="date" :min="addDaysStr(nf.checkin || today, 1)" />
            </div>
          </div>

          <div>
            <div class="between mb8">
              <span class="label">选择房型</span>
              <span v-if="nfNights > 0" class="small muted">{{ nfNights }} 晚</span>
            </div>
            <div v-if="!datesValid" class="card card-pad sm muted center" style="box-shadow: none">请先选择入住和退房日期（退房需晚于入住）</div>
            <div v-else-if="roomsLoading" class="empty" style="padding: 14px">正在查询房型余量…</div>
            <div v-else-if="rooms.length === 0" class="empty" style="padding: 14px">暂无可预订房型</div>
            <div v-else class="col gap8">
              <div
                v-for="r in rooms"
                :key="r.id"
                class="room-opt"
                :class="{ active: nf.roomTypeId === r.id, disabled: r.available_cages <= 0 }"
                @click="selectRoom(r)"
              >
                <div class="grow">
                  <div class="ro-name">{{ r.name }}</div>
                  <div class="ro-meta">
                    {{ r.available_cages > 0 ? '可订 ' + r.available_cages + ' 间' : '所选日期已订满' }}
                    <template v-if="r.discount_eligible"> · 会员折扣适用</template>
                  </div>
                  <div v-if="r.description" class="ro-meta">{{ r.description }}</div>
                </div>
                <div class="right">
                  <div class="ro-price">{{ yuan(r.daily_price_cents) }}<span class="small muted" style="font-weight: 400">/天</span></div>
                  <div v-if="nfNights > 0" class="small muted num">约 {{ yuan(r.daily_price_cents * nfNights) }}</div>
                </div>
              </div>
            </div>
          </div>
        </template>

        <!-- 上门寄养 -->
        <template v-else>
          <div class="form-grid">
            <div class="field">
              <label>开始日期 <span class="req">*</span></label>
              <input v-model="nf.checkin" class="input" type="date" :min="today" />
            </div>
            <div class="field">
              <label>结束日期 <span class="req">*</span></label>
              <input v-model="nf.checkout" class="input" type="date" :min="nf.checkin || today" />
            </div>
          </div>
          <div v-if="nfHomeDays > 0" class="hint" style="margin-top: -4px">共 {{ nfHomeDays }} 天（起止日期可同一天）</div>
          <div class="field">
            <label>每日上门时段 <span class="req">*</span></label>
            <input v-model="nf.visitTime" class="input" type="time" />
            <div class="hint" :style="nfHomeTimeError ? 'color: var(--warn-ink)' : ''">
              {{ nfHomeTimeError || `需在营业时间（${openTime}–${closeTime}）内；今日开始的申请，上门时段需晚于当前时间。` }}
            </div>
          </div>
          <AddressPicker v-model="nf.addressId" :addresses="addresses" label="上门地址" required @changed="loadAddresses" />
        </template>

        <div class="field">
          <label>随身物品</label>
          <textarea v-model.trim="nf.belongings" class="textarea" maxlength="500" placeholder="自带的粮食、玩具、垫子等，方便我们照护"></textarea>
        </div>
        <div class="field">
          <label>备注（选填）</label>
          <textarea v-model.trim="nf.notes" class="textarea" maxlength="500" placeholder="饮食习惯、性格、健康状况等注意事项"></textarea>
        </div>
        <div class="hint">
          <template v-if="nf.type === 'home'">提交后由门店确认；服务期间每日护理记录可在本页查看。</template>
          <template v-else>提交后由门店确认并分配笼位；到店入住时收取押金，退房结算时多退少补。</template>
        </div>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="newOpen = false">取消</button>
        <button class="btn btn-primary" type="button" :disabled="!nfValid || submitting" @click="submitNew">{{ submitting ? '提交中…' : '提交申请' }}</button>
      </template>
    </Sheet>

    <!-- ============ 改期 Sheet ============ -->
    <Sheet v-if="rsTarget" title="寄养改期" @close="rsTarget = null">
      <div class="card card-pad mb12" style="box-shadow: none; background: var(--surface-2)">
        <div class="sm bold">{{ rsTarget.pet_name }} · {{ rsTarget.boarding_type === 'home' ? '上门寄养' : rsTarget.room_type_name }}</div>
        <div v-if="rsTarget.boarding_type === 'home'" class="small muted mt4">原定 {{ rsTarget.checkin_date }} 至 {{ rsTarget.expected_checkout_date }}（{{ homeDays(rsTarget) }} 天）· 每日 {{ rsTarget.visit_time }} 上门</div>
        <div v-else class="small muted mt4">原定 {{ rsTarget.checkin_date }} 至 {{ rsTarget.expected_checkout_date }}（{{ nights(rsTarget) }} 晚）</div>
      </div>

      <template v-if="rsTarget.boarding_type === 'home'">
        <div class="form-grid">
          <div class="field">
            <label>开始日期 <span class="req">*</span></label>
            <input v-model="rsCheckin" class="input" type="date" :min="today" />
          </div>
          <div class="field">
            <label>结束日期 <span class="req">*</span></label>
            <input v-model="rsCheckout" class="input" type="date" :min="rsCheckin || today" />
          </div>
        </div>
        <div class="col gap12 mt12">
          <div class="field">
            <label>每日上门时段 <span class="req">*</span></label>
            <input v-model="rsVisitTime" class="input" type="time" />
            <div class="hint">需在营业时间（{{ openTime }}–{{ closeTime }}）内；起止日期可同一天。</div>
          </div>
          <AddressPicker v-model="rsAddressId" :addresses="addresses" label="上门地址" required @changed="loadAddresses" />
        </div>
        <div class="hint mt12">改期后预约状态将回到「待确认」，门店确认后会通知您。</div>
      </template>

      <template v-else>
        <div class="form-grid">
          <div class="field">
            <label>入住日期 <span class="req">*</span></label>
            <input v-model="rsCheckin" class="input" type="date" :min="today" />
          </div>
          <div class="field">
            <label>预计退房 <span class="req">*</span></label>
            <input v-model="rsCheckout" class="input" type="date" :min="addDaysStr(rsCheckin || today, 1)" />
          </div>
        </div>
        <div v-if="rsDatesValid" class="mt12">
          <div v-if="rsLoading" class="hint">正在查询余量…</div>
          <div v-else-if="rsAvail" class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
            <template v-if="rsAvail.available_cages > 0">
              <span class="badge badge-ok">所选日期可订（余 {{ rsAvail.available_cages }} 间）</span>
              <span class="sm muted" style="margin-left: 8px">预估 {{ yuan(rsTarget.daily_rate_cents * rsNights) }}（{{ rsNights }} 晚）</span>
            </template>
            <template v-else>
              <span class="badge badge-danger">所选日期该房型已订满</span>
              <span class="sm muted" style="margin-left: 8px">请调整日期</span>
            </template>
          </div>
        </div>
        <div class="hint mt12">改期后预约状态将回到「待确认」，门店会重新为您分配笼位。</div>
      </template>
      <template #foot>
        <button class="btn" type="button" @click="rsTarget = null">取消</button>
        <button class="btn btn-primary" type="button" :disabled="!rsCanSubmit || rsSubmitting" @click="submitReschedule">{{ rsSubmitting ? '提交中…' : '确认改期' }}</button>
      </template>
    </Sheet>

    <!-- 照片预览 -->
    <Sheet v-if="previewPhoto" title="护理照片" @close="previewPhoto = null">
      <img :src="previewPhoto" alt="护理照片" style="width: 100%; border-radius: 16px; display: block" />
    </Sheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, post } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { yuan, todayStr, addDaysStr, shortTime, nightsBetween, BOARDING_STATUS_LABELS } from '../utils/format';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import Skeleton from '../components/Skeleton.vue';
import AddressPicker from '../components/AddressPicker.vue';

const route = useRoute();
const router = useRouter();
const today = todayStr();

const loading = ref(false);
const boardings = ref<any[]>([]);
const pets = ref<any[]>([]);
const activeList = computed(() => boardings.value.filter((b) => ['pending', 'confirmed', 'in_house', 'in_service'].includes(b.status)));
const historyList = computed(() => boardings.value.filter((b) => !['pending', 'confirmed', 'in_house', 'in_service'].includes(b.status)));

function statusLabel(s: string) {
  return BOARDING_STATUS_LABELS[s] || s;
}
function statusBadge(s: string) {
  return { pending: 'badge-warn', confirmed: 'badge-teal', in_house: 'badge-ok', in_service: 'badge-ok', completed: 'badge-muted', checked_out: 'badge-muted', cancelled: 'badge-muted' }[s] || 'badge-muted';
}
function nights(b: any) {
  return nightsBetween(b.checkin_date, b.expected_checkout_date);
}
function daySpan(a: string, b: string): number {
  return Math.max(0, Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000));
}
function homeDays(b: any) {
  return daySpan(b.checkin_date, b.expected_checkout_date) + 1;
}

// ---------- 地址簿 / 营业时间 ----------
const addresses = ref<any[]>([]);
const openTime = computed(() => store.storeInfo?.open_time || '09:00');
const closeTime = computed(() => store.storeInfo?.close_time || '20:00');
const defaultAddressId = computed<number | null>(() => {
  const d = addresses.value.find((a: any) => a.is_default) || addresses.value[0];
  return d ? d.id : null;
});
function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
async function loadAddresses() {
  try {
    addresses.value = await get('/api/pwa/addresses');
  } catch (e) {
    toastError(e);
  }
}

async function load() {
  loading.value = true;
  try {
    boardings.value = await get('/api/pwa/boardings');
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
}

// ---------- 护理记录 ----------
const logsMap = reactive<Record<number, { logs: any[]; loaded: boolean; loading: boolean; open: boolean }>>({});
function logsState(id: number) {
  if (!logsMap[id]) logsMap[id] = { logs: [], loaded: false, loading: false, open: false };
  return logsMap[id];
}
function isOpen(id: number) {
  return !!logsMap[id]?.open;
}
async function loadLogs(id: number, force = false) {
  const st = logsState(id);
  if (st.loading || (st.loaded && !force)) return;
  st.loading = true;
  try {
    st.logs = await get(`/api/pwa/boardings/${id}/logs`);
    st.loaded = true;
  } catch (e) {
    toastError(e);
  } finally {
    st.loading = false;
  }
}
async function toggleLogs(b: any) {
  const st = logsState(b.id);
  st.open = !st.open;
  if (st.open) await loadLogs(b.id, true);
}
const previewPhoto = ref<string | null>(null);

// ---------- 申请寄养 ----------
const newOpen = ref(false);
const submitting = ref(false);
const rooms = ref<any[]>([]);
const roomsLoading = ref(false);
const nf = reactive<{
  type: 'store' | 'home';
  petId: number | null;
  checkin: string;
  checkout: string;
  roomTypeId: number | null;
  visitTime: string;
  addressId: number | null;
  belongings: string;
  notes: string;
}>({
  type: 'store',
  petId: null,
  checkin: todayStr(),
  checkout: addDaysStr(todayStr(), 1),
  roomTypeId: null,
  visitTime: '',
  addressId: null,
  belongings: '',
  notes: '',
});
const nfNights = computed(() => (datesValid.value ? nightsBetween(nf.checkin, nf.checkout) : 0));
const datesValid = computed(() => !!nf.checkin && !!nf.checkout && nf.checkout > nf.checkin);
const homeDatesValid = computed(() => !!nf.checkin && !!nf.checkout && nf.checkout >= nf.checkin);
const nfHomeDays = computed(() => (homeDatesValid.value ? daySpan(nf.checkin, nf.checkout) + 1 : 0));
const nfHomeTimeError = computed(() => {
  if (!nf.visitTime) return '';
  if (nf.visitTime < openTime.value || nf.visitTime > closeTime.value) return `上门时段需在营业时间（${openTime.value}–${closeTime.value}）内`;
  if (nf.checkin === today && nf.visitTime <= nowHHMM()) return '今日上门时段已过，请选择其他开始日期或更晚时段';
  return '';
});
let roomSeq = 0;

async function loadRooms() {
  const seq = ++roomSeq;
  if (!datesValid.value) { rooms.value = []; return; }
  roomsLoading.value = true;
  try {
    const q = new URLSearchParams({ checkin_date: nf.checkin, expected_checkout_date: nf.checkout });
    const r = await get('/api/pwa/room-availability?' + q.toString());
    if (seq !== roomSeq) return;
    rooms.value = r;
    if (nf.roomTypeId && !r.some((x: any) => x.id === nf.roomTypeId && x.available_cages > 0)) nf.roomTypeId = null;
  } catch (e) {
    if (seq === roomSeq) { rooms.value = []; toastError(e); }
  } finally {
    if (seq === roomSeq) roomsLoading.value = false;
  }
}
watch(() => [nf.checkin, nf.checkout], () => {
  nf.roomTypeId = null;
  if (nf.type === 'store') loadRooms();
});
watch(() => nf.type, (t) => {
  if (t === 'store') loadRooms();
  else { rooms.value = []; nf.roomTypeId = null; }
});

function selectRoom(r: any) {
  if (r.available_cages <= 0) return toast('该房型在所选日期已订满', 'error');
  nf.roomTypeId = r.id;
}

const nfStoreValid = computed(() => !!nf.petId && !!nf.roomTypeId && datesValid.value && rooms.value.some((r: any) => r.id === nf.roomTypeId && r.available_cages > 0));
const nfHomeValid = computed(
  () => !!nf.petId && homeDatesValid.value && !!nf.visitTime && !nfHomeTimeError.value && !!nf.addressId
);
const nfValid = computed(() => (nf.type === 'home' ? nfHomeValid.value : nfStoreValid.value));

async function openNew() {
  nf.type = 'store';
  nf.petId = pets.value[0]?.id ?? null;
  nf.checkin = todayStr();
  nf.checkout = addDaysStr(todayStr(), 1);
  nf.roomTypeId = null;
  nf.visitTime = '';
  nf.addressId = defaultAddressId.value;
  nf.belongings = '';
  nf.notes = '';
  rooms.value = [];
  newOpen.value = true;
  if (pets.value.length === 0) {
    try { pets.value = await get('/api/pwa/pets'); nf.petId = pets.value[0]?.id ?? null; } catch { /* ignore */ }
  }
  if (addresses.value.length === 0) await loadAddresses();
  if (nf.addressId === null) nf.addressId = defaultAddressId.value;
  await loadRooms();
}

function goAddPet() {
  newOpen.value = false;
  router.push('/');
}

async function submitNew() {
  if (!nfValid.value || submitting.value) return;
  let body: any;
  if (nf.type === 'home') {
    body = {
      boarding_type: 'home',
      pet_id: nf.petId,
      checkin_date: nf.checkin,
      expected_checkout_date: nf.checkout,
      visit_time: nf.visitTime,
      address_id: nf.addressId,
      belongings: nf.belongings || undefined,
      notes: nf.notes || undefined,
    };
  } else {
    body = {
      pet_id: nf.petId,
      room_type_id: nf.roomTypeId,
      checkin_date: nf.checkin,
      expected_checkout_date: nf.checkout,
      belongings: nf.belongings || undefined,
      notes: nf.notes || undefined,
    };
  }
  submitting.value = true;
  try {
    await post('/api/pwa/boardings', body);
    toast(nf.type === 'home' ? '上门寄养申请已提交，等待门店确认' : '寄养申请已提交，等待门店确认', 'info');
    newOpen.value = false;
    await load();
  } catch (e) {
    toastError(e);
  } finally {
    submitting.value = false;
  }
}

// ---------- 取消 ----------
async function cancelBoarding(b: any) {
  const ok = await confirmDialog(`确认取消 ${b.pet_name} 的寄养申请（${b.checkin_date} 至 ${b.expected_checkout_date}）？`, { danger: true, confirmText: '取消申请', cancelText: '再想想' });
  if (!ok) return;
  try {
    await post(`/api/pwa/boardings/${b.id}/cancel`, {});
    toast('寄养申请已取消');
    await load();
  } catch (e) {
    toastError(e);
  }
}

// ---------- 改期 ----------
const rsTarget = ref<any>(null);
const rsCheckin = ref('');
const rsCheckout = ref('');
const rsVisitTime = ref('');
const rsAddressId = ref<number | null>(null);
const rsAvail = ref<any>(null);
const rsLoading = ref(false);
const rsSubmitting = ref(false);
let rsSeq = 0;
const rsHome = computed(() => rsTarget.value?.boarding_type === 'home');
const rsDatesValid = computed(() => !!rsCheckin.value && !!rsCheckout.value && (rsHome.value ? rsCheckout.value >= rsCheckin.value : rsCheckout.value > rsCheckin.value));
const rsNights = computed(() => (rsDatesValid.value && rsCheckout.value > rsCheckin.value ? nightsBetween(rsCheckin.value, rsCheckout.value) : 0));
const rsVisitValid = computed(() => !!rsVisitTime.value && rsVisitTime.value >= openTime.value && rsVisitTime.value <= closeTime.value);
const rsCanSubmit = computed(() => {
  if (!rsDatesValid.value) return false;
  if (rsHome.value) return rsVisitValid.value && !!rsAddressId.value;
  return !!rsAvail.value && rsAvail.value.available_cages > 0;
});

function openReschedule(b: any) {
  rsTarget.value = b;
  rsCheckin.value = b.checkin_date;
  rsCheckout.value = b.expected_checkout_date;
  rsVisitTime.value = b.visit_time || '';
  rsAddressId.value = b.address_id || null;
  rsAvail.value = null;
  if (b.boarding_type === 'home') loadAddresses();
  else loadRsAvail();
}

async function loadRsAvail() {
  const t = rsTarget.value;
  if (!t || t.boarding_type === 'home') { rsAvail.value = null; return; }
  const seq = ++rsSeq;
  if (!rsDatesValid.value) { rsAvail.value = null; return; }
  rsLoading.value = true;
  try {
    const q = new URLSearchParams({ checkin_date: rsCheckin.value, expected_checkout_date: rsCheckout.value, exclude_boarding_id: String(t.id) });
    const list = await get('/api/pwa/room-availability?' + q.toString());
    if (seq !== rsSeq) return;
    const hit = (list || []).find((r: any) => r.id === t.room_type_id);
    rsAvail.value = hit || { available_cages: 0 };
  } catch (e) {
    if (seq === rsSeq) { rsAvail.value = null; toastError(e); }
  } finally {
    if (seq === rsSeq) rsLoading.value = false;
  }
}
watch([rsCheckin, rsCheckout], () => {
  if (!rsHome.value) loadRsAvail();
});

async function submitReschedule() {
  const t = rsTarget.value;
  if (!t || !rsCanSubmit.value || rsSubmitting.value) return;
  const isHome = t.boarding_type === 'home';
  if (isHome) {
    if (!rsVisitTime.value) return toast('请选择每日上门时段', 'error');
    if (!rsVisitValid.value) return toast(`上门时段需在营业时间（${openTime.value}–${closeTime.value}）内`, 'error');
    if (!rsAddressId.value) return toast('请选择上门地址', 'error');
  }
  rsSubmitting.value = true;
  try {
    if (isHome) {
      await post(`/api/pwa/boardings/${t.id}/reschedule`, {
        checkin_date: rsCheckin.value,
        expected_checkout_date: rsCheckout.value,
        visit_time: rsVisitTime.value,
        address_id: rsAddressId.value,
      });
    } else {
      await post(`/api/pwa/boardings/${t.id}/reschedule`, { checkin_date: rsCheckin.value, expected_checkout_date: rsCheckout.value });
    }
    toast('改期申请已提交，等待门店确认', 'info');
    rsTarget.value = null;
    await load();
  } catch (e) {
    toastError(e);
  } finally {
    rsSubmitting.value = false;
  }
}

onMounted(async () => {
  await load();
  loadAddresses();
  try {
    pets.value = await get('/api/pwa/pets');
  } catch { /* ignore */ }
  if (route.query.new === '1') openNew();
});
</script>
