<template>
  <div class="page">
    <div class="page-head">
      <div class="page-title">预约洗护</div>
      <div class="page-sub">在线预约，到店无需等待</div>
    </div>

    <div class="seg mb12">
      <button type="button" :class="{ active: tab === 'list' }" @click="switchTab('list')">我的预约</button>
      <button type="button" :class="{ active: tab === 'new' }" @click="switchTab('new')">新建预约</button>
    </div>

    <!-- ============ 我的预约 ============ -->
    <template v-if="tab === 'list'">
      <Skeleton v-if="loadingList" type="list" :rows="4" />
      <template v-else>
        <div v-if="appts.length === 0" class="card empty">
          <div class="big-ico">📅</div>
          还没有预约记录
          <div class="mt12"><button class="btn btn-primary btn-sm" type="button" @click="switchTab('new')">去预约洗护</button></div>
        </div>

        <template v-if="activeAppts.length > 0">
          <div class="section-title"><h2>进行中的预约</h2></div>
          <div class="col">
            <div v-for="a in activeAppts" :key="a.id" class="card appt-card">
              <div class="row nowrap" style="align-items: stretch; gap: 12px">
                <div class="appt-date-badge">
                  <span class="m">{{ monthDay(a.start_at.slice(0, 10)) }}</span>
                  <span class="d">{{ dayNum(a.start_at.slice(0, 10)) }}</span>
                  <span class="m">{{ weekdayShort(a.start_at.slice(0, 10)) }}</span>
                </div>
                <div class="grow">
                  <div class="row wrap gap6">
                    <span class="bold" style="font-size: 16px">{{ a.pet_name }}</span>
                    <span class="badge" :class="statusBadge(a.status)">{{ a.status_label }}</span>
                  </div>
                  <div class="sm muted num mt4">{{ a.start_at.slice(11, 16) }} 开始 · 约 {{ a.duration_minutes }} 分钟</div>
                  <div class="sm muted">{{ (a.items || []).map((it: any) => it.service_name + '·' + it.variant_name).join('、') }}</div>
                  <div class="small muted mt4">美容师：{{ a.groomer_name || '到店安排' }}</div>
                  <div v-if="a.estimated_price_cents !== null && a.estimated_price_cents !== undefined" class="small muted num mt4">
                    预估 <span class="bold text-primary">{{ yuan(a.estimated_price_cents) }}</span><template v-if="errandFeeTotal(a) > 0">（已含取送费 {{ yuan(errandFeeTotal(a)) }}）</template>
                  </div>
                  <div v-if="a.pickup_required || a.dropoff_required" class="errand-box mt8">
                    <template v-if="a.pickup_required">
                      <div class="errand-line">
                        <span class="badge" :class="errandBadge(a.pickup_status)">上门接宠 · {{ ERRAND_STATUS_LABELS[a.pickup_status] || a.pickup_status }}</span>
                        <span class="small muted num">{{ shortTime(a.pickup_at) }}</span>
                        <span v-if="a.pickup_fee_cents > 0" class="small muted num">+{{ yuan(a.pickup_fee_cents) }}</span>
                      </div>
                      <div class="small muted">{{ a.pickup_address_text }}</div>
                    </template>
                    <hr v-if="a.pickup_required && a.dropoff_required" class="errand-sep" />
                    <template v-if="a.dropoff_required">
                      <div class="errand-line">
                        <span class="badge" :class="errandBadge(a.dropoff_status)">上门送宠 · {{ ERRAND_STATUS_LABELS[a.dropoff_status] || a.dropoff_status }}</span>
                        <span class="small muted num">{{ shortTime(a.dropoff_at) }}</span>
                        <span v-if="a.dropoff_fee_cents > 0" class="small muted num">+{{ yuan(a.dropoff_fee_cents) }}</span>
                      </div>
                      <div class="small muted">{{ a.dropoff_address_text }}</div>
                    </template>
                  </div>
                  <div v-if="a.notes" class="small muted mt4">备注：{{ a.notes }}</div>
                </div>
              </div>
              <hr class="dashed" />
              <template v-if="a.status === 'pending' || a.status === 'booked'">
                <div class="row gap8" style="justify-content: flex-end">
                  <button class="btn btn-sm" type="button" @click="openApptDetail(a)">详情</button>
                  <button class="btn btn-sm" type="button" @click="openReschedule(a)">改期</button>
                  <button class="btn btn-danger-ghost btn-sm" type="button" @click="cancelAppt(a)">取消预约</button>
                </div>
                <div class="hint mt8">距开始不足 {{ rulesHint }} 小时需联系门店处理</div>
              </template>
              <div v-else class="row between gap8">
                <span class="hint">已到店 / 服务中，如需变更请联系门店</span>
                <button class="btn btn-sm" type="button" @click="openApptDetail(a)">查看详情</button>
              </div>
            </div>
          </div>
        </template>

        <template v-if="historyAppts.length > 0">
          <div class="section-title"><h2>历史预约</h2></div>
          <div class="col">
            <div v-for="a in historyAppts" :key="a.id" class="card appt-card">
              <div class="row nowrap" style="align-items: stretch; gap: 12px">
                <div class="appt-date-badge done">
                  <span class="m">{{ monthDay(a.start_at.slice(0, 10)) }}</span>
                  <span class="d">{{ dayNum(a.start_at.slice(0, 10)) }}</span>
                  <span class="m">{{ weekdayShort(a.start_at.slice(0, 10)) }}</span>
                </div>
                <div class="grow">
                  <div class="row wrap gap6">
                    <span class="bold" style="font-size: 15.5px">{{ a.pet_name }}</span>
                    <span class="badge" :class="statusBadge(a.status)">{{ a.status_label }}</span>
                  </div>
                  <div class="sm muted num mt4">{{ a.start_at.slice(0, 16) }} · 约 {{ a.duration_minutes }} 分钟</div>
                  <div class="sm muted">{{ (a.items || []).map((it: any) => it.service_name + '·' + it.variant_name).join('、') }}</div>
                  <div class="small muted mt4">美容师：{{ a.groomer_name || '到店安排' }}<template v-if="a.cancel_reason"> · 原因：{{ a.cancel_reason }}</template></div>
                  <div v-if="a.pickup_required || a.dropoff_required" class="errand-box mt8">
                    <template v-if="a.pickup_required">
                      <div class="errand-line">
                        <span class="badge" :class="errandBadge(a.pickup_status)">上门接宠 · {{ ERRAND_STATUS_LABELS[a.pickup_status] || a.pickup_status }}</span>
                        <span class="small muted num">{{ shortTime(a.pickup_at) }}</span>
                      </div>
                      <div class="small muted">{{ a.pickup_address_text }}</div>
                    </template>
                    <hr v-if="a.pickup_required && a.dropoff_required" class="errand-sep" />
                    <template v-if="a.dropoff_required">
                      <div class="errand-line">
                        <span class="badge" :class="errandBadge(a.dropoff_status)">上门送宠 · {{ ERRAND_STATUS_LABELS[a.dropoff_status] || a.dropoff_status }}</span>
                        <span class="small muted num">{{ shortTime(a.dropoff_at) }}</span>
                      </div>
                      <div class="small muted">{{ a.dropoff_address_text }}</div>
                    </template>
                  </div>
                </div>
              </div>
              <hr class="dashed" />
              <div class="row gap8" style="justify-content: flex-end">
                <button class="btn btn-sm" type="button" @click="openApptDetail(a)">查看详情与洗护记录</button>
              </div>
            </div>
          </div>
        </template>
      </template>
    </template>

    <!-- ============ 新建预约 ============ -->
    <template v-else>
      <div v-if="pets.length === 0" class="card empty">
        <div class="big-ico">🐾</div>
        还没有登记宠物，先到首页添加宠物吧
        <div class="mt12"><button class="btn btn-primary btn-sm" type="button" @click="router.push('/')">回首页添加宠物</button></div>
      </div>
      <div v-else class="col gap12">
        <!-- 宠物 -->
        <div class="card card-pad">
          <div class="label mb8">选择宠物</div>
          <div class="chips">
            <button v-for="p in pets" :key="p.id" type="button" class="chip" :class="{ active: form.petId === p.id }" @click="form.petId = p.id">
              {{ p.name }}
            </button>
          </div>
          <div v-if="selectedPet" class="hint mt8">
            {{ SPECIES_LABELS[selectedPet.species] || '宠物' }}<template v-if="selectedPet.weight_kg !== null && selectedPet.weight_kg !== undefined"> · {{ selectedPet.weight_kg }}kg</template>
            <template v-if="selectedPet.active_membership"> · {{ selectedPet.active_membership.plan_name }}会员</template>
          </div>
          <div v-if="weightMissingHint" class="hint mt8" style="color: var(--warn-ink)">该宠物未填体重，请先补填或手动选择规格</div>
        </div>

        <!-- 服务 -->
        <div class="card card-pad">
          <div class="between mb8">
            <span class="label">选择服务项目</span>
            <span class="small muted">可多选</span>
          </div>
          <Skeleton v-if="servicesLoading" type="cards" :cards="2" />
          <div v-else-if="services.length === 0" class="empty" style="padding: 14px">门店暂未上架服务项目</div>
          <div v-else class="col gap12">
            <div v-for="s in displayServices" :key="s.id">
              <div class="sm bold" style="margin-bottom: 6px">{{ s.name }}<span v-if="s.description" class="small muted" style="font-weight: 400"> · {{ s.description }}</span></div>
              <div v-if="s.variants.length === 0" class="small muted">该服务暂无适合所选宠物的规格</div>
              <div v-else class="col gap8">
                <div v-for="v in s.variants" :key="v.id" class="svc-item" :class="{ active: selectedIds.includes(v.id) }" @click="toggleVariant(v.id)">
                  <span class="svc-check"><Icon v-if="selectedIds.includes(v.id)" name="check" :size="14" /></span>
                  <div class="grow">
                    <div class="svc-name">{{ v.name }}<span v-if="matchTag(v)" class="svc-tag">{{ matchTag(v) }}</span></div>
                    <div class="svc-meta">约 {{ v.duration_minutes }} 分钟</div>
                  </div>
                  <div class="svc-price-col">
                    <template v-if="v.priceInfo.lines.length === 0">
                      <span class="svc-price">{{ yuan(v.price_cents) }}</span>
                    </template>
                    <template v-else-if="v.priceInfo.isMember">
                      <template v-if="v.priceInfo.lines.length === 1">
                        <span class="svc-price">{{ yuan(v.priceInfo.lines[0].cents) }}</span>
                        <span class="price-note">会员价<template v-if="v.priceInfo.cardName"> · {{ v.priceInfo.cardName }}</template></span>
                      </template>
                      <template v-else>
                        <span class="price-line"><span class="svc-price">{{ yuan(v.priceInfo.lines[0].cents) }}</span><span class="price-note">工作日</span></span>
                        <span class="price-line"><span class="svc-price">{{ yuan(v.priceInfo.lines[1].cents) }}</span><span class="price-note">节假日</span></span>
                        <span class="price-note">会员价<template v-if="v.priceInfo.cardName">（{{ v.priceInfo.cardName }}）</template></span>
                      </template>
                    </template>
                    <template v-else>
                      <span class="svc-price">{{ yuan(v.priceInfo.orig) }}</span>
                      <span v-if="v.priceInfo.lines.length === 1" class="price-note">会员价 {{ yuan(v.priceInfo.lines[0].cents) }}（{{ v.priceInfo.cardName }}）</span>
                      <span v-else class="price-note">会员价 工作日 {{ yuan(v.priceInfo.lines[0].cents) }} · 节假日 {{ yuan(v.priceInfo.lines[1].cents) }}（{{ v.priceInfo.cardName }}）</span>
                    </template>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div v-if="services.length > 0 && pricingInfo" class="hint mt8">会员价按所选日期（工作日 / 节假日）与会员卡折扣预估，实际以结账当天为准。</div>
        </div>

        <!-- 日期 -->
        <div class="card card-pad">
          <div class="label mb8">选择日期</div>
          <div class="date-strip">
            <button v-for="d in dateList" :key="d.date" type="button" class="date-pill" :class="{ active: form.date === d.date }" @click="form.date = d.date">
              <span class="dp-w">{{ d.label }}</span>
              <span class="dp-d">{{ d.day }}</span>
            </button>
          </div>
        </div>

        <!-- 美容师 -->
        <div class="card card-pad">
          <div class="label mb8">美容师</div>
          <div class="chips">
            <button type="button" class="chip" :class="{ active: form.groomerId === '' }" @click="form.groomerId = ''">不指定（到店安排）</button>
            <button v-for="g in groomers" :key="g.id" type="button" class="chip" :class="{ active: form.groomerId === g.id }" @click="form.groomerId = g.id">{{ g.name }}</button>
          </div>
          <div class="hint mt8">指定美容师将直接为您预约；不指定则提交后由门店确认安排</div>
        </div>

        <!-- 时段 -->
        <div class="card card-pad">
          <div class="between mb8">
            <span class="label">选择时段</span>
            <span v-if="avail && !avail.closed && avail.slots.length > 0" class="small muted">营业 {{ avail.open_time }}–{{ avail.close_time }} · 每 {{ avail.slot_minutes }} 分钟一个时段</span>
          </div>
          <div v-if="slotsLoading" class="empty" style="padding: 14px">正在查询可预约时段…</div>
          <div v-else-if="!avail" class="empty" style="padding: 14px">请选择日期</div>
          <div v-else-if="avail.closed" class="empty" style="padding: 14px">{{ avail.date }} {{ avail.closed_reason }}，当天不营业，请选择其他日期</div>
          <div v-else-if="avail.slots.length === 0" class="empty" style="padding: 14px">当天暂无可预约时段，请选择其他日期</div>
          <template v-else>
            <div class="slot-grid">
              <button
                v-for="s in avail.slots"
                :key="s.time"
                type="button"
                class="slot-btn"
                :class="{ busy: isBusy(s), active: form.slot && form.slot.datetime === s.datetime }"
                @click="form.slot = s"
              >{{ s.time }}</button>
            </div>
            <div v-if="selectedBusyHint" class="hint mt8" style="color: var(--warn-ink)">⚠️ {{ selectedBusyHint }}</div>
            <div v-if="anyBusy" class="hint mt8">浅黄色时段为预约较多的时段，仍可预约</div>
            <div v-if="selectedDuration" class="hint mt8">预计服务时长约 {{ selectedDuration }} 分钟</div>
          </template>
        </div>

        <!-- 上门取送 -->
        <div class="card card-pad">
          <div class="between mb8">
            <span class="label">上门取送（选填）</span>
            <span class="small muted">费用以门店设置为准，默认 ¥15/次</span>
          </div>
          <div class="col gap12">
            <div>
              <label class="check"><input v-model="form.pickupOn" type="checkbox" /> 上门接宠</label>
              <div v-if="form.pickupOn" class="col gap8 mt8">
                <AddressPicker v-model="form.pickupAddressId" :addresses="addresses" label="接宠地址" required @changed="loadAddresses" />
                <div class="field">
                  <label>接宠时间 <span class="req">*</span></label>
                  <input v-model="form.pickupAt" class="input" type="datetime-local" />
                  <div class="hint">
                    需在营业时间（{{ openTime }}–{{ closeTime }}）内且晚于当前时间；接宠时间不晚于预约开始时间<template v-if="form.slot">（{{ form.slot.datetime.slice(11, 16) }}）</template>。
                  </div>
                </div>
              </div>
            </div>
            <hr class="errand-sep" style="margin: 0" />
            <div>
              <label class="check"><input v-model="form.dropoffOn" type="checkbox" /> 上门送宠</label>
              <div v-if="form.dropoffOn" class="col gap8 mt8">
                <AddressPicker v-model="form.dropoffAddressId" :addresses="addresses" label="送宠地址" required @changed="loadAddresses" />
                <div class="field">
                  <label>送宠时间 <span class="req">*</span></label>
                  <input v-model="form.dropoffAt" class="input" type="datetime-local" />
                  <div class="hint">
                    需在营业时间（{{ openTime }}–{{ closeTime }}）内且晚于当前时间；送宠时间不早于预约开始时间<template v-if="form.slot">（{{ form.slot.datetime.slice(11, 16) }}）</template>。
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div class="hint mt8">上门取送费用默认接宠 ¥15、送宠 ¥15（以门店设置为准），提交后计入预估价格。</div>
        </div>

        <!-- 备注 -->
        <div class="card card-pad">
          <div class="field">
            <label>备注（选填）</label>
            <textarea v-model.trim="form.notes" class="textarea" maxlength="300" placeholder="宠物性格、洗护要求、过敏史等，方便美容师提前了解"></textarea>
          </div>
        </div>

        <button class="btn btn-primary btn-lg btn-block" type="button" :disabled="!canSubmit || submitting" @click="submit">
          {{ submitting ? '提交中…' : form.groomerId ? '确认预约' : '提交预约申请' }}
        </button>
        <div v-if="selectedSummary" class="hint center">
          已选 {{ selectedSummary.count }} 项服务 · 约 {{ selectedSummary.duration }} 分钟 ·
          <template v-if="selectedSummary.isMember && selectedSummary.hasDiscount">参考价（会员价）{{ yuan(selectedSummary.memberTotal) }}</template>
          <template v-else-if="selectedSummary.hasDiscount && !selectedSummary.isMember">参考价 {{ yuan(selectedSummary.origTotal) }}（会员价约 {{ yuan(selectedSummary.memberTotal) }}）</template>
          <template v-else>参考价 {{ yuan(selectedSummary.origTotal) }}</template>
        </div>
      </div>
    </template>

    <!-- 改期 Sheet -->
    <Sheet v-if="rescheduleTarget" title="预约改期" tall @close="rescheduleTarget = null">
      <div class="card card-pad mb12" style="box-shadow: none; background: var(--surface-2)">
        <div class="sm bold">{{ rescheduleTarget.pet_name }} · {{ (rescheduleTarget.items || []).map((it: any) => it.service_name + '·' + it.variant_name).join('、') }}</div>
        <div class="small muted mt4">原时间：{{ rescheduleTarget.start_at.slice(0, 16) }} · 约 {{ rescheduleTarget.duration_minutes }} 分钟</div>
        <div class="small muted">美容师：{{ rescheduleTarget.groomer_name || '到店安排' }}</div>
      </div>
      <div class="label mb8">选择新日期</div>
      <div class="date-strip">
        <button v-for="d in dateList" :key="d.date" type="button" class="date-pill" :class="{ active: rsDate === d.date }" @click="rsDate = d.date">
          <span class="dp-w">{{ d.label }}</span>
          <span class="dp-d">{{ d.day }}</span>
        </button>
      </div>
      <div class="label mb8 mt12">选择新时段</div>
      <div v-if="rsLoading" class="empty" style="padding: 14px">正在查询可预约时段…</div>
      <div v-else-if="!rsAvail" class="empty" style="padding: 14px">请选择日期</div>
      <div v-else-if="rsAvail.closed" class="empty" style="padding: 14px">{{ rsAvail.date }} {{ rsAvail.closed_reason }}，当天不营业</div>
      <div v-else-if="rsAvail.slots.length === 0" class="empty" style="padding: 14px">当天暂无可预约时段</div>
      <template v-else>
        <div class="slot-grid">
          <button
            v-for="s in rsAvail.slots"
            :key="s.time"
            type="button"
            class="slot-btn"
            :class="{ busy: rsBusy(s), active: rsSlot && rsSlot.datetime === s.datetime }"
            :disabled="s.datetime === rescheduleTarget.start_at"
            @click="rsSlot = s"
          >{{ s.time }}</button>
        </div>
        <div v-if="rsSlot && rsSlot.hint" class="hint mt8" style="color: var(--warn-ink)">⚠️ {{ rsSlot.hint }}</div>
        <div class="hint mt8">改期后预约状态将变为「待确认」，需门店重新确认，请留意消息通知。</div>
      </template>
      <template #foot>
        <button class="btn" type="button" @click="rescheduleTarget = null">取消</button>
        <button class="btn btn-primary" type="button" :disabled="!rsSlot || rsSubmitting" @click="submitReschedule">{{ rsSubmitting ? '提交中…' : '确认改期' }}</button>
      </template>
    </Sheet>

    <!-- 预约详情（含该次洗护记录） -->
    <Sheet v-if="detailAppt" :title="`预约详情 · ${detailAppt.pet_name || ''}`" tall @close="detailAppt = null">
      <div v-if="detailLoading" class="empty" style="padding: 18px">正在加载预约详情…</div>
      <template v-else>
        <div class="card card-pad mb12" style="box-shadow: none; background: var(--surface-2)">
          <div class="row wrap gap6">
            <span class="bold" style="font-size: 16px">{{ detailAppt.pet_name }}</span>
            <span class="badge" :class="statusBadge(detailAppt.status)">{{ detailAppt.status_label }}</span>
          </div>
          <div class="sm muted num mt4">{{ (detailAppt.start_at || '').slice(0, 16) }} · 约 {{ detailAppt.duration_minutes }} 分钟</div>
          <div class="sm muted">{{ (detailAppt.items || []).map((it: any) => it.service_name + '·' + it.variant_name).join('、') }}</div>
          <div class="small muted mt4">美容师：{{ detailAppt.groomer_name || '到店安排' }}</div>
          <div v-if="detailAppt.estimated_price_cents !== null && detailAppt.estimated_price_cents !== undefined" class="small muted num mt4">
            预估价格 <span class="bold text-primary">{{ yuan(detailAppt.estimated_price_cents) }}</span><template v-if="errandFeeTotal(detailAppt) > 0">（已含取送费 {{ yuan(errandFeeTotal(detailAppt)) }}）</template>
          </div>
          <div v-if="detailAppt.notes" class="small muted mt4">备注：{{ detailAppt.notes }}</div>
        </div>
        <template v-if="detailAppt.pickup_required || detailAppt.dropoff_required">
          <div class="section-title"><h2>上门取送</h2></div>
          <div class="card card-pad mb12" style="box-shadow: none">
            <div v-if="detailAppt.pickup_required" class="mb8">
              <div class="row wrap gap6">
                <span class="badge" :class="errandBadge(detailAppt.pickup_status)">上门接宠 · {{ ERRAND_STATUS_LABELS[detailAppt.pickup_status] || detailAppt.pickup_status }}</span>
                <span class="sm num">{{ (detailAppt.pickup_at || '').slice(0, 16) }}</span>
              </div>
              <div class="small muted mt4">{{ detailAppt.pickup_address_text }}</div>
              <div v-if="detailAppt.pickup_fee_cents > 0" class="small muted num">接宠费 {{ yuan(detailAppt.pickup_fee_cents) }}</div>
            </div>
            <hr v-if="detailAppt.pickup_required && detailAppt.dropoff_required" class="dashed" style="margin: 10px 0" />
            <div v-if="detailAppt.dropoff_required">
              <div class="row wrap gap6">
                <span class="badge" :class="errandBadge(detailAppt.dropoff_status)">上门送宠 · {{ ERRAND_STATUS_LABELS[detailAppt.dropoff_status] || detailAppt.dropoff_status }}</span>
                <span class="sm num">{{ (detailAppt.dropoff_at || '').slice(0, 16) }}</span>
              </div>
              <div class="small muted mt4">{{ detailAppt.dropoff_address_text }}</div>
              <div v-if="detailAppt.dropoff_fee_cents > 0" class="small muted num">送宠费 {{ yuan(detailAppt.dropoff_fee_cents) }}</div>
            </div>
          </div>
        </template>
        <div class="section-title"><h2>洗护记录</h2></div>
        <div v-if="!detailAppt.grooming_record" class="card empty" style="padding: 16px">本次服务暂无洗护记录，店员填写后会显示在这里</div>
        <div v-else class="card card-pad">
          <div v-if="detailAppt.grooming_record.coat_skin" class="gr-row"><span class="gr-label">毛况 / 皮肤</span><span>{{ detailAppt.grooming_record.coat_skin }}</span></div>
          <div v-if="detailAppt.grooming_record.style" class="gr-row"><span class="gr-label">造型 / 剪毛</span><span>{{ detailAppt.grooming_record.style }}</span></div>
          <div v-if="detailAppt.grooming_record.advice_feedback" class="gr-row"><span class="gr-label">下次建议 / 客户反馈</span><span>{{ detailAppt.grooming_record.advice_feedback }}</span></div>
          <div v-if="detailAppt.grooming_record.notes" class="gr-row"><span class="gr-label">备注</span><span>{{ detailAppt.grooming_record.notes }}</span></div>
          <div v-if="(detailAppt.grooming_record.photo_ids || []).length > 0" class="photo-grid">
            <img
              v-for="pid in detailAppt.grooming_record.photo_ids"
              :key="pid"
              :src="'/api/pwa/grooming-photos/' + pid"
              alt="洗护照片"
              loading="lazy"
              @click="previewPhoto = '/api/pwa/grooming-photos/' + pid"
            />
          </div>
          <div v-if="(detailAppt.grooming_record.videos || []).length > 0" class="video-list">
            <video
              v-for="v in detailAppt.grooming_record.videos"
              :key="v.id"
              class="care-video"
              controls
              playsinline
              preload="metadata"
              :src="'/api/pwa/grooming-videos/' + v.id"
            ></video>
          </div>
          <div v-if="!detailAppt.grooming_record.coat_skin && !detailAppt.grooming_record.style && !detailAppt.grooming_record.advice_feedback && !detailAppt.grooming_record.notes && !(detailAppt.grooming_record.photo_ids || []).length && !(detailAppt.grooming_record.videos || []).length" class="small muted">本次洗护记录暂无文字与照片视频</div>
        </div>
        <div class="hint mt8">照片与视频会在服务完成后保留 3 天，请及时查看保存。</div>
      </template>
    </Sheet>
    <Sheet v-if="previewPhoto" title="洗护照片" @close="previewPhoto = null">
      <img :src="previewPhoto" alt="洗护照片" style="width: 100%; border-radius: 16px; display: block" />
    </Sheet>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { get, post } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { yuan, monthDay, dayNum, weekdayShort, shortTime, todayStr, addDaysStr, APPT_STATUS_LABELS, ERRAND_STATUS_LABELS, SPECIES_LABELS } from '../utils/format';
