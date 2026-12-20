<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">会员卡</div>
        <div class="page-sub">会员卡绑定宠物（一宠一会员）· 折扣按工作日 / 节假日区分 · 同一主人同档第 2、4… 张开卡可享开卡折扣</div>
      </div>
      <div class="row gap8">
        <button class="btn btn-ghost btn-sm" @click="loadAll"><Icon name="refresh" :size="15" /> 刷新</button>
        <button class="btn btn-primary" @click="openNewOrder()"><Icon name="card" :size="15" /> 开卡 / 续费 / 升级</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab" :class="{ active: tab === 'cards' }" @click="tab = 'cards'">会员卡<span class="cnt">{{ memberships.length }}</span></button>
      <button class="tab" :class="{ active: tab === 'orders' }" @click="tab = 'orders'; loadOrders()">
        会员卡订单<span v-if="pendingOrderCount" class="cnt" style="background: var(--accent-soft); color: var(--accent-ink)">{{ pendingOrderCount }}</span>
      </button>
      <button v-if="isOwner" class="tab" :class="{ active: tab === 'plans' }" @click="tab = 'plans'">卡种管理</button>
    </div>

    <!-- ============ 会员卡列表 ============ -->
    <template v-if="tab === 'cards'">
      <div class="row gap8 mb12">
        <div class="input-group" style="max-width: 320px">
          <input v-model.trim="cardQ" class="input input-sm" placeholder="卡号 / 卡种 / 宠物 / 客户 / 手机号" @keyup.enter="loadCards" />
          <button class="addon" style="cursor: pointer" @click="loadCards"><Icon name="search" :size="14" /></button>
        </div>
        <select v-model="cardStatus" class="select select-sm" style="width: 130px" @change="loadCards">
          <option value="">全部状态</option>
          <option value="active">生效中</option>
          <option value="disabled">已停用</option>
          <option value="upgraded">已升级</option>
        </select>
        <button v-if="filterCustomer" class="chip active" @click="clearCustomerFilter">仅看客户：{{ filterCustomer }} <button>×</button></button>
        <span class="small muted">共 {{ filteredCards.length }} 张</span>
      </div>
      <Skeleton v-if="loadingCards && memberships.length === 0" type="cards" :cards="6" />
      <div v-else-if="filteredCards.length === 0" class="card card-pad empty">没有符合条件的会员卡</div>
      <div v-else class="grid-3">
        <div v-for="m in filteredCards" :key="m.id" class="col gap8" style="gap: 6px">
          <MemberCard
            :plan-name="m.plan_name"
            :level="m.plan_level"
            :pet-name="m.pet_name"
            :member-no="m.member_no"
            :weekday-bp="m.weekday_discount_bp"
            :holiday-bp="m.holiday_discount_bp"
            :expires-at="m.expires_at"
            :state="m.state"
          />
          <div class="card card-pad" style="padding: 10px 12px; border-radius: 11px">
            <div class="between">
              <div class="sm">
                <div class="bold">{{ m.customer_name }} <span class="num muted" style="font-weight: 400">{{ m.customer_phone }}</span></div>
                <div class="small muted">
                  生效 {{ m.start_at }}<template v-if="m.expires_at"> · 到期 {{ m.expires_at }}<template v-if="m.state === 'active' && m.days_left !== null">（剩 {{ m.days_left }} 天）</template></template>
                  · {{ m.state === 'expired' ? '已过期' : m.state === 'active' ? '生效中' : m.state === 'disabled' ? '已停用' : '已升级' }}
                </div>
              </div>
              <div class="row gap4 nowrap">
                <button class="btn btn-soft btn-xs" @click="openCardDetail(m.id)">详情</button>
                <button v-if="isOwner && m.state === 'active'" class="btn btn-danger-ghost btn-xs" @click="disableCard(m)">停用</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- ============ 订单 ============ -->
    <template v-else-if="tab === 'orders'">
      <div class="row gap8 mb12">
        <div class="input-group" style="max-width: 300px">
          <input v-model.trim="orderQ" class="input input-sm" placeholder="订单号 / 客户 / 手机号 / 宠物" @keyup.enter="loadOrders" />
          <button class="addon" style="cursor: pointer" @click="loadOrders"><Icon name="search" :size="14" /></button>
        </div>
        <select v-model="orderStatus" class="select select-sm" style="width: 130px" @change="loadOrders">
          <option value="">全部状态</option>
          <option value="pending_payment">待付款</option>
          <option value="paid">已付款</option>
          <option value="cancelled">已取消</option>
          <option value="expired">已过期</option>
        </select>
        <span class="small muted">共 {{ orders.length }} 条</span>
      </div>
      <Skeleton v-if="loadingOrders && orders.length === 0" type="table" :rows="6" />
      <div v-else-if="orders.length === 0" class="card card-pad empty">暂无会员卡订单</div>
      <div v-else class="table-wrap card">
        <table class="tbl">
          <thead>
            <tr><th>订单号</th><th>类型</th><th>客户 / 宠物</th><th>卡种</th><th class="right">应收</th><th>状态</th><th>下单 / 支付时间</th><th></th></tr>
          </thead>
          <tbody>
            <tr v-for="o in orders" :key="o.id">
              <td class="num">{{ o.order_no }}<div v-if="o.source === 'pwa'" class="small muted">客户线上</div></td>
              <td><span class="badge badge-soft">{{ WITHDRAW_LABELS[o.order_type] || o.order_type }}</span></td>
              <td>{{ o.customer_name }}<div class="small muted num">{{ o.customer_phone }} · {{ o.pet_name }}</div></td>
              <td>
                {{ o.plan_name }}
                <div v-if="o.order_type === 'upgrade' && o.from_plan_name" class="small muted">由 {{ o.from_plan_name }} 升级</div>
                <div v-if="Number(o.discount_cents) > 0" class="small text-accent">开卡折扣 -{{ yuan(o.discount_cents) }}</div>
              </td>
              <td class="right num bold">{{ yuan(o.payable_cents) }}<div v-if="Number(o.discount_cents) > 0" class="small muted" style="text-decoration: line-through; font-weight: 400">{{ yuan(o.original_price_cents) }}</div></td>
              <td>
                <span class="badge" :class="orderBadge(o.state)">{{ stateLabel(o.state) }}</span>
              </td>
              <td class="small num muted">{{ shortTime(o.created_at) }}<template v-if="o.paid_at"><br />{{ shortTime(o.paid_at) }}</template></td>
              <td class="right nowrap">
                <template v-if="o.state === 'pending_payment'">
                  <button class="btn btn-primary btn-xs" @click="openPay(o)">确认收款</button>
                  <button class="btn btn-danger-ghost btn-xs" @click="cancelOrder(o)">取消</button>
                </template>
                <template v-else-if="o.state === 'paid'">
                  <button class="btn btn-soft btn-xs" @click="reprintVoucher(o)"><Icon name="print" :size="12" /> 凭证</button>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- ============ 卡种管理 ============ -->
    <template v-else-if="tab === 'plans'">
      <div class="between mb12">
        <span class="small muted">卡种售价、折扣、有效期与开卡折扣规则（开卡订单会锁定下单时的卡种快照）</span>
        <button class="btn btn-primary btn-sm" @click="openPlanForm()"><Icon name="plus" :size="14" /> 新增卡种</button>
      </div>
      <div class="grid-3">
        <div v-for="p in plans" :key="p.id" class="card card-pad">
          <div class="between mb8">
            <div class="bold" style="font-size: 16px">{{ p.name }} <span class="badge badge-muted">等级 {{ p.level }}</span> <span class="badge" :class="p.active ? 'badge-ok' : 'badge-muted'">{{ p.active ? '启用' : '停用' }}</span></div>
            <div class="row gap4 nowrap">
              <button class="btn btn-ghost btn-xs" @click="openPlanForm(p)">编辑</button>
              <button class="btn btn-danger-ghost btn-xs" @click="deletePlan(p)">删除</button>
            </div>
          </div>
          <div class="num bold" style="font-size: 22px">{{ yuan(p.price_cents) }}<span class="small muted" style="font-weight: 400"> / {{ p.duration_months === null ? '永久有效' : p.duration_months + ' 个月' }}</span></div>
          <dl class="kv mt8">
            <dt>工作日折扣</dt><dd>{{ bpLabel(p.weekday_discount_bp) }}（{{ p.weekday_discount_bp }} bp）</dd>
            <dt>节假日折扣</dt><dd>{{ bpLabel(p.holiday_discount_bp) }}（{{ p.holiday_discount_bp }} bp）</dd>
            <dt>开卡折扣</dt>
            <dd>
              <template v-if="p.opening_discount_type === 'none'">不设开卡折扣</template>
              <template v-else-if="p.opening_discount_type === 'rate'">第 2、4… 张开卡按 {{ bpLabel(p.opening_discount_value) }} 收取（-{{ yuan(p.price_cents - Math.round(p.price_cents * p.opening_discount_value / 10000)) }}）</template>
              <template v-else>第 2、4… 张开卡立减 {{ yuan(p.opening_discount_value) }}</template>
            </dd>
          </dl>
          <div v-if="p.description" class="small muted mt8">{{ p.description }}</div>
        </div>
      </div>
    </template>

    <!-- ============ 会员卡详情 ============ -->
    <Modal v-if="cardDetail" :title="`会员卡 ${cardDetail.member_no} · ${cardDetail.plan_name}`" size="lg" @close="cardDetail = null">
      <div class="grid-2" style="align-items: start">
        <div class="col gap12">
          <MemberCard
            :plan-name="cardDetail.plan_name"
            :level="cardDetail.plan_level"
            :pet-name="cardDetail.pet_name"
            :member-no="cardDetail.member_no"
            :weekday-bp="cardDetail.weekday_discount_bp"
            :holiday-bp="cardDetail.holiday_discount_bp"
            :expires-at="cardDetail.expires_at"
            :state="cardDetail.state"
          />
          <dl class="kv">
            <dt>绑定宠物</dt><dd>{{ cardDetail.pet_name }}（主人 {{ cardDetail.customer_name }} · <span class="num">{{ cardDetail.customer_phone }}</span>）</dd>
            <dt>状态</dt><dd>{{ cardDetail.state === 'active' ? '生效中' + (cardDetail.days_left !== null ? `（剩 ${cardDetail.days_left} 天）` : '（永久有效）') : cardDetail.state === 'expired' ? '已过期' : cardDetail.state === 'disabled' ? '已停用' : '已升级' }}</dd>
            <dt>生效日期</dt><dd class="num">{{ cardDetail.start_at }}</dd>
            <dt>到期日期</dt><dd class="num">{{ cardDetail.expires_at || '永久有效' }}</dd>
            <dt>开卡金额</dt><dd class="num">{{ yuan(cardDetail.price_cents) }}</dd>
            <dt v-if="cardDetail.note">备注</dt><dd v-if="cardDetail.note">{{ cardDetail.note }}</dd>
          </dl>
          <div v-if="isOwner && cardDetail.state === 'active'" class="row gap8">
            <button class="btn btn-danger-ghost btn-sm" @click="disableCard(cardDetail)">停用该会员卡</button>
          </div>
        </div>
        <div>
          <div class="label mb8">相关订单</div>
          <div v-if="cardDetail.orders.length === 0" class="empty">暂无订单记录</div>
          <div v-for="o in cardDetail.orders" :key="o.id" class="list-row">
            <div>
              <div class="sm"><span class="badge badge-soft">{{ WITHDRAW_LABELS[o.order_type] || o.order_type }}</span> <span class="num">{{ o.order_no }}</span></div>
              <div class="small muted num">{{ o.created_at }}{{ o.paid_at ? ' · 付款 ' + o.paid_at : '' }}{{ o.payment_method ? ' · ' + o.payment_method : '' }}</div>
            </div>
            <div class="right">
              <div class="num bold">{{ yuan(o.payable_cents) }}</div>
              <span class="badge" :class="orderBadge(o.state)">{{ stateLabel(o.state) }}</span>
            </div>
          </div>
        </div>
      </div>
    </Modal>

    <!-- ============ 开卡订单向导弹窗 ============ -->
    <Modal v-if="orderOpen" :title="step === 'form' ? '开卡 / 续费 / 升级' : step === 'pay' ? '确认收款' : '会员卡已激活'" :size="step === 'form' ? 'lg' : 'md'" @close="closeOrderModal">
      <!-- 步骤 1：填写 -->
      <template v-if="step === 'form'">
        <div class="col gap12">
          <div v-if="!nf.customer" class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
            <input v-model.trim="custQuery" class="input input-sm mb8" placeholder="输入姓名或手机号搜索客户" @input="searchCustomers" />
            <div class="row gap6">
              <button v-for="c in custResults" :key="c.id" type="button" class="chip" @click="pickCustomer(c)">
                {{ c.name }} <span class="muted num">{{ c.phone }}</span>
              </button>
              <span v-if="custResults.length === 0" class="small muted">未找到客户</span>
            </div>
          </div>
          <div v-else class="card card-pad" style="box-shadow: none; background: var(--surface-2)">
            <div class="between">
              <span class="sm">客户：<b>{{ nf.customer.name }}</b> <span class="num muted">{{ nf.customer.phone }}</span> · 宠物：{{ nf.customer.pets.map((p: any) => p.name).join('、') || '暂无' }}</span>
              <button class="btn btn-ghost btn-xs" @click="nf.customer = null">更换客户</button>
            </div>
          </div>

          <template v-if="nf.customer">
            <div class="form-grid">
              <div class="field">
                <label>绑定宠物 <span class="req">*</span></label>
                <select v-model="nf.pet_id" class="select" @change="onPetChange">
                  <option :value="null">请选择宠物</option>
                  <option v-for="p in nf.customer.pets" :key="p.id" :value="p.id">{{ p.name }}</option>
                </select>
              </div>
              <div class="field">
                <label>业务类型</label>
                <div class="seg" style="width: fit-content">
                  <button type="button" :class="{ active: nf.order_type === 'new' }" @click="setOrderType('new')">开卡</button>
                  <button type="button" :class="{ active: nf.order_type === 'renewal' }" @click="setOrderType('renewal')">续费</button>
                  <button type="button" :class="{ active: nf.order_type === 'upgrade' }" @click="setOrderType('upgrade')">升级</button>
                </div>
              </div>
            </div>

            <div v-if="nf.order_type === 'upgrade'" class="field">
              <label>要升级的原会员卡 <span class="req">*</span></label>
              <select v-model="nf.from_membership_id" class="select" @change="doQuote">
                <option :value="null">请选择原会员卡</option>
                <option v-for="m in upgradeableCards" :key="m.id" :value="m.id">
                  {{ m.plan_name }}（{{ bpLabel(m.weekday_discount_bp) }}/{{ bpLabel(m.holiday_discount_bp) }}，{{ m.expires_at ? '至 ' + m.expires_at : '永久' }}）
                </option>
              </select>
              <div v-if="upgradeableCards.length === 0" class="hint">该宠物没有可升级的生效中会员卡</div>
              <div v-else class="hint">升级只能选择更高档位的卡种，立即可用；新卡到期日 = 原卡到期日 + 新卡时长（任一为永久则永久）。</div>
            </div>

            <div v-if="nf.order_type === 'renewal' && nf.pet_id" class="field">
              <label>续费的原会员卡 <span class="req">*</span></label>
              <select v-model="nf.from_membership_id" class="select" @change="doQuote">
                <option :value="null">请选择原会员卡（同卡种）</option>
                <option v-for="m in renewableCards" :key="m.id" :value="m.id">
                  {{ m.plan_name }}（{{ m.expires_at ? '至 ' + m.expires_at : '永久' }}）
                </option>
              </select>
              <div v-if="renewableCards.length === 0" class="hint">该宠物没有可续费的会员卡（已过期的卡也可续费，从当天起算）</div>
              <div v-else class="hint">续费保持原卡种；未过期则从原到期日顺延，已过期则从今天起算；续费不享开卡折扣。</div>
            </div>

            <div class="field">
              <label>选择卡种 <span class="req">*</span></label>
              <div class="grid-2" style="gap: 10px">
                <button
                  v-for="p in selectablePlans"
                  :key="p.id"
                  type="button"
                  class="cat-item"
                  :class="{ disabled: p.disabled }"
                  :style="nf.plan_id === p.id ? 'border-color: var(--primary); box-shadow: 0 0 0 3px rgba(22,122,109,.12)' : ''"
                  :disabled="p.disabled"
                  @click="selectPlan(p.id)"
                >
                  <div class="ci-name">{{ p.name }} <span class="pill-tag">等级 {{ p.level }}</span></div>
                  <div class="ci-meta">工作日 {{ bpLabel(p.weekday_discount_bp) }} · 节假日 {{ bpLabel(p.holiday_discount_bp) }}</div>
                  <div class="ci-meta">{{ p.duration_months === null ? '永久有效' : `有效期 ${p.duration_months} 个月` }}</div>
                  <div class="ci-price">{{ yuan(p.price_cents) }}</div>
                </button>
              </div>
            </div>

            <div v-if="quoteError" style="color: var(--danger); background: var(--danger-soft); padding: 8px 12px; border-radius: 10px; font-size: 13px">{{ quoteError }}</div>
            <div v-if="quote" class="receipt-panel" style="box-shadow: none">
              <div class="receipt-title"><h3>{{ WITHDRAW_LABELS[quote.order_type] }} · {{ quote.plan_name }}</h3></div>
              <div class="sum-row"><span>{{ quote.order_type === 'upgrade' ? '升级补差价' : '卡费原价' }}</span><span class="v">{{ yuan(quote.original_price_cents) }}</span></div>
              <div v-if="quote.discount_cents > 0" class="sum-row minus">
                <span>开卡折扣（同档第 {{ (quote.same_tier_count_before || 0) + 1 }} 张，{{ quote.opening_discount_type === 'rate' ? bpLabel(quote.opening_discount_value) : '直减' }}）</span>
                <span class="v">-{{ yuan(quote.discount_cents) }}</span>
              </div>
              <div class="dashed"></div>
              <div class="sum-total"><span class="lbl">应收</span><span class="amt">{{ yuan(quote.payable_cents) }}</span></div>
              <div class="small muted mt8">
                {{ quote.order_type === 'new' ? '开卡后立即生效，' : quote.order_type === 'renewal' ? '续费后到期日：' : '升级后新卡到期日：' }}
                {{ quote.expires_preview_text }}
                <template v-if="quote.current_expires_at && quote.order_type !== 'new'">（原到期日 {{ quote.current_expires_at }}）</template>
              </div>
              <div v-if="quote.warnings && quote.warnings.length" class="hint mt4 text-warning">⚠ {{ quote.warnings.join('；') }}</div>
              <div v-if="quote.order_type === 'new' && quote.same_tier_count_before !== null" class="hint mt4">
                该客户名下已有 {{ quote.same_tier_count_before }} 张同档有效卡；新卡为该档第 {{ quote.same_tier_count_before + 1 }} 张{{ quote.is_even_same_tier ? '（偶数张，享受开卡折扣）' : '（奇数张，无开卡折扣）' }}。折扣在创建订单时锁定。
              </div>
            </div>
            <div class="field">
              <label>备注</label>
              <input v-model.trim="nf.note" class="input input-sm" maxlength="200" placeholder="选填" />
            </div>
          </template>
        </div>
      </template>

      <!-- 步骤 2：收款 -->
      <template v-else-if="step === 'pay'">
        <div v-if="curOrder" class="col gap12">
          <div class="receipt-panel" style="box-shadow: none">
            <div class="receipt-title"><h3>{{ WITHDRAW_LABELS[curOrder.order_type] }} · {{ curOrder.plan_name }}</h3><span class="badge badge-warn">待付款</span></div>
            <div class="sum-row"><span>{{ curOrder.customer_name }} · {{ curOrder.pet_name }}</span><span class="small muted num">{{ curOrder.order_no }}</span></div>
            <div class="sum-row mt8"><span>{{ curOrder.order_type === 'upgrade' ? '升级补差价' : '卡费原价' }}</span><span class="v">{{ yuan(curOrder.original_price_cents) }}</span></div>
            <div v-if="Number(curOrder.discount_cents) > 0" class="sum-row minus"><span>开卡折扣</span><span class="v">-{{ yuan(curOrder.discount_cents) }}</span></div>
            <div class="dashed"></div>
            <div class="sum-total"><span class="lbl">应收</span><span class="amt">{{ yuan(curOrder.payable_cents) }}</span></div>
            <div class="small muted mt4">有效期预览：{{ curOrder.plan_duration_months === null ? '永久有效' : curOrder.plan_duration_months + ' 个月' }}<template v-if="curOrder.expire_at"> · 超时未支付将于 {{ shortTime(curOrder.expire_at) }} 自动取消</template></div>
          </div>
          <div class="field">
            <label>收款方式 <span class="req">*</span></label>
            <div class="pay-method-grid">
              <button v-for="m in methods" :key="m.id" type="button" class="pay-method-btn" :class="{ active: payMethod === m.name }" @click="payMethod = m.name">{{ m.name }}</button>
            </div>
          </div>
          <div class="hint">确认已收到客户款项后点击「确认收款」，系统将立即激活会员卡并通知客户。</div>
        </div>
      </template>

      <!-- 步骤 3：完成 -->
      <template v-else>
        <div class="center" style="padding: 6px 0 4px">
          <div style="width: 54px; height: 54px; border-radius: 50%; background: var(--ok-soft); color: var(--ok); display: grid; place-items: center; margin: 0 auto 10px"><Icon name="check" :size="28" /></div>
          <div class="bold" style="font-size: 17px">{{ WITHDRAW_LABELS[paidOrder?.order_type || 'new'] }}成功</div>
          <div class="small muted mt4">{{ paidOrder?.customer_name }} · {{ paidOrder?.pet_name }} · {{ paidOrder?.plan_name }} · 实收 {{ yuan(paidOrder?.payable_cents) }}（{{ paidOrder?.payment_method }}）</div>
          <div v-if="payWarning" class="mt8" style="color: var(--warning-ink); background: var(--warning-soft); padding: 8px 10px; border-radius: 10px; font-size: 13px">{{ payWarning }}</div>
        </div>
      </template>
      <template #foot>
        <template v-if="step === 'form'">
          <button class="btn" @click="closeOrderModal">取消</button>
          <button class="btn btn-primary" :disabled="!canCreate || creating" @click="createOrder">{{ creating ? '正在创建…' : quote ? `创建订单（应收 ${yuan(quote.payable_cents)}）` : '创建订单' }}</button>
        </template>
        <template v-else-if="step === 'pay'">
          <button class="btn btn-danger-ghost" :disabled="paying" @click="cancelCurOrder">取消订单</button>
          <div class="grow"></div>
          <button class="btn btn-primary" :disabled="!payMethod || paying" @click="payCurOrder">{{ paying ? '处理中…' : '确认收款并激活' }}</button>
        </template>
        <template v-else>
          <button class="btn" @click="printVoucher"><Icon name="print" :size="15" /> 打印会员凭证</button>
          <button class="btn btn-primary" @click="closeOrderModal">完成</button>
        </template>
      </template>
    </Modal>

    <!-- ============ 卡种表单 ============ -->
    <Modal v-if="planForm" :title="planForm.id ? '编辑卡种' : '新增卡种'" size="md" @close="planForm = null">
      <div class="form-grid">
        <div class="field"><label>名称 <span class="req">*</span></label><input v-model.trim="planForm.name" class="input" maxlength="40" placeholder="如 银卡" /></div>
        <div class="field"><label>等级 <span class="req">*</span></label><input v-model="planForm.level" class="input" inputmode="numeric" placeholder="1 起，越高档位越高" /><div class="hint">升级只能升到等级更高的卡种</div></div>
        <div class="field"><label>售价（元）<span class="req">*</span></label><input v-model="planForm.price" class="input" inputmode="decimal" /></div>
        <div class="field"><label>有效期（月）</label><input v-model="planForm.months" class="input" inputmode="numeric" placeholder="留空 = 永久有效" /></div>
        <div class="field"><label>工作日折扣（折）<span class="req">*</span></label><input v-model="planForm.weekdayZhe" class="input" inputmode="decimal" placeholder="如 9.5 表示 9.5 折" /><div class="hint">10 = 不打折；8.5 = 85 折</div></div>
        <div class="field"><label>节假日折扣（折）<span class="req">*</span></label><input v-model="planForm.holidayZhe" class="input" inputmode="decimal" placeholder="如 9.8 表示 9.8 折" /></div>
        <div class="field">
          <label>开卡折扣类型</label>
          <select v-model="planForm.opening_type" class="select">
            <option value="none">不设开卡折扣</option>
            <option value="rate">按折扣率（折）</option>
            <option value="amount">固定立减（元）</option>
          </select>
        </div>
        <div v-if="planForm.opening_type !== 'none'" class="field">
          <label>{{ planForm.opening_type === 'rate' ? '开卡折扣（折）' : '立减金额（元）' }}</label>
          <input v-model="planForm.opening_value" class="input" inputmode="decimal" :placeholder="planForm.opening_type === 'rate' ? '如 9 = 9 折' : '如 20 = 立减 20 元'" />
        </div>
        <div class="field span2">
          <div class="hint">开卡折扣规则：同一客户名下同一卡种的有效会员卡（未过期、未停用、未升级）数量为奇数时，下一张（第 2、4、6… 张）新开卡享开卡折扣；续费与升级不享开卡折扣。积分不参与卡费。</div>
        </div>
        <div class="field span2"><label>说明</label><input v-model.trim="planForm.description" class="input" maxlength="500" placeholder="选填，展示给客户" /></div>
        <div class="field"><label>排序</label><input v-model="planForm.sort_order" class="input" inputmode="numeric" placeholder="0" /></div>
        <div class="field" style="justify-content: flex-end"><label class="check"><input type="checkbox" v-model="planForm.active" /><span>启用该卡种</span></label></div>
      </div>
      <template #foot>
        <button class="btn" @click="planForm = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitPlanForm">保存</button>
      </template>
    </Modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { get, post, put, del } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { yuan, shortTime, parseYuan, bpLabel, WITHDRAW_LABELS, MEMBER_ORDER_STATUS_LABELS } from '../utils/format';
