<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">寄养管理</div>
        <div class="page-sub">笼位占用规则：已确认占用 [入住日, 预计退房日)；在住期间持续占用直到退房。每日计费，会员折扣按每天性质（工作日/节假日）分别计算。</div>
      </div>
      <div class="row gap8">
        <button class="btn btn-ghost btn-sm" @click="loadAll"><Icon name="refresh" :size="15" /> 刷新</button>
        <button v-if="canWrite" class="btn btn-primary" @click="openCreate"><Icon name="plus" :size="15" /> 新建寄养</button>
      </div>
    </div>

    <div class="tabs">
      <button v-for="t in visibleTabs" :key="t.key" class="tab" :class="{ active: tab === t.key }" @click="switchTab(t.key)">
        {{ t.label }}<span v-if="t.count !== undefined" class="cnt">{{ t.count }}</span>
      </button>
    </div>

    <!-- ============ 列表类 tabs ============ -->
    <template v-if="['pending', 'confirmed', 'in_house', 'in_service', 'completed', 'history'].includes(tab)">
      <div class="row gap8 mb12">
        <div class="input-group" style="max-width: 320px">
          <input v-model.trim="q" class="input input-sm" placeholder="单号 / 客户 / 手机号 / 宠物名" />
          <span class="addon"><Icon name="search" :size="14" /></span>
        </div>
        <select v-model="typeFilter" class="select select-sm" style="width: 130px">
          <option value="">全部类型</option>
          <option value="store">到店寄养</option>
          <option value="home">上门寄养</option>
        </select>
        <span class="small muted">共 {{ filteredList.length }} 条</span>
      </div>
      <Skeleton v-if="loading" type="list" :rows="5" />
      <div v-else-if="filteredList.length === 0" class="card card-pad empty">
        <div class="big-ico">🏠</div>
        没有符合条件的寄养单
      </div>
      <div v-else class="col gap10">
        <div v-for="b in filteredList" :key="b.id" class="card card-pad" style="padding: 14px 16px">
          <div class="between" style="align-items: flex-start">
            <div class="grow">
              <div class="row gap6 mb4">
                <span class="bold" style="font-size: 15px">{{ b.pet_name }}</span>
                <span class="small muted">{{ SPECIES_LABELS[b.pet_species] || '' }} {{ b.pet_breed || '' }} · {{ b.customer_name }} <span class="num">{{ b.customer_phone }}</span></span>
                <span class="badge" :class="b.boarding_type === 'home' ? 'badge-accent' : 'badge-soft'">{{ BOARDING_TYPE_LABELS[b.boarding_type || 'store'] }}</span>
                <span class="badge" :class="statusBadge(b.status)">{{ b.status_label }}</span>
                <span v-if="b.status === 'in_house' && b.overdue_days > 0" class="badge badge-danger">已超期 {{ b.overdue_days }} 天</span>
                <span v-if="['in_house', 'in_service'].includes(b.status) && !b.today_care_logged" class="badge badge-warn">今日未记录护理</span>
                <span v-if="['in_house', 'in_service'].includes(b.status) && b.today_care_logged" class="badge badge-ok">今日已护理</span>
              </div>
              <div class="sm muted">
                <template v-if="b.boarding_type === 'home'">
                  <span class="num">{{ b.boarding_no }}</span> · {{ b.room_type_name || '上门寄养' }}
                  · 每日上门 <b>{{ b.visit_time || '—' }}</b>
                  · 地址 {{ b.address_text || '—' }}
                  <template v-if="b.errand_staff_name"> · 上门员工 <b>{{ b.errand_staff_name }}</b></template>
                </template>
                <template v-else>
                  <span class="num">{{ b.boarding_no }}</span> · {{ b.room_type_name }}
                  <span v-if="b.cage_code"> · 笼位 <b>{{ b.cage_code }}</b></span>
                  <span v-else class="text-warning"> · 未分配笼位</span>
                </template>
                · 入住 <span class="num">{{ b.checkin_date }}</span> → 预计退房 <span class="num">{{ b.expected_checkout_date }}</span>
                · 日价 <span class="num">{{ yuan(b.daily_rate_cents) }}</span>{{ b.discount_eligible ? '（参与会员折扣）' : '（不参与折扣）' }}
              </div>
              <div v-if="b.pickup_required || b.dropoff_required" class="sm muted mt4">
                <template v-if="b.pickup_required">上门接宠 {{ b.pickup_at }} · {{ b.pickup_address_text }} · {{ yuan(b.pickup_fee_cents) }}（{{ ERRAND_STATUS_LABELS[b.pickup_status] || b.pickup_status }}<template v-if="b.pickup_done_at"> · 完成于 {{ b.pickup_done_at }}</template>）</template>
                <template v-if="b.pickup_required && b.dropoff_required">；</template>
                <template v-if="b.dropoff_required">上门送宠 {{ b.dropoff_at }} · {{ b.dropoff_address_text }} · {{ yuan(b.dropoff_fee_cents) }}（{{ ERRAND_STATUS_LABELS[b.dropoff_status] || b.dropoff_status }}<template v-if="b.dropoff_done_at"> · 完成于 {{ b.dropoff_done_at }}</template>）</template>
                <template v-if="b.errand_staff_name"> · 上门员工：{{ b.errand_staff_name }}</template>
              </div>
              <div class="sm muted mt4">
                <span v-if="b.source === 'pwa'">客户线上申请</span><span v-else>门店登记</span>
                <template v-if="Number(b.deposit_cents) > 0"> · 押金 {{ yuan(b.deposit_cents) }}（{{ b.deposit_method }}）</template>
                <template v-if="['checked_out', 'completed'].includes(b.status)"> · 已结算<template v-if="Number(b.deposit_cents) > 0">：押金抵扣 {{ yuan(b.deposit_used_cents) }}，退还 {{ yuan(b.deposit_refunded_cents) }}</template><template v-if="b.order_no"> · 订单 {{ b.order_no }}（{{ yuan(b.order_total_cents) }}）</template></template>
                <template v-if="b.belongings"> · 随身物品：{{ b.belongings }}</template>
                <template v-if="b.notes"> · 备注：{{ b.notes }}</template>
                <template v-if="b.cancelled_reason"> · 取消原因：{{ b.cancelled_reason }}</template>
              </div>
            </div>
            <div class="row gap6 nowrap" style="align-self: center">
              <template v-if="b.status === 'pending'">
                <button v-if="canWrite" class="btn btn-primary btn-sm" @click="openConfirm(b)">{{ b.boarding_type === 'home' ? '确认上门寄养' : '确认并分配笼位' }}</button>
              </template>
              <template v-else-if="b.status === 'confirmed'">
                <button v-if="canWrite" class="btn btn-primary btn-sm" @click="openCheckin(b)">{{ b.boarding_type === 'home' ? '开始服务' : '办理入住' }}</button>
                <button v-if="canWrite && b.boarding_type !== 'home'" class="btn btn-sm" @click="openConfirm(b)">更换笼位</button>
              </template>
              <template v-else-if="['in_house', 'in_service'].includes(b.status)">
                <button class="btn btn-sm" @click="openLogs(b)">护理记录<template v-if="b.logs_count">（{{ b.logs_count }}）</template></button>
                <button v-if="canWrite" class="btn btn-accent btn-sm" @click="openSettle(b)">{{ b.boarding_type === 'home' ? '服务结算' : '退房结算' }}</button>
              </template>
              <button v-else-if="['checked_out', 'completed'].includes(b.status) && b.order_id" class="btn btn-sm" @click="historyOrderId = b.order_id">查看订单</button>
              <button class="btn btn-sm" @click="openDetail(b)">详情</button>
              <button v-if="canWrite && ['pending', 'confirmed'].includes(b.status)" class="btn btn-sm" @click="openEdit(b)">编辑 / 改期</button>
              <button v-if="canWrite && ['pending', 'confirmed'].includes(b.status)" class="btn btn-danger-ghost btn-sm" @click="cancelBoarding(b)">取消</button>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- ============ 笼位状态 ============ -->
    <template v-else-if="tab === 'cages'">
      <div class="row gap8 mb12">
        <span class="sm muted">查看日期</span>
        <input v-model="cageFrom" class="input input-sm" type="date" style="width: 140px" @change="loadCages" />
        <span class="sm muted">至</span>
        <input v-model="cageTo" class="input input-sm" type="date" style="width: 140px" @change="loadCages" />
        <div class="row gap8" style="margin-left: 8px">
          <span class="row gap4 sm"><span class="dot" style="background: var(--ok)"></span>空闲</span>
          <span class="row gap4 sm"><span class="dot" style="background: var(--accent-2)"></span>已预订</span>
          <span class="row gap4 sm"><span class="dot" style="background: var(--primary)"></span>在住</span>
          <span class="row gap4 sm"><span class="dot" style="background: #b3c3bc"></span>停用</span>
        </div>
      </div>
      <div v-if="cageGroups.length === 0" class="card card-pad empty">还没有配置房型和笼位</div>
      <div v-for="g in cageGroups" :key="g.room_type_id" class="card card-pad mb12">
        <div class="card-title-row">
          <h3>{{ g.room_type_name }} <span class="small muted" style="font-weight: 400">{{ yuan(g.daily_price_cents) }}/天 · {{ g.cages.length }} 个笼位</span></h3>
          <div class="row gap6">
            <span class="badge badge-ok">空闲 {{ g.counts.idle }}</span>
            <span class="badge badge-accent">已预订 {{ g.counts.reserved }}</span>
            <span class="badge badge-soft">在住 {{ g.counts.occupied }}</span>
            <span v-if="g.counts.disabled" class="badge badge-muted">停用 {{ g.counts.disabled }}</span>
          </div>
        </div>
        <div class="catalog-grid">
          <button
            v-for="c in g.cages"
            :key="c.id"
            type="button"
            class="cat-item"
            :class="{ disabled: c.status === 'disabled' }"
            :style="cageStyle(c)"
            @click="c.boarding && openLogsById(c.boarding.id)"
          >
            <div class="row between">
              <span class="ci-name">{{ c.code }}</span>
              <span class="badge" :class="cageBadge(c.status)">{{ c.status_label }}</span>
            </div>
            <template v-if="c.boarding">
              <div class="ci-meta mt4">{{ c.boarding.pet_name }} · {{ c.boarding.customer_name }}</div>
              <div class="ci-meta">{{ c.boarding.checkin_date }} → {{ c.boarding.expected_checkout_date }}</div>
            </template>
            <div v-else class="ci-meta mt4">{{ c.note || '可预订' }}</div>
          </button>
        </div>
      </div>
    </template>

    <!-- ============ 房型与笼位管理 ============ -->
    <template v-else-if="tab === 'manage'">
      <div class="grid-2" style="align-items: start">
        <div class="card card-pad">
          <div class="card-title-row">
            <h2>寄养房型</h2>
            <button class="btn btn-primary btn-sm" @click="openRoomForm()"><Icon name="plus" :size="14" /> 新增房型</button>
          </div>
          <div v-if="roomTypes.length === 0" class="empty">还没有房型</div>
          <div v-for="r in roomTypes" :key="r.id" class="list-row">
            <div>
              <div class="bold">{{ r.name }} <span class="badge" :class="r.active ? 'badge-ok' : 'badge-muted'">{{ r.active ? '启用' : '停用' }}</span></div>
              <div class="small muted">
                {{ yuan(r.daily_price_cents) }}/天 · {{ r.discount_eligible ? '参与会员折扣' : '不参与会员折扣' }} · {{ r.cage_count }} 个笼位
                <template v-if="r.description"> · {{ r.description }}</template>
              </div>
            </div>
            <div class="row gap4 nowrap">
              <button class="btn btn-ghost btn-sm" @click="openRoomForm(r)">编辑</button>
              <button class="btn btn-danger-ghost btn-sm" @click="deleteRoom(r)">删除</button>
            </div>
          </div>
        </div>
        <div class="card card-pad">
          <div class="card-title-row">
            <h2>笼位</h2>
            <button class="btn btn-primary btn-sm" @click="openCageForm()"><Icon name="plus" :size="14" /> 新增笼位</button>
          </div>
          <div v-if="cages.length === 0" class="empty">还没有笼位</div>
          <div v-for="c in cages" :key="c.id" class="list-row">
            <div>
              <div class="bold">{{ c.code }} <span class="pill-tag">{{ c.room_type_name }}</span> <span v-if="c.disabled" class="badge badge-muted">停用</span></div>
              <div class="small muted">{{ c.note || '—' }}</div>
            </div>
            <div class="row gap4 nowrap">
              <button class="btn btn-ghost btn-sm" @click="openCageForm(c)">编辑</button>
              <button class="btn btn-danger-ghost btn-sm" @click="deleteCage(c)">删除</button>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- ============ 新建寄养 ============ -->
    <Modal v-if="createOpen" title="新建寄养" size="lg" @close="createOpen = false">
      <div class="col gap12">
        <div v-if="!newB.customer" class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
          <div class="row gap8 mb8">
            <input v-model.trim="custQuery" class="input input-sm grow" placeholder="输入姓名或手机号搜索客户" @input="searchCustomers" />
            <button class="btn btn-sm btn-soft" @click="showNewCust = !showNewCust"><Icon name="plus" :size="14" /> 新客户</button>
          </div>
          <div v-if="showNewCust" class="row gap6 mb8">
            <input v-model.trim="newCust.name" class="input input-sm grow" placeholder="客户姓名" />
            <input v-model.trim="newCust.phone" class="input input-sm grow" placeholder="手机号" inputmode="tel" />
            <button class="btn btn-sm btn-primary" @click="createCustomer">保存</button>
          </div>
          <div class="row gap6">
            <button v-for="c in custResults" :key="c.id" type="button" class="chip" @click="pickCreateCustomer(c)">
              {{ c.name }} <span class="muted num">{{ c.phone }}</span>
            </button>
            <span v-if="custResults.length === 0" class="small muted">未找到客户，可新建客户档案</span>
          </div>
        </div>
        <div v-else class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
          <div class="between">
            <span class="sm">客户：<b>{{ newB.customer.name }}</b> <span class="num muted">{{ newB.customer.phone }}</span></span>
            <button class="btn btn-ghost btn-xs" @click="newB.customer = null">更换客户</button>
          </div>
        </div>

        <div class="seg">
          <button type="button" :class="{ active: newB.boarding_type === 'store' }" @click="setCreateType('store')">到店寄养</button>
          <button type="button" :class="{ active: newB.boarding_type === 'home' }" @click="setCreateType('home')">上门寄养</button>
        </div>

        <div class="form-grid-3">
          <div class="field">
            <label>寄养宠物 <span class="req">*</span></label>
            <select v-model="newB.pet_id" class="select" :disabled="!newB.customer">
              <option :value="null">请选择宠物</option>
              <option v-for="p in newB.customer?.pets || []" :key="p.id" :value="p.id">{{ p.name }}（{{ SPECIES_LABELS[p.species] || '' }} {{ p.breed || '' }}）</option>
            </select>
          </div>
          <div class="field">
            <label>{{ newB.boarding_type === 'home' ? '开始日期' : '入住日期' }} <span class="req">*</span></label>
            <input v-model="newB.checkin_date" class="input" type="date" @change="onDatesChange" />
          </div>
          <div class="field">
            <label>{{ newB.boarding_type === 'home' ? '结束日期' : '预计退房日期' }} <span class="req">*</span></label>
            <input v-model="newB.expected_checkout_date" class="input" type="date" @change="onDatesChange" />
            <div v-if="newB.boarding_type === 'home'" class="hint">上门寄养按天计费，结束日期可等于开始日期</div>
          </div>
        </div>

        <div v-if="newB.boarding_type === 'store'">
          <div class="label mb8">选择房型 <span class="req">*</span>（{{ newB.checkin_date }} 至 {{ newB.expected_checkout_date }}，可订数量实时计算）</div>
          <div v-if="roomAvail.length === 0" class="sm muted">暂无可选房型</div>
          <div class="catalog-grid">
            <button
              v-for="r in roomAvail"
              :key="r.id"
              type="button"
              class="cat-item"
              :class="{ disabled: r.available_cages === 0 }"
              :style="newB.room_type_id === r.id ? 'border-color: var(--primary); box-shadow: 0 0 0 3px rgba(22,122,109,.12)' : ''"
              :disabled="r.available_cages === 0"
              @click="selectRoomType(r.id)"
            >
              <div class="ci-name">{{ r.name }}</div>
              <div class="ci-meta">{{ r.discount_eligible ? '参与会员折扣' : '不参与折扣' }}</div>
              <div class="ci-price">{{ yuan(r.daily_price_cents) }}<span class="small muted" style="font-weight: 400">/天</span></div>
              <div class="ci-meta mt4">{{ r.available_cages > 0 ? `可订 ${r.available_cages} 间 · 共 ${r.days} 晚` : '该时段已订满' }}</div>
            </button>
          </div>

        <div v-if="newB.room_type_id" class="field">
          <label>指定笼位（选填）</label>
          <select v-model="newB.cage_id" class="select">
            <option :value="null">暂不指定（保存后为「待确认」，之后确认并分配笼位）</option>
            <option v-for="c in freeCagesForCreate" :key="c.id" :value="c.id">{{ c.code }}{{ c.note ? '（' + c.note + '）' : '' }}</option>
          </select>
          <div class="hint">指定笼位后寄养单直接为「已确认」状态。</div>
        </div>
        </div>

        <template v-else>
          <div class="form-grid">
            <div class="field">
              <label>每日上门时段 <span class="req">*</span></label>
              <input v-model="newB.visit_time" class="input" type="time" />
              <div class="hint">需在门店营业时间内，例如 10:00</div>
            </div>
            <div class="field">
              <label>上门寄养地址 <span class="req">*</span></label>
              <select v-model="newB.address_id" class="select">
                <option value="">请选择地址</option>
                <option v-for="ad in createAddresses" :key="ad.id" :value="ad.id">{{ ad.contact_name }} {{ ad.contact_phone }} · {{ ad.address }}{{ ad.is_default ? '（默认）' : '' }}</option>
              </select>
              <div v-if="newB.customer && createAddresses.length === 0" class="hint text-warning">该客户暂无地址，请先到「客户档案 → 地址簿」添加。</div>
            </div>
          </div>
        </template>

        <div v-if="newB.boarding_type === 'store'" class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
          <div class="label mb8">上门取送（选填）</div>
          <div class="row gap16">
            <label class="check"><input type="checkbox" v-model="newB.pickup_required" /><span>上门接宠</span></label>
            <label class="check"><input type="checkbox" v-model="newB.dropoff_required" /><span>上门送宠</span></label>
          </div>
          <div v-if="newB.pickup_required || newB.dropoff_required" class="hint mt8">
            取送时间需在营业时间内；接宠日期不晚于入住日期，送宠日期不早于预计退房日期，费用将在结算时收取。
            <template v-if="createAddresses.length === 0"> 该客户暂无地址，请先到「客户档案 → 地址簿」添加。</template>
          </div>
          <div v-if="newB.pickup_required" class="form-grid mt8">
            <div class="field">
              <label>接宠时间 <span class="req">*</span></label>
              <input v-model="newB.pickup_at_dt" class="input" type="datetime-local" />
            </div>
            <div class="field">
              <label>接宠地址 <span class="req">*</span></label>
              <select v-model="newB.pickup_address_id" class="select">
                <option value="">请选择地址</option>
                <option v-for="ad in createAddresses" :key="ad.id" :value="ad.id">{{ ad.contact_name }} {{ ad.contact_phone }} · {{ ad.address }}{{ ad.is_default ? '（默认）' : '' }}</option>
              </select>
            </div>
          </div>
          <div v-if="newB.dropoff_required" class="form-grid mt8">
            <div class="field">
              <label>送宠时间 <span class="req">*</span></label>
              <input v-model="newB.dropoff_at_dt" class="input" type="datetime-local" />
            </div>
            <div class="field">
              <label>送宠地址 <span class="req">*</span></label>
              <select v-model="newB.dropoff_address_id" class="select">
                <option value="">请选择地址</option>
                <option v-for="ad in createAddresses" :key="ad.id" :value="ad.id">{{ ad.contact_name }} {{ ad.contact_phone }} · {{ ad.address }}{{ ad.is_default ? '（默认）' : '' }}</option>
              </select>
            </div>
          </div>
        </div>

        <div class="field">
          <label>上门员工（选填）</label>
          <select v-model="newB.errand_staff_id" class="select">
            <option value="">暂不指派</option>
            <option v-for="e in errandStaff" :key="e.id" :value="e.id">{{ e.name }}（{{ ROLE_LABELS[e.role] || e.role }}）</option>
          </select>
          <div class="hint">{{ newB.boarding_type === 'home' ? '上门寄养服务人员，可稍后在「上门任务」中调整' : '上门接宠/送宠任务负责人，可稍后在「上门任务」中调整' }}</div>
        </div>

        <div class="form-grid">
          <div class="field">
            <label>随身物品</label>
            <input v-model.trim="newB.belongings" class="input" maxlength="500" placeholder="选填，如：毯子、玩具、自带粮" />
          </div>
          <div class="field">
            <label>备注</label>
            <input v-model.trim="newB.notes" class="input" maxlength="500" placeholder="选填，如喂食要求、性格说明" />
          </div>
        </div>
      </div>
      <template #foot>
        <button class="btn" @click="createOpen = false">取消</button>
        <button class="btn btn-primary" :disabled="saving || !createValid" @click="submitCreate">{{ saving ? '保存中…' : '保存寄养单' }}</button>
      </template>
    </Modal>

    <!-- ============ 编辑 / 改期 ============ -->
    <Modal v-if="editTarget" :title="`编辑寄养 · ${editTarget.pet_name}`" size="lg" @close="editTarget = null">
      <div class="col gap12">
        <div class="form-grid">
          <div class="field">
            <label>{{ editTarget.boarding_type === 'home' ? '开始日期' : '入住日期' }}</label>
            <input v-model="editForm.checkin_date" class="input" type="date" />
          </div>
          <div class="field">
            <label>{{ editTarget.boarding_type === 'home' ? '结束日期' : '预计退房日期' }}</label>
            <input v-model="editForm.expected_checkout_date" class="input" type="date" />
          </div>
          <template v-if="editTarget.boarding_type === 'home'">
            <div class="field">
              <label>每日上门时段</label>
              <input v-model="editForm.visit_time" class="input" type="time" />
            </div>
            <div class="field">
              <label>上门寄养地址</label>
              <select v-model="editForm.address_id" class="select">
                <option value="">保持原地址</option>
                <option v-for="ad in editAddresses" :key="ad.id" :value="ad.id">{{ ad.contact_name }} {{ ad.contact_phone }} · {{ ad.address }}{{ ad.is_default ? '（默认）' : '' }}</option>
              </select>
            </div>
            <div class="field">
              <label>上门员工</label>
              <select v-model="editForm.errand_staff_id" class="select">
                <option value="">不指派</option>
                <option v-for="e in errandStaff" :key="e.id" :value="e.id">{{ e.name }}（{{ ROLE_LABELS[e.role] || e.role }}）</option>
              </select>
            </div>
          </template>
          <template v-else>
            <div class="field">
              <label>房型</label>
              <select v-model="editForm.room_type_id" class="select" :disabled="!!editTarget.cage_id">
                <option v-for="r in roomTypes" :key="r.id" :value="r.id">{{ r.name }}（{{ yuan(r.daily_price_cents) }}/天）</option>
              </select>
              <div v-if="editTarget.cage_id" class="hint">已分配笼位 {{ editTarget.cage_code }}，如需更换房型请先更换笼位。</div>
            </div>
          </template>
          <div class="field">
            <label>随身物品</label>
            <input v-model.trim="editForm.belongings" class="input" maxlength="500" />
          </div>
          <div class="field span2">
            <label>备注</label>
            <input v-model.trim="editForm.notes" class="input" maxlength="500" />
          </div>
        </div>
        <div v-if="editTarget.boarding_type === 'home'" class="hint">上门寄养可修改日期（结束日期可等于开始日期）、每日上门时段与地址；服务开始后不能修改日期、时段或地址。</div>
        <div v-else class="hint">已经指定或分配了笼位时，修改日期会重新校验笼位冲突；“待确认”状态下也可在「确认并分配笼位」时重新选笼位。</div>
      </div>
      <template #foot>
        <button class="btn" @click="editTarget = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitEdit">保存修改</button>
      </template>
    </Modal>

    <!-- ============ 确认 / 分配笼位 ============ -->
    <Modal v-if="confirmTarget" :title="confirmTarget.boarding_type === 'home' ? `确认上门寄养 · ${confirmTarget.pet_name}` : `分配笼位 · ${confirmTarget.pet_name}`" size="lg" @close="confirmTarget = null">
      <template v-if="confirmTarget.boarding_type === 'home'">
        <div class="sm muted mb12">
          {{ confirmTarget.room_type_name || '上门寄养' }} · {{ confirmTarget.checkin_date }} 至 {{ confirmTarget.expected_checkout_date }} · 每日上门 {{ confirmTarget.visit_time || '—' }} · 地址 {{ confirmTarget.address_text || '—' }}
        </div>
        <div class="hint">确认后上门寄养单状态变为「已确认」，客户会收到确认通知；之后可在列表中「开始服务」。</div>
      </template>
      <template v-else>
      <div class="sm muted mb12">
        {{ confirmTarget.room_type_name }} · {{ confirmTarget.checkin_date }} 至 {{ confirmTarget.expected_checkout_date }}
        <template v-if="confirmTarget.cage_code"> · 当前笼位 <b>{{ confirmTarget.cage_code }}</b></template>
        <br />以下仅显示该房型在所选日期内空闲的笼位：
      </div>
      <div v-if="confirmCages.length === 0" class="empty">该房型在所选日期没有空闲笼位，请先修改日期或房型</div>
      <div class="catalog-grid">
        <button
          v-for="c in confirmCages"
          :key="c.id"
          type="button"
          class="cat-item"
          :style="confirmCageId === c.id ? 'border-color: var(--primary); box-shadow: 0 0 0 3px rgba(22,122,109,.12)' : ''"
          @click="confirmCageId = c.id"
        >
          <div class="ci-name">{{ c.code }}</div>
          <div class="ci-meta">{{ c.note || '空闲' }}</div>
          <div v-if="confirmCageId === c.id" class="badge badge-soft mt4">已选择</div>
        </button>
      </div>
      </template>
      <template #foot>
        <button class="btn" @click="confirmTarget = null">取消</button>
        <button class="btn btn-primary" :disabled="saving || (confirmTarget.boarding_type !== 'home' && !confirmCageId)" @click="submitConfirm">{{ confirmTarget.boarding_type === 'home' ? '确认上门寄养' : '确认寄养并分配' }}</button>
      </template>
    </Modal>

    <!-- ============ 办理入住 ============ -->
    <Modal v-if="checkinTarget" :title="`办理入住 · ${checkinTarget.pet_name}`" size="md" @close="checkinTarget = null">
      <div class="sm muted mb12">
        笼位 <b>{{ checkinTarget.cage_code }}</b> · 房型 {{ checkinTarget.room_type_name }} · 入住 {{ checkinTarget.checkin_date }} → 预计退房 {{ checkinTarget.expected_checkout_date }}
      </div>
      <div v-if="today < checkinTarget.checkin_date" class="mb12" style="background: var(--warning-soft); color: var(--warning-ink); padding: 8px 12px; border-radius: 10px; font-size: 13px">
        提前入住：计费起始日将调整为今天（{{ today }}），并校验笼位今日是否空闲；请确认当前笼位可提前入住。
      </div>
      <div class="form-grid">
        <div class="field">
          <label>押金金额（元）</label>
          <div class="input-group">
            <input v-model="checkinForm.deposit" class="input" inputmode="decimal" placeholder="0 表示不收押金" />
            <span class="addon">元</span>
          </div>
        </div>
        <div class="field">
          <label>押金收款方式</label>
          <select v-model="checkinForm.method" class="select" :disabled="!hasDeposit">
            <option v-for="m in methods" :key="m.id" :value="m.name">{{ m.name }}</option>
          </select>
        </div>
      </div>
      <div class="hint mt8">押金在退房结算时可抵扣寄养费用，余额原路退还；不收押金请填 0 或留空。</div>
      <template #foot>
        <button class="btn" @click="checkinTarget = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitCheckin">确认入住</button>
      </template>
    </Modal>

    <!-- ============ 护理记录 ============ -->
    <Modal v-if="logsTarget" :title="`护理记录 · ${logsTarget.pet_name}`" size="lg" @close="logsTarget = null">
      <div class="sm muted mb12">
        {{ logsTarget.boarding_no }} · {{ logsTarget.room_type_name }}
        <template v-if="logsTarget.boarding_type === 'home'"> · 每日上门 {{ logsTarget.visit_time || '—' }} · 地址 {{ logsTarget.address_text || '—' }}</template>
        <template v-else> · 笼位 {{ logsTarget.cage_code || '—' }}</template>
        · {{ logsTarget.checkin_date }} → {{ logsTarget.expected_checkout_date }}
        <template v-if="!['in_house', 'in_service'].includes(logsTarget.status)">（当前不在住/服务中，仅可查看）</template>
      </div>
      <!-- 添加记录 -->
      <div v-if="['in_house', 'in_service'].includes(logsTarget.status) && canAnyStaffLog" class="card card-pad mb16" style="box-shadow: none; background: var(--surface-2)">
        <div class="bold sm mb8">新增今日护理记录</div>
        <div class="form-grid-3">
          <div class="field"><label>进食</label><input v-model.trim="logForm.food" class="input input-sm" maxlength="100" placeholder="如：正常吃完" /></div>
          <div class="field"><label>饮水</label><input v-model.trim="logForm.water" class="input input-sm" maxlength="100" placeholder="如：正常" /></div>
          <div class="field"><label>遛弯 / 活动</label><input v-model.trim="logForm.walk" class="input input-sm" maxlength="200" placeholder="如：散步 20 分钟" /></div>
          <div class="field"><label>排便</label><input v-model.trim="logForm.poop" class="input input-sm" maxlength="100" placeholder="如：正常成形" /></div>
          <div class="field"><label>精神状态</label><input v-model.trim="logForm.mood" class="input input-sm" maxlength="100" placeholder="如：活泼" /></div>
          <div class="field"><label>备注</label><input v-model.trim="logForm.notes" class="input input-sm" maxlength="500" placeholder="其他情况" /></div>
        </div>
        <div class="between mt12">
          <label class="check">
            <input type="checkbox" v-model="logForm.visible" />
            <span>对客户可见（同步到客户 App 并发送通知）</span>
          </label>
        </div>
        <div class="mt12">
          <MediaPicker v-model:photos="logForm.photos" v-model:videos="logForm.videos" />
        </div>
        <div class="row mt12" style="justify-content: flex-end">
          <button class="btn btn-primary btn-sm" :disabled="savingLog" @click="submitLog">{{ savingLog ? '保存中…' : '保存护理记录' }}</button>
        </div>
      </div>

      <div v-if="logsLoading" class="sk-card"><div v-for="i in 3" :key="i" class="sk-row"><div class="grow"><span class="sk sk-line w60"></span><span class="sk sk-line w40"></span></div><span class="sk sk-line" style="width: 42px"></span></div></div>
      <div v-else-if="logs.length === 0" class="empty">暂无护理记录</div>
      <div v-else>
        <div v-for="l in logs" :key="l.id" class="care-item" :class="{ 'hidden-note': !l.visible_to_customer }">
          <div class="between">
            <div class="row gap6">
              <span class="bold sm num">{{ shortTime(l.logged_at) }}</span>
              <span class="small muted">{{ l.creator_name || '—' }}</span>
              <span class="badge" :class="l.visible_to_customer ? 'badge-ok' : 'badge-muted'">{{ l.visible_to_customer ? '客户可见' : '仅内部' }}</span>
            </div>
            <button v-if="canWrite" class="btn btn-danger-ghost btn-xs" @click="removeLog(l)"><Icon name="trash" :size="13" /> 删除</button>
          </div>
          <div class="sm mt4" style="display: flex; flex-wrap: wrap; gap: 4px 14px">
            <span v-if="l.food"><span class="muted">进食：</span>{{ l.food }}</span>
            <span v-if="l.water"><span class="muted">饮水：</span>{{ l.water }}</span>
            <span v-if="l.walk"><span class="muted">活动：</span>{{ l.walk }}</span>
            <span v-if="l.poop"><span class="muted">排便：</span>{{ l.poop }}</span>
            <span v-if="l.mood"><span class="muted">精神：</span>{{ l.mood }}</span>
          </div>
          <div v-if="l.notes" class="sm mt4">{{ l.notes }}</div>
          <div v-if="l.photo_ids && l.photo_ids.length" class="photo-grid mt8">
            <a v-for="pid in l.photo_ids" :key="pid" :href="`/api/boarding-logs/photos/${pid}`" target="_blank" rel="noopener">
              <img class="ph" :src="`/api/boarding-logs/photos/${pid}`" alt="护理照片" loading="lazy" />
            </a>
          </div>
          <div v-if="l.videos && l.videos.length" class="video-grid mt8">
            <div v-for="v in l.videos" :key="v.id" class="video-item">
              <video class="care-video" controls preload="metadata" playsinline :src="`/api/boarding-logs/videos/${v.id}`"></video>
            </div>
          </div>
        </div>
      </div>
    </Modal>

    <!-- ============ 退房结算 ============ -->
    <Modal v-if="settleTarget" :title="`退房结算 · ${settleTarget.pet_name}`" size="xl" @close="settleTarget = null">
      <div v-if="!settleQuote && !settleError" class="empty">正在计算费用…</div>
      <div v-if="settleError" class="mb12" style="background: var(--danger-soft); color: var(--danger-ink); padding: 8px 12px; border-radius: 10px; font-size: 13px">{{ settleError }}</div>
      <template v-if="settleQuote">
        <div class="grid-2" style="align-items: start">
          <div class="col gap12">
            <div class="card card-pad" style="box-shadow: none">
              <div class="card-title-row"><h3>计费参数</h3></div>
              <div class="form-grid">
                <div v-if="settleTarget.boarding_type !== 'home'" class="field">
                  <label>退房日期</label>
                  <input v-model="settle.checkoutDate" class="input input-sm" type="date" :min="settleTarget.checkin_date" :max="today" @change="quoteSettle" />
                </div>
                <div v-else class="field">
                  <label>计费周期（上门寄养）</label>
                  <div class="input input-sm" style="display: flex; align-items: center">{{ settleTarget.checkin_date }} 至 {{ settleTarget.expected_checkout_date }}（含首尾）</div>
                </div>
                <div class="field">
                  <label>计费天数（自动 {{ settleQuote.auto_days }} 天）</label>
                  <input v-model="settle.daysOverride" class="input input-sm" inputmode="numeric" placeholder="留空按自动天数" @input="quoteSettleDebounced" />
                </div>
                <div class="field">
                  <label>日价（元，原价 {{ yuan(settleQuote.auto_rate_cents) }}）</label>
                  <input v-model="settle.rateYuan" class="input input-sm" inputmode="decimal" placeholder="留空按房型日价" @input="quoteSettleDebounced" />
                </div>
                <div class="field">
                  <label>手动优惠 / 抹零（元）</label>
                  <input v-model="settle.manualYuan" class="input input-sm" inputmode="decimal" placeholder="0" @input="quoteSettleDebounced" />
                </div>
              </div>
              <div class="hint mt8">
                <template v-if="settleTarget.boarding_type === 'home'">入住 {{ settleQuote.checkin_date }}，共 {{ settleQuote.days }} 天（含首尾）。上门寄养按天计费，可调整天数或日价。</template>
                <template v-else>入住 {{ settleQuote.checkin_date }}，已住 {{ settleQuote.days }} 天。提前退房或超期按实际天数计费；修改天数或日价会记录在结算单中。</template>
              </div>
            </div>
            <div class="card card-pad" style="box-shadow: none">
              <div class="card-title-row"><h3>附加消费（选填）</h3></div>
              <div class="row gap6 mb8">
                <select v-model="extraSkuId" class="select select-sm grow">
                  <option :value="null">添加商品…</option>
                  <option v-for="s in flatSkus" :key="s.id" :value="s.id">{{ s.product_name }} · {{ s.spec }}（{{ yuan(s.price_cents) }}）</option>
                </select>
                <button class="btn btn-sm btn-soft" :disabled="!extraSkuId" @click="addExtraProduct">添加</button>
              </div>
              <div class="row gap6 mb8">
                <select v-model="extraRewardId" class="select select-sm grow">
                  <option :value="null">添加积分兑换…</option>
                  <option v-for="r in rewards" :key="r.id" :value="r.id">{{ r.name }}（{{ r.points_cost }} 分）</option>
                </select>
                <button class="btn btn-sm btn-soft" :disabled="!extraRewardId" @click="addExtraReward">添加</button>
              </div>
              <div v-if="settle.extras.length === 0" class="sm muted">暂无附加消费，只结算寄养费。</div>
              <div v-for="(e, i) in settle.extras" :key="i" class="row between" style="padding: 4px 0">
                <span class="sm">{{ e.item_type === 'reward' ? '兑换' : '商品' }} · {{ e.name }} <span class="muted">{{ e.spec }}</span></span>
                <div class="row gap4 nowrap">
                  <button class="btn btn-xs btn-icon" @click="changeExtraQty(i, -1)">−</button>
                  <span class="num bold" style="min-width: 18px; text-align: center">{{ e.qty }}</span>
                  <button class="btn btn-xs btn-icon" @click="changeExtraQty(i, 1)">+</button>
                  <button class="btn btn-danger-ghost btn-xs btn-icon" @click="settle.extras.splice(i, 1); quoteSettle()"><Icon name="x" :size="13" /></button>
                </div>
              </div>
            </div>
            <div v-if="settleTarget.boarding_type !== 'home'" class="card card-pad" style="box-shadow: none">
              <div class="card-title-row"><h3>押金</h3></div>
              <div class="form-grid">
                <div class="field">
                  <label>押金抵扣（最多 {{ yuan(settleQuote.deposit_max_usable_cents) }}）</label>
                  <div class="input-group">
                    <input v-model="settle.depositUsedYuan" class="input input-sm" inputmode="decimal" @input="syncSettlePayment" />
                    <span class="addon">元</span>
                  </div>
                </div>
                <div class="field">
                  <label>退还押金方式{{ settleRefund > 0 ? '（必选）' : '' }}</label>
                  <select v-model="settle.refundMethod" class="select select-sm" :disabled="settleRefund <= 0">
                    <option v-for="m in methods" :key="m.id" :value="m.name">{{ m.name }}</option>
                  </select>
                </div>
              </div>
              <div class="hint mt8">
                已收押金 {{ yuan(settleQuote.deposit_cents) }}；抵扣 {{ yuan(settleDepositUsed) }}，应退 <b class="text-ok">{{ yuan(settleRefund) }}</b>。
              </div>
            </div>
            <div v-else class="card card-pad" style="box-shadow: none">
              <div class="card-title-row"><h3>押金</h3></div>
              <div class="hint">上门寄养不收押金，无需押金抵扣或退还。</div>
            </div>
          </div>

          <div class="col gap12">
            <div class="receipt-panel">
              <div class="receipt-title"><h3>结算单</h3><span class="small muted">{{ settleQuote.day_type === 'holiday' ? '附加消费按节假日价' : '附加消费按工作日价' }}</span></div>
              <div class="line-row">
                <div class="l-main">
                  <div class="l-name">{{ settleTarget.boarding_type === 'home' ? '上门寄养' : '宠物寄养' }} · {{ settleTarget.room_type_name }}</div>
                  <div class="l-meta">{{ settleQuote.days }} 天 × {{ yuan(settleQuote.rate_cents) }}<template v-if="settleQuote.days_overridden"> · 天数已调整（自动 {{ settleQuote.auto_days }} 天）</template><template v-if="settleQuote.rate_overridden"> · 日价已调整</template></div>
                  <div v-for="d in settleQuote.breakdown" :key="d.date" class="l-meta">
                    {{ d.date.slice(5) }} {{ d.day_type === 'holiday' ? '节假日' : '工作日' }}<template v-if="d.discount_cents > 0"> · 会员 {{ bpLabel(d.member_bp) }} -{{ yuan(d.discount_cents) }}</template>
                  </div>
                </div>
                <div class="right nowrap num bold">{{ yuan(settleQuote.lines?.[0]?.net_amount_cents ?? 0) }}</div>
              </div>
              <div v-for="(l, i) in (settleQuote.lines || []).slice(1)" :key="'l' + i" class="line-row">
                <div class="l-main">
                  <div class="l-name">{{ ITEM_TYPE_LABELS[l.item_type] }} · {{ l.name }}<span v-if="l.spec" class="muted" style="font-weight: 400"> · {{ l.spec }}</span></div>
                  <div class="l-meta">{{ l.qty }} × {{ yuan(l.unit_price_cents) }}<template v-if="l.member_discount_cents > 0"> · 会员优惠 -{{ yuan(l.member_discount_cents) }}</template><template v-if="l.points_cost > 0"> · 兑换 {{ l.points_cost }} 分</template></div>
                </div>
                <div class="right nowrap num bold">{{ yuan(l.net_amount_cents) }}</div>
              </div>
              <div class="dashed"></div>
              <div class="sum-row"><span>原价合计</span><span class="v">{{ yuan(settleQuote.subtotal_cents) }}</span></div>
              <div v-if="settleQuote.member_discount_total_cents > 0" class="sum-row minus"><span>会员优惠</span><span class="v">-{{ yuan(settleQuote.member_discount_total_cents) }}</span></div>
              <div v-if="settleQuote.manual_discount_cents > 0" class="sum-row minus"><span>手动优惠 / 抹零</span><span class="v">-{{ yuan(settleQuote.manual_discount_cents) }}</span></div>
              <div class="dashed"></div>
              <div class="sum-total"><span class="lbl">寄养结算合计</span><span class="amt">{{ yuan(settleQuote.total_cents) }}</span></div>
              <div v-if="settleTarget.boarding_type !== 'home'" class="sum-row mt4"><span>押金抵扣</span><span class="v text-ok">-{{ yuan(settleDepositUsed) }}</span></div>
              <div class="sum-row"><span class="bold">还应收取</span><span class="v bold" style="font-size: 16px">{{ yuan(settleQuote.total_cents - settleDepositUsed) }}</span></div>
              <div class="row between mt8">
                <span class="small muted">获得积分 <b class="text-ok num">+{{ settleQuote.points_earned }}</b></span>
                <span v-if="settleRedeemPoints > 0" class="small muted">使用积分 <b class="text-danger num">-{{ settleRedeemPoints }}</b></span>
              </div>
            </div>

            <div class="card card-pad" style="box-shadow: none">
              <div class="card-title-row" style="margin-bottom: 8px">
                <h3>收款</h3>
                <span class="num bold">应收 {{ yuan(settlePayable) }}</span>
              </div>
              <template v-if="settlePayable > 0">
                <div class="row gap6 nowrap mb8">
                  <select v-model="settle.payments[0].method_name" class="select select-sm" style="width: 110px">
                    <option v-for="m in methods" :key="m.id" :value="m.name">{{ m.name }}</option>
                  </select>
                  <div class="input-group grow">
                    <input v-model="settle.payments[0].amount" class="input input-sm" inputmode="decimal" placeholder="金额" />
                    <span class="addon">元</span>
                  </div>
                </div>
                <div class="row between mb8">
                  <button class="btn btn-ghost btn-sm" @click="settle.payments.push({ method_name: methods[0]?.name || '现金', amount: '' })">+ 分次收款</button>
                  <span v-if="settlePayDiff !== 0" class="small text-warning">{{ settlePayDiff > 0 ? `还差 ${yuan(settlePayDiff)}` : `多收 ${yuan(-settlePayDiff)}` }}</span>
                  <span v-else class="small text-ok">收款已配平</span>
                </div>
                <div v-for="(p, i) in settle.payments.slice(1)" :key="i" class="row gap6 nowrap mb6">
                  <select v-model="p.method_name" class="select select-sm" style="width: 110px">
                    <option v-for="m in methods" :key="m.id" :value="m.name">{{ m.name }}</option>
                  </select>
                  <div class="input-group grow">
                    <input v-model="p.amount" class="input input-sm" inputmode="decimal" placeholder="金额" />
                    <span class="addon">元</span>
                  </div>
                  <button class="btn btn-danger-ghost btn-sm btn-icon" @click="settle.payments.splice(i + 1, 1)"><Icon name="x" :size="14" /></button>
                </div>
              </template>
              <div v-else class="sm muted">押金已全额抵扣，无需另收款。</div>
              <input v-model.trim="settle.remark" class="input input-sm mt8" maxlength="200" placeholder="结算备注（选填）" />
            </div>
          </div>
        </div>
      </template>
      <template #foot>
        <button class="btn" @click="settleTarget = null">取消</button>
        <button class="btn btn-primary" :disabled="!canSettle || settling" @click="submitSettle">{{ settling ? '结算中…' : settleTarget?.boarding_type === 'home' ? '确认结算并完成' : '确认结算并退房' }}</button>
      </template>
    </Modal>

    <!-- 结算成功 -->
    <Modal v-if="settleResult" title="寄养结算完成" size="sm" @close="settleResult = null">
      <div class="center" style="padding: 6px 0 4px">
        <div style="width: 54px; height: 54px; border-radius: 50%; background: var(--ok-soft); color: var(--ok); display: grid; place-items: center; margin: 0 auto 10px">
          <Icon name="check" :size="28" />
        </div>
        <div class="num bold" style="font-size: 28px">{{ yuan(settleResult.order.total_cents) }}</div>
        <div class="small muted mt4">订单 {{ settleResult.order.order_no }} · 获得 {{ settleResult.order.points_earned }} 积分</div>
        <div v-if="settleResult.order.boarding?.boarding_type !== 'home'" class="small muted">押金抵扣 {{ yuan(settleResult.order.boarding?.deposit_used_cents ?? 0) }}，退还 {{ yuan(settleResult.order.boarding?.deposit_refunded_cents ?? 0) }}</div>
      </div>
      <template #foot>
        <button class="btn" @click="printSettleResult"><Icon name="print" :size="15" /> 打印结算单</button>
        <button class="btn btn-primary" @click="settleResult = null">完成</button>
      </template>
    </Modal>

    <!-- 寄养详情 -->
    <Modal v-if="detailTarget" :title="`寄养详情 · ${detailTarget.pet_name}`" size="md" @close="detailTarget = null">
      <dl class="kv">
        <dt>单号</dt><dd class="num">{{ detailTarget.boarding_no }}</dd>
        <dt>类型</dt><dd>{{ BOARDING_TYPE_LABELS[detailTarget.boarding_type || 'store'] }}</dd>
        <dt>状态</dt><dd><span class="badge" :class="statusBadge(detailTarget.status)">{{ detailTarget.status_label }}</span></dd>
        <dt>客户</dt><dd>{{ detailTarget.customer_name }} · <span class="num">{{ detailTarget.customer_phone }}</span></dd>
        <dt>宠物</dt><dd>{{ detailTarget.pet_name }}</dd>
        <dt>日期</dt><dd class="num">{{ detailTarget.checkin_date }} 至 {{ detailTarget.expected_checkout_date }}</dd>
        <template v-if="detailTarget.boarding_type === 'home'">
          <dt>每日上门时段</dt><dd class="num">{{ detailTarget.visit_time || '—' }}</dd>
          <dt>上门地址</dt><dd>{{ detailTarget.address_text || '—' }}</dd>
        </template>
        <template v-else>
          <dt>房型</dt><dd>{{ detailTarget.room_type_name }}<template v-if="detailTarget.cage_code"> · 笼位 {{ detailTarget.cage_code }}</template></dd>
        </template>
        <dt>日价</dt><dd class="num">{{ yuan(detailTarget.daily_rate_cents) }}（{{ detailTarget.discount_eligible ? '参与会员折扣' : '不参与折扣' }}）</dd>
        <template v-if="detailTarget.errand_staff_id"><dt>上门员工</dt><dd>{{ detailTarget.errand_staff_name || '—' }}</dd></template>
        <template v-if="detailTarget.pickup_required">
          <dt>上门接宠</dt>
          <dd>{{ detailTarget.pickup_at }} · {{ detailTarget.pickup_address_text }} · {{ yuan(detailTarget.pickup_fee_cents) }} ·
            <span class="badge" :class="errandBadge(detailTarget.pickup_status)">{{ ERRAND_STATUS_LABELS[detailTarget.pickup_status] || detailTarget.pickup_status }}</span>
            <template v-if="detailTarget.pickup_done_at">（完成于 {{ detailTarget.pickup_done_at }}）</template>
          </dd>
        </template>
        <template v-if="detailTarget.dropoff_required">
          <dt>上门送宠</dt>
          <dd>{{ detailTarget.dropoff_at }} · {{ detailTarget.dropoff_address_text }} · {{ yuan(detailTarget.dropoff_fee_cents) }} ·
            <span class="badge" :class="errandBadge(detailTarget.dropoff_status)">{{ ERRAND_STATUS_LABELS[detailTarget.dropoff_status] || detailTarget.dropoff_status }}</span>
            <template v-if="detailTarget.dropoff_done_at">（完成于 {{ detailTarget.dropoff_done_at }}）</template>
          </dd>
        </template>
        <template v-if="Number(detailTarget.deposit_cents) > 0"><dt>押金</dt><dd>{{ yuan(detailTarget.deposit_cents) }}（{{ detailTarget.deposit_method }}）</dd></template>
        <template v-if="detailTarget.order_id"><dt>关联订单</dt><dd>{{ detailTarget.order_no }} · {{ yuan(detailTarget.order_total_cents) }}</dd></template>
        <template v-if="detailTarget.belongings"><dt>随身物品</dt><dd>{{ detailTarget.belongings }}</dd></template>
        <template v-if="detailTarget.notes"><dt>备注</dt><dd>{{ detailTarget.notes }}</dd></template>
        <template v-if="detailTarget.cancelled_reason"><dt>取消原因</dt><dd>{{ detailTarget.cancelled_reason }}</dd></template>
      </dl>
    </Modal>

    <!-- 房型编辑 -->
    <Modal v-if="roomForm" :title="roomForm.id ? '编辑房型' : '新增房型'" size="md" @close="roomForm = null">
      <div class="form-grid">
        <div class="field span2"><label>房型名称 <span class="req">*</span></label><input v-model.trim="roomForm.name" class="input" maxlength="40" placeholder="如：标准间" /></div>
        <div class="field"><label>每日价格（元）<span class="req">*</span></label><input v-model="roomForm.price" class="input" inputmode="decimal" placeholder="如 60" /></div>
        <div class="field"><label>排序</label><input v-model="roomForm.sort_order" class="input" inputmode="numeric" placeholder="0" /></div>
        <div class="field span2"><label>说明</label><input v-model.trim="roomForm.description" class="input" maxlength="500" placeholder="选填" /></div>
        <div class="field"><label class="check"><input type="checkbox" v-model="roomForm.discount_eligible" /><span>参与会员折扣</span></label></div>
        <div class="field"><label class="check"><input type="checkbox" v-model="roomForm.active" /><span>启用</span></label></div>
      </div>
      <template #foot>
        <button class="btn" @click="roomForm = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitRoomForm">保存</button>
      </template>
    </Modal>

    <!-- 笼位编辑 -->
    <Modal v-if="cageForm" :title="cageForm.id ? '编辑笼位' : '新增笼位'" size="md" @close="cageForm = null">
      <div class="form-grid">
        <div class="field"><label>笼位编号 <span class="req">*</span></label><input v-model.trim="cageForm.code" class="input" maxlength="30" placeholder="如 A1" /></div>
        <div class="field">
          <label>所属房型 <span class="req">*</span></label>
          <select v-model="cageForm.room_type_id" class="select">
            <option :value="null">请选择</option>
            <option v-for="r in roomTypes" :key="r.id" :value="r.id">{{ r.name }}</option>
          </select>
        </div>
        <div class="field"><label>排序</label><input v-model="cageForm.sort_order" class="input" inputmode="numeric" placeholder="0" /></div>
        <div class="field"><label>备注</label><input v-model.trim="cageForm.note" class="input" maxlength="200" placeholder="选填，如：靠窗" /></div>
        <div class="field span2"><label class="check"><input type="checkbox" v-model="cageForm.disabled" /><span>停用该笼位（不再接受预订）</span></label></div>
      </div>
      <template #foot>
        <button class="btn" @click="cageForm = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitCageForm">保存</button>
      </template>
    </Modal>

    <OrderHistoryModal v-if="historyOrderId" :initial-order-id="historyOrderId" @close="historyOrderId = null" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { get, post, put, del } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { yuan, yuanNum, parseYuan, bpLabel, shortTime, todayStr, addDaysStr, SPECIES_LABELS, ITEM_TYPE_LABELS, BOARDING_TYPE_LABELS, ERRAND_STATUS_LABELS, ROLE_LABELS } from '../utils/format';
