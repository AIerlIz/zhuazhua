package com.zhuazhua.staff.ui

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.Danger
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.Teal
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.ui.theme.WarnInk
import com.zhuazhua.staff.util.Format

private val invModes = listOf("query", "stock_in", "stocktake", "stock_out")
private val invModeLabels = listOf("查库存价格", "扫码入库", "扫码盘点", "扫码报损出库")

@Composable
fun InventoryScreen(onBack: () -> Unit, vm: InventoryViewModel = viewModel()) {
    val message by vm.message.collectAsStateWithLifecycle()
    val loading by vm.loading.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val items by vm.items.collectAsStateWithLifecycle()
    val lowCount by vm.lowStockCount.collectAsStateWithLifecycle()
    val expiring by vm.expiringCount.collectAsStateWithLifecycle()
    val mode by vm.mode.collectAsStateWithLifecycle()
    val op by vm.op.collectAsStateWithLifecycle()
    val skuMenu by vm.skuMenu.collectAsStateWithLifecycle()
    val newBarcode by vm.newProductBarcode.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    var keyword by remember { mutableStateOf("") }
    var manualCode by remember { mutableStateOf("") }
    val scan = rememberScanner { code -> vm.handleScan(code) }

    LaunchedEffect(message) {
        val m = message
        if (m != null) {
            Toast.makeText(ctx, m, Toast.LENGTH_SHORT).show()
            vm.clearMessage()
        }
    }

    val filtered = if (keyword.isBlank()) items else items.filter {
        it.productName.contains(keyword, true) || it.spec.contains(keyword, true) || it.barcode.contains(keyword.trim(), true)
    }

    Column(Modifier.fillMaxSize().background(Bg)) {
        ScreenHeader("商品与库存", "扫码入库 / 盘点 / 报损出库 / 查库存价格", onBack = onBack)
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            ChoiceRow(invModeLabels, invModeLabels[invModes.indexOf(mode).coerceAtLeast(0)]) { label ->
                val idx = invModeLabels.indexOf(label)
                if (idx >= 0) vm.setMode(invModes[idx])
            }
            PrimaryButton("扫描条码（当前：${invModeLabels[invModes.indexOf(mode).coerceAtLeast(0)]}）", { scan() }, Modifier.fillMaxWidth())
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = manualCode,
                    onValueChange = { manualCode = it.trim() },
                    modifier = Modifier.weight(1f),
                    singleLine = true,
                    placeholder = { Text("无相机时手动输入条码", fontSize = 12.5.sp) },
                    shape = RoundedCornerShape(12.dp),
                )
                SecondaryButton("确认", {
                    val code = manualCode.trim()
                    if (code.isNotEmpty()) {
                        manualCode = ""
                        vm.handleScan(code)
                    }
                })
            }
            if (lowCount > 0 || expiring > 0) {
                InfoNotice("库存提醒：低库存 SKU $lowCount 个 · 临期/过期批次 $expiring 个", tone = "warn")
            }
            OutlinedTextField(
                value = keyword,
                onValueChange = { keyword = it },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                placeholder = { Text("搜索商品名称 / 规格 / 条码", fontSize = 13.sp) },
                shape = RoundedCornerShape(12.dp),
            )
            if (loading) Text("正在加载库存…", color = Muted, fontSize = 12.sp)
        }
        if (!loading && filtered.isEmpty()) {
            EmptyState("没有匹配的商品", "未建档条码可在「扫码入库」时现场新建商品和 SKU")
        } else {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(filtered, key = { it.id }) { sku ->
                    ZzCard(Modifier.fillMaxWidth(), onClick = { vm.skuMenu.value = sku }) {
                        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("${sku.productName} · ${sku.spec}", color = Ink, fontSize = 14.5.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                MiniTag(if (sku.stock <= 0) "缺货" else "库存 ${sku.stock}", if (sku.stock <= 0) androidx.compose.ui.graphics.Color(0xFFFDE8E8) else androidx.compose.ui.graphics.Color(0xFFE7F3EE), if (sku.stock <= 0) Danger else TealDeep)
                            }
                            Text("售价 ${Format.yuan(sku.priceCents)} / ${sku.unit} · 条码 ${sku.barcode.ifBlank { "未建档" }}", color = Ink2, fontSize = 12.5.sp)
                            Text("点击选择操作：查库存价格 / 入库 / 盘点 / 报损出库", color = Muted, fontSize = 11.5.sp)
                        }
                    }
                }
            }
        }
    }

    skuMenu?.let { sku ->
        AlertDialog(
            onDismissRequest = { vm.closeSkuMenu() },
            containerColor = Color.White,
            title = { Text("${sku.productName} · ${sku.spec}", fontWeight = FontWeight.Bold, fontSize = 16.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    Text("当前库存 ${sku.stock} ${sku.unit} · 售价 ${Format.yuan(sku.priceCents)}", color = Ink2, fontSize = 13.sp)
                    invModeLabels.forEachIndexed { i, label ->
                        SecondaryButton(label, { vm.pickSkuAction(sku, invModes[i]) }, Modifier.fillMaxWidth())
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { vm.closeSkuMenu() }) { Text("关闭", color = Ink2) } },
        )
    }

    op?.let { cur ->
        val sku = cur.sku
        when (cur.action) {
            "query" -> if (sku != null) {
                AlertDialog(
                    onDismissRequest = { vm.closeOp() },
                    containerColor = Color.White,
                    title = { Text("库存与价格查询", fontWeight = FontWeight.Bold, fontSize = 16.sp) },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("${sku.productName} · ${sku.spec}", color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                            Text("条码：${sku.barcode}", color = Ink2, fontSize = 13.sp)
                            Text("售价：${Format.yuan(sku.priceCents)} / ${sku.unit}", color = Ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                            Text("当前库存：${sku.stock} ${sku.unit}", color = if (sku.stock <= 0) Danger else TealDeep, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                            Text("仅查询，不会生成订单或改动库存。", color = Muted, fontSize = 11.5.sp)
                        }
                    },
                    confirmButton = { TextButton(onClick = { vm.closeOp() }) { Text("关闭", color = TealDeep, fontWeight = FontWeight.Bold) } },
                )
            }
            "stock_in" -> if (sku != null) {
                var qty by remember(sku.id) { mutableStateOf("") }
                var cost by remember(sku.id) { mutableStateOf("") }
                var expiry by remember(sku.id) { mutableStateOf("") }
                var note by remember(sku.id) { mutableStateOf("") }
                AlertDialog(
                    onDismissRequest = { if (!busy) vm.closeOp() },
                    containerColor = Color.White,
                    title = { Text("扫码入库", fontWeight = FontWeight.Bold, fontSize = 16.sp) },
                    text = {
                        Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                            Text("${sku.productName} · ${sku.spec} · 现有 ${sku.stock} ${sku.unit}", color = Ink2, fontSize = 13.sp)
                            OutlinedTextField(value = qty, onValueChange = { qty = it.filter { c -> c.isDigit() } }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("入库数量（必填）", fontSize = 12.sp) }, shape = RoundedCornerShape(11.dp))
                            OutlinedTextField(value = cost, onValueChange = { cost = it.filter { c -> c.isDigit() || c == '.' } }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("进价（元，可留空）", fontSize = 12.sp) }, shape = RoundedCornerShape(11.dp))
                            OutlinedTextField(value = expiry, onValueChange = { expiry = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("到期日 YYYY-MM-DD（可留空）", fontSize = 12.sp) }, shape = RoundedCornerShape(11.dp))
                            OutlinedTextField(value = note, onValueChange = { note = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("备注（选填）", fontSize = 12.sp) }, shape = RoundedCornerShape(11.dp))
                        }
                    },
                    confirmButton = { TextButton(onClick = { vm.stockInExisting(sku, qty, cost, expiry, note) }, enabled = !busy) { Text("确认入库", color = TealDeep, fontWeight = FontWeight.Bold) } },
                    dismissButton = { TextButton(onClick = { vm.closeOp() }, enabled = !busy) { Text("取消", color = Ink2) } },
                )
            }
            "stocktake" -> if (sku != null) {
                var actual by remember(sku.id) { mutableStateOf(sku.stock.toString()) }
                var note by remember(sku.id) { mutableStateOf("") }
                AlertDialog(
                    onDismissRequest = { if (!busy) vm.closeOp() },
                    containerColor = Color.White,
                    title = { Text("扫码盘点", fontWeight = FontWeight.Bold, fontSize = 16.sp) },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                            Text("${sku.productName} · ${sku.spec} · 账面库存 ${sku.stock} ${sku.unit}", color = Ink2, fontSize = 13.sp)
                            OutlinedTextField(value = actual, onValueChange = { actual = it.filter { c -> c.isDigit() } }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("实盘数量", fontSize = 12.sp) }, shape = RoundedCornerShape(11.dp))
                            OutlinedTextField(value = note, onValueChange = { note = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("备注（选填）", fontSize = 12.sp) }, shape = RoundedCornerShape(11.dp))
                            Text("盘盈按最近一批成本入账，盘亏按效期优先扣减。", color = Muted, fontSize = 11.5.sp)
                        }
                    },
                    confirmButton = { TextButton(onClick = { vm.stocktake(sku, actual, note) }, enabled = !busy) { Text("确认盘点", color = TealDeep, fontWeight = FontWeight.Bold) } },
                    dismissButton = { TextButton(onClick = { vm.closeOp() }, enabled = !busy) { Text("取消", color = Ink2) } },
                )
            }
            "stock_out" -> if (sku != null) {
                var qty by remember(sku.id) { mutableStateOf("") }
                var note by remember(sku.id) { mutableStateOf("") }
                AlertDialog(
                    onDismissRequest = { if (!busy) vm.closeOp() },
                    containerColor = Color.White,
                    title = { Text("扫码报损 / 出库", fontWeight = FontWeight.Bold, fontSize = 16.sp) },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                            Text("${sku.productName} · ${sku.spec} · 现有 ${sku.stock} ${sku.unit}", color = Ink2, fontSize = 13.sp)
                            OutlinedTextField(value = qty, onValueChange = { qty = it.filter { c -> c.isDigit() } }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("出库数量（必填）", fontSize = 12.sp) }, shape = RoundedCornerShape(11.dp))
                            OutlinedTextField(value = note, onValueChange = { note = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("原因，如 破损报损 / 过期 / 领用（选填）", fontSize = 11.5.sp) }, shape = RoundedCornerShape(11.dp))
                        }
                    },
                    confirmButton = { TextButton(onClick = { vm.stockOut(sku, qty, note) }, enabled = !busy) { Text("确认出库", color = Danger, fontWeight = FontWeight.Bold) } },
                    dismissButton = { TextButton(onClick = { vm.closeOp() }, enabled = !busy) { Text("取消", color = Ink2) } },
                )
            }
        }
    }

    newBarcode?.let { bc ->
        var name by remember(bc) { mutableStateOf("") }
        var category by remember(bc) { mutableStateOf("") }
        var spec by remember(bc) { mutableStateOf("标准") }
        var unit by remember(bc) { mutableStateOf("件") }
        var price by remember(bc) { mutableStateOf("") }
        var qty by remember(bc) { mutableStateOf("") }
        var cost by remember(bc) { mutableStateOf("") }
        var expiry by remember(bc) { mutableStateOf("") }
        var note by remember(bc) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { if (!busy) vm.closeNewProduct() },
            containerColor = Color.White,
            title = { Text("条码未建档，现场新建并入库", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("条码：$bc（自动带入）", color = TealDeep, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    OutlinedTextField(value = name, onValueChange = { name = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("商品名称（必填）", fontSize = 12.sp) }, shape = RoundedCornerShape(11.dp))
                    OutlinedTextField(value = category, onValueChange = { category = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("分类（选填）", fontSize = 12.sp) }, shape = RoundedCornerShape(11.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedTextField(value = spec, onValueChange = { spec = it }, modifier = Modifier.weight(1f), singleLine = true, label = { Text("规格（必填）", fontSize = 11.5.sp) }, shape = RoundedCornerShape(11.dp))
                        OutlinedTextField(value = unit, onValueChange = { unit = it }, modifier = Modifier.weight(0.7f), singleLine = true, label = { Text("单位", fontSize = 11.5.sp) }, shape = RoundedCornerShape(11.dp))
                    }
                    OutlinedTextField(value = price, onValueChange = { price = it.filter { c -> c.isDigit() || c == '.' } }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("售价（元，必填）", fontSize = 12.sp) }, shape = RoundedCornerShape(11.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        OutlinedTextField(value = qty, onValueChange = { qty = it.filter { c -> c.isDigit() } }, modifier = Modifier.weight(1f), singleLine = true, label = { Text("入库数量（必填）", fontSize = 11.5.sp) }, shape = RoundedCornerShape(11.dp))
                        OutlinedTextField(value = cost, onValueChange = { cost = it.filter { c -> c.isDigit() || c == '.' } }, modifier = Modifier.weight(1f), singleLine = true, label = { Text("进价（元，选填）", fontSize = 11.5.sp) }, shape = RoundedCornerShape(11.dp))
                    }
                    OutlinedTextField(value = expiry, onValueChange = { expiry = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("到期日 YYYY-MM-DD（选填）", fontSize = 12.sp) }, shape = RoundedCornerShape(11.dp))
                    OutlinedTextField(value = note, onValueChange = { note = it }, modifier = Modifier.fillMaxWidth(), singleLine = true, label = { Text("备注（选填）", fontSize = 12.sp) }, shape = RoundedCornerShape(11.dp))
                }
            },
            confirmButton = { TextButton(onClick = { vm.stockInNew(bc, name, category, spec, unit, price, qty, cost, expiry, note) }, enabled = !busy) { Text("建档并入库", color = TealDeep, fontWeight = FontWeight.Bold) } },
            dismissButton = { TextButton(onClick = { vm.closeNewProduct() }, enabled = !busy) { Text("取消", color = Ink2) } },
        )
    }
}
