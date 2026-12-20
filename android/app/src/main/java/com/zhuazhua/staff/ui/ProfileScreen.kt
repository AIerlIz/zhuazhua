package com.zhuazhua.staff.ui

import android.widget.Toast
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zhuazhua.staff.data.Api
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.OkResponse
import com.zhuazhua.staff.data.PasswordBody
import com.zhuazhua.staff.data.PerfDay
import com.zhuazhua.staff.data.PerfStats
import com.zhuazhua.staff.data.Session
import com.zhuazhua.staff.data.postJson
import com.zhuazhua.staff.ui.theme.Apricot
import com.zhuazhua.staff.ui.theme.ApricotInk
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.CardBorder
import com.zhuazhua.staff.ui.theme.Danger
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.Teal
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.ui.theme.TealSoft
import com.zhuazhua.staff.util.Format
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProfileScreen(session: Session, appVm: AppViewModel, vm: ProfileViewModel = viewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()

    var showLogout by remember { mutableStateOf(false) }
    var showSwitch by remember { mutableStateOf(false) }
    var showPwd by remember { mutableStateOf(false) }

    val lifecycleOwner = LocalLifecycleOwner.current
    var firstResume by remember { mutableStateOf(true) }
    DisposableEffect(lifecycleOwner) {
        val obs = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                if (firstResume) firstResume = false else vm.load(vm.state.value.month)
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

    val user = session.user
    Column(Modifier.fillMaxSize().background(Bg)) {
        // ---- 头部 ----
        Box(
            Modifier
                .fillMaxWidth()
                .clip(HeaderShape)
                .background(headerBrush())
                // 渐变延伸到状态栏下方，文字让开状态栏（Android 15+ 强制全面屏/edge-to-edge）
                .statusBarsPadding()
                .padding(start = 18.dp, end = 18.dp, top = 16.dp, bottom = 18.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                ZzAvatar(user?.name ?: "员", bg = Apricot, fg = Color.White, size = 52.dp)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text(user?.name ?: "员工", color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(2.dp))
                    Text(
                        "${Format.roleLabel(user?.role)} · ${user?.username.orEmpty()}" +
                            if (user?.isGroomer == true && user.role != "groomer") " · 可接单" else "",
                        color = Color(0xFFB9D4CE),
                        fontSize = 12.5.sp,
                    )
                    if (!session.store?.name.isNullOrBlank()) {
                        Spacer(Modifier.height(1.dp))
                        Text(session.store?.name ?: "", color = Color(0xFF9CC0B8), fontSize = 11.5.sp)
                    }
                }
            }
        }

        // ---- 月份切换 ----
        val curMonth = Format.todayStr().substring(0, 7)
        Box(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp)) {
            IconButton(onClick = { vm.shiftMonth(-1) }, modifier = Modifier.align(Alignment.CenterStart)) {
                Icon(Icons.Default.KeyboardArrowLeft, contentDescription = "上个月", tint = Ink2, modifier = Modifier.size(26.dp))
            }
            Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(Format.monthLabel(state.month), color = Ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                if (state.month != curMonth) {
                    Text("回到本月", color = Teal, fontSize = 11.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.clickable { vm.currentMonth() }.padding(horizontal = 8.dp, vertical = 2.dp))
                } else {
                    Text("我的业绩", color = Muted, fontSize = 11.5.sp)
                }
            }
            IconButton(onClick = { vm.shiftMonth(1) }, modifier = Modifier.align(Alignment.CenterEnd)) {
                Icon(Icons.Default.KeyboardArrowRight, contentDescription = "下个月", tint = Ink2, modifier = Modifier.size(26.dp))
            }
        }

        PullToRefreshBox(
            isRefreshing = state.refreshing,
            onRefresh = { vm.load(state.month, refresh = true) },
            modifier = Modifier.fillMaxSize(),
        ) {
            val data = state.data
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                when {
                    state.loading && data == null -> item {
                        Box(Modifier.fillParentMaxWidth().height(200.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = Teal, strokeWidth = 3.dp, modifier = Modifier.size(32.dp))
                        }
                    }
                    state.error != null && data == null -> item {
                        ErrorBanner(state.error ?: "", onRetry = { vm.load(state.month) })
                    }
                    data == null -> item { EmptyState("暂无业绩数据", "下拉刷新试试") }
                    else -> {
                        if (state.error != null) {
                            item { ErrorBanner(state.error ?: "", onRetry = { vm.load(state.month) }) }
                        }
                        item { MonthCard(data.month, data.monthStats) }
                        item { TodayCard(data.date, data.today) }
                        item { SectionTitle("按日明细", Modifier.padding(top = 6.dp)) }
                        if (data.daily.isEmpty()) {
                            item {
                                ZzCard(Modifier.fillMaxWidth()) {
                                    Text("本月暂无业绩记录", color = Muted, fontSize = 13.5.sp, modifier = Modifier.padding(16.dp).fillMaxWidth(), textAlign = TextAlign.Center)
                                }
                            }
                        } else {
                            items(data.daily.sortedByDescending { it.date }, key = { it.date }) { d -> DailyRow(d) }
                        }
                    }
                }
                // 以下固定项始终渲染：业绩加载失败/无网络时也能切换服务器、修改密码或退出登录
                item { SectionTitle("账号与设置", Modifier.padding(top = 8.dp)) }
                item {
                    ZzCard(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(horizontal = 14.dp, vertical = 2.dp)) {
                            SettingRow("服务器", session.serverUrl, "切换") { showSwitch = true }
                            HorizontalDivider(color = CardBorder)
                            SettingRow("修改密码", "修改当前账号的登录密码", "修改") { showPwd = true }
                            HorizontalDivider(color = CardBorder)
                            SettingRow("版本", "爪爪宠物员工端 v1.2.0", null) {}
                        }
                    }
                }
                item {
                    Spacer(Modifier.height(4.dp))
                    OutlinedButton(
                        onClick = { showLogout = true },
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                        shape = RoundedCornerShape(15.dp),
                        border = BorderStroke(1.dp, Danger.copy(alpha = 0.45f)),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = Danger),
                    ) {
                        Text("退出登录", color = Danger, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    }
                }
                item {
                    Text(
                        "业绩数据与门店后台实时同步 · 提成以实际结账订单为准",
                        color = Muted,
                        fontSize = 11.5.sp,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth().padding(top = 2.dp),
                    )
                }
            }
        }
    }

    if (showLogout) {
        AlertDialog(
            onDismissRequest = { showLogout = false },
            containerColor = Color.White,
            title = { Text("退出登录", fontWeight = FontWeight.Bold) },
            text = { Text("确认退出当前员工账号？退出后需要重新输入账号密码登录。") },
            confirmButton = {
                TextButton(onClick = { showLogout = false; appVm.logout() }) {
                    Text("退出登录", color = Danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showLogout = false }) { Text("取消", color = Ink2) }
            },
        )
    }

    if (showSwitch) {
        var url by remember { mutableStateOf(session.serverUrl) }
        var err by remember { mutableStateOf<String?>(null) }
        AlertDialog(
            onDismissRequest = { showSwitch = false },
            containerColor = Color.White,
            title = { Text("切换服务器", fontWeight = FontWeight.Bold) },
            text = {
                Column {
                    Text("切换后将退出当前登录，需使用新服务器地址重新登录。", color = Ink2, fontSize = 13.sp)
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(
                        value = url,
                        onValueChange = { url = it; err = null },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        placeholder = { Text("https://zhuazhua.aierliz.top:8443", color = Color(0xFFA9B4B0), fontSize = 13.sp) },
                        shape = RoundedCornerShape(12.dp),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
                    )
                    if (err != null) {
                        Spacer(Modifier.height(6.dp))
                        Text(err ?: "", color = Danger, fontSize = 12.sp)
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { appVm.switchServer(url) { msg -> err = msg } }) {
                    Text("切换并退出", color = Teal, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showSwitch = false }) { Text("取消", color = Ink2) }
            },
        )
    }

    if (showPwd) {
        var oldPw by remember { mutableStateOf("") }
        var newPw by remember { mutableStateOf("") }
        var newPw2 by remember { mutableStateOf("") }
        var err by remember { mutableStateOf<String?>(null) }
        var busy by remember { mutableStateOf(false) }
        AlertDialog(
            onDismissRequest = { if (!busy) showPwd = false },
            containerColor = Color.White,
            title = { Text("修改密码", fontWeight = FontWeight.Bold) },
            text = {
                Column {
                    PasswordField("原密码", oldPw) { oldPw = it; err = null }
                    Spacer(Modifier.height(8.dp))
                    PasswordField("新密码（至少 6 位）", newPw) { newPw = it; err = null }
                    Spacer(Modifier.height(8.dp))
                    PasswordField("确认新密码", newPw2) { newPw2 = it; err = null }
                    if (err != null) {
                        Spacer(Modifier.height(6.dp))
                        Text(err ?: "", color = Danger, fontSize = 12.sp)
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = !busy,
                    onClick = {
                        err = null
                        when {
                            oldPw.isEmpty() -> err = "请输入原密码"
                            newPw.length < 6 -> err = "新密码至少 6 位"
                            newPw != newPw2 -> err = "两次输入的新密码不一致"
                            newPw == oldPw -> err = "新密码不能与原密码相同"
                            else -> {
                                busy = true
                                scope.launch {
                                    try {
                                        Api.postJson<OkResponse, PasswordBody>("/api/auth/password", PasswordBody(oldPw, newPw))
                                        vm.message.value = "密码已修改"
                                        showPwd = false
                                    } catch (e: ApiException) {
                                        err = e.message ?: "修改失败"
                                    } catch (e: Exception) {
                                        err = "修改失败，请检查网络"
                                    } finally {
                                        busy = false
                                    }
                                }
                            }
                        }
                    },
                ) {
                    if (busy) CircularProgressIndicator(Modifier.size(16.dp), color = Teal, strokeWidth = 2.dp)
                    else Text("确认修改", color = Teal, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showPwd = false }, enabled = !busy) { Text("取消", color = Ink2) }
            },
        )
    }
}

@Composable
private fun PasswordField(label: String, value: String, onChange: (String) -> Unit) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        modifier = Modifier.fillMaxWidth(),
        singleLine = true,
        label = { Text(label, fontSize = 13.sp) },
        shape = RoundedCornerShape(12.dp),
        visualTransformation = PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
    )
}

