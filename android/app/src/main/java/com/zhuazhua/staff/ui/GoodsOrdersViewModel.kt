package com.zhuazhua.staff.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.Net
import com.zhuazhua.staff.data.asItemList
import com.zhuazhua.staff.data.bool
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.intOrNull
import com.zhuazhua.staff.data.obj
import com.zhuazhua.staff.data.objList
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.data.strOrNull
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** 线上商品订单明细行（下单快照或 current_quote 重算行共用）。 */
data class GoodsOrderItem(
    val name: String,
    val spec: String,
    val unit: String,
    val qty: Int,
    val unitPriceCents: Int,
    val memberDiscountCents: Int,
    val lineAfterMemberCents: Int,
)

data class GoodsOrder(
    val id: Int,
    val orderNo: String,
    val customerName: String,
    val customerPhone: String,
    val petName: String,
    val deliveryType: String,
    val deliveryTypeLabel: String,
    val addressText: String,
    val deliveryAt: String,
    val deliveryStatus: String,
    val deliveryStatusLabel: String,
    val deliveryDoneAt: String?,
    val totalCents: Int,
    val itemsTotalCents: Int,
    val memberDiscountCents: Int,
    val subtotalCents: Int,
    val deliveryFeeCents: Int,
    val pointsEarned: Int,
    val status: String,
    val statusLabel: String,
    val itemCount: Int,
    val itemsSummary: String,
    val createdAt: String,
    val paidAt: String?,
    val paymentMethod: String?,
    val cancelledReason: String?,
    val source: String,
    val note: String?,
    val errandStaffId: Int?,
    val errandStaffName: String?,
    val orderId: Int?,
) {
    val isDelivery: Boolean get() = deliveryType == "delivery"
    val pending: Boolean get() = status == "pending_payment"
    val paid: Boolean get() = status == "paid"
    val cancelled: Boolean get() = status == "cancelled"
}

data class GoodsOrderQuote(
    val items: List<GoodsOrderItem>,
    val itemsTotalCents: Int,
    val memberDiscountCents: Int,
    val subtotalCents: Int,
    val deliveryFeeCents: Int,
    val totalCents: Int,
    val pointsEarned: Int,
    val stockOk: Boolean,
    val error: String?,
)

data class GoodsOrderDetail(
    val order: GoodsOrder,
    val items: List<GoodsOrderItem>,
    val currentQuote: GoodsOrderQuote?,
)

class GoodsOrdersViewModel(app: Application) : AndroidViewModel(app) {
    val orders = MutableStateFlow<List<GoodsOrder>>(emptyList())
    val total = MutableStateFlow(0)
    val loading = MutableStateFlow(false)
    val loadingMore = MutableStateFlow(false)
    val refreshing = MutableStateFlow(false)
    val error = MutableStateFlow<String?>(null)
    val busy = MutableStateFlow(false)
    val message = MutableStateFlow<String?>(null)
    val filter = MutableStateFlow("pending_payment") // pending_payment | paid | all
    val detailId = MutableStateFlow<Int?>(null)
    val detail = MutableStateFlow<GoodsOrderDetail?>(null)
    val detailLoading = MutableStateFlow(false)
    val methods = MutableStateFlow<List<String>>(emptyList())
    val staff = MutableStateFlow<List<ErrandStaff>>(emptyList())
    val staffLoading = MutableStateFlow(false)

    private var page = 1
    private var loadSeq = 0
    private val pageSize = 20

    init {
        load()
        loadMethods()
        loadStaff()
    }

    fun setFilter(key: String) {
        if (filter.value == key) return
        filter.value = key
        orders.value = emptyList()
        total.value = 0
        error.value = null
        load()
    }

    fun load(refresh: Boolean = false) {
        val seq = ++loadSeq
        val status = filter.value
        page = 1
        loading.value = orders.value.isEmpty() && !refresh
        refreshing.value = refresh
        error.value = null
        viewModelScope.launch {
            try {
                val (list, t) = fetchPage(status, 1)
                if (seq != loadSeq) return@launch
                orders.value = list
                total.value = t
            } catch (e: Exception) {
                if (seq != loadSeq) return@launch
                error.value = (e as? ApiException)?.message ?: "线上商品订单加载失败，请检查网络"
            } finally {
                if (seq == loadSeq) {
                    loading.value = false
                    refreshing.value = false
                }
            }
        }
    }

