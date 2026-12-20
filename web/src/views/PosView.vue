<template>
  <div class="page pos-page">
    <div class="page-head">
      <div>
        <div class="page-title">收银台</div>
        <div class="page-sub">一单可为多只宠物开单 · 会员折扣按消费当日的工作日 / 节假日类型自动计算<template v-if="quote">（今天为{{ quote.day_type === 'holiday' ? '节假日' : '工作日' }}）</template></div>
      </div>
      <div class="row gap8">
        <button class="btn btn-ghost btn-sm" @click="historyOpen = true"><Icon name="search" :size="15" /> 订单记录</button>
        <button class="btn" @click="openParked"><Icon name="clock" :size="15" /> 取单<span v-if="parkedCount > 0" class="badge badge-accent" style="margin-left: 2px">{{ parkedCount }}</span></button>
        <button class="btn" :disabled="!customer || lines.length === 0" @click="park"><Icon name="clock" :size="15" /> 挂单</button>
      </div>
    </div>

    <div v-if="appointmentInfo" class="card card-pad mb16" style="background: var(--accent-soft); border-color: #f1d3ae">
      <div class="row between">
        <div class="row gap8">
          <span class="badge badge-accent">预约开单</span>
          <span class="sm">
            预约 #{{ appointmentInfo.id }} · {{ appointmentInfo.start_at }} · 宠物
            <b>{{ appointmentInfo.pet_name }}</b> · {{ appointmentInfo.customer_name }} · 美容师 {{ appointmentInfo.groomer_name || '未分配（请在下方指派）' }}
          </span>
        </div>
        <button class="btn btn-ghost btn-sm" @click="clearAppointment">取消关联</button>
      </div>
      <div v-if="appointmentInfo.pickup_required || appointmentInfo.dropoff_required" class="small mt8">
        <template v-if="appointmentInfo.pickup_required">上门接宠 {{ appointmentInfo.pickup_at }} · {{ appointmentInfo.pickup_address_text }} · {{ yuan(appointmentInfo.pickup_fee_cents) }}（{{ ERRAND_STATUS_LABELS[appointmentInfo.pickup_status] || appointmentInfo.pickup_status }}）</template>
        <template v-if="appointmentInfo.pickup_required && appointmentInfo.dropoff_required">；</template>
        <template v-if="appointmentInfo.dropoff_required">上门送宠 {{ appointmentInfo.dropoff_at }} · {{ appointmentInfo.dropoff_address_text }} · {{ yuan(appointmentInfo.dropoff_fee_cents) }}（{{ ERRAND_STATUS_LABELS[appointmentInfo.dropoff_status] || appointmentInfo.dropoff_status }}）</template>
        <template v-if="appointmentInfo.errand_staff_name"> · 上门员工：{{ appointmentInfo.errand_staff_name }}</template>
        · 取送费已自动计入本单
      </div>
    </div>

    <Skeleton v-if="!catalogReady" type="pos" />
    <div v-else class="pos-wrap">
      <!-- 左侧 -->
      <div class="pos-main">
        <!-- 客户与宠物 -->
        <div class="card card-pad">
          <div v-if="!customer" class="row between">
            <div class="muted">还没有选择客户，请先选择客户...</div>
            <button class="btn btn-primary" @click="openCustomerModal"><Icon name="users" :size="16" /> 选择客户</button>
          </div>
          <template v-else>
            <div class="between">
              <div class="row gap12">
                <div class="avatar" style="width: 38px; height: 38px; flex-basis: 38px; font-size: 15px">{{ customer.name.slice(0, 1) }}</div>
                <div>
                  <div class="row gap8">
                    <span class="bold" style="font-size: 16px">{{ customer.name }}</span>
                    <span class="num muted">{{ customer.phone }}</span>
                  </div>
                  <div class="sm muted">
                    积分 <b class="text-accent num">{{ customer.points_balance }}</b> 分
                    <template v-if="customer.wechat"> · 微信 {{ customer.wechat }}</template>
                    <template v-if="customer.notes"> · 备注 {{ customer.notes }}</template>
                  </div>
                </div>
              </div>
              <button class="btn btn-sm" @click="openCustomerModal">切换客户</button>
            </div>
            <div class="dashed"></div>
            <div class="row gap8" style="align-items: stretch">
              <template v-if="customer.pets.length > 0">
                <button
                  v-for="p in customer.pets"
                  :key="p.id"
                  class="pet-chip"
                  :class="{ active: activePetId === p.id }"
                  type="button"
                  @click="toggleActivePet(p)"
                >
                  <span class="p-avatar">{{ p.name.slice(0, 1) }}</span>
                  <span class="left">
                    <div class="p-name">{{ p.name }} <span class="small muted" style="font-weight: 400">{{ SPECIES_LABELS[p.species] || '' }} {{ p.breed || '' }}</span></div>
                    <div class="p-meta">
                      <template v-if="activeMembershipOf(p.id)">
                        <span class="text-accent bold">{{ activeMembershipOf(p.id).plan_name }}</span>
                        · 工作日 {{ bpLabel(activeMembershipOf(p.id).weekday_discount_bp) }} / 节假日 {{ bpLabel(activeMembershipOf(p.id).holiday_discount_bp) }}
                      </template>
                      <template v-else>暂无有效会员卡（原价）</template>
                    </div>
                  </span>
                </button>
              </template>
              <span v-else class="muted sm">该客户还没有登记宠物，请先到「客户」中为 TA 添加宠物。</span>
            </div>
            <div class="hint mt8">先点选要服务的宠物，再从下方添加服务；商品不选宠物则按原价。</div>
          </template>
        </div>

        <!-- 项目选择 -->
        <div class="card card-pad">
          <div class="between mb12">
            <div class="seg">
              <button :class="{ active: catTab === 'service' }" @click="catTab = 'service'">服务项目</button>
              <button :class="{ active: catTab === 'product' }" @click="catTab = 'product'">用品商品</button>
              <button :class="{ active: catTab === 'reward' }" @click="catTab = 'reward'">积分兑换</button>
            </div>
            <div v-if="catTab === 'service'" class="row gap8">
              <span class="sm muted">指派美容师</span>
              <button type="button" class="touch-select" @click="pickGlobalGroomer">
                <span class="ts-label" :class="{ muted: !selectedGroomerId }">{{ selectedGroomerLabel || '请选择美容师' }}</span>
                <span class="ts-arrow">▾</span>
              </button>
            </div>
          </div>

          <!-- 服务 -->
          <template v-if="catTab === 'service'">
            <div v-if="services.length === 0" class="empty">还没有上架的服务项目，请店长在「商品库存 → 服务项目」中添加</div>
            <div v-for="svc in services" :key="svc.id" class="mb12">
              <div class="row gap6 mb8" style="flex-wrap: wrap">
                <span class="bold sm">{{ svc.name }}</span>
                <span v-if="svc.discount_eligible" class="pill-tag">参与会员折扣</span>
                <span v-else class="pill-tag">不参与会员折扣</span>
                <span v-if="svc.category" class="pill-tag">{{ svc.category }}</span>
                <button v-if="posDefaultVariant(svc)" class="btn btn-soft btn-xs" type="button" @click="addService(svc, posDefaultVariant(svc))">
                  默认：{{ posDefaultVariant(svc).name }} · 加入
                </button>
              </div>
              <div v-if="activePet && isPetWeightMissing(activePet) && svc.variants.some((v: any) => variantHasWeightLimit(v))" class="hint mb8" style="color: var(--warn-ink)">
                「{{ activePet.name }}」未填体重，请先补填或手动选择规格
              </div>
              <div class="catalog-grid">
                <button v-for="v in posVariants(svc)" :key="v.id" class="cat-item" :class="{ 'ci-matched': variantMatch(v, activePet) }" type="button" @click="addService(svc, v)">
                  <span v-if="variantMatch(v, activePet)" class="ci-tag">{{ posDefaultVariant(svc) && posDefaultVariant(svc).id === v.id ? '推荐' : '适用' }}</span>
                  <div class="ci-name">{{ v.name }}</div>
                  <div class="ci-meta">{{ v.duration_minutes }} 分钟<template v-if="variantSpecLabel(v)"> · {{ variantSpecLabel(v) }}</template></div>
                  <div class="ci-price">{{ yuan(v.price_cents) }}</div>
                </button>
              </div>
            </div>
          </template>

          <!-- 商品 -->
          <template v-else-if="catTab === 'product'">
            <div class="scan-row mb8">
              <input ref="scanInputEl" v-model.trim="scanCode" class="input touch-text grow" placeholder="扫码枪扫码或输入条码后回车，快速加入商品" @keyup.enter="scanBarcode" />
              <button class="btn btn-touch" type="button" @click="scanBarcode">加入</button>
            </div>
            <div v-if="products.length === 0" class="empty">还没有上架的商品</div>
            <div v-for="prod in products" :key="prod.id" class="mb12">
              <div class="row gap6 mb8">
                <span class="bold sm">{{ prod.name }}</span>
                <span v-if="prod.discount_eligible" class="pill-tag">参与会员折扣</span>
                <span v-else class="pill-tag">不参与会员折扣</span>
                <span v-if="prod.category" class="pill-tag">{{ prod.category }}</span>
              </div>
              <div class="catalog-grid">
                <button v-for="s in prod.skus" :key="s.id" class="cat-item" type="button" :disabled="s.stock <= 0" @click="addProduct(prod, s)">
                  <span v-if="s.discount_eligible" class="ci-tag">会员折</span>
                  <div class="ci-name">{{ s.spec }}</div>
                  <div class="ci-meta">库存 {{ s.stock }} {{ s.unit }}</div>
                  <div class="ci-price">{{ yuan(s.price_cents) }}</div>
                </button>
              </div>
            </div>
          </template>

          <!-- 兑换 -->
          <template v-else>
            <div v-if="rewards.length === 0" class="empty">还没有上架的积分兑换项目</div>
            <div class="catalog-grid">
              <button
                v-for="r in rewards"
                :key="r.id"
                class="cat-item"
                type="button"
                :disabled="r.stock !== null && r.stock <= 0"
                @click="addReward(r)"
              >
                <span class="ci-tag" style="background: #fdecef; color: #a3263b">{{ REWARD_TYPE_LABELS[r.type] || '礼品' }}</span>
                <div class="ci-name">{{ r.name }}</div>
                <div class="ci-meta">{{ r.stock === null ? '不限量' : `库存 ${r.stock}` }} · 0 元</div>
                <div class="ci-price" style="color: var(--accent-2)">{{ r.points_cost }} 积分</div>
              </button>
            </div>
            <div class="hint mt8">兑换项目在收银台直接核销：不参与折扣、不获得积分与提成，保存订单时扣减客户积分与库存。</div>
          </template>
        </div>
      </div>

      <!-- 右侧结算 -->
      <div class="pos-side">
        <div class="receipt-panel">
          <div class="receipt-title">
            <h3>当前订单</h3>
            <button v-if="lines.length > 0" class="btn btn-ghost btn-xs" @click="lines = []">清空</button>
          </div>
          <div v-if="lines.length === 0" class="empty" style="padding: 18px 6px">
            <div class="big-ico">🧾</div>
            选择客户和宠物后，点击左侧项目添加
          </div>
          <template v-else>
            <div v-for="(l, i) in lines" :key="l.uid" class="line-row">
              <div class="l-main">
                <div class="row gap6" style="flex-wrap: nowrap; align-items: flex-start">
                  <div class="grow">
                    <div class="l-name">
                      <span class="pill-tag" :class="l.item_type === 'service' ? '' : l.item_type === 'product' ? '' : ''">{{ ITEM_TYPE_LABELS[l.item_type] }}</span>
                      {{ ql(i)?.name || l.name }}<span v-if="ql(i)?.spec || l.spec" class="muted" style="font-weight: 400"> · {{ ql(i)?.spec || l.spec }}</span>
                    </div>
                    <!-- 服务：宠物 & 美容师 -->
                    <div v-if="l.item_type === 'service'" class="row gap6 mt6" style="flex-wrap: nowrap">
                      <button type="button" class="touch-select ts-sm grow" @click="pickLinePet(i)">
                        <span class="ts-label" :class="{ muted: !l.pet_id }">{{ petNameOf(l.pet_id) || '选择宠物' }}</span>
                        <span class="ts-arrow">▾</span>
                      </button>
                      <button type="button" class="touch-select ts-sm grow" @click="pickLineGroomer(i)">
                        <span class="ts-label" :class="{ muted: !l.groomer_id }">{{ groomerNameOf(l.groomer_id) || '选择美容师' }}</span>
                        <span class="ts-arrow">▾</span>
                      </button>
                    </div>
                    <!-- 商品：数量/宠物/提成 -->
                    <div v-else-if="l.item_type === 'product'" class="mt6">
                      <div class="row gap6" style="flex-wrap: nowrap">
                        <div class="qty-stepper">
                          <button class="qty-btn" type="button" aria-label="减少数量" @click="changeQty(l, -1)">−</button>
                          <button class="qty-num" type="button" aria-label="输入数量" @click="openQtyKeypad(l)">{{ l.qty }}</button>
                          <button class="qty-btn" type="button" aria-label="增加数量" @click="changeQty(l, 1)">+</button>
                        </div>
                        <button type="button" class="touch-select ts-sm grow" @click="pickLinePet(i, true)">
                          <span class="ts-label" :class="{ muted: !l.pet_id }">{{ l.pet_id ? petNameOf(l.pet_id) : '不关联宠物' }}</span>
                          <span class="ts-arrow">▾</span>
                        </button>
                      </div>
                      <button type="button" class="touch-select ts-sm mt6" style="width: 100%" @click="pickLineCommission(i)">
                        <span class="ts-label" :class="{ muted: !l.commission_user_id }">{{ l.commission_user_id ? `提成：${userName(l.commission_user_id)}` : '提成：本单操作员' }}</span>
                        <span class="ts-arrow">▾</span>
                      </button>
                    </div>
                    <!-- 兑换：数量 -->
                    <div v-else class="row gap6 mt6" style="flex-wrap: nowrap">
                      <div class="qty-stepper">
                        <button class="qty-btn" type="button" aria-label="减少数量" @click="changeQty(l, -1)">−</button>
                        <button class="qty-num" type="button" aria-label="输入数量" @click="openQtyKeypad(l)">{{ l.qty }}</button>
                        <button class="qty-btn" type="button" aria-label="增加数量" @click="changeQty(l, 1)">+</button>
                      </div>
                      <span class="small muted">消耗 {{ ql(i)?.points_cost ?? l.points_cost * l.qty }} 积分</span>
                    </div>
                    <div v-if="ql(i) && ql(i).member_discount_cents > 0" class="l-disc">
                      会员优惠 -{{ yuan(ql(i).member_discount_cents) }}（{{ bpLabel(ql(i).member_bp_applied) }}）
                    </div>
                    <div v-if="ql(i) && l.item_type === 'product' && ql(i).commission_user_id" class="small muted">
                      提成：{{ userName(ql(i).commission_user_id) }} · {{ yuan(ql(i).commission_cents) }}（{{ pctText(ql(i).commission_bp) }}）
                    </div>
                  </div>
                  <div class="right nowrap">
                    <div class="num bold">{{ ql(i) ? yuan(ql(i).net_amount_cents) : yuan((l.price_cents || 0) * (l.qty || 1)) }}</div>
                    <div v-if="ql(i) && ql(i).member_discount_cents > 0" class="small muted num" style="text-decoration: line-through">{{ yuan(ql(i).unit_price_cents * ql(i).qty) }}</div>
                  </div>
                  <button class="btn btn-danger-ghost btn-icon touch-x" type="button" aria-label="移除" @click="removeLine(i)"><Icon name="x" :size="16" /></button>
                </div>
              </div>
            </div>
          </template>

          <div v-if="quoteError" class="mt8" style="color: var(--danger); font-size: 13px; background: var(--danger-soft); padding: 8px 10px; border-radius: 8px">{{ quoteError }}</div>

          <template v-if="quote">
            <div class="dashed"></div>
            <div class="sum-row"><span>原价合计</span><span class="v">{{ yuan(quote.subtotal_cents) }}</span></div>
            <div v-if="quote.member_discount_total_cents > 0" class="sum-row minus"><span>会员优惠</span><span class="v">-{{ yuan(quote.member_discount_total_cents) }}</span></div>
            <div v-for="(fl, fi) in quoteFeeLines" :key="'fee' + fi" class="sum-row">
              <span>{{ fl.name }}<template v-if="fl.spec"> · {{ fl.spec }}</template></span>
              <span class="v">{{ yuan(fl.net_amount_cents) }}</span>
            </div>
            <div v-if="quote.manual_discount_cents > 0" class="sum-row minus"><span>手动优惠 / 抹零</span><span class="v">-{{ yuan(quote.manual_discount_cents) }}</span></div>
            <div class="dashed"></div>
            <div class="sum-total">
              <span class="lbl">实收</span>
              <span class="amt">{{ yuan(quote.total_cents) }}</span>
            </div>
            <div class="row between mt8">
              <span class="small muted">预计获得积分 <b class="text-ok num">+{{ quote.points_earned }}</b></span>
              <span v-if="quote.redeem_points_total > 0" class="small muted">使用积分 <b class="text-danger num">-{{ quote.redeem_points_total }}</b></span>
            </div>
          </template>

          <!-- 手动优惠/抹零始终可编辑：报价失败（如超过折后金额）时仍可修改或清空 -->
          <div class="mt8">
            <div v-if="quote" class="dashed"></div>
            <div class="row gap8 nowrap">
              <button type="button" class="touch-field grow" :class="{ empty: !manualYuan }" @click="openManualKeypad">
                <span class="tf-val">{{ manualYuan ? `${manualYuan} 元` : '手动优惠金额（点击输入）' }}</span>
              </button>
              <button class="btn btn-touch" type="button" title="抹去角分，实收凑整元" :disabled="!quote || submitting" @click="roundOff">抹零</button>
            </div>
            <div class="hint mt4">手动优惠与抹零会计入实收，需店长或前台操作；服务提成按折后金额计算。</div>
          </div>
        </div>

        <!-- 收款 -->
        <div class="card card-pad">
          <div class="card-title-row" style="margin-bottom: 8px">
            <h3>收款</h3>
            <span v-if="quote" class="num bold" style="font-size: 17px">应收 {{ yuan(quote.total_cents - depositUsed) }}</span>
          </div>
          <template v-if="quote && quote.total_cents > 0">
            <div class="pay-method-grid mb8">
              <button
                v-for="m in methods"
                :key="m.id"
                type="button"
                class="pay-method-btn"
                :class="{ active: payments.length === 1 && payments[0].method_name === m.name }"
                @click="setSingleMethod(m.name)"
              >{{ m.name }}</button>
            </div>
            <div class="col gap8">
              <div v-for="(p, i) in payments" :key="i" class="row gap6 nowrap">
                <button type="button" class="touch-select ts-sm" style="width: 118px; flex: 0 0 118px" @click="pickPaymentMethod(i)">
                  <span class="ts-label">{{ p.method_name }}</span>
                  <span class="ts-arrow">▾</span>
                </button>
                <button type="button" class="touch-field grow" :class="{ empty: p.amount === '' }" @click="openPaymentAmountKeypad(i)">
                  <span class="tf-val num">{{ p.amount !== '' ? `${p.amount} 元` : '金额（点击输入）' }}</span>
                </button>
                <button v-if="payments.length > 1" class="btn btn-danger-ghost btn-icon touch-x" type="button" aria-label="移除收款方式" @click="payments.splice(i, 1)"><Icon name="x" :size="16" /></button>
              </div>
            </div>
            <div class="row between mt8">
              <button class="btn btn-ghost btn-sm" type="button" @click="addPaymentRow">+ 分次收款</button>
              <span v-if="remaining !== 0" class="small" :class="remaining > 0 ? 'text-warning' : 'text-danger'">
                {{ remaining > 0 ? `还差 ${yuan(remaining)}` : `多收 ${yuan(-remaining)}` }}
              </span>
              <span v-else class="small text-ok">收款金额已配平</span>
            </div>
          </template>
          <div v-else-if="quote" class="sm muted mb8">本单实收为 0 元，无需收款。</div>
          <div v-else class="sm muted mb8">添加项目后显示应收金额。</div>
          <input v-model.trim="remark" class="input touch-text mb8" maxlength="300" placeholder="订单备注（选填）" />
          <div class="pos-submit-bar">
            <button class="btn btn-primary btn-lg btn-block btn-submit" :disabled="!canSubmit || submitting" @click="submit">
              {{ submitting ? '正在开单…' : quote ? `收款并开单 ${yuan(quote.total_cents - depositUsed)}` : '收款并开单' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 选择客户 -->
    <Modal v-if="customerModal" title="选择客户" size="lg" @close="customerModal = false">
      <div class="row gap8 mb8">
        <button type="button" class="touch-field grow" :class="{ empty: !custPhone }" @click="openCustomerPhoneKeypad">
          <span class="tf-val num">{{ custPhone || '点击输入手机号搜索' }}</span>
        </button>
        <button class="btn btn-touch btn-soft" @click="newCustomerOpen = !newCustomerOpen"><Icon name="plus" :size="16" /> 新建客户</button>
      </div>
      <div class="row gap8 mb12">
        <div class="input-group grow">
          <input v-model.trim="custQuery" class="input touch-text" placeholder="输入姓名搜索" @input="onNameQueryInput" @keyup.enter="searchCustomers" />
          <button class="addon touch-addon" style="cursor: pointer" aria-label="搜索" @click="searchCustomers"><Icon name="search" :size="16" /></button>
        </div>
      </div>
      <div v-if="newCustomerOpen" class="card card-pad mb12" style="background: var(--surface-2)">
        <div class="form-grid">
          <div class="field"><label>姓名 <span class="req">*</span></label><input v-model.trim="newCust.name" class="input touch-text" placeholder="客户姓名" /></div>
          <div class="field">
            <label>手机号 <span class="req">*</span></label>
            <button type="button" class="touch-field" :class="{ empty: !newCust.phone }" @click="openNewCustomerPhoneKeypad">
              <span class="tf-val num">{{ newCust.phone || '点击输入 11 位手机号' }}</span>
            </button>
          </div>
        </div>
        <div class="row mt10" style="justify-content: flex-end">
          <button class="btn btn-touch" @click="newCustomerOpen = false">取消</button>
          <button class="btn btn-primary btn-touch" @click="createCustomer">保存并选中</button>
        </div>
      </div>
      <div v-if="custResults.length === 0" class="empty">没有找到匹配的客户</div>
      <div v-else class="col gap6">
        <button v-for="c in custResults" :key="c.id" type="button" class="pet-chip" style="width: 100%; text-align: left" @click="pickCustomer(c)">
          <span class="p-avatar">{{ c.name.slice(0, 1) }}</span>
          <span class="grow">
            <div class="p-name">{{ c.name }} <span class="num muted" style="font-weight: 400; font-size: 12.5px">{{ c.phone }}</span></div>
            <div class="p-meta">积分 {{ c.points_balance }} · 宠物：{{ c.pets.map((p: any) => p.name).join('、') || '暂无' }}</div>
          </span>
        </button>
      </div>
    </Modal>

    <!-- 取单 / 挂单列表 -->
    <Modal v-if="parkedOpen" title="取单" size="lg" @close="parkedOpen = false">
      <div v-if="parkedItems.length === 0" class="empty">暂时没有挂起的订单</div>
      <div v-else class="col gap8">
        <div v-for="p in parkedItems" :key="p.id" class="card card-pad" style="box-shadow: none">
          <div class="between">
            <div>
              <div class="bold">{{ p.payload?.customer_name || p.label || '未命名挂单' }}</div>
              <div class="small muted">
                {{ shortTime(p.created_at) }} · {{ p.creator_name || '—' }} · {{ (p.payload?.lines || []).length }} 个项目
              </div>
              <div class="small muted mt4">{{ (p.payload?.lines || []).map((l: any) => l.name + (l.spec ? '·' + l.spec : '')).join('、') }}</div>
            </div>
            <div class="row gap6 nowrap">
              <button class="btn btn-danger-ghost btn-sm" @click="dropParked(p)">删除</button>
              <button class="btn btn-primary btn-sm" @click="restoreParked(p)">取单</button>
            </div>
          </div>
        </div>
      </div>
    </Modal>

    <!-- 开单成功 -->
    <Modal v-if="lastOrder" title="开单成功" size="sm" @close="lastOrder = null">
      <div class="center" style="padding: 6px 0 4px">
        <div style="width: 54px; height: 54px; border-radius: 50%; background: var(--ok-soft); color: var(--ok); display: grid; place-items: center; margin: 0 auto 10px">
          <Icon name="check" :size="28" />
        </div>
        <div class="num bold" style="font-size: 28px">{{ yuan(lastOrder.total_cents) }}</div>
        <div class="small muted mt4">订单号 {{ lastOrder.order_no }} · 获得 {{ lastOrder.points_earned }} 积分</div>
        <div v-if="lastOrder.deposit_used_cents" class="small muted">押金抵扣 {{ yuan(lastOrder.deposit_used_cents) }}</div>
      </div>
      <template #foot>
        <button class="btn btn-touch" :disabled="submitting" @click="printLast"><Icon name="print" :size="16" /> 打印小票</button>
        <button class="btn btn-primary btn-touch btn-lg" @click="startNextOrder">开始下一单</button>
      </template>
    </Modal>

    <!-- 订单记录 -->
    <OrderHistoryModal v-if="historyOpen" @close="historyOpen = false" />

    <!-- 屏幕数字键盘 / 底部选择弹层 -->
    <NumPad
      v-if="numPad"
      :title="numPad.title"
      :value="numPad.value"
      :mode="numPad.mode"
      :unit="numPad.unit"
      :hint="numPad.hint"
      :max-length="numPad.maxLength"
      @close="numPad = null"
      @confirm="onNumPadConfirm"
    />
    <PickerSheet
      v-if="picker"
      :title="picker.title"
      :options="picker.options"
      :value="picker.value"
      :clear-label="picker.clearLabel"
      @close="picker = null"
      @select="onPickerSelect"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, post, del } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { yuan, yuanNum, parseYuan, bpLabel, pctText, shortTime, SPECIES_LABELS, ITEM_TYPE_LABELS, REWARD_TYPE_LABELS, ERRAND_STATUS_LABELS } from '../utils/format';
import { buildOrderReceipt, printHtml } from '../utils/print';
import Modal from '../components/Modal.vue';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';
import NumPad from '../components/NumPad.vue';
import PickerSheet from '../components/PickerSheet.vue';
import OrderHistoryModal from '../components/OrderHistoryModal.vue';

const route = useRoute();
const router = useRouter();

let uidSeq = 1;
const uid = () => uidSeq++;

const customer = ref<any>(null);
const petDetails = ref<Record<number, any>>({});
const activePetId = ref<number | null>(null);
const activePet = computed(() => (customer.value?.pets || []).find((p: any) => p.id === activePetId.value) || null);
const groomers = ref<any[]>([]);
const services = ref<any[]>([]);
const products = ref<any[]>([]);
const rewards = ref<any[]>([]);
const methods = ref<any[]>([]);
const catTab = ref<'service' | 'product' | 'reward'>('service');
const catalogReady = ref(false);
const selectedGroomerId = ref<number | ''>('');
const lines = ref<any[]>([]);
const manualYuan = ref('');
const remark = ref('');
const quote = ref<any>(null);
const quoteError = ref('');
const submitting = ref(false);
const payments = ref<{ method_name: string; amount: string }[]>([]);
const appointmentId = ref<number | null>(null);
const appointmentInfo = ref<any>(null);
const lastOrder = ref<any>(null);
const depositUsed = ref(0);

const customerModal = ref(false);
const custQuery = ref('');
const custResults = ref<any[]>([]);
const newCustomerOpen = ref(false);
const newCust = reactive({ name: '', phone: '' });

const parkedOpen = ref(false);
const parkedItems = ref<any[]>([]);
const parkedCount = ref(0);
const historyOpen = ref(false);
const custPhone = ref('');
const scanCode = ref('');
const scanInputEl = ref<HTMLInputElement | null>(null);

// ---------- 触屏弹层：屏幕数字键盘 / 底部选择器 ----------
type NumPadState = { title: string; value: string; mode: 'decimal' | 'int' | 'phone'; unit?: string; hint?: string; maxLength?: number; onConfirm: (v: string) => void };
const numPad = ref<NumPadState | null>(null);
function openNumPad(cfg: NumPadState) {
  numPad.value = cfg;
}
function onNumPadConfirm(v: string) {
  const cb = numPad.value?.onConfirm;
  numPad.value = null;
  cb?.(v);
}
type Option = { label: string; value: any; sub?: string; disabled?: boolean };
type PickerState = { title: string; options: Option[]; value: any; clearLabel?: string; onSelect: (v: any) => void };
const picker = ref<PickerState | null>(null);
function openPicker(cfg: PickerState) {
  picker.value = cfg;
}
function onPickerSelect(v: any) {
  const cb = picker.value?.onSelect;
  picker.value = null;
  cb?.(v);
}

const manualCents = computed(() => {
  const n = parseYuan(manualYuan.value === '' ? '0' : manualYuan.value);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
});

const paidSum = computed(() => payments.value.reduce((a, p) => a + (Number.isFinite(parseYuan(p.amount)) ? parseYuan(p.amount) : 0), 0));
const remaining = computed(() => (quote.value ? quote.value.total_cents - paidSum.value : 0));
const quoteFeeLines = computed(() => (quote.value?.lines || []).filter((l: any) => l.item_type === 'fee'));

const canSubmit = computed(() => {
  if (!customer.value || lines.value.length === 0 || !quote.value || quoteError.value) return false;
  const total = quote.value.total_cents as number;
  if (total <= 0) return true;
  if (payments.value.length === 0) return false;
  return payments.value.every((p) => p.method_name && parseYuan(p.amount) > 0) && paidSum.value === total;
});

function userName(id: number) {
  if (store.user && id === store.user.id) return store.user.name;
  return groomers.value.find((g) => g.id === id)?.name || `员工#${id}`;
}

function groomerNameOf(id: any) {
  if (!id) return '';
  return groomers.value.find((g) => g.id === Number(id))?.name || '';
}
function petNameOf(id: any) {
  if (!id) return '';
  return (customer.value?.pets || []).find((p: any) => p.id === Number(id))?.name || '';
}
const selectedGroomerLabel = computed(() => groomerNameOf(selectedGroomerId.value));

function groomerOptions(): Option[] {
  return groomers.value.map((g) => ({ label: g.name, value: g.id }));
}
function petOptions(allowNone = false): Option[] {
  const list: Option[] = (customer.value?.pets || []).map((p: any) => ({
    label: p.name,
    value: p.id,
    sub: `${SPECIES_LABELS[p.species] || '宠物'} · ${p.weight_kg !== null && p.weight_kg !== undefined && p.weight_kg !== '' ? `${p.weight_kg}kg` : '未填体重'}`,
  }));
  return allowNone ? [{ label: '不关联宠物', value: null }, ...list] : list;
}

function pickGlobalGroomer() {
  openPicker({
    title: '指派美容师',
    options: [{ label: '不指定美容师', value: '' }, ...groomerOptions()],
    value: selectedGroomerId.value,
    onSelect: (v) => {
      selectedGroomerId.value = v === '' || v === null ? '' : Number(v);
    },
  });
}
function pickLinePet(i: number, allowNone = false) {
  const l = lines.value[i];
  if (!l) return;
  openPicker({
    title: allowNone ? '关联宠物' : '选择宠物',
    options: petOptions(allowNone),
    value: l.pet_id ?? null,
    onSelect: (v) => {
      l.pet_id = v === null || v === '' ? null : Number(v);
      scheduleQuote();
    },
  });
}
function pickLineGroomer(i: number) {
  const l = lines.value[i];
  if (!l) return;
  openPicker({
    title: '选择美容师',
    options: groomerOptions(),
    value: l.groomer_id,
    onSelect: (v) => {
      l.groomer_id = Number(v);
      scheduleQuote();
    },
  });
}
function pickLineCommission(i: number) {
  const l = lines.value[i];
  if (!l) return;
  openPicker({
    title: '提成归属',
    options: [{ label: '本单操作员', value: '' }, ...groomerOptions()],
    value: l.commission_user_id || '',
    onSelect: (v) => {
      l.commission_user_id = v === '' || v === null ? '' : Number(v);
      scheduleQuote();
    },
  });
}

function openQtyKeypad(l: any) {
  openNumPad({
    title: '输入数量',
    value: String(l.qty || 1),
    mode: 'int',
    maxLength: 3,
    unit: '件',
    onConfirm: (v) => {
      const n = parseInt(v, 10);
      l.qty = Number.isFinite(n) && n > 0 ? Math.min(n, 999) : 1;
      scheduleQuote();
    },
  });
}
function openManualKeypad() {
  openNumPad({
    title: '手动优惠金额',
    value: manualYuan.value,
    mode: 'decimal',
    unit: '元',
    hint: '优惠金额从实收中扣减，留空表示不优惠',
    onConfirm: (v) => {
      manualYuan.value = v;
    },
  });
}
function openPaymentAmountKeypad(i: number) {
  const p = payments.value[i];
  if (!p) return;
  openNumPad({
    title: `收款金额（${p.method_name}）`,
    value: p.amount,
    mode: 'decimal',
    unit: '元',
    maxLength: 9,
    onConfirm: (v) => {
      p.amount = v;
    },
  });
}
function pickPaymentMethod(i: number) {
  const p = payments.value[i];
  if (!p) return;
  openPicker({
    title: '选择收款方式',
    options: methods.value.map((m: any) => ({ label: m.name, value: m.name })),
    value: p.method_name,
    onSelect: (v) => {
      p.method_name = String(v);
    },
  });
}

function openCustomerPhoneKeypad() {
  openNumPad({
    title: '输入手机号搜索客户',
    value: custPhone.value,
    mode: 'phone',
    maxLength: 11,
    hint: '输入完整手机号后点「确认」搜索；按姓名搜索请用下方输入框',
    onConfirm: (v) => {
      custPhone.value = v;
      custQuery.value = v;
      searchCustomers();
    },
  });
}
function openNewCustomerPhoneKeypad() {
  openNumPad({
    title: '输入新客户手机号',
    value: newCust.phone,
    mode: 'phone',
    maxLength: 11,
    onConfirm: (v) => {
      newCust.phone = v;
    },
  });
}
function onNameQueryInput() {
  if (custPhone.value && custQuery.value !== custPhone.value) custPhone.value = '';
  searchCustomers();
}

function scanBarcode() {
  const code = scanCode.value.trim();
  if (!code) return;
  scanCode.value = '';
  for (const prod of products.value) {
    const sku = (prod.skus || []).find((s: any) => s.barcode && String(s.barcode) === code);
    if (sku) {
      addProduct(prod, sku);
      nextTick(() => scanInputEl.value?.focus());
      return;
    }
  }
  toast('未找到该条码对应的商品', 'error');
  nextTick(() => scanInputEl.value?.focus());
}

function ql(i: number) {
  return quote.value?.lines?.[i] || null;
}

function activeMembershipOf(petId: number) {
  const detail = petDetails.value[petId];
  if (!detail) return null;
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const list = (detail.memberships || []).filter((m: any) => m.status === 'active' && (!m.expires_at || m.expires_at >= todayStr));
  list.sort((a: any, b: any) => b.plan_level - a.plan_level || a.id - b.id);
  return list[0] || null;
}

// ---------- 数据加载 ----------
async function loadCatalog() {
  const [sv, pr, rw, pm, gr] = await Promise.all([
    get('/api/services'),
    get('/api/products'),
    get('/api/rewards'),
    get('/api/payment-methods'),
    get('/api/groomers'),
  ]);
  services.value = sv;
  products.value = pr;
  rewards.value = rw;
  methods.value = pm;
  groomers.value = gr;
}

async function loadCustomer(id: number) {
  const c = await get(`/api/customers/${id}`);
  customer.value = c;
  petDetails.value = {};
  for (const p of c.pets) {
    try {
      petDetails.value[p.id] = await get(`/api/pets/${p.id}`);
    } catch {
      /* ignore */
    }
  }
}

async function refreshParkedCount() {
  try {
    const r = await get('/api/parked-orders');
    parkedItems.value = r;
    parkedCount.value = r.length;
  } catch {
    /* ignore */
  }
}

// ---------- 客户选择 ----------
async function openCustomerModal() {
  customerModal.value = true;
  newCustomerOpen.value = false;
  custPhone.value = '';
  await searchCustomers();
}

let searchTimer: any = null;
function searchCustomers() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    try {
      custResults.value = await get('/api/customers/search', { q: custQuery.value });
    } catch (e) {
      toastError(e);
    }
  }, 150);
}