import Icon from '../components/Icon.vue';
import Sheet from '../components/Sheet.vue';
import Skeleton from '../components/Skeleton.vue';
import AddressPicker from '../components/AddressPicker.vue';

const route = useRoute();
const router = useRouter();

const tab = ref<'list' | 'new'>(route.query.new === '1' ? 'new' : 'list');
const rulesHint = ref(2);

const appts = ref<any[]>([]);
const loadingList = ref(false);
const activeAppts = computed(() => appts.value.filter((a) => ['pending', 'booked', 'arrived', 'in_service'].includes(a.status)));
const historyAppts = computed(() => appts.value.filter((a) => !['pending', 'booked', 'arrived', 'in_service'].includes(a.status)));

function statusBadge(s: string) {
  return { pending: 'badge-warn', booked: 'badge-teal', arrived: 'badge-soft', in_service: 'badge-ok', completed: 'badge-muted', cancelled: 'badge-muted', no_show: 'badge-danger' }[s] || 'badge-muted';
}
function errandBadge(s: string) {
  return { pending: 'badge-warn', done: 'badge-ok', none: 'badge-muted' }[s] || 'badge-muted';
}
function errandFeeTotal(a: any): number {
  return Number(a?.pickup_fee_cents || 0) + Number(a?.dropoff_fee_cents || 0);
}
function toApiDateTime(v: string): string {
  return v ? v.replace('T', ' ').slice(0, 16) : '';
}

