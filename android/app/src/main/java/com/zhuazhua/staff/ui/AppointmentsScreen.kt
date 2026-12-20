package com.zhuazhua.staff.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zhuazhua.staff.data.Appointment
import com.zhuazhua.staff.ui.theme.ApricotInk
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.Danger
import com.zhuazhua.staff.ui.theme.DangerInk
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.Teal
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.ui.theme.TealSoft
import com.zhuazhua.staff.ui.theme.WarnInk
import com.zhuazhua.staff.util.Format

fun overlapText(a: Appointment, all: List<Appointment>): String? {
    val other = all.firstOrNull {
        it.id != a.id && it.active && Format.overlaps(a.startAt, a.durationMinutes, it.startAt, it.durationMinutes)
    } ?: return null
    return "与 ${Format.timeOf(other.startAt)} ${other.petName} 的预约时间重叠"
}

fun dialPhone(ctx: Context, phone: String) {
    val cleaned = phone.replace(" ", "").replace("-", "")
    if (cleaned.isBlank()) return
    runCatching { ctx.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$cleaned"))) }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppointmentsScreen(role: String = "groomer", currentUserId: Int = 0, vm: AppointmentsViewModel = viewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    val detail by vm.detail.collectAsStateWithLifecycle()
    val detailLoading by vm.detailLoading.collectAsStateWithLifecycle()
    val actionBusy by vm.actionBusy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val createOpen by vm.createOpen.collectAsStateWithLifecycle()
    val groomingRecord by vm.groomingRecord.collectAsStateWithLifecycle()
    val groomingLoading by vm.groomingLoading.collectAsStateWithLifecycle()
    val groomingSaving by vm.groomingSaving.collectAsStateWithLifecycle()
    val groomingPhotos by vm.groomingPhotos.collectAsStateWithLifecycle()
    val groomingVideos by vm.groomingVideos.collectAsStateWithLifecycle()
    val groomingMediaBusy by vm.groomingMediaBusy.collectAsStateWithLifecycle()
    val groomers by vm.groomers.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    val isFront = role != "groomer"

    LaunchedEffect(role) { vm.setRole(role) }

    val lifecycleOwner = LocalLifecycleOwner.current
    var firstResume by remember { mutableStateOf(true) }
    DisposableEffect(lifecycleOwner) {
        val obs = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                if (firstResume) firstResume = false else vm.load(vm.state.value.date)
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
                    Text(if (isFront) "预约管理" else "我的预约", color = Color.White, fontSize = 22.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(2.dp))
                    Text(
                        if (isFront) "全店预约：确认/指派/改期/到店/洗护" else "只显示分配给你的预约 · 下拉可刷新",
                        color = Color(0xFFB9D4CE),
                        fontSize = 12.sp,
                        maxLines = 2,
                    )
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    HeaderStat("今日", state.todayCount?.toString() ?: "–")
                    HeaderStat("待办", state.todayPending?.toString() ?: "–")
                    if (isFront) {
                        Box(
                            Modifier.clip(RoundedCornerShape(13.dp)).background(Color.White).clickable { vm.openCreate() }
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                        ) {
                            Text("＋新建", color = TealDeep, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }

        Box(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp)) {
            IconButton(onClick = { vm.shiftDate(-1) }, modifier = Modifier.align(Alignment.CenterStart)) {
                Icon(Icons.Default.KeyboardArrowLeft, contentDescription = "前一天", tint = Ink2, modifier = Modifier.size(26.dp))
            }
            Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(Format.dateLabel(state.date), color = Ink, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Text(if (state.loading) "加载中…" else "共 ${state.items.size} 个预约", color = Muted, fontSize = 11.5.sp)
            }
            Row(Modifier.align(Alignment.CenterEnd), verticalAlignment = Alignment.CenterVertically) {
                if (state.date != Format.todayStr()) {
                    TextButton(onClick = { vm.goToday() }, contentPadding = PaddingValues(horizontal = 6.dp)) {
                        Text("今天", color = Teal, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                    }
                }
                IconButton(onClick = { vm.shiftDate(1) }) {
                    Icon(Icons.Default.KeyboardArrowRight, contentDescription = "后一天", tint = Ink2, modifier = Modifier.size(26.dp))
                }
            }
        }

        PullToRefreshBox(
            isRefreshing = state.refreshing,
            onRefresh = { vm.load(state.date, refresh = true) },
            modifier = Modifier.fillMaxSize(),
        ) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                when {
                    state.loading && state.items.isEmpty() -> item { LoadingBox() }
                    state.error != null && state.items.isEmpty() -> item {
                        ErrorBanner(state.error ?: "", onRetry = { vm.load(state.date) })
                    }
                    state.items.isEmpty() -> item {
                        EmptyState(
                            if (isFront) "这一天还没有预约" else "这一天没有分配给你的预约",
                            if (isFront) "点右上角「＋新建」为到店客户创建预约，或下拉刷新" else "换一天看看，或下拉刷新",
                        )
                    }
                    else -> {
                        if (state.error != null) item { ErrorBanner(state.error ?: "", onRetry = { vm.load(state.date) }) }
                        items(state.items, key = { it.id }) { a ->
                            AppointmentCard(
                                a = a,
                                overlap = overlapText(a, state.items),
                                showGroomer = isFront,
                                onClick = { vm.openDetail(a) },
                            )
                        }
                    }
                }
            }
        }
    }

    if (createOpen && isFront) {
        CreateAppointmentSheet(vm = vm)
    }

    detail?.let { a ->
        ApptDetailSheet(
            a = a,
            isFront = isFront,
            currentUserId = currentUserId,
            loading = detailLoading,
            busy = actionBusy,
            overlap = overlapText(a, state.items),
            groomers = groomers,
            groomingRecord = groomingRecord,
            groomingLoading = groomingLoading,
            groomingSaving = groomingSaving,
            groomingPhotos = groomingPhotos,
            groomingVideos = groomingVideos,
            groomingMediaBusy = groomingMediaBusy,
            onDismiss = { vm.closeDetail() },
            onAction = { action, groomerId, reason -> vm.updateStatus(action, groomerId, reason) },
            onReschedule = { date, time, gid, apply -> vm.rescheduleAppointment(date, time, gid, apply) },
            onDial = { dialPhone(ctx, it) },
            onAddGroomingPhotos = { vm.addGroomingPhotos(it) },
            onAddGroomingVideo = { vm.addGroomingVideo(it) },
            onRemoveGroomingPhoto = { vm.removeGroomingPhoto(it) },
            onRemoveGroomingVideo = { vm.removeGroomingVideo(it) },
            onDeleteGroomingPhoto = { vm.deleteGroomingPhoto(it) },
            onDeleteGroomingVideo = { vm.deleteGroomingVideo(it) },
            onSaveGrooming = { coat, style, advice, notes, visible -> vm.saveGrooming(coat, style, advice, notes, visible) },
        )
    }
}

@Composable
private fun HeaderStat(label: String, value: String) {
    Column(
        Modifier.clip(RoundedCornerShape(13.dp)).background(Color.White.copy(alpha = 0.13f)).padding(horizontal = 11.dp, vertical = 7.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(value, color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        Text(label, color = Color(0xFFB9D4CE), fontSize = 10.5.sp)
    }
}

@Composable
private fun AppointmentCard(a: Appointment, overlap: String?, showGroomer: Boolean, onClick: () -> Unit) {
    ZzCard(onClick = onClick, modifier = Modifier.fillMaxWidth()) {
        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(
                Modifier.width(58.dp).clip(RoundedCornerShape(12.dp)).background(if (a.active) TealSoft else Color(0xFFEDF1EF)).padding(vertical = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(Format.timeOf(a.startAt), color = if (a.active) TealDeep else Ink2, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                Text("${a.durationMinutes}分钟", color = if (a.active) Teal else Muted, fontSize = 10.5.sp)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(a.petName, color = Ink, fontWeight = FontWeight.Bold, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Spacer(Modifier.width(6.dp))
                    ApptStatusBadge(a)
                }
                Spacer(Modifier.height(2.dp))
                Text(a.itemsText, color = Ink2, fontSize = 13.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.height(3.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "客户 ${a.customerName.ifBlank { "—" }}" + if (showGroomer) " · 美容师 ${a.groomerName?.ifBlank { null } ?: "未指派"}" else "",
                        color = Muted,
                        fontSize = 12.sp,
                        modifier = Modifier.weight(1f),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(Format.yuan(a.estimatedPriceCents), color = Muted, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                }
                if (showGroomer && a.source == "pwa" && a.status == "pending") {
                    Spacer(Modifier.height(2.dp))
                    Text("来自客户 App 的线上预约申请", color = WarnInk, fontSize = 11.5.sp)
                }
                if (!a.notes.isNullOrBlank()) {
                    Spacer(Modifier.height(2.dp))
                    Text("备注：${a.notes}", color = Muted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (overlap != null) {
                    Spacer(Modifier.height(4.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Default.Warning, contentDescription = null, tint = WarnInk, modifier = Modifier.size(13.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(overlap, color = WarnInk, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            Spacer(Modifier.width(4.dp))
            Icon(Icons.Default.KeyboardArrowRight, contentDescription = null, tint = Color(0xFFB7C2BE))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ApptDetailSheet(
    a: Appointment,
    isFront: Boolean,
    currentUserId: Int,
    loading: Boolean,
    busy: Boolean,
    overlap: String?,
    groomers: List<GroomerOpt>,
    groomingRecord: GroomingRecordUi?,
    groomingLoading: Boolean,
    groomingSaving: Boolean,
    groomingPhotos: List<PendingPhoto>,
    groomingVideos: List<com.zhuazhua.staff.util.PendingVideo>,
    groomingMediaBusy: Boolean,
    onDismiss: () -> Unit,
    onAction: (String, Int?, String?) -> Unit,
    onReschedule: (String, String, Int?, Boolean) -> Unit,
    onDial: (String) -> Unit,
    onAddGroomingPhotos: (List<Uri>) -> Unit,
    onAddGroomingVideo: (Uri) -> Unit,
    onRemoveGroomingPhoto: (Int) -> Unit,
    onRemoveGroomingVideo: (Int) -> Unit,
    onDeleteGroomingPhoto: (Int) -> Unit,
    onDeleteGroomingVideo: (Int) -> Unit,
    onSaveGrooming: (String, String, String, String, Boolean) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var confirmNoShow by remember { mutableStateOf(false) }
    var confirmCancel by remember { mutableStateOf(false) }
    var cancelReason by remember(a.id) { mutableStateOf("") }
    var rescheduleOpen by remember { mutableStateOf(false) }
    var assignGroomerId by remember(a.id, a.groomerId) { mutableStateOf(a.groomerId) }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = Bg) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().padding(horizontal = 18.dp).padding(bottom = 26.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                ZzAvatar(a.petName)
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(a.petName, color = Ink, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.width(8.dp))
                        ApptStatusBadge(a)
                    }
                    Spacer(Modifier.height(2.dp))
                    Text(
                        listOf(Format.speciesLabel(a.petSpecies), a.petBreed.orEmpty()).filter { it.isNotBlank() }.joinToString(" · ").ifEmpty { "宠物" },
                        color = Muted,
                        fontSize = 12.5.sp,
                    )
                }
                if (loading) CircularProgressIndicator(Modifier.size(18.dp), color = Teal, strokeWidth = 2.dp)
            }

            Spacer(Modifier.height(12.dp))
            ZzCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(14.dp)) {
                    DetailRow("时间") {
                        Text(
                            "${Format.monthDayLabel(a.startAt.take(10))} ${Format.weekdayShort(a.startAt.take(10))} ${Format.timeOf(a.startAt)}–${Format.endTimeLabel(a.startAt, a.durationMinutes)}",
                            color = Ink,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text("约 ${a.durationMinutes} 分钟", color = Muted, fontSize = 12.sp)
                    }
                    DetailRow("客户") {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(a.customerName.ifBlank { "—" }, color = Ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                                if (a.customerPhone.isNotBlank()) Text(a.customerPhone, color = Ink2, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
                            }
                            if (a.customerPhone.isNotBlank()) {
                                FilledTonalButton(
                                    onClick = { onDial(a.customerPhone) },
                                    shape = RoundedCornerShape(999.dp),
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                                    modifier = Modifier.height(34.dp),
                                ) {
                                    Icon(Icons.Default.Call, contentDescription = null, modifier = Modifier.size(15.dp), tint = TealDeep)
                                    Spacer(Modifier.width(4.dp))
                                    Text("拨打", color = TealDeep, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                    DetailRow("美容师") {
                        Text(a.groomerName?.ifBlank { null } ?: "未指派", color = Ink, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                    }
                    DetailRow("服务项目") {
                        a.items.forEach { it ->
                            Row(Modifier.fillMaxWidth().padding(vertical = 1.dp)) {
                                Text(it.displayName, color = Ink, fontSize = 13.5.sp, modifier = Modifier.weight(1f))
                                Text(Format.yuan(it.priceCents), color = Ink2, fontSize = 13.sp)
                            }
                        }
                        if (a.items.isEmpty()) Text("—", color = Ink, fontSize = 14.sp)
                    }
                    DetailRow("预估金额") {
                        Text(Format.yuan(a.estimatedPriceCents), color = ApricotInk, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                    }
                    if (!a.notes.isNullOrBlank()) DetailRow("备注") { Text(a.notes ?: "", color = Ink, fontSize = 14.sp, lineHeight = 20.sp) }
                    if (!a.convertedOrderNo.isNullOrBlank()) DetailRow("关联订单") { Text(a.convertedOrderNo ?: "", color = Ink, fontSize = 13.5.sp) }
                    if (!a.cancelReason.isNullOrBlank()) DetailRow("取消原因") { Text(a.cancelReason ?: "", color = DangerInk, fontSize = 13.5.sp) }
                    if (overlap != null) {
                        DetailRow("提示") {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Default.Warning, contentDescription = null, tint = WarnInk, modifier = Modifier.size(14.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(overlap, color = WarnInk, fontSize = 13.sp)
                            }
                        }
                    }
                }
            }

            if (isFront && a.status in listOf("pending", "booked") && groomers.isNotEmpty()) {
                Spacer(Modifier.height(10.dp))
                FieldLabel("指派美容师（确认预约/改期时生效）")
                val noAssign = "暂不指派"
                val names = listOf(noAssign) + groomers.map { it.name }
                val selectedName = groomers.firstOrNull { it.id == assignGroomerId }?.name ?: noAssign
                ChoiceRow(names, selectedName, onSelect = { name ->
                    assignGroomerId = if (name == noAssign) null else groomers.firstOrNull { it.name == name }?.id
                })
            }

            Spacer(Modifier.height(14.dp))
            when (a.status) {
                "pending" -> {
                    PrimaryButton("确认预约", { onAction("confirm", assignGroomerId, null) }, Modifier.fillMaxWidth(), enabled = !busy, busy = busy)
                    Spacer(Modifier.height(8.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (isFront) SecondaryButton("改期", { rescheduleOpen = true }, Modifier.weight(1f), enabled = !busy)
                        SecondaryButton("取消预约", { confirmCancel = true }, Modifier.weight(1f), enabled = !busy, danger = true)
                        SecondaryButton("标记爽约", { confirmNoShow = true }, Modifier.weight(1f), enabled = !busy, danger = true)
                    }
                }
                "booked" -> {
                    PrimaryButton("到店签到", { onAction("arrived", null, null) }, Modifier.fillMaxWidth(), enabled = !busy, busy = busy)
                    Spacer(Modifier.height(8.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SecondaryButton("直接开始服务", { onAction("in_service", null, null) }, Modifier.weight(1f), enabled = !busy)
                        if (isFront) SecondaryButton("改期", { rescheduleOpen = true }, Modifier.weight(1f), enabled = !busy)
                        SecondaryButton("取消预约", { confirmCancel = true }, Modifier.weight(1f), enabled = !busy, danger = true)
                    }
                    Spacer(Modifier.height(8.dp))
                    if (isFront) SecondaryButton("标记爽约", { confirmNoShow = true }, Modifier.fillMaxWidth(), enabled = !busy, danger = true)
                }
                "arrived" -> {
                    PrimaryButton("开始服务", { onAction("in_service", null, null) }, Modifier.fillMaxWidth(), enabled = !busy, busy = busy)
                    Spacer(Modifier.height(8.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SecondaryButton("取消预约", { confirmCancel = true }, Modifier.weight(1f), enabled = !busy, danger = true)
                        if (isFront) SecondaryButton("标记爽约", { confirmNoShow = true }, Modifier.weight(1f), enabled = !busy, danger = true)
                    }
                }
                "in_service" -> {
                    Button(
                        onClick = { onAction("completed", null, null) },
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth().height(50.dp),
                        shape = RoundedCornerShape(16.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = OkColor, contentColor = Color.White),
                    ) {
                        if (busy) {
                            CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                            Spacer(Modifier.width(8.dp))
                        }
                        Text("完成服务", color = Color.White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    }
                }
                else -> {
                    Text(
                        "该预约已结束（${a.statusLabel.ifBlank { a.status }}）",
                        color = Muted,
                        fontSize = 13.sp,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                    )
                }
            }

            if (groomingRecord != null || a.status == "in_service" || a.status == "completed") {
                Spacer(Modifier.height(16.dp))
                val editable = a.status in listOf("in_service", "completed") && (isFront || a.groomerId == currentUserId)
                GroomingPanel(
                    editable = editable,
                    record = groomingRecord,
                    loading = groomingLoading,
                    saving = groomingSaving,
                    photos = groomingPhotos,
                    videos = groomingVideos,
                    mediaBusy = groomingMediaBusy,
                    onAddPhotos = onAddGroomingPhotos,
                    onAddVideo = onAddGroomingVideo,
                    onRemovePhoto = onRemoveGroomingPhoto,
                    onRemoveVideo = onRemoveGroomingVideo,
                    onDeletePhoto = onDeleteGroomingPhoto,
                    onDeleteVideo = onDeleteGroomingVideo,
                    onSave = onSaveGrooming,
                )
            }
        }
    }

    if (confirmNoShow) {
        AlertDialog(
            onDismissRequest = { confirmNoShow = false },
            containerColor = Color.White,
            title = { Text("标记爽约", fontWeight = FontWeight.Bold) },
            text = { Text("确认将 ${Format.timeOf(a.startAt)} ${a.petName} 的预约标记为爽约？该操作会记录到客户档案。") },
            confirmButton = {
                TextButton(onClick = { confirmNoShow = false; onAction("no_show", null, null) }) {
                    Text("确认爽约", color = Danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = { TextButton(onClick = { confirmNoShow = false }) { Text("取消", color = Ink2) } },
        )
    }
    if (confirmCancel) {
        AlertDialog(
            onDismissRequest = { confirmCancel = false },
            containerColor = Color.White,
            title = { Text("取消预约", fontWeight = FontWeight.Bold) },
            text = {
                Column {
                    Text("确认取消 ${a.petName} 在 ${Format.shortDateTime(a.startAt)} 的预约？取消后会通知客户。", color = Ink2, fontSize = 13.sp)
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = cancelReason,
                        onValueChange = { cancelReason = it },
                        modifier = Modifier.fillMaxWidth(),
                        placeholder = { Text("取消原因（选填）", fontSize = 13.sp) },
                        shape = RoundedCornerShape(12.dp),
                        singleLine = true,
                    )
                }
            },
            confirmButton = {
                TextButton(
                    onClick = { confirmCancel = false; onAction("cancel", null, cancelReason.trim().ifBlank { null }) },
                    enabled = !busy,
                ) { Text("确认取消预约", color = Danger, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { confirmCancel = false }) { Text("再想想", color = Ink2) } },
        )
    }
    if (rescheduleOpen) {
        var date by remember(a.id) { mutableStateOf(a.startAt.take(10)) }
        var time by remember(a.id) { mutableStateOf(Format.timeOf(a.startAt)) }
        var gid by remember(a.id) { mutableStateOf(a.groomerId) }
        var applyGroomer by remember(a.id) { mutableStateOf(false) }
        AlertDialog(
            onDismissRequest = { rescheduleOpen = false },
            containerColor = Color.White,
            title = { Text("预约改期", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
            text = {
                Column {
                    OutlinedTextField(
                        value = date,
                        onValueChange = { date = it },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        label = { Text("新日期 YYYY-MM-DD", fontSize = 12.sp) },
                        shape = RoundedCornerShape(12.dp),
                    )
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = time,
                        onValueChange = { time = it },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        label = { Text("新时间 HH:mm", fontSize = 12.sp) },
                        shape = RoundedCornerShape(12.dp),
                    )
                    if (groomers.isNotEmpty()) {
                        Spacer(Modifier.height(8.dp))
                        val noChange = "不更改美容师"
                        val names = listOf(noChange) + groomers.map { it.name }
                        val selectedName = if (applyGroomer) groomers.firstOrNull { it.id == gid }?.name ?: noChange else noChange
                        FieldLabel("美容师")
                        ChoiceRow(names, selectedName, onSelect = { name ->
                            if (name == noChange) {
                                applyGroomer = false
                            } else {
                                groomers.firstOrNull { it.name == name }?.let {
                                    gid = it.id
                                    applyGroomer = true
                                }
                            }
                        })
                    }
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        onReschedule(date.trim(), time.trim(), gid, applyGroomer)
                        rescheduleOpen = false
                    },
                    enabled = !busy,
                ) { Text("确认改期", color = TealDeep, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { rescheduleOpen = false }) { Text("取消", color = Ink2) } },
        )
    }
}

private val OkColor = Color(0xFF1F8F5F)