    fun loadMore() {
        if (loadingMore.value || loading.value || refreshing.value) return
        if (orders.value.size >= total.value) return
        val status = filter.value
        val nextPage = page + 1
        loadingMore.value = true
        viewModelScope.launch {
            try {
                val (list, t) = fetchPage(status, nextPage)
                if (status == filter.value) {
                    page = nextPage
                    val existing = orders.value.map { it.id }.toSet()
                    orders.value = orders.value + list.filter { it.id !in existing }
                    total.value = t
                }
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "加载更多失败"
            } finally {
                loadingMore.value = false
            }
        }
    }

    private suspend fun fetchPage(status: String, pg: Int): Pair<List<GoodsOrder>, Int> {
        // 服务端分页参数为 page/pageSize（兼容 page_size 别名），两个都带上以确保生效
        val sb = StringBuilder("/api/goods-orders?page=$pg&page_size=$pageSize&pageSize=$pageSize")
        if (status != "all") sb.append("&status=$status")
        val o = Net.getObj(sb.toString())
        val list = o.objList("items").map { parseOrder(it) }
        val t = o.int("total", list.size)
        return list to t
    }

    fun openDetail(id: Int) {
        detailId.value = id
        detail.value = null
        detailLoading.value = true
        viewModelScope.launch {
            try {
                val d = parseDetail(Net.getObj("/api/goods-orders/$id"))
                if (detailId.value == id) detail.value = d
            } catch (e: Exception) {
                if (detailId.value == id) {
                    message.value = (e as? ApiException)?.message ?: "订单详情加载失败"
                    detailId.value = null
                    detailLoading.value = false
                }
            } finally {
                if (detailId.value == id) detailLoading.value = false
            }
        }
    }

    /** 不闪屏刷新当前详情（回到前台、收款/取消/指派后）。 */
    fun refreshDetail() {
        val id = detailId.value ?: return
        viewModelScope.launch {
            runCatching { parseDetail(Net.getObj("/api/goods-orders/$id")) }
                .onSuccess { if (detailId.value == id) detail.value = it }
        }
    }

    fun closeDetail() {
        detailId.value = null
        detail.value = null
        detailLoading.value = false
    }

    fun loadMethods() {
        viewModelScope.launch {
            runCatching {
                Net.get("/api/payment-methods").asItemList()
                    .filter { it.bool("active", true) }
                    .mapNotNull { it.strOrNull("name") }
            }.onSuccess { list ->
                if (list.isNotEmpty() || methods.value.isEmpty()) {
                    methods.value = list.ifEmpty { listOf("现金") }
                }
            }
        }
    }

    fun loadStaff() {
        if (staffLoading.value) return
        staffLoading.value = true
        viewModelScope.launch {
            try {
                staff.value = Net.get("/api/errand-staff").asItemList().mapNotNull { o ->
                    val id = o.intOrNull("id") ?: return@mapNotNull null
                    val name = o.str("name")
                    if (name.isBlank()) null else ErrandStaff(id, name, o.str("role"))
                }
            } catch (_: Exception) {
                // 指派弹窗显示空列表与重试入口
            } finally {
                staffLoading.value = false
            }
        }
    }