import { buildOrderReceipt, printHtml } from '../utils/print';
import Modal from '../components/Modal.vue';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';
import MediaPicker from '../components/MediaPicker.vue';
import OrderHistoryModal from '../components/OrderHistoryModal.vue';
import { buildCareFormData } from '../utils/careUpload';

const route = useRoute();

const tab = ref<string>(typeof route.query.tab === 'string' ? route.query.tab : 'pending');
const loading = ref(false);
const saving = ref(false);
const today = todayStr();
const q = ref('');

const boardings = ref<any[]>([]);
const roomTypes = ref<any[]>([]);
const cages = ref<any[]>([]);
const cageStatus = ref<any[]>([]);
const methods = ref<any[]>([]);
const products = ref<any[]>([]);
const rewards = ref<any[]>([]);
const historyOrderId = ref<number | null>(null);

const isOwner = computed(() => store.user?.role === 'owner');
const canWrite = computed(() => store.user?.role === 'owner' || store.user?.role === 'frontdesk');
const canAnyStaffLog = computed(() => !!store.user);

const tabsAll = computed(() => [
  { key: 'pending', label: '待确认', count: countStatus('pending') },
  { key: 'confirmed', label: '已确认（待入住）', count: countStatus('confirmed') },
  { key: 'in_house', label: '在住', count: countStatus('in_house') },
  { key: 'in_service', label: '服务中', count: countStatus('in_service') },
  { key: 'completed', label: '已完成', count: countStatus('completed') },
  { key: 'cages', label: '笼位状态', count: undefined as number | undefined },
  { key: 'history', label: '已退房 / 已取消', count: undefined as number | undefined },
  ...(isOwner.value ? [{ key: 'manage', label: '房型与笼位', count: undefined as number | undefined }] : []),
]);
const visibleTabs = computed(() => tabsAll.value);

