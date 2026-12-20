<template>
  <div class="page">
    <div class="page-head">
      <div class="page-title">宠物商品</div>
      <div class="page-sub">门店精选好物 · 到店自提或送货上门</div>
    </div>

    <div class="seg mb12">
      <button type="button" :class="{ active: tab === 'shop' }" @click="switchTab('shop')">商品下单</button>
      <button type="button" :class="{ active: tab === 'orders' }" @click="switchTab('orders')">我的商品订单<template v-if="pendingCount > 0">（{{ pendingCount }}）</template></button>
    </div>

    <!-- ============ 商品下单 ============ -->
    <template v-if="tab === 'shop'">
      <!-- 购物车 -->
      <template v-if="cart.length > 0">
        <div class="section-title">
          <h2>购物车（{{ cartCount }} 件）</h2>
          <button class="link" type="button" @click="clearCart">清空</button>
        </div>
        <div class="card card-pad mb12">
          <div v-for="c in cart" :key="c.sku_id" class="cart-line">
            <div class="grow">
              <div class="sm bold">{{ c.name }} <span class="small muted" style="font-weight: 400">{{ c.spec }}</span></div>
              <div class="small muted num">{{ yuan(c.price_cents) }}/{{ c.unit || '件' }}</div>
            </div>
            <div class="qty-stepper">
              <button type="button" aria-label="减少" @click="changeQty(c.sku_id, -1)">−</button>
              <span class="qty-num">{{ c.qty }}</span>
              <button type="button" class="plus" aria-label="增加" :disabled="c.qty >= c.stock" @click="changeQty(c.sku_id, 1)">+</button>
            </div>
            <div class="right num bold sm" style="min-width: 60px">{{ yuan(c.price_cents * c.qty) }}</div>
            <button class="cart-del" type="button" aria-label="删除" @click="removeCart(c.sku_id)"><Icon name="trash" :size="15" /></button>
          </div>
          <hr class="dashed" />
          <div class="between">
            <div>
              <div class="small muted">本地估价（未含会员折扣与配送费）</div>
              <div class="num bold text-primary" style="font-size: 20px">{{ yuan(cartTotalCents) }}</div>
            </div>
            <button class="btn btn-primary" type="button" @click="openCheckout">去下单</button>
          </div>
          <div v-if="cartHasDiscount" class="hint mt8">购物车含会员折扣商品，结算时关联宠物可按会员卡享会员价，具体以报价为准</div>
        </div>
      </template>

      <!-- 分类 -->
      <div class="cat-strip">
        <button type="button" class="chip" :class="{ active: activeCat === '' }" @click="activeCat = ''">全部</button>
        <button v-for="c in categories" :key="c" type="button" class="chip" :class="{ active: activeCat === c }" @click="activeCat = c">{{ c }}</button>
      </div>

      <Skeleton v-if="productsLoading" type="cards" :cards="2" />
      <div v-else-if="filteredProducts.length === 0" class="card empty">
        <div class="big-ico">🛍️</div>
        暂无可购买的商品
      </div>
      <div v-else class="col gap12">
        <div v-for="p in filteredProducts" :key="p.id" class="card card-pad">
          <div class="row wrap gap6">
            <span class="bold" style="font-size: 15.5px">{{ p.name }}</span>
            <span v-if="p.category" class="badge badge-muted">{{ p.category }}</span>
            <span v-if="p.discount_eligible" class="badge badge-soft">会员折扣</span>
          </div>
          <div v-if="p.description" class="small muted mt4">{{ p.description }}</div>
          <div v-if="p.discount_eligible" class="small mt4" style="color: var(--primary-ink)">会员价以关联宠物为准，结算时按所选宠物会员卡自动计算</div>
          <div class="col gap8 mt8">
            <div v-for="s in p.skus || []" :key="s.id" class="sku-row" :class="{ active: qtyOf(s.id) > 0 }">
              <div class="grow">
                <div class="sm bold">{{ s.spec || '默认规格' }}</div>
                <div class="small muted">库存 {{ s.stock }} {{ s.unit || '件' }}<template v-if="s.stock <= 0"> · 已售罄</template></div>
              </div>
              <div class="right">
                <div class="num bold text-primary">{{ yuan(s.price_cents) }}<span class="small muted" style="font-weight: 400">/{{ s.unit || '件' }}</span></div>
              </div>
              <div v-if="qtyOf(s.id) > 0" class="qty-stepper">
                <button type="button" aria-label="减少" @click="changeSkuQty(p, s, -1)">−</button>
                <span class="qty-num">{{ qtyOf(s.id) }}</span>
                <button type="button" class="plus" aria-label="增加" :disabled="qtyOf(s.id) >= s.stock" @click="changeSkuQty(p, s, 1)">+</button>
              </div>
              <button v-else class="btn btn-soft btn-sm" type="button" :disabled="s.stock <= 0" @click="changeSkuQty(p, s, 1)">加入</button>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- ============ 我的商品订单 ============ -->
    <template v-else>
      <div class="chips mb12">
        <button v-for="f in orderFilters" :key="f.value" type="button" class="chip" :class="{ active: orderFilter === f.value }" @click="orderFilter = f.value">
          {{ f.label }}<template v-if="orderCount(f.value) > 0">（{{ orderCount(f.value) }}）</template>
        </button>
      </div>
      <Skeleton v-if="ordersLoading && orders.length === 0" type="list" :rows="3" />
      <div v-else-if="filteredOrders.length === 0" class="card empty">
        <div class="big-ico">🧾</div>
        {{ orders.length === 0 ? '还没有商品订单' : '该状态下暂无订单' }}
        <div v-if="orders.length === 0" class="mt12"><button class="btn btn-primary btn-sm" type="button" @click="switchTab('shop')">去逛逛商品</button></div>
      </div>
      <div v-else class="col gap12">
        <div v-for="o in filteredOrders" :key="o.id" class="card card-pad" style="cursor: pointer" @click="openOrderDetail(o)">
          <div class="between" style="align-items: flex-start">
            <div class="grow">
              <div class="row wrap gap6">
                <span class="badge" :class="goodsBadge(o.status)">{{ o.status_label || GOODS_ORDER_STATUS_LABELS[o.status] || o.status }}</span>
                <span class="badge badge-teal">{{ o.delivery_type_label || DELIVERY_TYPE_LABELS[o.delivery_type] }}</span>
                <span v-if="o.status === 'paid' && o.delivery_type === 'delivery'" class="badge badge-soft">{{ o.delivery_status_label || DELIVERY_STATUS_LABELS[o.delivery_status] || '' }}</span>
              </div>
              <div class="small muted num mt4">{{ o.order_no }} · {{ shortTime(o.created_at) }}</div>
            </div>
            <div class="num bold text-primary nowrap" style="font-size: 18px">{{ yuan(o.total_cents) }}</div>
          </div>
          <div class="sm mt8">{{ (o.items || []).map((it: any) => it.name + (it.spec ? '（' + it.spec + '）' : '') + ' ×' + it.qty).join('、') }}</div>
          <div class="small muted mt4">
            <template v-if="o.delivery_type === 'delivery'">送至：{{ o.address_text }}<template v-if="o.delivery_at"> · {{ o.delivery_at }}</template></template>
            <template v-else>到店自提<template v-if="o.delivery_at"> · {{ o.delivery_at }}</template></template>
            <template v-if="o.pet_name"> · 关联宠物 {{ o.pet_name }}</template>
          </div>
          <div v-if="o.status === 'pending_payment'" class="row gap8 mt8" style="justify-content: flex-end">
            <button class="btn btn-sm" type="button" @click.stop="openOrderDetail(o)">查看详情</button>
            <button class="btn btn-danger-ghost btn-sm" type="button" @click.stop="cancelOrder(o)">取消订单</button>
          </div>
          <div v-else-if="o.status === 'paid'" class="small mt8 text-ok">
            门店已确认收款<template v-if="o.delivery_type === 'pickup'">，请凭订单号到店自提</template>
          </div>
          <div v-else class="small mt8 muted">订单已取消<template v-if="o.cancelled_reason">：{{ o.cancelled_reason }}</template></div>
        </div>
      </div>
    </template>

    <!-- ============ 下单确认 Sheet ============ -->
    <Sheet v-if="checkoutOpen" title="确认订单" tall @close="checkoutOpen = false">
      <div class="col gap12">
        <div class="card card-pad" style="box-shadow: none">
          <div class="label mb8">商品明细（{{ cartCount }} 件）</div>
          <div v-for="c in cart" :key="c.sku_id" class="row between" style="align-items: flex-start; padding: 4px 0">
            <div class="grow">
              <div class="sm bold">{{ c.name }}</div>
              <div class="small muted">{{ c.spec }} · {{ yuan(c.price_cents) }}/{{ c.unit || '件' }} ×{{ c.qty }}</div>
            </div>
            <div class="sm num bold">{{ yuan(c.price_cents * c.qty) }}</div>
          </div>
        </div>

        <div class="card card-pad" style="box-shadow: none">
          <div class="label mb8">关联宠物（可选）</div>
          <div class="chips">
            <button type="button" class="chip" :class="{ active: co.petId === null }" @click="co.petId = null">不关联</button>
            <button v-for="p in pets" :key="p.id" type="button" class="chip" :class="{ active: co.petId === p.id }" @click="co.petId = p.id">{{ p.name }}</button>
          </div>
          <div class="hint mt8">关联宠物后，折扣商品按该宠物的会员卡享会员价；不关联则按原价计算。</div>
        </div>

        <div class="card card-pad" style="box-shadow: none">
          <div class="label mb8">收货方式</div>
          <div class="seg">
            <button type="button" :class="{ active: co.deliveryType === 'pickup' }" @click="co.deliveryType = 'pickup'">到店自提</button>
            <button type="button" :class="{ active: co.deliveryType === 'delivery' }" @click="co.deliveryType = 'delivery'">送货上门</button>
          </div>
          <div v-if="co.deliveryType === 'pickup'" class="field mt12">
            <label>自提时间（选填）</label>
            <input v-model="co.pickupAt" class="input" type="datetime-local" />
            <div class="hint">到店自提请到门店付款取货；如填写时间需在营业时间（{{ openTime }}–{{ closeTime }}）内且晚于当前时间。</div>
          </div>
          <div v-else class="col gap12 mt12">
            <AddressPicker v-model="co.addressId" :addresses="addresses" label="收货地址" required @changed="loadAddresses" />
            <div class="field">
              <label>送货时间 <span class="req">*</span></label>
              <input v-model="co.deliveryAt" class="input" type="datetime-local" />
              <div class="hint">需在营业时间（{{ openTime }}–{{ closeTime }}）内且晚于当前时间。</div>
            </div>
          </div>
        </div>

        <div class="card card-pad" style="box-shadow: none">
          <div class="field">
            <label>备注（选填）</label>
            <input v-model.trim="co.note" class="input" maxlength="200" placeholder="如 送达前电话联系、商品挑选要求等" />
          </div>
        </div>

        <template v-if="!canQuote">
          <div class="card empty" style="padding: 18px">
            {{ co.deliveryType === 'delivery' ? (co.addressId ? '请填写送货时间后自动计算价格' : '请选择收货地址并填写送货时间后自动计算价格') : '请稍候，正在准备报价…' }}
          </div>
        </template>
        <template v-else-if="quoteError">
          <div class="alert-banner" style="background: var(--danger-soft); border-color: #f6c9d1; color: var(--danger-ink); cursor: default">
            <Icon name="info" :size="18" />
            <span class="grow">{{ quoteError }}</span>
          </div>
        </template>
        <template v-else-if="quoting && !quote">
          <div class="card empty" style="padding: 18px">正在计算价格…</div>
        </template>
        <template v-if="quote && !quoteError">
          <div class="section-title" style="margin-top: 4px"><h2>费用确认</h2><span v-if="quoting" class="small muted">正在更新…</span></div>
          <div class="receipt">
            <div v-for="it in quote.items || []" :key="it.sku_id" class="mb8">
              <div class="between sm" style="align-items: flex-start">
                <div class="grow">
                  <span class="bold">{{ it.name }}</span>
                  <span class="small muted"> {{ it.spec }} · {{ yuan(it.unit_price_cents) }}/{{ it.unit || '件' }} ×{{ it.qty }}</span>
                </div>
                <span class="num bold nowrap">{{ yuan(it.line_after_member_cents) }}</span>
              </div>
              <div v-if="it.member_discount_cents > 0" class="sum-row minus" style="font-size: 12.5px; padding-left: 6px">
                <span>会员折扣（{{ bpLabel(it.member_bp_applied) }}）</span><span class="v">-{{ yuan(it.member_discount_cents) }}</span>
              </div>
              <div v-else-if="it.discount_eligible && !co.petId" class="small muted" style="padding-left: 6px">会员折扣商品，关联宠物可享会员价</div>
            </div>
            <hr class="dashed" />
            <div class="sum-row"><span>商品小计</span><span class="v">{{ yuan(quote.items_total_cents) }}</span></div>
            <div v-if="quote.member_discount_cents > 0" class="sum-row minus">
              <span>会员优惠<template v-if="quote.pet_name">（{{ quote.pet_name }}）</template></span><span class="v">-{{ yuan(quote.member_discount_cents) }}</span>
            </div>
            <div class="sum-row">
              <span>{{ quote.delivery_type === 'delivery' ? '配送费' : '配送费（到店自提免收）' }}</span><span class="v">{{ yuan(quote.delivery_fee_cents) }}</span>
            </div>
            <hr class="dashed" />
            <div class="sum-total">
              <span class="lbl">应付金额</span>
              <span class="amt text-primary">{{ yuan(quote.total_cents) }}</span>
            </div>
            <div class="small muted mt8">预计获得 <span class="bold text-ok">+{{ quote.points_earned }}</span> 积分（门店确认收款后计入）</div>
            <div v-if="quote.delivery_type === 'delivery' && quote.address_text" class="small muted mt4">送至：{{ quote.address_text }}<template v-if="quote.delivery_at"> · {{ quote.delivery_at }}</template></div>
            <div v-else-if="quote.delivery_at" class="small muted mt4">自提时间：{{ quote.delivery_at }}</div>
          </div>
          <div class="hint">提交后订单为「待付款」，请到店付款，门店确认收款后订单生效；实际以门店收款时价格为准。</div>
        </template>
      </div>
      <template #foot>
        <button class="btn" type="button" @click="checkoutOpen = false">返回修改</button>
        <button class="btn btn-primary" type="button" :disabled="!quote || !!quoteError || quoting || submitting || !canQuote" @click="submitOrder">
          {{ submitting ? '提交中…' : quote ? '提交订单 ' + yuan(quote.total_cents) : '提交订单' }}
        </button>
      </template>
    </Sheet>

    <!-- ============ 商品订单详情 Sheet ============ -->
    <Sheet v-if="detailSheet" title="商品订单详情" tall @close="detailSheet = false">
      <div v-if="detailLoading" class="empty" style="padding: 18px">正在加载订单详情…</div>
      <div v-else-if="!detailOrder" class="empty" style="padding: 18px">订单不存在或无权查看</div>
      <template v-else>
        <div class="receipt mb12">
          <div class="between mb8" style="align-items: flex-start">
            <div>
              <div class="bold" style="font-size: 16px">{{ detailOrder.delivery_type_label || DELIVERY_TYPE_LABELS[detailOrder.delivery_type] }}</div>
              <div class="small muted num mt4">{{ detailOrder.order_no }}</div>
              <div class="small muted num">{{ (detailOrder.created_at || '').slice(0, 16) }}</div>
            </div>
            <span class="badge badge-lg" :class="goodsBadge(detailOrder.status)">{{ detailOrder.status_label || GOODS_ORDER_STATUS_LABELS[detailOrder.status] || detailOrder.status }}</span>
          </div>
          <div v-if="detailOrder.pet_name" class="small muted">关联宠物：{{ detailOrder.pet_name }}</div>
          <template v-if="detailOrder.delivery_type === 'delivery'">
            <div class="small muted mt4">收货地址：{{ detailOrder.address_text }}</div>
            <div v-if="detailOrder.delivery_at" class="small muted num">期望送达：{{ detailOrder.delivery_at }}</div>
          </template>
          <div v-else-if="detailOrder.delivery_at" class="small muted num mt4">自提时间：{{ detailOrder.delivery_at }}</div>
          <hr class="divider" />
          <div v-for="it in detailOrder.items || []" :key="it.id" class="mb8">
            <div class="between sm" style="align-items: flex-start">
              <div class="grow">
                <div class="bold">{{ it.name }}</div>
                <div class="small muted">{{ it.spec }} · {{ yuan(it.unit_price_cents) }}/{{ it.unit || '件' }} ×{{ it.qty }}</div>
              </div>
              <div class="num bold nowrap">{{ yuan(it.line_after_member_cents) }}</div>
            </div>
            <div v-if="it.member_discount_cents > 0" class="sum-row minus" style="font-size: 12.5px; padding-left: 6px">
              <span>会员折扣（{{ bpLabel(it.member_bp_applied) }}）</span><span class="v">-{{ yuan(it.member_discount_cents) }}</span>
            </div>
          </div>
          <hr class="dashed" />
          <div class="sum-row"><span>商品小计</span><span class="v">{{ yuan(detailOrder.items_total_cents) }}</span></div>
          <div v-if="detailOrder.member_discount_cents > 0" class="sum-row minus"><span>会员优惠</span><span class="v">-{{ yuan(detailOrder.member_discount_cents) }}</span></div>
          <div v-if="detailOrder.delivery_fee_cents > 0" class="sum-row"><span>配送费</span><span class="v">{{ yuan(detailOrder.delivery_fee_cents) }}</span></div>
          <div class="sum-total mt8">
            <span class="lbl">下单金额</span>
            <span class="amt text-primary">{{ yuan(detailOrder.total_cents) }}</span>
          </div>
          <div class="small muted mt4">预计获得 {{ detailOrder.points_earned }} 积分（门店确认收款后计入）</div>
          <template v-if="detailOrder.status === 'paid'">
            <hr class="divider" />
            <div class="small text-ok">门店已确认收款<span v-if="detailOrder.paid_at">（{{ (detailOrder.paid_at || '').slice(0, 16) }}）</span></div>
            <div v-if="detailOrder.delivery_type === 'delivery'" class="small muted mt4">配送状态：{{ detailOrder.delivery_status_label || DELIVERY_STATUS_LABELS[detailOrder.delivery_status] || '—' }}</div>
            <div v-else class="small muted mt4">请凭订单号到店自提</div>
          </template>
          <template v-if="detailOrder.note">
            <hr class="divider" />
            <div class="small muted">备注：{{ detailOrder.note }}</div>
          </template>
          <template v-if="detailOrder.status === 'cancelled'">
            <hr class="divider" />
            <div class="small muted">已取消<template v-if="detailOrder.cancelled_reason">：{{ detailOrder.cancelled_reason }}</template><template v-if="detailOrder.cancelled_at">（{{ (detailOrder.cancelled_at || '').slice(0, 16) }}）</template></div>
          </template>
        </div>

        <template v-if="detailOrder.status === 'pending_payment'">
          <div class="section-title" style="margin-top: 4px"><h2>按当前价格重算</h2></div>
          <template v-if="detailOrder.current_quote && detailOrder.current_quote.stock_ok === false">
            <div class="alert-banner" style="background: var(--danger-soft); border-color: #f6c9d1; color: var(--danger-ink); cursor: default">
              <Icon name="info" :size="18" />
              <span class="grow">{{ detailOrder.current_quote.error || '当前商品库存或价格有变动，请联系门店' }}</span>
            </div>
          </template>
          <template v-else-if="detailOrder.current_quote">
            <div class="card card-pad mb12" style="box-shadow: none; background: var(--surface-2)">
              <div v-if="detailOrder.current_quote.total_cents !== detailOrder.total_cents" class="small mb8" style="color: var(--warn-ink)">
                商品价格或会员折扣已变动，门店收款时将按当前价格结算，请以下方当前应付为准。
              </div>
              <div v-for="it in detailOrder.current_quote.items || []" :key="it.sku_id" class="between sm" style="align-items: flex-start; padding: 3px 0">
                <div class="grow">
                  <div class="bold">{{ it.name }} <span class="small muted" style="font-weight: 400">{{ it.spec }} ×{{ it.qty }}</span></div>
                  <div v-if="it.member_discount_cents > 0" class="small muted">会员折扣（{{ bpLabel(it.member_bp_applied) }}）-{{ yuan(it.member_discount_cents) }}</div>
                </div>
                <span class="num bold nowrap">{{ yuan(it.line_after_member_cents) }}</span>
              </div>
              <hr class="dashed" />
              <div class="sum-row"><span>商品小计</span><span class="v">{{ yuan(detailOrder.current_quote.items_total_cents) }}</span></div>
              <div v-if="detailOrder.current_quote.member_discount_cents > 0" class="sum-row minus"><span>会员优惠</span><span class="v">-{{ yuan(detailOrder.current_quote.member_discount_cents) }}</span></div>
              <div v-if="detailOrder.current_quote.delivery_fee_cents > 0" class="sum-row"><span>配送费</span><span class="v">{{ yuan(detailOrder.current_quote.delivery_fee_cents) }}</span></div>
              <div class="sum-total mt8">
                <span class="lbl">当前应付</span>
                <span class="amt text-primary">{{ yuan(detailOrder.current_quote.total_cents) }}</span>
              </div>
              <div class="small muted mt4">预计积分 +{{ detailOrder.current_quote.points_earned }} · 请到店付款，门店确认收款后订单生效</div>
            </div>
          </template>
          <hr class="dashed" />
          <button class="btn btn-danger-ghost btn-block" type="button" :disabled="cancelling" @click="cancelOrder(detailOrder)">{{ cancelling ? '取消中…' : '取消订单' }}</button>
          <div class="hint center mt8">仅待付款订单可取消；取消后不可恢复</div>
        </template>
      </template>
    </Sheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { get, post } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { yuan, bpLabel, shortTime, GOODS_ORDER_STATUS_LABELS, DELIVERY_TYPE_LABELS, DELIVERY_STATUS_LABELS } from '../utils/format';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import Skeleton from '../components/Skeleton.vue';