import { buildMemberReceipt, printHtml } from '../utils/print';
import Modal from '../components/Modal.vue';
import Icon from '../components/Icon.vue';
import MemberCard from '../components/MemberCard.vue';
import Skeleton from '../components/Skeleton.vue';

const route = useRoute();
const isOwner = computed(() => store.user?.role === 'owner');

const tab = ref<'cards' | 'orders' | 'plans'>(route.query.tab === 'orders' ? 'orders' : 'cards');
const memberships = ref<any[]>([]);
const orders = ref<any[]>([]);
const plans = ref<any[]>([]);
const methods = ref<any[]>([]);
const cardQ = ref('');
const cardStatus = ref('');
const filterCustomerId = ref<number | null>(null);
const filterCustomer = ref('');
const orderQ = ref('');
const orderStatus = ref('');
const saving = ref(false);
const loadingCards = ref(true);
const loadingOrders = ref(true);

const filteredCards = computed(() => {
  let list = memberships.value;
  if (filterCustomerId.value) list = list.filter((m) => m.customer_id === filterCustomerId.value);
  if (cardStatus.value) list = list.filter((m) => (cardStatus.value === 'active' ? m.state === 'active' : m.state === cardStatus.value));
  return list;
});

const pendingOrderCount = computed(() => orders.value.filter((o) => o.state === 'pending_payment').length);

