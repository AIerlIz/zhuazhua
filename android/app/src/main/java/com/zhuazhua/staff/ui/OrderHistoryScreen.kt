package com.zhuazhua.staff.ui

import android.app.Application
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.Net
import com.zhuazhua.staff.data.arr
import com.zhuazhua.staff.data.asItemList
import com.zhuazhua.staff.data.asObj
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.objList
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.data.strOrNull
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.Danger
import com.zhuazhua.staff.ui.theme.DangerInk
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.Teal
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.ui.theme.TealSoft
import com.zhuazhua.staff.util.Format
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class OrderHistoryViewModel(app: Application) : AndroidViewModel(app) {
    val orders = MutableStateFlow<List<JsonObject>>(emptyList())
    val loading = MutableStateFlow(false)
    val error = MutableStateFlow<String?>(null)
    val detail = MutableStateFlow<JsonObject?>(null)
    val detailLoading = MutableStateFlow(false)
    val busy = MutableStateFlow(false)
    val message = MutableStateFlow<String?>(null)

    init { load() }

    fun load() {
        loading.value = true
        error.value = null
        viewModelScope.launch {
            try {
                orders.value = Net.get("/api/orders?page_size=50").asItemList()
            } catch (e: Exception) {
                error.value = (e as? ApiException)?.message ?: "订单加载失败"
            } finally {
                loading.value = false
            }
        }
    }

    fun openDetail(id: Int) {
        detailLoading.value = true
        viewModelScope.launch {
            try {
                detail.value = Net.getObj("/api/orders/$id")
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "订单详情加载失败"
            } finally {
                detailLoading.value = false
            }
        }
    }

    fun closeDetail() { detail.value = null }

    fun refund(id: Int, reason: String) {
        if (busy.value) return
        busy.value = true
        viewModelScope.launch {
            try {
                Net.post("/api/orders/$id/refund", buildJsonObject { put("reason", reason.trim().ifBlank { "门店退单" }) })
                message.value = "退单成功，库存与积分已按规则冲回"
                detail.value = null
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "退单失败"
            } finally {
                busy.value = false
            }
        }
    }

    fun clearMessage() { message.value = null }
}