import AddressPicker from '../components/AddressPicker.vue';

interface CartItem {
  sku_id: number;
  product_id: number;
  name: string;
  spec: string;
  unit: string;
  price_cents: number;
  stock: number;
  qty: number;
  discount_eligible: boolean;
}

const route = useRoute();
const tab = ref<'shop' | 'orders'>(route.query.tab === 'orders' ? 'orders' : 'shop');

const openTime = computed(() => store.storeInfo?.open_time || '09:00');
const closeTime = computed(() => store.storeInfo?.close_time || '20:00');

// ---------- 商品 / 宠物 / 地址 ----------
const products = ref<any[]>([]);
const productsLoading = ref(false);
const activeCat = ref('');
const pets = ref<any[]>([]);
const addresses = ref<any[]>([]);
const cart = ref<CartItem[]>([]);

const defaultAddressId = computed<number | null>(() => {
  const d = addresses.value.find((a: any) => a.is_default) || addresses.value[0];
  return d ? d.id : null;
});

async function loadProducts() {
  productsLoading.value = true;
  try {
    products.value = await get('/api/pwa/products');
  } catch (e) {
    toastError(e);
  } finally {
    productsLoading.value = false;
  }
}
async function loadPets() {
  try {
    pets.value = await get('/api/pwa/pets');
  } catch {
    /* ignore */
  }
}
async function loadAddresses() {
  try {
    addresses.value = await get('/api/pwa/addresses');
    if (co.deliveryType === 'delivery' && (co.addressId === null || !addresses.value.some((a: any) => a.id === co.addressId))) {
      co.addressId = defaultAddressId.value;
    }
  } catch (e) {
    toastError(e);
  }
}