function clearCustomerFilter() {
  filterCustomerId.value = null;
  filterCustomer.value = '';
}
function stateLabel(s: string) {
  return MEMBER_ORDER_STATUS_LABELS[s] || s;
}
function orderBadge(s: string) {
  return { pending_payment: 'badge-warn', paid: 'badge-ok', cancelled: 'badge-muted', expired: 'badge-muted' }[s] || 'badge-muted';
}

async function loadCards() {
  loadingCards.value = true;
  try {
    memberships.value = await get('/api/memberships', { q: cardQ.value, status: cardStatus.value });
  } catch (e) {
    toastError(e);
  } finally {
    loadingCards.value = false;
  }
}
async function loadOrders() {
  loadingOrders.value = true;
  try {
    orders.value = await get('/api/member-orders', { status: orderStatus.value, q: orderQ.value });
  } catch (e) {
    toastError(e);
  } finally {
    loadingOrders.value = false;
  }
  window.dispatchEvent(new Event('zz:badges'));
}
async function loadPlans() {
  if (!isOwner.value) return;
  try {
    plans.value = await get('/api/member-plans', { include_inactive: 1 });
  } catch (e) {
    toastError(e);
  }
}
async function loadAll() {
  await Promise.all([loadCards(), loadOrders(), loadPlans()]);
  if (!methods.value.length) {
    try {
      methods.value = await get('/api/payment-methods');
    } catch { /* ignore */ }
  }
}