async function pickCustomer(c: any) {
  customerModal.value = false;
  await loadCustomer(c.id);
  activePetId.value = null;
  scheduleQuote();
}

async function createCustomer() {
  if (!newCust.name) return toast('请输入客户姓名', 'error');
  if (!/^1\d{10}$/.test(newCust.phone)) return toast('请输入正确的 11 位手机号', 'error');
  try {
    const c = await post('/api/customers', { name: newCust.name, phone: newCust.phone });
    toast('客户已创建');
    newCust.name = '';
    newCust.phone = '';
    newCustomerOpen.value = false;
    customerModal.value = false;
    await loadCustomer(c.id);
    activePetId.value = null;
    scheduleQuote();
  } catch (e) {
    toastError(e);
  }
}

// ---------- 规格匹配（宠物种类 + 体重）与默认美容师 ----------
function isPetWeightMissing(p: any): boolean {
  return !p || p.weight_kg === null || p.weight_kg === undefined || p.weight_kg === '';
}
function variantHasWeightLimit(v: any): boolean {
  return v.weight_min_kg !== null && v.weight_min_kg !== undefined || v.weight_max_kg !== null && v.weight_max_kg !== undefined;
}
function variantMatch(v: any, pet: any): boolean {
  if (!pet) return false;
  const sp = v.species || 'any';
  if (sp !== 'any' && sp !== pet.species) return false;
  if (isPetWeightMissing(pet)) return !variantHasWeightLimit(v);
  const w = Number(pet.weight_kg);
  if (v.weight_min_kg !== null && v.weight_min_kg !== undefined && w < Number(v.weight_min_kg)) return false;
  if (v.weight_max_kg !== null && v.weight_max_kg !== undefined && w > Number(v.weight_max_kg)) return false;
  return true;
}
function posVariants(svc: any): any[] {
  const pet = activePet.value;
  if (!pet) return svc.variants || [];
  return [...(svc.variants || [])].sort((a, b) => Number(variantMatch(b, pet)) - Number(variantMatch(a, pet)));
}
function posDefaultVariant(svc: any): any {
  const pet = activePet.value;
  if (!pet || isPetWeightMissing(pet)) return null;
  return (svc.variants || []).find((v: any) => variantMatch(v, pet)) || null;
}
function variantSpecLabel(v: any): string {
  const parts: string[] = [];
  if (v.species === 'dog') parts.push('犬');
  else if (v.species === 'cat') parts.push('猫');
  const min = v.weight_min_kg, max = v.weight_max_kg;
  if (min !== null && min !== undefined && max !== null && max !== undefined) parts.push(`${min}~${max}kg`);
  else if (min !== null && min !== undefined) parts.push(`≥${min}kg`);
  else if (max !== null && max !== undefined) parts.push(`≤${max}kg`);
  return parts.join(' ');
}
async function toggleActivePet(p: any) {
  activePetId.value = activePetId.value === p.id ? null : p.id;
  if (activePetId.value && !selectedGroomerId.value) {
    try {
      const d = await get('/api/booking-defaults', { pet_id: p.id });
      if (activePetId.value === p.id && !selectedGroomerId.value && d.default_groomer_id) selectedGroomerId.value = d.default_groomer_id;
    } catch { /* ignore */ }
  }
}