const categories = computed(() => {
  const set: string[] = [];
  for (const p of products.value) {
    if (p.category && !set.includes(p.category)) set.push(p.category);
  }
  return set;
});
const filteredProducts = computed(() => (activeCat.value ? products.value.filter((p: any) => p.category === activeCat.value) : products.value));

// ---------- 购物车 ----------
const cartCount = computed(() => cart.value.reduce((s, c) => s + c.qty, 0));
const cartTotalCents = computed(() => cart.value.reduce((s, c) => s + c.price_cents * c.qty, 0));
const cartHasDiscount = computed(() => cart.value.some((c) => c.discount_eligible));
const cartSignature = computed(() => cart.value.map((c) => `${c.sku_id}:${c.qty}`).join(','));

function qtyOf(skuId: number): number {
  return cart.value.find((c) => c.sku_id === skuId)?.qty || 0;
}
function changeSkuQty(p: any, s: any, delta: number) {
  const i = cart.value.findIndex((c) => c.sku_id === s.id);
  if (i < 0) {
    if (delta <= 0) return;
    if (s.stock <= 0) return toast('该规格已售罄', 'error');
    cart.value.push({
      sku_id: s.id,
      product_id: p.id,
      name: p.name,
      spec: s.spec || '',
      unit: s.unit || '',
      price_cents: Number(s.price_cents),
      stock: Number(s.stock),
      qty: 1,
      discount_eligible: !!p.discount_eligible,
    });
    return;
  }
  changeQty(s.id, delta);
}
function changeQty(skuId: number, delta: number) {
  const i = cart.value.findIndex((c) => c.sku_id === skuId);
  if (i < 0) return;
  const item = cart.value[i];
  const next = item.qty + delta;
  if (next <= 0) {
    cart.value.splice(i, 1);
    return;
  }
  if (next > item.stock) return toast(`库存仅剩 ${item.stock} ${item.unit || '件'}`, 'error');
  item.qty = next;
}
function removeCart(skuId: number) {
  const i = cart.value.findIndex((c) => c.sku_id === skuId);
  if (i >= 0) cart.value.splice(i, 1);
}
function clearCart() {
  cart.value = [];
}

