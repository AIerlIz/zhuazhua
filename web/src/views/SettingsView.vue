<template>
  <div class="page">
    <div class="page-head">
      <div>
        <div class="page-title">系统设置</div>
        <div class="page-sub">门店信息、业务规则、节假日日历、收款方式、员工、备份与审计日志（仅店长可见）</div>
      </div>
    </div>

    <div class="tabs">
      <button v-for="t in TABS" :key="t.key" class="tab" :class="{ active: tab === t.key }" @click="switchTab(t.key)">{{ t.label }}</button>
    </div>

    <!-- ================= 门店信息 ================= -->
    <template v-if="tab === 'store'">
      <Skeleton v-if="!settings" type="form" :rows="6" />
      <div v-else class="grid-2" style="align-items: start">
        <div class="card card-pad">
          <div class="card-title-row"><h2>门店信息</h2></div>
          <div class="form-grid">
            <div class="field span2"><label>门店名称 <span class="req">*</span></label><input v-model.trim="storeForm.name" class="input" maxlength="40" /></div>
            <div class="field"><label>门店电话</label><input v-model.trim="storeForm.phone" class="input" maxlength="30" /></div>
            <div class="field"><label>地图搜索关键词</label><input v-model.trim="storeForm.map_keyword" class="input" maxlength="100" placeholder="用于客户 App 导航" /></div>
            <div class="field"><label>开始营业时间 <span class="req">*</span></label><input v-model="storeForm.open_time" class="input" type="time" /></div>
            <div class="field"><label>结束营业时间 <span class="req">*</span></label><input v-model="storeForm.close_time" class="input" type="time" /></div>
            <div class="field span2"><label>门店地址</label><input v-model.trim="storeForm.address" class="input" maxlength="200" /></div>
            <div class="field span2"><label>小票页脚文字</label><input v-model.trim="storeForm.receipt_footer" class="input" maxlength="200" placeholder="打印小票底部的感谢语" /></div>
            <div class="field span2"><label>门店公告（展示给客户 App）</label><textarea v-model.trim="storeForm.announcement" class="textarea" maxlength="500" placeholder="选填，如节假日营业安排" /></div>
          </div>
          <div class="row mt12">
            <button class="btn btn-primary" :disabled="saving" @click="saveStore">保存门店信息</button>
          </div>
        </div>
        <div class="card card-pad">
          <div class="card-title-row"><h2>修改我的登录密码</h2></div>
          <div class="col gap12" style="max-width: 360px">
            <div class="field"><label>原密码</label><input v-model="pw.old" class="input" type="password" autocomplete="current-password" /></div>
            <div class="field"><label>新密码</label><input v-model="pw.new1" class="input" type="password" autocomplete="new-password" placeholder="至少 6 位" /></div>
            <div class="field"><label>确认新密码</label><input v-model="pw.new2" class="input" type="password" autocomplete="new-password" /></div>
            <button class="btn btn-primary" :disabled="saving" style="width: fit-content" @click="changePassword">修改密码</button>
            <div class="hint">修改密码后，其他已登录的设备会被强制下线。</div>
          </div>
        </div>
      </div>
    </template>

    <!-- ================= 业务规则 ================= -->
    <template v-if="tab === 'rules'">
      <Skeleton v-if="!settings" type="form" :rows="6" />
      <div v-else class="card card-pad">
        <div class="card-title-row"><h2>业务规则</h2></div>
        <div class="form-grid-3">
          <div class="field"><label>消费积分：每 1 元获得</label><div class="input-group"><input v-model="rulesForm.points_per_yuan" class="input" inputmode="numeric" /><span class="addon">积分</span></div><div class="hint">按实收金额每满 1 元计算，会员卡费与兑换不产生积分</div></div>
          <div class="field"><label>会员卡到期提醒（提前）</label><div class="input-group"><input v-model="rulesForm.member_expiry_remind_days" class="input" inputmode="numeric" /><span class="addon">天</span></div></div>
          <div class="field"><label>疫苗到期提醒（提前）</label><div class="input-group"><input v-model="rulesForm.vaccine_remind_days" class="input" inputmode="numeric" /><span class="addon">天</span></div></div>
          <div class="field"><label>预约时段粒度</label><div class="input-group"><input v-model="rulesForm.appointment_slot_minutes" class="input" inputmode="numeric" /><span class="addon">分钟</span></div></div>
          <div class="field"><label>预约需至少提前</label><div class="input-group"><input v-model="rulesForm.appointment_lead_minutes" class="input" inputmode="numeric" /><span class="addon">分钟</span></div></div>
          <div class="field"><label>客户自助取消 / 改期需提前</label><div class="input-group"><input v-model="rulesForm.customer_cancel_hours" class="input" inputmode="numeric" /><span class="addon">小时</span></div><div class="hint">不足该时长时客户只能联系门店处理</div></div>
          <div class="field"><label>兑换核销码有效期</label><div class="input-group"><input v-model="rulesForm.redeem_code_valid_days" class="input" inputmode="numeric" /><span class="addon">天</span></div><div class="hint">线上兑换后过期未核销自动退回积分与库存</div></div>
          <div class="field"><label>会员卡订单自动取消</label><div class="input-group"><input v-model="rulesForm.member_order_expire_hours" class="input" inputmode="numeric" /><span class="addon">小时</span></div></div>
          <div class="field"><label>商品批次默认临期提醒</label><div class="input-group"><input v-model="rulesForm.default_expiry_remind_days" class="input" inputmode="numeric" /><span class="addon">天</span></div><div class="hint">SKU 单独设置时以 SKU 为准</div></div>
          <div class="field"><label>默认低库存预警值</label><div class="input-group"><input v-model="rulesForm.default_low_stock_threshold" class="input" inputmode="numeric" /><span class="addon">件</span></div></div>
          <div class="field"><label>上门接宠费（元）</label><div class="input-group"><input v-model="rulesFee.pickup" class="input" inputmode="decimal" placeholder="如 15" /><span class="addon">元</span></div><div class="hint">预约或到店寄养选择上门接宠时计入预估/结算</div></div>
          <div class="field"><label>上门送宠费（元）</label><div class="input-group"><input v-model="rulesFee.dropoff" class="input" inputmode="decimal" placeholder="如 15" /><span class="addon">元</span></div></div>
          <div class="field"><label>商品配送费（元）</label><div class="input-group"><input v-model="rulesFee.delivery" class="input" inputmode="decimal" placeholder="如 8" /><span class="addon">元</span></div><div class="hint">线上商品订单选择送货上门时收取</div></div>
          <div class="field"><label>上门寄养日价（元）</label><div class="input-group"><input v-model="rulesFee.homeBoarding" class="input" inputmode="decimal" placeholder="如 80" /><span class="addon">元/天</span></div></div>
          <div class="field">
            <label>全局默认美容师</label>
            <select v-model="rulesForm.default_groomer_id" class="select">
              <option :value="null">不设置（不自动指派）</option>
              <option v-for="g in groomerOptions" :key="g.id" :value="g.id">{{ g.name }}</option>
            </select>
            <div class="hint">预约未指定美容师时自动带出；宠物档案可单独设置默认美容师（优先于全局）；对应员工停用后自动忽略</div>
          </div>
          <div class="field span2">
            <label>每周固定休息日（不对外营业，预约时段不可选）</label>
            <div class="row gap12">
              <label v-for="(w, i) in ['周一', '周二', '周三', '周四', '周五', '周六', '周日']" :key="i" class="check">
                <input type="checkbox" :value="i + 1" v-model="rulesForm.weekly_closed_days" /><span>{{ w }}</span>
              </label>
            </div>
          </div>
          <div class="field span2">
            <label>开关</label>
            <div class="row gap16">
              <label class="check"><input type="checkbox" v-model="rulesForm.appointment_reminders_enabled" /><span>开启预约提醒（前一天 18:00 与提前 2 小时通知客户）</span></label>
              <label class="check"><input type="checkbox" v-model="rulesForm.member_order_auto_cancel" /><span>会员卡订单超时未支付自动取消</span></label>
              <label class="check"><input type="checkbox" v-model="rulesForm.home_boarding_member_discount" /><span>上门寄养参与会员折扣</span></label>
            </div>
          </div>
        </div>
        <div class="row mt16">
          <button class="btn btn-primary" :disabled="saving" @click="saveRules">保存业务规则</button>
        </div>
      </div>
    </template>

    <!-- ================= 节假日日历 ================= -->
    <template v-if="tab === 'calendar'">
      <div class="grid-2" style="align-items: start; grid-template-columns: minmax(0, 1.25fr) minmax(0, 0.9fr)">
        <div class="card card-pad">
          <div class="between mb12">
            <div class="row gap8">
              <button class="btn btn-icon btn-sm" aria-label="上个月" @click="shiftCal(-1)"><Icon name="back" :size="15" /></button>
              <input v-model="calMonth" class="input input-sm" type="month" style="width: 150px" @change="loadCalendar" />
              <button class="btn btn-icon btn-sm" aria-label="下个月" style="transform: rotate(180deg)" @click="shiftCal(1)"><Icon name="back" :size="15" /></button>
            </div>
            <div class="row gap8">
              <span class="row gap4 small"><span class="dot" style="background: var(--ok)"></span>工作日</span>
              <span class="row gap4 small"><span class="dot" style="background: var(--accent-2)"></span>节假日</span>
              <span class="row gap4 small"><span class="dot" style="background: var(--danger)"></span>特殊休业</span>
            </div>
          </div>
          <div class="cal-grid mb8">
            <div v-for="w in ['一', '二', '三', '四', '五', '六', '日']" :key="w" class="cal-head">周{{ w }}</div>
            <div v-for="(c, i) in calCells" :key="i" class="cal-cell" :class="{ empty: !c, selected: c && calSelected === c.date }" @click="c && selectCalDay(c)">
              <template v-if="c">
                <div class="between">
                  <span class="cal-day num" :class="{ today: c.date === today }">{{ Number(c.date.slice(8)) }}</span>
                  <span class="badge" :class="c.day_type === 'holiday' ? 'badge-accent' : 'badge-ok'" style="font-size: 10px; padding: 0 5px">{{ c.day_type === 'holiday' ? '假' : '班' }}</span>
                </div>
                <div class="cal-name">{{ c.name || (c.day_type === 'holiday' ? '周末' : '') }}</div>
                <div class="cal-tags">
                  <span v-if="c.source === 'manual'" class="cal-tag" style="background: var(--primary-soft); color: var(--primary-ink)">手动</span>
                  <span v-else-if="c.source === 'ics'" class="cal-tag" style="background: var(--accent-soft); color: var(--accent-ink)">ICS</span>
                  <span v-if="specialOf(c.date)" class="cal-tag" style="background: var(--danger-soft); color: var(--danger-ink)">{{ specialOf(c.date).closed ? '休业' : specialOf(c.date).open_time + '–' + specialOf(c.date).close_time }}</span>
                </div>
              </template>
            </div>
          </div>
          <div class="hint">判定优先级：手动覆盖 &gt; ICS 订阅 &gt; 默认（周六、周日为节假日）。点击日期可设置覆盖与特殊营业时间。当前月：手动 {{ calOverridesManual }} 天 · ICS {{ calOverridesIcs }} 天。</div>
        </div>

        <div class="col gap16">
          <!-- 选中日编辑 -->
          <div class="card card-pad">
            <div class="card-title-row"><h2>{{ calSelected || '选择日期' }}</h2><span v-if="calSelectedInfo" class="badge" :class="calSelectedInfo.source === 'manual' ? 'badge-soft' : calSelectedInfo.source === 'ics' ? 'badge-accent' : 'badge-muted'">{{ sourceLabel(calSelectedInfo.source) }}</span></div>
            <template v-if="calSelected">
              <div class="sm muted mb8">
                当前判定：<b :class="calSelectedInfo?.day_type === 'holiday' ? 'text-accent' : 'text-ok'">{{ calSelectedInfo?.day_type === 'holiday' ? '节假日' : '工作日' }}</b>
                <template v-if="calSelectedInfo?.name">（{{ calSelectedInfo.name }}）</template>，来源：{{ sourceLabel(calSelectedInfo?.source) }}
              </div>
              <div class="label mb4">日期类型覆盖（手动设置优先级最高）</div>
              <div class="row gap8 mb8">
                <div class="seg">
                  <button type="button" :class="{ active: ovForm.day_type === 'holiday' }" @click="ovForm.day_type = 'holiday'">节假日</button>
                  <button type="button" :class="{ active: ovForm.day_type === 'workday' }" @click="ovForm.day_type = 'workday'">工作日</button>
                </div>
                <input v-model.trim="ovForm.name" class="input input-sm grow" maxlength="40" placeholder="名称，如 国庆节 / 春节调休" />
                <button class="btn btn-primary btn-sm" :disabled="saving" @click="saveOverride">设为{{ ovForm.day_type === 'holiday' ? '节假日' : '工作日' }}</button>
              </div>
              <div v-if="calSelectedInfo && (calSelectedInfo.source === 'manual' || calSelectedInfo.source === 'ics')" class="row gap8 mb12">
                <button class="btn btn-danger-ghost btn-sm" @click="clearOverride">清除该日期的{{ calSelectedInfo.source === 'manual' ? '手动' : 'ICS' }}覆盖</button>
              </div>
              <div class="dashed"></div>
              <div class="label mb4">特殊营业时间（优先于每周休息日与门店默认营业时间）</div>
              <div v-if="spOfSelected" class="sm mb8">
                已设置：<b>{{ spOfSelected.closed ? '特殊休业' : `${spOfSelected.open_time}–${spOfSelected.close_time}` }}</b>
                <template v-if="spOfSelected.note">（{{ spOfSelected.note }}）</template>
                <button class="btn btn-danger-ghost btn-xs" style="margin-left: 6px" @click="clearSpecial">清除</button>
              </div>
              <div class="row gap6">
                <label class="check"><input type="checkbox" v-model="spForm.closed" /><span>休业</span></label>
                <template v-if="!spForm.closed">
                  <input v-model="spForm.open_time" class="input input-sm" type="time" style="width: 120px" />
                  <span class="muted">至</span>
                  <input v-model="spForm.close_time" class="input input-sm" type="time" style="width: 120px" />
                </template>
                <input v-model.trim="spForm.note" class="input input-sm grow" maxlength="100" placeholder="说明，如 提前打烊" />
                <button class="btn btn-primary btn-sm" :disabled="saving" @click="saveSpecial">保存营业时间</button>
              </div>
            </template>
            <div v-else class="sm muted">在左侧日历中点选某一天进行设置。</div>
          </div>

          <!-- ICS 订阅 -->
          <div class="card card-pad">
            <div class="card-title-row"><h2>节假日 ICS 订阅</h2></div>
            <div class="field mb8">
              <label>订阅地址</label>
              <input v-model.trim="icsForm.url" class="input input-sm" maxlength="500" placeholder="https://ical.live/api/feed/china-holidays" />
            </div>
            <label class="check mb8"><input type="checkbox" v-model="icsForm.auto_sync" /><span>每天自动同步一次</span></label>
            <div class="sm muted mb8">
              最近同步：{{ icsInfo?.last_sync_at || '从未同步' }}
              <template v-if="icsInfo?.last_status === 'ok'"> · <span class="text-ok">成功</span>（{{ icsInfo.last_message }}）</template>
              <template v-else-if="icsInfo?.last_status === 'error'"> · <span class="text-danger">失败</span>（{{ icsInfo.last_message }}）</template>
            </div>
            <div class="row gap8">
              <button class="btn btn-sm" :disabled="saving" @click="saveIcs">保存设置</button>
              <button class="btn btn-primary btn-sm" :disabled="syncing" @click="syncIcsNow">{{ syncing ? '同步中…' : '立即同步' }}</button>
            </div>
            <div class="hint mt8">ICS 事件 SUMMARY 中含「补班 / 上班」判定为工作日，其余判定为节假日；整天事件按 DTEND（不含）展开多天。同步会替换所有 ICS 来源的日期，手动覆盖始终保留且优先。</div>
          </div>
        </div>
      </div>
    </template>

    <!-- ================= 收款方式 ================= -->
    <template v-if="tab === 'payments'">
      <div class="card card-pad" style="max-width: 720px">
        <div class="card-title-row">
          <h2>收款方式</h2>
          <div class="row gap6">
            <input v-model.trim="newMethodName" class="input input-sm" style="width: 160px" maxlength="20" placeholder="新收款方式名称" @keyup.enter="addMethod" />
            <button class="btn btn-primary btn-sm" @click="addMethod"><Icon name="plus" :size="14" /> 添加</button>
          </div>
        </div>
        <div v-for="m in allMethods" :key="m.id" class="list-row">
          <div class="row gap8">
            <input v-model.trim="m._name" class="input input-sm" style="width: 160px" maxlength="20" />
            <span v-if="m.builtin" class="pill-tag">系统预置</span>
            <span class="badge" :class="m.active ? 'badge-ok' : 'badge-muted'">{{ m.active ? '启用' : '停用' }}</span>
          </div>
          <div class="row gap6 nowrap">
            <button class="btn btn-ghost btn-sm" @click="renameMethod(m)">重命名</button>
            <button class="btn btn-sm" @click="toggleMethod(m)">{{ m.active ? '停用' : '启用' }}</button>
            <button v-if="!m.builtin" class="btn btn-danger-ghost btn-sm" @click="deleteMethod(m)">删除</button>
          </div>
        </div>
        <div class="hint mt8">停用后收银台不再显示该方式，历史订单记录不受影响；系统至少保留一种启用中的收款方式。重命名不会修改历史订单记录中的方式名称。</div>
      </div>
    </template>

    <!-- ================= 员工管理 ================= -->
    <template v-if="tab === 'staff'">
      <div class="card card-pad">
        <div class="card-title-row">
          <h2>员工账号</h2>
          <button class="btn btn-primary btn-sm" @click="openStaffForm()"><Icon name="plus" :size="14" /> 新增员工</button>
        </div>
        <div class="table-wrap">
          <table class="tbl">
            <thead><tr><th>姓名</th><th>用户名</th><th>角色</th><th>提成比例</th><th>可接单美容师</th><th>手机号</th><th>状态</th><th></th></tr></thead>
            <tbody>
              <tr v-for="u in staffList" :key="u.id">
                <td class="bold">{{ u.name }} <span v-if="u.id === store.user?.id" class="pill-tag">我</span></td>
                <td class="num">{{ u.username }}</td>
                <td><span class="badge" :class="u.role === 'owner' ? 'badge-accent' : u.role === 'frontdesk' ? 'badge-soft' : 'badge-ok'">{{ ROLE_LABELS[u.role] }}</span></td>
                <td class="num">{{ u.commission_bp === null || u.commission_bp === undefined ? '按项目默认' : pctText(u.commission_bp) }}</td>
                <td>{{ u.is_groomer ? '是' : '否' }}</td>
                <td class="num">{{ u.phone || '—' }}</td>
                <td><span class="badge" :class="u.active ? 'badge-ok' : 'badge-muted'">{{ u.active ? '在职' : '已停用' }}</span></td>
                <td class="right nowrap">
                  <button class="btn btn-ghost btn-xs" @click="openStaffForm(u)">编辑</button>
                  <button class="btn btn-ghost btn-xs" @click="resetStaffPw(u)">重置密码</button>
                  <button v-if="u.id !== store.user?.id" class="btn btn-xs" :class="u.active ? 'btn-danger-ghost' : 'btn-soft'" @click="toggleStaff(u)">{{ u.active ? '停用' : '启用' }}</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="hint mt8">角色权限：店长（全部功能，含退单 / 报表 / 设置）；前台（收银、预约、寄养、客户、会员卡、库存出入库与盘点，不能退单、看报表或改设置）；美容师仅能操作自己名下的预约、查看在住护理记录与自己的绩效。勾选「可接单美容师」后才可被预约与分配笼位护理。</div>
      </div>
    </template>

    <!-- ================= 备份 ================= -->
    <template v-if="tab === 'backups'">
      <div class="grid-2" style="align-items: start">
        <div class="card card-pad">
          <div class="card-title-row">
            <h2>数据备份</h2>
            <div class="row gap6">
              <button class="btn btn-ghost btn-sm" @click="loadBackups"><Icon name="refresh" :size="14" /></button>
              <button class="btn btn-primary btn-sm" :disabled="backingUp" @click="createBackup">{{ backingUp ? '备份中…' : '立即备份' }}</button>
            </div>
          </div>
          <div class="hint mb8">每天凌晨 2 点后自动备份一次（数据库 + 照片/视频媒体包）；本地保留最近 30 份，超过自动清理。恢复时会同时还原数据库与照片/视频，恢复前系统会自动再做一份保护性备份。</div>
          <div v-if="backups.length === 0" class="empty">暂无备份记录</div>
          <div v-for="b in backups" :key="b.id" class="list-row">
            <div>
              <div class="sm bold num">{{ b.created_at }}</div>
              <div class="small muted">
                {{ kindLabel(b.kind) }} · 数据库 {{ (b.size_bytes / 1024).toFixed(0) }} KB
                <template v-if="b.media_file_name"> · 媒体包 {{ (Number(b.media_size_bytes || 0) / 1024 / 1024).toFixed(1) }} MB</template>
                <template v-if="b.r2_status === 'ok'"> · <span class="text-ok">已上传 R2</span><template v-if="b.media_file_name">（媒体包{{ b.r2_media_status === 'ok' ? '已上传' : b.r2_media_status === 'error' ? '上传失败' : '未上传' }}）</template></template>
                <template v-else-if="b.r2_status === 'error'"> · <span class="text-danger">R2 上传失败</span></template>
                <span v-if="!b.exists" class="text-danger"> · 文件已不存在</span>
                <span v-if="b.media_file_name && !b.media_exists" class="text-danger"> · 媒体包已不存在</span>
              </div>
              <div v-if="b.file_name" class="small muted num" style="word-break: break-all">{{ b.file_name }}</div>
              <div v-if="b.media_file_name" class="small muted num" style="word-break: break-all">{{ b.media_file_name }}</div>
              <div v-if="b.r2_error" class="small text-danger" style="word-break: break-all">{{ b.r2_error }}</div>
              <div v-if="b.r2_media_error" class="small text-danger" style="word-break: break-all">媒体包：{{ b.r2_media_error }}</div>
            </div>
            <div class="row gap4 nowrap">
              <a v-if="b.exists" class="btn btn-soft btn-xs" :href="`/api/backups/${b.id}/download`"><Icon name="download" :size="12" /> 数据库</a>
              <a v-if="b.media_exists" class="btn btn-soft btn-xs" :href="`/api/backups/${b.id}/media`"><Icon name="download" :size="12" /> 媒体包</a>
              <button v-if="b.exists && r2View?.enabled" class="btn btn-xs" @click="uploadBackup(b)">上传 R2</button>
              <button v-if="b.exists" class="btn btn-danger-ghost btn-xs" @click="restoreBackup(b)">恢复</button>
            </div>
          </div>
        </div>

        <div class="col gap16">
          <div class="card card-pad">
            <div class="card-title-row"><h2>Cloudflare R2 自动备份</h2><span class="badge" :class="r2Form.enabled ? 'badge-ok' : 'badge-muted'">{{ r2Form.enabled ? '已启用' : '未启用' }}</span></div>
            <div class="form-grid">
              <div class="field"><label>Account ID</label><input v-model.trim="r2Form.account_id" class="input input-sm" autocomplete="off" /></div>
              <div class="field"><label>Bucket 名称</label><input v-model.trim="r2Form.bucket" class="input input-sm" autocomplete="off" /></div>
              <div class="field"><label>Access Key ID</label><input v-model.trim="r2Form.access_key_id" class="input input-sm" autocomplete="off" /></div>
              <div class="field"><label>Secret Access Key</label><input v-model="r2Form.secret_access_key" class="input input-sm" type="password" autocomplete="new-password" :placeholder="r2Form._has_secret ? '已保存（留空不修改）' : '未设置'" /><div class="hint">出于安全考虑，保存后不会回显，留空表示保持不变</div></div>
              <div class="field"><label>对象前缀（目录）</label><input v-model.trim="r2Form.prefix" class="input input-sm" placeholder="zhuazhua-backups/" /></div>
              <div class="field" style="justify-content: flex-end"><label class="check"><input type="checkbox" v-model="r2Form.enabled" /><span>启用 R2 自动上传</span></label></div>
            </div>
            <div class="sm muted mt8">
              最近上传：{{ r2Info?.last_upload_at || '暂无' }}
              <template v-if="r2Info?.last_status === 'ok'"> · <span class="text-ok">成功</span></template>
              <template v-else-if="r2Info?.last_status === 'error'"> · <span class="text-danger">失败：{{ r2Info.last_error }}</span></template>
            </div>
            <div class="row gap8 mt12">
              <button class="btn btn-primary btn-sm" :disabled="saving" @click="saveR2">保存配置</button>
              <button class="btn btn-sm" :disabled="testingR2" @click="testR2">{{ testingR2 ? '测试中…' : '测试连接' }}</button>
            </div>
            <div class="hint mt8">备份文件使用 S3 兼容协议（AWS SigV4）上传。R2 密钥只保存在服务器数据库的设置中，任何接口都不会返回明文。</div>
          </div>
          <div class="card card-pad">
            <h2 class="mb8">全量 JSON 导出</h2>
            <p class="sm muted mb12">导出除密码哈希、R2 密钥外的所有业务数据表，可用于数据迁移或离线分析。</p>
            <a class="btn btn-sm" href="/api/backups/export-json"><Icon name="download" :size="14" /> 下载 JSON</a>
          </div>
        </div>
      </div>
    </template>

    <!-- ================= 审计日志 ================= -->
    <template v-if="tab === 'audit'">
      <div class="card card-pad">
        <div class="row gap8 mb12">
          <input v-model.trim="auditFilter.action" class="input input-sm" style="width: 180px" placeholder="动作前缀，如 order.refund" />
          <input v-model="auditFilter.from" class="input input-sm" type="date" style="width: 140px" />
          <span class="muted">至</span>
          <input v-model="auditFilter.to" class="input input-sm" type="date" style="width: 140px" />
          <button class="btn btn-primary btn-sm" @click="loadAudit(0)">查询</button>
          <span class="small muted">共 {{ auditTotal }} 条</span>
        </div>
        <div v-if="auditItems.length === 0" class="empty">暂无日志</div>
        <div v-else class="table-wrap">
          <table class="tbl tbl-compact">
            <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>详情</th></tr></thead>
            <tbody>
              <tr v-for="a in auditItems" :key="a.id">
                <td class="num small nowrap">{{ shortTime(a.created_at) }}</td>
                <td class="small nowrap">{{ a.actor_name || a.actor_type }}{{ a.actor_type === 'customer' ? '（客户）' : a.actor_type === 'system' ? '（系统）' : '' }}</td>
                <td><span class="pill-tag">{{ a.action }}</span></td>
                <td class="small muted nowrap">{{ a.target_type || '—' }}{{ a.target_id ? ' #' + a.target_id : '' }}</td>
                <td class="small muted" style="max-width: 420px; word-break: break-all">{{ a.detail || '' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="auditTotal > 100" class="row between mt12">
          <span class="small muted">第 {{ Math.floor(auditOffset / 100) + 1 }} / {{ Math.ceil(auditTotal / 100) }} 页</span>
          <div class="row gap6">
            <button class="btn btn-sm" :disabled="auditOffset <= 0" @click="loadAudit(auditOffset - 100)">上一页</button>
            <button class="btn btn-sm" :disabled="auditOffset + 100 >= auditTotal" @click="loadAudit(auditOffset + 100)">下一页</button>
          </div>
        </div>
      </div>
    </template>

    <!-- ============ 员工表单 ============ -->
    <Modal v-if="staffForm" :title="staffForm.id ? '编辑员工' : '新增员工'" size="md" @close="staffForm = null">
      <div class="form-grid">
        <template v-if="!staffForm.id">
          <div class="field"><label>用户名 <span class="req">*</span></label><input v-model.trim="staffForm.username" class="input" maxlength="30" autocomplete="off" placeholder="登录用，字母数字下划线" /></div>
          <div class="field"><label>初始密码 <span class="req">*</span></label><input v-model="staffForm.password" class="input" type="text" autocomplete="off" placeholder="至少 6 位" /></div>
        </template>
        <div class="field"><label>姓名 <span class="req">*</span></label><input v-model.trim="staffForm.name" class="input" maxlength="40" /></div>
        <div class="field">
          <label>角色 <span class="req">*</span></label>
          <select v-model="staffForm.role" class="select" :disabled="staffForm.id === store.user?.id">
            <option value="owner">店长</option><option value="frontdesk">前台</option><option value="groomer">美容师</option>
          </select>
          <div v-if="staffForm.id === store.user?.id" class="hint">不能修改自己的角色</div>
        </div>
        <div class="field"><label>手机号</label><input v-model.trim="staffForm.phone" class="input" maxlength="11" inputmode="tel" /></div>
        <div class="field"><label>个人提成比例（%）</label><input v-model="staffForm.commissionPct" class="input" inputmode="decimal" placeholder="留空 = 按服务 / 商品默认比例" /><div class="hint">填写后该员工做服务或销售商品时，提成一律按此比例</div></div>
        <div class="field span2"><label class="check"><input type="checkbox" v-model="staffForm.is_groomer" /><span>可接单美容师（可被预约、分配护理）</span></label></div>
      </div>
      <template #foot>
        <button class="btn" @click="staffForm = null">取消</button>
        <button class="btn btn-primary" :disabled="saving" @click="submitStaffForm">保存</button>
      </template>
    </Modal>

    <!-- 重置密码结果 -->
    <Modal v-if="newStaffPw" title="密码已重置" size="sm" @close="newStaffPw = null">
      <div class="center">
        <div class="sm muted mb8">{{ newStaffPw.name }}（{{ newStaffPw.username }}）的新密码：</div>
        <div class="num bold" style="font-size: 26px; letter-spacing: 0.1em">{{ newStaffPw.password }}</div>
        <div class="small muted mt8">请立即告知员工并提醒其登录后修改。此密码仅显示一次。</div>
      </div>
      <template #foot><button class="btn btn-primary" @click="newStaffPw = null">我已记录</button></template>
    </Modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { get, post, put, patch, del } from '../api';
import { store, toast, toastError, confirmDialog } from '../store';
import { yuan, shortTime, todayStr, parseYuan, yuanNum, pctText, ROLE_LABELS } from '../utils/format';
import Modal from '../components/Modal.vue';
import Icon from '../components/Icon.vue';
import Skeleton from '../components/Skeleton.vue';

const TABS = [
  { key: 'store', label: '门店信息' },
  { key: 'rules', label: '业务规则' },
  { key: 'calendar', label: '节假日日历' },
  { key: 'payments', label: '收款方式' },
  { key: 'staff', label: '员工管理' },
  { key: 'backups', label: '备份与恢复' },
  { key: 'audit', label: '审计日志' },
];
const tab = ref('store');
const saving = ref(false);
const today = todayStr();

// ---------- 设置 ----------
const settings = ref<any>(null);
const storeForm = reactive<any>({ name: '', phone: '', address: '', open_time: '', close_time: '', receipt_footer: '', announcement: '', map_keyword: '' });
const rulesForm = reactive<any>({});
const rulesFee = reactive({ pickup: '', dropoff: '', delivery: '', homeBoarding: '' });
const pw = reactive({ old: '', new1: '', new2: '' });

function fillSettings() {
  const s = settings.value;
  if (!s) return;
  Object.assign(storeForm, {
    name: s.store.name || '',
    phone: s.store.phone || '',
    address: s.store.address || '',
    open_time: s.store.open_time || '09:00',
    close_time: s.store.close_time || '20:00',
    receipt_footer: s.store.receipt_footer || '',
    announcement: s.store.announcement || '',
    map_keyword: s.store.map_keyword || '',
  });
  Object.assign(rulesForm, JSON.parse(JSON.stringify(s.rules)));
  rulesFee.pickup = yuanNum(s.rules.pickup_fee_cents ?? 0);
  rulesFee.dropoff = yuanNum(s.rules.dropoff_fee_cents ?? 0);
  rulesFee.delivery = yuanNum(s.rules.delivery_fee_cents ?? 0);
  rulesFee.homeBoarding = yuanNum(s.rules.home_boarding_daily_rate_cents ?? 0);
  icsForm.url = s.ics.url || '';
  icsForm.auto_sync = !!s.ics.auto_sync;
  icsInfo.value = s.ics;
  const r = s.r2 || {};
  Object.assign(r2Form, {
    enabled: !!r.enabled,
    account_id: r.account_id || '',
    bucket: r.bucket || '',
    access_key_id: r.access_key_id || '',
    secret_access_key: '',
    _has_secret: !!r.has_secret || r.secret_access_key === '********',
    prefix: r.prefix || '',
  });
  r2Info.value = r;
}

async function loadSettings() {
  try {
    settings.value = await get('/api/settings');
    fillSettings();
    store.storeInfo = settings.value.store;
  } catch (e) {
    toastError(e);
  }
}

async function saveStore() {
  if (!storeForm.name) return toast('请输入门店名称', 'error');
  saving.value = true;
  try {
    const r = await put('/api/settings/store', { ...storeForm });
    settings.value.store = r;
    store.storeInfo = r;
    fillSettings();
    toast('门店信息已保存');
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function changePassword() {
  if (!pw.old) return toast('请输入原密码', 'error');
  if (pw.new1.length < 6) return toast('新密码至少 6 位', 'error');
  if (pw.new1 !== pw.new2) return toast('两次输入的新密码不一致', 'error');
  saving.value = true;
  try {
    await post('/api/auth/password', { old_password: pw.old, new_password: pw.new1 });
    toast('密码已修改');
    pw.old = '';
    pw.new1 = '';
    pw.new2 = '';
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function saveRules() {
  const f = rulesForm;
  const ints = ['points_per_yuan', 'member_expiry_remind_days', 'vaccine_remind_days', 'appointment_slot_minutes', 'appointment_lead_minutes', 'customer_cancel_hours', 'redeem_code_valid_days', 'member_order_expire_hours', 'default_expiry_remind_days', 'default_low_stock_threshold'];
  const body: any = {};
  for (const k of ints) {
    const n = Number(f[k]);
    if (!Number.isInteger(n) || n < 0) return toast('规则数值需为非负整数，请检查输入', 'error');
    body[k] = n;
  }
  if (body.appointment_slot_minutes < 10) return toast('预约时段粒度至少 10 分钟', 'error');
  if (body.redeem_code_valid_days < 1) return toast('核销码有效期至少 1 天', 'error');
  if (body.member_order_expire_hours < 1) return toast('会员卡订单自动取消时长至少 1 小时', 'error');
  if (body.default_expiry_remind_days < 1) return toast('默认临期提醒至少 1 天', 'error');
  body.weekly_closed_days = [...(f.weekly_closed_days || [])].map(Number);
  body.appointment_reminders_enabled = !!f.appointment_reminders_enabled;
  body.member_order_auto_cancel = !!f.member_order_auto_cancel;
  body.home_boarding_member_discount = !!f.home_boarding_member_discount;
  const feeDefs: [string, string, string][] = [
    ['pickup_fee_cents', 'pickup', '上门接宠费'],
    ['dropoff_fee_cents', 'dropoff', '上门送宠费'],
    ['delivery_fee_cents', 'delivery', '商品配送费'],
    ['home_boarding_daily_rate_cents', 'homeBoarding', '上门寄养日价'],
  ];
  for (const [key, field, label] of feeDefs) {
    const cents = parseYuan(rulesFee[field as keyof typeof rulesFee] || '0');
    if (!Number.isFinite(cents) || cents < 0) return toast(`${label}金额不正确`, 'error');
    body[key] = cents;
  }
  body.default_groomer_id = f.default_groomer_id ? Number(f.default_groomer_id) : null;
  saving.value = true;
  try {
    await put('/api/settings/rules', body);
    toast('业务规则已保存');
    await loadSettings();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

// ---------- 日历 ----------
const calMonth = ref(today.slice(0, 7));
const calData = ref<any>(null);
const calSelected = ref('');
const ovForm = reactive({ day_type: 'holiday', name: '' });
const spForm = reactive<any>({ closed: false, open_time: '09:00', close_time: '20:00', note: '' });

const calCells = computed(() => {
  if (!calData.value) return [];
  const days = calData.value.days;
  const first = new Date(`${days[0].date}T00:00:00`).getDay(); // 0=Sun
  const offset = (first + 6) % 7; // Monday-first
  const cells: any[] = new Array(offset).fill(null);
  for (const d of days) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
});
const calOverridesManual = computed(() => (calData.value?.overrides || []).filter((o: any) => o.source === 'manual').length);
const calOverridesIcs = computed(() => (calData.value?.overrides || []).filter((o: any) => o.source === 'ics').length);
const calSelectedInfo = computed(() => calData.value?.days.find((d: any) => d.date === calSelected.value) || null);
const spOfSelected = computed(() => (calData.value?.special_hours || []).find((s: any) => s.date === calSelected.value) || null);
function specialOf(date: string) {
  return (calData.value?.special_hours || []).find((s: any) => s.date === date) || null;
}
function sourceLabel(s: string) {
  return { manual: '手动覆盖', ics: 'ICS 订阅', default: '默认规则' }[s] || s;
}

async function loadCalendar() {
  try {
    const [y, m] = calMonth.value.split('-').map(Number);
    calData.value = await get('/api/calendar', { year: y, month: m });
    if (calSelected.value && !calData.value.days.some((d: any) => d.date === calSelected.value)) calSelected.value = '';
  } catch (e) {
    toastError(e);
  }
}
function shiftCal(n: number) {
  const [y, m] = calMonth.value.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  calMonth.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  loadCalendar();
}
function selectCalDay(c: any) {
  calSelected.value = c.date;
  ovForm.day_type = c.day_type;
  ovForm.name = c.name || '';
  const sp = specialOf(c.date);
  if (sp) {
    spForm.closed = !!sp.closed;
    spForm.open_time = sp.open_time || '09:00';
    spForm.close_time = sp.close_time || '20:00';
    spForm.note = sp.note || '';
  } else {
    const st = calData.value?.rules || settings.value?.store || {};
    spForm.closed = false;
    spForm.open_time = settings.value?.store?.open_time || '09:00';
    spForm.close_time = settings.value?.store?.close_time || '20:00';
    spForm.note = '';
  }
}

async function saveOverride() {
  if (!calSelected.value) return;
  saving.value = true;
  try {
    await post('/api/calendar/overrides', { date: calSelected.value, day_type: ovForm.day_type, name: ovForm.name || undefined });
    toast('日期类型已设置');
    await loadCalendar();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}
async function clearOverride() {
  if (!calSelected.value) return;
  const info = calSelectedInfo.value;
  const ok = await confirmDialog(`确认清除 ${calSelected.value} 的${info?.source === 'manual' ? '手动' : 'ICS'}覆盖？清除后该日期将按默认规则或重新同步结果判定。`, { confirmText: '清除覆盖' });
  if (!ok) return;
  try {
    await del(`/api/calendar/overrides/${calSelected.value}`);
    toast('已清除');
    await loadCalendar();
  } catch (e) {
    toastError(e);
  }
}
async function saveSpecial() {
  if (!calSelected.value) return;
  if (!spForm.closed && spForm.close_time <= spForm.open_time) return toast('结束营业时间必须晚于开始营业时间', 'error');
  saving.value = true;
  try {
    await post('/api/special-hours', {
      date: calSelected.value,
      closed: spForm.closed,
      open_time: spForm.closed ? undefined : spForm.open_time,
      close_time: spForm.closed ? undefined : spForm.close_time,
      note: spForm.note || undefined,
    });
    toast('特殊营业时间已保存');
    await loadCalendar();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}
async function clearSpecial() {
  if (!calSelected.value) return;
  try {
    await del(`/api/special-hours/${calSelected.value}`);
    toast('已清除特殊营业时间');
    await loadCalendar();
  } catch (e) {
    toastError(e);
  }
}

const icsForm = reactive({ url: '', auto_sync: true });
const icsInfo = ref<any>(null);
const syncing = ref(false);
async function saveIcs() {
  saving.value = true;
  try {
    const r = await put('/api/settings/ics', { url: icsForm.url, auto_sync: icsForm.auto_sync });
    icsInfo.value = r;
    toast('ICS 设置已保存');
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}
async function syncIcsNow() {
  syncing.value = true;
  try {
    await put('/api/settings/ics', { url: icsForm.url, auto_sync: icsForm.auto_sync });
    const r = await post('/api/calendar/ics/sync', { url: icsForm.url });
    toast(`同步成功：${r.event_count} 个事件，覆盖 ${r.day_count} 天`);
    await loadCalendar();
    if (settings.value) {
      icsInfo.value = (await get('/api/settings')).ics;
    }
  } catch (e) {
    toastError(e);
    try {
      icsInfo.value = (await get('/api/settings')).ics;
    } catch { /* ignore */ }
  } finally {
    syncing.value = false;
  }
}

// ---------- 收款方式 ----------
const allMethods = ref<any[]>([]);
const newMethodName = ref('');
async function loadMethods() {
  try {
    const list = await get('/api/payment-methods', { include_inactive: 1 });
    allMethods.value = list.map((m: any) => ({ ...m, _name: m.name }));
  } catch (e) {
    toastError(e);
  }
}
async function addMethod() {
  if (!newMethodName.value) return toast('请输入收款方式名称', 'error');
  try {
    await post('/api/payment-methods', { name: newMethodName.value });
    newMethodName.value = '';
    toast('已添加');
    await loadMethods();
  } catch (e) {
    toastError(e);
  }
}
async function renameMethod(m: any) {
  if (!m._name) return toast('名称不能为空', 'error');
  if (m._name === m.name) return;
  try {
    await put(`/api/payment-methods/${m.id}`, { name: m._name });
    toast('已重命名（历史订单保持原名称）');
    await loadMethods();
  } catch (e) {
    m._name = m.name;
    toastError(e);
  }
}
async function toggleMethod(m: any) {
  try {
    await put(`/api/payment-methods/${m.id}`, { active: !m.active });
    toast(m.active ? '已停用' : '已启用');
    await loadMethods();
  } catch (e) {
    toastError(e);
  }
}
async function deleteMethod(m: any) {
  const ok = await confirmDialog(`确认删除收款方式「${m.name}」？`, { danger: true, confirmText: '删除' });
  if (!ok) return;
  try {
    await del(`/api/payment-methods/${m.id}`);
    toast('已删除');
    await loadMethods();
  } catch (e) {
    toastError(e);
  }
}

// ---------- 员工 ----------
const staffList = ref<any[]>([]);
const groomerOptions = ref<any[]>([]);
async function loadGroomerOptions() {
  try {
    groomerOptions.value = await get('/api/groomers');
  } catch {
    groomerOptions.value = [];
  }
}
const staffForm = ref<any>(null);
const newStaffPw = ref<any>(null);
async function loadStaff() {
  try {
    staffList.value = await get('/api/staff');
  } catch (e) {
    toastError(e);
  }
}
function openStaffForm(u?: any) {
  staffForm.value = u
    ? {
        id: u.id,
        username: u.username,
        password: '',
        name: u.name,
        role: u.role,
        phone: u.phone || '',
        commissionPct: u.commission_bp === null || u.commission_bp === undefined ? '' : String(u.commission_bp / 100),
        is_groomer: u.is_groomer,
      }
    : { id: null, username: '', password: '', name: '', role: 'frontdesk', phone: '', commissionPct: '', is_groomer: false };
}
async function submitStaffForm() {
  const f = staffForm.value;
  if (!f.name) return toast('请输入姓名', 'error');
  let commission_bp: number | null = null;
  if (f.commissionPct !== '' && f.commissionPct !== null) {
    const pct = Number(f.commissionPct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return toast('提成比例需在 0~100 之间', 'error');
    commission_bp = Math.round(pct * 100);
  }
  saving.value = true;
  try {
    if (f.id) {
      await put(`/api/staff/${f.id}`, { name: f.name, role: f.role, phone: f.phone || undefined, commission_bp, is_groomer: f.is_groomer });
      toast('员工信息已保存');
    } else {
      if (!/^[a-zA-Z0-9_.-]{2,30}$/.test(f.username)) return toast('用户名需为 2~30 位字母、数字、下划线、点或短横线', 'error');
      if (f.password.length < 6) return toast('初始密码至少 6 位', 'error');
      const body: any = { username: f.username, password: f.password, name: f.name, role: f.role };
      if (f.phone) body.phone = f.phone;
      if (commission_bp !== null) body.commission_bp = commission_bp;
      body.is_groomer = f.is_groomer;
      await post('/api/staff', body);
      toast('员工已添加');
    }
    staffForm.value = null;
    await loadStaff();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}
async function toggleStaff(u: any) {
  const msg = u.active ? `确认停用「${u.name}」的账号？停用后该员工将无法登录，已登录的设备会被下线。` : `确认重新启用「${u.name}」的账号？`;
  const ok = await confirmDialog(msg, { danger: u.active, confirmText: u.active ? '停用' : '启用' });
  if (!ok) return;
  try {
    await patch(`/api/staff/${u.id}/active`, { active: !u.active });
    toast(u.active ? '已停用' : '已启用');
    await loadStaff();
  } catch (e) {
    toastError(e);
  }
}
async function resetStaffPw(u: any) {
  const ok = await confirmDialog(`确认重置「${u.name}」的登录密码？将生成一个随机新密码。`, { confirmText: '重置密码' });
  if (!ok) return;
  try {
    const r = await post(`/api/staff/${u.id}/reset-password`, {});
    if (r.generated_password) newStaffPw.value = { name: u.name, username: u.username, password: r.generated_password };
    toast('密码已重置');
  } catch (e) {
    toastError(e);
  }
}

// ---------- 备份 ----------
const backups = ref<any[]>([]);
const r2Form = reactive<any>({ enabled: false, account_id: '', bucket: '', access_key_id: '', secret_access_key: '', prefix: 'zhuazhua-backups/', _has_secret: false });
const r2Info = ref<any>(null);
const r2View = computed(() => r2Info.value);
const backingUp = ref(false);
const testingR2 = ref(false);

function kindLabel(k: string) {
  return { manual: '手动备份', daily: '每日自动备份', 'pre-restore': '恢复前保护备份', 'pre-upgrade': '升级前保护备份' }[k] || k;
}

async function loadBackups() {
  try {
    const r = await get('/api/backups');
    backups.value = r.items;
    r2Info.value = r.r2;
  } catch (e) {
    toastError(e);
  }
}

async function createBackup() {
  backingUp.value = true;
  try {
    const r = await post('/api/backups');
    backups.value = r.items;
    r2Info.value = r.r2;
    const latest = r.items[0];
    if (latest && latest.id) {
      if (r2Form.enabled) toast('备份完成' + (latest.r2_status === 'ok' ? '，并已上传 R2' : latest.r2_status === 'error' ? '，但 R2 上传失败：' + (latest.r2_error || '') : '（未上传 R2）'));
      else toast('本地备份完成');
    } else toast('备份完成');
  } catch (e) {
    toastError(e);
  } finally {
    backingUp.value = false;
  }
}

async function uploadBackup(b: any) {
  try {
    await post(`/api/backups/${b.id}/upload`, {});
    toast('已上传到 R2');
    await loadBackups();
  } catch (e) {
    toastError(e);
  }
}

async function restoreBackup(b: any) {
  const ok = await confirmDialog(
    `确认将数据库${b.media_exists ? '及照片/视频媒体' : ''}恢复到备份「${b.created_at}」（${kindLabel(b.kind)}）？\n\n恢复前系统会自动先备份当前数据。恢复后，该时间点之后的订单、预约、寄养、会员卡、库存${b.media_exists ? '以及照片/视频' : ''}等变更都会丢失，且无法撤销。`,
    { title: '恢复备份', danger: true, confirmText: '确认恢复' }
  );
  if (!ok) return;
  try {
    await post(`/api/backups/${b.id}/restore`, {});
    toast('数据已恢复到所选备份');
    await loadBackups();
    await loadSettings();
  } catch (e) {
    toastError(e);
  }
}

async function saveR2() {
  saving.value = true;
  try {
    const body: any = {
      enabled: r2Form.enabled,
      account_id: r2Form.account_id,
      bucket: r2Form.bucket,
      access_key_id: r2Form.access_key_id,
      prefix: r2Form.prefix,
    };
    if (r2Form.secret_access_key && r2Form.secret_access_key !== '********') body.secret_access_key = r2Form.secret_access_key;
    const r = await put('/api/settings/r2', body);
    r2Info.value = r;
    r2Form.secret_access_key = '';
    r2Form._has_secret = !!r.has_secret;
    toast('R2 配置已保存');
    await loadBackups();
  } catch (e) {
    toastError(e);
  } finally {
    saving.value = false;
  }
}

async function testR2() {
  testingR2.value = true;
  try {
    const r = await post('/api/backups/r2/test', {});
    toast(r.message || '连接成功');
    await loadBackups();
  } catch (e) {
    toastError(e);
    try {
      r2Info.value = (await get('/api/settings/r2'));
    } catch { /* ignore */ }
  } finally {
    testingR2.value = false;
  }
}

// ---------- 审计日志 ----------
const auditItems = ref<any[]>([]);
const auditTotal = ref(0);
const auditOffset = ref(0);
const auditFilter = reactive({ action: '', from: '', to: '' });

async function loadAudit(offset: number) {
  auditOffset.value = Math.max(0, offset);
  try {
    const r = await get('/api/audit-logs', { limit: 100, offset: auditOffset.value, action: auditFilter.action || undefined, from: auditFilter.from || undefined, to: auditFilter.to || undefined });
    auditItems.value = r.items;
    auditTotal.value = r.total;
  } catch (e) {
    toastError(e);
  }
}

async function switchTab(k: string) {
  tab.value = k;
  if (k === 'calendar' && !calData.value) await loadCalendar();
  if (k === 'payments') await loadMethods();
  if (k === 'staff') await loadStaff();
  if (k === 'backups') await loadBackups();
  if (k === 'audit') await loadAudit(0);
}

onMounted(async () => {
  await Promise.all([loadSettings(), loadGroomerOptions()]);
});
</script>

<style scoped>
.cal-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 8px;
}
.cal-head {
  text-align: center;
  font-size: 12px;
  color: var(--muted);
  font-weight: 600;
  padding-bottom: 2px;
}
.cal-cell {
  border: 1px solid var(--border);
  border-radius: 11px;
  padding: 8px 9px;
  min-height: 82px;
  cursor: pointer;
  background: var(--surface);
  transition: border-color 0.12s, box-shadow 0.12s;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.cal-cell:hover {
  border-color: var(--primary);
}
.cal-cell.empty {
  background: transparent;
  border-color: transparent;
  cursor: default;
}
.cal-cell.selected {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(22, 122, 109, 0.14);
  background: var(--primary-soft);
}
.cal-day {
  font-weight: 700;
  font-size: 15px;
}
.cal-day.today {
  background: var(--primary);
  color: #fff;
  border-radius: 7px;
  padding: 0 6px;
}
.cal-name {
  font-size: 11.5px;
  color: var(--ink-2);
  line-height: 1.3;
  min-height: 15px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cal-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  margin-top: auto;
}
.cal-tag {
  font-size: 10px;
  padding: 0 4px;
  border-radius: 4px;
  line-height: 16px;
  white-space: nowrap;
}
@media (max-width: 640px) {
  .cal-cell { min-height: 64px; padding: 6px; }
  .cal-name { display: none; }
}
</style>