// ---------- 添加项目 ----------
function addService(svc: any, v: any) {
  if (!customer.value) return toast('请先选择客户', 'error');
  if (!activePetId.value) return toast('请先在上方点选要服务的宠物，再添加服务', 'error');
  if (!selectedGroomerId.value) return toast('请先在右上方选择指派的美容师', 'error');
  lines.value.push({
    uid: uid(),
    item_type: 'service',
    variant_id: v.id,
    pet_id: activePetId.value,
    groomer_id: selectedGroomerId.value,
    name: svc.name,
    spec: v.name,
    price_cents: v.price_cents,
  });
  scheduleQuote();
}

function addProduct(prod: any, s: any) {
  if (!customer.value) return toast('请先选择客户', 'error');
  if (s.stock <= 0) return toast('该规格库存不足', 'error');
  const exist = lines.value.find((l) => l.item_type === 'product' && l.sku_id === s.id && (l.pet_id ?? null) === (activePetId.value ?? null));
  if (exist && exist.qty < s.stock) {
    exist.qty += 1;
  } else {
    lines.value.push({
      uid: uid(),
      item_type: 'product',
      sku_id: s.id,
      qty: 1,
      pet_id: activePetId.value,
      commission_user_id: '',
      name: prod.name,
      spec: s.spec,
      price_cents: s.price_cents,
    });
  }
  scheduleQuote();
}

