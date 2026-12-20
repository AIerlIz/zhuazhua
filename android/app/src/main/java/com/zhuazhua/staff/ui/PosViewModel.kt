package com.zhuazhua.staff.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.zhuazhua.staff.data.Api
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.Net
import com.zhuazhua.staff.data.asItemList
import com.zhuazhua.staff.data.dblOrNull
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.intOrNull
import com.zhuazhua.staff.data.obj
import com.zhuazhua.staff.data.objList
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.data.strOrNull
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.net.URLEncoder

data class PosLine(
    val uid: Int,
    val itemType: String,
    val variantId: Int? = null,
    val skuId: Int? = null,
    val name: String,
    val spec: String,
    val priceCents: Int,
    val qty: Int = 1,
    val petId: Int? = null,
    val petName: String = "",
    val groomerId: Int? = null,
)

data class ProductSkuOpt(
    val id: Int,
    val productName: String,
    val spec: String,
    val barcode: String,
    val priceCents: Int,
    val unit: String,
    val stock: Int,
)

data class PosQuote(
    val subtotalCents: Int,
    val memberDiscountCents: Int,
    val manualDiscountCents: Int,
    val totalCents: Int,
    val pointsEarned: Int,
)

data class PosPayment(val method: String, val amountYuan: String)
data class PosDone(val orderNo: String, val totalCents: Int, val pointsEarned: Int)

class PosViewModel(app: Application) : AndroidViewModel(app) {
    val message = MutableStateFlow<String?>(null)
    val catalogLoading = MutableStateFlow(false)
    val services = MutableStateFlow<List<ServiceOpt>>(emptyList())
    val products = MutableStateFlow<List<ProductSkuOpt>>(emptyList())
    val groomers = MutableStateFlow<List<GroomerOpt>>(emptyList())
    val methods = MutableStateFlow<List<String>>(emptyList())

    val customerQuery = MutableStateFlow("")
    val searchResults = MutableStateFlow<List<CustomerOpt>>(emptyList())
    val customer = MutableStateFlow<CustomerOpt?>(null)
    val activePetId = MutableStateFlow<Int?>(null)
    val selectedGroomerId = MutableStateFlow<Int?>(null)
    private var groomerTouched = false
    val selectedVariants = MutableStateFlow<Map<Int, Int>>(emptyMap())
    val variantHint = MutableStateFlow<String?>(null)

    val lines = MutableStateFlow<List<PosLine>>(emptyList())
    private var nextUid = 1
    val manualYuan = MutableStateFlow("")
    val remark = MutableStateFlow("")
    val quote = MutableStateFlow<PosQuote?>(null)
    val quoteError = MutableStateFlow("")
    val quoting = MutableStateFlow(false)
    val payments = MutableStateFlow<List<PosPayment>>(emptyList())
    val submitting = MutableStateFlow(false)
    val lastOrder = MutableStateFlow<PosDone?>(null)

    val parkedList = MutableStateFlow<List<JsonObject>>(emptyList())
    val parkedOpen = MutableStateFlow(false)
    val parkedLoading = MutableStateFlow(false)

    private var quoteJob: Job? = null
    private var quoteSeq = 0

    init {
        loadCatalog()
    }

    fun loadCatalog() {
        if (catalogLoading.value) return
        catalogLoading.value = true
        viewModelScope.launch {
            try {
                services.value = Net.get("/api/services").asItemList().map { s ->
                    ServiceOpt(
                        id = s.int("id"),
                        name = s.str("name"),
                        variants = s.objList("variants").map { v ->
                            VariantOpt(
                                id = v.int("id"),
                                serviceId = s.int("id"),
                                name = v.str("name"),
                                priceCents = v.int("price_cents"),
                                durationMinutes = v.int("duration_minutes"),
                                species = v.str("species", "any"),
                                weightMinKg = v.dblOrNull("weight_min_kg"),
                                weightMaxKg = v.dblOrNull("weight_max_kg"),
                            )
                        },
                    )
                }
                products.value = Net.get("/api/products").asItemList().flatMap { p ->
                    val pname = p.str("name")
                    p.objList("skus").map { s ->
                        ProductSkuOpt(
                            id = s.int("id"),
                            productName = pname,
                            spec = s.str("spec"),
                            barcode = s.str("barcode"),
                            priceCents = s.int("price_cents"),
                            unit = s.str("unit", "件"),
                            stock = s.int("stock"),
                        )
                    }
                }
                groomers.value = Net.get("/api/groomers").asItemList().map { GroomerOpt(it.int("id"), it.str("name")) }
                methods.value = Net.get("/api/payment-methods").asItemList().mapNotNull { it.strOrNull("name") }.ifEmpty { listOf("现金") }
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "商品与服务加载失败，请稍后重试"
            } finally {
                catalogLoading.value = false
            }
        }
    }