// ---------- 会员卡详情 / 停用 ----------
const cardDetail = ref<any>(null);
async function openCardDetail(id: number) {
  try {
    cardDetail.value = await get(`/api/memberships/${id}`);
  } catch (e) {
    toastError(e);
  }
}
async function disableCard(m: any) {
  const ok = await confirmDialog(`确认停用 ${m.pet_name || ''} 的${m.plan_name}（${m.member_no}）？停用后消费不再享受会员折扣，记录保留且不能续费/升级。`, { danger: true, confirmText: '停用会员卡' });
  if (!ok) return;
  try {
    await post(`/api/memberships/${m.id}/disable`, { note: '门店停用' });
    toast('会员卡已停用，已通知客户');
    cardDetail.value = null;
    await loadCards();
  } catch (e) {
    toastError(e);
  }
}

// ---------- 订单收款 / 取消 / 凭证 ----------
const payMethod = ref('');
function openPay(o: any) {
  curOrder.value = o;
  payMethod.value = methods.value[0]?.name || '现金';
  step.value = 'pay';
  orderOpen.value = true;
}
async function cancelOrder(o: any) {
  const ok = await confirmDialog(`确认取消订单 ${o.order_no}（${o.customer_name} · ${o.plan_name}，应收 ${yuan(o.payable_cents)}）？`, { danger: true, confirmText: '取消订单' });
  if (!ok) return;
  try {
    await post(`/api/member-orders/${o.id}/cancel`, { reason: '门店取消' });
    toast('订单已取消');
    await loadOrders();
  } catch (e) {
    toastError(e);
  }
}
async function reprintVoucher(o: any) {
  try {
    const detail = await get(`/api/member-orders/${o.id}`);
    const { title, html } = buildMemberReceipt(store.storeInfo || {}, detail);
    printHtml(title, html);
  } catch (e) {
    toastError(e);
  }
}