function addReward(r: any) {
  if (!customer.value) return toast('请先选择客户', 'error');
  if (r.stock !== null && r.stock <= 0) return toast('该兑换项目库存不足', 'error');
  const exist = lines.value.find((l) => l.item_type === 'reward' && l.reward_id === r.id);
  if (exist) exist.qty += 1;
  else {
    lines.value.push({
      uid: uid(),
      item_type: 'reward',
      reward_id: r.id,
      qty: 1,
      name: r.name,
      spec: '积分兑换',
      points_cost: r.points_cost,
    });
  }
  scheduleQuote();
}

function changeQty(l: any, delta: number) {
  const next = (l.qty || 1) + delta;
  if (next <= 0) {
    const i = lines.value.indexOf(l);
    if (i >= 0) removeLine(i);
    return;
  }
  l.qty = Math.min(next, 999);
  scheduleQuote();
}

function removeLine(i: number) {
  lines.value.splice(i, 1);
  scheduleQuote();
}

// ---------- 报价 ----------
function buildItems() {
  return lines.value.map((l) => {
    if (l.item_type === 'service') {
      return { item_type: 'service', variant_id: l.variant_id, pet_id: l.pet_id || undefined, groomer_id: l.groomer_id || undefined };
    }
    if (l.item_type === 'product') {
      return {
        item_type: 'product',
        sku_id: l.sku_id,
        qty: l.qty,
        pet_id: l.pet_id || undefined,
        commission_user_id: l.commission_user_id || undefined,
      };
    }
    return { item_type: 'reward', reward_id: l.reward_id, qty: l.qty };
  });
}

