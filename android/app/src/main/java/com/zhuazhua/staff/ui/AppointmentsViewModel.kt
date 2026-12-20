package com.zhuazhua.staff.ui

import android.app.Application
import android.net.Uri
import android.util.Base64
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.zhuazhua.staff.data.Api
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.Appointment
import com.zhuazhua.staff.data.Net
import com.zhuazhua.staff.data.UploadPart
import com.zhuazhua.staff.data.arr
import com.zhuazhua.staff.data.asArr
import com.zhuazhua.staff.data.asItemList
import com.zhuazhua.staff.data.asObj
import com.zhuazhua.staff.data.bool
import com.zhuazhua.staff.data.dblOrNull
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.intOrNull
import com.zhuazhua.staff.data.obj
import com.zhuazhua.staff.data.objList
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.data.strList
import com.zhuazhua.staff.data.strOrNull
import com.zhuazhua.staff.util.Format
import com.zhuazhua.staff.util.PhotoCompressor
import com.zhuazhua.staff.util.PendingVideo
import com.zhuazhua.staff.util.VideoCompressor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.net.URLEncoder

data class PetOpt(
    val id: Int,
    val name: String,
    val species: String,
    val breed: String?,
    val weightKg: Double?,
    val defaultGroomerId: Int?,
) {
    val hasWeight: Boolean get() = weightKg != null
    val desc: String get() = listOf(Format.speciesLabel(species), breed.orEmpty(), weightKg?.let { "${trimNum(it)}kg" } ?: "未填体重")
        .filter { it.isNotBlank() }.joinToString(" · ")

    private fun trimNum(v: Double): String = if (v == v.toLong().toDouble()) v.toLong().toString() else v.toString()
}

data class CustomerOpt(val id: Int, val name: String, val phone: String, val pets: List<PetOpt> = emptyList())

data class VariantOpt(
    val id: Int,
    val serviceId: Int,
    val name: String,
    val priceCents: Int,
    val durationMinutes: Int,
    val species: String,
    val weightMinKg: Double?,
    val weightMaxKg: Double?,
) {
    val hasWeightLimit: Boolean get() = weightMinKg != null || weightMaxKg != null
    val specLabel: String
        get() {
            val parts = mutableListOf<String>()
            when (species) {
                "dog" -> parts += "犬"
                "cat" -> parts += "猫"
            }
            val min = weightMinKg
            val max = weightMaxKg
            if (min != null && max != null) parts += "${trimNum(min)}~${trimNum(max)}kg"
            else if (min != null) parts += "≥${trimNum(min)}kg"
            else if (max != null) parts += "≤${trimNum(max)}kg"
            return parts.joinToString(" ")
        }

    private fun trimNum(v: Double): String = if (v == v.toLong().toDouble()) v.toLong().toString() else v.toString()
}

data class ServiceOpt(val id: Int, val name: String, val variants: List<VariantOpt>)

data class GroomerOpt(val id: Int, val name: String)

data class GroomingRecordUi(
    val id: Int,
    val coatSkin: String,
    val style: String,
    val adviceFeedback: String,
    val notes: String,
    val visible: Boolean,
    val photoIds: List<Int>,
    val videoIds: List<Int>,
    val updatedAt: String,
)

class AppointmentsViewModel(app: Application) : AndroidViewModel(app) {
    data class UiState(
        val date: String = Format.todayStr(),
        val loading: Boolean = false,
        val refreshing: Boolean = false,
        val items: List<Appointment> = emptyList(),
        val error: String? = null,
        val todayCount: Int? = null,
        val todayPending: Int? = null,
    )

    val state = MutableStateFlow(UiState())
    val detail = MutableStateFlow<Appointment?>(null)
    val detailLoading = MutableStateFlow(false)
    val actionBusy = MutableStateFlow(false)
    val message = MutableStateFlow<String?>(null)

    /** 当前账号角色；美容师只看分配给自己的预约，老板/前台看全店 */
    private var role = "groomer"
    val isFront: Boolean get() = role != "groomer"