function switchTab(t: 'list' | 'new') {
  tab.value = t;
  if (t === 'new' && services.value.length === 0 && !servicesLoading.value) loadServices();
}

async function loadAppointments() {
  loadingList.value = true;
  try {
    appts.value = await get('/api/pwa/appointments');
  } catch (e) {
    toastError(e);
  } finally {
    loadingList.value = false;
  }
}

// ---------- 新建预约 ----------
const pets = ref<any[]>([]);
const services = ref<any[]>([]);
const servicesLoading = ref(false);
const groomers = ref<any[]>([]);
const selectedIds = ref<number[]>([]);
const submitting = ref(false);

// ---------- 地址簿（上门取送） ----------
const addresses = ref<any[]>([]);
const openTime = computed(() => store.storeInfo?.open_time || '09:00');
const closeTime = computed(() => store.storeInfo?.close_time || '20:00');
const defaultAddressId = computed<number | null>(() => {
  const d = addresses.value.find((a: any) => a.is_default) || addresses.value[0];
  return d ? d.id : null;
});
async function loadAddresses() {
  try {
    addresses.value = await get('/api/pwa/addresses');
  } catch (e) {
    toastError(e);
  }
}

const form = reactive<{
  petId: number | null;
  date: string;
  groomerId: number | '';
  slot: any;
  notes: string;
  pickupOn: boolean;
  pickupAddressId: number | null;
  pickupAt: string;
  dropoffOn: boolean;
  dropoffAddressId: number | null;
  dropoffAt: string;
}>({
  petId: null,
  date: todayStr(),
  groomerId: '',
  slot: null,
  notes: '',
  pickupOn: false,
  pickupAddressId: null,
  pickupAt: '',
  dropoffOn: false,
  dropoffAddressId: null,
  dropoffAt: '',
});

