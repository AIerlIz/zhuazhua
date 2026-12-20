package com.zhuazhua.staff.ui

import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.zhuazhua.staff.data.Api
import com.zhuazhua.staff.data.AppGraph
import com.zhuazhua.staff.data.Boarding
import com.zhuazhua.staff.data.CareLog
import com.zhuazhua.staff.ui.theme.ApricotInk
import com.zhuazhua.staff.ui.theme.ApricotSoft
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.CardBorder
import com.zhuazhua.staff.ui.theme.Danger
import com.zhuazhua.staff.ui.theme.DangerInk
import com.zhuazhua.staff.ui.theme.DangerSoft
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.OkInk
import com.zhuazhua.staff.ui.theme.OkSoft
import com.zhuazhua.staff.ui.theme.Purple
import com.zhuazhua.staff.ui.theme.PurpleSoft
import com.zhuazhua.staff.ui.theme.Teal
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.ui.theme.TealSoft
import com.zhuazhua.staff.ui.theme.WarnInk
import com.zhuazhua.staff.ui.theme.WarnSoft
import com.zhuazhua.staff.util.Format

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BoardingsScreen(isGroomer: Boolean = false, vm: BoardingsViewModel = viewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    val logTarget by vm.logTarget.collectAsStateWithLifecycle()
    val historyTarget by vm.historyTarget.collectAsStateWithLifecycle()
    val historyLogs by vm.historyLogs.collectAsStateWithLifecycle()
    val historyLoading by vm.historyLoading.collectAsStateWithLifecycle()
    val pendingVideos by vm.pendingVideos.collectAsStateWithLifecycle()
    val videoBusy by vm.videoBusy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val cagePicker by vm.cagePicker.collectAsStateWithLifecycle()
    val cageOptions by vm.cageOptions.collectAsStateWithLifecycle()
    val cageLoading by vm.cageLoading.collectAsStateWithLifecycle()
    val actionBusy by vm.actionBusy.collectAsStateWithLifecycle()
    val settlementTarget by vm.settlementTarget.collectAsStateWithLifecycle()
    val settlement by vm.settlement.collectAsStateWithLifecycle()
    val settlementLoading by vm.settlementLoading.collectAsStateWithLifecycle()
    val paymentMethods by vm.paymentMethods.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    var previewUrl by remember { mutableStateOf<String?>(null) }
    var checkinTarget by remember { mutableStateOf<Boarding?>(null) }
    var cancelTarget by remember { mutableStateOf<Boarding?>(null) }

    val lifecycleOwner = LocalLifecycleOwner.current
    var firstResume by remember { mutableStateOf(true) }
    DisposableEffect(lifecycleOwner) {
        val obs = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                if (firstResume) firstResume = false else vm.load()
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
    LaunchedEffect(checkinTarget) {
        if (checkinTarget != null) vm.ensurePaymentMethods()
    }

    Column(Modifier.fillMaxSize().background(Bg)) {
        Box(
            Modifier
                .fillMaxWidth()
                .clip(HeaderShape)
                .background(headerBrush())
                .statusBarsPadding()
                .padding(start = 18.dp, end = 18.dp, top = 16.dp, bottom = 18.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("寄养照护", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(2.dp))
                    Text(
                        if (isGroomer) "在住 ${state.items.size} 只 · 今日待记录 ${state.items.count { !it.todayCareLogged }} 只"
                        else "当前 ${state.items.size} 单 · 今日待记录 ${state.items.count { it.status == "in_house" && !it.todayCareLogged }} 只",
                        color = Color(0xFFB9D4CE),
                        fontSize = 12.sp,
                    )
                }
                Box(
                    Modifier.size(40.dp).clip(RoundedCornerShape(13.dp)).background(Color.White.copy(alpha = 0.13f)),
                    contentAlignment = Alignment.Center,
                ) {
                    PawMark(color = Color(0xFFFFD9B3), modifier = Modifier.size(24.dp))
                }
            }
        }

        if (!isGroomer) {
            val filters = listOf("pending" to "待确认", "confirmed" to "已确认", "in_house" to "在住", "" to "全部")
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                filters.forEach { (key, label) ->
                    val active = state.filter == key
                    Box(
                        Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (active) Teal else Color.White)
                            .border(1.dp, if (active) Teal else CardBorder, RoundedCornerShape(12.dp))
                            .clickable { vm.load(filter = key) }
                            .padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(label, color = if (active) Color.White else Ink2, fontSize = 13.sp, fontWeight = if (active) FontWeight.Bold else FontWeight.Medium)
                    }
                }
            }
        }
        if (state.filter == "in_house" || isGroomer) {
            InfoNotice(
                "在住宠物的每日照护记录请尽量当天填写；照片最多 6 张，视频不限数量（手机端压缩后上传，总大小不超过 200MB），退房 3 天后自动清理。",
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
            )
        }

        PullToRefreshBox(
            isRefreshing = state.refreshing,
            onRefresh = { vm.load(refresh = true) },
            modifier = Modifier.fillMaxSize().padding(top = 6.dp),
        ) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                when {
                    state.loading && state.items.isEmpty() -> item { LoadingBox() }
                    state.error != null && state.items.isEmpty() -> item {
                        ErrorBanner(state.error ?: "", onRetry = { vm.load() })
                    }
                    state.items.isEmpty() -> item {
                        EmptyState(
                            when (state.filter) {
                                "pending" -> "没有待确认的寄养预约"
                                "confirmed" -> "没有已确认待入住的寄养单"
                                "in_house" -> "当前没有在住的宠物"
                                else -> "暂无寄养单"
                            },
                            "有新预约或入住后会显示在这里，下拉可刷新",
                        )
                    }
                    else -> {
                        if (state.error != null) item { ErrorBanner(state.error ?: "", onRetry = { vm.load() }) }
                        items(state.items, key = { it.id }) { b ->
                            BoardingCard(
                                b = b,
                                isGroomer = isGroomer,
                                busy = actionBusy,
                                onWrite = { vm.openLogWriter(b) },
                                onHistory = { vm.openHistory(b) },
                                onConfirmCage = { vm.openCagePicker(b) },
                                onCheckin = { checkinTarget = b },
                                onCancel = { cancelTarget = b },
                                onSettle = { vm.openSettlement(b) },
                            )
                        }
                    }
                }
            }
        }
    }

    logTarget?.let { b -> LogWriterSheet(vm = vm, b = b) }

    historyTarget?.let { b ->
        HistorySheet(
            b = b,
            logs = historyLogs,
            loading = historyLoading,
            onDismiss = { vm.closeHistory() },
            onNewLog = { vm.closeHistory(); vm.openLogWriter(b) },
            onPhotoClick = { pid -> previewUrl = Api.photoUrl(pid) },
        )
    }

    previewUrl?.let { url ->
        Dialog(onDismissRequest = { previewUrl = null }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            Box(
                Modifier.fillMaxSize().background(Color(0xE6000000)).clickable { previewUrl = null },
                contentAlignment = Alignment.Center,
            ) {
                AsyncImage(
                    model = ImageRequest.Builder(ctx).data(url).crossfade(true).build(),
                    imageLoader = remember { AppGraph.imageLoader(ctx) },
                    contentDescription = "护理照片大图",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxWidth().padding(12.dp),
                )
            }
        }
    }

    cagePicker?.let { b ->
        AlertDialog(
            onDismissRequest = { if (!actionBusy) vm.closeCagePicker() },
            containerColor = Color.White,
            title = { Text("确认预约并分配笼位", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
            text = {
                Column {
                    Text("${b.petName} · ${b.roomTypeName} · ${b.checkinDate} 至 ${b.expectedCheckoutDate}", color = Ink2, fontSize = 13.sp)
                    Spacer(Modifier.height(8.dp))
                    when {
                        cageLoading -> Row(verticalAlignment = Alignment.CenterVertically) {
                            CircularProgressIndicator(Modifier.size(16.dp), color = Teal, strokeWidth = 2.dp)
                            Spacer(Modifier.width(8.dp))
                            Text("正在查询空闲笼位…", color = Muted, fontSize = 13.sp)
                        }
                        cageOptions.isEmpty() -> Text("该房型在所选日期没有空闲笼位，请调整日期或房型后再试。", color = DangerInk, fontSize = 13.sp)
                        else -> Column(Modifier.height(260.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            cageOptions.forEach { c ->
                                OutlinedButton(
                                    onClick = { vm.confirmBoarding(b, c.id) },
                                    enabled = !actionBusy,
                                    modifier = Modifier.fillMaxWidth().height(44.dp),
                                    shape = RoundedCornerShape(12.dp),
                                ) {
                                    Text("笼位 ${c.code} · 空闲", color = TealDeep, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = {
                TextButton(onClick = { vm.closeCagePicker() }, enabled = !actionBusy) { Text("关闭", color = Ink2) }
            },
        )
    }

    checkinTarget?.let { b ->
        CheckinDialog(
            b = b,
            methods = paymentMethods.ifEmpty { listOf("现金") },
            busy = actionBusy,
            onDismiss = { if (!actionBusy) checkinTarget = null },
            onConfirm = { cents, method ->
                vm.checkinBoarding(b, cents, method)
                checkinTarget = null
            },
        )
    }

    cancelTarget?.let { b ->
        var reason by remember(b.id) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { if (!actionBusy) cancelTarget = null },
            containerColor = Color.White,
            title = { Text("取消寄养预约", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
            text = {
                Column {
                    Text("确认取消 ${b.petName} 的寄养预约（${b.checkinDate} 至 ${b.expectedCheckoutDate}）？取消后会通知客户。", color = Ink2, fontSize = 13.sp)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = reason,
                        onValueChange = { reason = it },
                        modifier = Modifier.fillMaxWidth(),
                        placeholder = { Text("取消原因（选填，默认「门店取消」）", fontSize = 13.sp) },
                        shape = RoundedCornerShape(12.dp),
                        singleLine = true,
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { vm.cancelBoarding(b, reason); cancelTarget = null }, enabled = !actionBusy) {
                    Text("确认取消", color = Danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = { TextButton(onClick = { cancelTarget = null }, enabled = !actionBusy) { Text("再想想", color = Ink2) } },
        )
    }

    if (settlementTarget != null) {
        SettlementSheet(
            b = settlementTarget!!,
            q = settlement,
            loading = settlementLoading,
            methods = paymentMethods.ifEmpty { listOf("现金") },
            busy = actionBusy,
            onDismiss = { vm.closeSettlement() },
            onSettle = { pay, refund -> vm.settleBoarding(settlementTarget!!, pay, refund) },
        )
    }
}

private fun boardingColors(status: String): Pair<Color, Color> = when (status) {
    "pending" -> WarnSoft to WarnInk
    "confirmed" -> TealSoft to TealDeep
    "in_house" -> OkSoft to OkInk
    "checked_out" -> Color(0xFFEDF1EF) to Ink2
    "cancelled" -> Color(0xFFEDF1EF) to Muted
    else -> Color(0xFFEDF1EF) to Ink2
}

@Composable
private fun BoardingCard(
    b: Boarding,
    isGroomer: Boolean,
    busy: Boolean,
    onWrite: () -> Unit,
    onHistory: () -> Unit,
    onConfirmCage: () -> Unit,
    onCheckin: () -> Unit,
    onCancel: () -> Unit,
    onSettle: () -> Unit,
) {
    val avatarBg = when (b.petSpecies) {
        "cat" -> TealSoft
        "other" -> PurpleSoft
        else -> ApricotSoft
    }
    val avatarFg = when (b.petSpecies) {
        "cat" -> TealDeep
        "other" -> Purple
        else -> ApricotInk
    }
    val (statusBg, statusFg) = boardingColors(b.status)
    val inHouse = b.status == "in_house"
    ZzCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                ZzAvatar(b.petName, bg = avatarBg, fg = avatarFg)
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(b.petName, color = Ink, fontSize = 16.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Spacer(Modifier.width(6.dp))
                        StatusBadge(b.statusLabel.ifBlank { Format.boardingStatusLabel(b.status) }, statusBg, statusFg)
                        if (inHouse && b.overdueDays > 0) {
                            Spacer(Modifier.width(4.dp))
                            StatusBadge("已超期 ${b.overdueDays} 天", DangerSoft, DangerInk)
                        }
                    }
                    Spacer(Modifier.height(2.dp))
                    Text(
                        buildString {
                            if (b.speciesText.isNotBlank()) append(b.speciesText)
                            if (b.customerName.isNotBlank()) {
                                if (isNotEmpty()) append(" · ")
                                append("客户 ").append(b.customerName)
                            }
                            if (b.customerPhone.isNotBlank()) append(" ").append(b.customerPhone)
                        }.ifBlank { "—" },
                        color = Muted,
                        fontSize = 12.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            Spacer(Modifier.height(10.dp))
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(Modifier.clip(RoundedCornerShape(999.dp)).background(TealSoft).padding(horizontal = 9.dp, vertical = 3.dp)) {
                    Text(b.roomTypeName + (b.cageCode?.let { " · 笼位 $it" } ?: " · 未排笼"), color = TealDeep, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
                if (b.depositCents > 0) {
                    Box(Modifier.clip(RoundedCornerShape(999.dp)).background(ApricotSoft).padding(horizontal = 9.dp, vertical = 3.dp)) {
                        Text("押金 ${Format.yuan(b.depositCents)}", color = ApricotInk, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
                if (b.source == "pwa" && b.status == "pending") {
                    Box(Modifier.clip(RoundedCornerShape(999.dp)).background(WarnSoft).padding(horizontal = 9.dp, vertical = 3.dp)) {
                        Text("客户线上预约", color = WarnInk, fontSize = 11.5.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
            Text(
                "${b.checkinDate} 入住 → 预计 ${b.expectedCheckoutDate} 退房（${Format.nightsBetween(b.checkinDate, b.expectedCheckoutDate)} 晚）" +
                    if (b.orderNo != null) " · 订单 ${b.orderNo}" else "",
                color = Ink2,
                fontSize = 13.sp,
            )
            if (!b.notes.isNullOrBlank()) {
                Spacer(Modifier.height(3.dp))
                Text("备注：${b.notes}", color = Muted, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            if (!b.belongings.isNullOrBlank()) {
                Spacer(Modifier.height(2.dp))
                Text("随身物品：${b.belongings}", color = Muted, fontSize = 12.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            if (inHouse) {
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (b.todayCareLogged) StatusBadge("今日已记录", OkSoft, OkInk) else StatusBadge("今日未记录", WarnSoft, WarnInk)
                    Spacer(Modifier.width(6.dp))
                    Text(
                        if (b.todayCareLogged) "客户可在 App 查看可见记录" else "请记得填写今日照护",
                        color = Muted,
                        fontSize = 11.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            Spacer(Modifier.height(10.dp))
            if (!isGroomer && b.status == "pending") {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PrimaryButton("确认预约并排笼", onConfirmCage, Modifier.weight(1.4f), enabled = !busy)
                    SecondaryButton("取消", onCancel, Modifier.weight(1f), enabled = !busy, danger = true)
                }
            } else if (!isGroomer && b.status == "confirmed") {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PrimaryButton("办理入住", onCheckin, Modifier.weight(1f), enabled = !busy)
                    SecondaryButton("更换笼位", onConfirmCage, Modifier.weight(1f), enabled = !busy)
                    SecondaryButton("取消", onCancel, Modifier.weight(0.7f), enabled = !busy, danger = true)
                }
            } else if (inHouse) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = onWrite,
                        modifier = Modifier.weight(1.2f).height(42.dp),
                        shape = RoundedCornerShape(13.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Teal, contentColor = Color.White),
                        contentPadding = PaddingValues(horizontal = 10.dp),
                    ) { Text("写护理记录", color = Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold) }
                    OutlinedButton(
                        onClick = onHistory,
                        modifier = Modifier.weight(1f).height(42.dp),
                        shape = RoundedCornerShape(13.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp),
                    ) { Text("历史记录", color = TealDeep, fontSize = 14.sp, fontWeight = FontWeight.SemiBold) }
                }
                if (!isGroomer) {
                    Spacer(Modifier.height(8.dp))
                    PrimaryButton("退房结算", onSettle, Modifier.fillMaxWidth(), enabled = !busy)
                }
            } else {
                SecondaryButton("查看历史记录", onHistory, Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
private fun CheckinDialog(
    b: Boarding,
    methods: List<String>,
    busy: Boolean,
    onDismiss: () -> Unit,
    onConfirm: (Int, String) -> Unit,
) {
    var depositYuan by remember(b.id) { mutableStateOf("") }
    var method by remember(b.id, methods) { mutableStateOf(methods.firstOrNull() ?: "现金") }
    val cents = ((depositYuan.trim().toDoubleOrNull() ?: 0.0) * 100).toLong().coerceAtLeast(0).toInt()
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = Color.White,
        title = { Text("办理入住", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
        text = {
            Column {
                Text("${b.petName} · ${b.roomTypeName} · 笼位 ${b.cageCode ?: "—"}", color = Ink2, fontSize = 13.sp)
                Spacer(Modifier.height(2.dp))
                Text("入住 ${b.checkinDate}，预计 ${b.expectedCheckoutDate} 退房", color = Muted, fontSize = 12.5.sp)
                Spacer(Modifier.height(10.dp))
                FieldLabel("押金（元，可留空表示不收押金）")
                OutlinedTextField(
                    value = depositYuan,
                    onValueChange = { depositYuan = it.filter { ch -> ch.isDigit() || ch == '.' } },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    placeholder = { Text("如 200", fontSize = 13.sp) },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = RoundedCornerShape(12.dp),
                )
                if (cents > 0) {
                    Spacer(Modifier.height(8.dp))
                    FieldLabel("押金收款方式")
                    ChoiceRow(methods, method) { method = it }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { if (!busy && (cents == 0 || method.isNotBlank())) onConfirm(cents, method) },
                enabled = !busy,
            ) { Text("确认入住", color = TealDeep, fontWeight = FontWeight.Bold) }
        },
        dismissButton = { TextButton(onClick = onDismiss, enabled = !busy) { Text("取消", color = Ink2) } },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SettlementSheet(
    b: Boarding,
    q: SettlementUi?,
    loading: Boolean,
    methods: List<String>,
    busy: Boolean,
    onDismiss: () -> Unit,
    onSettle: (String, String) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var payMethod by remember(q?.boardingId) { mutableStateOf(methods.firstOrNull() ?: "现金") }
    var refundMethod by remember(q?.boardingId) { mutableStateOf(methods.firstOrNull() ?: "现金") }
    ModalBottomSheet(onDismissRequest = { if (!busy) onDismiss() }, sheetState = sheetState, containerColor = Bg) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp).padding(bottom = 26.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                ZzAvatar(b.petName, size = 38.dp)
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text("退房结算", color = Ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Text("${b.boardingNo} · ${b.petName} · ${b.roomTypeName}", color = Muted, fontSize = 12.5.sp)
                }
                if (loading) CircularProgressIndicator(Modifier.size(18.dp), color = Teal, strokeWidth = 2.dp)
            }
            if (q == null) {
                if (!loading) InfoNotice("结算预览加载失败，请关闭后重试。", tone = "warn")
            } else {
                FormCard {
                    DetailRow("计费") {
                        Text("${q.checkinDate} 入住 → ${q.checkoutDate} 退房", color = Ink, fontSize = 13.5.sp)
                        Text("共 ${q.days} 天（按工作日/节假日自动计算会员折扣）", color = Muted, fontSize = 12.sp)
                    }
                    DetailRow("费用") {
                        Row(Modifier.fillMaxWidth()) {
                            Text("原价", color = Ink2, fontSize = 13.sp, modifier = Modifier.weight(1f))
                            Text(Format.yuan(q.subtotalCents), color = Ink, fontSize = 13.sp)
                        }
                        if (q.memberDiscountCents > 0) {
                            Row(Modifier.fillMaxWidth()) {
                                Text("会员优惠", color = Ink2, fontSize = 13.sp, modifier = Modifier.weight(1f))
                                Text("-${Format.yuan(q.memberDiscountCents)}", color = OkInk, fontSize = 13.sp)
                            }
                        }
                        Row(Modifier.fillMaxWidth()) {
                            Text("应收合计", color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                            Text(Format.yuan(q.totalCents), color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
                val depositUsed = q.depositMaxUsableCents.coerceAtMost(q.totalCents)
                val refund = (q.depositCents - depositUsed).coerceAtLeast(0)
                val payable = (q.totalCents - depositUsed).coerceAtLeast(0)
                FormCard {
                    DetailRow("押金") {
                        Text("已收押金 ${Format.yuan(q.depositCents)}", color = Ink, fontSize = 13.5.sp)
                        Text("抵扣消费 ${Format.yuan(depositUsed)}" + if (refund > 0) "，应退还 ${Format.yuan(refund)}" else "", color = Ink2, fontSize = 12.5.sp)
                    }
                    DetailRow("实收") {
                        Text(Format.yuan(payable), color = ApricotInk, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    }
                }
                if (payable > 0) {
                    FieldLabel("收款方式（实收 ${Format.yuan(payable)}）")
                    ChoiceRow(methods, payMethod) { payMethod = it }
                }
                if (refund > 0) {
                    FieldLabel("押金退还方式（退还 ${Format.yuan(refund)}）")
                    ChoiceRow(methods, refundMethod) { refundMethod = it }
                }
                Spacer(Modifier.height(4.dp))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    SecondaryButton("取消", onDismiss, Modifier.weight(1f), enabled = !busy)
                    PrimaryButton(
                        "确认结算并退房",
                        { onSettle(if (payable > 0) payMethod else "", if (refund > 0) refundMethod else "") },
                        Modifier.weight(1.4f),
                        enabled = !busy,
                        busy = busy,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun LogWriterSheet(vm: BoardingsViewModel, b: Boarding) {
    val photos by vm.pendingPhotos.collectAsStateWithLifecycle()
    val videos by vm.pendingVideos.collectAsStateWithLifecycle()
    val photoBusy by vm.photoBusy.collectAsStateWithLifecycle()
    val videoBusy by vm.videoBusy.collectAsStateWithLifecycle()
    val submitting by vm.submitting.collectAsStateWithLifecycle()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    var food by rememberSaveable(b.id) { mutableStateOf("") }
    var water by rememberSaveable(b.id) { mutableStateOf("") }
    var walk by rememberSaveable(b.id) { mutableStateOf("") }
    var poop by rememberSaveable(b.id) { mutableStateOf("") }
    var mood by rememberSaveable(b.id) { mutableStateOf("") }
    var notes by rememberSaveable(b.id) { mutableStateOf("") }
    var visible by rememberSaveable(b.id) { mutableStateOf(true) }

    val pickPhotos = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(6)) { uris ->
        vm.addPhotos(uris)
    }
    val pickVideo = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) vm.addVideo(uri)
    }

    ModalBottomSheet(onDismissRequest = { vm.closeLogWriter() }, sheetState = sheetState, containerColor = Bg) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().padding(horizontal = 18.dp).padding(bottom = 22.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                ZzAvatar(b.petName, size = 38.dp)
                Spacer(Modifier.width(10.dp))
                Column {
                    Text("写护理记录", color = Ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Text("${b.petName} · ${b.roomTypeName}${b.cageCode?.let { " · 笼位 $it" } ?: ""}", color = Muted, fontSize = 12.5.sp)
                }
            }
            Spacer(Modifier.height(12.dp))

            WriterField("进食", food, { food = it }, "如 全部吃完 / 吃了一半 / 食欲不佳")
            WriterField("饮水", water, { water = it }, "如 正常 / 偏少 / 偏多")
            WriterField("活动 / 遛弯", walk, { walk = it }, "如 散步 20 分钟 / 玩耍")
            WriterField("排便", poop, { poop = it }, "如 正常 1 次 / 偏软")
            WriterField("精神状态", mood, { mood = it }, "如 活泼 / 安静 / 有点紧张", imeAction = ImeAction.Next)
            Spacer(Modifier.height(4.dp))
            Text("备注", color = Ink2, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.height(5.dp))
            OutlinedTextField(
                value = notes,
                onValueChange = { notes = it },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text("其他想告诉客户或同事的情况（选填）", color = Color(0xFFA9B4B0), fontSize = 13.5.sp) },
                shape = RoundedCornerShape(14.dp),
                minLines = 2,
                maxLines = 4,
                enabled = !submitting,
            )

            Spacer(Modifier.height(14.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("照片", color = Ink2, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.width(6.dp))
                Text("${photos.size}/6", color = Muted, fontSize = 12.sp)
                Spacer(Modifier.weight(1f))
                Text("最多 6 张，自动压缩上传", color = Muted, fontSize = 11.5.sp)
            }
            Spacer(Modifier.height(8.dp))
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                photos.forEachIndexed { index, p ->
                    Box(Modifier.size(76.dp)) {
                        Image(
                            bitmap = p.bitmap,
                            contentDescription = "待上传照片 ${index + 1}",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.size(76.dp).clip(RoundedCornerShape(12.dp)).background(Color(0xFFEDF1EF)),
                        )
                        Box(
                            Modifier
                                .align(Alignment.TopEnd)
                                .padding(3.dp)
                                .size(22.dp)
                                .clip(CircleShape)
                                .background(Color(0xCC1E2A28))
                                .clickable(enabled = !submitting) { vm.removePhoto(index) },
                            contentAlignment = Alignment.Center,
                        ) { Icon(Icons.Default.Close, contentDescription = "移除照片", tint = Color.White, modifier = Modifier.size(14.dp)) }
                    }
                }
                if (photos.size < 6) {
                    Box(
                        Modifier
                            .size(76.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color.White)
                            .border(1.5.dp, CardBorder, RoundedCornerShape(12.dp))
                            .clickable(enabled = !submitting && !photoBusy) {
                                pickPhotos.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Icon(Icons.Default.Add, contentDescription = null, tint = Teal, modifier = Modifier.size(22.dp))
                            Text("添加照片", color = TealDeep, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
            if (photoBusy) {
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    CircularProgressIndicator(Modifier.size(14.dp), color = Teal, strokeWidth = 2.dp)
                    Spacer(Modifier.width(6.dp))
                    Text("正在压缩照片，完成后可保存…", color = Muted, fontSize = 12.sp)
                }
            }

            Spacer(Modifier.height(14.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("视频", color = Ink2, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.width(6.dp))
                Text("${videos.size} 个", color = Muted, fontSize = 12.sp)
                Spacer(Modifier.weight(1f))
                Text("上传前自动压缩至约 720p", color = Muted, fontSize = 11.5.sp)
            }
            Spacer(Modifier.height(8.dp))
            videos.forEachIndexed { index, v ->
                Row(
                    Modifier.fillMaxWidth().padding(vertical = 3.dp).clip(RoundedCornerShape(12.dp)).background(Color.White).border(1.dp, CardBorder, RoundedCornerShape(12.dp)).padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(v.displayName, color = Ink, fontSize = 13.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            "%.1f MB".format(v.sizeBytes / 1024.0 / 1024.0) + if (v.compressed) " · 已压缩" else " · 原视频（未能压缩）",
                            color = Muted,
                            fontSize = 11.5.sp,
                        )
                    }
                    Text(
                        "移除",
                        color = Danger,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable(enabled = !submitting) { vm.removeVideo(index) }.padding(6.dp),
                    )
                }
            }
            OutlinedButton(
                onClick = { pickVideo.launch("video/*") },
                enabled = !submitting && !videoBusy,
                modifier = Modifier.fillMaxWidth().height(42.dp),
                shape = RoundedCornerShape(12.dp),
            ) {
                if (videoBusy) {
                    CircularProgressIndicator(Modifier.size(15.dp), color = Teal, strokeWidth = 2.dp)
                    Spacer(Modifier.width(6.dp))
                    Text("正在压缩视频，请稍候…", color = TealDeep, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                } else {
                    Icon(Icons.Default.Add, contentDescription = null, tint = TealDeep, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("添加视频", color = TealDeep, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                }
            }
            Text("照片 + 视频合计不超过 200MB；视频不限数量，上传后 3 天内可在客户 App 查看。", color = Muted, fontSize = 11.5.sp, modifier = Modifier.padding(top = 5.dp))

            Spacer(Modifier.height(14.dp))
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color.White).border(1.dp, CardBorder, RoundedCornerShape(14.dp)).padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text("对客户可见", color = Ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    Text("开启后客户可在 App 中查看本条记录、照片和视频", color = Muted, fontSize = 11.5.sp)
                }
                Switch(
                    checked = visible,
                    onCheckedChange = { visible = it },
                    enabled = !submitting,
                    colors = SwitchDefaults.colors(checkedTrackColor = Teal, checkedThumbColor = Color.White),
                )
            }

            Spacer(Modifier.height(16.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(
                    onClick = { vm.closeLogWriter() },
                    enabled = !submitting,
                    modifier = Modifier.weight(1f).height(48.dp),
                    shape = RoundedCornerShape(15.dp),
                ) { Text("取消", color = Ink2, fontSize = 15.sp, fontWeight = FontWeight.SemiBold) }
                Button(
                    onClick = { vm.submitLog(b, food, water, walk, poop, mood, notes, visible) },
                    enabled = !submitting && !photoBusy && !videoBusy,
                    modifier = Modifier.weight(1.4f).height(48.dp),
                    shape = RoundedCornerShape(15.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Teal, contentColor = Color.White),
                ) {
                    when {
                        submitting -> {
                            CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                            Spacer(Modifier.width(8.dp))
                            Text("保存中…", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                        }
                        photoBusy -> Text("照片处理中…", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                        videoBusy -> Text("视频处理中…", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                        else -> Text("保存记录", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }
    }
}

@Composable
private fun WriterField(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    placeholder: String,
    imeAction: ImeAction = ImeAction.Next,
) {
    Text(label, color = Ink2, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    Spacer(Modifier.height(5.dp))
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        modifier = Modifier.fillMaxWidth(),
        singleLine = true,
        placeholder = { Text(placeholder, color = Color(0xFFA9B4B0), fontSize = 13.5.sp) },
        shape = RoundedCornerShape(14.dp),
        keyboardOptions = KeyboardOptions(imeAction = imeAction),
    )
    Spacer(Modifier.height(9.dp))
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HistorySheet(
    b: Boarding,
    logs: List<CareLog>,
    loading: Boolean,
    onDismiss: () -> Unit,
    onNewLog: () -> Unit,
    onPhotoClick: (Int) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val ctx = LocalContext.current
    val imgLoader = remember { AppGraph.imageLoader(ctx) }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = Bg) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp).padding(bottom = 22.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                ZzAvatar(b.petName, size = 38.dp)
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text("历史护理记录", color = Ink, fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Text("${b.petName} · 共 ${logs.size} 条", color = Muted, fontSize = 12.5.sp)
                }
                if (loading) CircularProgressIndicator(Modifier.size(18.dp), color = Teal, strokeWidth = 2.dp)
            }
            Spacer(Modifier.height(12.dp))

            if (!loading && logs.isEmpty()) {
                Column(Modifier.fillMaxWidth().padding(vertical = 22.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    PawMark(color = Teal.copy(alpha = 0.35f), modifier = Modifier.size(34.dp))
                    Spacer(Modifier.height(8.dp))
                    Text("还没有护理记录", color = Muted, fontSize = 13.5.sp)
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    logs.forEach { log -> CareLogItem(log, imgLoader, onPhotoClick) }
                }
            }

            Spacer(Modifier.height(16.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = onDismiss, modifier = Modifier.weight(1f).height(46.dp), shape = RoundedCornerShape(15.dp)) {
                    Text("关闭", color = Ink2, fontSize = 15.sp)
                }
                if (b.status == "in_house") {
                    Button(
                        onClick = onNewLog,
                        modifier = Modifier.weight(1.4f).height(46.dp),
                        shape = RoundedCornerShape(15.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Teal, contentColor = Color.White),
                    ) { Text("写一条新记录", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold) }
                }
            }
        }
    }
}

@Composable
private fun CareLogItem(log: CareLog, imgLoader: coil.ImageLoader, onPhotoClick: (Int) -> Unit) {
    val ctx = LocalContext.current
    val videoIds = if (log.videos.isNotEmpty()) log.videos.map { it.id } else log.videoIds
    ZzCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(Format.shortDateTime(log.loggedAt), color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.width(8.dp))
                Text("记录人：${log.creatorName ?: "员工"}", color = Muted, fontSize = 11.5.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (!log.visibleToCustomer) StatusBadge("仅内部可见", Color(0xFFEDF1EF), Ink2) else StatusBadge("客户可见", TealSoft, TealDeep)
            }
            Spacer(Modifier.height(6.dp))
            val pairs = listOf("进食" to log.food, "饮水" to log.water, "活动" to log.walk, "排便" to log.poop, "精神" to log.mood)
                .filter { !it.second.isNullOrBlank() }
            pairs.forEach { (label, value) ->
                Row(Modifier.fillMaxWidth().padding(vertical = 1.5.dp)) {
                    Text("$label：", color = Muted, fontSize = 13.sp, modifier = Modifier.width(46.dp))
                    Text(value ?: "", color = Ink, fontSize = 13.sp, modifier = Modifier.weight(1f))
                }
            }
            if (!log.notes.isNullOrBlank()) {
                Spacer(Modifier.height(3.dp))
                Text(log.notes ?: "", color = Ink2, fontSize = 13.sp, lineHeight = 19.sp)
            }
            if (log.photoIds.isNotEmpty()) {
                Spacer(Modifier.height(8.dp))
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    log.photoIds.forEach { pid ->
                        AsyncImage(
                            model = ImageRequest.Builder(ctx).data(Api.photoUrl(pid)).crossfade(true).build(),
                            imageLoader = imgLoader,
                            contentDescription = "护理照片",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .size(92.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(Color(0xFFEDF1EF))
                                .clickable { onPhotoClick(pid) },
                        )
                    }
                }
            }
            if (videoIds.isNotEmpty()) {
                Spacer(Modifier.height(8.dp))
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    videoIds.forEach { vid -> AuthVideo(Api.careVideoUrl(vid)) }
                }
            }
        }
    }
}