let quoteTimer: any = null;
let quoteSeq = 0;

function scheduleQuote() {
  clearTimeout(quoteTimer);
  quoteSeq += 1;
  if (!customer.value || lines.value.length === 0) {
    quote.value = null;
    quoteError.value = '';
    return;
  }
  for (const l of lines.value) {
    if (l.item_type === 'service' && (!l.pet_id || !l.groomer_id)) {
      quote.value = null;
      payments.value = [];
      quoteError.value = '请为每个服务项目选择宠物和美容师';
      return;
    }
  }
  quoteTimer = setTimeout(runQuote, 120);
}

async function runQuote() {
  const seq = ++quoteSeq;
  try {
    const r = await post('/api/orders/quote', {
      customer_id: customer.value.id,
      items: buildItems(),
      manual_discount_cents: manualCents.value,
      appointment_id: appointmentId.value || undefined,
    });
    if (seq !== quoteSeq) return;
    quote.value = r;
    quoteError.value = '';
    syncPayments();
  } catch (e: any) {
    if (seq !== quoteSeq) return;
    quote.value = null;
    quoteError.value = e?.message || '报价失败';
  }
}

function syncPayments() {
  const total = quote.value?.total_cents ?? 0;
  if (total <= 0) {
    payments.value = [];
    return;
  }
  if (payments.value.length === 0) {
    payments.value = [{ method_name: methods.value[0]?.name || '现金', amount: yuanNum(total) }];
  } else if (payments.value.length === 1) {
    payments.value[0].amount = yuanNum(total);
  }
}

