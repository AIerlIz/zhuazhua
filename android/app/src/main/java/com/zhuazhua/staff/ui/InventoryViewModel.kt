package com.zhuazhua.staff.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.Net
import com.zhuazhua.staff.data.asItemList
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.objList
import com.zhuazhua.staff.data.str
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

data class SkuRow(
    val id: Int,
    val productId: Int,
    val productName: String,
    val spec: String,
    val barcode: String,
    val unit: String,
    val priceCents: Int,
    val stock: Int,
)

data class StockOp(val sku: SkuRow?, val barcode: String, val action: String)

class InventoryViewModel(app: Application) : AndroidViewModel(app) {
    val message = MutableStateFlow<String?>(null)
    val loading = MutableStateFlow(false)
    val busy = MutableStateFlow(false)
    val items = MutableStateFlow<List<SkuRow>>(emptyList())
    val lowStockCount = MutableStateFlow(0)
    val expiringCount = MutableStateFlow(0)
    val mode = MutableStateFlow("query")
    val op = MutableStateFlow<StockOp?>(null)
    val skuMenu = MutableStateFlow<SkuRow?>(null)
    val newProductBarcode = MutableStateFlow<String?>(null)

    init { load() }

    fun load() {
        loading.value = true
        viewModelScope.launch {
            try {
                items.value = Net.get("/api/products").asItemList().flatMap { p ->
                    val pname = p.str("name")
                    val pid = p.int("id")
                    p.objList("skus").map { s ->
                        SkuRow(
                            id = s.int("id"),
                            productId = pid,
                            productName = pname,
                            spec = s.str("spec"),
                            barcode = s.str("barcode"),
                            unit = s.str("unit", "件"),
                            priceCents = s.int("price_cents"),
                            stock = s.int("stock"),
                        )
                    }
                }
                runCatching { Net.getObj("/api/stock/alerts") }.onSuccess { a ->
                    lowStockCount.value = a.objList("low_stock").size
                    expiringCount.value = a.objList("expiring_batches").size
                }
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "库存加载失败"
            } finally {
                loading.value = false
            }
        }
    }

    fun setMode(m: String) { mode.value = m }
    fun closeOp() { op.value = null }
    fun closeSkuMenu() { skuMenu.value = null }
    fun closeNewProduct() { newProductBarcode.value = null }

    private fun findSku(barcode: String): SkuRow? =
        items.value.firstOrNull { it.barcode.isNotBlank() && it.barcode == barcode }

    fun handleScan(rawCode: String) {
        val code = rawCode.trim()
        if (code.isBlank()) return
        val sku = findSku(code)
        when (mode.value) {
            "query" -> if (sku == null) message.value = "未找到条码为 $code 的商品" else op.value = StockOp(sku, code, "query")
            "stock_in" -> if (sku == null) newProductBarcode.value = code else op.value = StockOp(sku, code, "stock_in")
            "stocktake" -> if (sku == null) message.value = "未找到条码为 $code 的商品，无法盘点" else op.value = StockOp(sku, code, "stocktake")
            "stock_out" -> if (sku == null) message.value = "未找到条码为 $code 的商品，无法出库" else op.value = StockOp(sku, code, "stock_out")
        }
    }

    fun pickSkuAction(sku: SkuRow, action: String) {
        skuMenu.value = null
        op.value = StockOp(sku, sku.barcode, action)
    }

    private fun yuanToCents(text: String): Int? {
        if (text.isBlank()) return 0
        val d = text.trim().toDoubleOrNull() ?: return null
        if (d < 0) return null
        return Math.round(d * 100).toInt()
    }

    private fun expiryOrNull(text: String): String? {
        val t = text.trim()
        if (t.isBlank()) return null
        if (!Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(t)) return ""
        return t
    }