function countStatus(s: string) {
  return boardings.value.filter((b) => b.status === s).length;
}

const typeFilter = ref('');

const filteredList = computed(() => {
  let list = boardings.value;
  if (tab.value === 'pending') list = list.filter((b) => b.status === 'pending');
  else if (tab.value === 'confirmed') list = list.filter((b) => b.status === 'confirmed');
  else if (tab.value === 'in_house') list = list.filter((b) => b.status === 'in_house');
  else if (tab.value === 'in_service') list = list.filter((b) => b.status === 'in_service');
  else if (tab.value === 'completed') list = list.filter((b) => b.status === 'completed');
  else if (tab.value === 'history') list = list.filter((b) => ['checked_out', 'cancelled'].includes(b.status));
  if (typeFilter.value) list = list.filter((b) => (b.boarding_type || 'store') === typeFilter.value);
  const kw = q.value.trim();
  if (kw) {
    list = list.filter((b) =>
      [b.boarding_no, b.customer_name, b.customer_phone, b.pet_name, b.cage_code].some((v) => String(v || '').includes(kw))
    );
  }
  if (tab.value === 'in_house') {
    // 紧急的排前面：超期优先，其次未记录护理
    return [...list].sort((a, b) => (b.overdue_days || 0) - (a.overdue_days || 0) || Number(a.today_care_logged) - Number(b.today_care_logged) || a.id - b.id);
  }
  return list;
});

