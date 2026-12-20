package com.zhuazhua.staff.ui

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zhuazhua.staff.data.arr
import com.zhuazhua.staff.data.asObj
import com.zhuazhua.staff.data.obj
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.CardBorder
import com.zhuazhua.staff.ui.theme.Danger
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.OkInk
import com.zhuazhua.staff.ui.theme.Teal
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.ui.theme.TealSoft
import com.zhuazhua.staff.ui.theme.WarnInk
import com.zhuazhua.staff.util.Format
import kotlinx.coroutines.launch

@Composable
fun PosScreen(role: String, onOpenHistory: () -> Unit, vm: PosViewModel = viewModel()) {
    val message by vm.message.collectAsStateWithLifecycle()
    val loading by vm.catalogLoading.collectAsStateWithLifecycle()
    val services by vm.services.collectAsStateWithLifecycle()
    val products by vm.products.collectAsStateWithLifecycle()
    val groomers by vm.groomers.collectAsStateWithLifecycle()
    val methods by vm.methods.collectAsStateWithLifecycle()
    val query by vm.customerQuery.collectAsStateWithLifecycle()
    val results by vm.searchResults.collectAsStateWithLifecycle()
    val customer by vm.customer.collectAsStateWithLifecycle()
    val activePetId by vm.activePetId.collectAsStateWithLifecycle()
    val selectedGroomerId by vm.selectedGroomerId.collectAsStateWithLifecycle()
    val selectedVariants by vm.selectedVariants.collectAsStateWithLifecycle()
    val variantHint by vm.variantHint.collectAsStateWithLifecycle()
    val lines by vm.lines.collectAsStateWithLifecycle()
    val manualYuan by vm.manualYuan.collectAsStateWithLifecycle()
    val remark by vm.remark.collectAsStateWithLifecycle()
    val quote by vm.quote.collectAsStateWithLifecycle()
    val quoteError by vm.quoteError.collectAsStateWithLifecycle()
    val payments by vm.payments.collectAsStateWithLifecycle()
    val submitting by vm.submitting.collectAsStateWithLifecycle()
    val lastOrder by vm.lastOrder.collectAsStateWithLifecycle()
    val parkedList by vm.parkedList.collectAsStateWithLifecycle()
    val parkedOpen by vm.parkedOpen.collectAsStateWithLifecycle()
    val parkedLoading by vm.parkedLoading.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    var tab by remember { mutableStateOf("service") }
    var methodPickerFor by remember { mutableStateOf<Int?>(null) }
    val scan = rememberScanner { code -> vm.scanBarcode(code) }
    val scrollState = rememberScrollState()
    val scope = rememberCoroutineScope()
    fun nextOrder() {
        vm.startNextOrder()
        scope.launch { scrollState.animateScrollTo(0) }
    }

    LaunchedEffect(message) {
        val m = message
        if (m != null) {
            Toast.makeText(ctx, m, Toast.LENGTH_SHORT).show()
            vm.clearMessage()
        }
    }

    Column(Modifier.fillMaxSize().background(Bg)) {
        ScreenHeader("收银台", "会员折扣自动计算 · 支持整单优惠/抹零/组合支付/挂单") {
            if (role == "owner") {
                Box(Modifier.clip(RoundedCornerShape(10.dp)).background(Color.White.copy(alpha = 0.16f)).clickable { onOpenHistory() }.padding(horizontal = 9.dp, vertical = 6.dp)) {
                    Text("订单/退单", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.width(6.dp))
            }
            Box(Modifier.clip(RoundedCornerShape(10.dp)).background(Color.White.copy(alpha = 0.16f)).clickable { vm.park() }.padding(horizontal = 9.dp, vertical = 6.dp)) {
                Text("挂单", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.width(6.dp))
            Box(Modifier.clip(RoundedCornerShape(10.dp)).background(Color.White).clickable { vm.openParked() }.padding(horizontal = 9.dp, vertical = 6.dp)) {
                Text("取单", color = TealDeep, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
        }

        Column(
            Modifier.fillMaxSize().verticalScroll(scrollState).padding(horizontal = 16.dp).padding(top = 12.dp, bottom = 30.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // 客户
            FormCard {
                FieldLabel("客户")
                val c = customer
                if (c == null) {
                    OutlinedTextField(
                        value = query,
                        onValueChange = { vm.searchCustomers(it) },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        placeholder = { Text("输入姓名或手机号搜索客户", fontSize = 13.sp) },
                        shape = RoundedCornerShape(12.dp),
                    )
                    results.take(6).forEach { cust ->
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable { vm.pickCustomer(cust) }.padding(horizontal = 8.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(cust.name, color = Ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                Text(cust.phone + " · " + cust.pets.joinToString("、") { it.name }.ifBlank { "无宠物" }, color = Muted, fontSize = 12.sp)
                            }
                            Text("选择", color = TealDeep, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                } else {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("${c.name} · ${c.phone}", color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                            Text("积分与会员卡按消费当日自动计算", color = Muted, fontSize = 11.5.sp)
                        }
                        SecondaryButton("更换", { vm.resetCustomer() })
                    }
                    if (c.pets.isEmpty()) {
                        InfoNotice("该客户还没有宠物档案，无法添加洗护服务；可先开商品或到客户档案添加宠物。", tone = "warn")
                    } else {
                        FieldLabel("本单服务宠物（点选后按种类/体重匹配规格）")
                        val labels = c.pets.map { "${it.name} · ${it.desc}" }
                        val selLabel = c.pets.firstOrNull { it.id == activePetId }?.let { "${it.name} · ${it.desc}" } ?: ""
                        ChoiceRow(labels, selLabel, onSelect = { label ->
                            c.pets.firstOrNull { "${it.name} · ${it.desc}" == label }?.let { vm.togglePet(it) }
                        })
                    }
                    if (!variantHint.isNullOrBlank()) InfoNotice(variantHint ?: "", tone = "warn")
                    FieldLabel("指派美容师")
                    val noAssign = "不指定"
                    val gNames = listOf(noAssign) + groomers.map { it.name }
                    val gSel = groomers.firstOrNull { it.id == selectedGroomerId }?.name ?: noAssign
                    ChoiceRow(gNames, gSel, onSelect = { name ->
                        if (name == noAssign) vm.pickGroomer(null) else groomers.firstOrNull { it.name == name }?.let { vm.pickGroomer(it.id) }
                    })
                }
            }

            if (loading && services.isEmpty()) {
                LoadingBox()
            } else {
                // 项目
                FormCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        listOf("service" to "服务", "product" to "商品").forEach { (key, label) ->
                            val active = tab == key
                            Box(
                                Modifier.clip(RoundedCornerShape(10.dp)).background(if (active) Teal else Color(0xFFF1F5F3))
                                    .clickable { tab = key }.padding(horizontal = 14.dp, vertical = 7.dp),
                            ) {
                                Text(label, color = if (active) Color.White else Ink2, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                            }
                            Spacer(Modifier.width(8.dp))
                        }
                        Spacer(Modifier.weight(1f))
                        if (tab == "product") {
                            ScanActionButton("扫码添加", { scan() })
                        }
                    }

                    if (tab == "service") {
                        val pet = customer?.pets?.firstOrNull { it.id == activePetId }
                        if (pet == null) {
                            Text("请先选择客户并点选服务宠物，再添加服务项目。", color = Muted, fontSize = 12.5.sp)
                        }
                        services.forEach { svc ->
                            val variants = vm.sortedVariants(svc)
                            val chosen = selectedVariants[svc.id]
                            val vLabels = variants.map { "${it.name} · ${Format.yuan(it.priceCents)}" }
                            val vSel = variants.firstOrNull { it.id == chosen }?.let { "${it.name} · ${Format.yuan(it.priceCents)}" } ?: ""
                            Column(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0xFFF7F9F8)).padding(10.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(svc.name, color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                    SecondaryButton(
                                        "添加",
                                        { vm.addService(svc) },
                                        enabled = pet != null && selectedGroomerId != null && chosen != null,
                                    )
                                }
                                if (variants.isNotEmpty()) {
                                    ChoiceRow(vLabels, vSel, onSelect = { label ->
                                        variants.firstOrNull { "${it.name} · ${Format.yuan(it.priceCents)}" == label }?.let { vm.pickVariant(svc.id, it.id) }
                                    })
                                }
                                variants.firstOrNull { it.id == chosen }?.let { v ->
                                    val match = vm.variantMatchesPet(v)
                                    val spec = v.specLabel
                                    if (spec.isNotBlank() || match == false) {
                                        Text(
                                            listOf(
                                                if (spec.isNotBlank()) "规格要求：$spec" else "",
                                                when (match) {
                                                    true -> "匹配当前宠物"
                                                    false -> "与当前宠物种类/体重不匹配，请确认"
                                                    null -> ""
                                                },
                                            ).filter { it.isNotBlank() }.joinToString(" · "),
                                            color = if (match == false) WarnInk else Muted,
                                            fontSize = 11.5.sp,
                                        )
                                    }
                                }
                            }
                        }
                    } else {
                        products.forEach { sku ->
                            Row(
                                Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0xFFF7F9F8)).padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text("${sku.productName} · ${sku.spec}", color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                                    Text(
                                        "${Format.yuan(sku.priceCents)} / ${sku.unit} · 库存 ${sku.stock}" + if (sku.barcode.isNotBlank()) " · 条码 ${sku.barcode}" else "",
                                        color = if (sku.stock <= 0) Danger else Muted,
                                        fontSize = 11.5.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                SecondaryButton("加入", { vm.addProduct(sku) }, enabled = customer != null)
                            }
                        }
                    }
                }

                // 已选项目
                if (lines.isNotEmpty()) {
                    FormCard {
                        Text("已选项目（${lines.size}）", color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        lines.forEach { l ->
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text("${l.name}${if (l.spec.isNotBlank()) " · ${l.spec}" else ""}", color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                                    Text(
                                        Format.yuan(l.priceCents) + if (l.itemType == "service") " · 宠物 ${l.petName}" else " × ${l.qty}",
                                        color = Muted,
                                        fontSize = 11.5.sp,
                                    )
                                }
                                if (l.itemType == "product") {
                                    QtyStepper(l.qty, { vm.changeQty(l.uid, -1) }, { vm.changeQty(l.uid, 1) })
                                    Spacer(Modifier.width(4.dp))
                                }
                                Text(
                                    "移除",
                                    color = Danger,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.clickable { vm.removeLine(l.uid) }.padding(6.dp),
                                )
                            }
                        }
                    }
                }

                // 优惠与结算
                FormCard {
                    Text("优惠与结算", color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                    if (quoteError.isNotBlank()) InfoNotice(quoteError, tone = "warn")
                    val q = quote
                    if (q != null) {
                        SumRow("原价合计", Format.yuan(q.subtotalCents))
                        if (q.memberDiscountCents > 0) SumRow("会员优惠", "-${Format.yuan(q.memberDiscountCents)}", OkInk)
                        if (q.manualDiscountCents > 0) SumRow("手动优惠 / 抹零", "-${Format.yuan(q.manualDiscountCents)}", OkInk)
                        Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text("应收", color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            Text(Format.yuan(q.totalCents), color = WarnInk, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        }
                        Text("预计获得积分 +${q.pointsEarned}", color = Muted, fontSize = 11.5.sp)
                    } else if (customer != null && lines.isNotEmpty() && quoteError.isBlank()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            CircularProgressIndicator(Modifier.size(14.dp), color = Teal, strokeWidth = 2.dp)
                            Spacer(Modifier.width(6.dp))
                            Text("正在计算价格…", color = Muted, fontSize = 12.5.sp)
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = manualYuan,
                            onValueChange = { vm.setManualYuan(it) },
                            modifier = Modifier.weight(1f),
                            singleLine = true,
                            label = { Text("手动优惠 / 抹零（元）", fontSize = 11.5.sp) },
                            placeholder = { Text("如 5 或 0.5", fontSize = 12.5.sp) },
                            shape = RoundedCornerShape(11.dp),
                        )
                        SecondaryButton("抹零", { vm.roundOff() }, enabled = q != null)
                    }
                    OutlinedTextField(
                        value = remark,
                        onValueChange = { vm.setRemark(it) },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        placeholder = { Text("订单备注（选填）", fontSize = 12.5.sp) },
                        shape = RoundedCornerShape(11.dp),
                    )

                    val total = q?.totalCents ?: 0
                    if (q != null && total > 0) {
                        Text("收款方式（可分多种方式组合收款）", color = Ink2, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        payments.forEachIndexed { i, p ->
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Box(
                                    Modifier.clip(RoundedCornerShape(10.dp)).background(TealSoft).clickable { methodPickerFor = i }.padding(horizontal = 10.dp, vertical = 9.dp),
                                ) { Text(p.method, color = TealDeep, fontSize = 13.sp, fontWeight = FontWeight.Bold) }
                                OutlinedTextField(
                                    value = p.amountYuan,
                                    onValueChange = { vm.setPaymentAmount(i, it) },
                                    modifier = Modifier.weight(1f),
                                    singleLine = true,
                                    label = { Text("金额（元）", fontSize = 11.sp) },
                                    shape = RoundedCornerShape(11.dp),
                                )
                                if (payments.size > 1) {
                                    Text("删除", color = Danger, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.clickable { vm.removePaymentRow(i) }.padding(4.dp))
                                }
                            }
                        }
                        val paid = payments.sumOf { it.amountYuan.trim().toDoubleOrNull()?.let { d -> Math.round(d * 100).toInt() } ?: 0 }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                if (paid == total) "已配平 ${Format.yuan(paid)}" else "已录入 ${Format.yuan(paid)}，还差 ${Format.yuan(total - paid)}",
                                color = if (paid == total) OkInk else WarnInk,
                                fontSize = 12.sp,
                                modifier = Modifier.weight(1f),
                            )
                            if (payments.isNotEmpty()) SecondaryButton("添加收款方式", { vm.addPaymentRow() })
                        }
                    } else if (q != null) {
                        Text("本单实收为 0 元，无需收款。", color = Muted, fontSize = 12.5.sp)
                    }
                }

                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SecondaryButton("清空", { vm.clearOrder() }, Modifier.weight(1f), enabled = !submitting && (lines.isNotEmpty() || customer != null))
                    PrimaryButton(
                        if (submitting) "正在开单…" else "收款并开单" + if (quote != null && quote!!.totalCents > 0) " ${Format.yuan(quote!!.totalCents)}" else "",
                        { vm.submit() },
                        Modifier.weight(1.6f),
                        enabled = vm.canSubmit(),
                        busy = submitting,
                    )
                }
            }
        }
    }

    methodPickerFor?.let { idx ->
        AlertDialog(
            onDismissRequest = { methodPickerFor = null },
            containerColor = Color.White,
            title = { Text("选择收款方式", fontWeight = FontWeight.Bold, fontSize = 16.sp) },
            text = {
                Column(
                    Modifier.height(240.dp).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    methods.forEach { m ->
                        SecondaryButton(
                            m,
                            {
                                vm.setPaymentMethod(idx, m)
                                methodPickerFor = null
                            },
                            Modifier.fillMaxWidth(),
                        )
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { methodPickerFor = null }) { Text("关闭", color = Ink2) } },
        )
    }

    if (parkedOpen) {
        AlertDialog(
            onDismissRequest = { vm.closeParked() },
            containerColor = Color.White,
            title = { Text("取单 / 挂起订单", fontWeight = FontWeight.Bold, fontSize = 16.sp) },
            text = {
                Column(Modifier.height(280.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    when {
                        parkedLoading -> Text("加载中…", color = Muted, fontSize = 13.sp)
                        parkedList.isEmpty() -> Text("暂时没有挂起的订单", color = Muted, fontSize = 13.sp)
                        else -> parkedList.forEach { p ->
                            val payload = p.obj("payload")
                            val items = payload?.arr("lines")?.mapNotNull { it.asObj() }?.joinToString("、") { it.str("name") + "·" + it.str("spec") } ?: ""
                            Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(11.dp)).background(Color(0xFFF7F9F8)).padding(9.dp)) {
                                Text(p.str("label", "未命名挂单"), color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                                Text("${p.str("creator_name", "—")} · ${Format.shortDateTime(p.str("created_at"))} · ${items.ifBlank { "无项目" }}", color = Muted, fontSize = 11.5.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                Spacer(Modifier.height(6.dp))
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    PrimaryButton("取单", { vm.restoreParked(p) }, Modifier.weight(1f))
                                    SecondaryButton("删除", { vm.deleteParked(p) }, Modifier.weight(1f), danger = true)
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { vm.closeParked() }) { Text("关闭", color = Ink2) } },
        )
    }

    lastOrder?.let { done ->
        AlertDialog(
            onDismissRequest = { nextOrder() },
            containerColor = Color.White,
            title = { Text("开单成功", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(Format.yuan(done.totalCents), color = Ink, fontSize = 26.sp, fontWeight = FontWeight.Bold)
                    Text("订单号 ${done.orderNo} · 获得 ${done.pointsEarned} 积分", color = Muted, fontSize = 13.sp)
                    Text("如需打印小票，请在电脑端「订单记录」中补打。", color = Muted, fontSize = 12.sp)
                }
            },
            confirmButton = {
                TextButton(onClick = { nextOrder() }) { Text("开始下一单", color = TealDeep, fontWeight = FontWeight.Bold) }
            },
        )
    }
}

@Composable
private fun SumRow(label: String, value: String, color: Color = Ink2) {
    Row(Modifier.fillMaxWidth().padding(vertical = 1.dp)) {
        Text(label, color = Ink2, fontSize = 13.sp, modifier = Modifier.weight(1f))
        Text(value, color = color, fontSize = 13.sp, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun QtyStepper(qty: Int, onMinus: () -> Unit, onPlus: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(Modifier.size(30.dp).clip(RoundedCornerShape(8.dp)).background(Color.White).border(1.dp, CardBorder, RoundedCornerShape(8.dp)).clickable { onMinus() }, contentAlignment = Alignment.Center) {
            Text("−", color = Ink2, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        }
        Text(qty.toString(), color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        Box(Modifier.size(30.dp).clip(RoundedCornerShape(8.dp)).background(Color.White).border(1.dp, CardBorder, RoundedCornerShape(8.dp)).clickable { onPlus() }, contentAlignment = Alignment.Center) {
            Text("+", color = Ink2, fontSize = 16.sp, fontWeight = FontWeight.Bold)
        }
    }
}