private fun orderStatusLabel(s: String): String = when (s) {
    "paid" -> "已完成"
    "refunded" -> "已退单"
    "cancelled" -> "已取消"
    else -> s
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OrderHistoryScreen(isOwner: Boolean, onBack: () -> Unit, vm: OrderHistoryViewModel = viewModel()) {
    val orders by vm.orders.collectAsStateWithLifecycle()
    val loading by vm.loading.collectAsStateWithLifecycle()
    val error by vm.error.collectAsStateWithLifecycle()
    val detail by vm.detail.collectAsStateWithLifecycle()
    val detailLoading by vm.detailLoading.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    var refundOpen by remember { mutableStateOf(false) }

    LaunchedEffect(message) {
        val m = message
        if (m != null) {
            Toast.makeText(ctx, m, Toast.LENGTH_SHORT).show()
            vm.clearMessage()
        }
    }

    Column(Modifier.fillMaxSize().background(Bg)) {
        ScreenHeader("订单记录", if (isOwner) "查看订单与退单（仅老板可退单）" else "查看订单记录与补打小票指引", onBack = onBack)
        if (loading && orders.isEmpty()) {
            LoadingBox(Modifier.padding(top = 30.dp))
        } else if (error != null && orders.isEmpty()) {
            Column(Modifier.padding(16.dp)) { ErrorBanner(error ?: "", onRetry = { vm.load() }) }
        } else if (orders.isEmpty()) {
            EmptyState("暂无订单", "在收银台开单后会显示在这里")
        } else {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                items(orders, key = { it.int("id") }) { o ->
                    ZzCard(Modifier.fillMaxWidth(), onClick = { vm.openDetail(o.int("id")) }) {
                        Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(o.str("order_no"), color = Ink, fontSize = 14.5.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                MiniTag(
                                    orderStatusLabel(o.str("status")),
                                    if (o.str("status") == "paid") TealSoft else Color(0xFFEDF1EF),
                                    if (o.str("status") == "paid") TealDeep else Ink2,
                                )
                            }
                            Text("${o.str("customer_name")} · ${Format.shortDateTime(o.str("created_at"))} · ${o.str("cashier_name", "—")}", color = Muted, fontSize = 12.sp)
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(o.str("items_summary", "—"), color = Ink2, fontSize = 12.5.sp, modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
                                Spacer(Modifier.width(8.dp))
                                Text(Format.yuan(o.int("total_cents")), color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }
    }

    detail?.let { d ->
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        val canRefund = isOwner && d.str("status") == "paid"
        ModalBottomSheet(onDismissRequest = { vm.closeDetail() }, sheetState = sheetState, containerColor = Bg) {
            Column(
                Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp).padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("订单 ${d.str("order_no")}", color = Ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                        Text("${d.str("customer_name")} · ${d.str("customer_phone")} · ${Format.shortDateTime(d.str("created_at"))}", color = Muted, fontSize = 12.5.sp)
                    }
                    MiniTag(orderStatusLabel(d.str("status")))
                }
                if (detailLoading) LoadingBox()
                FormCard {
                    d.objList("items").forEach { it ->
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text("${it.str("name")}${if (it.str("spec").isNotBlank()) " · ${it.str("spec")}" else ""}", color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                                Text("× ${it.int("qty", 1)}" + if (it.str("pet_name").isNotBlank()) " · 宠物 ${it.str("pet_name")}" else "", color = Muted, fontSize = 11.5.sp)
                            }
                            Text(Format.yuan(it.int("net_amount_cents", it.int("unit_price_cents") * it.int("qty", 1))), color = Ink, fontSize = 13.sp)
                        }
                    }
                    DividerLine()
                    Row(Modifier.fillMaxWidth()) {
                        Text("订单合计", color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        Text(Format.yuan(d.int("total_cents")), color = Ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    }
                    if (d.int("member_discount_total_cents") > 0) Text("其中会员优惠 ${Format.yuan(d.int("member_discount_total_cents"))}", color = Muted, fontSize = 12.sp)
                    if (d.int("manual_discount_cents") > 0) Text("其中手动优惠/抹零 ${Format.yuan(d.int("manual_discount_cents"))}", color = Muted, fontSize = 12.sp)
                    d.objList("payments").forEach { p ->
                        Text("收款：${p.str("method_name")} ${Format.yuan(p.int("amount_cents"))}", color = Ink2, fontSize = 12.5.sp)
                    }
                    if (d.str("refund_reason").isNotBlank()) Text("退单原因：${d.str("refund_reason")}", color = DangerInk, fontSize = 12.5.sp)
                    if (d.str("remark").isNotBlank()) Text("备注：${d.str("remark")}", color = Muted, fontSize = 12.5.sp)
                }
                if (d.str("status") == "paid") {
                    InfoNotice("补打小票请在电脑端「订单记录」中操作；App 不连接小票打印机。")
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SecondaryButton("关闭", { vm.closeDetail() }, Modifier.weight(1f))
                    if (canRefund) {
                        SecondaryButton("退单", { refundOpen = true }, Modifier.weight(1f), enabled = !busy, danger = true)
                    }
                }
            }
        }
    }

    if (refundOpen && detail != null) {
        val d = detail!!
        var reason by remember(d.int("id")) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { if (!busy) refundOpen = false },
            containerColor = Color.White,
            title = { Text("确认退单", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
            text = {
                Column {
                    Text("确认对订单 ${d.str("order_no")}（${Format.yuan(d.int("total_cents"))}）退单？商品退回库存、积分按规则冲回，操作不可撤销。", color = Ink2, fontSize = 13.sp)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = reason,
                        onValueChange = { reason = it },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        placeholder = { Text("退单原因（选填）", fontSize = 13.sp) },
                        shape = RoundedCornerShape(12.dp),
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { refundOpen = false; vm.refund(d.int("id"), reason) }, enabled = !busy) {
                    Text("确认退单", color = Danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = { TextButton(onClick = { refundOpen = false }, enabled = !busy) { Text("取消", color = Ink2) } },
        )
    }
}