watch(
  () => form.pickupOn,
  (on) => {
    if (on && form.pickupAddressId === null) form.pickupAddressId = defaultAddressId.value;
  }
);
watch(
  () => form.dropoffOn,
  (on) => {
    if (on && form.dropoffAddressId === null) form.dropoffAddressId = defaultAddressId.value;
  }
);

const dateList = computed(() => {
  const out: { date: string; label: string; day: string }[] = [];
  for (let i = 0; i < 14; i++) {
    const d = addDaysStr(todayStr(), i);
    out.push({ date: d, label: i === 0 ? '今天' : i === 1 ? '明天' : weekdayShort(d), day: dayNum(d) });
  }
  return out;
});

const selectedSummary = computed(() => {
  let count = 0, duration = 0, origTotal = 0, memberTotal = 0, hasDiscount = false;
  const card = petCard.value;
  const dt = selectedDayType.value;
  for (const s of services.value) {
    for (const v of s.variants || []) {
      if (!selectedIds.value.includes(v.id)) continue;
      count += 1;
      duration += Number(v.duration_minutes);
      const pi = variantPrice(s, v);
      origTotal += Number(v.price_cents);
      if (pi.lines.length === 0) {
        memberTotal += Number(v.price_cents);
      } else {
        hasDiscount = true;
        const line = dt === 'holiday' ? pi.lines.find((l: any) => l.key === 'holiday') : pi.lines.find((l: any) => l.key === 'workday');
        memberTotal += (line || pi.lines[0]).cents;
      }
    }
  }
  if (!card) hasDiscount = false;
  return count ? { count, duration, origTotal, memberTotal, hasDiscount, isMember: !!card?.isMember } : null;
});
const selectedDuration = computed(() => selectedSummary.value?.duration || 0);

