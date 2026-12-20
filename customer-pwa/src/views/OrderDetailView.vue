<template>
  <div class="page nobar">
    <div class="subbar">
      <button class="back-btn" type="button" aria-label="返回" @click="goBack"><Icon name="back" :size="19" /></button>
      <h1>订单详情</h1>
      <span class="side-btn"></span>
    </div>

    <Skeleton v-if="loading" type="detail" />
    <div v-else-if="!order" class="card empty">
      <div class="big-ico">🧾</div>
      订单不存在或无权查看
    </div>
    <template v-else>
      <div class="receipt">
        <div class="between mb8" style="align-items: flex-start">
          <div>
            <div class="bold" style="font-size: 17px">{{ SOURCE_LABELS[order.source] || '消费订单' }}</div>
            <div class="small muted num mt4">{{ order.order_no }}</div>
            <div class="small muted num">{{ order.created_at.slice(0, 16) }} · {{ order.day_type === 'holiday' ? '节假日' : '工作日' }}</div>
          </div>
          <span class="badge badge-lg" :class="order.status === 'refunded' ? 'badge-muted' : 'badge-ok'">{{ ORDER_STATUS_LABELS[order.status] || order.status }}</span>
        </div>

        <hr class="divider" />

        <div v-for="it in order.items" :key="it.id" class="mb12">
          <div class="row between" style="align-items: flex-start">
            <div class="grow">
              <div class="sm bold">{{ it.name }}<template v-if="it.item_type === 'reward'"> <span class="badge badge-soft" style="margin-left: 4px">积分兑换</span></template></div>
              <div v-if="it.spec" class="small muted">{{ it.spec }}</div>
              <div v-if="it.pet_name" class="small muted">宠物：{{ it.pet_name }}</div>
            </div>
            <div class="right nowrap">
              <div v-if="(it.points_cost || 0) > 0" class="sm bold text-primary">-{{ it.points_cost }} 分</div>
              <template v-else>
                <div class="sm num">{{ yuan(it.unit_price_cents) }} × {{ it.qty }}</div>
                <div class="sm num bold">{{ yuan(it.net_amount_cents) }}</div>
              </template>
            </div>
          </div>
          <div v-if="it.member_discount_cents > 0" class="sum-row minus" style="font-size: 12.5px; padding-left: 8px">
            <span>会员折扣（{{ bpLabel(it.member_bp_applied) }}）</span><span class="v">-{{ yuan(it.member_discount_cents) }}</span>
          </div>
          <div v-if="it.order_discount_alloc_cents > 0" class="sum-row minus" style="font-size: 12.5px; padding-left: 8px">
            <span>整单优惠分摊</span><span class="v">-{{ yuan(it.order_discount_alloc_cents) }}</span>
          </div>
        </div>

        <template v-if="(order.grooming_records || []).length > 0">
          <hr class="divider" />
          <div class="section-title"><h2>洗护记录</h2></div>
          <div v-for="r in order.grooming_records" :key="r.id" class="card card-pad mb12" style="box-shadow: none">
            <div v-if="r.coat_skin" class="gr-row"><span class="gr-label">毛况 / 皮肤</span><span>{{ r.coat_skin }}</span></div>
            <div v-if="r.style" class="gr-row"><span class="gr-label">造型 / 剪毛</span><span>{{ r.style }}</span></div>
            <div v-if="r.advice_feedback" class="gr-row"><span class="gr-label">下次建议 / 客户反馈</span><span>{{ r.advice_feedback }}</span></div>
            <div v-if="r.notes" class="gr-row"><span class="gr-label">备注</span><span>{{ r.notes }}</span></div>
            <div v-if="(r.photo_ids || []).length > 0" class="photo-grid">
              <img
                v-for="pid in r.photo_ids"
                :key="pid"
                :src="'/api/pwa/grooming-photos/' + pid"
                alt="洗护照片"
                loading="lazy"
                @click="previewPhoto = '/api/pwa/grooming-photos/' + pid"
              />
            </div>
            <div v-if="(r.videos || []).length > 0" class="video-list">
              <video
                v-for="v in r.videos"
                :key="v.id"
                class="care-video"
                controls
                playsinline
                preload="metadata"
                :src="'/api/pwa/grooming-videos/' + v.id"
              ></video>
            </div>
            <div v-if="!r.coat_skin && !r.style && !r.advice_feedback && !r.notes && !(r.photo_ids || []).length && !(r.videos || []).length" class="small muted">本次洗护记录暂无文字与照片视频</div>
          </div>
        </template>

        <hr class="divider" />

        <div class="sum-row"><span>商品 / 服务小计</span><span class="v">{{ yuan(order.subtotal_cents) }}</span></div>
        <div v-if="order.member_discount_total_cents > 0" class="sum-row minus"><span>会员折扣</span><span class="v">-{{ yuan(order.member_discount_total_cents) }}</span></div>
        <div v-if="order.manual_discount_cents > 0" class="sum-row minus"><span>整单优惠</span><span class="v">-{{ yuan(order.manual_discount_cents) }}</span></div>
        <hr class="dashed" />
        <div class="sum-total">
          <span class="lbl">实付金额</span>
          <span class="amt" :class="order.status === 'paid' ? 'text-primary' : 'muted'">{{ yuan(order.total_cents) }}</span>
        </div>

        <template v-if="(order.payments || []).length > 0">
          <hr class="divider" />
          <div v-for="(p, i) in order.payments" :key="i" class="sum-row"><span>支付 · {{ p.method_name }}</span><span class="v">{{ yuan(p.amount_cents) }}</span></div>
        </template>

        <div v-if="order.points_earned > 0" class="sum-row mt8" style="color: var(--ok)"><span>本单获得积分</span><span class="v">+{{ order.points_earned }} 分</span></div>

        <template v-if="order.remark">
          <hr class="divider" />
          <div class="small muted">备注：{{ order.remark }}</div>
        </template>

        <template v-if="order.status === 'refunded'">
          <hr class="divider" />
          <div class="small" style="color: var(--danger-ink)">该订单已退单<span v-if="order.refunded_at">（{{ order.refunded_at.slice(0, 16) }}）</span>，如有疑问请联系门店。</div>
        </template>
      </div>

      <div class="hint center mt12">消费每满 1 元积 1 分，积分归主人所有，名下宠物通用</div>
    </template>

    <Sheet v-if="previewPhoto" title="洗护照片" @close="previewPhoto = null">
      <img :src="previewPhoto" alt="洗护照片" style="width: 100%; border-radius: 16px; display: block" />
    </Sheet>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get } from '../api';
import { toastError } from '../store';
import { yuan, bpLabel, SOURCE_LABELS, ORDER_STATUS_LABELS } from '../utils/format';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';
import Sheet from '../components/Sheet.vue';

const route = useRoute();
const router = useRouter();
const order = ref<any>(null);
const loading = ref(true);
const previewPhoto = ref<string | null>(null);

function goBack() {
  if (window.history.length > 1) router.back();
  else router.push('/orders');
}

onMounted(async () => {
  try {
    order.value = await get(`/api/pwa/orders/${route.params.id}`);
  } catch (e) {
    toastError(e);
    order.value = null;
  } finally {
    loading.value = false;
  }
});
</script>
