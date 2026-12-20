package com.zhuazhua.staff.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.Net
import com.zhuazhua.staff.data.asItemList
import com.zhuazhua.staff.data.dblOrNull
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.intOrNull
import com.zhuazhua.staff.data.objList
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.data.strOrNull
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.net.URLEncoder

data class PlanOpt(val id: Int, val name: String, val priceCents: Int, val level: Int, val durationMonths: Int?)
data class MembershipOpt(val id: Int, val petId: Int, val memberNo: String, val planId: Int, val planName: String, val expiresAt: String?)
data class CardQuote(
    val payload: JsonObject,
    val orderType: String,
    val planName: String,
    val originalCents: Int,
    val discountCents: Int,
    val payableCents: Int,
    val expiresText: String,
    val warnings: List<String>,
)

class MembershipsViewModel(app: Application) : AndroidViewModel(app) {
    val message = MutableStateFlow<String?>(null)
    val loading = MutableStateFlow(false)
    val busy = MutableStateFlow(false)
    val orders = MutableStateFlow<List<JsonObject>>(emptyList())
    val plans = MutableStateFlow<List<PlanOpt>>(emptyList())
    val methods = MutableStateFlow<List<String>>(emptyList())

    val customerQuery = MutableStateFlow("")
    val customers = MutableStateFlow<List<CustomerOpt>>(emptyList())
    val customer = MutableStateFlow<CustomerOpt?>(null)
    val petId = MutableStateFlow<Int?>(null)
    val orderType = MutableStateFlow("new")
    val planId = MutableStateFlow<Int?>(null)
    val memberships = MutableStateFlow<List<MembershipOpt>>(emptyList())
    val fromMembershipId = MutableStateFlow<Int?>(null)
    val quote = MutableStateFlow<CardQuote?>(null)
    val quoteError = MutableStateFlow("")
    val note = MutableStateFlow("")

    init {
        load()
        loadCatalog()
    }

    fun load() {
        loading.value = true
        viewModelScope.launch {
            try {
                orders.value = Net.get("/api/member-orders?status=pending_payment").asItemList()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "待收款订单加载失败"
            } finally {
                loading.value = false
            }
        }
    }

    fun loadCatalog() {
        viewModelScope.launch {
            runCatching {
                plans.value = Net.get("/api/member-plans").asItemList().map { p ->
                    PlanOpt(
                        id = p.int("id"),
                        name = p.str("name"),
                        priceCents = p.int("price_cents"),
                        level = p.int("level"),
                        durationMonths = p.intOrNull("duration_months"),
                    )
                }
                methods.value = Net.get("/api/payment-methods").asItemList().mapNotNull { it.strOrNull("name") }.ifEmpty { listOf("现金") }
            }
        }
    }

    fun searchCustomers(q: String) {
        customerQuery.value = q
        viewModelScope.launch {
            runCatching {
                val enc = URLEncoder.encode(q.trim(), "UTF-8")
                customers.value = Net.get("/api/customers/search?q=$enc").asItemList().map { c ->
                    CustomerOpt(c.int("id"), c.str("name"), c.str("phone"), c.objList("pets").map { toPet(it) })
                }
            }
        }
    }

    private fun toPet(o: JsonObject): PetOpt = PetOpt(
        id = o.int("id"),
        name = o.str("name"),
        species = o.str("species"),
        breed = o.strOrNull("breed"),
        weightKg = o.dblOrNull("weight_kg"),
        defaultGroomerId = o.intOrNull("default_groomer_id"),
    )

    fun pickCustomer(c: CustomerOpt) {
        customer.value = c
        petId.value = null
        memberships.value = emptyList()
        fromMembershipId.value = null
        planId.value = null
        quote.value = null
        quoteError.value = ""
        viewModelScope.launch {
            runCatching {
                val d = Net.getObj("/api/customers/${c.id}")
                val pets = d.objList("pets").map { toPet(it) }
                if (customer.value?.id == c.id) customer.value = c.copy(pets = pets)
                loadMemberships(c.id)
            }
        }
    }

    private suspend fun loadMemberships(customerId: Int) {
        val rows = Net.get("/api/memberships?customer_id=$customerId").asItemList()
        memberships.value = rows.mapNotNull { m ->
            MembershipOpt(
                id = m.int("id"),
                petId = m.int("pet_id"),
                memberNo = m.str("member_no"),
                planId = m.int("plan_id"),
                planName = m.str("plan_name"),
                expiresAt = m.strOrNull("expires_at"),
            )
        }
    }