    fun stockInExisting(sku: SkuRow, qtyText: String, costYuanText: String, expiryText: String, note: String) {
        if (busy.value) return
        val qty = qtyText.trim().toIntOrNull()
        if (qty == null || qty <= 0) { message.value = "请填写正确的入库数量（正整数）"; return }
        val cost = yuanToCents(costYuanText)
        if (cost == null) { message.value = "进价格式不正确（可留空）"; return }
        val expiry = expiryOrNull(expiryText)
        if (expiry == "") { message.value = "到期日格式应为 YYYY-MM-DD，可留空"; return }
        busy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("qty", qty)
                    if (costYuanText.isNotBlank()) put("cost_cents", cost)
                    if (expiry != null) put("expiry_date", expiry)
                    if (note.isNotBlank()) put("note", note.trim())
                }
                val r = Net.postObj("/api/skus/${sku.id}/stock-in", body)
                message.value = "入库成功，${sku.productName}（${sku.spec}）现有库存 ${r.int("stock")}"
                op.value = null
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "入库失败"
            } finally {
                busy.value = false
            }
        }
    }

    fun stockInNew(
        barcode: String,
        productName: String,
        category: String,
        spec: String,
        unit: String,
        priceYuan: String,
        qtyText: String,
        costYuanText: String,
        expiryText: String,
        note: String,
    ) {
        if (busy.value) return
        if (productName.isBlank()) { message.value = "请填写商品名称"; return }
        if (spec.isBlank()) { message.value = "请填写规格"; return }
        val price = yuanToCents(priceYuan)
        if (price == null || priceYuan.isBlank()) { message.value = "请填写正确的售价（元）"; return }
        val qty = qtyText.trim().toIntOrNull()
        if (qty == null || qty <= 0) { message.value = "请填写正确的入库数量（正整数）"; return }
        val cost = yuanToCents(costYuanText)
        if (cost == null) { message.value = "进价格式不正确（可留空）"; return }
        val expiry = expiryOrNull(expiryText)
        if (expiry == "") { message.value = "到期日格式应为 YYYY-MM-DD，可留空"; return }
        busy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("barcode", barcode)
                    put("qty", qty)
                    if (costYuanText.isNotBlank()) put("cost_cents", cost)
                    if (expiry != null) put("expiry_date", expiry)
                    if (note.isNotBlank()) put("note", note.trim())
                    put(
                        "new_product",
                        buildJsonObject {
                            put("name", productName.trim())
                            if (category.isNotBlank()) put("category", category.trim())
                            put(
                                "sku",
                                buildJsonObject {
                                    put("spec", spec.trim())
                                    put("unit", unit.ifBlank { "件" })
                                    put("price_cents", price)
                                },
                            )
                        },
                    )
                }
                val r = Net.postObj("/api/app/barcode/stock-in", body)
                message.value = "已现场新建商品并入库，现有库存 ${r.int("stock")}"
                newProductBarcode.value = null
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "新建并入库失败"
            } finally {
                busy.value = false
            }
        }
    }

    fun stocktake(sku: SkuRow, actualText: String, note: String) {
        if (busy.value) return
        val actual = actualText.trim().toIntOrNull()
        if (actual == null || actual < 0) { message.value = "请填写正确的实盘数量（非负整数）"; return }
        busy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("actual_qty", actual)
                    if (note.isNotBlank()) put("note", note.trim())
                }
                val r = Net.postObj("/api/skus/${sku.id}/stocktake", body)
                val diff = r.int("diff")
                message.value = "盘点完成，${sku.productName}（${sku.spec}）" + when {
                    diff > 0 -> "盘盈 $diff，现有库存 ${r.int("stock")}"
                    diff < 0 -> "盘亏 ${-diff}，现有库存 ${r.int("stock")}"
                    else -> "账实一致"
                }
                op.value = null
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "盘点失败"
            } finally {
                busy.value = false
            }
        }
    }

    fun stockOut(sku: SkuRow, qtyText: String, note: String) {
        if (busy.value) return
        val qty = qtyText.trim().toIntOrNull()
        if (qty == null || qty <= 0) { message.value = "请填写正确的出库数量（正整数）"; return }
        busy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("qty", qty)
                    if (note.isNotBlank()) put("note", note.trim()) else put("note", "报损/出库")
                }
                val r = Net.postObj("/api/skus/${sku.id}/stock-out", body)
                message.value = "出库 $qty，${sku.productName}（${sku.spec}）现有库存 ${r.int("stock")}"
                op.value = null
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "出库失败"
            } finally {
                busy.value = false
            }
        }
    }

    fun clearMessage() { message.value = null }
}