function setSingleMethod(name: string) {
  payments.value = [{ method_name: name, amount: yuanNum(quote.value?.total_cents ?? 0) }];
}

function addPaymentRow() {
  const remain = remaining.value - 0;
  const idx = payments.value.length;
  payments.value.push({
    method_name: methods.value[idx % Math.max(1, methods.value.length)]?.name || payments.value[0]?.method_name || '现金',
    amount: remain > 0 ? yuanNum(remain) : '',
  });
}

function roundOff() {
  if (!quote.value) return;
  // 基于当前报价的实收（已含现有手动优惠）计算，只往下抹到整元，不会抬高实收
  const total = quote.value.total_cents;
  const remainder = total % 100;
  if (remainder === 0) {
    toast('当前实收已是整元，无需抹零', 'info');
    return;
  }
  const current = parseYuan(manualYuan.value || '0') || 0;
  manualYuan.value = ((current + remainder) / 100).toFixed(2);
}

watch(manualYuan, () => scheduleQuote());

// ---------- 提交 ----------
async function submit() {
  if (!canSubmit.value || !quote.value || submitting.value) return;
  submitting.value = true;
  try {
    const total = quote.value.total_cents as number;
    const pays = total > 0 ? payments.value.map((p) => ({ method_name: p.method_name, amount_cents: parseYuan(p.amount) })) : [];
    const body: any = {
      customer_id: customer.value.id,
      items: buildItems(),
      manual_discount_cents: manualCents.value,
      payments: pays,
      remark: remark.value || undefined,
    };
    if (appointmentId.value) body.appointment_id = appointmentId.value;
    const order = await post('/api/orders', body);
    lastOrder.value = order;
    toast('开单成功');
    rememberCustomer = customer.value.id;
    clearOrder();
    if (rememberCustomer) loadCustomer(rememberCustomer).catch(() => {});
    window.dispatchEvent(new Event('zz:badges'));
  } catch (e) {
    toastError(e);
  } finally {
    submitting.value = false;
  }
}