// ---------- 宠物规格匹配 ----------
const selectedPet = computed(() => pets.value.find((p: any) => p.id === form.petId) || null);

function variantMatchesPet(v: any, pet: any): boolean {
  if (!pet) return true;
  const sp = v.species || 'any';
  if (sp !== 'any' && sp !== pet.species) return false;
  const w = pet.weight_kg;
  if (w === null || w === undefined || w === '') return true;
  if (v.weight_min_kg !== null && v.weight_min_kg !== undefined && Number(w) < Number(v.weight_min_kg)) return false;
  if (v.weight_max_kg !== null && v.weight_max_kg !== undefined && Number(w) > Number(v.weight_max_kg)) return false;
  return true;
}
function isUnlimitedVariant(v: any): boolean {
  return (v.species || 'any') === 'any' && (v.weight_min_kg === null || v.weight_min_kg === undefined) && (v.weight_max_kg === null || v.weight_max_kg === undefined);
}
function variantsForService(s: any): any[] {
  const pet = selectedPet.value;
  const all = s.variants || [];
  if (!pet) return all;
  const matched = all.filter((v: any) => variantMatchesPet(v, pet));
  if (matched.length > 0) return matched;
  return all.filter(isUnlimitedVariant);
}
function weightLabel(v: any): string {
  const min = v.weight_min_kg, max = v.weight_max_kg;
  const hasMin = min !== null && min !== undefined && min !== '';
  const hasMax = max !== null && max !== undefined && max !== '';
  if (hasMin && hasMax) return `${min}~${max}kg`;
  if (hasMin) return `≥${min}kg`;
  if (hasMax) return `≤${max}kg`;
  return '';
}
function variantHasWeightLimit(v: any): boolean {
  return (v.weight_min_kg !== null && v.weight_min_kg !== undefined) || (v.weight_max_kg !== null && v.weight_max_kg !== undefined);
}
function matchTag(v: any): string {
  const parts: string[] = [];
  if (v.species === 'dog') parts.push('犬');
  else if (v.species === 'cat') parts.push('猫');
  const wl = weightLabel(v);
  if (wl) parts.push(wl);
  return parts.join(' ');
}
const weightMissingHint = computed(() => {
  const pet = selectedPet.value;
  if (!pet) return false;
  if (pet.weight_kg !== null && pet.weight_kg !== undefined && pet.weight_kg !== '') return false;
  return services.value.some((s: any) => (s.variants || []).some((v: any) => variantHasWeightLimit(v) && variantMatchesPet(v, pet)));
});

