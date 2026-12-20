package com.zhuazhua.staff.util

import android.content.Context
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Log
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID
import kotlin.coroutines.resume

/** 准备上传的视频：优先 media3 Transformer 压缩（H.264/AAC、高度限制到 720 以内）；失败时退回原文件。 */
data class PendingVideo(
    val file: File,
    val mime: String,
    val displayName: String,
    val sizeBytes: Long,
    val compressed: Boolean,
)

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
object VideoCompressor {
    private const val MAX_HEIGHT = 720
    private const val MAX_FALLBACK_BYTES = 150L * 1024 * 1024

    suspend fun prepare(context: Context, uri: Uri): PendingVideo? {
        val app = context.applicationContext
        val resolver = app.contentResolver
        val mime = (resolver.getType(uri) ?: "video/mp4").lowercase().substringBefore(';')
        val displayName = queryDisplayName(context, uri) ?: "视频"
        val compressed = withContext(Dispatchers.IO) { runCompression(app, uri) }
        if (compressed != null) {
            return PendingVideo(compressed, "video/mp4", displayName, compressed.length(), true)
        }
        // 压缩失败（个别机型编码器不支持等）：按原文件上传；超过 150MB 的原视频不再接受
        val ext = when {
            mime.contains("quicktime") -> "mov"
            mime.contains("webm") -> "webm"
            else -> "mp4"
        }
        val raw = File(app.cacheDir, "upload_video_${UUID.randomUUID()}.$ext")
        val copied = withContext(Dispatchers.IO) {
            runCatching {
                resolver.openInputStream(uri)?.use { input ->
                    raw.outputStream().use { out -> input.copyTo(out) }
                } ?: return@runCatching null
                raw
            }.getOrNull()
        } ?: return null
        if (copied.length() > MAX_FALLBACK_BYTES) {
            copied.delete()
            return null
        }
        return PendingVideo(copied, if (mime.startsWith("video/")) mime else "video/mp4", displayName, copied.length(), false)
    }

    private fun queryDisplayName(context: Context, uri: Uri): String? = runCatching {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0) else null
        }
    }.getOrNull()

    private suspend fun runCompression(context: Context, uri: Uri): File? {
        val output = File(context.cacheDir, "upload_video_${UUID.randomUUID()}.mp4")
        var targetHeight = MAX_HEIGHT
        runCatching {
            val retriever = MediaMetadataRetriever()
            try {
                retriever.setDataSource(context, uri)
                val h = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull()
                val w = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull()
                if (h != null && h > 0) targetHeight = minOf(h, if (w != null && w > h) MAX_HEIGHT else MAX_HEIGHT)
                if (w != null && w > 0 && h != null && h > 0) {
                    // 竖屏视频高度可能远大于宽度，按“最长边不超过 1280、高度不超过 720”取更严格的比例
                    val longest = maxOf(w, h)
                    if (longest > 1280) targetHeight = (h * 1280 / longest).coerceAtLeast(1)
                    targetHeight = minOf(targetHeight, MAX_HEIGHT)
                }
            } finally {
                runCatching { retriever.release() }
            }
        }
        if (targetHeight <= 0) targetHeight = MAX_HEIGHT

        val edited = EditedMediaItem.Builder(MediaItem.fromUri(uri))
            .setEffects(Effects(emptyList(), listOf(Presentation.createForHeight(targetHeight))))
            .build()

        // Transformer 的 start/cancel 必须在创建它的线程（主线程 Looper）调用，否则会抛线程校验异常
        val ok = withContext(Dispatchers.Main.immediate) {
            suspendCancellableCoroutine { cont ->
                var resumed = false
                fun finish(value: Boolean) {
                    if (!resumed) {
                        resumed = true
                        if (cont.isActive) cont.resume(value)
                    }
                }
                try {
                    val transformer = Transformer.Builder(context)
                        .setVideoMimeType(MimeTypes.VIDEO_H264)
                        .setAudioMimeType(MimeTypes.AUDIO_AAC)
                        .build()
                    transformer.addListener(object : Transformer.Listener {
                        override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                            Log.i("VideoCompressor", "onCompleted: size=${exportResult.fileSizeBytes} durationMs=${exportResult.durationMs}")
                            finish(true)
                        }

                        override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                            Log.w("VideoCompressor", "onError: code=${exportException.errorCode} msg=${exportException.message}", exportException)
                            finish(false)
                        }
                    })
                    transformer.start(edited, output.absolutePath)
                    cont.invokeOnCancellation {
                        runCatching { transformer.cancel() }
                    }
                } catch (t: Throwable) {
                    Log.w("VideoCompressor", "start failed", t)
                    finish(false)
                }
            }
        }
        return if (ok && output.exists() && output.length() > 0) output else {
            output.delete()
            null
        }
    }
}