let rememberCustomer: number | null = null;

function clearOrder() {
  lines.value = [];
  manualYuan.value = '';
  remark.value = '';
  quote.value = null;
  quoteError.value = '';
  payments.value = [];
  appointmentId.value = null;
  appointmentInfo.value = null;
  if (route.query.appointment_id) router.replace({ path: '/pos' });
}

function printLast() {
  if (!lastOrder.value) return;
  const { title, html } = buildOrderReceipt(store.storeInfo || {}, lastOrder.value);
  printHtml(title, html);
}

function startNextOrder() {
  lastOrder.value = null;
  customer.value = null;
  petDetails.value = {};
  activePetId.value = null;
  selectedGroomerId.value = '';
  custQuery.value = '';
  custPhone.value = '';
  scanCode.value = '';
  clearOrder();
  toast('可以开始下一单了');
}

// ---------- 预约关联 ----------
async function loadAppointment(id: number) {
  try {
    const a = await get(`/api/appointments/${id}`);
    if (a.converted_order_id) {
      toast('该预约已经开过单', 'error');
      return;
    }
    appointmentInfo.value = a;
    appointmentId.value = a.id;
    await loadCustomer(a.customer_id);
    activePetId.value = a.pet_id;
    selectedGroomerId.value = a.groomer_id || '';
    catTab.value = 'service';
    lines.value = (a.items || []).map((it: any) => ({
      uid: uid(),
      item_type: 'service',
      variant_id: it.variant_id,
      pet_id: a.pet_id,
      groomer_id: a.groomer_id || '',
      name: it.service_name,
      spec: it.variant_name,
      price_cents: it.price_cents,
    }));
    scheduleQuote();
  } catch (e) {
    toastError(e);
  }
}