// ---------- 下单 ----------
const checkoutOpen = ref(false);
const co = reactive<{
  petId: number | null;
  deliveryType: 'pickup' | 'delivery';
  addressId: number | null;
  deliveryAt: string;
  pickupAt: string;
  note: string;
}>({
  petId: null,
  deliveryType: 'pickup',
  addressId: null,
  deliveryAt: '',
  pickupAt: '',
  note: '',
});

function toApiDateTime(v: string): string {
  return v ? v.replace('T', ' ').slice(0, 16) : '';
}

const canQuote = computed(() => cart.value.length > 0 && (co.deliveryType === 'pickup' || (!!co.addressId && !!co.deliveryAt)));

function buildOrderPayload(): any | null {
  if (!cart.value.length) return null;
  const body: any = {
    items: cart.value.map((c) => ({ sku_id: c.sku_id, qty: c.qty })),
    delivery_type: co.deliveryType,
  };
  if (co.petId) body.pet_id = co.petId;
  if (co.deliveryType === 'delivery') {
    if (!co.addressId || !co.deliveryAt) return null;
    body.address_id = co.addressId;
    body.delivery_at = toApiDateTime(co.deliveryAt);
  } else if (co.pickupAt) {
    body.delivery_at = toApiDateTime(co.pickupAt);
  }
  if (co.note.trim()) body.note = co.note.trim();
  return body;
}

