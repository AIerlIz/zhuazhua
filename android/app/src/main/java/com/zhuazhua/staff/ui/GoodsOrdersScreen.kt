package com.zhuazhua.staff.ui

import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zhuazhua.staff.ui.theme.ApricotInk
import com.zhuazhua.staff.ui.theme.ApricotSoft
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.Blue
import com.zhuazhua.staff.ui.theme.BlueSoft
import com.zhuazhua.staff.ui.theme.Danger
import com.zhuazhua.staff.ui.theme.DangerInk
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.OkInk
import com.zhuazhua.staff.ui.theme.OkSoft
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.ui.theme.TealSoft
import com.zhuazhua.staff.ui.theme.WarnInk
import com.zhuazhua.staff.ui.theme.WarnSoft
import com.zhuazhua.staff.util.Format

private fun goodsStatusBg(s: String): Color = when (s) {
    "pending_payment" -> WarnSoft
    "paid" -> OkSoft
    else -> Color(0xFFEDF1EF)
}

private fun goodsStatusFg(s: String): Color = when (s) {
    "pending_payment" -> WarnInk
    "paid" -> OkInk
    else -> Ink2
}

private fun deliveryBg(s: String): Color = when (s) {
    "pending" -> WarnSoft
    "done" -> OkSoft
    else -> Color(0xFFF1F5F3)
}

private fun deliveryFg(s: String): Color = when (s) {
    "pending" -> WarnInk
    "done" -> OkInk
    else -> Ink2
}

/** "2026-12-21 15:00" -> "12月21日 15:00"；其它长度原样返回。 */
private fun fmtDateTime(s: String?): String {
    val v = s?.trim().orEmpty()
    if (v.length >= 16) return "${Format.monthDayLabel(v.take(10))} ${Format.timeOf(v)}"
    return v
}