// ---------- 开卡订单向导 ----------
const orderOpen = ref(false);
const step = ref<'form' | 'pay' | 'done'>('form');
const nf = reactive<any>({ customer: null, pet_id: null, order_type: 'new', plan_id: null, from_membership_id: null, note: '' });
const custQuery = ref('');
const custResults = ref<any[]>([]);
const custMemberships = ref<any[]>([]);
const quote = ref<any>(null);
const quoteError = ref('');
const creating = ref(false);
const paying = ref(false);
const curOrder = ref<any>(null);
const paidOrder = ref<any>(null);
const payWarning = ref('');

const upgradeableCards = computed(() => custMemberships.value.filter((m) => m.pet_id === nf.pet_id && m.state === 'active'));
const selectedFrom = computed(() => custMemberships.value.find((m) => m.id === nf.from_membership_id) || null);
// 续费按原始 status 过滤：已过期（state==='expired'）的有效卡仍可从当天起续费
const renewableSourceCards = computed(() => custMemberships.value.filter((m) => m.pet_id === nf.pet_id && m.status === 'active'));
const renewableCards = computed(() => {
  if (nf.plan_id) return renewableSourceCards.value.filter((m) => m.plan_id === nf.plan_id);
  return renewableSourceCards.value;
});
const selectablePlans = computed(() => {
  return plans.value
    .filter((p) => p.active)
    .map((p) => {
      let disabled = false;
      if (nf.order_type === 'upgrade') {
        disabled = !selectedFrom.value || p.level <= selectedFrom.value.plan_level || p.id === selectedFrom.value.plan_id;
      }
      if (nf.order_type === 'renewal') {
        disabled = !renewableCards.value.some((m) => m.plan_id === p.id);
      }
      return { ...p, disabled };
    });
});
const canCreate = computed(() => !!(nf.customer && nf.pet_id && nf.plan_id && quote.value && !quoteError.value));
const canSubmitOrder = computed(() => !!(nf.customer && nf.pet_id && nf.plan_id));