@Composable
private fun MonthCard(month: String, m: PerfStats) {
    ZzCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("本月 · ${Format.monthLabel(month)}", color = Ink2, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                StatusBadge("提成合计", TealSoft, TealDeep)
            }
            Spacer(Modifier.height(6.dp))
            Text(Format.yuan(m.totalCommissionCents), color = ApricotInk, fontSize = 32.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MetricCell("服务次数", "${m.serviceCount} 次", Modifier.weight(1f))
                MetricCell("服务业绩", Format.yuan(m.serviceNetCents), Modifier.weight(1f))
            }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MetricCell("商品提成", Format.yuan(m.productCommissionCents), Modifier.weight(1f))
                MetricCell("提成合计", Format.yuan(m.totalCommissionCents), Modifier.weight(1f), valueColor = TealDeep)
            }
            Spacer(Modifier.height(8.dp))
            Text("服务提成 ${Format.yuan(m.serviceCommissionCents)} · 商品销量 ${m.productQty} 件 · 服务 ${m.serviceQty} 次", color = Muted, fontSize = 11.5.sp)
        }
    }
}

@Composable
private fun TodayCard(date: String, t: PerfDay) {
    ZzCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("今日 · ${Format.monthDayLabel(date)} ${Format.weekdayShort(date)}", color = Ink2, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                Text(Format.yuan(t.totalCommissionCents), color = TealDeep, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MetricCell("服务次数", "${t.serviceCount} 次", Modifier.weight(1f))
                MetricCell("服务业绩", Format.yuan(t.serviceNetCents), Modifier.weight(1f))
            }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MetricCell("商品提成", Format.yuan(t.productCommissionCents), Modifier.weight(1f))
                MetricCell("提成合计", Format.yuan(t.totalCommissionCents), Modifier.weight(1f), valueColor = TealDeep)
            }
        }
    }
}

@Composable
private fun DailyRow(d: PerfDay) {
    ZzCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(horizontal = 14.dp, vertical = 11.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("${Format.monthDayLabel(d.date)} ${Format.weekdayShort(d.date)}", color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                Text(Format.yuan(d.totalCommissionCents), color = TealDeep, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            }
            Spacer(Modifier.height(3.dp))
            Text(
                "服务 ${d.serviceCount} 次 · 服务业绩 ${Format.yuan(d.serviceNetCents)} · 商品提成 ${Format.yuan(d.productCommissionCents)}" +
                    if (d.serviceCommissionCents > 0) " · 服务提成 ${Format.yuan(d.serviceCommissionCents)}" else "",
                color = Muted,
                fontSize = 12.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun SettingRow(label: String, value: String, action: String?, onAction: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, color = Ink, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(1.dp))
            Text(value, color = Muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (action != null) {
            Box(Modifier.clip(RoundedCornerShape(999.dp)).background(TealSoft).clickable { onAction() }.padding(horizontal = 12.dp, vertical = 6.dp)) {
                Text(action, color = TealDeep, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}