function statusBadge(s: string) {
  return { pending: 'badge-warn', confirmed: 'badge-soft', in_house: 'badge-ok', in_service: 'badge-accent', completed: 'badge-ok', checked_out: 'badge-muted', cancelled: 'badge-muted' }[s] || 'badge-muted';
}
function errandBadge(s: string) {
  return { pending: 'badge-warn', done: 'badge-ok', none: 'badge-muted' }[s] || 'badge-muted';
}
function cageBadge(s: string) {
  return { idle: 'badge-ok', reserved: 'badge-accent', occupied: 'badge-soft', disabled: 'badge-muted' }[s] || 'badge-muted';
}
function cageStyle(c: any) {
  if (c.status === 'occupied') return 'border-color: var(--primary); background: var(--primary-soft)';
  if (c.status === 'reserved') return 'border-color: #e9c98a; background: var(--accent-soft)';
  if (c.status === 'disabled') return 'background: var(--surface-2)';
  return '';
}

// ---------- 加载 ----------
async function loadAll() {
  loading.value = true;
  try {
    const [bs, rts, cgs, ms] = await Promise.all([
      get('/api/boardings'),
      get('/api/room-types', store.user?.role === 'owner' ? { include_inactive: 1 } : {}),
      get('/api/cages'),
      get('/api/payment-methods'),
    ]);
    boardings.value = bs;
    roomTypes.value = rts;
    cages.value = cgs;
    methods.value = ms;
  } catch (e) {
    toastError(e);
  } finally {
    loading.value = false;
  }
  if (tab.value === 'cages') loadCages();
  if (tab.value === 'manage' && isOwner.value) {
    // 管理 tab 需要包含停用的房型
    try {
      roomTypes.value = await get('/api/room-types', { include_inactive: 1 });
    } catch { /* ignore */ }
  }
}