async function openNewOrder(customer?: any) {
  orderOpen.value = true;
  step.value = 'form';
  nf.customer = null;
  nf.pet_id = null;
  nf.order_type = 'new';
  nf.plan_id = null;
  nf.from_membership_id = null;
  nf.note = '';
  quote.value = null;
  quoteError.value = '';
  curOrder.value = null;
  paidOrder.value = null;
  payWarning.value = '';
  custQuery.value = '';
  if (!plans.value.length) await loadPlans();
  if (!methods.value.length) methods.value = await get('/api/payment-methods').catch(() => []);
  await searchCustomers();
  if (customer) await pickCustomer(customer);
}

function closeOrderModal() {
  orderOpen.value = false;
  loadAll();
}

async function searchCustomers() {
  try {
    custResults.value = await get('/api/customers/search', { q: custQuery.value });
  } catch (e) {
    toastError(e);
  }
}

async function pickCustomer(c: any) {
  nf.customer = c;
  nf.pet_id = c.pets.length === 1 ? c.pets[0].id : null;
  nf.from_membership_id = null;
  nf.plan_id = null;
  quote.value = null;
  quoteError.value = '';
  try {
    custMemberships.value = await get('/api/memberships', { customer_id: c.id });
  } catch {
    custMemberships.value = [];
  }
  if (nf.pet_id) onPetChange();
}