    // ---------- 新建预约 ----------
    val createOpen = MutableStateFlow(false)
    val createBusy = MutableStateFlow(false)
    val customerQuery = MutableStateFlow("")
    val customers = MutableStateFlow<List<CustomerOpt>>(emptyList())
    val selectedCustomer = MutableStateFlow<CustomerOpt?>(null)
    val selectedPet = MutableStateFlow<PetOpt?>(null)
    val services = MutableStateFlow<List<ServiceOpt>>(emptyList())
    val groomers = MutableStateFlow<List<GroomerOpt>>(emptyList())
    val selectedGroomerId = MutableStateFlow<Int?>(null)
    val groomerTouched = MutableStateFlow(false)
    val selectedVariants = MutableStateFlow<Map<Int, Int>>(emptyMap())
    val variantHint = MutableStateFlow<String?>(null)
    val catalogLoading = MutableStateFlow(false)

    // ---------- 改期 ----------
    val rescheduleBusy = MutableStateFlow(false)

    // ---------- 洗护记录 ----------
    val groomingRecord = MutableStateFlow<GroomingRecordUi?>(null)
    val groomingLoading = MutableStateFlow(false)
    val groomingSaving = MutableStateFlow(false)
    val groomingPhotos = MutableStateFlow<List<PendingPhoto>>(emptyList())
    val groomingVideos = MutableStateFlow<List<PendingVideo>>(emptyList())
    val groomingMediaBusy = MutableStateFlow(false)
    private val photoMutex = Mutex()
    private val videoMutex = Mutex()
    private var groomingGen = 0

    private var reqSeq = 0

    init {
        load(state.value.date)
    }

    fun setRole(r: String) {
        if (role == r) return
        role = r
        load(state.value.date)
    }

    private fun parseAppointments(elem: kotlinx.serialization.json.JsonElement): List<Appointment> =
        if (elem is JsonArray) {
            Api.json.decodeFromString<List<Appointment>>(elem.toString())
        } else {
            elem.asObj()?.objList("items")?.map { Api.json.decodeFromString<Appointment>(it.toString()) } ?: emptyList()
        }

    private fun appointmentsPath(date: String): String =
        if (role == "groomer") "/api/app/appointments?date=$date" else "/api/appointments?date=$date"

    fun load(date: String = state.value.date, refresh: Boolean = false) {
        val seq = ++reqSeq
        val cur = state.value
        val dateChanged = date != cur.date
        state.value = cur.copy(
            date = date,
            items = if (dateChanged) emptyList() else cur.items,
            loading = true,
            refreshing = refresh,
            error = null,
        )
        viewModelScope.launch {
            try {
                val items = parseAppointments(Net.get(appointmentsPath(date)))
                if (seq != reqSeq) return@launch
                state.value = state.value.copy(items = items, loading = false, refreshing = false, error = null)
            } catch (e: Exception) {
                if (seq != reqSeq) return@launch
                state.value = state.value.copy(
                    loading = false,
                    refreshing = false,
                    error = (e as? ApiException)?.message ?: "加载失败，请检查网络",
                )
            }
            refreshTodaySummary(seq)
        }
    }

    private suspend fun refreshTodaySummary(seq: Int) {
        val today = Format.todayStr()
        val cur = state.value
        if (cur.date == today) {
            if (seq == reqSeq) {
                state.value = state.value.copy(todayCount = cur.items.size, todayPending = cur.items.count { it.active })
            }
            return
        }
        runCatching { parseAppointments(Net.get(appointmentsPath(today))) }.onSuccess { items ->
            if (seq == reqSeq) {
                state.value = state.value.copy(todayCount = items.size, todayPending = items.count { it.active })
            }
        }
    }

    fun shiftDate(days: Long) = load(Format.dateAdd(state.value.date, days))
    fun goToday() = load(Format.todayStr())

    fun openDetail(a: Appointment) {
        detail.value = a
        detailLoading.value = true
        resetGroomingSession()
        groomingRecord.value = null
        viewModelScope.launch {
            try {
                val full = Api.json.decodeFromString<Appointment>(Api.request("GET", "/api/appointments/${a.id}"))
                if (detail.value?.id == a.id) detail.value = full
                replaceInList(full)
                if (isFront) ensureGroomers()
                loadGroomingRecord(a.id)
            } catch (_: Exception) {
                loadGroomingRecord(a.id)
            } finally {
                detailLoading.value = false
            }
        }
    }

    fun closeDetail() {
        detail.value = null
        resetGroomingSession()
        groomingRecord.value = null
    }

