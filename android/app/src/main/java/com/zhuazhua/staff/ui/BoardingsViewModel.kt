package com.zhuazhua.staff.ui

import android.app.Application
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import android.util.Base64
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.exifinterface.media.ExifInterface
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.zhuazhua.staff.data.Api
import com.zhuazhua.staff.data.ApiException
import com.zhuazhua.staff.data.Boarding
import com.zhuazhua.staff.data.CareLog
import com.zhuazhua.staff.data.Net
import com.zhuazhua.staff.data.UploadPart
import com.zhuazhua.staff.data.asItemList
import com.zhuazhua.staff.data.get
import com.zhuazhua.staff.data.int
import com.zhuazhua.staff.data.str
import com.zhuazhua.staff.data.strOrNull
import com.zhuazhua.staff.util.Format
import com.zhuazhua.staff.util.PendingVideo
import com.zhuazhua.staff.util.VideoCompressor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.ByteArrayOutputStream

data class PendingPhoto(val dataUrl: String, val bitmap: ImageBitmap)

/** 退房结算预览（/api/boardings/:id/checkout-quote 的关键字段）。 */
data class SettlementUi(
    val boardingId: Int,
    val boardingNo: String,
    val petName: String,
    val checkinDate: String,
    val checkoutDate: String,
    val days: Int,
    val subtotalCents: Int,
    val memberDiscountCents: Int,
    val totalCents: Int,
    val depositCents: Int,
    val depositMaxUsableCents: Int,
)

data class CageUi(val id: Int, val code: String, val status: String, val statusLabel: String, val roomTypeId: Int)

class BoardingsViewModel(app: Application) : AndroidViewModel(app) {
    data class UiState(
        val loading: Boolean = false,
        val refreshing: Boolean = false,
        val items: List<Boarding> = emptyList(),
        val error: String? = null,
        val filter: String = "in_house",
    )

    val state = MutableStateFlow(UiState())
    val message = MutableStateFlow<String?>(null)
    val actionBusy = MutableStateFlow(false)

    /** 写护理记录面板 */
    val logTarget = MutableStateFlow<Boarding?>(null)
    val pendingPhotos = MutableStateFlow<List<PendingPhoto>>(emptyList())
    val pendingVideos = MutableStateFlow<List<PendingVideo>>(emptyList())
    val photoBusy = MutableStateFlow(false)
    val videoBusy = MutableStateFlow(false)
    val submitting = MutableStateFlow(false)

    private var photoGen = 0
    private var compressActive = 0
    private val compressMutex = Mutex()
    private val videoMutex = Mutex()

    /** 历史记录面板 */
    val historyTarget = MutableStateFlow<Boarding?>(null)
    val historyLogs = MutableStateFlow<List<CareLog>>(emptyList())
    val historyLoading = MutableStateFlow(false)

    /** 排笼与退房结算 */
    val cagePicker = MutableStateFlow<Boarding?>(null)
    val cageOptions = MutableStateFlow<List<CageUi>>(emptyList())
    val cageLoading = MutableStateFlow(false)
    val settlementTarget = MutableStateFlow<Boarding?>(null)
    val settlement = MutableStateFlow<SettlementUi?>(null)
    val settlementLoading = MutableStateFlow(false)
    val paymentMethods = MutableStateFlow<List<String>>(emptyList())

    private var reqSeq = 0

    init {
        load()
    }

    fun load(refresh: Boolean = false, filter: String = state.value.filter) {
        val seq = ++reqSeq
        state.value = state.value.copy(loading = true, refreshing = refresh, error = null, filter = filter)
        viewModelScope.launch {
            try {
                val path = if (filter.isBlank()) "/api/boardings" else "/api/boardings?status=$filter"
                val list = Api.get<List<Boarding>>(path)
                if (seq != reqSeq) return@launch
                state.value = state.value.copy(items = list, loading = false, refreshing = false, error = null)
            } catch (e: Exception) {
                if (seq != reqSeq) return@launch
                state.value = state.value.copy(
                    loading = false,
                    refreshing = false,
                    error = (e as? ApiException)?.message ?: "加载失败，请检查网络",
                )
            }
        }
    }

    // ---------- 照片/视频待上传 ----------
    private fun resetMediaSession() {
        photoGen += 1
        compressActive = 0
        photoBusy.value = false
        videoBusy.value = false
        pendingPhotos.value = emptyList()
        pendingVideos.value.forEach { runCatching { it.file.delete() } }
        pendingVideos.value = emptyList()
    }

    fun openLogWriter(b: Boarding) {
        resetMediaSession()
        logTarget.value = b
    }

