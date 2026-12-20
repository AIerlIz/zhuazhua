package com.zhuazhua.staff.ui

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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zhuazhua.staff.data.Session
import com.zhuazhua.staff.ui.theme.Apricot
import com.zhuazhua.staff.ui.theme.ApricotInk
import com.zhuazhua.staff.ui.theme.ApricotSoft
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.Blue
import com.zhuazhua.staff.ui.theme.BlueSoft
import com.zhuazhua.staff.ui.theme.CardBorder
import com.zhuazhua.staff.ui.theme.Danger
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
import com.zhuazhua.staff.util.Format

data class WorkTile(val key: String, val label: String, val desc: String, val icon: ImageVector, val tint: Color, val bg: Color, val badge: String? = null)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(session: Session, onOpen: (String) -> Unit, vm: HomeViewModel = viewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    val user = session.user
    val role = user?.role ?: "groomer"
    val isGroomer = role == "groomer"
    val lifecycleOwner = LocalLifecycleOwner.current
    var firstResume by remember { mutableStateOf(true) }
    LaunchedEffect(role) { vm.load(role) }
    DisposableEffect(lifecycleOwner) {
        val obs = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                if (firstResume) firstResume = false else vm.load(role)
            }
        }
        lifecycleOwner.lifecycle.addObserver(obs)
        onDispose { lifecycleOwner.lifecycle.removeObserver(obs) }
    }

    val tiles = if (isGroomer) listOf(
        WorkTile("appointments", "我的预约", "到店签到 / 服务 / 完成 / 洗护记录", Icons.Default.DateRange, TealDeep, TealSoft, state.todayPending?.takeIf { it > 0 }?.toString()),
        WorkTile("boardings", "寄养照护", "在住宠物护理记录（照片/视频）", Icons.Default.Home, ApricotInk, ApricotSoft, state.inHouse?.takeIf { it > 0 }?.toString()),
        WorkTile("errands", "上门任务", "接宠 / 送宠 / 商品配送（仅分配给我的）", Icons.Default.Place, Purple, PurpleSoft, state.pendingErrands?.takeIf { it > 0 }?.toString()),
    ) else listOf(
        WorkTile("appointments", "预约管理", "新建 / 确认 / 指派 / 改期 / 洗护", Icons.Default.DateRange, TealDeep, TealSoft, state.todayPending?.takeIf { it > 0 }?.toString()),
        WorkTile("pos", "收银台", "开单 / 优惠抹零 / 组合支付 / 挂单", Icons.Default.ShoppingCart, ApricotInk, ApricotSoft),
        WorkTile("boardings", "寄养照护", "确认排笼 / 入住 / 护理记录 / 退房结算", Icons.Default.Home, OkInk, OkSoft, state.inHouse?.takeIf { it > 0 }?.toString()),
        WorkTile("errands", "上门任务", "上门接宠 / 送宠 / 商品配送", Icons.Default.Place, Purple, PurpleSoft, state.pendingErrands?.takeIf { it > 0 }?.toString()),
        WorkTile("goods_orders", "线上商品订单", "待付款收款 / 取消 / 指派配送", Icons.Default.ShoppingCart, Blue, BlueSoft, state.pendingGoodsOrders?.takeIf { it > 0 }?.toString()),
        WorkTile("memberships", "会员卡", "开卡 / 续费 / 升级 / 线上收款", Icons.Default.Star, TealDeep, Color(0xFFEAF4F1), state.pendingMemberOrders?.takeIf { it > 0 }?.toString()),
        WorkTile("redemptions", "积分兑换核销", "扫码核销 / 取消兑换", Icons.Default.Search, ApricotInk, ApricotSoft, state.pendingRedemptions?.takeIf { it > 0 }?.toString()),
        WorkTile("customers", "客户与宠物", "客户档案 / 宠物体重 / 默认美容师", Icons.Default.Person, TealDeep, TealSoft),
        WorkTile("inventory", "商品与库存", "扫码入库 / 盘点 / 报损 / 查价", Icons.Default.List, WarnInk, Color(0xFFFFF3E2), ((state.lowStock ?: 0) + (state.expiring ?: 0)).takeIf { it > 0 }?.toString()),
    )

    Column(Modifier.fillMaxSize().background(Bg)) {
        Box(
            Modifier.fillMaxWidth().clip(HeaderShape).background(headerBrush()).statusBarsPadding()
                .padding(start = 18.dp, end = 18.dp, top = 16.dp, bottom = 18.dp),
        ) {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    ZzAvatar(user?.name ?: "员", bg = Apricot, fg = Color.White, size = 44.dp)
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text("你好，${user?.name ?: "员工"}", color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.Bold)
                        Text(
                            "${Format.roleLabel(role)} · ${Format.dateLabel(Format.todayStr())}" + (session.store?.name?.takeIf { it.isNotBlank() }?.let { " · $it" } ?: ""),
                            color = Color(0xFFB9D4CE),
                            fontSize = 12.sp,
                        )
                    }
                }
                if (!isGroomer) {
                    Spacer(Modifier.height(14.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        HomeStat("今日预约", state.todayAppts?.toString() ?: "–", Modifier.weight(1f))
                        HomeStat("今日待办", state.todayPending?.toString() ?: "–", Modifier.weight(1f))
                        HomeStat("在住寄养", state.inHouse?.toString() ?: "–", Modifier.weight(1f))
                        HomeStat("待收款", state.pendingMemberOrders?.toString() ?: "–", Modifier.weight(1f))
                    }
                }
            }
        }

        PullToRefreshBox(
            isRefreshing = state.refreshing,
            onRefresh = { vm.load(role, refresh = true) },
            modifier = Modifier.fillMaxSize().padding(top = 8.dp),
        ) {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (state.error != null) item { ErrorBanner(state.error ?: "", onRetry = { vm.load(role) }) }
                item { SectionTitle("工作台") }
                tiles.chunked(2).forEach { pair ->
                    item {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            pair.forEach { t -> WorkTileCard(t, Modifier.weight(1f)) { onOpen(t.key) } }
                            if (pair.size == 1) Spacer(Modifier.weight(1f))
                        }
                    }
                }
                if (!isGroomer) {
                    item { SectionTitle("待办提醒", Modifier.padding(top = 6.dp)) }
                    item {
                        ZzCard(Modifier.fillMaxWidth()) {
                            Column(Modifier.padding(vertical = 4.dp)) {
                                TodoRow("今日预约待处理", state.todayPending, "appointments", onOpen)
                                TodoRow("待确认的寄养预约", state.pendingBoardings, "boardings", onOpen)
                                TodoRow("待完成的上门任务", state.pendingErrands, "errands", onOpen)
                                TodoRow("待收款的线上商品订单", state.pendingGoodsOrders, "goods_orders", onOpen)
                                TodoRow("待收款的会员卡订单（含线上）", state.pendingMemberOrders, "memberships", onOpen)
                                TodoRow("待核销的积分兑换", state.pendingRedemptions, "redemptions", onOpen)
                                val alertCount = (state.lowStock ?: 0) + (state.expiring ?: 0)
                                TodoRow("库存预警（低库存 / 临期）", alertCount.takeIf { state.lowStock != null }, "inventory", onOpen, "低库存 ${state.lowStock ?: "–"} · 临期 ${state.expiring ?: "–"}")
                            }
                        }
                    }
                    item {
                        InfoNotice("报表、提成、员工管理、设置、备份与退单/补打小票请在电脑网页端操作；App 专注门店高频操作。", Modifier.padding(top = 4.dp))
                    }
                } else {
                    item {
                        InfoNotice("这里只显示分配给你的预约、在住寄养单、上门任务及你的业绩；「我的」中可查看提成与修改密码。", Modifier.padding(top = 4.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun HomeStat(label: String, value: String, modifier: Modifier = Modifier) {
    Column(
        modifier.clip(RoundedCornerShape(13.dp)).background(Color.White.copy(alpha = 0.13f)).padding(horizontal = 8.dp, vertical = 7.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(value, color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.Bold)
        Text(label, color = Color(0xFFB9D4CE), fontSize = 10.5.sp)
    }
}

@Composable
private fun WorkTileCard(t: WorkTile, modifier: Modifier = Modifier, onClick: () -> Unit) {
    ZzCard(modifier = modifier, onClick = onClick) {
        Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(38.dp).clip(RoundedCornerShape(11.dp)).background(t.bg), contentAlignment = Alignment.Center) {
                    Icon(t.icon, contentDescription = null, tint = t.tint, modifier = Modifier.size(21.dp))
                }
                Spacer(Modifier.weight(1f))
                if (!t.badge.isNullOrBlank()) MiniTag(t.badge, Color(0xFFFDE8E8), Danger)
            }
            Text(t.label, color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            Text(t.desc, color = Muted, fontSize = 11.5.sp, lineHeight = 16.sp)
        }
    }
}

@Composable
private fun TodoRow(label: String, count: Int?, openKey: String, onOpen: (String) -> Unit, extra: String? = null) {
    Row(
        Modifier.fillMaxWidth().clickable { onOpen(openKey) }.padding(horizontal = 14.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
            if (!extra.isNullOrBlank()) Text(extra, color = Muted, fontSize = 11.5.sp)
        }
        val n = count ?: 0
        if (n > 0) MiniTag("$n 项待处理", Color(0xFFFFF0DC), WarnInk) else MiniTag("已清", Color(0xFFE7F3EE), TealDeep)
    }
}