async function onPetChange() {
  nf.from_membership_id = null;
  nf.plan_id = null;
  quote.value = null;
  quoteError.value = '';
  if (!nf.customer) return;
  try {
    custMemberships.value = await get('/api/memberships', { customer_id: nf.customer.id });
  } catch { /* ignore */ }
  const petCards = nf.order_type === 'renewal' ? renewableSourceCards.value : upgradeableCards.value;
  if (nf.order_type === 'renewal' && petCards.length === 1) {
    nf.plan_id = petCards[0].plan_id;
    nf.from_membership_id = petCards[0].id;
    doQuote();
  } else if (nf.order_type === 'upgrade' && petCards.length === 1) {
    nf.from_membership_id = petCards[0].id;
  }
}

function setOrderType(t: 'new' | 'renewal' | 'upgrade') {
  nf.order_type = t;
  nf.from_membership_id = null;
  if (t === 'new') nf.plan_id = nf.plan_id;
  else nf.plan_id = null;
  quote.value = null;
  quoteError.value = '';
  if (t === 'renewal' || t === 'upgrade') onPetChange();
}

function selectPlan(id: number) {
  nf.plan_id = id;
  if (nf.order_type === 'renewal') {
    const cards = renewableSourceCards.value.filter((m) => m.plan_id === id);
    if (cards.length >= 1) nf.from_membership_id = cards[0].id;
    else nf.from_membership_id = null;
  }
  doQuote();
}

let quoteSeq = 0;
async function doQuote() {
  quote.value = null;
  quoteError.value = '';
  if (!nf.customer || !nf.pet_id || !nf.plan_id) return;
  if (nf.order_type === 'renewal' && !nf.from_membership_id) {
    quoteError.value = '请选择要续费的原会员卡（同卡种）';
    return;
  }
  if (nf.order_type === 'upgrade' && !nf.from_membership_id) {
    quoteError.value = '请选择要升级的原会员卡';
    return;
  }
  const seq = ++quoteSeq;
  try {
    const body: any = { customer_id: nf.customer.id, pet_id: nf.pet_id, order_type: nf.order_type, plan_id: nf.plan_id };
    if (nf.from_membership_id && nf.order_type !== 'new') body.from_membership_id = nf.from_membership_id;
    const r = await post('/api/member-orders/quote', body);
    if (seq !== quoteSeq) return;
    quote.value = r;
  } catch (e: any) {
    if (seq !== quoteSeq) return;
    quoteError.value = e?.message || '计算失败';
  }
}

async function createOrder() {
  if (!canCreate.value) return;
  creating.value = true;
  try {
    const body: any = { customer_id: nf.customer.id, pet_id: nf.pet_id, order_type: nf.order_type, plan_id: nf.plan_id, note: nf.note || undefined };
    if (nf.from_membership_id && nf.order_type !== 'new') body.from_membership_id = nf.from_membership_id;
    curOrder.value = await post('/api/member-orders', body);
    payMethod.value = methods.value[0]?.name || '现金';
    step.value = 'pay';
    loadOrders();
  } catch (e) {
    toastError(e);
  } finally {
    creating.value = false;
  }
}