const quote = ref<any>(null);
const quoteError = ref('');
const quoting = ref(false);
const submitting = ref(false);
let quoteSeq = 0;
let quoteTimer: any = null;

async function runQuote() {
  const seq = ++quoteSeq;
  quoteError.value = '';
  const payload = buildOrderPayload();
  if (!payload) {
    quote.value = null;
    quoting.value = false;
    return;
  }
  quoting.value = true;
  try {
    const r = await post('/api/pwa/goods-orders/quote', payload);
    if (seq !== quoteSeq) return;
    quote.value = r;
  } catch (e: any) {
    if (seq !== quoteSeq) return;
    quote.value = null;
    quoteError.value = e?.message || '无法计算价格，请检查填写内容';
  } finally {
    if (seq === quoteSeq) quoting.value = false;
  }
}
function scheduleQuote() {
  if (quoteTimer) clearTimeout(quoteTimer);
  quoteTimer = setTimeout(() => {
    quoteTimer = null;
    runQuote();
  }, 220);
}

watch([cartSignature, () => co.petId, () => co.deliveryType, () => co.addressId, () => co.deliveryAt, () => co.pickupAt], () => {
  if (checkoutOpen.value) scheduleQuote();
});
watch(
  () => co.deliveryType,
  (t) => {
    if (t === 'delivery' && (co.addressId === null || !addresses.value.some((a: any) => a.id === co.addressId))) {
      co.addressId = defaultAddressId.value;
    }
  }
);