let openedFromQuery = false;

function switchTab(k: string) {
  tab.value = k;
  if (k === 'cages') loadCages();
}

async function loadCages() {
  try {
    const from = cageFrom.value || today;
    const to = cageTo.value || addDaysStr(from, 1);
    cageStatus.value = await get('/api/cages/status', { from, to });
  } catch (e) {
    toastError(e);
  }
}

const cageGroups = computed(() => {
  const map = new Map<number, any>();
  for (const c of cageStatus.value) {
    if (!map.has(c.room_type_id)) {
      map.set(c.room_type_id, { room_type_id: c.room_type_id, room_type_name: c.room_type_name, daily_price_cents: c.daily_price_cents, cages: [], counts: { idle: 0, reserved: 0, occupied: 0, disabled: 0 } });
    }
    const g = map.get(c.room_type_id);
    g.cages.push(c);
    g.counts[c.status] = (g.counts[c.status] || 0) + 1;
  }
  return [...map.values()];
});

const cageFrom = ref(today);
const cageTo = ref(addDaysStr(today, 1));

// ---------- 新建 ----------
const createOpen = ref(false);
const custQuery = ref('');
const custResults = ref<any[]>([]);
const showNewCust = ref(false);
const newCust = reactive({ name: '', phone: '' });
const newB = reactive<any>({
  customer: null,
  pet_id: null,
  boarding_type: 'store',
  room_type_id: null,
  cage_id: null,
  checkin_date: today,
  expected_checkout_date: addDaysStr(today, 1),
  belongings: '',
  notes: '',
  visit_time: '',
  address_id: '',
  errand_staff_id: '',
  pickup_required: false,
  pickup_at_dt: '',
  pickup_address_id: '',
  dropoff_required: false,
  dropoff_at_dt: '',
  dropoff_address_id: '',
});
const roomAvail = ref<any[]>([]);
const freeCagesForCreate = ref<any[]>([]);
const createAddresses = ref<any[]>([]);
const errandStaff = ref<any[]>([]);
const detailTarget = ref<any>(null);