async function payCurOrder() {
  if (!curOrder.value || !payMethod.value) return;
  paying.value = true;
  try {
    const paid = await post(`/api/member-orders/${curOrder.value.id}/pay`, { payment_method: payMethod.value });
    paidOrder.value = paid;
    payWarning.value = paid.warning || '';
    step.value = 'done';
    toast('收款成功，会员卡已激活');
    await loadAll();
  } catch (e) {
    toastError(e);
  } finally {
    paying.value = false;
  }
}

async function cancelCurOrder() {
  if (!curOrder.value) return;
  const ok = await confirmDialog('确认取消该会员卡订单？', { danger: true, confirmText: '取消订单' });
  if (!ok) return;
  try {
    await post(`/api/member-orders/${curOrder.value.id}/cancel`, { reason: '门店取消' });
    toast('订单已取消');
    curOrder.value = null;
    step.value = 'form';
    await loadAll();
  } catch (e) {
    toastError(e);
  }
}

function printVoucher() {
  if (!paidOrder.value) return;
  const { title, html } = buildMemberReceipt(store.storeInfo || {}, paidOrder.value);
  printHtml(title, html);
}

// ---------- 卡种管理 ----------
const planForm = ref<any>(null);
function zheToBp(z: string): number {
  const n = Number(z);
  return Math.round(n * 1000);
}
function bpToZhe(bp: number): string {
  const z = bp / 1000;
  return String(Number.isInteger(z) ? z : Number(z.toFixed(2)));
}

function openPlanForm(p?: any) {
  planForm.value = p
    ? {
        id: p.id,
        name: p.name,
        level: String(p.level),
        price: (p.price_cents / 100).toFixed(2),
        months: p.duration_months === null ? '' : String(p.duration_months),
        weekdayZhe: bpToZhe(p.weekday_discount_bp),
        holidayZhe: bpToZhe(p.holiday_discount_bp),
        opening_type: p.opening_discount_type,
        opening_value: p.opening_discount_type === 'rate' ? bpToZhe(p.opening_discount_value) : p.opening_discount_type === 'amount' ? (p.opening_discount_value / 100).toFixed(2) : '',
        description: p.description || '',
        sort_order: String(p.sort_order ?? 0),
        active: p.active,
      }
    : { id: null, name: '', level: '1', price: '', months: '', weekdayZhe: '9.5', holidayZhe: '9.8', opening_type: 'none', opening_value: '', description: '', sort_order: '0', active: true };
}

async function submitPlanForm() {
  const f = planForm.value;
  if (!f.name) return toast('请输入卡种名称', 'error');
  const price = parseYuan(f.price);
  if (!Number.isFinite(price) || price < 0) return toast('售价不正确', 'error');
  const level = Number(f.level);
  if (!Number.isInteger(level) || level < 1 || level > 20) return toast('等级需为 1~20 的整数', 'error');
  const months = f.months === '' ? null : Number(f.months);
  if (months !== null && (!Number.isInteger(months) || months < 1 || months > 600)) return toast('有效期需为正整数月份，留空表示永久', 'error');
  const wdBp = zheToBp(f.weekdayZhe);
  const hdBp = zheToBp(f.holidayZhe);
  if (!Number.isFinite(wdBp) || wdBp <= 0 || wdBp > 10000) return toast('工作日折扣需在 0~10 折之间（10 为不打折）', 'error');
  if (!Number.isFinite(hdBp) || hdBp <= 0 || hdBp > 10000) return toast('节假日折扣需在 0~10 折之间', 'error');
  let opening_value = 0;
  if (f.opening_type === 'rate') {
    opening_value = zheToBp(f.opening_value);
    if (!Number.isFinite(opening_value) || opening_value <= 0 || opening_value > 10000) return toast('开卡折扣需在 0~10 折之间', 'error');
  } else if (f.opening_type === 'amount') {
    opening_value = parseYuan(f.opening_value);
    if (!Number.isFinite(opening_value) || opening_value < 0) return toast('立减金额不正确', 'error');
  }
  saving.value = true;
  try {
    const body = {
      name: f.name,
      level,
      price_cents: price,
      duration_months: months,
      weekday_discount_bp: wdBp,
      holiday_discount_bp: hdBp,
      opening_discount_type: f.opening_type,
      opening_discount_value: opening_value,
      description: f.description || undefined,
      sort_order: Number(f.sort_order) || 0,
      active: f.active,
    };
    if (f.id) await put(`/api/member-plans/${f.id}`, body);
    else await post('/api/member-plans', body);
    toast('卡种已保存');
    planForm.value = null;
    await loadPlans();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function deletePlan(p: any) {
  const ok = await confirmDialog(`确认删除卡种「${p.name}」？已有会员卡或订单的卡种不能删除，可改为停用。`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/member-plans/${p.id}`);
    toast('卡种已删除');
    await loadPlans();
  } catch (e) {
    toastError(e);
  }
}

onMounted(async () => {
  await loadAll();
  const cid = Number(route.query.customer_id);
  if (cid > 0) {
    filterCustomerId.value = cid;
    try {
      const c = await get(`/api/customers/${cid}`);
      filterCustomer.value = c.name;
      filterCustomerId.value = cid;
      if (route.query.new === '1') {
        await openNewOrder(c);
      }
    } catch { /* ignore */ }
  }
});
</script>
