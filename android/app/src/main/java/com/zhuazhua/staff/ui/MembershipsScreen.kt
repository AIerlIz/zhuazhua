package com.zhuazhua.staff.ui

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.Danger
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.OkInk
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.ui.theme.WarnInk
import com.zhuazhua.staff.ui.theme.WarnSoft
import com.zhuazhua.staff.util.Format
import kotlinx.serialization.json.JsonObject

@Composable
fun MembershipsScreen(onBack: () -> Unit, vm: MembershipsViewModel = viewModel()) {
    val message by vm.message.collectAsStateWithLifecycle()
    val loading by vm.loading.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val orders by vm.orders.collectAsStateWithLifecycle()
    val plans by vm.plans.collectAsStateWithLifecycle()
    val methods by vm.methods.collectAsStateWithLifecycle()
    val query by vm.customerQuery.collectAsStateWithLifecycle()
    val customers by vm.customers.collectAsStateWithLifecycle()
    val customer by vm.customer.collectAsStateWithLifecycle()
    val petId by vm.petId.collectAsStateWithLifecycle()
    val orderType by vm.orderType.collectAsStateWithLifecycle()
    val planId by vm.planId.collectAsStateWithLifecycle()
    val memberships by vm.memberships.collectAsStateWithLifecycle()
    val fromMembershipId by vm.fromMembershipId.collectAsStateWithLifecycle()
    val quote by vm.quote.collectAsStateWithLifecycle()
    val quoteError by vm.quoteError.collectAsStateWithLifecycle()
    val note by vm.note.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    var payTarget by remember { mutableStateOf<JsonObject?>(null) }
    var cancelTarget by remember { mutableStateOf<JsonObject?>(null) }

    LaunchedEffect(message) {
        val m = message
        if (m != null) {
            Toast.makeText(ctx, m, Toast.LENGTH_SHORT).show()
            vm.clearMessage()
        }
    }

    Column(Modifier.fillMaxSize().background(Bg)) {
        ScreenHeader("会员卡", "开卡 / 续费 / 升级 · 确认线上会员卡订单收款", onBack = onBack)
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("待收款会员卡订单（${orders.size}）", color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                SecondaryButton("刷新", { vm.load() }, enabled = !loading)
            }
            if (orders.isEmpty()) {
                Text("暂无待收款订单。客户在 App 支付的会员卡线上订单也会出现在这里。", color = Muted, fontSize = 12.5.sp)
            }
            orders.forEach { o ->
                ZzCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(o.str("order_no"), color = Ink, fontSize = 14.5.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            MiniTag(if (o.str("source") == "pwa") "线上订单" else "门店订单", if (o.str("source") == "pwa") WarnSoft else androidx.compose.ui.graphics.Color(0xFFE7F3EE), if (o.str("source") == "pwa") WarnInk else TealDeep)
                        }
                        Text("${o.str("type_label")} · ${o.str("plan_name")} · 宠物 ${o.str("pet_name")}", color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                        Text("客户 ${o.str("customer_name")} ${o.str("customer_phone")} · 应收 ${Format.yuan(o.int("payable_cents"))}", color = Ink2, fontSize = 12.5.sp)
                        if (o.str("expire_at").isNotBlank()) Text("支付截止 ${Format.shortDateTime(o.str("expire_at"))}", color = Muted, fontSize = 11.5.sp)
                        Spacer(Modifier.height(4.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            PrimaryButton("确认收款", { payTarget = o }, Modifier.weight(1f), enabled = !busy)
                            SecondaryButton("取消订单", { cancelTarget = o }, Modifier.weight(1f), enabled = !busy, danger = true)
                        }
                    }
                }
            }

            Text("办理会员卡", color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(top = 4.dp))
            FormCard {
                FieldLabel("业务类型")
                val typeLabels = listOf("开卡", "续费", "升级")
                val typeKeys = listOf("new", "renewal", "upgrade")
                ChoiceRow(typeLabels, typeLabels[typeKeys.indexOf(orderType).coerceAtLeast(0)]) { label ->
                    val idx = typeLabels.indexOf(label)
                    if (idx >= 0) vm.pickType(typeKeys[idx])
                }

                FieldLabel("客户")
                val c = customer
                if (c == null || c.id == 0) {
                    OutlinedTextField(
                        value = query,
                        onValueChange = { vm.searchCustomers(it) },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        placeholder = { Text("输入姓名或手机号搜索客户", fontSize = 13.sp) },
                        shape = RoundedCornerShape(12.dp),
                    )
                    customers.take(5).forEach { cust ->
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color(0xFFF7F9F8)).clickable { vm.pickCustomer(cust) }.padding(horizontal = 10.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(cust.name, color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                                Text(cust.phone, color = Muted, fontSize = 12.sp)
                            }
                            Text("选择", color = TealDeep, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("${c.name} · ${c.phone}", color = Ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                        SecondaryButton("重新选择", { vm.resetCustomer() })
                    }
                    FieldLabel("宠物")
                    if (c.pets.isEmpty()) {
                        Text("该客户还没有宠物档案", color = Muted, fontSize = 12.5.sp)
                    } else {
                        ChoiceRow(c.pets.map { it.name }, c.pets.firstOrNull { it.id == petId }?.name ?: "") { label ->
                            c.pets.firstOrNull { it.name == label }?.let { vm.pickPet(it.id) }
                        }
                    }
                }

                if (c != null && c.id != 0 && petId != null) {
                    FieldLabel("卡种")
                    val planLabels = plans.map { "${it.name} ${Format.yuan(it.priceCents)}" }
                    ChoiceRow(planLabels, plans.firstOrNull { it.id == planId }?.let { "${it.name} ${Format.yuan(it.priceCents)}" } ?: "") { label ->
                        plans.firstOrNull { "${it.name} ${Format.yuan(it.priceCents)}" == label }?.let { vm.pickPlan(it.id) }
                    }
                    if (orderType == "renewal" || orderType == "upgrade") {
                        val mine = memberships.filter { it.petId == petId }
                        FieldLabel(if (orderType == "upgrade") "原会员卡（升级必选，只能升到更高档位）" else "原会员卡（续费不选则按卡种自动匹配）")
                        if (mine.isEmpty()) {
                            Text("该宠物没有生效中的会员卡", color = Muted, fontSize = 12.5.sp)
                        } else {
                            val labels = if (orderType == "renewal") listOf("自动匹配") + mine.map { "${it.memberNo} ${it.planName}" } else mine.map { "${it.memberNo} ${it.planName}" }
                            val selectedLabel = mine.firstOrNull { it.id == fromMembershipId }?.let { "${it.memberNo} ${it.planName}" } ?: if (orderType == "renewal") "自动匹配" else ""
                            ChoiceRow(labels, selectedLabel) { label ->
                                if (label == "自动匹配") vm.pickFromMembership(null)
                                else mine.firstOrNull { "${it.memberNo} ${it.planName}" == label }?.let { vm.pickFromMembership(it.id) }
                            }
                        }
                    }
                }

                OutlinedTextField(
                    value = note,
                    onValueChange = { vm.setNote(it) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    placeholder = { Text("备注（选填）", fontSize = 12.5.sp) },
                    shape = RoundedCornerShape(11.dp),
                )

                if (quoteError.isNotBlank()) InfoNotice(quoteError, tone = "warn")
                val q = quote
                if (q != null) {
                    FormCard {
                        Text("试算结果", color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.Bold)
                        Text("${if (q.orderType == "new") "开卡" else if (q.orderType == "renewal") "续费" else "升级"} · ${q.planName}", color = Ink2, fontSize = 13.sp)
                        if (q.originalCents != q.payableCents) {
                            Text("原价 ${Format.yuan(q.originalCents)} · 优惠 ${Format.yuan(q.discountCents)}", color = Ink2, fontSize = 12.5.sp)
                        }
                        Text("应付 ${Format.yuan(q.payableCents)}", color = WarnInk, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        Text("有效期：${q.expiresText}", color = Muted, fontSize = 12.5.sp)
                        q.warnings.forEach { Text("提示：$it", color = WarnInk, fontSize = 12.sp) }
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SecondaryButton("试算", { vm.getQuote() }, Modifier.weight(1f), enabled = !busy)
                    PrimaryButton("创建待收款订单", { vm.createOrder() }, Modifier.weight(1.4f), enabled = quote != null && !busy, busy = busy)
                }
                Text("创建订单后在上方「待收款会员卡订单」中选择收款方式确认收款；升级按双方剩余天数核算补差，到期日保持原卡到期日不变。", color = Muted, fontSize = 11.5.sp)
            }
        }
    }

    payTarget?.let { o ->
        AlertDialog(
            onDismissRequest = { if (!busy) payTarget = null },
            containerColor = Color.White,
            title = { Text("确认收款", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
            text = {
                Column {
                    Text("${o.str("customer_name")} · ${o.str("type_label")} ${o.str("plan_name")} · 宠物 ${o.str("pet_name")}", color = Ink2, fontSize = 13.sp)
                    Spacer(Modifier.height(4.dp))
                    Text("应收 ${Format.yuan(o.int("payable_cents"))}，请选择收款方式：", color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(8.dp))
                    Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        methods.forEach { m ->
                            SecondaryButton(m, { vm.payOrder(o, m); payTarget = null }, Modifier.fillMaxWidth(), enabled = !busy)
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { payTarget = null }, enabled = !busy) { Text("取消", color = Ink2) } },
        )
    }

    cancelTarget?.let { o ->
        var reason by remember(o.int("id")) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { if (!busy) cancelTarget = null },
            containerColor = Color.White,
            title = { Text("取消会员卡订单", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
            text = {
                Column {
                    Text("确认取消订单 ${o.str("order_no")}？", color = Ink2, fontSize = 13.sp)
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
                TextButton(onClick = { vm.cancelOrder(o, reason); cancelTarget = null }, enabled = !busy) {
                    Text("确认取消", color = Danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = { TextButton(onClick = { cancelTarget = null }, enabled = !busy) { Text("再想想", color = Ink2) } },
        )
    }
}