function openCheckout() {
  if (!cart.value.length) return;
  if (co.deliveryType === 'delivery' && !co.addressId) co.addressId = defaultAddressId.value;
  checkoutOpen.value = true;
  quote.value = null;
  quoteError.value = '';
  if (canQuote.value) runQuote();
}

function resetCheckout() {
  if (quoteTimer) {
    clearTimeout(quoteTimer);
    quoteTimer = null;
  }
  quoteSeq += 1;
  co.petId = null;
  co.deliveryType = 'pickup';
  co.addressId = null;
  co.deliveryAt = '';
  co.pickupAt = '';
  co.note = '';
  quote.value = null;
  quoteError.value = '';
}

async function submitOrder() {
  if (submitting.value || quoting.value || !quote.value || quoteError.value) return;
  const payload = buildOrderPayload();
  if (!payload) return toast('请完善下单信息', 'error');
  submitting.value = true;
  try {
    await post('/api/pwa/goods-orders', payload);
    toast('下单成功，请到店付款', 'info');
    checkoutOpen.value = false;
    resetCheckout();
    cart.value = [];
    tab.value = 'orders';
    await loadOrders();
  } catch (e) {
    toastError(e);
  } finally {
    submitting.value = false;
  }
}

// ---------- 我的商品订单 ----------
const orders = ref<any[]>([]);
const ordersLoading = ref(false);
const orderFilter = ref('all');
const orderFilters = [
  { value: 'all', label: '全部' },
  { value: 'pending_payment', label: '待付款' },
  { value: 'paid', label: '已付款' },
  { value: 'cancelled', label: '已取消' },
];
const pendingCount = computed(() => orders.value.filter((o: any) => o.status === 'pending_payment').length);
const filteredOrders = computed(() => (orderFilter.value === 'all' ? orders.value : orders.value.filter((o: any) => o.status === orderFilter.value)));