    private fun replaceInList(a: Appointment) {
        val cur = state.value
        val items = cur.items.map { if (it.id == a.id) a else it }
        state.value = if (cur.date == Format.todayStr()) {
            cur.copy(items = items, todayCount = items.size, todayPending = items.count { it.active })
        } else {
            cur.copy(items = items)
        }
    }

    fun updateStatus(action: String, groomerId: Int? = null, reason: String? = null) {
        val a = detail.value ?: return
        if (actionBusy.value) return
        actionBusy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("action", action)
                    if (groomerId != null) put("groomer_id", groomerId)
                    if (!reason.isNullOrBlank()) put("cancel_reason", reason)
                }
                val updated = Api.json.decodeFromString<Appointment>(Api.request("POST", "/api/appointments/${a.id}/status", body.toString()))
                if (detail.value?.id == a.id) detail.value = updated
                replaceInList(updated)
                message.value = when (action) {
                    "confirm" -> "预约已确认"
                    "arrived" -> "已标记到店"
                    "in_service" -> "已开始服务"
                    "completed" -> "已标记完成"
                    "cancel" -> "预约已取消"
                    "no_show" -> "已标记爽约"
                    else -> "状态已更新"
                }
                if (action == "in_service" || action == "completed" || action == "confirm") loadGroomingRecord(a.id)
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "操作失败，请重试"
            } finally {
                actionBusy.value = false
            }
        }
    }

    // ---------- 目录与客户 ----------
    private suspend fun ensureGroomers() {
        if (groomers.value.isNotEmpty()) return
        runCatching {
            Net.get("/api/groomers").asItemList().map { GroomerOpt(it.int("id"), it.str("name")) }
        }.onSuccess { if (it.isNotEmpty()) groomers.value = it }
    }

    private suspend fun loadCatalog() {
        catalogLoading.value = true
        try {
            ensureGroomers()
            val svcRows = Net.get("/api/services").asItemList()
            services.value = svcRows.map { s ->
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
        } catch (e: Exception) {
            message.value = (e as? ApiException)?.message ?: "服务项目加载失败"
        } finally {
            catalogLoading.value = false
        }
    }

    fun openCreate() {
        resetCreate()
        createOpen.value = true
        viewModelScope.launch {
            loadCatalog()
            searchCreateCustomers("")
        }
    }

    fun closeCreate() {
        if (!createBusy.value) createOpen.value = false
    }

    private fun resetCreate() {
        customerQuery.value = ""
        customers.value = emptyList()
        selectedCustomer.value = null
        selectedPet.value = null
        selectedGroomerId.value = null
        groomerTouched.value = false
        selectedVariants.value = emptyMap()
        variantHint.value = null
    }

    fun searchCreateCustomers(q: String) {
        customerQuery.value = q
        viewModelScope.launch {
            try {
                val enc = URLEncoder.encode(q.trim(), "UTF-8")
                val rows = Net.get("/api/customers/search?q=$enc").asItemList()
                customers.value = rows.map { c ->
                    CustomerOpt(
                        id = c.int("id"),
                        name = c.str("name"),
                        phone = c.str("phone"),
                        pets = c.objList("pets").map { toPet(it) },
                    )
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

    fun pickCreateCustomer(c: CustomerOpt) {
        selectedCustomer.value = c
        selectedPet.value = null
        selectedVariants.value = emptyMap()
        variantHint.value = null
        viewModelScope.launch {
            try {
                val d = Net.getObj("/api/customers/${c.id}")
                val pets = d.objList("pets").map { toPet(it) }
                if (selectedCustomer.value?.id == c.id) selectedCustomer.value = c.copy(pets = pets)
            } catch (_: Exception) {
            }
        }
    }

    fun pickCreatePet(pet: PetOpt) {
        selectedPet.value = pet
        recomputeVariants()
        if (!groomerTouched.value) {
            viewModelScope.launch {
                runCatching { Net.getObj("/api/booking-defaults?pet_id=${pet.id}").intOrNull("default_groomer_id") }
                    .onSuccess { gid ->
                        if (selectedPet.value?.id == pet.id && !groomerTouched.value) selectedGroomerId.value = gid
                    }
            }
        }
    }

    fun pickGroomer(groomerId: Int?) {
        groomerTouched.value = true
        selectedGroomerId.value = groomerId
    }

    /** 恢复为「自动默认」：提交时不传 groomer_id，由服务端按宠物默认美容师/全局默认带出。 */
    fun pickAutoGroomer() {
        groomerTouched.value = false
        selectedGroomerId.value = null
        val pet = selectedPet.value ?: return
        viewModelScope.launch {
            runCatching { Net.getObj("/api/booking-defaults?pet_id=${pet.id}").intOrNull("default_groomer_id") }
                .onSuccess { gid ->
                    if (selectedPet.value?.id == pet.id && !groomerTouched.value) selectedGroomerId.value = gid
                }
        }
    }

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
        val pet = selectedPet.value ?: return svc.variants
        return svc.variants.sortedByDescending { variantMatches(it, pet) }
    }

    fun variantMatchesPet(v: VariantOpt): Boolean? {
        val pet = selectedPet.value ?: return null
        return variantMatches(v, pet)
    }

    private fun recomputeVariants() {
        val pet = selectedPet.value
        val map = mutableMapOf<Int, Int>()
        if (pet != null && pet.hasWeight) {
            services.value.forEach { svc ->
                svc.variants.firstOrNull { variantMatches(it, pet) }?.let { map[svc.id] = it.id }
            }
        }
        selectedVariants.value = map
        val hasLimited = pet != null && !pet.hasWeight && services.value.any { s -> s.variants.any { it.hasWeightLimit } }
        variantHint.value = when {
            pet == null -> "请先选择宠物，再添加服务规格"
            !pet.hasWeight && hasLimited -> "宠物未填体重，不自动选择规格，请手动点选（可到店后补填体重）"
            else -> null
        }
    }

    fun pickVariant(serviceId: Int, variantId: Int) {
        val cur = selectedVariants.value.toMutableMap()
        if (cur[serviceId] == variantId) cur.remove(serviceId) else cur[serviceId] = variantId
        selectedVariants.value = cur
    }

    fun createAppointment(date: String, time: String, notes: String) {
        if (createBusy.value) return
        val cust = selectedCustomer.value ?: run { message.value = "请先选择客户"; return }
        val pet = selectedPet.value ?: run { message.value = "请先选择宠物"; return }
        val variantMap = selectedVariants.value
        if (variantMap.isEmpty()) {
            message.value = if (pet.hasWeight) "请至少选择一项服务项目" else "请选择服务项目与规格"
            return
        }
        val t = normalizeTime(time) ?: run { message.value = "请按 HH:mm 填写预约时间，如 10:30"; return }
        val startAt = "$date $t"
        val items = buildJsonArray {
            variantMap.values.forEach { vid -> add(buildJsonObject { put("variant_id", vid) }) }
        }
        createBusy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("customer_id", cust.id)
                    put("pet_id", pet.id)
                    put("items", items)
                    put("start_at", startAt)
                    if (notes.isNotBlank()) put("notes", notes.trim())
                    if (groomerTouched.value) {
                        val gid = selectedGroomerId.value
                        if (gid != null) put("groomer_id", gid) else put("groomer_id", JsonNull)
                    }
                }
                val created = Api.json.decodeFromString<Appointment>(Api.request("POST", "/api/appointments", body.toString()))
                val warn = if (created.warnings.isNotEmpty()) "（${created.warnings.first()}）" else ""
                message.value = "预约已创建${if (created.status == "pending") "，待确认" else ""}$warn"
                createOpen.value = false
                load(Format.todayStr(), refresh = false)
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "创建预约失败，请重试"
            } finally {
                createBusy.value = false
            }
        }
    }

    fun normalizeTime(raw: String): String? {
        val s = raw.trim()
        val m = Regex("^(\\d{1,2})[:：](\\d{2})$").find(s) ?: return null
        val h = m.groupValues[1].toIntOrNull() ?: return null
        val mi = m.groupValues[2].toIntOrNull() ?: return null
        if (h !in 0..23 || mi !in 0..59) return null
        return "%02d:%02d".format(h, mi)
    }

    // ---------- 改期 ----------
    fun rescheduleAppointment(date: String, time: String, groomerId: Int?, applyGroomer: Boolean) {
        val a = detail.value ?: return
        if (rescheduleBusy.value) return
        val t = normalizeTime(time) ?: run { message.value = "请按 HH:mm 填写新的预约时间"; return }
        rescheduleBusy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("start_at", "$date $t")
                    if (applyGroomer && groomerId != null) put("groomer_id", groomerId)
                }
                val updated = Api.json.decodeFromString<Appointment>(Api.request("POST", "/api/appointments/${a.id}/reschedule", body.toString()))
                if (detail.value?.id == a.id) detail.value = updated
                replaceInList(updated)
                message.value = "预约已改期至 ${Format.shortDateTime(updated.startAt)}"
                if (updated.startAt.take(10) == state.value.date) load(state.value.date) else load(updated.startAt.take(10))
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "改期失败，请重试"
            } finally {
                rescheduleBusy.value = false
            }
        }
    }

    // ---------- 洗护记录 ----------
    private fun resetGroomingSession() {
        groomingGen += 1
        groomingPhotos.value = emptyList()
        groomingVideos.value.forEach { runCatching { it.file.delete() } }
        groomingVideos.value = emptyList()
        groomingMediaBusy.value = false
    }

    private fun parseRecord(o: JsonObject): GroomingRecordUi {
        val videos = o.objList("videos").map { it.int("id") }
        return GroomingRecordUi(
            id = o.int("id"),
            coatSkin = o.str("coat_skin"),
            style = o.str("style"),
            adviceFeedback = o.str("advice_feedback"),
            notes = o.str("notes"),
            visible = o.bool("visible_to_customer", true),
            photoIds = o.arr("photo_ids").mapNotNull { el -> (el as? JsonPrimitive)?.content?.toIntOrNull() },
            videoIds = o.arr("video_ids").mapNotNull { el -> (el as? JsonPrimitive)?.content?.toIntOrNull() }.ifEmpty { videos },
            updatedAt = o.str("updated_at"),
        )
    }

    fun loadGroomingRecord(appointmentId: Int) {
        groomingLoading.value = true
        viewModelScope.launch {
            try {
                val o = Net.getObj("/api/appointments/$appointmentId/grooming-record")
                val rec = o.obj("record")
                if (detail.value?.id == appointmentId) {
                    groomingRecord.value = rec?.let { parseRecord(it) }
                    if (rec != null) resetPendingGroomingMedia()
                }
            } catch (_: Exception) {
                if (detail.value?.id == appointmentId) groomingRecord.value = null
            } finally {
                groomingLoading.value = false
            }
        }
    }

    private fun resetPendingGroomingMedia() {
        groomingPhotos.value = emptyList()
        groomingVideos.value.forEach { runCatching { it.file.delete() } }
        groomingVideos.value = emptyList()
    }

    fun addGroomingPhotos(uris: List<Uri>) {
        if (uris.isEmpty()) return
        val gen = groomingGen
        groomingMediaBusy.value = true
        viewModelScope.launch {
            try {
                photoMutex.withLock {
                    for (uri in uris) {
                        if (gen != groomingGen) return@withLock
                        val existing = groomingRecord.value?.photoIds?.size ?: 0
                        if (existing + groomingPhotos.value.size >= 6) {
                            message.value = "每条洗护记录最多上传 6 张照片"
                            break
                        }
                        val p = PhotoCompressor.compress(getApplication(), uri)
                        if (gen != groomingGen) return@withLock
                        if (p == null) message.value = "有照片读取失败，请换一张试试"
                        else groomingPhotos.value = groomingPhotos.value + PendingPhoto(p.dataUrl, p.bitmap)
                    }
                }
            } finally {
                if (gen == groomingGen) groomingMediaBusy.value = false
            }
        }
    }

    fun addGroomingVideo(uri: Uri) {
        val gen = groomingGen
        groomingMediaBusy.value = true
        viewModelScope.launch {
            try {
                val v = videoMutex.withLock { VideoCompressor.prepare(getApplication(), uri) }
                if (gen != groomingGen) {
                    runCatching { v?.file?.delete() }
                    return@launch
                }
                if (v == null) message.value = "视频读取或压缩失败，请换一个视频"
                else {
                    groomingVideos.value = groomingVideos.value + v
                    if (!v.compressed) message.value = "视频压缩失败，将按原视频上传"
                }
            } catch (_: Exception) {
                if (gen == groomingGen) message.value = "视频处理失败，请换一个视频"
            } finally {
                if (gen == groomingGen) groomingMediaBusy.value = false
            }
        }
    }

    fun removeGroomingPhoto(index: Int) {
        groomingPhotos.value = groomingPhotos.value.filterIndexed { i, _ -> i != index }
    }

    fun removeGroomingVideo(index: Int) {
        val list = groomingVideos.value
        list.getOrNull(index)?.let { runCatching { it.file.delete() } }
        groomingVideos.value = list.filterIndexed { i, _ -> i != index }
    }

    fun deleteGroomingPhoto(photoId: Int) {
        val a = detail.value ?: return
        viewModelScope.launch {
            try {
                Net.delete("/api/grooming-photos/$photoId")
                message.value = "照片已删除"
                loadGroomingRecord(a.id)
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "删除失败"
            }
        }
    }

    fun deleteGroomingVideo(videoId: Int) {
        val a = detail.value ?: return
        viewModelScope.launch {
            try {
                Net.delete("/api/grooming-videos/$videoId")
                message.value = "视频已删除"
                loadGroomingRecord(a.id)
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "删除失败"
            }
        }
    }

    fun saveGrooming(coatSkin: String, style: String, adviceFeedback: String, notes: String, visible: Boolean) {
        val a = detail.value ?: return
        if (groomingSaving.value) return
        if (groomingMediaBusy.value) {
            message.value = "照片或视频正在处理中，请稍候再保存"
            return
        }
        val rec = groomingRecord.value
        val photos = groomingPhotos.value
        val videos = groomingVideos.value
        val fieldsEmpty = coatSkin.isBlank() && style.isBlank() && adviceFeedback.isBlank() && notes.isBlank()
        if (rec == null && fieldsEmpty && photos.isEmpty() && videos.isEmpty()) {
            message.value = "请至少填写一项洗护内容或上传照片/视频"
            return
        }
        val existingPhotos = rec?.photoIds?.size ?: 0
        if (existingPhotos + photos.size > 6) {
            message.value = "每条洗护记录最多上传 6 张照片"
            return
        }
        val totalBytes = photos.sumOf { it.dataUrl.length.toLong() * 3 / 4 } + videos.sumOf { it.sizeBytes }
        if (totalBytes > 200L * 1024 * 1024) {
            message.value = "本次上传的照片和视频总大小不能超过 200MB"
            return
        }
        val gen = groomingGen
        groomingSaving.value = true
        viewModelScope.launch {
            try {
                val meta = buildJsonObject {
                    put("coat_skin", coatSkin.trim())
                    put("style", style.trim())
                    put("advice_feedback", adviceFeedback.trim())
                    put("notes", notes.trim())
                    put("visible_to_customer", visible)
                }
                val parts = mutableListOf<UploadPart>()
                photos.forEachIndexed { i, p ->
                    val bytes = Base64.decode(p.dataUrl.substringAfter(","), Base64.DEFAULT)
                    parts += UploadPart("photo", "photo_${i + 1}.jpg", "image/jpeg", bytes = bytes)
                }
                videos.forEachIndexed { i, v ->
                    val ext = when {
                        v.mime.contains("quicktime") -> "mov"
                        v.mime.contains("webm") -> "webm"
                        else -> "mp4"
                    }
                    parts += UploadPart("video", "video_${i + 1}.$ext", v.mime, file = v.file)
                }
                val res = Api.uploadMultipart("PUT", "/api/appointments/${a.id}/grooming-record", mapOf("meta" to meta.toString()), parts)
                val o = Api.json.parseToJsonElement(res).asObj()
                val recOut = o?.obj("record")
                if (gen == groomingGen) {
                    groomingPhotos.value = emptyList()
                    groomingVideos.value.forEach { runCatching { it.file.delete() } }
                    groomingVideos.value = emptyList()
                }
                if (detail.value?.id == a.id && recOut != null) groomingRecord.value = parseRecord(recOut)
                message.value = if (visible) "洗护记录已保存，已通知客户" else "洗护记录已保存（仅门店可见）"
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "保存失败，请重试"
            } finally {
                groomingSaving.value = false
            }
        }
    }

    fun clearMessage() {
        message.value = null
    }
}