function dtLocalToStr(v: string) {
  return String(v || '').replace('T', ' ').slice(0, 16);
}

async function loadErrandStaff() {
  if (errandStaff.value.length) return;
  try {
    errandStaff.value = await get('/api/errand-staff');
  } catch {
    errandStaff.value = [];
  }
}

async function loadCreateAddresses(customerId: number | null | undefined) {
  createAddresses.value = [];
  newB.address_id = '';
  newB.pickup_address_id = '';
  newB.dropoff_address_id = '';
  if (!customerId) return;
  try {
    const list = await get(`/api/customers/${customerId}/addresses`);
    createAddresses.value = list || [];
    const def = createAddresses.value.find((a: any) => a.is_default) || createAddresses.value[0];
    if (def) {
      newB.address_id = def.id;
      newB.pickup_address_id = def.id;
      newB.dropoff_address_id = def.id;
    }
  } catch {
    createAddresses.value = [];
  }
}

const createValid = computed(() => {
  if (!newB.customer || !newB.pet_id || !newB.checkin_date || !newB.expected_checkout_date) return false;
  if (newB.boarding_type === 'home') {
    if (!newB.visit_time || !newB.address_id) return false;
    return newB.expected_checkout_date >= newB.checkin_date;
  }
  if (!newB.room_type_id) return false;
  if (newB.expected_checkout_date <= newB.checkin_date) return false;
  if (newB.pickup_required && (!newB.pickup_at_dt || !newB.pickup_address_id)) return false;
  if (newB.dropoff_required && (!newB.dropoff_at_dt || !newB.dropoff_address_id)) return false;
  return true;
});

watch(
  () => newB.customer?.id,
  (cid) => {
    if (createOpen.value) loadCreateAddresses(cid);
  }
);

function setCreateType(t: 'store' | 'home') {
  newB.boarding_type = t;
  onDatesChange();
}

async function openCreate() {
  newB.customer = null;
  newB.pet_id = null;
  newB.boarding_type = 'store';
  newB.room_type_id = null;
  newB.cage_id = null;
  newB.checkin_date = today;
  newB.expected_checkout_date = addDaysStr(today, 1);
  newB.belongings = '';
  newB.notes = '';
  newB.visit_time = '';
  newB.address_id = '';
  newB.errand_staff_id = '';
  newB.pickup_required = false;
  newB.pickup_at_dt = '';
  newB.pickup_address_id = '';
  newB.dropoff_required = false;
  newB.dropoff_at_dt = '';
  newB.dropoff_address_id = '';
  createAddresses.value = [];
  custQuery.value = '';
  showNewCust.value = false;
  createOpen.value = true;
  await searchCustomers();
  loadErrandStaff();
  await onDatesChange();
}

async function searchCustomers() {
  try {
    custResults.value = await get('/api/customers/search', { q: custQuery.value });
  } catch (e) {
    toastError(e);
  }
}

function pickCreateCustomer(c: any) {
  newB.customer = c;
  newB.pet_id = c.pets.length === 1 ? c.pets[0].id : null;
}

async function createCustomer() {
  if (!newCust.name) return toast('请输入客户姓名', 'error');
  if (!/^1\d{10}$/.test(newCust.phone)) return toast('请输入正确的 11 位手机号', 'error');
  try {
    const c = await post('/api/customers', { name: newCust.name, phone: newCust.phone });
    newCust.name = '';
    newCust.phone = '';
    showNewCust.value = false;
    toast('客户已创建，请先到「客户」中为其添加宠物', 'info');
    await searchCustomers();
  } catch (e) {
    toastError(e);
  }
}

async function onDatesChange() {
  newB.cage_id = null;
  if (newB.boarding_type === 'home') {
    roomAvail.value = [];
    return;
  }
  if (!newB.checkin_date || !newB.expected_checkout_date || newB.expected_checkout_date <= newB.checkin_date) {
    roomAvail.value = [];
    return;
  }
  try {
    roomAvail.value = await get('/api/rooms/availability', { checkin_date: newB.checkin_date, expected_checkout_date: newB.expected_checkout_date });
  } catch (e) {
    roomAvail.value = [];
    toastError(e);
  }
}