// ---------- 会员价展示（第 12 项） ----------
const pricingInfo = ref<any>(null);
const dayTypeMap = ref<Record<string, string>>({});
const selectedDayType = computed<'holiday' | 'workday' | null>(() => {
  if (!form.date) return null;
  const dt = dayTypeMap.value[form.date];
  return dt === 'holiday' || dt === 'workday' ? dt : null;
});
async function loadDayType(date: string) {
  if (!date || dayTypeMap.value[date]) return;
  try {
    const r = await get('/api/pwa/day-type', { date });
    dayTypeMap.value = { ...dayTypeMap.value, [date]: r.day_type };
  } catch { /* ignore */ }
}
const petCard = computed(() => {
  const pet = selectedPet.value;
  const am = pet?.active_membership;
  if (am) {
    const valid = !am.expires_at || !form.date || am.expires_at >= form.date;
    if (valid) return { isMember: true, planName: am.plan_name, weekdayBp: Number(am.weekday_discount_bp), holidayBp: Number(am.holiday_discount_bp) };
  }
  const mp = pricingInfo.value?.max_plan;
  if (mp) return { isMember: false, planName: mp.name, weekdayBp: Number(mp.weekday_discount_bp), holidayBp: Number(mp.holiday_discount_bp) };
  return null;
});
function applyBpCents(cents: number, bp: number): number {
  return Math.round((cents * bp) / 10000);
}
function variantPrice(s: any, v: any) {
  const orig = Number(v.price_cents);
  const empty = { orig, isMember: false, cardName: '', lines: [] as { key: string; label: string; cents: number }[] };
  if (!s.discount_eligible) return empty;
  const card = petCard.value;
  if (!card) return empty;
  const mk = (key: string, label: string, bp: number) => ({ key, label, cents: applyBpCents(orig, bp) });
  const dt = selectedDayType.value;
  const lines = dt === 'holiday'
    ? [mk('holiday', '会员价·节假日', card.holidayBp)]
    : dt === 'workday'
      ? [mk('workday', '会员价·工作日', card.weekdayBp)]
      : [mk('workday', '会员价·工作日', card.weekdayBp), mk('holiday', '会员价·节假日', card.holidayBp)];
  if (lines.every((l: any) => l.cents >= orig)) return { ...empty, isMember: card.isMember, cardName: card.planName };
  return { orig, isMember: card.isMember, cardName: card.planName, lines };
}
const displayServices = computed(() =>
  services.value.map((s: any) => ({
    ...s,
    variants: variantsForService(s).map((v: any) => ({ ...v, priceInfo: variantPrice(s, v) })),
  }))
);

