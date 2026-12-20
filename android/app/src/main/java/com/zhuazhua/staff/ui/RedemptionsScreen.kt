package com.zhuazhua.staff.ui

import android.app.Application
import android.widget.Toast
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
import androidx.compose.foundation.text.KeyboardOptions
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
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.Net
import com.zhuazhua.staff.data.asItemList
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.Danger
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.util.Format
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class RedemptionsViewModel(app: Application) : AndroidViewModel(app) {
    val items = MutableStateFlow<List<JsonObject>>(emptyList())
    val loading = MutableStateFlow(false)
    val busy = MutableStateFlow(false)
    val message = MutableStateFlow<String?>(null)

    init { load() }

    fun load() {
        loading.value = true
        viewModelScope.launch {
            try {
                items.value = Net.get("/api/redemptions?status=pending").asItemList()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "待核销列表加载失败"
            } finally {
                loading.value = false
            }
        }
    }

    fun verify(rawCode: String) {
        val code = rawCode.trim().uppercase()
        if (code.isBlank()) { message.value = "请输入或扫描核销码"; return }
        if (busy.value) return
        busy.value = true
        viewModelScope.launch {
            try {
                val r = Net.postObj("/api/redemptions/verify", buildJsonObject { put("code", code) })
                message.value = "核销成功：${r.str("customer_name")} 的「${r.str("reward_name")}」"
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "核销失败"
            } finally {
                busy.value = false
            }
        }
    }

    fun cancel(id: Int, reason: String) {
        if (busy.value) return
        busy.value = true
        viewModelScope.launch {
            try {
                Net.post("/api/redemptions/$id/cancel", buildJsonObject { put("reason", reason.trim().ifBlank { "门店取消" }) })
                message.value = "已取消兑换，积分与库存已退回客户"
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "取消失败"
            } finally {
                busy.value = false
            }
        }
    }

    fun clearMessage() { message.value = null }
}

@Composable
fun RedemptionsScreen(onBack: () -> Unit, vm: RedemptionsViewModel = viewModel()) {
    val items by vm.items.collectAsStateWithLifecycle()
    val loading by vm.loading.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    var code by remember { mutableStateOf("") }
    var cancelTarget by remember { mutableStateOf<JsonObject?>(null) }
    val scan = rememberScanner { text -> code = text.uppercase(); vm.verify(text) }

    LaunchedEffect(message) {
        val m = message
        if (m != null) {
            Toast.makeText(ctx, m, Toast.LENGTH_SHORT).show()
            vm.clearMessage()
        }
    }

    Column(Modifier.fillMaxSize().background(Bg)) {
        ScreenHeader("积分兑换核销", "扫描客户核销二维码，或手动输入核销码", onBack = onBack)
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            FormCard {
                PrimaryButton("扫码核销", { scan() }, Modifier.fillMaxWidth(), enabled = !busy, busy = busy)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = code,
                        onValueChange = { code = it.uppercase() },
                        modifier = Modifier.weight(1f),
                        singleLine = true,
                        placeholder = { Text("输入核销码", fontSize = 13.sp) },
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters),
                        shape = RoundedCornerShape(12.dp),
                    )
                    PrimaryButton("核销", { vm.verify(code) }, enabled = code.isNotBlank() && !busy)
                }
                Text("核销后扣减的积分与库存不会退回；取消待核销兑换会退回积分并恢复礼品库存。", color = Muted, fontSize = 11.5.sp)
            }

            Text("待核销（${items.size}）", color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            if (loading && items.isEmpty()) {
                LoadingBox()
            } else if (items.isEmpty()) {
                EmptyState("暂无待核销的兑换", "客户在 App 用积分兑换后会生成核销码")
            } else {
                items.forEach { r ->
                    val expired = r.str("state") == "expired" || r.str("state") == "expired"
                    ZzCard(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("核销码 ${r.str("code")}", color = TealDeep, fontSize = 17.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                MiniTag(if (expired) "已过期" else "待核销")
                            }
                            Text("礼品：${r.str("reward_name")} · ${r.int("points_cost")} 积分", color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                            Text("客户：${r.str("customer_name")} ${r.str("customer_phone")}", color = Ink2, fontSize = 12.5.sp)
                            Text("有效期至 ${Format.shortDateTime(r.str("expires_at"))}", color = if (expired) Danger else Muted, fontSize = 12.sp)
                            Spacer(Modifier.height(4.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                PrimaryButton("立即核销", { vm.verify(r.str("code")) }, Modifier.weight(1f), enabled = !busy && !expired)
                                SecondaryButton("取消兑换", { cancelTarget = r }, Modifier.weight(1f), enabled = !busy && !expired, danger = true)
                            }
                        }
                    }
                }
            }
        }
    }

    cancelTarget?.let { r ->
        var reason by remember(r.int("id")) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { if (!busy) cancelTarget = null },
            containerColor = Color.White,
            title = { Text("取消兑换", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
            text = {
                Column {
                    Text("确认取消 ${r.str("customer_name")} 的「${r.str("reward_name")}」兑换？${r.int("points_cost")} 积分将退回客户。", color = Ink2, fontSize = 13.sp)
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
                TextButton(onClick = { vm.cancel(r.int("id"), reason); cancelTarget = null }, enabled = !busy) {
                    Text("确认取消兑换", color = Danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = { TextButton(onClick = { cancelTarget = null }, enabled = !busy) { Text("再想想", color = Ink2) } },
        )
    }
}
