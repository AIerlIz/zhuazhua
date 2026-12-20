<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">商品与库存</div>
        <div class="page-sub">商品按批次管理效期，销售按「先到期先出（FEFO）」自动扣减 · 低库存与临期自动预警</div>
      </div>
      <div class="row gap8">
        <button class="btn btn-ghost btn-sm" @click="loadAll"><Icon name="refresh" :size="15" /> 刷新</button>
        <button v-if="isOwner && tab === 'products'" class="btn btn-primary" @click="openProductForm()"><Icon name="plus" :size="15" /> 新增商品</button>
        <button v-if="isOwner && tab === 'services'" class="btn btn-primary" @click="openServiceForm()"><Icon name="plus" :size="15" /> 新增服务项目</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab" :class="{ active: tab === 'products' }" @click="tab = 'products'">商品与 SKU<span class="cnt">{{ products.length }}</span></button>
      <button class="tab" :class="{ active: tab === 'alerts' }" @click="tab = 'alerts'; loadAlerts()">
        库存预警<span v-if="alertCount" class="cnt" style="background: var(--danger-soft); color: var(--danger-ink)">{{ alertCount }}</span>
      </button>
      <button class="tab" :class="{ active: tab === 'moves' }" @click="tab = 'moves'; loadMoves(0)">库存流水</button>
      <button class="tab" :class="{ active: tab === 'services' }" @click="tab = 'services'">服务项目<span class="cnt">{{ services.length }}</span></button>
    </div>

    <!-- ============ 商品 ============ -->
    <template v-if="tab === 'products'">
      <Skeleton v-if="loading && products.length === 0" type="cards" :cards="4" />
      <div v-else-if="products.length === 0" class="card card-pad empty">还没有商品，{{ isOwner ? '点击右上角「新增商品」' : '请联系店长添加' }}</div>
      <div v-for="p in products" :key="p.id" class="card card-pad mb12">
        <div class="between mb8">
          <div class="row gap6">
            <span class="bold" style="font-size: 15px">{{ p.name }}</span>
            <span v-if="p.category" class="pill-tag">{{ p.category }}</span>
            <span class="badge" :class="p.discount_eligible ? 'badge-soft' : 'badge-muted'">{{ p.discount_eligible ? '参与会员折扣' : '不参与会员折扣' }}</span>
            <span class="badge badge-muted">默认提成 {{ pctText(p.commission_bp) }}</span>
            <span v-if="!p.active" class="badge badge-danger">已下架</span>
            <span v-if="p.description" class="small muted">{{ p.description }}</span>
          </div>
          <div v-if="isOwner" class="row gap4 nowrap">
            <button class="btn btn-ghost btn-sm" @click="openProductForm(p)">编辑</button>
            <button class="btn btn-soft btn-sm" @click="openSkuForm(p)"><Icon name="plus" :size="13" /> 添加规格</button>
            <button class="btn btn-danger-ghost btn-sm" @click="deleteProduct(p)">删除</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="tbl tbl-compact">
            <thead>
              <tr><th>规格</th><th>条码</th><th class="right">售价</th><th class="right">库存</th><th class="right">预警值</th><th>临期提醒</th><th v-if="isOwner">状态</th><th class="right">库存操作</th></tr>
            </thead>
            <tbody>
              <tr v-for="s in p.skus" :key="s.id">
                <td class="bold">{{ s.spec }} <span class="small muted" style="font-weight: 400">/ {{ s.unit }}</span></td>
                <td class="num small muted">{{ s.barcode || '—' }}</td>
                <td class="right num">{{ yuan(s.price_cents) }}</td>
                <td class="right">
                  <span class="num bold" :class="s.stock <= 0 ? 'text-danger' : s.low_stock ? 'text-warning' : ''">{{ s.stock }}</span>
                  <span v-if="s.stock <= 0" class="badge badge-danger" style="margin-left: 4px">缺货</span>
                  <span v-else-if="s.low_stock" class="badge badge-warn" style="margin-left: 4px">低库存</span>
                </td>
                <td class="right num muted">{{ s.low_stock_threshold }}</td>
                <td class="small muted">{{ s.expiry_remind_days ? s.expiry_remind_days + ' 天' : '默认' }}</td>
                <td v-if="isOwner">
                  <span class="badge" :class="s.active ? 'badge-ok' : 'badge-muted'">{{ s.active ? '启用' : '停用' }}</span>
                </td>
                <td class="right nowrap">
                  <button v-if="canStock" class="btn btn-primary btn-xs" @click="openStockIn(s, p)">入库</button>
                  <button v-if="canStock" class="btn btn-xs" style="margin-left: 4px" @click="openStockOut(s, p)">出库</button>
                  <button v-if="canStock" class="btn btn-xs" style="margin-left: 4px" @click="openStocktake(s, p)">盘点</button>
                  <button class="btn btn-ghost btn-xs" style="margin-left: 4px" @click="openBatches(s, p)">批次</button>
                  <template v-if="isOwner">
                    <button class="btn btn-ghost btn-xs" style="margin-left: 4px" @click="openSkuForm(p, s)">编辑</button>
                    <button class="btn btn-danger-ghost btn-xs" @click="deleteSku(s)">删除</button>
                  </template>
                </td>
              </tr>
              <tr v-if="p.skus.length === 0"><td colspan="8" class="small muted">还没有规格，{{ isOwner ? '点击右上角「添加规格」' : '' }}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>

    <!-- ============ 预警 ============ -->
    <template v-else-if="tab === 'alerts'">
      <div class="grid-2" style="align-items: start">
        <div class="card card-pad">
          <div class="card-title-row"><h2>低库存预警 <span class="small muted" style="font-weight: 400">{{ alerts.low_stock.length }} 项</span></h2></div>
          <div v-if="alerts.low_stock.length === 0" class="empty">所有商品库存充足</div>
          <div v-for="s in alerts.low_stock" :key="s.sku_id" class="list-row">
            <div>
              <div class="bold sm">{{ s.product_name }} <span class="muted" style="font-weight: 400">{{ s.spec }}</span></div>
              <div class="small muted">预警值 ≤ {{ s.low_stock_threshold }} {{ s.unit }} · 售价 {{ yuan(s.price_cents) }}</div>
            </div>
            <span class="badge badge-lg" :class="s.stock <= 0 ? 'badge-danger' : 'badge-warn'">{{ s.stock <= 0 ? '缺货' : '剩 ' + s.stock + ' ' + s.unit }}</span>
          </div>
        </div>
        <div class="card card-pad">
          <div class="card-title-row"><h2>临期 / 过期批次 <span class="small muted" style="font-weight: 400">{{ alerts.expiring_batches.length }} 批</span></h2></div>
          <div v-if="alerts.expiring_batches.length === 0" class="empty">没有临期或过期批次</div>
          <div v-for="b in alerts.expiring_batches" :key="b.batch_id" class="list-row">
            <div>
              <div class="bold sm">{{ b.product_name }} <span class="muted" style="font-weight: 400">{{ b.spec }}</span></div>
              <div class="small muted">余量 {{ b.qty_remaining }} {{ b.unit }} · 有效期至 {{ b.expiry_date }}（提前 {{ b.remind_days }} 天提醒）</div>
            </div>
            <span class="badge badge-lg" :class="b.expired ? 'badge-danger' : 'badge-warn'">{{ b.expired ? `已过期 ${-b.days_left} 天` : `剩 ${b.days_left} 天` }}</span>
          </div>
        </div>
      </div>
    </template>

    <!-- ============ 流水 ============ -->
    <template v-else-if="tab === 'moves'">
      <div class="card card-pad">
        <div class="row gap8 mb12">
          <select v-model="moveFilter.type" class="select select-sm" style="width: 130px" @change="loadMoves(0)">
            <option value="">全部类型</option>
            <option v-for="(l, k) in STOCK_MOVE_LABELS" :key="k" :value="k">{{ l }}</option>
          </select>
          <input v-model="moveFilter.from" class="input input-sm" type="date" style="width: 140px" @change="loadMoves(0)" />
          <span class="muted">至</span>
          <input v-model="moveFilter.to" class="input input-sm" type="date" style="width: 140px" @change="loadMoves(0)" />
          <button class="btn btn-primary btn-sm" @click="loadMoves(0)">查询</button>
          <span class="small muted">共 {{ moveTotal }} 条</span>
        </div>
        <div v-if="moves.length === 0" class="empty">没有符合条件的库存流水</div>
        <div v-else class="table-wrap">
          <table class="tbl tbl-compact">
            <thead><tr><th>时间</th><th>商品 / 规格</th><th>类型</th><th class="right">数量变动</th><th class="right">单位成本</th><th>备注</th><th>操作人</th></tr></thead>
            <tbody>
              <tr v-for="m in moves" :key="m.id">
                <td class="num small">{{ shortTime(m.created_at) }}</td>
                <td>{{ m.product_name }} <span class="muted small">{{ m.spec }}</span></td>
                <td><span class="badge" :class="moveBadge(m.type)">{{ STOCK_MOVE_LABELS[m.type] || m.type }}</span></td>
                <td class="right num bold" :class="m.qty_delta >= 0 ? 'text-ok' : 'text-danger'">{{ m.qty_delta >= 0 ? '+' : '' }}{{ m.qty_delta }} {{ m.unit }}</td>
                <td class="right num muted">{{ m.unit_cost_cents !== null && m.unit_cost_cents !== undefined ? yuan(m.unit_cost_cents) : '—' }}</td>
                <td class="small muted">{{ m.note || '—' }}</td>
                <td class="small muted">{{ m.operator_name || '系统' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="moveTotal > movePageSize" class="row between mt12">
          <span class="small muted">第 {{ Math.floor(moveOffset / movePageSize) + 1 }} / {{ Math.ceil(moveTotal / movePageSize) }} 页</span>
          <div class="row gap6">
            <button class="btn btn-sm" :disabled="moveOffset <= 0" @click="loadMoves(moveOffset - movePageSize)">上一页</button>
            <button class="btn btn-sm" :disabled="moveOffset + movePageSize >= moveTotal" @click="loadMoves(moveOffset + movePageSize)">下一页</button>
          </div>
        </div>
      </div>
    </template>

    <!-- ============ 服务项目 ============ -->
    <template v-else-if="tab === 'services'">
      <Skeleton v-if="loading && services.length === 0" type="cards" :cards="4" />
      <div v-else-if="services.length === 0" class="card card-pad empty">还没有服务项目</div>
      <div class="grid-2" style="align-items: start">
        <div v-for="s in services" :key="s.id" class="card card-pad">
          <div class="between mb8">
            <div class="row gap6">
              <span class="bold" style="font-size: 15px">{{ s.name }}</span>
              <span v-if="s.category" class="pill-tag">{{ s.category }}</span>
              <span class="badge" :class="s.discount_eligible ? 'badge-soft' : 'badge-muted'">{{ s.discount_eligible ? '参与会员折扣' : '不参与会员折扣' }}</span>
              <span class="badge badge-muted">默认提成 {{ pctText(s.commission_bp) }}</span>
              <span v-if="!s.active" class="badge badge-danger">已下架</span>
            </div>
            <div v-if="isOwner" class="row gap4 nowrap">
              <button class="btn btn-ghost btn-sm" @click="openServiceForm(s)">编辑</button>
              <button class="btn btn-soft btn-sm" @click="openVariantForm(s)"><Icon name="plus" :size="13" /> 规格</button>
              <button class="btn btn-danger-ghost btn-sm" @click="deleteService(s)">删除</button>
            </div>
          </div>
          <div v-if="s.description" class="small muted mb8">{{ s.description }}</div>
          <div v-for="v in s.variants" :key="v.id" class="list-row">
            <div>
              <span class="bold sm">{{ v.name }}</span>
              <span v-if="v.species && v.species !== 'any'" class="pill-tag" style="margin-left: 4px">{{ v.species === 'dog' ? '犬' : v.species === 'cat' ? '猫' : v.species }}</span>
              <span v-if="v.weight_min_kg !== null && v.weight_min_kg !== undefined || v.weight_max_kg !== null && v.weight_max_kg !== undefined" class="small muted" style="margin-left: 4px">· {{ weightLabel(v) }}</span>
              <span class="small muted"> · {{ v.duration_minutes }} 分钟</span>
              <span v-if="!v.active" class="badge badge-muted" style="margin-left: 4px">停用</span>
            </div>
            <div class="row gap6 nowrap">
              <span class="num bold">{{ yuan(v.price_cents) }}</span>
              <template v-if="isOwner">
                <button class="btn btn-ghost btn-xs" @click="openVariantForm(s, v)">编辑</button>
                <button class="btn btn-danger-ghost btn-xs" @click="deleteVariant(v)">删除</button>
              </template>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- ============ 商品表单 ============ -->
    <Modal v-if="productForm" :title="productForm.id ? '编辑商品' : '新增商品'" size="md" @close="productForm = null">
      <div class="form-grid">
        <div class="field"><label>商品名称 <span class="req">*</span></label><input v-model.trim="productForm.name" class="input" maxlength="80" /></div>
        <div class="field"><label>分类</label><input v-model.trim="productForm.category" class="input" maxlength="40" placeholder="如 主粮 / 零食 / 玩具" /></div>
        <div class="field"><label>默认提成比例（%）</label><input v-model="productForm.commissionPct" class="input" inputmode="decimal" placeholder="如 5 表示 5%" /><div class="hint">员工有个人提成比例时以员工为准</div></div>
        <div class="field"><label>排序</label><input v-model="productForm.sort_order" class="input" inputmode="numeric" placeholder="0" /></div>
        <div class="field span2"><label>说明</label><input v-model.trim="productForm.description" class="input" maxlength="500" /></div>
        <div class="field"><label class="check"><input type="checkbox" v-model="productForm.discount_eligible" /><span>参与会员折扣</span></label></div>
        <div class="field"><label class="check"><input type="checkbox" v-model="productForm.active" /><span>上架启用</span></label></div>
      </div>
      <template #foot>
        <button class="btn" @click="productForm = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitProductForm">保存</button>
      </template>
    </Modal>

    <!-- ============ SKU 表单 ============ -->
    <Modal v-if="skuForm" :title="skuForm.id ? '编辑规格' : `添加规格 · ${skuForm.productName}`" size="md" @close="skuForm = null">
      <div class="form-grid">
        <div class="field"><label>规格 <span class="req">*</span></label><input v-model.trim="skuForm.spec" class="input" maxlength="60" placeholder="如 2kg / 500ml / 小号" /></div>
        <div class="field"><label>单位 <span class="req">*</span></label><input v-model.trim="skuForm.unit" class="input" maxlength="10" placeholder="袋 / 罐 / 个" /></div>
        <div class="field"><label>售价（元）<span class="req">*</span></label><input v-model="skuForm.price" class="input" inputmode="decimal" /></div>
        <div class="field"><label>条码</label><input v-model.trim="skuForm.barcode" class="input" maxlength="60" placeholder="选填，全店唯一" /></div>
        <div class="field"><label>低库存预警值</label><input v-model="skuForm.low_stock_threshold" class="input" inputmode="numeric" placeholder="默认 5" /></div>
        <div class="field"><label>临期提醒天数</label><input v-model="skuForm.expiry_remind_days" class="input" inputmode="numeric" placeholder="默认 30" /></div>
        <div class="field"><label>排序</label><input v-model="skuForm.sort_order" class="input" inputmode="numeric" placeholder="0" /></div>
        <div class="field" style="justify-content: flex-end"><label class="check"><input type="checkbox" v-model="skuForm.active" /><span>启用</span></label></div>
      </div>
      <template #foot>
        <button class="btn" @click="skuForm = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitSkuForm">保存</button>
      </template>
    </Modal>

    <!-- ============ 入库 ============ -->
    <Modal v-if="stockTarget && stockMode === 'in'" :title="`入库 · ${stockTarget.product_name} ${stockTarget.spec}`" size="md" @close="stockTarget = null">
      <div class="form-grid">
        <div class="field"><label>入库数量 <span class="req">*</span></label><div class="input-group"><input v-model="stockForm.qty" class="input" inputmode="numeric" placeholder="数量" /><span class="addon">{{ stockTarget.unit }}</span></div></div>
        <div class="field"><label>进货单价（元）<span class="req">*</span></label><div class="input-group"><input v-model="stockForm.cost" class="input" inputmode="decimal" placeholder="每单位成本" /><span class="addon">元</span></div></div>
        <div class="field"><label>有效期至</label><input v-model="stockForm.expiry_date" class="input" type="date" /><div class="hint">选填；效期早的批次销售时优先扣减</div></div>
        <div class="field"><label>备注</label><input v-model.trim="stockForm.note" class="input" maxlength="200" placeholder="如 供应商送货 / 单号" /></div>
      </div>
      <template #foot>
        <button class="btn" @click="stockTarget = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitStockIn">确认入库</button>
      </template>
    </Modal>

    <!-- ============ 出库 ============ -->
    <Modal v-if="stockTarget && stockMode === 'out'" :title="`出库 · ${stockTarget.product_name} ${stockTarget.spec}`" size="sm" @close="stockTarget = null">
      <div class="sm muted mb12">当前库存 <b class="num">{{ stockTarget.stock }}</b> {{ stockTarget.unit }}，按效期优先（FEFO）扣减。</div>
      <div class="col gap12">
        <div class="field"><label>出库数量 <span class="req">*</span></label><div class="input-group"><input v-model="stockForm.qty" class="input" inputmode="numeric" placeholder="数量" /><span class="addon">{{ stockTarget.unit }}</span></div></div>
        <div class="field"><label>出库原因</label><input v-model.trim="stockForm.note" class="input" maxlength="200" placeholder="如 破损报废 / 门店自用 / 赠品" /></div>
      </div>
      <template #foot>
        <button class="btn" @click="stockTarget = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitStockOut">确认出库</button>
      </template>
    </Modal>

    <!-- ============ 盘点 ============ -->
    <Modal v-if="stockTarget && stockMode === 'take'" :title="`盘点 · ${stockTarget.product_name} ${stockTarget.spec}`" size="sm" @close="stockTarget = null">
      <div class="sm muted mb12">账面库存 <b class="num">{{ stockTarget.stock }}</b> {{ stockTarget.unit }}。填写实盘数量，系统自动生成盘盈 / 盘亏。</div>
      <div class="col gap12">
        <div class="field"><label>实盘数量 <span class="req">*</span></label><div class="input-group"><input v-model="stockForm.actual_qty" class="input" inputmode="numeric" placeholder="实盘数量" /><span class="addon">{{ stockTarget.unit }}</span></div></div>
        <div class="field"><label>备注</label><input v-model.trim="stockForm.note" class="input" maxlength="200" placeholder="选填，如 月度盘点" /></div>
      </div>
      <template #foot>
        <button class="btn" @click="stockTarget = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitStocktake">确认盘点</button>
      </template>
    </Modal>

    <!-- ============ 批次 ============ -->
    <Modal v-if="batchTarget" :title="`批次 · ${batchTarget.product_name} ${batchTarget.spec}`" size="lg" @close="batchTarget = null">
      <div v-if="batches.length === 0" class="empty">该规格没有剩余批次</div>
      <div v-else class="table-wrap">
        <table class="tbl tbl-compact">
          <thead><tr><th>批次</th><th class="right">初始数量</th><th class="right">剩余</th><th class="right">单位成本</th><th>有效期至</th><th>入库时间</th><th>备注</th></tr></thead>
          <tbody>
            <tr v-for="b in batches" :key="b.id">
              <td class="num">#{{ b.id }}</td>
              <td class="right num">{{ b.qty_initial }}</td>
              <td class="right num bold">{{ b.qty_remaining }}</td>
              <td class="right num">{{ yuan(b.cost_cents) }}</td>
              <td>
                <template v-if="b.expiry_date">
                  <span class="num">{{ b.expiry_date }}</span>
                  <span class="badge" :class="b.expired ? 'badge-danger' : b.days_left <= b.remind_days ? 'badge-warn' : 'badge-muted'" style="margin-left: 4px">{{ b.expired ? `已过期 ${-b.days_left} 天` : `剩 ${b.days_left} 天` }}</span>
                </template>
                <span v-else class="muted small">无有效期</span>
              </td>
              <td class="num small muted">{{ shortTime(b.received_at) }}</td>
              <td class="small muted">{{ b.note || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="hint mt8">销售时系统自动按「有效期最早优先（无有效期排最后）」扣减批次。</div>
    </Modal>

    <!-- ============ 服务表单 ============ -->
    <Modal v-if="serviceForm" :title="serviceForm.id ? '编辑服务项目' : '新增服务项目'" size="lg" @close="serviceForm = null">
      <div class="form-grid">
        <div class="field"><label>服务名称 <span class="req">*</span></label><input v-model.trim="serviceForm.name" class="input" maxlength="60" placeholder="如 精致洗护" /></div>
        <div class="field"><label>分类</label><input v-model.trim="serviceForm.category" class="input" maxlength="40" placeholder="如 洗护 / 美容 / SPA" /></div>
        <div class="field"><label>默认提成比例（%）</label><input v-model="serviceForm.commissionPct" class="input" inputmode="decimal" placeholder="如 15 表示 15%" /></div>
        <div class="field"><label>排序</label><input v-model="serviceForm.sort_order" class="input" inputmode="numeric" placeholder="0" /></div>
        <div class="field span2"><label>说明</label><input v-model.trim="serviceForm.description" class="input" maxlength="500" /></div>
        <div class="field"><label class="check"><input type="checkbox" v-model="serviceForm.discount_eligible" /><span>参与会员折扣</span></label></div>
        <div class="field"><label class="check"><input type="checkbox" v-model="serviceForm.active" /><span>上架启用</span></label></div>
      </div>
      <template v-if="!serviceForm.id">
        <hr class="divider" />
        <div class="between mb8">
          <span class="label">服务规格（至少一个，名称 / 价格 / 时长；可标注适用犬猫与体重范围）</span>
          <button class="btn btn-soft btn-sm" @click="serviceForm.variants.push({ name: '', price: '', duration_minutes: '', species: 'any', weight_min_kg: '', weight_max_kg: '' })"><Icon name="plus" :size="13" /> 添加规格</button>
        </div>
        <div v-for="(v, i) in serviceForm.variants" :key="i" class="row gap6 mb6" style="flex-wrap: wrap">
          <input v-model.trim="v.name" class="input input-sm grow" style="min-width: 140px" placeholder="规格名，如 小型犬" />
          <div class="input-group" style="width: 120px"><input v-model="v.price" class="input input-sm" inputmode="decimal" placeholder="价格" /><span class="addon">元</span></div>
          <div class="input-group" style="width: 110px"><input v-model="v.duration_minutes" class="input input-sm" inputmode="numeric" placeholder="时长" /><span class="addon">分钟</span></div>
          <select v-model="v.species" class="select input-sm" style="width: 86px">
            <option value="any">不限</option><option value="dog">犬</option><option value="cat">猫</option>
          </select>
          <div class="input-group" style="width: 116px"><input v-model="v.weight_min_kg" class="input input-sm" inputmode="decimal" placeholder="体重下限" /><span class="addon">kg</span></div>
          <div class="input-group" style="width: 116px"><input v-model="v.weight_max_kg" class="input input-sm" inputmode="decimal" placeholder="体重上限" /><span class="addon">kg</span></div>
          <button class="btn btn-danger-ghost btn-sm btn-icon" type="button" @click="serviceForm.variants.splice(i, 1)"><Icon name="x" :size="14" /></button>
        </div>
        <div class="hint">适用种类与体重范围用于客户预约时自动匹配对应规格；都留空即不限。</div>
      </template>
      <template #foot>
        <button class="btn" @click="serviceForm = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitServiceForm">保存</button>
      </template>
    </Modal>

    <!-- ============ 规格表单 ============ -->
    <Modal v-if="variantForm" :title="variantForm.id ? '编辑服务规格' : `添加规格 · ${variantForm.serviceName}`" size="sm" @close="variantForm = null">
      <div class="col gap12">
        <div class="field"><label>规格名称 <span class="req">*</span></label><input v-model.trim="variantForm.name" class="input" maxlength="60" placeholder="如 小型犬（≤10kg）" /></div>
        <div class="form-grid">
          <div class="field"><label>价格（元）<span class="req">*</span></label><input v-model="variantForm.price" class="input" inputmode="decimal" /></div>
          <div class="field"><label>时长（分钟）<span class="req">*</span></label><input v-model="variantForm.duration_minutes" class="input" inputmode="numeric" /></div>
          <div class="field"><label>适用种类</label>
            <select v-model="variantForm.species" class="select">
              <option value="any">不限</option><option value="dog">犬</option><option value="cat">猫</option>
            </select>
          </div>
          <div class="field"><label>体重下限（kg）</label><input v-model="variantForm.weight_min_kg" class="input" inputmode="decimal" placeholder="留空不限制" /></div>
          <div class="field"><label>体重上限（kg）</label><input v-model="variantForm.weight_max_kg" class="input" inputmode="decimal" placeholder="留空不限制" /></div>
          <div class="field"><label>排序</label><input v-model="variantForm.sort_order" class="input" inputmode="numeric" placeholder="0" /></div>
          <div class="field" style="justify-content: flex-end"><label class="check"><input type="checkbox" v-model="variantForm.active" /><span>启用</span></label></div>
        </div>
      </div>
      <template #foot>
        <button class="btn" @click="variantForm = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitVariantForm">保存</button>
      </template>
    </Modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { get, post, put, del } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { yuan, parseYuan, pctText, shortTime, STOCK_MOVE_LABELS } from '../utils/format';
import Modal from '../components/Modal.vue';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';

const isOwner = computed(() => store.user?.role === 'owner');
const canStock = computed(() => store.user?.role === 'owner' || store.user?.role === 'frontdesk');

const tab = ref<'products' | 'alerts' | 'moves' | 'services'>('products');
const products = ref<any[]>([]);
const services = ref<any[]>([]);
const alerts = reactive({ low_stock: [] as any[], expiring_batches: [] as any[] });
const alertCount = computed(() => alerts.low_stock.length + alerts.expiring_batches.length);
const saving = ref(false);
const loading = ref(true);

async function loadProducts() {
  try {
    products.value = await get('/api/products', isOwner.value ? { include_inactive: 1 } : {});
  } catch (e) {
    toastError(e);
  }
}
async function loadServices() {
  try {
    services.value = await get('/api/services', isOwner.value ? { include_inactive: 1 } : {});
  } catch (e) {
    toastError(e);
  }
}
async function loadAlerts() {
  try {
    const r = await get('/api/stock/alerts');
    alerts.low_stock = r.low_stock;
    alerts.expiring_batches = r.expiring_batches;
  } catch (e) {
    toastError(e);
  }
}
async function loadAll() {
  loading.value = true;
  try {
    await Promise.all([loadProducts(), loadServices(), loadAlerts()]);
    if (tab.value === 'moves') loadMoves(moveOffset.value);
  } finally {
    loading.value = false;
  }
}

// ---------- 商品表单 ----------
const productForm = ref<any>(null);
function openProductForm(p?: any) {
  productForm.value = p
    ? { id: p.id, name: p.name, category: p.category || '', commissionPct: String(p.commission_bp / 100), sort_order: String(p.sort_order ?? 0), description: p.description || '', discount_eligible: p.discount_eligible, active: p.active }
    : { id: null, name: '', category: '', commissionPct: '0', sort_order: '0', description: '', discount_eligible: true, active: true };
}
async function submitProductForm() {
  const f = productForm.value;
  if (!f.name) return toast('请输入商品名称', 'error');
  const pct = Number(f.commissionPct || 0);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return toast('提成比例需在 0~100 之间', 'error');
  saving.value = true;
  try {
    const body = {
      name: f.name,
      category: f.category || undefined,
      commission_bp: Math.round(pct * 100),
      sort_order: Number(f.sort_order) || 0,
      description: f.description || undefined,
      discount_eligible: f.discount_eligible,
      active: f.active,
    };
    if (f.id) await put(`/api/products/${f.id}`, body);
    else await post('/api/products', body);
    toast('商品已保存');
    productForm.value = null;
    await loadProducts();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}
async function deleteProduct(p: any) {
  const ok = await confirmDialog(`确认删除商品「${p.name}」？已有库存或消费记录的商品不能删除，可改为下架。`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/products/${p.id}`);
    toast('商品已删除');
    await loadProducts();
  } catch (e) {
    toastError(e);
  }
}

// ---------- SKU 表单 ----------
const skuForm = ref<any>(null);
function openSkuForm(p: any, s?: any) {
  skuForm.value = s
    ? {
        id: s.id,
        productId: p.id,
        productName: p.name,
        spec: s.spec,
        unit: s.unit,
        price: (s.price_cents / 100).toFixed(2),
        barcode: s.barcode || '',
        low_stock_threshold: String(s.low_stock_threshold ?? ''),
        expiry_remind_days: s.expiry_remind_days === null || s.expiry_remind_days === undefined ? '' : String(s.expiry_remind_days),
        sort_order: String(s.sort_order ?? 0),
        active: s.active,
      }
    : { id: null, productId: p.id, productName: p.name, spec: '', unit: '件', price: '', barcode: '', low_stock_threshold: '', expiry_remind_days: '', sort_order: '0', active: true };
}
async function submitSkuForm() {
  const f = skuForm.value;
  if (!f.spec) return toast('请输入规格名称', 'error');
  if (!f.unit) return toast('请输入单位', 'error');
  const price = parseYuan(f.price);
  if (!Number.isFinite(price) || price < 0) return toast('请输入正确的售价', 'error');
  const threshold = f.low_stock_threshold === '' ? undefined : Number(f.low_stock_threshold);
  if (threshold !== undefined && (!Number.isInteger(threshold) || threshold < 0)) return toast('低库存预警值需为非负整数', 'error');
  const remind = f.expiry_remind_days === '' ? undefined : Number(f.expiry_remind_days);
  if (remind !== undefined && (!Number.isInteger(remind) || remind < 1)) return toast('临期提醒天数需为正整数', 'error');
  saving.value = true;
  try {
    const body: any = {
      spec: f.spec,
      unit: f.unit,
      price_cents: price,
      barcode: f.barcode || undefined,
      sort_order: Number(f.sort_order) || 0,
      active: f.active,
    };
    if (threshold !== undefined) body.low_stock_threshold = threshold;
    if (remind !== undefined) body.expiry_remind_days = remind;
    if (f.id) await put(`/api/skus/${f.id}`, body);
    else await post(`/api/products/${f.productId}/skus`, body);
    toast('规格已保存');
    skuForm.value = null;
    await loadProducts();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}
async function deleteSku(s: any) {
  const ok = await confirmDialog(`确认删除规格「${s.spec}」？已有库存、出入库或销售记录的规格不能删除，可改为停用。`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/skus/${s.id}`);
    toast('规格已删除');
    await loadProducts();
  } catch (e) {
    toastError(e);
  }
}

// ---------- 库存操作 ----------
const stockTarget = ref<any>(null);
const stockMode = ref<'in' | 'out' | 'take'>('in');
const stockForm = reactive({ qty: '', cost: '', expiry_date: '', note: '', actual_qty: '' });

function openStockIn(s: any, p: any) {
  stockTarget.value = { ...s, product_name: p.name };
  stockMode.value = 'in';
  stockForm.qty = '';
  stockForm.cost = '';
  stockForm.expiry_date = '';
  stockForm.note = '';
}
function openStockOut(s: any, p: any) {
  stockTarget.value = { ...s, product_name: p.name };
  stockMode.value = 'out';
  stockForm.qty = '';
  stockForm.note = '';
}
function openStocktake(s: any, p: any) {
  stockTarget.value = { ...s, product_name: p.name };
  stockMode.value = 'take';
  stockForm.actual_qty = String(s.stock);
  stockForm.note = '';
}

async function submitStockIn() {
  const qty = Number(stockForm.qty);
  const cost = parseYuan(stockForm.cost);
  if (!Number.isInteger(qty) || qty < 1) return toast('入库数量需为正整数', 'error');
  if (!Number.isFinite(cost) || cost < 0) return toast('请输入正确的进货单价', 'error');
  saving.value = true;
  try {
    await post(`/api/skus/${stockTarget.value.id}/stock-in`, {
      qty,
      cost_cents: cost,
      expiry_date: stockForm.expiry_date || undefined,
      note: stockForm.note || undefined,
    });
    toast(`已入库 ${qty} ${stockTarget.value.unit}`);
    stockTarget.value = null;
    await Promise.all([loadProducts(), loadAlerts()]);
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function submitStockOut() {
  const qty = Number(stockForm.qty);
  if (!Number.isInteger(qty) || qty < 1) return toast('出库数量需为正整数', 'error');
  saving.value = true;
  try {
    await post(`/api/skus/${stockTarget.value.id}/stock-out`, { qty, note: stockForm.note || undefined });
    toast(`已出库 ${qty} ${stockTarget.value.unit}`);
    stockTarget.value = null;
    await Promise.all([loadProducts(), loadAlerts()]);
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function submitStocktake() {
  const actual = Number(stockForm.actual_qty);
  if (!Number.isInteger(actual) || actual < 0) return toast('实盘数量需为非负整数', 'error');
  saving.value = true;
  try {
    const r = await post(`/api/skus/${stockTarget.value.id}/stocktake`, { actual_qty: actual, note: stockForm.note || undefined });
    toast(r.diff === 0 ? '盘点完成：账实相符' : r.diff > 0 ? `盘点完成：盘盈 +${r.diff} ${stockTarget.value.unit}` : `盘点完成：盘亏 ${r.diff} ${stockTarget.value.unit}`, r.diff === 0 ? 'ok' : 'info');
    stockTarget.value = null;
    await Promise.all([loadProducts(), loadAlerts()]);
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

// ---------- 批次 ----------
const batchTarget = ref<any>(null);
const batches = ref<any[]>([]);
async function openBatches(s: any, p: any) {
  batchTarget.value = { ...s, product_name: p.name };
  try {
    batches.value = await get(`/api/skus/${s.id}/batches`);
  } catch (e) {
    batches.value = [];
    toastError(e);
  }
}

// ---------- 流水 ----------
const moves = ref<any[]>([]);
const moveTotal = ref(0);
const moveOffset = ref(0);
const movePageSize = 50;
const moveFilter = reactive({ type: '', from: '', to: '' });

function moveBadge(t: string) {
  return { in: 'badge-ok', out: 'badge-warn', adjust_gain: 'badge-soft', adjust_loss: 'badge-accent', sale: 'badge-muted', sale_refund: 'badge-danger' }[t] || 'badge-muted';
}

async function loadMoves(offset: number) {
  moveOffset.value = Math.max(0, offset);
  try {
    const r = await get('/api/stock/moves', { ...moveFilter, limit: movePageSize, offset: moveOffset.value });
    moves.value = r.items;
    moveTotal.value = r.total;
  } catch (e) {
    toastError(e);
  }
}

// ---------- 服务项目 ----------
function weightLabel(v: any) {
  const min = v.weight_min_kg;
  const max = v.weight_max_kg;
  const hasMin = min !== null && min !== undefined && min !== '';
  const hasMax = max !== null && max !== undefined && max !== '';
  if (hasMin && hasMax) return `${min}~${max}kg`;
  if (hasMin) return `≥${min}kg`;
  if (hasMax) return `≤${max}kg`;
  return '';
}
function parseVariantExtras(v: any) {
  const out: any = { species: v.species || 'any', weight_min_kg: null, weight_max_kg: null };
  for (const [key, label] of [['weight_min_kg', '体重下限'], ['weight_max_kg', '体重上限']]) {
    const raw = v[key];
    if (raw === '' || raw === null || raw === undefined) continue;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > 300) return { error: `规格「${v.name || ''}」的${label}需为 0~300 的数字` };
    out[key] = n;
  }
  if (out.weight_min_kg !== null && out.weight_max_kg !== null && out.weight_min_kg > out.weight_max_kg) {
    return { error: `规格「${v.name || ''}」的体重上限不能小于下限` };
  }
  return out;
}
const serviceForm = ref<any>(null);
function openServiceForm(s?: any) {
  serviceForm.value = s
    ? {
        id: s.id,
        name: s.name,
        category: s.category || '',
        commissionPct: String(s.commission_bp / 100),
        sort_order: String(s.sort_order ?? 0),
        description: s.description || '',
        discount_eligible: s.discount_eligible,
        active: s.active,
        variants: [],
      }
    : { id: null, name: '', category: '', commissionPct: '0', sort_order: '0', description: '', discount_eligible: true, active: true, variants: [{ name: '', price: '', duration_minutes: '', species: 'any', weight_min_kg: '', weight_max_kg: '' }] };
}

async function submitServiceForm() {
  const f = serviceForm.value;
  if (!f.name) return toast('请输入服务名称', 'error');
  const pct = Number(f.commissionPct || 0);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return toast('提成比例需在 0~100 之间', 'error');
  const body: any = {
    name: f.name,
    category: f.category || undefined,
    commission_bp: Math.round(pct * 100),
    sort_order: Number(f.sort_order) || 0,
    description: f.description || undefined,
    discount_eligible: f.discount_eligible,
    active: f.active,
  };
  if (!f.id) {
    if (f.variants.length === 0) return toast('请至少添加一个服务规格', 'error');
    const variants: any[] = [];
    for (const v of f.variants) {
      const price = parseYuan(v.price);
      const dur = Number(v.duration_minutes);
      if (!v.name) return toast('请填写规格名称', 'error');
      if (!Number.isFinite(price) || price < 0) return toast(`规格「${v.name}」的价格不正确`, 'error');
      if (!Number.isInteger(dur) || dur < 5) return toast(`规格「${v.name}」的时长需为 ≥5 的整数分钟`, 'error');
      const ex: any = parseVariantExtras(v);
      if (ex.error) return toast(ex.error, 'error');
      variants.push({ name: v.name, price_cents: price, duration_minutes: dur, active: true, species: ex.species, weight_min_kg: ex.weight_min_kg, weight_max_kg: ex.weight_max_kg });
    }
    body.variants = variants;
  }
  saving.value = true;
  try {
    if (f.id) await put(`/api/services/${f.id}`, body);
    else await post('/api/services', body);
    toast('服务项目已保存');
    serviceForm.value = null;
    await loadServices();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function deleteService(s: any) {
  const ok = await confirmDialog(`确认删除服务项目「${s.name}」？已有预约或消费记录的服务不能删除，可改为下架。`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/services/${s.id}`);
    toast('服务项目已删除');
    await loadServices();
  } catch (e) {
    toastError(e);
  }
}

const variantForm = ref<any>(null);
const wOrEmpty = (x: any) => (x === null || x === undefined ? '' : String(x));
function openVariantForm(s: any, v?: any) {
  variantForm.value = v
    ? {
        id: v.id,
        serviceId: s.id,
        serviceName: s.name,
        name: v.name,
        price: (v.price_cents / 100).toFixed(2),
        duration_minutes: String(v.duration_minutes),
        species: v.species || 'any',
        weight_min_kg: wOrEmpty(v.weight_min_kg),
        weight_max_kg: wOrEmpty(v.weight_max_kg),
        sort_order: String(v.sort_order ?? 0),
        active: v.active,
      }
    : { id: null, serviceId: s.id, serviceName: s.name, name: '', price: '', duration_minutes: '', species: 'any', weight_min_kg: '', weight_max_kg: '', sort_order: '0', active: true };
}
async function submitVariantForm() {
  const f = variantForm.value;
  if (!f.name) return toast('请输入规格名称', 'error');
  const price = parseYuan(f.price);
  if (!Number.isFinite(price) || price < 0) return toast('请输入正确的价格', 'error');
  const dur = Number(f.duration_minutes);
  if (!Number.isInteger(dur) || dur < 5 || dur > 1440) return toast('时长需为 5~1440 的整数分钟', 'error');
  const ex: any = parseVariantExtras(f);
  if (ex.error) return toast(ex.error, 'error');
  saving.value = true;
  try {
    const body = {
      name: f.name,
      price_cents: price,
      duration_minutes: dur,
      species: ex.species,
      weight_min_kg: ex.weight_min_kg,
      weight_max_kg: ex.weight_max_kg,
      sort_order: Number(f.sort_order) || 0,
      active: f.active,
    };
    if (f.id) await put(`/api/service-variants/${f.id}`, body);
    else await post(`/api/services/${f.serviceId}/variants`, body);
    toast('规格已保存');
    variantForm.value = null;
    await loadServices();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}
async function deleteVariant(v: any) {
  const ok = await confirmDialog(`确认删除服务规格「${v.name}」？`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/service-variants/${v.id}`);
    toast('规格已删除');
    await loadServices();
  } catch (e) {
    toastError(e);
  }
}

onMounted(loadAll);
</script>