function orderCount(v: string): number {
  return v === 'all' ? orders.value.length : orders.value.filter((o: any) => o.status === v).length;
}
function goodsBadge(s: string) {
  return { pending_payment: 'badge-warn', paid: 'badge-ok', cancelled: 'badge-muted' }[s] || 'badge-muted';
}
async function loadOrders() {
  ordersLoading.value = true;
  try {
    orders.value = await get('/api/pwa/goods-orders');
  } catch (e) {
    toastError(e);
  } finally {
    ordersLoading.value = false;
  }
}

function switchTab(t: 'shop' | 'orders') {
  tab.value = t;
  if (t === 'orders') loadOrders();
  else if (products.value.length === 0 && !productsLoading.value) loadProducts();
}

// ---------- 订单详情 / 取消 ----------
const detailSheet = ref(false);
const detailLoading = ref(false);
const detailOrder = ref<any>(null);
const cancelling = ref(false);

async function openOrderDetail(o: any) {
  detailSheet.value = true;
  detailLoading.value = true;
  detailOrder.value = null;
  try {
    detailOrder.value = await get(`/api/pwa/goods-orders/${o.id}`);
  } catch (e) {
    toastError(e);
    detailSheet.value = false;
  } finally {
    detailLoading.value = false;
  }
}

async function cancelOrder(o: any) {
  if (cancelling.value) return;
  const ok = await confirmDialog(`确认取消商品订单 ${o.order_no}？取消后不可恢复，需要请重新下单。`, {
    danger: true,
    confirmText: '取消订单',
    cancelText: '再想想',
  });
  if (!ok) return;
  cancelling.value = true;
  try {
    await post(`/api/pwa/goods-orders/${o.id}/cancel`, {});
    toast('订单已取消');
    await loadOrders();
    if (detailSheet.value && detailOrder.value && detailOrder.value.id === o.id) {
      try {
        detailOrder.value = await get(`/api/pwa/goods-orders/${o.id}`);
      } catch {
        /* ignore */
      }
    }
  } catch (e) {
    toastError(e);
  } finally {
    cancelling.value = false;
  }
}

watch(
  () => route.query.tab,
  (t) => {
    const next = t === 'orders' ? 'orders' : 'shop';
    if (next !== tab.value) switchTab(next);
  }
);

onMounted(async () => {
  loadPets();
  loadAddresses();
  await loadProducts();
  if (tab.value === 'orders') await loadOrders();
});
</script>