function toggleVariant(id: number) {
  const i = selectedIds.value.indexOf(id);
  if (i >= 0) selectedIds.value.splice(i, 1);
  else selectedIds.value.push(id);
}

const avail = ref<any>(null);
const slotsLoading = ref(false);
let availSeq = 0;

async function loadSlots() {
  const seq = ++availSeq;
  if (!form.date) { avail.value = null; return; }
  slotsLoading.value = true;
  try {
    const q = new URLSearchParams({ date: form.date });
    if (selectedIds.value.length) q.set('variant_ids', selectedIds.value.join(','));
    if (form.groomerId !== '') q.set('groomer_id', String(form.groomerId));
    const r = await get('/api/pwa/availability?' + q.toString());
    if (seq !== availSeq) return;
    avail.value = r;
    if (form.slot) {
      const still = (r.slots || []).find((s: any) => s.datetime === form.slot.datetime);
      form.slot = still || null;
    }
  } catch (e) {
    if (seq === availSeq) { avail.value = null; toastError(e); }
  } finally {
    if (seq === availSeq) slotsLoading.value = false;
  }
}

function isBusy(s: any) {
  return form.groomerId !== '' ? Number(s.groomer_busy_count) > 0 : Number(s.busy_count) > 0;
}
const anyBusy = computed(() => (avail.value?.slots || []).some((s: any) => isBusy(s)));
const selectedBusyHint = computed(() => (form.slot && isBusy(form.slot) ? form.slot.hint || '该时段预约较多，可能需要等待' : ''));

watch(() => form.date, (d) => { form.slot = null; loadSlots(); loadDayType(d); });
watch(() => form.groomerId, () => { form.slot = null; loadSlots(); });
watch(() => selectedIds.value.join(','), () => { form.slot = null; loadSlots(); });

let defaultGroomerSeq = 0;
async function loadDefaultGroomer(petId: number | null) {
  const seq = ++defaultGroomerSeq;
  if (!petId) { form.groomerId = ''; return; }
  try {
    const r = await get('/api/pwa/default-groomer', { pet_id: petId });
    if (seq === defaultGroomerSeq) form.groomerId = r.groomer_id || '';
  } catch {
    if (seq === defaultGroomerSeq) form.groomerId = '';
  }
}
function pruneSelection() {
  const visible = new Set<number>();
  for (const s of services.value) for (const v of variantsForService(s)) visible.add(v.id);
  selectedIds.value = selectedIds.value.filter((id) => visible.has(id));
}
watch(
  () => form.petId,
  (pid) => {
    pruneSelection();
    loadDefaultGroomer(pid);
  }
);

const canSubmit = computed(() => !!form.petId && selectedIds.value.length > 0 && !!form.slot);

// 校验上门时间：晚于当前时间、在营业时间内、且满足与预约开始时间的前后关系
function validateErrandTime(label: string, at: string, startAt: string, kind: 'pickup' | 'dropoff'): string {
  if (!at) return `请选择${label}时间`;
  const now = new Date();
  const nowStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (at <= nowStr) return `${label}时间需晚于当前时间`;
  const hm = at.slice(11, 16);
  if (hm < openTime.value || hm > closeTime.value) return `${label}时间需在营业时间（${openTime.value}–${closeTime.value}）内`;
  const start = startAt.slice(0, 16);
  if (kind === 'pickup' && at > start) return `${label}时间不能晚于预约开始时间`;
  if (kind === 'dropoff' && at < start) return `${label}时间不能早于预约开始时间`;
  return '';
}