    fun closeLogWriter() {
        if (submitting.value) return
        resetMediaSession()
        logTarget.value = null
    }

    fun removePhoto(index: Int) {
        pendingPhotos.value = pendingPhotos.value.filterIndexed { i, _ -> i != index }
    }

    fun removeVideo(index: Int) {
        val list = pendingVideos.value
        val target = list.getOrNull(index) ?: return
        runCatching { target.file.delete() }
        pendingVideos.value = list.filterIndexed { i, _ -> i != index }
    }

    fun addPhotos(uris: List<Uri>) {
        if (uris.isEmpty() || logTarget.value == null) return
        val gen = photoGen
        compressActive += 1
        photoBusy.value = true
        viewModelScope.launch {
            try {
                compressMutex.withLock {
                    for (uri in uris) {
                        if (gen != photoGen) return@withLock
                        if (pendingPhotos.value.size >= 6) {
                            message.value = "每条护理记录最多上传 6 张照片"
                            break
                        }
                        val p = compressPhoto(uri)
                        if (gen != photoGen) return@withLock
                        if (p == null) {
                            message.value = "有照片读取失败，请换一张试试"
                        } else if (pendingPhotos.value.size < 6) {
                            pendingPhotos.value = pendingPhotos.value + p
                        }
                    }
                }
            } finally {
                if (gen == photoGen) {
                    compressActive = (compressActive - 1).coerceAtLeast(0)
                    photoBusy.value = compressActive > 0
                }
            }
        }
    }

    /** 视频先压缩（最高 720p，H.264/AAC），压缩失败时退回原文件。 */
    fun addVideo(uri: Uri) {
        if (logTarget.value == null) return
        val gen = photoGen
        videoBusy.value = true
        viewModelScope.launch {
            try {
                val v = videoMutex.withLock { VideoCompressor.prepare(getApplication(), uri) }
                if (gen != photoGen) {
                    runCatching { v?.file?.delete() }
                    return@launch
                }
                if (v == null) {
                    message.value = "视频读取或压缩失败，请换一个视频（单个原视频不超过 150MB）"
                } else {
                    pendingVideos.value = pendingVideos.value + v
                    if (!v.compressed) message.value = "视频压缩失败，将按原视频上传"
                }
            } catch (_: Exception) {
                if (gen == photoGen) message.value = "视频处理失败，请换一个视频"
            } finally {
                if (gen == photoGen) videoBusy.value = false
            }
        }
    }