    /** 门店收款：金额固定为 current_quote.total_cents，收款方式单选一次性付清。 */
    fun pay(orderId: Int, method: String, amountCents: Int) {
        if (busy.value) return
        busy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put(
                        "payments",
                        buildJsonArray {
                            add(
                                buildJsonObject {
                                    put("method_name", method)
                                    put("amount_cents", amountCents)
                                },
                            )
                        },
                    )
                }
                val r = Net.postObj("/api/goods-orders/$orderId/pay", body)
                val orderNo = r.obj("order")?.str("order_no")?.takeIf { it.isNotBlank() }
                message.value = "收款成功" + if (orderNo != null) "，已生成收银订单 $orderNo" else ""
                load()
                val updated = r.obj("goods_order")
                if (updated != null && updated.isNotEmpty()) {
                    runCatching { detail.value = parseDetail(updated) }
                }
                if (detail.value?.order?.paid != true) {
                    runCatching { detail.value = parseDetail(Net.getObj("/api/goods-orders/$orderId")) }
                }
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "收款失败，请重试"
                // 例如库存不足：刷新详情以展示最新的库存/应付提示
                refreshDetail()
            } finally {
                busy.value = false
            }
        }
    }

    fun cancel(orderId: Int, reason: String) {
        if (busy.value) return
        busy.value = true
        viewModelScope.launch {
            try {
                val r = Net.postObj(
                    "/api/goods-orders/$orderId/cancel",
                    buildJsonObject { put("reason", reason.trim().ifBlank { "门店取消" }) },
                )
                load()
                runCatching { detail.value = parseDetail(r) }
                if (detail.value?.order?.cancelled != true) {
                    runCatching { detail.value = parseDetail(Net.getObj("/api/goods-orders/$orderId")) }
                }
                message.value = "商品订单已取消，已通知客户"
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "取消失败，请重试"
            } finally {
                busy.value = false
            }
        }
    }

    /** 商品送货单指派配送员；staffId 传 null 表示取消指派。 */
    fun assignDelivery(orderId: Int, staffId: Int?) {
        if (busy.value) return
        busy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("kind", "delivery")
                    if (staffId != null) put("staff_id", staffId) else put("staff_id", JsonNull)
                }
                val r = Net.postObj("/api/errands/goods/$orderId/assign", body)
                message.value = if (staffId == null) {
                    "已取消配送指派"
                } else {
                    "已指派配送员：${r.strOrNull("errand_staff_name") ?: "所选员工"}"
                }
                load()
                runCatching { detail.value = parseDetail(Net.getObj("/api/goods-orders/$orderId")) }
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "指派失败，请重试"
            } finally {
                busy.value = false
            }
        }
    }

    fun clearMessage() {
        message.value = null
    }

    private fun parseItem(o: JsonObject): GoodsOrderItem {
        val qty = o.int("qty", 1)
        val unitPrice = o.int("unit_price_cents")
        return GoodsOrderItem(
            name = o.str("name"),
            spec = o.str("spec"),
            unit = o.str("unit").ifBlank { "件" },
            qty = qty,
            unitPriceCents = unitPrice,
            memberDiscountCents = o.int("member_discount_cents"),
            lineAfterMemberCents = o.int("line_after_member_cents", unitPrice * qty),
        )
    }

    private fun parseOrder(o: JsonObject): GoodsOrder {
        val status = o.str("status")
        val statusLabel = o.str("status_label").ifBlank {
            when (status) {
                "pending_payment" -> "待付款"
                "paid" -> "已付款"
                "cancelled" -> "已取消"
                else -> status
            }
        }
        val deliveryType = o.str("delivery_type")
        val deliveryStatus = o.str("delivery_status").ifBlank { "none" }
        return GoodsOrder(
            id = o.int("id"),
            orderNo = o.str("order_no"),
            customerName = o.str("customer_name"),
            customerPhone = o.str("customer_phone"),
            petName = o.str("pet_name"),
            deliveryType = deliveryType,
            deliveryTypeLabel = o.str("delivery_type_label").ifBlank { if (deliveryType == "delivery") "送货上门" else "到店自提" },
            addressText = o.str("address_text"),
            deliveryAt = o.str("delivery_at"),
            deliveryStatus = deliveryStatus,
            deliveryStatusLabel = o.str("delivery_status_label").ifBlank {
                when (deliveryStatus) {
                    "pending" -> "待送货"
                    "done" -> "已送达"
                    "none" -> "无需配送"
                    else -> deliveryStatus
                }
            },
            deliveryDoneAt = o.strOrNull("delivery_done_at"),
            totalCents = o.int("total_cents"),
            itemsTotalCents = o.int("items_total_cents"),
            memberDiscountCents = o.int("member_discount_cents"),
            subtotalCents = o.int("subtotal_cents"),
            deliveryFeeCents = o.int("delivery_fee_cents"),
            pointsEarned = o.int("points_earned"),
            status = status,
            statusLabel = statusLabel,
            itemCount = o.int("item_count"),
            itemsSummary = o.str("items_summary"),
            createdAt = o.str("created_at"),
            paidAt = o.strOrNull("paid_at"),
            paymentMethod = o.strOrNull("payment_method"),
            cancelledReason = o.strOrNull("cancelled_reason"),
            source = o.str("source"),
            note = o.strOrNull("note"),
            errandStaffId = o.intOrNull("errand_staff_id"),
            errandStaffName = o.strOrNull("errand_staff_name"),
            orderId = o.intOrNull("order_id"),
        )
    }

    private fun parseDetail(o: JsonObject): GoodsOrderDetail {
        val order = parseOrder(o)
        val items = o.objList("items").map { parseItem(it) }
        val q = o.obj("current_quote")
        val quote = if (q == null) null else GoodsOrderQuote(
            items = q.objList("items").map { parseItem(it) },
            itemsTotalCents = q.int("items_total_cents"),
            memberDiscountCents = q.int("member_discount_cents"),
            subtotalCents = q.int("subtotal_cents"),
            deliveryFeeCents = q.int("delivery_fee_cents"),
            totalCents = q.int("total_cents"),
            pointsEarned = q.int("points_earned"),
            stockOk = q.bool("stock_ok", true),
            error = q.strOrNull("error"),
        )
        return GoodsOrderDetail(
            order = order.copy(itemCount = if (order.itemCount > 0) order.itemCount else items.size),
            items = items,
            currentQuote = quote,
        )
    }
}