function clearAppointment() {
  appointmentId.value = null;
  appointmentInfo.value = null;
  if (route.query.appointment_id) router.replace({ path: '/pos' });
  scheduleQuote();
}

// ---------- 挂单 / 取单 ----------
function serializeOrder() {
  return {
    customer_id: customer.value.id,
    customer_name: customer.value.name,
    active_pet_id: activePetId.value,
    selected_groomer_id: selectedGroomerId.value || null,
    lines: lines.value.map((l) => ({ ...l })),
    manual_yuan: manualYuan.value,
    remark: remark.value,
    appointment_id: appointmentId.value,
  };
}

async function park() {
  if (!customer.value || lines.value.length === 0) return toast('请先添加项目再挂单', 'error');
  try {
    await post('/api/parked-orders', {
      label: `${customer.value.name} · ${customer.value.pets.length} 只宠物`,
      payload: serializeOrder(),
    });
    toast('已挂单，稍后可在「取单」中继续');
    clearOrder();
    await refreshParkedCount();
  } catch (e) {
    toastError(e);
  }
}

async function openParked() {
  await refreshParkedCount();
  parkedOpen.value = true;
}

async function restoreParked(p: any) {
  try {
    const payload = p.payload || {};
    await loadCustomer(payload.customer_id);
    activePetId.value = payload.active_pet_id || null;
    selectedGroomerId.value = payload.selected_groomer_id || '';
    lines.value = (payload.lines || []).map((l: any) => ({ ...l, uid: uid() }));
    manualYuan.value = payload.manual_yuan || '';
    remark.value = payload.remark || '';
    appointmentId.value = payload.appointment_id || null;
    appointmentInfo.value = null;
    if (appointmentId.value) {
      try {
        appointmentInfo.value = await get(`/api/appointments/${appointmentId.value}`);
      } catch {
        appointmentId.value = null;
      }
    }
    await del(`/api/parked-orders/${p.id}`);
    parkedOpen.value = false;
    toast('已取单');
    scheduleQuote();
    await refreshParkedCount();
  } catch (e) {
    toastError(e);
  }
}

async function dropParked(p: any) {
  const ok = await confirmDialog(`确认删除挂单「${p.payload?.customer_name || p.label || '未命名'}」？`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/parked-orders/${p.id}`);
    await refreshParkedCount();
  } catch (e) {
    toastError(e);
  }
}

onMounted(async () => {
  try {
    await loadCatalog();
    catalogReady.value = true;
    await refreshParkedCount();
    const q = Number(route.query.appointment_id);
    if (q > 0) await loadAppointment(q);
  } catch (e) {
    toastError(e);
    catalogReady.value = true;
  }
});
</script>