    private suspend fun compressPhoto(uri: Uri): PendingPhoto? = withContext(Dispatchers.IO) {
        try {
            val resolver = getApplication<Application>().contentResolver
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return@withContext null
            var sample = 1
            while (maxOf(bounds.outWidth, bounds.outHeight) / sample > 1920) sample *= 2
            val opts = BitmapFactory.Options().apply { inSampleSize = sample }
            var bmp: Bitmap = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
                ?: return@withContext null

            val orientation = runCatching {
                resolver.openInputStream(uri)?.use {
                    ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
                } ?: ExifInterface.ORIENTATION_NORMAL
            }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)
            val m = Matrix()
            when (orientation) {
                ExifInterface.ORIENTATION_ROTATE_90 -> m.postRotate(90f)
                ExifInterface.ORIENTATION_ROTATE_180 -> m.postRotate(180f)
                ExifInterface.ORIENTATION_ROTATE_270 -> m.postRotate(270f)
                ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> m.postScale(-1f, 1f)
                ExifInterface.ORIENTATION_FLIP_VERTICAL -> m.postScale(1f, -1f)
                ExifInterface.ORIENTATION_TRANSPOSE -> { m.postRotate(90f); m.postScale(-1f, 1f) }
                ExifInterface.ORIENTATION_TRANSVERSE -> { m.postRotate(270f); m.postScale(-1f, 1f) }
            }
            if (!m.isIdentity) {
                val rotated = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true)
                if (rotated != bmp) {
                    bmp.recycle()
                    bmp = rotated
                }
            }
            val maxSide = maxOf(bmp.width, bmp.height)
            if (maxSide > 1440) {
                val scale = 1440f / maxSide
                val scaled = Bitmap.createScaledBitmap(
                    bmp,
                    (bmp.width * scale).toInt().coerceAtLeast(1),
                    (bmp.height * scale).toInt().coerceAtLeast(1),
                    true,
                )
                if (scaled != bmp) {
                    bmp.recycle()
                    bmp = scaled
                }
            }
            val out = ByteArrayOutputStream()
            var quality = 78
            bmp.compress(Bitmap.CompressFormat.JPEG, quality, out)
            while (out.size() > 5_000_000 && quality > 40) {
                out.reset()
                quality -= 12
                bmp.compress(Bitmap.CompressFormat.JPEG, quality, out)
            }
            val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
            PendingPhoto(dataUrl = "data:image/jpeg;base64,$b64", bitmap = bmp.asImageBitmap())
        } catch (_: Exception) {
            null
        }
    }

    fun submitLog(
        b: Boarding,
        food: String,
        water: String,
        walk: String,
        poop: String,
        mood: String,
        notes: String,
        visible: Boolean,
    ) {
        if (submitting.value) return
        if (photoBusy.value || videoBusy.value) {
            message.value = "照片或视频正在处理中，请稍候再保存"
            return
        }
        val f = food.trim().ifBlank { null }
        val w = water.trim().ifBlank { null }
        val wa = walk.trim().ifBlank { null }
        val po = poop.trim().ifBlank { null }
        val mo = mood.trim().ifBlank { null }
        val no = notes.trim().ifBlank { null }
        val photos = pendingPhotos.value
        val videos = pendingVideos.value
        if (f == null && w == null && wa == null && po == null && mo == null && no == null && photos.isEmpty() && videos.isEmpty()) {
            message.value = "请至少填写一项护理内容，或上传照片/视频"
            return
        }
        val totalBytes = photos.sumOf { it.dataUrl.length.toLong() * 3 / 4 } + videos.sumOf { it.sizeBytes }
        if (totalBytes > 200L * 1024 * 1024) {
            message.value = "本条记录的媒体总大小超过 200MB，请减少视频或分段上传"
            return
        }
        val gen = photoGen
        submitting.value = true
        viewModelScope.launch {
            try {
                val meta = buildJsonObject {
                    if (f != null) put("food", f)
                    if (w != null) put("water", w)
                    if (wa != null) put("walk", wa)
                    if (po != null) put("poop", po)
                    if (mo != null) put("mood", mo)
                    if (no != null) put("notes", no)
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
                Api.uploadMultipart("POST", "/api/app/boardings/${b.id}/logs", mapOf("meta" to meta.toString()), parts)
                message.value = "护理记录已保存" + if (visible) "，已通知客户" else "（仅内部可见）"
                if (gen == photoGen) {
                    resetMediaSession()
                    logTarget.value = null
                }
                submitting.value = false
                load()
                if (historyTarget.value?.id == b.id) loadLogs(b)
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "保存失败，请重试"
                submitting.value = false
            }
        }
    }

    // ---------- 历史记录 ----------
    fun openHistory(b: Boarding) {
        historyTarget.value = b
        historyLogs.value = emptyList()
        loadLogs(b)
    }

    fun closeHistory() {
        historyTarget.value = null
    }

    fun loadLogs(b: Boarding) {
        historyLoading.value = true
        viewModelScope.launch {
            try {
                val list = Api.get<List<CareLog>>("/api/app/boardings/${b.id}/logs")
                if (historyTarget.value?.id == b.id) historyLogs.value = list
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "护理记录加载失败"
            } finally {
                historyLoading.value = false
            }
        }
    }

    // ---------- 寄养流程（老板/前台） ----------
    fun openCagePicker(b: Boarding) {
        cagePicker.value = b
        cageLoading.value = true
        cageOptions.value = emptyList()
        viewModelScope.launch {
            try {
                val rows = Net.get("/api/cages/status?from=${b.checkinDate}&to=${b.expectedCheckoutDate}").asItemList()
                if (cagePicker.value?.id != b.id) return@launch
                cageOptions.value = rows.mapNotNull { o ->
                    val status = o.str("status")
                    if (status != "idle" || o.int("room_type_id") != b.roomTypeId) null
                    else CageUi(o.int("id"), o.str("code"), status, o.str("status_label", "空闲"), o.int("room_type_id"))
                }
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "笼位加载失败"
                cagePicker.value = null
            } finally {
                cageLoading.value = false
            }
        }
    }

    fun closeCagePicker() {
        cagePicker.value = null
    }

    fun confirmBoarding(b: Boarding, cageId: Int) {
        if (actionBusy.value) return
        actionBusy.value = true
        viewModelScope.launch {
            try {
                Net.post("/api/boardings/${b.id}/confirm", buildJsonObject { put("cage_id", cageId) })
                message.value = "已确认寄养预约并分配笼位"
                cagePicker.value = null
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "确认失败，请重试"
            } finally {
                actionBusy.value = false
            }
        }
    }

    fun checkinBoarding(b: Boarding, depositCents: Int, method: String) {
        if (actionBusy.value) return
        actionBusy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("deposit_cents", depositCents)
                    if (depositCents > 0) put("deposit_method", method)
                }
                Net.post("/api/boardings/${b.id}/checkin", body)
                message.value = "已办理入住" + if (depositCents > 0) "，收取押金 ${Format.yuan(depositCents)}" else ""
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "入住登记失败"
            } finally {
                actionBusy.value = false
            }
        }
    }

    fun cancelBoarding(b: Boarding, reason: String) {
        if (actionBusy.value) return
        actionBusy.value = true
        viewModelScope.launch {
            try {
                Net.post("/api/boardings/${b.id}/cancel", buildJsonObject { put("reason", reason.trim().ifBlank { "门店取消" }) })
                message.value = "寄养预约已取消"
                load()
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "取消失败"
            } finally {
                actionBusy.value = false
            }
        }
    }

    fun ensurePaymentMethods() {
        if (paymentMethods.value.isNotEmpty()) return
        viewModelScope.launch {
            runCatching { Net.get("/api/payment-methods").asItemList().mapNotNull { it.strOrNull("name") } }
                .onSuccess { if (it.isNotEmpty()) paymentMethods.value = it }
        }
    }

    fun openSettlement(b: Boarding) {
        settlementTarget.value = b
        settlement.value = null
        settlementLoading.value = true
        viewModelScope.launch {
            try {
                if (paymentMethods.value.isEmpty()) {
                    val methods = Net.get("/api/payment-methods").asItemList().mapNotNull { it.strOrNull("name") }
                    paymentMethods.value = methods
                }
                val q = Net.postObj(
                    "/api/boardings/${b.id}/checkout-quote",
                    buildJsonObject { put("checkout_date", Format.todayStr()) },
                )
                if (settlementTarget.value?.id != b.id) return@launch
                settlement.value = SettlementUi(
                    boardingId = b.id,
                    boardingNo = q.str("boarding_no", b.boardingNo),
                    petName = q.str("pet_name", b.petName),
                    checkinDate = q.str("checkin_date", b.checkinDate),
                    checkoutDate = q.str("checkout_date", Format.todayStr()),
                    days = q.int("days", 1),
                    subtotalCents = q.int("subtotal_cents"),
                    memberDiscountCents = q.int("member_discount_total_cents"),
                    totalCents = q.int("total_cents"),
                    depositCents = q.int("deposit_cents"),
                    depositMaxUsableCents = q.int("deposit_max_usable_cents"),
                )
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "结算预览失败"
                settlementTarget.value = null
            } finally {
                settlementLoading.value = false
            }
        }
    }

    fun closeSettlement() {
        if (actionBusy.value) return
        settlementTarget.value = null
        settlement.value = null
    }

    fun settleBoarding(b: Boarding, paymentMethod: String, refundMethod: String) {
        val q = settlement.value ?: return
        if (actionBusy.value) return
        val depositUsed = q.depositMaxUsableCents.coerceAtMost(q.totalCents)
        val refund = (q.depositCents - depositUsed).coerceAtLeast(0)
        val payable = (q.totalCents - depositUsed).coerceAtLeast(0)
        if (payable > 0 && paymentMethod.isBlank()) {
            message.value = "请选择收款方式"
            return
        }
        if (refund > 0 && refundMethod.isBlank()) {
            message.value = "请选择押金退还方式"
            return
        }
        actionBusy.value = true
        viewModelScope.launch {
            try {
                val body = buildJsonObject {
                    put("checkout_date", q.checkoutDate)
                    put("deposit_used_cents", depositUsed)
                    if (refund > 0) put("deposit_refund_method", refundMethod)
                    put(
                        "payments",
                        buildJsonArray {
                            if (payable > 0) {
                                add(
                                    buildJsonObject {
                                        put("method_name", paymentMethod)
                                        put("amount_cents", payable)
                                    },
                                )
                            }
                        },
                    )
                }
                Net.post("/api/boardings/${b.id}/settle", body)
                message.value = "退房结算完成，实收 ${Format.yuan(payable)}" + if (refund > 0) "，退还押金 ${Format.yuan(refund)}" else ""
                settlementTarget.value = null
                settlement.value = null
                load()
                load(filter = "in_house")
            } catch (e: Exception) {
                message.value = (e as? ApiException)?.message ?: "退房结算失败"
            } finally {
                actionBusy.value = false
            }
        }
    }

    fun clearMessage() {
        message.value = null
    }
}
