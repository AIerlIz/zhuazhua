package com.zhuazhua.staff.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.Net
import com.zhuazhua.staff.data.asItemList
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.intOrNull
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.data.strOrNull
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** 上门任务（预约/寄养取送、商品配送）。id 形如 "appointment:12:pickup"。 */
data class ErrandTask(
    val id: String,
    val source: String,
    val sourceLabel: String,
    val kind: String,
    val kindLabel: String,
    val refId: Int,
    val refNo: String?,
    val customerName: String,
    val customerPhone: String,
    val petName: String,
    val at: String,
    val addressText: String,
    val feeCents: Int,
    val status: String,
    val doneAt: String?,
    val errandStaffId: Int?,
    val errandStaffName: String?,
    val refStatus: String,
    val extra: String,
)

data class ErrandStaff(val id: Int, val name: String, val role: String)

class ErrandsViewModel(app: Application) : AndroidViewModel(app) {
    val tasks = MutableStateFlow<List<ErrandTask>>(emptyList())
    val loading = MutableStateFlow(false)
    val refreshing = MutableStateFlow(false)
    val error = MutableStateFlow<String?>(null)
    val busy = MutableStateFlow(false)
    val message = MutableStateFlow<String?>(null)
    val filter = MutableStateFlow("pending") // pending | done | all
    val staff = MutableStateFlow<List<ErrandStaff>>(emptyList())
    val staffLoading = MutableStateFlow(false)

    private var loadSeq = 0

    init {
        load()
        loadStaff()
    }

    fun setFilter(key: String) {
        if (filter.value == key) return
        filter.value = key
        tasks.value = emptyList()
        error.value = null
        load()
    }

    fun load(refresh: Boolean = false) {
        val seq = ++loadSeq
        val status = filter.value
        loading.value = tasks.value.isEmpty() && !refresh
        refreshing.value = refresh
        error.value = null
        viewModelScope.launch {
            try {
                val path = if (status == "all") "/api/errands" else "/api/errands?status=$status"
                val rows = Net.get(path).asItemList()
                if (seq != loadSeq) return@launch
                tasks.value = rows.map { parseTask(it) }
            } catch (e: Exception) {
                if (seq != loadSeq) return@launch
                error.value = (e as? ApiException)?.message ?: "上门任务加载失败，请检查网络"
            } finally {
                if (seq == loadSeq) {
                    loading.value = false
                    refreshing.value = false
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
                // 指派弹窗会显示空列表与重试入口，不打断页面主流程
            } finally {
                staffLoading.value = false
            }
        }
    }

    fun complete(t: ErrandTask) {
        if (busy.value) return
        busy.value = true
        viewModelScope.launch {
            try {
                Net.post("/api/errands/${t.source}/${t.refId}/complete", buildJsonObject { put("kind", t.kind) })
                message.value = when (t.kind) {
                    "pickup" -> "已完成上门接宠，客户已收到通知"
                    "delivery" -> "已标记商品送达，客户已收到通知"
                    else -> "已完成上门送宠，客户已收到通知"
                }
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "完成任务失败，请重试"
            } finally {
                busy.value = false
            }
        }
    }

    /** staffId 传 null 表示取消指派。 */
    fun assign(t: ErrandTask, staffId: Int?) {
        if (busy.value) return
        busy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("kind", t.kind)
                    if (staffId != null) put("staff_id", staffId) else put("staff_id", JsonNull)
                }
                val r = Net.postObj("/api/errands/${t.source}/${t.refId}/assign", body)
                message.value = if (staffId == null) {
                    "已取消指派"
                } else {
                    "已指派给 ${r.strOrNull("errand_staff_name") ?: "所选员工"}"
                }
                load()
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

    private fun parseTask(o: JsonObject): ErrandTask = ErrandTask(
        id = o.str("id").ifBlank { "${o.str("source")}:${o.int("ref_id")}:${o.str("kind")}" },
        source = o.str("source"),
        sourceLabel = o.str("source_label"),
        kind = o.str("kind"),
        kindLabel = o.str("kind_label"),
        refId = o.int("ref_id"),
        refNo = o.strOrNull("ref_no"),
        customerName = o.str("customer_name"),
        customerPhone = o.str("customer_phone"),
        petName = o.str("pet_name"),
        at = o.str("at"),
        addressText = o.str("address_text"),
        feeCents = o.int("fee_cents"),
        status = o.str("status"),
        doneAt = o.strOrNull("done_at"),
        errandStaffId = o.intOrNull("errand_staff_id"),
        errandStaffName = o.strOrNull("errand_staff_name"),
        refStatus = o.str("ref_status"),
        extra = o.str("extra"),
    )
}