    fun searchCustomers(q: String) {
        customerQuery.value = q
        viewModelScope.launch {
            try {
                val enc = URLEncoder.encode(q.trim(), "UTF-8")
                searchResults.value = Net.get("/api/customers/search?q=$enc").asItemList().map { c ->
                    CustomerOpt(c.int("id"), c.str("name"), c.str("phone"), c.objList("pets").map { toPet(it) })
                }
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "客户搜索失败"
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
        activePetId.value = null
        selectedGroomerId.value = null
        groomerTouched = false
        selectedVariants.value = emptyMap()
        variantHint.value = null
        clearOrder()
        viewModelScope.launch {
            try {
                val d = Net.getObj("/api/customers/${c.id}")
                val pets = d.objList("pets").map { toPet(it) }
                if (customer.value?.id == c.id) customer.value = c.copy(pets = pets)
                recomputeVariants()
            } catch (_: Exception) {
            }
        }
    }

    fun togglePet(pet: PetOpt) {
        val next = if (activePetId.value == pet.id) null else pet.id
        activePetId.value = next
        recomputeVariants()
        if (next != null && !groomerTouched) {
            viewModelScope.launch {
                runCatching { Net.getObj("/api/booking-defaults?pet_id=${pet.id}").intOrNull("default_groomer_id") }
                    .onSuccess { gid ->
                        if (activePetId.value == pet.id && !groomerTouched) selectedGroomerId.value = gid
                    }
            }
        }
    }

    fun pickGroomer(groomerId: Int?) {
        groomerTouched = true
        selectedGroomerId.value = groomerId
    }

    fun activePet(): PetOpt? = customer.value?.pets?.firstOrNull { it.id == activePetId.value }

    private fun variantMatches(v: VariantOpt, pet: PetOpt): Boolean {
        val sp = v.species.ifBlank { "any" }
        if (sp != "any" && sp != pet.species) return false
        if (pet.weightKg == null) return !v.hasWeightLimit
        val w = pet.weightKg
        if (v.weightMinKg != null && w < v.weightMinKg) return false
        if (v.weightMaxKg != null && w > v.weightMaxKg) return false
        return true
    }

    fun sortedVariants(svc: ServiceOpt): List<VariantOpt> {
        val pet = activePet() ?: return svc.variants
        return svc.variants.sortedByDescending { variantMatches(it, pet) }
    }

    fun variantMatchesPet(v: VariantOpt): Boolean? {
        val pet = activePet() ?: return null
        return variantMatches(v, pet)
    }

    private fun recomputeVariants() {
        val pet = activePet()
        val map = mutableMapOf<Int, Int>()
        if (pet != null && pet.hasWeight) {
            services.value.forEach { svc ->
                svc.variants.firstOrNull { variantMatches(it, pet) }?.let { map[svc.id] = it.id }
            }
        }
        selectedVariants.value = map
        val limited = pet != null && !pet.hasWeight && services.value.any { s -> s.variants.any { it.hasWeightLimit } }
        variantHint.value = if (limited) "该宠物未填体重，不自动选规格，请手动点选" else null
    }

    fun pickVariant(serviceId: Int, variantId: Int) {
        selectedVariants.value = selectedVariants.value + (serviceId to variantId)
    }

    fun addService(svc: ServiceOpt) {
        val pet = activePet()
        if (customer.value == null) { message.value = "请先选择客户"; return }
        if (pet == null) { message.value = "请先点选要服务的宠物"; return }
        val gid = selectedGroomerId.value
        if (gid == null) { message.value = "请先选择指派的美容师"; return }
        val vid = selectedVariants.value[svc.id]
        if (vid == null) { message.value = "请先为「${svc.name}」选择规格"; return }
        val v = svc.variants.firstOrNull { it.id == vid } ?: return
        lines.value = lines.value + PosLine(
            uid = nextUid++, itemType = "service", variantId = v.id,
            name = svc.name, spec = v.name, priceCents = v.priceCents, qty = 1,
            petId = pet.id, petName = pet.name, groomerId = gid,
        )
        scheduleQuote()
    }

    fun addProduct(sku: ProductSkuOpt) {
        if (customer.value == null) { message.value = "请先选择客户"; return }
        val exist = lines.value.firstOrNull { it.itemType == "product" && it.skuId == sku.id }
        if (exist != null) {
            lines.value = lines.value.map { if (it.uid == exist.uid) it.copy(qty = it.qty + 1) else it }
        } else {
            lines.value = lines.value + PosLine(
                uid = nextUid++, itemType = "product", skuId = sku.id,
                name = sku.productName, spec = sku.spec, priceCents = sku.priceCents, qty = 1,
            )
        }
        scheduleQuote()
    }

    fun scanBarcode(code: String) {
        val raw = code.trim()
        val sku = products.value.firstOrNull { it.barcode.isNotBlank() && it.barcode == raw }
        if (sku == null) {
            message.value = "未找到条码为 $raw 的商品，请先到「商品与库存」建档后入库"
            return
        }
        addProduct(sku)
    }

    fun changeQty(uid: Int, delta: Int) {
        lines.value = lines.value.mapNotNull { l ->
            if (l.uid != uid) l else {
                val q = l.qty + delta
                when {
                    q <= 0 -> null
                    l.itemType == "service" -> l.copy(qty = 1)
                    else -> l.copy(qty = q)
                }
            }
        }
        scheduleQuote()
    }

    fun removeLine(uid: Int) {
        lines.value = lines.value.filter { it.uid != uid }
        scheduleQuote()
    }

    fun setManualYuan(text: String) {
        manualYuan.value = text.filter { it.isDigit() || it == '.' }
        scheduleQuote()
    }

    fun setRemark(text: String) {
        remark.value = text
    }

    private fun parseYuanCents(text: String): Int? {
        if (text.isBlank()) return 0
        val d = text.trim().toDoubleOrNull() ?: return null
        if (d < 0) return null
        return Math.round(d * 100).toInt()
    }

    private fun yuanInput(cents: Int): String =
        if (cents % 100 == 0) (cents / 100).toString() else "%.2f".format(cents / 100.0)

    private fun buildItems(): JsonArray = buildJsonArray {
        lines.value.forEach { l ->
            add(
                buildJsonObject {
                    if (l.itemType == "service") {
                        put("item_type", "service")
                        put("variant_id", l.variantId ?: 0)
                        put("pet_id", l.petId ?: 0)
                        put("groomer_id", l.groomerId ?: 0)
                    } else {
                        put("item_type", "product")
                        put("sku_id", l.skuId ?: 0)
                        put("qty", l.qty)
                    }
                },
            )
        }
    }

    private fun scheduleQuote() {
        quoteJob?.cancel()
        quoteSeq += 1
        val seq = quoteSeq
        val c = customer.value
        val ls = lines.value
        if (c == null || ls.isEmpty()) {
            quote.value = null
            quoteError.value = ""
            quoting.value = false
            payments.value = emptyList()
            return
        }
        if (ls.any { it.itemType == "service" && (it.petId == null || it.groomerId == null) }) {
            quote.value = null
            quoteError.value = "请为每个服务项目选择宠物和美容师"
            payments.value = emptyList()
            return
        }
        val manual = parseYuanCents(manualYuan.value)
        if (manual == null) {
            quote.value = null
            quoteError.value = "手动优惠金额格式不正确"
            return
        }
        quoting.value = true
        quoteJob = viewModelScope.launch {
            delay(150)
            try {
                val body = buildJsonObject {
                    put("customer_id", c.id)
                    put("items", buildItems())
                    put("manual_discount_cents", manual)
                }
                val r = Net.postObj("/api/orders/quote", body)
                if (seq != quoteSeq) return@launch
                val q = PosQuote(
                    subtotalCents = r.int("subtotal_cents"),
                    memberDiscountCents = r.int("member_discount_total_cents"),
                    manualDiscountCents = r.int("manual_discount_cents"),
                    totalCents = r.int("total_cents"),
                    pointsEarned = r.int("points_earned"),
                )
                quote.value = q
                quoteError.value = ""
                syncPayments(q)
            } catch (e: Exception) {
                if (seq != quoteSeq) return@launch
                quote.value = null
                quoteError.value = (e as? ApiException)?.message ?: "报价失败"
            } finally {
                if (seq == quoteSeq) quoting.value = false
            }
        }
    }

    private fun syncPayments(q: PosQuote) {
        val total = q.totalCents
        if (total <= 0) {
            payments.value = emptyList()
            return
        }
        val cur = payments.value
        when {
            cur.isEmpty() -> payments.value = listOf(PosPayment(methods.value.firstOrNull() ?: "现金", yuanInput(total)))
            cur.size == 1 -> payments.value = listOf(cur[0].copy(amountYuan = yuanInput(total)))
        }
    }

    fun setPaymentMethod(index: Int, method: String) {
        payments.value = payments.value.mapIndexed { i, p -> if (i == index) p.copy(method = method) else p }
    }

    fun setPaymentAmount(index: Int, text: String) {
        val filtered = text.filter { it.isDigit() || it == '.' }
        payments.value = payments.value.mapIndexed { i, p -> if (i == index) p.copy(amountYuan = filtered) else p }
    }

    fun addPaymentRow() {
        val total = quote.value?.totalCents ?: return
        val paid = payments.value.sumOf { parseYuanCents(it.amountYuan) ?: 0 }
        val remain = total - paid
        val idx = payments.value.size
        val method = methods.value.getOrNull(idx) ?: payments.value.firstOrNull()?.method ?: "现金"
        payments.value = payments.value + PosPayment(method, if (remain > 0) yuanInput(remain) else "")
    }

    fun removePaymentRow(index: Int) {
        if (payments.value.size <= 1) return
        payments.value = payments.value.filterIndexed { i, _ -> i != index }
    }

    fun roundOff() {
        val q = quote.value ?: return
        val total = q.totalCents
        val remainder = total % 100
        if (remainder == 0) {
            message.value = "当前实收已是整元，无需抹零"
            return
        }
        val currentCents = parseYuanCents(manualYuan.value) ?: 0
        manualYuan.value = yuanInput(currentCents + remainder)
        scheduleQuote()
    }

    fun canSubmit(): Boolean {
        val q = quote.value ?: return false
        if (customer.value == null || lines.value.isEmpty() || quoteError.value.isNotBlank()) return false
        if (q.totalCents <= 0) return true
        val pays = payments.value
        if (pays.isEmpty()) return false
        if (pays.any { it.method.isBlank() || (parseYuanCents(it.amountYuan) ?: 0) <= 0 }) return false
        return pays.sumOf { parseYuanCents(it.amountYuan) ?: 0 } == q.totalCents
    }

    fun submit() {
        val q = quote.value ?: return
        if (!canSubmit() || submitting.value) return
        val c = customer.value ?: return
        val manual = parseYuanCents(manualYuan.value) ?: 0
        val pays = if (q.totalCents > 0) {
            payments.value.map {
                buildJsonObject {
                    put("method_name", it.method)
                    put("amount_cents", parseYuanCents(it.amountYuan) ?: 0)
                }
            }
        } else emptyList()
        submitting.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("customer_id", c.id)
                    put("items", buildItems())
                    put("manual_discount_cents", manual)
                    put("payments", JsonArray(pays))
                    if (remark.value.isNotBlank()) put("remark", remark.value.trim())
                }
                val r = Net.postObj("/api/orders", body)
                lastOrder.value = PosDone(r.str("order_no"), r.int("total_cents", q.totalCents), r.int("points_earned", q.pointsEarned))
                message.value = "开单成功"
                clearOrder()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "开单失败，请重试"
            } finally {
                submitting.value = false
            }
        }
    }

    fun clearOrder() {
        quoteJob?.cancel()
        quoteSeq += 1
        lines.value = emptyList()
        manualYuan.value = ""
        remark.value = ""
        quote.value = null
        quoteError.value = ""
        payments.value = emptyList()
        quoting.value = false
    }

    fun resetCustomer() {
        customer.value = null
        activePetId.value = null
        selectedGroomerId.value = null
        groomerTouched = false
        customerQuery.value = ""
        searchResults.value = emptyList()
        selectedVariants.value = emptyMap()
        variantHint.value = null
        clearOrder()
    }

    fun startNextOrder() {
        lastOrder.value = null
        customer.value = null
        activePetId.value = null
        selectedGroomerId.value = null
        groomerTouched = false
        customerQuery.value = ""
        searchResults.value = emptyList()
        selectedVariants.value = emptyMap()
        variantHint.value = null
        clearOrder()
        message.value = "可以开始下一单了"
    }

    fun park() {
        val c = customer.value ?: return
        if (lines.value.isEmpty()) {
            message.value = "请先添加项目再挂单"
            return
        }
        val payload = buildJsonObject {
            put("customer_id", c.id)
            put("customer_name", c.name)
            put("active_pet_id", activePetId.value?.let { JsonPrimitive(it) } ?: JsonNull)
            put("selected_groomer_id", selectedGroomerId.value?.let { JsonPrimitive(it) } ?: JsonNull)
            put("manual_yuan", manualYuan.value)
            put("remark", remark.value)
            put(
                "lines",
                buildJsonArray {
                    lines.value.forEach { l ->
                        add(
                            buildJsonObject {
                                put("item_type", l.itemType)
                                if (l.variantId != null) put("variant_id", l.variantId)
                                if (l.skuId != null) put("sku_id", l.skuId)
                                put("name", l.name)
                                put("spec", l.spec)
                                put("price_cents", l.priceCents)
                                put("qty", l.qty)
                                if (l.petId != null) put("pet_id", l.petId)
                                put("pet_name", l.petName)
                                if (l.groomerId != null) put("groomer_id", l.groomerId)
                            },
                        )
                    }
                },
            )
        }
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("label", "${c.name} · ${c.pets.size} 只宠物")
                    put("payload", payload)
                }
                Net.post("/api/parked-orders", body)
                message.value = "已挂单，稍后可在「取单」中继续"
                clearOrder()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "挂单失败"
            }
        }
    }

    fun openParked() {
        parkedOpen.value = true
        parkedLoading.value = true
        viewModelScope.launch {
            try {
                parkedList.value = Net.get("/api/parked-orders").asItemList()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "挂单加载失败"
            } finally {
                parkedLoading.value = false
            }
        }
    }

    fun closeParked() {
        parkedOpen.value = false
    }

    fun restoreParked(p: JsonObject) {
        val payload = p.obj("payload") ?: return
        val cid = payload.int("customer_id")
        val restoredLines = payload.objList("lines").map { l ->
            PosLine(
                uid = nextUid++,
                itemType = l.str("item_type", "service"),
                variantId = l.intOrNull("variant_id"),
                skuId = l.intOrNull("sku_id"),
                name = l.str("name"),
                spec = l.str("spec"),
                priceCents = l.int("price_cents"),
                qty = l.int("qty", 1).coerceAtLeast(1),
                petId = l.intOrNull("pet_id"),
                petName = l.str("pet_name"),
                groomerId = l.intOrNull("groomer_id"),
            )
        }
        viewModelScope.launch {
            try {
                val d = Net.getObj("/api/customers/$cid")
                val pets = d.objList("pets").map { toPet(it) }
                customer.value = CustomerOpt(cid, d.str("name"), d.str("phone"), pets)
                activePetId.value = payload.intOrNull("active_pet_id")
                val gid = payload.intOrNull("selected_groomer_id")
                selectedGroomerId.value = gid
                groomerTouched = gid != null
                lines.value = restoredLines
                manualYuan.value = payload.str("manual_yuan")
                remark.value = payload.str("remark")
                Net.delete("/api/parked-orders/${p.int("id")}")
                parkedOpen.value = false
                message.value = "已取单"
                recomputeVariants()
                scheduleQuote()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "取单失败"
            }
        }
    }

    fun deleteParked(p: JsonObject) {
        viewModelScope.launch {
            try {
                Net.delete("/api/parked-orders/${p.int("id")}")
                parkedList.value = parkedList.value.filter { it.int("id") != p.int("id") }
                message.value = "挂单已删除"
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "删除失败"
            }
        }
    }

    fun clearMessage() {
        message.value = null
    }
}