async function submit() {
  if (!canSubmit.value || submitting.value) return;
  const body: any = {
    pet_id: form.petId,
    items: selectedIds.value.map((id) => ({ variant_id: id })),
    start_at: form.slot.datetime,
    notes: form.notes || undefined,
  };
  body.groomer_id = form.groomerId !== '' ? form.groomerId : null;
  if (form.pickupOn) {
    if (!form.pickupAddressId) return toast('请选择接宠地址', 'error');
    const at = toApiDateTime(form.pickupAt);
    const err = validateErrandTime('接宠', at, form.slot.datetime, 'pickup');
    if (err) return toast(err, 'error');
    body.pickup = { required: true, at, address_id: form.pickupAddressId };
  }
  if (form.dropoffOn) {
    if (!form.dropoffAddressId) return toast('请选择送宠地址', 'error');
    const at = toApiDateTime(form.dropoffAt);
    const err = validateErrandTime('送宠', at, form.slot.datetime, 'dropoff');
    if (err) return toast(err, 'error');
    body.dropoff = { required: true, at, address_id: form.dropoffAddressId };
  }
  submitting.value = true;
  try {
    const hasErrand = form.pickupOn || form.dropoffOn;
    const r = await post('/api/pwa/appointments', body);
    const baseMsg = r.status === 'booked' ? '预约成功，请准时到店' : '预约申请已提交，等待门店确认';
    const priceMsg = hasErrand && r.estimated_price_cents !== null && r.estimated_price_cents !== undefined ? `，预估 ${yuan(r.estimated_price_cents)}（已含取送费）` : '';
    toast(baseMsg + priceMsg, 'info');
    form.slot = null;
    form.notes = '';
    form.pickupOn = false;
    form.dropoffOn = false;
    form.pickupAt = '';
    form.dropoffAt = '';
    form.pickupAddressId = null;
    form.dropoffAddressId = null;
    selectedIds.value = [];
    tab.value = 'list';
    await loadAppointments();
  } catch (e) {
    toastError(e);
  } finally {
    submitting.value = false;
  }
}

async function loadServices() {
  servicesLoading.value = true;
  try {
    services.value = await get('/api/pwa/services');
    pruneSelection();
  } catch (e) {
    toastError(e);
  } finally {
    servicesLoading.value = false;
  }
}

// ---------- 取消 ----------
async function cancelAppt(a: any) {
  const ok = await confirmDialog(`确认取消 ${a.start_at.slice(0, 16)} 的预约？`, { danger: true, confirmText: '取消预约', cancelText: '再想想' });
  if (!ok) return;
  try {
    await post(`/api/pwa/appointments/${a.id}/cancel`, {});
    toast('预约已取消');
    await loadAppointments();
  } catch (e) {
    toastError(e);
  }
}

// ---------- 改期 ----------
const rescheduleTarget = ref<any>(null);
const rsDate = ref(todayStr());
const rsSlot = ref<any>(null);
const rsAvail = ref<any>(null);
const rsLoading = ref(false);
const rsSubmitting = ref(false);
let rsSeq = 0;

function openReschedule(a: any) {
  rescheduleTarget.value = a;
  rsDate.value = todayStr();
  rsSlot.value = null;
  rsAvail.value = null;
  loadRsSlots();
}

function rsBusy(s: any) {
  const t = rescheduleTarget.value;
  return t && t.groomer_id ? Number(s.groomer_busy_count) > 0 : Number(s.busy_count) > 0;
}

async function loadRsSlots() {
  const seq = ++rsSeq;
  const t = rescheduleTarget.value;
  if (!t) return;
  rsLoading.value = true;
  try {
    const q = new URLSearchParams({ date: rsDate.value });
    const ids = (t.items || []).map((it: any) => it.variant_id).filter(Boolean);
    if (ids.length) q.set('variant_ids', ids.join(','));
    if (t.groomer_id) q.set('groomer_id', String(t.groomer_id));
    const r = await get('/api/pwa/availability?' + q.toString());
    if (seq !== rsSeq) return;
    rsAvail.value = r;
  } catch (e) {
    if (seq === rsSeq) { rsAvail.value = null; toastError(e); }
  } finally {
    if (seq === rsSeq) rsLoading.value = false;
  }
}

watch(rsDate, () => { rsSlot.value = null; loadRsSlots(); });

async function submitReschedule() {
  const t = rescheduleTarget.value;
  if (!t || !rsSlot.value || rsSubmitting.value) return;
  rsSubmitting.value = true;
  try {
    await post(`/api/pwa/appointments/${t.id}/reschedule`, { start_at: rsSlot.value.datetime });
    toast('改期申请已提交，等待门店确认', 'info');
    rescheduleTarget.value = null;
    await loadAppointments();
  } catch (e) {
    toastError(e);
  } finally {
    rsSubmitting.value = false;
  }
}

// ---------- 预约详情（含洗护记录） ----------
const detailAppt = ref<any>(null);
const detailLoading = ref(false);
const previewPhoto = ref<string | null>(null);
async function openApptDetail(a: any) {
  detailAppt.value = { ...a, grooming_record: null };
  detailLoading.value = true;
  try {
    detailAppt.value = await get(`/api/pwa/appointments/${a.id}`);
  } catch (e) {
    toastError(e);
  } finally {
    detailLoading.value = false;
  }
}

onMounted(async () => {
  await loadAppointments();
  loadAddresses();
  try {
    const [p, g, pi] = await Promise.all([get('/api/pwa/pets'), get('/api/pwa/groomers'), get('/api/pwa/pricing-info')]);
    pets.value = p;
    groomers.value = g;
    pricingInfo.value = pi;
    if (p.length && !form.petId) form.petId = p[0].id;
    if (form.petId) loadDefaultGroomer(form.petId);
    loadDayType(form.date);
  } catch (e) {
    toastError(e);
  }
  if (tab.value === 'new') loadServices();
  loadSlots();
});
</script>
