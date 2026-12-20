package com.zhuazhua.staff.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.zhuazhua.staff.data.Net
import com.zhuazhua.staff.data.asItemList
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.objList
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.util.Format
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch

data class HomeState(
    val loading: Boolean = false,
    val refreshing: Boolean = false,
    val error: String? = null,
    val todayAppts: Int? = null,
    val todayPending: Int? = null,
    val pendingBoardings: Int? = null,
    val inHouse: Int? = null,
    val pendingMemberOrders: Int? = null,
    val pendingRedemptions: Int? = null,
    val lowStock: Int? = null,
    val expiring: Int? = null,
    val pendingErrands: Int? = null,
    val pendingGoodsOrders: Int? = null,
)

class HomeViewModel(app: Application) : AndroidViewModel(app) {
    val state = MutableStateFlow(HomeState())

    fun load(role: String, refresh: Boolean = false) {
        val today = Format.todayStr()
        state.value = state.value.copy(loading = state.value.todayAppts == null, refreshing = refresh, error = null)
        viewModelScope.launch {
            try {
                val isGroomer = role == "groomer"
                val apptPath = if (isGroomer) "/api/app/appointments?date=$today" else "/api/appointments?date=$today"
                val apptsDeferred = async { Net.get(apptPath).asItemList() }
                val inHouseDeferred = async {
                    runCatching { Net.get("/api/boardings?status=in_house").asItemList().size }.getOrNull()
                }
                val pendingBoardingsDeferred = async {
                    if (isGroomer) null else runCatching { Net.get("/api/boardings?status=pending").asItemList().size }.getOrNull()
                }
                val memberDeferred = async {
                    if (isGroomer) null else runCatching { Net.get("/api/member-orders?status=pending_payment").asItemList().size }.getOrNull()
                }
                val redeemDeferred = async {
                    if (isGroomer) null else runCatching { Net.get("/api/redemptions?status=pending").asItemList().size }.getOrNull()
                }
                val alertsDeferred = async {
                    if (isGroomer) null else runCatching {
                        val a = Net.getObj("/api/stock/alerts")
                        a.objList("low_stock").size to a.objList("expiring_batches").size
                    }.getOrNull()
                }
                val errandsDeferred = async {
                    runCatching { Net.get("/api/errands?status=pending").asItemList().size }.getOrNull()
                }
                val goodsOrdersDeferred = async {
                    if (isGroomer) null else runCatching {
                        Net.getObj("/api/goods-orders?status=pending_payment&page=1&page_size=1&pageSize=1").int("total")
                    }.getOrNull()
                }
                val appts = apptsDeferred.await()
                val active = appts.count { it.str("status") in listOf("pending", "booked", "arrived", "in_service") }
                val alerts = alertsDeferred.await()
                state.value = HomeState(
                    loading = false,
                    refreshing = false,
                    error = null,
                    todayAppts = appts.size,
                    todayPending = active,
                    pendingBoardings = pendingBoardingsDeferred.await(),
                    inHouse = inHouseDeferred.await(),
                    pendingMemberOrders = memberDeferred.await(),
                    pendingRedemptions = redeemDeferred.await(),
                    lowStock = alerts?.first,
                    expiring = alerts?.second,
                    pendingErrands = errandsDeferred.await(),
                    pendingGoodsOrders = goodsOrdersDeferred.await(),
                )
            } catch (e: Exception) {
                state.value = state.value.copy(
                    loading = false,
                    refreshing = false,
                    error = e.message ?: "加载失败，请检查网络",
                )
            }
        }
    }
}