async function selectRoomType(id: number) {
  newB.room_type_id = id;
  newB.cage_id = null;
  try {
    const list = await get('/api/cages/status', { from: newB.checkin_date, to: newB.expected_checkout_date });
    freeCagesForCreate.value = list.filter((c: any) => c.room_type_id === id && c.status === 'idle');
  } catch {
    freeCagesForCreate.value = [];
  }
}

async function submitCreate() {
  if (!createValid.value) return;
  saving.value = true;
  try {
    const body: any = {
      customer_id: newB.customer.id,
      pet_id: newB.pet_id,
      boarding_type: newB.boarding_type,
      checkin_date: newB.checkin_date,
      expected_checkout_date: newB.expected_checkout_date,
      belongings: newB.belongings || undefined,
      notes: newB.notes || undefined,
    };
    if (newB.errand_staff_id) body.errand_staff_id = Number(newB.errand_staff_id);
    if (newB.boarding_type === 'home') {
      body.visit_time = newB.visit_time;
      body.address_id = Number(newB.address_id);
    } else {
      body.room_type_id = newB.room_type_id;
      if (newB.cage_id) body.cage_id = newB.cage_id;
      if (newB.pickup_required) {
        body.pickup = { required: true, at: dtLocalToStr(newB.pickup_at_dt), address_id: Number(newB.pickup_address_id) };
      }
      if (newB.dropoff_required) {
        body.dropoff = { required: true, at: dtLocalToStr(newB.dropoff_at_dt), address_id: Number(newB.dropoff_address_id) };
      }
    }
    const r = await post('/api/boardings', body);
    toast(r.status === 'confirmed' ? (newB.boarding_type === 'home' ? '上门寄养单已创建并确认' : '寄养单已创建并确认') : '寄养单已创建（待确认）');
    createOpen.value = false;
    tab.value = r.status === 'confirmed' ? 'confirmed' : 'pending';
    await loadAll();
    window.dispatchEvent(new Event('zz:badges'));
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

// ---------- 编辑 ----------
const editTarget = ref<any>(null);
const editAddresses = ref<any[]>([]);
const editForm = reactive<any>({ checkin_date: '', expected_checkout_date: '', room_type_id: null, belongings: '', notes: '', visit_time: '', address_id: '', errand_staff_id: '' });

async function openEdit(b: any) {
  editTarget.value = b;
  editForm.checkin_date = b.checkin_date;
  editForm.expected_checkout_date = b.expected_checkout_date;
  editForm.room_type_id = b.room_type_id;
  editForm.belongings = b.belongings || '';
  editForm.notes = b.notes || '';
  editForm.visit_time = b.visit_time || '';
  editForm.address_id = '';
  editForm.errand_staff_id = b.errand_staff_id || '';
  editAddresses.value = [];
  if (b.boarding_type === 'home') {
    loadErrandStaff();
    try {
      editAddresses.value = await get(`/api/customers/${b.customer_id}/addresses`);
    } catch {
      editAddresses.value = [];
    }
  }
}

async function submitEdit() {
  saving.value = true;
  try {
    const body: any = {
      checkin_date: editForm.checkin_date,
      expected_checkout_date: editForm.expected_checkout_date,
      belongings: editForm.belongings,
      notes: editForm.notes,
    };
    if (editTarget.value.boarding_type === 'home') {
      body.visit_time = editForm.visit_time;
      if (editForm.address_id) body.address_id = Number(editForm.address_id);
      body.errand_staff_id = editForm.errand_staff_id ? Number(editForm.errand_staff_id) : null;
    }
    // 仅在未分配笼位且房型确实变化时才提交 room_type_id（已分笼位不可更换房型）
    if (editTarget.value.boarding_type !== 'home' && !editTarget.value.cage_id && editForm.room_type_id && Number(editForm.room_type_id) !== Number(editTarget.value.room_type_id)) {
      body.room_type_id = editForm.room_type_id;
    }
    await put(`/api/boardings/${editTarget.value.id}`, body);
    toast('寄养单已更新');
    editTarget.value = null;
    await loadAll();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

// ---------- 确认 / 笼位 ----------
const confirmTarget = ref<any>(null);
const confirmCages = ref<any[]>([]);
const confirmCageId = ref<number | null>(null);

async function openConfirm(b: any) {
  confirmTarget.value = b;
  confirmCageId.value = null;
  if (b.boarding_type === 'home') {
    confirmCages.value = [];
    return;
  }
  try {
    const list = await get('/api/cages/status', { from: b.checkin_date, to: b.expected_checkout_date });
    confirmCages.value = list.filter((c: any) => c.room_type_id === b.room_type_id && c.status === 'idle');
  } catch (e) {
    confirmCages.value = [];
    toastError(e);
  }
}

async function submitConfirm() {
  saving.value = true;
  try {
    const isHome = confirmTarget.value.boarding_type === 'home';
    await post(`/api/boardings/${confirmTarget.value.id}/confirm`, isHome ? {} : { cage_id: confirmCageId.value });
    toast(isHome ? '上门寄养已确认' : '已确认并分配笼位');
    confirmTarget.value = null;
    await loadAll();
    window.dispatchEvent(new Event('zz:badges'));
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

// ---------- 入住 ----------
const checkinTarget = ref<any>(null);
const checkinForm = reactive({ deposit: '', method: '' });
const hasDeposit = computed(() => {
  const n = parseYuan(checkinForm.deposit || '0');
  return Number.isFinite(n) && n > 0;
});

async function openCheckin(b: any) {
  if (b.boarding_type === 'home') {
    const ok = await confirmDialog(`确认开始「${b.pet_name}」的上门寄养服务？`, { confirmText: '开始服务' });
    if (!ok) return;
    saving.value = true;
    try {
      await post(`/api/boardings/${b.id}/checkin`, {});
      toast('上门寄养服务已开始');
      await loadAll();
      window.dispatchEvent(new Event('zz:badges'));
    } catch (e) {
      toastError(e);
    } finally {
      saving.value = false;
    }
    return;
  }
  checkinTarget.value = b;
  checkinForm.deposit = '';
  checkinForm.method = methods.value[0]?.name || '现金';
}

async function openDetail(b: any) {
  try {
    detailTarget.value = await get(`/api/boardings/${b.id}`);
  } catch (e) {
    toastError(e);
  }
}

async function submitCheckin() {
  const cents = parseYuan(checkinForm.deposit || '0');
  if (!Number.isFinite(cents) || cents < 0) return toast('押金金额不正确', 'error');
  if (cents > 0 && !checkinForm.method) return toast('请选择押金收款方式', 'error');
  saving.value = true;
  try {
    await post(`/api/boardings/${checkinTarget.value.id}/checkin`, {
      deposit_cents: cents,
      deposit_method: cents > 0 ? checkinForm.method : undefined,
    });
    toast('已办理入住');
    checkinTarget.value = null;
    await loadAll();
    window.dispatchEvent(new Event('zz:badges'));
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function cancelBoarding(b: any) {
  const ok = await confirmDialog(`确认取消 ${b.pet_name} 的寄养单（${b.checkin_date} 至 ${b.expected_checkout_date}）？取消后笼位将释放。`, { danger: true, confirmText: '取消寄养单' });
  if (!ok) return;
  try {
    await post(`/api/boardings/${b.id}/cancel`, {});
    toast('寄养单已取消');
    await loadAll();
    window.dispatchEvent(new Event('zz:badges'));
  } catch (e) {
    toastError(e);
  }
}

// ---------- 护理记录 ----------
const logsTarget = ref<any>(null);
const logs = ref<any[]>([]);
const logsLoading = ref(false);
const savingLog = ref(false);
const logForm = reactive<any>({ food: '', water: '', walk: '', poop: '', mood: '', notes: '', visible: true, photos: [] as File[], videos: [] as File[] });

async function openLogs(b: any) {
  logsTarget.value = b;
  resetLogForm();
  await loadLogs();
}
async function openLogsById(id: number) {
  try {
    const b = await get(`/api/boardings/${id}`);
    await openLogs(b);
  } catch (e) {
    toastError(e);
  }
}
function resetLogForm() {
  logForm.food = '';
  logForm.water = '';
  logForm.walk = '';
  logForm.poop = '';
  logForm.mood = '';
  logForm.notes = '';
  logForm.visible = true;
  logForm.photos = [];
  logForm.videos = [];
}

async function loadLogs() {
  if (!logsTarget.value) return;
  logsLoading.value = true;
  try {
    logs.value = await get(`/api/boardings/${logsTarget.value.id}/logs`);
  } catch (e) {
    toastError(e);
  } finally {
    logsLoading.value = false;
  }
}

async function submitLog() {
  const hasContent = [logForm.food, logForm.water, logForm.walk, logForm.poop, logForm.mood, logForm.notes].some((v) => v.trim()) || logForm.photos.length > 0 || logForm.videos.length > 0;
  if (!hasContent) return toast('请至少填写一项护理内容或上传照片/视频', 'error');
  savingLog.value = true;
  try {
    const fd = buildCareFormData(
      {
        food: logForm.food || undefined,
        water: logForm.water || undefined,
        walk: logForm.walk || undefined,
        poop: logForm.poop || undefined,
        mood: logForm.mood || undefined,
        notes: logForm.notes || undefined,
        visible_to_customer: logForm.visible,
      },
      logForm.photos,
      logForm.videos
    );
    await post(`/api/boardings/${logsTarget.value.id}/logs`, fd);
    toast('护理记录已保存');
    resetLogForm();
    await loadLogs();
    await loadAll();
  } catch (e) {
    toastError(e);
  } finally {
    savingLog.value = false;
  }
}

async function removeLog(l: any) {
  const ok = await confirmDialog('确认删除这条护理记录？照片和视频会一并删除。', { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/boarding-logs/${l.id}`);
    toast('已删除');
    await loadLogs();
    await loadAll();
  } catch (e) {
    toastError(e);
  }
}

// ---------- 退房结算 ----------
const settleTarget = ref<any>(null);
const settleQuote = ref<any>(null);
const settleError = ref('');
const settling = ref(false);
const settleResult = ref<any>(null);
const settle = reactive<any>({ checkoutDate: '', daysOverride: '', rateYuan: '', manualYuan: '', extras: [], depositUsedYuan: '', refundMethod: '', payments: [{ method_name: '', amount: '' }], remark: '' });
const flatSkus = computed(() => products.value.flatMap((p: any) => p.skus.filter((s: any) => s.active && s.stock > 0).map((s: any) => ({ ...s, product_name: p.name }))));
const extraSkuId = ref<number | null>(null);
const extraRewardId = ref<number | null>(null);

async function openSettle(b: any) {
  settleTarget.value = b;
  settleQuote.value = null;
  settleError.value = '';
  settle.checkoutDate = today;
  settle.daysOverride = '';
  settle.rateYuan = '';
  settle.manualYuan = '';
  settle.extras = [];
  settle.depositUsedYuan = '';
  settle.refundMethod = methods.value[0]?.name || '';
  settle.payments = [{ method_name: methods.value[0]?.name || '现金', amount: '' }];
  settle.remark = '';
  extraSkuId.value = null;
  extraRewardId.value = null;
  try {
    const [pr, rw] = await Promise.all([get('/api/products'), get('/api/rewards')]);
    products.value = pr;
    rewards.value = rw;
  } catch { /* ignore */ }
  await quoteSettle(true);
}

function buildExtras() {
  return settle.extras.map((e: any) => (e.item_type === 'reward' ? { item_type: 'reward', reward_id: e.reward_id, qty: e.qty } : { item_type: 'product', sku_id: e.sku_id, qty: e.qty }));
}

let settleSeq = 0;
async function quoteSettle(resetDeposit = false) {
  if (!settleTarget.value) return;
  if (settleTarget.value.boarding_type !== 'home' && settle.checkoutDate && settle.checkoutDate < settleTarget.value.checkin_date) {
    settleSeq++;
    settleQuote.value = null;
    settleError.value = `退房日期不能早于入住日期（${settleTarget.value.checkin_date}）`;
    return;
  }
  const seq = ++settleSeq;
  try {
    const rateCents = settle.rateYuan !== '' && Number.isFinite(parseYuan(settle.rateYuan)) ? parseYuan(settle.rateYuan) : undefined;
    const body: any = {
      checkout_date: settle.checkoutDate || undefined,
      days_override: settle.daysOverride !== '' ? Number(settle.daysOverride) : undefined,
      rate_cents: rateCents,
      extras: buildExtras(),
      manual_discount_cents: parseYuan(settle.manualYuan || '0') || 0,
    };
    const r = await post(`/api/boardings/${settleTarget.value.id}/checkout-quote`, body);
    if (seq !== settleSeq) return;
    settleQuote.value = r;
    settleError.value = '';
    if (resetDeposit || settle.depositUsedYuan === '') {
      settle.depositUsedYuan = yuanNum(r.deposit_suggested_used_cents);
    } else {
      const used = parseYuan(settle.depositUsedYuan || '0');
      if (used > r.deposit_max_usable_cents) settle.depositUsedYuan = yuanNum(r.deposit_max_usable_cents);
    }
    syncSettlePayment();
  } catch (e: any) {
    if (seq !== settleSeq) return;
    settleQuote.value = null;
    settleError.value = e?.message || '计算失败';
  }
}

let settleTimer: any = null;
function quoteSettleDebounced() {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => quoteSettle(false), 250);
}

const settleDepositUsed = computed(() => {
  const q = settleQuote.value;
  if (!q) return 0;
  let used = parseYuan(settle.depositUsedYuan || '0');
  if (!Number.isFinite(used) || used < 0) used = 0;
  return Math.min(used, q.deposit_max_usable_cents);
});
const settleRefund = computed(() => (settleQuote.value ? settleQuote.value.deposit_cents - settleDepositUsed.value : 0));
const settlePayable = computed(() => (settleQuote.value ? settleQuote.value.total_cents - settleDepositUsed.value : 0));
const settlePaidSum = computed(() => settle.payments.reduce((a: number, p: any) => a + (Number.isFinite(parseYuan(p.amount)) ? parseYuan(p.amount) : 0), 0));
const settlePayDiff = computed(() => settlePayable.value - settlePaidSum.value);
const settleRedeemPoints = computed(() => (settleQuote.value?.lines || []).filter((l: any) => l.item_type === 'reward').reduce((a: number, l: any) => a + Number(l.points_cost || 0), 0));

function syncSettlePayment() {
  if (!settleQuote.value) return;
  const payable = settlePayable.value;
  if (payable <= 0) {
    settle.payments = [{ method_name: settle.payments[0]?.method_name || methods.value[0]?.name || '现金', amount: '' }];
    return;
  }
  if (settle.payments.length === 0) settle.payments = [{ method_name: methods.value[0]?.name || '现金', amount: '' }];
  if (settle.payments.length === 1) settle.payments[0].amount = yuanNum(payable);
}

function addExtraProduct() {
  const s = flatSkus.value.find((x: any) => x.id === extraSkuId.value);
  if (!s) return;
  const exist = settle.extras.find((e: any) => e.item_type === 'product' && e.sku_id === s.id);
  if (exist) exist.qty += 1;
  else settle.extras.push({ item_type: 'product', sku_id: s.id, qty: 1, name: s.product_name, spec: s.spec, price_cents: s.price_cents });
  extraSkuId.value = null;
  quoteSettle(false);
}

function addExtraReward() {
  const r = rewards.value.find((x: any) => x.id === extraRewardId.value);
  if (!r) return;
  const exist = settle.extras.find((e: any) => e.item_type === 'reward' && e.reward_id === r.id);
  if (exist) exist.qty += 1;
  else settle.extras.push({ item_type: 'reward', reward_id: r.id, qty: 1, name: r.name, spec: '', points_cost: r.points_cost });
  extraRewardId.value = null;
  quoteSettle(false);
}

function changeExtraQty(i: number, delta: number) {
  const e = settle.extras[i];
  const next = e.qty + delta;
  if (next <= 0) {
    settle.extras.splice(i, 1);
  } else {
    e.qty = Math.min(next, 99);
  }
  quoteSettle(false);
}

const canSettle = computed(() => {
  if (!settleQuote.value || settleError.value || settling.value) return false;
  if (settleRefund.value > 0 && !settle.refundMethod) return false;
  if (settlePayable.value > 0) {
    if (settle.payments.length === 0) return false;
    if (!settle.payments.every((p: any) => p.method_name && parseYuan(p.amount) > 0)) return false;
    if (settlePaidSum.value !== settlePayable.value) return false;
  }
  return true;
});

async function submitSettle() {
  if (!canSettle.value) return;
  if (settleTarget.value.boarding_type !== 'home' && settle.checkoutDate && settle.checkoutDate < settleTarget.value.checkin_date) {
    toast(`退房日期不能早于入住日期（${settleTarget.value.checkin_date}）`, 'error');
    return;
  }
  settling.value = true;
  try {
    const rateCents = settle.rateYuan !== '' && Number.isFinite(parseYuan(settle.rateYuan)) ? parseYuan(settle.rateYuan) : undefined;
    const pays = settlePayable.value > 0 ? settle.payments.map((p: any) => ({ method_name: p.method_name, amount_cents: parseYuan(p.amount) })) : [];
    const body: any = {
      checkout_date: settle.checkoutDate || undefined,
      days_override: settle.daysOverride !== '' ? Number(settle.daysOverride) : undefined,
      rate_cents: rateCents,
      extras: buildExtras(),
      manual_discount_cents: parseYuan(settle.manualYuan || '0') || 0,
      deposit_used_cents: settleDepositUsed.value,
      deposit_refund_method: settleRefund.value > 0 ? settle.refundMethod : undefined,
      payments: pays,
      remark: settle.remark || undefined,
    };
    const r = await post(`/api/boardings/${settleTarget.value.id}/settle`, body);
    settleTarget.value = null;
    settleQuote.value = null;
    settleResult.value = r;
    toast(settleResult.value?.order?.boarding?.boarding_type === 'home' ? '上门寄养已结算并完成' : '寄养已结算并退房');
    await loadAll();
    window.dispatchEvent(new Event('zz:badges'));
  } catch (e) {
    toastError(e);
  } finally {
    settling.value = false;
  }
}

function printSettleResult() {
  if (!settleResult.value) return;
  const { title, html } = buildOrderReceipt(store.storeInfo || {}, settleResult.value.order);
  printHtml(title, html);
}

// ---------- 房型与笼位管理 ----------
const roomForm = ref<any>(null);
const cageForm = ref<any>(null);

function openRoomForm(r?: any) {
  roomForm.value = r
    ? { id: r.id, name: r.name, price: yuanNum(r.daily_price_cents), sort_order: String(r.sort_order ?? 0), description: r.description || '', discount_eligible: r.discount_eligible, active: r.active }
    : { id: null, name: '', price: '', sort_order: '0', description: '', discount_eligible: true, active: true };
}

async function submitRoomForm() {
  const f = roomForm.value;
  const price = parseYuan(f.price);
  if (!f.name) return toast('请输入房型名称', 'error');
  if (!Number.isFinite(price) || price < 0) return toast('请输入正确的价格', 'error');
  saving.value = true;
  try {
    const body = {
      name: f.name,
      daily_price_cents: price,
      sort_order: Number(f.sort_order) || 0,
      description: f.description || undefined,
      discount_eligible: f.discount_eligible,
      active: f.active,
    };
    if (f.id) await put(`/api/room-types/${f.id}`, body);
    else await post('/api/room-types', body);
    toast('房型已保存');
    roomForm.value = null;
    await loadAll();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function deleteRoom(r: any) {
  const ok = await confirmDialog(`确认删除房型「${r.name}」？已有笼位或寄养记录的房型不能删除，可改为停用。`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/room-types/${r.id}`);
    toast('房型已删除');
    await loadAll();
  } catch (e) {
    toastError(e);
  }
}

function openCageForm(c?: any) {
  cageForm.value = c
    ? { id: c.id, code: c.code, room_type_id: c.room_type_id, sort_order: String(c.sort_order ?? 0), note: c.note || '', disabled: c.disabled }
    : { id: null, code: '', room_type_id: null, sort_order: '0', note: '', disabled: false };
}

async function submitCageForm() {
  const f = cageForm.value;
  if (!f.code) return toast('请输入笼位编号', 'error');
  if (!f.room_type_id) return toast('请选择所属房型', 'error');
  saving.value = true;
  try {
    const body = { code: f.code, room_type_id: f.room_type_id, sort_order: Number(f.sort_order) || 0, note: f.note || undefined, disabled: f.disabled };
    if (f.id) await put(`/api/cages/${f.id}`, body);
    else await post('/api/cages', body);
    toast('笼位已保存');
    cageForm.value = null;
    await loadAll();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function deleteCage(c: any) {
  const ok = await confirmDialog(`确认删除笼位「${c.code}」？已有寄养记录的笼位不能删除，可改为停用。`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/cages/${c.id}`);
    toast('笼位已删除');
    await loadAll();
  } catch (e) {
    toastError(e);
  }
}

// 房型定时任务轮询以免状态陈旧？不需要。

onMounted(async () => {
  await loadAll();
  const openId = Number(route.query.open);
  if (openId > 0 && !openedFromQuery) {
    openedFromQuery = true;
    await openLogsById(openId);
  }
  if (tab.value === 'manage' && !isOwner.value) tab.value = 'pending';
});
</script>
