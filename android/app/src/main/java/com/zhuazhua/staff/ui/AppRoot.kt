package com.zhuazhua.staff.ui

import android.app.Application
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DateRange
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.HasDefaultViewModelProviderFactory
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.CreationExtras
import androidx.lifecycle.viewmodel.MutableCreationExtras
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner
import androidx.lifecycle.viewmodel.compose.viewModel
import com.zhuazhua.staff.data.Session
import com.zhuazhua.staff.ui.theme.Bg
import com.zhuazhua.staff.ui.theme.CardBorder
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.Teal
import com.zhuazhua.staff.ui.theme.TealDark
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.ui.theme.TealSoft
import com.zhuazhua.staff.ui.theme.ZhuazhuaTheme

@Composable
fun AppRoot(vm: AppViewModel = viewModel()) {
    val session by vm.session.collectAsStateWithLifecycle()
    ZhuazhuaTheme {
        Surface(Modifier.fillMaxSize(), color = Bg) {
            val s = session
            when {
                s == null -> SplashScreen()
                !s.loggedIn -> LoginScreen(vm, s.serverUrl)
                else -> MainScaffold(s, vm)
            }
        }
    }
}

@Composable
private fun SplashScreen() {
    Box(Modifier.fillMaxSize().background(Bg), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Box(
                Modifier
                    .size(64.dp)
                    .clip(RoundedCornerShape(20.dp))
                    .background(Brush.verticalGradient(listOf(Color(0xFF1F5E56), TealDark))),
                contentAlignment = Alignment.Center,
            ) {
                PawMark(color = Color(0xFFF5A04A), modifier = Modifier.size(38.dp))
            }
            Spacer(Modifier.height(12.dp))
            Text("爪爪宠物员工端", color = Ink, fontWeight = FontWeight.Bold, fontSize = 16.sp)
        }
    }
}

// 每个登录会话（服务器 + 令牌）使用独立的 ViewModelStore：退出/换账号/换服务器后旧页面的
// ViewModel（列表、弹层、待上传照片等）随 store 一起清空，不会泄露给下一个登录用户。
// 必须同时提供 HasDefaultViewModelProviderFactory：页面里的 ViewModel 都是 AndroidViewModel，
// 只实现 ViewModelStoreOwner 时 Compose 会退回无参反射构造，导致登录后立即崩溃。
private class SessionViewModelStoreOwner(private val app: Application) :
    ViewModelStoreOwner, HasDefaultViewModelProviderFactory {
    override val viewModelStore = ViewModelStore()
    override val defaultViewModelProviderFactory: ViewModelProvider.Factory =
        ViewModelProvider.AndroidViewModelFactory.getInstance(app)
    override val defaultViewModelCreationExtras: CreationExtras
        get() = MutableCreationExtras().apply {
            set(ViewModelProvider.AndroidViewModelFactory.APPLICATION_KEY, app)
        }
}

@Composable
private fun MainScaffold(session: Session, appVm: AppViewModel) {
    val role = session.user?.role ?: "groomer"
    val isGroomer = role == "groomer"
    val tabs = if (isGroomer) {
        listOf(Triple("home", "工作台", Icons.Default.List), Triple("appointments", "预约", Icons.Default.DateRange), Triple("boardings", "寄养", Icons.Default.Home), Triple("profile", "我的", Icons.Default.Person))
    } else {
        listOf(
            Triple("home", "工作台", Icons.Default.List),
            Triple("appointments", "预约", Icons.Default.DateRange),
            Triple("pos", "收银", Icons.Default.ShoppingCart),
            Triple("boardings", "寄养", Icons.Default.Home),
            Triple("profile", "我的", Icons.Default.Person),
        )
    }
    var tab by rememberSaveable(session.token) { mutableIntStateOf(0) }
    var feature by rememberSaveable(session.token) { mutableStateOf<String?>(null) }
    val app = LocalContext.current.applicationContext as Application
    val sessionVmOwner = remember(session.serverUrl, session.token, app) {
        SessionViewModelStoreOwner(app)
    }
    DisposableEffect(sessionVmOwner) {
        onDispose { sessionVmOwner.viewModelStore.clear() }
    }

    fun openWork(key: String) {
        val idx = tabs.indexOfFirst { it.first == key }
        if (idx >= 0) {
            tab = idx
            feature = null
        } else feature = key
    }

    BackHandler(enabled = feature != null) { feature = null }

    CompositionLocalProvider(LocalViewModelStoreOwner provides sessionVmOwner) {
        val activeFeature = feature
        if (activeFeature != null) {
            val back = { feature = null }
            Box(Modifier.fillMaxSize().background(Bg)) {
                when (activeFeature) {
                    "errands" -> ErrandsScreen(role = role, onBack = back)
                    "goods_orders" -> GoodsOrdersScreen(role = role, onBack = back)
                    "memberships" -> MembershipsScreen(onBack = back)
                    "redemptions" -> RedemptionsScreen(onBack = back)
                    "customers" -> CustomersScreen(onBack = back)
                    "inventory" -> InventoryScreen(onBack = back)
                    "order_history" -> OrderHistoryScreen(isOwner = role == "owner", onBack = back)
                    else -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Text("页面不存在", color = Muted)
                    }
                }
            }
            return@CompositionLocalProvider
        }
        Scaffold(
            containerColor = Bg,
            contentWindowInsets = WindowInsets(0, 0, 0, 0),
            bottomBar = {
                Column {
                    HorizontalDivider(color = CardBorder, thickness = 1.dp)
                    NavigationBar(
                        containerColor = Color.White,
                        tonalElevation = 0.dp,
                    ) {
                        tabs.forEachIndexed { i, (key, label, icon) ->
                            NavItem(label, icon, tab == i) { tab = i }
                        }
                    }
                }
            },
        ) { inner ->
            Box(Modifier.fillMaxSize().padding(inner)) {
                when (tabs.getOrNull(tab)?.first) {
                    "appointments" -> AppointmentsScreen(role = role, currentUserId = session.user?.id ?: 0)
                    "pos" -> PosScreen(role = role, onOpenHistory = { feature = "order_history" })
                    "boardings" -> BoardingsScreen(isGroomer = isGroomer)
                    "profile" -> ProfileScreen(session, appVm)
                    else -> HomeScreen(session = session, onOpen = { key -> openWork(key) })
                }
            }
        }
    }
}

@Composable
private fun androidx.compose.foundation.layout.RowScope.NavItem(
    label: String,
    icon: ImageVector,
    selected: Boolean,
    onClick: () -> Unit,
) {
    NavigationBarItem(
        selected = selected,
        onClick = onClick,
        icon = { Icon(icon, contentDescription = label, modifier = Modifier.size(22.dp)) },
        label = { Text(label, fontSize = 11.5.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium) },
        colors = NavigationBarItemDefaults.colors(
            selectedIconColor = TealDeep,
            selectedTextColor = TealDeep,
            indicatorColor = TealSoft,
            unselectedIconColor = Muted,
            unselectedTextColor = Muted,
        ),
    )
}
