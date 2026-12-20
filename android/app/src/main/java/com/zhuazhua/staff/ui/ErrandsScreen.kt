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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zhuazhua.staff.ui.theme.ApricotInk
import com.zhuazhua.staff.ui.theme.ApricotSoft
import com.zhuazhua.staff.ui.theme.Bg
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ErrandsScreen(role: String = "frontdesk", onBack: () -> Unit, vm: ErrandsViewModel = viewModel()) {
    val tasks by vm.tasks.collectAsStateWithLifecycle()
    val loading by vm.loading.collectAsStateWithLifecycle()
    val refreshing by vm.refreshing.collectAsStateWithLifecycle()
    val error by vm.error.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val filter by vm.filter.collectAsStateWithLifecycle()
    val staff by vm.staff.collectAsStateWithLifecycle()
    val staffLoading by vm.staffLoading.collectAsStateWithLifecycle()
    val ctx = LocalContext.current
    val isFront = role != "groomer"
    var assignTarget by remember { mutableStateOf<ErrandTask?>(null) }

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
    LaunchedEffect(assignTarget) {
        if (assignTarget != null) vm.loadStaff()
    }

    Column(Modifier.fillMaxSize().background(Bg)) {
        ScreenHeader(
            "上门任务",
            if (isFront) "上门接宠 / 送宠与商品配送，指派员工并跟踪完成" else "仅显示分配给你的上门取送与配送任务",
            onBack = onBack,
        )
        val labels = listOf("待完成", "已完成", "全部")
        val keys = listOf("pending", "done", "all")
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
                    loading && tasks.isEmpty() -> item { LoadingBox() }
                    error != null && tasks.isEmpty() -> item {
                        ErrorBanner(error ?: "", onRetry = { vm.load() })
                    }
                    tasks.isEmpty() -> item {
                        EmptyState(
                            when (filter) {
                                "pending" -> "没有待完成的上门任务"
                                "done" -> "暂无已完成的上门任务"
                                else -> "暂无上门任务"
                            },
                            when {
                                !isFront -> "有上门任务分配给你后会显示在这里，下拉可刷新"
                                filter == "pending" -> "客户预约上门取送、寄养取送或商品送货后会自动生成任务"
                                else -> "下拉可刷新"
                            },
                        )
                    }
                    else -> {
                        if (error != null) item { ErrorBanner(error ?: "", onRetry = { vm.load() }) }
                        item {
                            Text(
                                "共 ${tasks.size} 项" + if (isFront) " · 老板/前台可指派员工" else "",
                                color = Muted,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(start = 2.dp),
                            )
                        }
                        items(tasks, key = { it.id }) { t ->
                            ErrandCard(
                                t = t,
                                isFront = isFront,
                                busy = busy,
                                onComplete = { vm.complete(t) },
                                onAssign = { assignTarget = t },
                            )
                        }
                    }
                }
            }
        }
    }

    assignTarget?.let { t ->
        AlertDialog(
            onDismissRequest = { if (!busy) assignTarget = null },
            containerColor = Color.White,
            title = { Text("指派上门员工", fontWeight = FontWeight.Bold, fontSize = 17.sp) },
            text = {
                Column {
                    Text(
                        "${t.kindLabel.ifBlank { "上门任务" }} · ${t.customerName}" + if (t.petName.isNotBlank()) " · ${t.petName}" else "",
                        color = Ink2,
                        fontSize = 13.sp,
                    )
                    if (t.at.isNotBlank() || t.addressText.isNotBlank()) {
                        Text(
                            listOf(Format.shortDateTime(t.at).takeIf { it.isNotBlank() }, t.addressText.takeIf { it.isNotBlank() })
                                .filterNotNull().joinToString(" · "),
                            color = Muted,
                            fontSize = 12.sp,
                        )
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
                                val current = s.id == t.errandStaffId
                                SecondaryButton(
                                    "${s.name}（${Format.roleLabel(s.role)}）" + if (current) " · 当前" else "",
                                    { vm.assign(t, s.id); assignTarget = null },
                                    Modifier.fillMaxWidth(),
                                    enabled = !busy,
                                )
                            }
                            if (t.errandStaffId != null) {
                                SecondaryButton(
                                    "取消指派",
                                    { vm.assign(t, null); assignTarget = null },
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
                TextButton(onClick = { assignTarget = null }, enabled = !busy) {
                    Text("关闭", color = Ink2)
                }
            },
        )
    }
}

@Composable
private fun ErrandCard(t: ErrandTask, isFront: Boolean, busy: Boolean, onComplete: () -> Unit, onAssign: () -> Unit) {
    val pending = t.status == "pending"
    val ctx = LocalContext.current
    ZzCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                MiniTag(
                    t.kindLabel.ifBlank {
                        when (t.kind) {
                            "pickup" -> "上门接宠"
                            "dropoff" -> "上门送宠"
                            "delivery" -> "商品配送"
                            else -> t.kind
                        }
                    },
                    when (t.kind) {
                        "pickup" -> TealSoft
                        "dropoff" -> ApricotSoft
                        else -> WarnSoft
                    },
                    when (t.kind) {
                        "pickup" -> TealDeep
                        "dropoff" -> ApricotInk
                        else -> WarnInk
                    },
                )
                MiniTag("${t.sourceLabel.ifBlank { t.source }}", Color(0xFFF1F5F3), Ink2)
                Spacer(Modifier.weight(1f))
                MiniTag(if (pending) "待完成" else "已完成", if (pending) WarnSoft else OkSoft, if (pending) WarnInk else OkInk)
            }
            if (t.extra.isNotBlank()) {
                Text(t.extra, color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("客户：${t.customerName}", color = Ink2, fontSize = 12.5.sp)
                if (t.customerPhone.isNotBlank()) {
                    Spacer(Modifier.width(8.dp))
                    Text(
                        t.customerPhone,
                        color = TealDeep,
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.clickable { dialPhone(ctx, t.customerPhone) },
                    )
                }
            }
            if (t.petName.isNotBlank()) Text("宠物：${t.petName}", color = Ink2, fontSize = 12.5.sp)
            if (t.at.isNotBlank()) Text("时间：${Format.shortDateTime(t.at)}", color = Ink2, fontSize = 12.5.sp)
            Text("地址：${t.addressText.ifBlank { "未填写" }}", color = Ink2, fontSize = 12.5.sp)
            Text(
                "费用：${Format.yuan(t.feeCents)}" + if (!t.refNo.isNullOrBlank()) " · 单号 ${t.refNo}" else "",
                color = Ink2,
                fontSize = 12.5.sp,
            )
            Text(
                "负责员工：${t.errandStaffName ?: "未指派"}",
                color = if (t.errandStaffId == null) WarnInk else Ink2,
                fontSize = 12.5.sp,
            )
            if (!pending && !t.doneAt.isNullOrBlank()) {
                Text("完成时间：${Format.shortDateTime(t.doneAt)}", color = Muted, fontSize = 12.sp)
            }
            if (pending) {
                Spacer(Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PrimaryButton("完成", onComplete, Modifier.weight(1f), enabled = !busy)
                    if (isFront) SecondaryButton("指派", onAssign, Modifier.weight(1f), enabled = !busy)
                }
            }
        }
    }
}
