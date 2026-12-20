<template>
  <div class="page">
    <div class="page-head">
      <div>
        <router-link to="/customers" class="small" style="display: inline-flex; align-items: center; gap: 2px"><Icon name="back" :size="14" /> 返回客户列表</router-link>
        <div class="page-title mt4">{{ c?.name || '客户档案' }} <span v-if="c && c.status !== 'merged'" class="num muted" style="font-size: 15px; font-weight: 400">{{ c.phone }}</span></div>
        <div v-if="c && c.status === 'merged'" class="mt4">
          <span class="badge badge-danger">已合并</span>
          <span class="small muted" style="margin-left: 6px">该档案已并入
            <router-link v-if="c.merged_into" :to="`/customers/${c.merged_into.id}`" class="bold">#{{ c.merged_into.id }} {{ c.merged_into.name }}</router-link>
            <template v-else>其他档案</template>
            （{{ c.merged_at ? shortTime(c.merged_at) : '' }}），原手机号已释放，不可再修改或合并。
          </span>
        </div>
        <div v-else-if="c" class="page-sub">建档 {{ (c.created_at || '').slice(0, 10) }}<template v-if="c.wechat"> · 微信 {{ c.wechat }}</template><template v-if="c.notes"> · 备注：{{ c.notes }}</template></div>
      </div>
      <div v-if="c && c.status !== 'merged'" class="row gap8">
        <button v-if="canMerge" class="btn btn-sm btn-danger-ghost" @click="openMerge"><Icon name="merge" :size="14" /> 合并客户档案</button>
        <button class="btn btn-sm" @click="openEdit"><Icon name="edit" :size="14" /> 编辑资料</button>
        <router-link class="btn btn-sm btn-soft" :to="{ path: '/memberships', query: { customer_id: c.id } }"><Icon name="card" :size="14" /> 开卡 / 续费 / 升级</router-link>
      </div>
    </div>

    <Skeleton v-if="!c" type="detail" />
    <template v-else>
      <!-- 概览 -->
      <div class="grid-4 mb16">
        <div class="stat-card">
          <div class="stat-label">积分余额（全客户通用）</div>
          <div class="stat-value" :class="c.points_balance < 0 ? 'text-danger' : ''">{{ c.points_balance }}</div>
          <div class="stat-sub">积分允许为负（退单扣回时可能出现）</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">宠物</div>
          <div class="stat-value">{{ pets.length }}</div>
          <div class="stat-sub">{{ pets.map((p) => p.name).join('、') || '暂无宠物' }}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">有效会员卡</div>
          <div class="stat-value">{{ activeMembershipCount }}</div>
          <div class="stat-sub">共 {{ c.memberships.length }} 张历史会员卡</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">客户 App 账号</div>
          <div class="stat-value" style="font-size: 20px">
            <span class="badge badge-lg" :class="c.app_enabled ? 'badge-ok' : 'badge-muted'">{{ c.app_enabled ? '已开通' : '未开通' }}</span>
          </div>
          <div class="stat-sub">{{ c.app_last_login_at ? '最近登录 ' + shortTime(c.app_last_login_at) : '尚未登录过' }}</div>
        </div>
      </div>

      <!-- 客户 App 账号 -->
      <div class="card card-pad mb16">
        <div class="between">
          <div>
            <h2 class="mb4">客户 App（PWA）账号</h2>
            <p class="sm muted">
              <template v-if="c.app_enabled">客户可使用手机号 <span class="num">{{ c.phone }}</span> + 密码登录客户 App，在线预约、查看寄养记录、开卡续费与积分兑换。</template>
              <template v-else>开通后客户可使用手机号 + 密码登录客户 App；重置密码会立即让已登录的设备下线。</template>
              <template v-if="c.must_change_password"> <span class="text-warning">客户首次登录需修改初始密码。</span></template>
            </p>
          </div>
          <div class="row gap8">
            <template v-if="!c.app_enabled">
              <button class="btn btn-primary btn-sm" @click="appAction('enable')">开通账号</button>
              <button v-if="c.has_app_password" class="btn btn-sm" @click="appAction('reset_password')">重置密码</button>
            </template>
            <template v-else>
              <button class="btn btn-sm" @click="openSetPw">设置新密码</button>
              <button class="btn btn-sm" @click="appAction('reset_password')">重置密码</button>
              <button class="btn btn-danger-ghost btn-sm" @click="appAction('disable')">停用</button>
            </template>
          </div>
        </div>
        <div v-if="generatedPw" class="mt12" style="background: var(--ok-soft); border-radius: 10px; padding: 12px 14px">
          <div class="sm bold" style="color: var(--ok-ink)">初始密码已生成（仅本次显示，请及时告知客户）</div>
          <div class="row gap12 mt4">
            <span class="num bold" style="font-size: 22px; letter-spacing: 0.08em">{{ generatedPw }}</span>
            <button class="btn btn-sm" @click="copyText(generatedPw)">复制密码</button>
            <span class="small muted">登录账号：{{ c.phone }}</span>
          </div>
        </div>
      </div>

      <div class="grid-2 mb16" style="align-items: start">
        <!-- 宠物 -->
        <div class="card card-pad">
          <div class="card-title-row">
            <h2>宠物档案 <span class="small muted" style="font-weight: 400">{{ pets.length }} 只</span></h2>
            <button class="btn btn-primary btn-sm" @click="openPetForm()"><Icon name="plus" :size="14" /> 添加宠物</button>
          </div>
          <div v-if="pets.length === 0" class="empty">还没有宠物，点击「添加宠物」登记</div>
          <div v-for="p in pets" :key="p.id" class="card card-pad mb12" style="box-shadow: none">
            <div class="between">
              <div class="row gap8">
                <div class="avatar" style="background: var(--accent-soft); color: var(--accent-ink)">{{ p.name.slice(0, 1) }}</div>
                <div>
                  <div class="bold">{{ p.name }}
                    <span class="small muted" style="font-weight: 400">{{ SPECIES_LABELS[p.species] || '' }} {{ p.breed || '' }}</span>
                  </div>
                  <div class="small muted">
                    {{ GENDER_LABELS[p.gender] || '性别未登记' }}
                    <template v-if="p.birthday"> · 生日 {{ p.birthday }}</template>
                    <template v-if="p.weight_kg !== null && p.weight_kg !== undefined"> · {{ p.weight_kg }}kg</template>
                    <template v-if="p.color"> · {{ p.color }}</template>
                    <template v-if="p.neutered !== null && p.neutered !== undefined"> · {{ p.neutered ? '已绝育' : '未绝育' }}</template>
                    <template v-if="p.default_groomer"> · 默认美容师 {{ p.default_groomer.name }}</template>
                  </div>
                  <div v-if="p.notes" class="small muted">备注：{{ p.notes }}</div>
                </div>
              </div>
              <div class="row gap4 nowrap">
                <button class="btn btn-ghost btn-sm" @click="openPetForm(p)">编辑</button>
                <button class="btn btn-danger-ghost btn-sm" @click="deletePet(p)">删除</button>
              </div>
            </div>
            <!-- 疫苗记录 -->
            <div class="dashed"></div>
            <div class="between mb4">
              <span class="small bold muted">疫苗 / 驱虫记录</span>
              <button class="btn btn-ghost btn-xs" @click="openVaccineForm(p)"><Icon name="plus" :size="12" /> 添加记录</button>
            </div>
            <div v-if="(petDetails[p.id]?.vaccines || []).length === 0" class="small muted">暂无记录</div>
            <div v-for="v in petDetails[p.id]?.vaccines || []" :key="v.id" class="list-row" style="padding: 6px 0">
              <div>
                <span class="sm bold">{{ v.name }}</span>
                <span class="pill-tag" style="margin-left: 4px">{{ VACCINE_TYPE_LABELS[v.type] || v.type }}</span>
                <div class="small muted">接种 {{ v.record_date }}<template v-if="v.next_due_date"> · 下次到期 <span :class="dueClass(v.next_due_date)">{{ v.next_due_date }}</span></template><template v-if="v.notes"> · {{ v.notes }}</template></div>
              </div>
              <div class="row gap4 nowrap">
                <button class="btn btn-ghost btn-xs" @click="openVaccineForm(p, v)">编辑</button>
                <button class="btn btn-danger-ghost btn-xs" @click="deleteVaccine(v)">删除</button>
              </div>
            </div>
          </div>
        </div>

        <div class="col gap16">
          <!-- 会员卡 -->
          <div class="card card-pad">
            <div class="card-title-row">
              <h2>会员卡</h2>
              <router-link class="btn btn-ghost btn-sm" :to="{ path: '/memberships', query: { customer_id: c.id } }">管理会员卡</router-link>
            </div>
            <div v-if="c.memberships.length === 0" class="empty">暂无会员卡</div>
            <div v-else class="grid-2" style="gap: 10px">
              <div v-for="m in c.memberships" :key="m.id">
                <MemberCard
                  :plan-name="m.plan_name"
                  :level="m.plan_level"
                  :pet-name="m.pet_name"
                  :member-no="m.member_no"
                  :weekday-bp="m.weekday_discount_bp"
                  :holiday-bp="m.holiday_discount_bp"
                  :expires-at="m.expires_at"
                  :state="membershipState(m)"
                />
              </div>
            </div>
            <div class="hint mt8">会员卡绑定在宠物身上（一宠一会员）；同一主人名下同档卡的第 2、4… 张可享开卡折扣。</div>
          </div>

          <!-- 积分流水 -->
          <div class="card card-pad">
            <div class="card-title-row">
              <h2>积分流水 <span class="small muted" style="font-weight: 400">余额 {{ c.points_balance }}</span></h2>
            </div>
            <div v-if="ledger.length === 0" class="empty">暂无积分记录</div>
            <div v-for="l in ledger" :key="l.id" class="list-row">
              <div>
                <div class="sm"><span class="pill-tag">{{ SOURCE_TYPE_LABELS[l.type] || l.type }}</span> {{ l.note }}</div>
                <div class="small muted num">{{ l.created_at }} · 变动后余额 {{ l.balance_after }}</div>
              </div>
              <span class="num bold" :class="l.delta >= 0 ? 'text-ok' : 'text-danger'">{{ l.delta >= 0 ? '+' : '' }}{{ l.delta }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 地址簿 -->
      <div class="card card-pad mb16">
        <div class="card-title-row">
          <h2>地址簿 <span class="small muted" style="font-weight: 400">上门取送 / 上门寄养 / 商品配送使用</span></h2>
          <button class="btn btn-primary btn-sm" @click="openAddressForm()"><Icon name="plus" :size="14" /> 新增地址</button>
        </div>
        <div v-if="addresses.length === 0" class="empty">还没有地址，点击「新增地址」登记上门地址</div>
        <div v-for="a in addresses" :key="a.id" class="list-row">
          <div>
            <div class="sm">
              <span class="bold">{{ a.contact_name }}</span>
              <span class="num muted" style="margin-left: 4px">{{ a.contact_phone }}</span>
              <span v-if="a.is_default" class="badge badge-ok" style="margin-left: 6px">默认</span>
            </div>
            <div class="sm">{{ a.address }}</div>
            <div v-if="a.note" class="small muted">备注：{{ a.note }}</div>
          </div>
          <div class="row gap4 nowrap">
            <button v-if="!a.is_default" class="btn btn-soft btn-xs" @click="setDefaultAddress(a)">设为默认</button>
            <button class="btn btn-ghost btn-sm" @click="openAddressForm(a)">编辑</button>
            <button class="btn btn-danger-ghost btn-sm" @click="deleteAddress(a)">删除</button>
          </div>
        </div>
      </div>

      <!-- 最近订单 -->
      <div class="card card-pad">
        <div class="card-title-row">
          <h2>最近订单</h2>
          <router-link class="btn btn-ghost btn-sm" to="/pos">去收银台</router-link>
        </div>
        <div v-if="c.recent_orders.length === 0" class="empty">暂无消费记录</div>
        <div v-else class="table-wrap">
          <table class="tbl">
            <thead><tr><th>订单号</th><th>时间</th><th>来源</th><th class="right">实收</th><th>状态</th><th></th></tr></thead>
            <tbody>
              <tr v-for="o in c.recent_orders" :key="o.id">
                <td class="num">{{ o.order_no }}</td>
                <td class="num">{{ shortTime(o.created_at) }}</td>
                <td>{{ SOURCE_LABELS[o.source] || o.source }}</td>
                <td class="right num bold">{{ yuan(o.total_cents) }}</td>
                <td><span class="badge" :class="o.status === 'paid' ? 'badge-ok' : 'badge-muted'">{{ ORDER_STATUS_LABELS[o.status] || o.status }}</span></td>
                <td class="right"><button class="btn btn-soft btn-xs" @click="historyOrderId = o.id">查看小票 / 详情</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- 编辑客户 -->
    <Modal v-if="editOpen" title="编辑客户资料" size="sm" @close="editOpen = false">
      <div class="col gap12">
        <div class="field"><label>姓名 <span class="req">*</span></label><input v-model.trim="editForm.name" class="input" maxlength="40" /></div>
        <div class="field"><label>手机号 <span class="req">*</span></label><input v-model.trim="editForm.phone" class="input" inputmode="tel" maxlength="11" /></div>
        <div class="field"><label>微信号</label><input v-model.trim="editForm.wechat" class="input" maxlength="60" /></div>
        <div class="field"><label>备注</label><textarea v-model.trim="editForm.notes" class="textarea" maxlength="500" /></div>
      </div>
      <template #foot>
        <button class="btn" @click="editOpen = false">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitEdit">保存</button>
      </template>
    </Modal>

    <!-- 设置密码 -->
    <Modal v-if="setPwOpen" title="为客户设置新密码" size="sm" @close="setPwOpen = false">
      <div class="field">
        <label>新密码 <span class="req">*</span></label>
        <input v-model="newPassword" class="input" type="text" autocomplete="off" placeholder="6~64 位，请告知客户" />
        <div class="hint">直接设置的密码不会要求客户首次登录修改；设置后已登录设备会被下线。</div>
      </div>
      <template #foot>
        <button class="btn" @click="setPwOpen = false">取消</button>
        <button class="btn btn-primary" @click="submitSetPw">保存密码</button>
      </template>
    </Modal>

    <!-- 宠物表单 -->
    <Modal v-if="petForm" :title="petForm.id ? '编辑宠物' : '添加宠物'" size="md" @close="petForm = null">
      <div class="form-grid">
        <div class="field"><label>名字 <span class="req">*</span></label><input v-model.trim="petForm.name" class="input" maxlength="40" placeholder="宠物名字" /></div>
        <div class="field">
          <label>类型</label>
          <select v-model="petForm.species" class="select">
            <option value="dog">狗狗</option><option value="cat">猫咪</option><option value="other">其他</option>
          </select>
        </div>
        <div class="field"><label>品种</label><input v-model.trim="petForm.breed" class="input" maxlength="60" placeholder="如 柯基 / 英短" /></div>
        <div class="field">
          <label>性别</label>
          <select v-model="petForm.gender" class="select">
            <option value="">未登记</option><option value="male">公</option><option value="female">母</option>
          </select>
        </div>
        <div class="field"><label>生日</label><input v-model="petForm.birthday" class="input" type="date" /></div>
        <div class="field"><label>体重（kg）</label><input v-model="petForm.weight_kg" class="input" inputmode="decimal" placeholder="选填" /></div>
        <div class="field"><label>毛色</label><input v-model.trim="petForm.color" class="input" maxlength="40" placeholder="选填" /></div>
        <div class="field">
          <label>绝育情况</label>
          <select v-model="petForm.neutered" class="select">
            <option value="">未登记</option><option value="yes">已绝育</option><option value="no">未绝育</option>
          </select>
        </div>
        <div class="field">
          <label>默认美容师</label>
          <select v-model="petForm.default_groomer_id" class="select">
            <option value="">不单独设置（沿用全局默认）</option>
            <option v-for="g in groomerOptions" :key="g.id" :value="String(g.id)">{{ g.name }}</option>
          </select>
          <div class="hint">该宠物预约时优先带出的美容师；员工停用后自动忽略</div>
        </div>
        <div class="field span2"><label>备注</label><textarea v-model.trim="petForm.notes" class="textarea" maxlength="500" placeholder="如性格、过敏史、洗护注意事项" /></div>
      </div>
      <template #foot>
        <button class="btn" @click="petForm = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitPet">保存</button>
      </template>
    </Modal>

    <!-- 疫苗表单 -->
    <Modal v-if="vaccineForm" :title="vaccineForm.id ? '编辑疫苗 / 驱虫记录' : `添加疫苗记录 · ${vaccineForm.petName}`" size="md" @close="vaccineForm = null">
      <div class="form-grid">
        <div class="field">
          <label>类型</label>
          <select v-model="vaccineForm.type" class="select">
            <option value="vaccine">疫苗</option><option value="rabies">狂犬疫苗</option><option value="deworm">驱虫</option><option value="other">其他</option>
          </select>
        </div>
        <div class="field"><label>名称 <span class="req">*</span></label><input v-model.trim="vaccineForm.name" class="input" maxlength="60" placeholder="如 四联疫苗 / 体内驱虫" /></div>
        <div class="field"><label>接种日期 <span class="req">*</span></label><input v-model="vaccineForm.record_date" class="input" type="date" /></div>
        <div class="field"><label>下次到期日期</label><input v-model="vaccineForm.next_due_date" class="input" type="date" /></div>
        <div class="field span2"><label>备注</label><input v-model.trim="vaccineForm.notes" class="input" maxlength="300" placeholder="选填" /></div>
      </div>
      <template #foot>
        <button class="btn" @click="vaccineForm = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitVaccine">保存</button>
      </template>
    </Modal>

    <OrderHistoryModal v-if="historyOrderId" :initial-order-id="historyOrderId" @close="historyOrderId = null" @refunded="load" />

    <!-- 地址表单 -->
    <Modal v-if="addressForm" :title="addressForm.id ? '编辑地址' : '新增地址'" size="sm" @close="addressForm = null">
      <div class="col gap12">
        <div class="field"><label>联系人 <span class="req">*</span></label><input v-model.trim="addressForm.contact_name" class="input" maxlength="30" /></div>
        <div class="field"><label>联系电话 <span class="req">*</span></label><input v-model.trim="addressForm.contact_phone" class="input" inputmode="tel" maxlength="20" /></div>
        <div class="field"><label>详细地址 <span class="req">*</span></label><textarea v-model.trim="addressForm.address" class="textarea" maxlength="200" placeholder="街道 / 小区 / 门牌号" /></div>
        <div class="field"><label>备注</label><input v-model.trim="addressForm.note" class="input" maxlength="100" placeholder="选填，如：放前台、电话联系" /></div>
        <label class="check"><input type="checkbox" v-model="addressForm.is_default" /><span>设为默认地址</span></label>
      </div>
      <template #foot>
        <button class="btn" @click="addressForm = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitAddress">保存</button>
      </template>
    </Modal>

    <!-- 合并客户档案（仅店长） -->
    <Modal v-if="mergeOpen" title="合并客户档案" size="md" @close="mergeOpen = false">
      <div class="col gap12">
        <div class="small muted">
          选择要被合并进来的<strong>旧档案</strong>，其宠物、会员卡、订单、预约、寄养、积分与消息将全部迁入当前主档案
          <strong>「{{ c?.name }}」</strong>；积分相加，旧档案标记为「已合并」并释放旧手机号。<span class="text-danger bold">合并后不可撤销。</span>
        </div>
        <div class="row gap8">
          <input v-model.trim="mergeQ" class="input grow" placeholder="输入姓名或手机号搜索旧档案" @keyup.enter="searchMerge" />
          <button class="btn btn-soft" :disabled="mergeSearching" @click="searchMerge"><Icon name="search" :size="14" /> 搜索</button>
        </div>
        <div v-if="mergeResults.length === 0 && mergeSearched" class="empty">没有找到可合并的客户档案</div>
        <div v-if="mergeResults.length > 0" class="col gap6" style="max-height: 260px; overflow: auto">
          <label v-for="m in mergeResults" :key="m.id" class="card card-pad" style="box-shadow: none; padding: 10px 12px; cursor: pointer" :style="mergeSource?.id === m.id ? 'border-color: var(--danger, #dc2626)' : ''">
            <div class="row gap8 nowrap">
              <input type="radio" name="mergeSource" :checked="mergeSource?.id === m.id" @change="mergeSource = m" />
              <div class="grow">
                <div class="bold">{{ m.name }} <span class="num muted small" style="font-weight: 400">{{ m.phone }}</span></div>
                <div class="small muted">积分 {{ m.points_balance }} · 宠物：{{ (m.pets || []).map((p: any) => p.name).join('、') || '无' }} · 建档 {{ (m.created_at || '').slice(0, 10) }}</div>
              </div>
            </div>
          </label>
        </div>
        <div v-if="mergeSource" class="small" style="background: var(--warn-soft, #fff7ed); border-radius: 10px; padding: 10px 12px">
          将把旧档案 <strong>{{ mergeSource.name }}（{{ mergeSource.phone }}，积分 {{ mergeSource.points_balance }}）</strong> 合并到当前档案 <strong>{{ c?.name }}</strong>。
        </div>
      </div>
      <template #foot>
        <button class="btn" @click="mergeOpen = false">取消</button>
        <button class="btn btn-danger" :disabled="!mergeSource || merging" @click="submitMerge">合并到当前档案</button>
      </template>
    </Modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { get, post, put, del } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { yuan, shortTime, todayStr, addDaysStr, SPECIES_LABELS, GENDER_LABELS, VACCINE_TYPE_LABELS, SOURCE_LABELS, ORDER_STATUS_LABELS, SOURCE_TYPE_LABELS, parseYuan } from '../utils/format';
import Modal from '../components/Modal.vue';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';
import MemberCard from '../components/MemberCard.vue';
import OrderHistoryModal from '../components/OrderHistoryModal.vue';

const route = useRoute();
const id = computed(() => Number(route.params.id));

const c = ref<any>(null);
const petDetails = ref<Record<number, any>>({});
const ledger = ref<any[]>([]);
const saving = ref(false);
const historyOrderId = ref<number | null>(null);
const canMerge = computed(() => store.user?.role === 'owner');
const groomerOptions = ref<any[]>([]);

const pets = computed(() => c.value?.pets || []);
const activeMembershipCount = computed(() => (c.value?.memberships || []).filter((m: any) => membershipState(m) === 'active').length);

function membershipState(m: any) {
  if (m.status !== 'active') return m.status;
  if (m.expires_at && m.expires_at < todayStr()) return 'expired';
  return 'active';
}

function dueClass(date: string) {
  const limit = addDaysStr(todayStr(), 30);
  if (date < todayStr()) return 'text-danger bold';
  if (date <= limit) return 'text-warning bold';
  return '';
}

async function load() {
  try {
    const r = await get(`/api/customers/${id.value}`);
    c.value = r;
    const details: Record<number, any> = {};
    for (const p of r.pets) {
      try {
        details[p.id] = await get(`/api/pets/${p.id}`);
      } catch { /* ignore */ }
    }
    petDetails.value = details;
    const pl = await get(`/api/customers/${id.value}/points`, { limit: 30 });
    ledger.value = pl.items;
    await loadAddresses();
    if (groomerOptions.value.length === 0) {
      try {
        groomerOptions.value = await get('/api/groomers');
      } catch { /* ignore */ }
    }
  } catch (e) {
    toastError(e);
  }
}

// ---------- 编辑客户 ----------
const editOpen = ref(false);
const editForm = reactive({ name: '', phone: '', wechat: '', notes: '' });
function openEdit() {
  editForm.name = c.value.name;
  editForm.phone = c.value.phone;
  editForm.wechat = c.value.wechat || '';
  editForm.notes = c.value.notes || '';
  editOpen.value = true;
}
async function submitEdit() {
  if (!editForm.name) return toast('请输入姓名', 'error');
  if (!/^1\d{10}$/.test(editForm.phone)) return toast('请输入正确的 11 位手机号', 'error');
  saving.value = true;
  try {
    await put(`/api/customers/${id.value}`, { name: editForm.name, phone: editForm.phone, wechat: editForm.wechat, notes: editForm.notes });
    toast('资料已保存');
    editOpen.value = false;
    await load();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

// ---------- App 账号 ----------
const generatedPw = ref('');
const setPwOpen = ref(false);
const newPassword = ref('');

async function appAction(action: string) {
  if (action === 'disable') {
    const ok = await confirmDialog('确认停用该客户的 App 账号？停用后客户将无法登录，已登录设备会被下线；重新启用即可恢复。', { danger: true, confirmText: '停用账号' });
    if (!ok) return;
  }
  if (action === 'reset_password') {
    const ok = await confirmDialog('确认重置客户 App 登录密码？重置后会生成一个新的随机密码，并让已登录设备下线。', { confirmText: '重置密码' });
    if (!ok) return;
  }
  try {
    const r = await post(`/api/customers/${id.value}/app-account`, { action });
    if (r.generated_password) {
      generatedPw.value = r.generated_password;
      toast('密码已生成');
    } else {
      toast(action === 'disable' ? '已停用客户 App 账号' : '已开通客户 App 账号');
    }
    await load();
  } catch (e) {
    toastError(e);
  }
}

function openSetPw() {
  newPassword.value = '';
  setPwOpen.value = true;
}
async function submitSetPw() {
  if (newPassword.value.length < 6) return toast('密码至少 6 位', 'error');
  try {
    await post(`/api/customers/${id.value}/app-password`, { password: newPassword.value });
    toast('密码已设置，请告知客户');
    setPwOpen.value = false;
    await load();
  } catch (e) {
    toastError(e);
  }
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制');
  } catch {
    toast('复制失败，请手动记录', 'error');
  }
}

// ---------- 宠物 ----------
const petForm = ref<any>(null);
function openPetForm(p?: any) {
  petForm.value = p
    ? {
        id: p.id,
        name: p.name,
        species: p.species,
        breed: p.breed || '',
        gender: p.gender || '',
        birthday: p.birthday || '',
        weight_kg: p.weight_kg ?? '',
        color: p.color || '',
        // 接口返回的 pets 为数据库原始行，neutered 是 1/0，需要同时兼容布尔值
        neutered: p.neutered === true || p.neutered === 1 ? 'yes' : p.neutered === false || p.neutered === 0 ? 'no' : '',
        default_groomer_id: p.default_groomer_id ? String(p.default_groomer_id) : '',
        notes: p.notes || '',
      }
    : { id: null, name: '', species: 'dog', breed: '', gender: '', birthday: '', weight_kg: '', color: '', neutered: '', default_groomer_id: '', notes: '' };
}

async function submitPet() {
  const f = petForm.value;
  if (!f.name) return toast('请输入宠物名字', 'error');
  const body: any = {
    name: f.name,
    species: f.species,
    breed: f.breed || undefined,
    gender: f.gender || undefined,
    birthday: f.birthday || undefined,
    weight_kg: f.weight_kg === '' ? undefined : Number(f.weight_kg),
    color: f.color || undefined,
    neutered: f.neutered === '' ? undefined : f.neutered === 'yes',
    default_groomer_id: f.default_groomer_id === '' ? null : Number(f.default_groomer_id),
    notes: f.notes || undefined,
  };
  if (f.weight_kg !== '' && !Number.isFinite(Number(f.weight_kg))) return toast('体重格式不正确', 'error');
  saving.value = true;
  try {
    if (f.id) await put(`/api/pets/${f.id}`, body);
    else await post(`/api/customers/${id.value}/pets`, body);
    toast('宠物档案已保存');
    petForm.value = null;
    await load();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function deletePet(p: any) {
  const ok = await confirmDialog(`确认删除宠物「${p.name}」的档案？已有会员、预约、寄养或消费记录的宠物不能删除。`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/pets/${p.id}`);
    toast('宠物已删除');
    await load();
  } catch (e) {
    toastError(e);
  }
}

// ---------- 疫苗 ----------
const vaccineForm = ref<any>(null);
function openVaccineForm(p: any, v?: any) {
  vaccineForm.value = v
    ? { id: v.id, petId: p.id, petName: p.name, type: v.type, name: v.name, record_date: v.record_date, next_due_date: v.next_due_date || '', notes: v.notes || '' }
    : { id: null, petId: p.id, petName: p.name, type: 'vaccine', name: '', record_date: todayStr(), next_due_date: '', notes: '' };
}
async function submitVaccine() {
  const f = vaccineForm.value;
  if (!f.name) return toast('请输入名称', 'error');
  if (!f.record_date) return toast('请选择接种日期', 'error');
  saving.value = true;
  try {
    const body = { type: f.type, name: f.name, record_date: f.record_date, next_due_date: f.next_due_date || undefined, notes: f.notes || undefined };
    if (f.id) await put(`/api/vaccines/${f.id}`, body);
    else await post(`/api/pets/${f.petId}/vaccines`, body);
    toast('记录已保存');
    vaccineForm.value = null;
    await load();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}
async function deleteVaccine(v: any) {
  const ok = await confirmDialog('确认删除这条疫苗 / 驱虫记录？', { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/vaccines/${v.id}`);
    toast('已删除');
    await load();
  } catch (e) {
    toastError(e);
  }
}

// ---------- 地址簿 ----------
const addresses = ref<any[]>([]);
const addressForm = ref<any>(null);

async function loadAddresses() {
  try {
    addresses.value = await get(`/api/customers/${id.value}/addresses`);
  } catch {
    addresses.value = [];
  }
}

function openAddressForm(a?: any) {
  addressForm.value = a
    ? { id: a.id, contact_name: a.contact_name || '', contact_phone: a.contact_phone || '', address: a.address || '', note: a.note || '', is_default: !!a.is_default }
    : { id: null, contact_name: c.value?.name || '', contact_phone: c.value?.phone || '', address: '', note: '', is_default: addresses.value.length === 0 };
}

async function submitAddress() {
  const f = addressForm.value;
  if (!f) return;
  if (!f.contact_name) return toast('请输入联系人', 'error');
  if (!f.contact_phone) return toast('请输入联系电话', 'error');
  if (!f.address) return toast('请输入详细地址', 'error');
  const body = {
    contact_name: f.contact_name,
    contact_phone: f.contact_phone,
    address: f.address,
    note: f.note || '',
    is_default: !!f.is_default,
  };
  saving.value = true;
  try {
    if (f.id) await put(`/api/addresses/${f.id}`, body);
    else await post(`/api/customers/${id.value}/addresses`, body);
    toast('地址已保存');
    addressForm.value = null;
    await loadAddresses();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function setDefaultAddress(a: any) {
  try {
    await put(`/api/addresses/${a.id}`, { is_default: true });
    toast('已设为默认地址');
    await loadAddresses();
  } catch (e) {
    toastError(e);
  }
}

async function deleteAddress(a: any) {
  const ok = await confirmDialog(`确认删除地址「${a.address}」？`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/addresses/${a.id}`);
    toast('地址已删除');
    await loadAddresses();
  } catch (e) {
    toastError(e);
  }
}

// ---------- 合并客户档案（仅店长） ----------
const mergeOpen = ref(false);
const mergeQ = ref('');
const mergeResults = ref<any[]>([]);
const mergeSource = ref<any>(null);
const mergeSearching = ref(false);
const mergeSearched = ref(false);
const merging = ref(false);
function openMerge() {
  mergeQ.value = '';
  mergeResults.value = [];
  mergeSource.value = null;
  mergeSearched.value = false;
  mergeOpen.value = true;
}
async function searchMerge() {
  mergeSearching.value = true;
  try {
    const rows = await get('/api/customers/search', { q: mergeQ.value });
    mergeResults.value = (rows || []).filter((x: any) => x.id !== c.value.id && x.status !== 'merged');
    mergeSearched.value = true;
    mergeSource.value = null;
  } catch (e) {
    toastError(e);
  } finally {
    mergeSearching.value = false;
  }
}
async function submitMerge() {
  const s = mergeSource.value;
  if (!s) return;
  const ok = await confirmDialog(
    `确认将旧档案「${s.name}（${s.phone}）」合并到当前主档案「${c.value.name}（${c.value.phone}）」？合并后宠物、会员卡、订单、预约、寄养、积分将全部迁入主档案，旧档案标记为已合并并释放手机号，且不可撤销。`,
    { title: '确认合并客户档案', danger: true, confirmText: '确认合并' }
  );
  if (!ok) return;
  merging.value = true;
  try {
    const r = await post(`/api/customers/${id.value}/merge`, { source_id: s.id });
    toast(`合并成功：迁入 ${r.moved?.pets ?? 0} 只宠物，积分 +${r.points_added ?? 0}`);
    mergeOpen.value = false;
    await load();
  } catch (e) {
    toastError(e);
  } finally {
    merging.value = false;
  }
}

onMounted(load);
</script>