    fun resetCustomer() {
        customer.value = null
        petId.value = null
        memberships.value = emptyList()
        fromMembershipId.value = null
        planId.value = null
        quote.value = null
        quoteError.value = ""
        customerQuery.value = ""
        customers.value = emptyList()
    }

    fun pickPet(id: Int) {
        petId.value = id
        fromMembershipId.value = null
        quote.value = null
        quoteError.value = ""
    }

    fun pickType(type: String) {
        orderType.value = type
        fromMembershipId.value = null
        quote.value = null
        quoteError.value = ""
    }

    fun pickPlan(id: Int) {
        planId.value = id
        quote.value = null
        quoteError.value = ""
    }

    fun pickFromMembership(id: Int?) {
        fromMembershipId.value = id
        quote.value = null
        quoteError.value = ""
    }

    fun setNote(text: String) { note.value = text }

    private fun buildBody(): JsonObject? {
        val c = customer.value ?: return null
        val p = petId.value ?: return null
        val plan = planId.value ?: return null
        return buildJsonObject {
            put("customer_id", c.id)
            put("pet_id", p)
            put("order_type", orderType.value)
            put("plan_id", plan)
            val fm = fromMembershipId.value
            if (fm != null) put("from_membership_id", fm)
        }
    }

    fun getQuote() {
        val c = customer.value
        val p = petId.value
        val plan = planId.value
        if (c == null) { quoteError.value = "请先选择客户"; return }
        if (p == null) { quoteError.value = "请选择宠物"; return }
        if (plan == null) { quoteError.value = "请选择卡种"; return }
        if (orderType.value == "upgrade" && fromMembershipId.value == null) { quoteError.value = "升级请选择要升级的原会员卡"; return }
        val body = buildBody() ?: return
        busy.value = true
        viewModelScope.launch {
            try {
                val r = Net.postObj("/api/member-orders/quote", body)
                quote.value = parseQuote(r, body)
                quoteError.value = ""
            } catch (e: Exception) {
                quote.value = null
                quoteError.value = (e as? ApiException)?.message ?: "试算失败"
            } finally {
                busy.value = false
            }
        }
    }

    private fun parseQuote(r: JsonObject, payload: JsonObject): CardQuote = CardQuote(
        payload = payload,
        orderType = r.str("order_type", "new"),
        planName = r.str("plan_name"),
        originalCents = r.int("original_price_cents"),
        discountCents = r.int("discount_cents"),
        payableCents = r.int("payable_cents"),
        expiresText = r.str("expires_preview_text"),
        warnings = r.arr("warnings").mapNotNull { (it as? JsonPrimitive)?.content },
    )

    private fun JsonObject.arr(key: String) = (this[key] as? JsonArray) ?: emptyList<kotlinx.serialization.json.JsonElement>()

    fun createOrder() {
        val q = quote.value ?: return
        if (busy.value) return
        busy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    q.payload.forEach { (k, v) -> put(k, v) }
                    if (note.value.isNotBlank()) put("note", note.value.trim())
                }
                val r = Net.postObj("/api/member-orders", body)
                message.value = "会员卡订单 ${r.str("order_no")} 已创建，待确认收款"
                quote.value = null
                note.value = ""
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "创建会员卡订单失败"
            } finally {
                busy.value = false
            }
        }
    }

    fun payOrder(order: JsonObject, method: String) {
        if (busy.value) return
        busy.value = true
        viewModelScope.launch {
            try {
                val r = Net.postObj("/api/member-orders/${order.int("id")}/pay", buildJsonObject { put("payment_method", method) })
                val typeText = when (r.str("order_type")) {
                    "renewal" -> "续费"
                    "upgrade" -> "升级"
                    else -> "开卡"
                }
                val warn = r.strOrNull("warning")?.let { "（$it）" } ?: ""
                message.value = "确认收款成功，会员卡已${typeText}${warn}"
                load()
                if (customer.value != null) loadMemberships(customer.value!!.id)
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "确认收款失败"
            } finally {
                busy.value = false
            }
        }
    }

    fun cancelOrder(order: JsonObject, reason: String) {
        if (busy.value) return
        busy.value = true
        viewModelScope.launch {
            try {
                Net.post("/api/member-orders/${order.int("id")}/cancel", buildJsonObject { put("reason", reason.trim().ifBlank { "门店取消" }) })
                message.value = "会员卡订单已取消"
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