@Composable
fun GoodsOrdersScreen(role: String = "frontdesk", onBack: () -> Unit, vm: GoodsOrdersViewModel = viewModel()) {
    val detailId by vm.detailId.collectAsStateWithLifecycle()
    val detail by vm.detail.collectAsStateWithLifecycle()
    val detailLoading by vm.detailLoading.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    val isFront = role != "groomer"

    val lifecycleOwner = LocalLifecycleOwner.current
    var firstResume by remember { mutableStateOf(true) }
    DisposableEffect(lifecycleOwner) {
        val obs = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                if (firstResume) firstResume = false
                else if (vm.detailId.value != null) vm.refreshDetail() else vm.load()
            }
        }
        lifecycleOwner.lifecycle.addObserver(obs)
        onDispose { lifecycleOwner.lifecycle.removeObserver(obs) }
    }

    LaunchedEffect(message) {
        val m = message
        if (m != null) {
            Toast.makeText(ctx, m, Toast.LENGTH_SHORT).show()
            vm.clearMessage()
        }
    }

    val openId = detailId
    val d = detail
    when {
        openId != null && d != null -> {
            GoodsOrderDetailView(detail = d, isFront = isFront, vm = vm, onBack = { vm.closeDetail() })
        }
        openId != null -> {
            BackHandler { vm.closeDetail() }
            Column(Modifier.fillMaxSize().background(Bg)) {
                ScreenHeader("订单详情", null, onBack = { vm.closeDetail() })
                if (detailLoading) LoadingBox(Modifier.padding(top = 30.dp)) else EmptyState("订单详情加载失败", "请返回列表后重试")
            }
        }
        else -> {
            GoodsOrderListView(isFront = isFront, vm = vm, onBack = onBack)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun GoodsOrderListView(isFront: Boolean, vm: GoodsOrdersViewModel, onBack: () -> Unit) {
    val orders by vm.orders.collectAsStateWithLifecycle()
    val total by vm.total.collectAsStateWithLifecycle()
    val loading by vm.loading.collectAsStateWithLifecycle()
    val loadingMore by vm.loadingMore.collectAsStateWithLifecycle()
    val refreshing by vm.refreshing.collectAsStateWithLifecycle()
    val error by vm.error.collectAsStateWithLifecycle()
    val filter by vm.filter.collectAsStateWithLifecycle()

    Column(Modifier.fillMaxSize().background(Bg)) {
        ScreenHeader(
            "线上商品订单",
            if (isFront) "客户线上下单：确认收款 / 取消 / 指派配送员" else "查看线上商品订单",
            onBack = onBack,
        )
        val labels = listOf("待付款", "已付款", "全部")
        val keys = listOf("pending_payment", "paid", "all")
        ChoiceRow(
            labels,
            labels[keys.indexOf(filter).coerceAtLeast(0)],
            Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
        ) { label ->
            val idx = labels.indexOf(label)
            if (idx >= 0) vm.setFilter(keys[idx])
        }
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = { vm.load(refresh = true) },
            modifier = Modifier.fillMaxSize().padding(top = 4.dp),
        ) {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 2.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                when {
                    loading && orders.isEmpty() -> item { LoadingBox() }
                    error != null && orders.isEmpty() -> item {
                        ErrorBanner(error ?: "", onRetry = { vm.load() })
                    }
                    orders.isEmpty() -> item {
                        EmptyState(
                            when (filter) {
                                "pending_payment" -> "没有待付款的线上商品订单"
                                "paid" -> "暂无已付款的线上商品订单"
                                else -> "暂无线上商品订单"
                            },
                            "客户在手机端提交商品订单后会显示在这里，下拉可刷新",
                        )
                    }
                    else -> {
                        if (error != null) item { ErrorBanner(error ?: "", onRetry = { vm.load() }) }
                        item {
                            Text(
                                "共 $total 单，已显示 ${orders.size} 单",
                                color = Muted,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(start = 2.dp),
                            )
                        }
                        items(orders, key = { it.id }) { o ->
                            GoodsOrderCard(o, onClick = { vm.openDetail(o.id) })
                        }
                        if (orders.size < total) {
                            item {
                                SecondaryButton(
                                    if (loadingMore) "加载中…" else "加载更多（已显示 ${orders.size} / 共 $total 单）",
                                    { vm.loadMore() },
                                    Modifier.fillMaxWidth(),
                                    enabled = !loadingMore,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun GoodsOrderCard(o: GoodsOrder, onClick: () -> Unit) {
    ZzCard(Modifier.fillMaxWidth(), onClick = onClick) {
        Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    o.orderNo,
                    color = Ink,
                    fontSize = 14.5.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                MiniTag(o.statusLabel, goodsStatusBg(o.status), goodsStatusFg(o.status))
            }
            Text(
                "${o.customerName} ${o.customerPhone}" + if (o.petName.isNotBlank()) " · 宠物 ${o.petName}" else "",
                color = Ink2,
                fontSize = 12.5.sp,
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                MiniTag(
                    o.deliveryTypeLabel,
                    if (o.isDelivery) ApricotSoft else TealSoft,
                    if (o.isDelivery) ApricotInk else TealDeep,
                )
                if (o.paid && o.isDelivery) MiniTag(o.deliveryStatusLabel, deliveryBg(o.deliveryStatus), deliveryFg(o.deliveryStatus))
                Spacer(Modifier.weight(1f))
                Text(Format.yuan(o.totalCents), color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            }
            if (o.itemsSummary.isNotBlank()) {
                Text("商品：${o.itemsSummary}", color = Ink2, fontSize = 12.5.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            if (o.isDelivery && o.addressText.isNotBlank()) {
                Text("地址：${o.addressText}", color = Ink2, fontSize = 12.5.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            if (o.deliveryAt.isNotBlank()) {
                Text("${if (o.isDelivery) "送货时间" else "自提时间"}：${fmtDateTime(o.deliveryAt)}", color = Ink2, fontSize = 12.5.sp)
            }
            if (o.paid && o.isDelivery) {
                Text(
                    "配送员：${o.errandStaffName ?: "未指派"}",
                    color = if (o.errandStaffId == null) WarnInk else Ink2,
                    fontSize = 12.5.sp,
                )
            }
            Text(
                "下单时间：${fmtDateTime(o.createdAt)}" + if (o.itemCount > 0) " · 共 ${o.itemCount} 项" else "",
                color = Muted,
                fontSize = 11.5.sp,
            )
        }
    }
}

@Composable
private fun GoodsOrderDetailView(
    detail: GoodsOrderDetail,
    isFront: Boolean,
    vm: GoodsOrdersViewModel,
    onBack: () -> Unit,
) {
    val order = detail.order
    val busy by vm.busy.collectAsStateWithLifecycle()
    val methods by vm.methods.collectAsStateWithLifecycle()
    val staff by vm.staff.collectAsStateWithLifecycle()
    val staffLoading by vm.staffLoading.collectAsStateWithLifecycle()
    var payOpen by remember(order.id) { mutableStateOf(false) }
    var cancelOpen by remember(order.id) { mutableStateOf(false) }
    var assignOpen by remember(order.id) { mutableStateOf(false) }

    BackHandler { onBack() }
    LaunchedEffect(payOpen) { if (payOpen) vm.loadMethods() }
    LaunchedEffect(assignOpen) { if (assignOpen) vm.loadStaff() }

    Column(Modifier.fillMaxSize().background(Bg)) {
        ScreenHeader("订单详情", order.orderNo, onBack = onBack)
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // ---- 订单概要 ----
            ZzCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            "订单 ${order.orderNo}",
                            color = Ink,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.weight(1f),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        MiniTag(order.statusLabel, goodsStatusBg(order.status), goodsStatusFg(order.status))
                    }
                    Text("客户：${order.customerName} · ${order.customerPhone}", color = Ink2, fontSize = 12.5.sp)
                    if (order.petName.isNotBlank()) Text("宠物：${order.petName}", color = Ink2, fontSize = 12.5.sp)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        MiniTag(
                            order.deliveryTypeLabel,
                            if (order.isDelivery) ApricotSoft else TealSoft,
                            if (order.isDelivery) ApricotInk else TealDeep,
                        )
                        if (order.source == "pwa") MiniTag("线上下单", BlueSoft, Blue)
                    }
                    Text("下单时间：${fmtDateTime(order.createdAt)}", color = Muted, fontSize = 12.sp)
                    if (order.isDelivery) {
                        Text("收货地址：${order.addressText.ifBlank { "未填写" }}", color = Ink2, fontSize = 12.5.sp)
                        if (order.deliveryAt.isNotBlank()) Text("送货时间：${fmtDateTime(order.deliveryAt)}", color = Ink2, fontSize = 12.5.sp)
                    } else if (order.deliveryAt.isNotBlank()) {
                        Text("自提时间：${fmtDateTime(order.deliveryAt)}", color = Ink2, fontSize = 12.5.sp)
                    }
                    if (!order.note.isNullOrBlank()) Text("备注：${order.note}", color = Ink2, fontSize = 12.5.sp)
                    if (order.cancelled && !order.cancelledReason.isNullOrBlank()) {
                        Text("取消原因：${order.cancelledReason}", color = DangerInk, fontSize = 12.5.sp)
                    }
                }
            }

            // ---- 商品明细 ----
            FormCard {
                Text("商品明细", color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.Bold)
                if (detail.items.isEmpty()) {
                    Text("暂无商品明细", color = Muted, fontSize = 12.5.sp)
                }
                detail.items.forEach { it ->
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Top) {
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                it.name + if (it.spec.isNotBlank()) " · ${it.spec}" else "",
                                color = Ink,
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                "${Format.yuan(it.unitPriceCents)}/${it.unit} × ${it.qty}" +
                                    if (it.memberDiscountCents > 0) " · 会员优惠 -${Format.yuan(it.memberDiscountCents)}" else "",
                                color = Muted,
                                fontSize = 11.5.sp,
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        Text(Format.yuan(it.lineAfterMemberCents), color = Ink, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                if (detail.items.any { it.memberDiscountCents > 0 }) {
                    DividerLine()
                    val discount = detail.items.sumOf { it.memberDiscountCents }
                    val after = detail.items.sumOf { it.lineAfterMemberCents }
                    Text("会员优惠合计 -${Format.yuan(discount)} · 商品实付 ${Format.yuan(after)}", color = OkInk, fontSize = 12.sp)
                }
            }

            // ---- 待付款：当前应付（按今日会员价与库存重算）----
            val quote = detail.currentQuote
            if (order.pending) {
                FormCard {
                    Text("当前应付（按今日会员价与库存重算）", color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.Bold)
                    if (quote == null) {
                        InfoNotice("暂时无法计算当前应付金额，请稍后重试或返回列表刷新", tone = "warn")
                    } else if (quote.stockOk) {
                        Text("商品合计 ${Format.yuan(quote.itemsTotalCents)}", color = Ink2, fontSize = 12.5.sp)
                        Text(
                            "会员优惠 -${Format.yuan(quote.memberDiscountCents)}",
                            color = if (quote.memberDiscountCents > 0) OkInk else Muted,
                            fontSize = 12.5.sp,
                        )
                        Text("商品小计 ${Format.yuan(quote.subtotalCents)}", color = Ink2, fontSize = 12.5.sp)
                        Text("配送费 ${Format.yuan(quote.deliveryFeeCents)}", color = Ink2, fontSize = 12.5.sp)
                        DividerLine()
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("应付合计", color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            Text(Format.yuan(quote.totalCents), color = TealDeep, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        }
                        Text("预计获得积分 +${quote.pointsEarned}", color = Muted, fontSize = 12.sp)
                    } else {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("应付合计", color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            Text(Format.yuan(quote.totalCents), color = TealDeep, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        }
                        InfoNotice(
                            "当前无法收款：" + (quote.error?.takeIf { it.isNotBlank() } ?: "商品库存不足，请先处理库存或取消订单"),
                            tone = "warn",
                        )
                    }
                }
            } else {
                FormCard {
                    Text("费用与支付", color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.Bold)
                    Text("商品合计 ${Format.yuan(order.itemsTotalCents)}", color = Ink2, fontSize = 12.5.sp)
                    Text(
                        "会员优惠 -${Format.yuan(order.memberDiscountCents)}",
                        color = if (order.memberDiscountCents > 0) OkInk else Muted,
                        fontSize = 12.5.sp,
                    )
                    Text("配送费 ${Format.yuan(order.deliveryFeeCents)}", color = Ink2, fontSize = 12.5.sp)
                    DividerLine()
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("订单合计", color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        Text(Format.yuan(order.totalCents), color = Ink, fontSize = 17.sp, fontWeight = FontWeight.Bold)
                    }
                    if (!order.paymentMethod.isNullOrBlank()) {
                        Text("收款方式：${order.paymentMethod}", color = Ink2, fontSize = 12.5.sp)
                    }
                    if (!order.paidAt.isNullOrBlank()) {
                        Text("付款时间：${fmtDateTime(order.paidAt)}", color = Muted, fontSize = 12.sp)
                    }
                }
            }

            // ---- 已付款送货单：送货状态与指派 ----
            if (order.paid && order.isDelivery) {
                FormCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("送货信息", color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        MiniTag(order.deliveryStatusLabel, deliveryBg(order.deliveryStatus), deliveryFg(order.deliveryStatus))
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("配送员：", color = Ink2, fontSize = 12.5.sp)
                        Text(
                            order.errandStaffName ?: "未指派",
                            color = if (order.errandStaffId == null) WarnInk else Ink,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    if (!order.deliveryDoneAt.isNullOrBlank()) {
                        Text("送达时间：${fmtDateTime(order.deliveryDoneAt)}", color = Ink2, fontSize = 12.5.sp)
                    }
                    Text("送货地址：${order.addressText.ifBlank { "未填写" }}", color = Ink2, fontSize = 12.5.sp)
                    if (order.deliveryAt.isNotBlank()) {
                        Text("期望送货时间：${fmtDateTime(order.deliveryAt)}", color = Ink2, fontSize = 12.5.sp)
                    }
                    if (isFront) {
                        Spacer(Modifier.height(4.dp))
                        SecondaryButton(
                            if (order.errandStaffId == null) "指派配送员" else "改派配送员",
                            { assignOpen = true },
                            Modifier.fillMaxWidth(),
                            enabled = !busy,
                        )
                    }
                }
            }

            // ---- 待付款操作 ----
            if (order.pending) {
                if (isFront) {
                    val payQuote = quote?.takeIf { it.stockOk }
                    val canPay = payQuote != null
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SecondaryButton("取消订单", { cancelOpen = true }, Modifier.weight(1f), enabled = !busy, danger = true)
                        PrimaryButton(
                            if (payQuote != null) "收款 ${Format.yuan(payQuote.totalCents)}" else "收款",
                            { payOpen = true },
                            Modifier.weight(1.4f),
                            enabled = canPay && !busy,
                            busy = busy,
                        )
                    }
                    Text(
                        "收款金额固定为当前应付金额，收款成功后自动生成收银订单并扣减库存；取消订单后客户会收到通知。",
                        color = Muted,
                        fontSize = 11.5.sp,
                    )
                } else {
                    InfoNotice("仅老板/前台可收款或取消订单，当前账号仅可查看。")
                }
            }
            if (order.paid && order.isDelivery && !isFront) {
                InfoNotice("仅老板/前台可指派配送员，当前账号仅可查看。")
            }
            Spacer(Modifier.height(6.dp))
        }
    }

    if (payOpen) {
        val quote = detail.currentQuote
        val payAmount = if (quote != null && quote.stockOk) quote.totalCents else null
        AlertDialog(
            onDismissRequest = { if (!busy) payOpen = false },
            containerColor = Color.White,
            title = { Text("确认收款", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
            text = {
                Column {
                    Text("订单 ${order.orderNo} · ${order.customerName}", color = Ink2, fontSize = 13.sp)
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "应收 ${Format.yuan(payAmount ?: order.totalCents)}（金额固定为当前应付），请选择收款方式：",
                        color = Ink,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Spacer(Modifier.height(8.dp))
                    if (methods.isEmpty()) {
                        Text("暂无可用收款方式", color = Muted, fontSize = 12.5.sp)
                        Spacer(Modifier.height(6.dp))
                        SecondaryButton("重新加载收款方式", { vm.loadMethods() }, Modifier.fillMaxWidth(), enabled = !busy)
                    } else {
                        Column(
                            Modifier.verticalScroll(rememberScrollState()),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            methods.forEach { m ->
                                SecondaryButton(
                                    m,
                                    {
                                        if (payAmount != null) vm.pay(order.id, m, payAmount)
                                        payOpen = false
                                    },
                                    Modifier.fillMaxWidth(),
                                    enabled = !busy && payAmount != null,
                                )
                            }
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = {
                TextButton(onClick = { payOpen = false }, enabled = !busy) {
                    Text("取消", color = Ink2)
                }
            },
        )
    }

    if (cancelOpen) {
        var reason by remember(order.id) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { if (!busy) cancelOpen = false },
            containerColor = Color.White,
            title = { Text("取消商品订单", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
            text = {
                Column {
                    Text(
                        "确认取消订单 ${order.orderNo}（${Format.yuan(order.totalCents)}）？取消后客户会收到通知。",
                        color = Ink2,
                        fontSize = 13.sp,
                    )
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = reason,
                        onValueChange = { reason = it },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        placeholder = { Text("取消原因（选填）", fontSize = 13.sp) },
                        shape = RoundedCornerShape(12.dp),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { cancelOpen = false; vm.cancel(order.id, reason) }, enabled = !busy) {
                    Text("确认取消订单", color = Danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { cancelOpen = false }, enabled = !busy) {
                    Text("再想想", color = Ink2)
                }
            },
        )
    }

    if (assignOpen) {
        AlertDialog(
            onDismissRequest = { if (!busy) assignOpen = false },
            containerColor = Color.White,
            title = { Text("指派配送员", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
            text = {
                Column {
                    Text("订单 ${order.orderNo} · ${order.deliveryTypeLabel}", color = Ink2, fontSize = 13.sp)
                    if (order.addressText.isNotBlank()) {
                        Text("地址：${order.addressText}", color = Muted, fontSize = 12.sp)
                    }
                    Spacer(Modifier.height(8.dp))
                    when {
                        staffLoading && staff.isEmpty() -> LoadingBox()
                        staff.isEmpty() -> {
                            Text("暂无可用员工，请检查网络后重试", color = Muted, fontSize = 13.sp)
                            Spacer(Modifier.height(6.dp))
                            SecondaryButton("重新加载", { vm.loadStaff() }, Modifier.fillMaxWidth(), enabled = !staffLoading)
                        }
                        else -> Column(
                            Modifier.verticalScroll(rememberScrollState()),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            staff.forEach { s ->
                                val current = s.id == order.errandStaffId
                                SecondaryButton(
                                    "${s.name}（${Format.roleLabel(s.role)}）" + if (current) " · 当前" else "",
                                    { vm.assignDelivery(order.id, s.id); assignOpen = false },
                                    Modifier.fillMaxWidth(),
                                    enabled = !busy,
                                )
                            }
                            if (order.errandStaffId != null) {
                                SecondaryButton(
                                    "取消指派",
                                    { vm.assignDelivery(order.id, null); assignOpen = false },
                                    Modifier.fillMaxWidth(),
                                    enabled = !busy,
                                    danger = true,
                                )
                            }
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = {
                TextButton(onClick = { assignOpen = false }, enabled = !busy) {
                    Text("关闭", color = Ink2)
                }
            },
        )
    }
}
