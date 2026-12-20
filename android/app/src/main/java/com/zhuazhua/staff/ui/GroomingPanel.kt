package com.zhuazhua.staff.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.zhuazhua.staff.data.Api
import com.zhuazhua.staff.data.AppGraph
import com.zhuazhua.staff.ui.theme.CardBorder
import com.zhuazhua.staff.ui.theme.Danger
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.Teal
import com.zhuazhua.staff.ui.theme.TealDeep

@Composable
fun GroomingPanel(
    editable: Boolean,
    record: GroomingRecordUi?,
    loading: Boolean,
    saving: Boolean,
    photos: List<PendingPhoto>,
    videos: List<com.zhuazhua.staff.util.PendingVideo>,
    mediaBusy: Boolean,
    onAddPhotos: (List<Uri>) -> Unit,
    onAddVideo: (Uri) -> Unit,
    onRemovePhoto: (Int) -> Unit,
    onRemoveVideo: (Int) -> Unit,
    onDeletePhoto: (Int) -> Unit,
    onDeleteVideo: (Int) -> Unit,
    onSave: (String, String, String, String, Boolean) -> Unit,
) {
    val ctx = LocalContext.current
    val imgLoader = remember { AppGraph.imageLoader(ctx) }
    val key = record?.updatedAt ?: "new"
    var coatSkin by remember(key) { mutableStateOf(record?.coatSkin ?: "") }
    var style by remember(key) { mutableStateOf(record?.style ?: "") }
    var advice by remember(key) { mutableStateOf(record?.adviceFeedback ?: "") }
    var notes by remember(key) { mutableStateOf(record?.notes ?: "") }
    var visible by remember(key) { mutableStateOf(record?.visible ?: true) }

    val pickPhotos = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(6)) { uris -> onAddPhotos(uris) }
    val pickVideo = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri -> if (uri != null) onAddVideo(uri) }

    val existingPhotos = record?.photoIds ?: emptyList()
    val existingVideos = record?.videoIds ?: emptyList()
    val photoCount = existingPhotos.size + photos.size

    ZzCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("洗护记录", color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                if (loading) CircularProgressIndicator(Modifier.size(15.dp), color = Teal, strokeWidth = 2.dp)
            }
            if (record == null && !loading && !editable) {
                Text("尚无洗护记录", color = Muted, fontSize = 13.sp)
            }
            if (editable) {
                GroomField("毛况/皮肤", coatSkin, { coatSkin = it }, "如 毛发偏干、皮肤有轻微皮屑")
                GroomField("造型/剪毛", style, { style = it }, "如 泰迪装、修剪脚底毛")
                GroomField("下次建议/客户反馈", advice, { advice = it }, "如 建议 4 周后复查、客户希望耳朵修短")
                GroomField("备注", notes, { notes = it }, "其他补充说明")
            } else if (record != null) {
                val pairs = listOf(
                    "毛况/皮肤" to record.coatSkin,
                    "造型/剪毛" to record.style,
                    "建议/反馈" to record.adviceFeedback,
                    "备注" to record.notes,
                ).filter { it.second.isNotBlank() }
                pairs.forEach { (label, value) ->
                    Row(Modifier.fillMaxWidth()) {
                        Text("$label：", color = Muted, fontSize = 12.5.sp, modifier = Modifier.width(84.dp))
                        Text(value, color = Ink, fontSize = 13.sp, modifier = Modifier.weight(1f))
                    }
                }
                if (pairs.isEmpty()) Text("（仅包含照片/视频）", color = Muted, fontSize = 12.5.sp)
            }

            if (existingPhotos.isNotEmpty()) {
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    existingPhotos.forEach { pid ->
                        Box(Modifier.size(88.dp)) {
                            AsyncImage(
                                model = ImageRequest.Builder(ctx).data(Api.groomingPhotoUrl(pid)).crossfade(true).build(),
                                imageLoader = imgLoader,
                                contentDescription = "洗护照片",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.size(88.dp).clip(RoundedCornerShape(10.dp)).background(Color(0xFFEDF1EF)),
                            )
                            if (editable) {
                                Box(
                                    Modifier.align(Alignment.TopEnd).padding(3.dp).size(22.dp).clip(CircleShape).background(Color(0xCC1E2A28))
                                        .clickable(enabled = !saving) { onDeletePhoto(pid) },
                                    contentAlignment = Alignment.Center,
                                ) { Icon(Icons.Default.Close, contentDescription = "删除照片", tint = Color.White, modifier = Modifier.size(14.dp)) }
                            }
                        }
                    }
                }
            }
            if (existingVideos.isNotEmpty()) {
                existingVideos.forEach { vid ->
                    Column {
                        AuthVideo(Api.groomingVideoUrl(vid))
                        if (editable) {
                            Text(
                                "删除该视频",
                                color = Danger,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.clickable(enabled = !saving) { onDeleteVideo(vid) }.padding(vertical = 4.dp),
                            )
                        }
                    }
                }
            }

            if (editable) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("新增照片", color = Ink2, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.width(6.dp))
                    Text("${photoCount}/6（已有 ${existingPhotos.size} 张）", color = Muted, fontSize = 11.5.sp)
                }
                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    photos.forEachIndexed { index, p ->
                        Box(Modifier.size(72.dp)) {
                            Image(
                                bitmap = p.bitmap,
                                contentDescription = "待上传洗护照片 ${index + 1}",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.size(72.dp).clip(RoundedCornerShape(10.dp)).background(Color(0xFFEDF1EF)),
                            )
                            Box(
                                Modifier.align(Alignment.TopEnd).padding(3.dp).size(20.dp).clip(CircleShape).background(Color(0xCC1E2A28))
                                    .clickable(enabled = !saving) { onRemovePhoto(index) },
                                contentAlignment = Alignment.Center,
                            ) { Icon(Icons.Default.Close, contentDescription = "移除照片", tint = Color.White, modifier = Modifier.size(13.dp)) }
                        }
                    }
                    if (photoCount < 6) {
                        Box(
                            Modifier.size(72.dp).clip(RoundedCornerShape(10.dp)).background(Color.White)
                                .border(1.5.dp, CardBorder, RoundedCornerShape(10.dp))
                                .clickable(enabled = !saving && !mediaBusy) {
                                    pickPhotos.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Icon(Icons.Default.Add, contentDescription = null, tint = Teal, modifier = Modifier.size(20.dp))
                                Text("添加照片", color = TealDeep, fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }

                videos.forEachIndexed { index, v ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color(0xFFF6F8F7)).padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text("视频 ${index + 1}：${v.displayName}", color = Ink, fontSize = 12.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("%.1f MB".format(v.sizeBytes / 1024.0 / 1024.0) + if (v.compressed) " · 已压缩" else " · 原视频（未能压缩）", color = Muted, fontSize = 11.sp)
                        }
                        Text("移除", color = Danger, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.clickable(enabled = !saving) { onRemoveVideo(index) }.padding(6.dp))
                    }
                }
                OutlinedButton(
                    onClick = { pickVideo.launch("video/*") },
                    enabled = !saving && !mediaBusy,
                    modifier = Modifier.fillMaxWidth().height(40.dp),
                    shape = RoundedCornerShape(11.dp),
                ) {
                    if (mediaBusy) {
                        CircularProgressIndicator(Modifier.size(14.dp), color = Teal, strokeWidth = 2.dp)
                        Spacer(Modifier.width(6.dp))
                        Text("正在处理照片/视频…", color = TealDeep, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    } else {
                        Icon(Icons.Default.Add, contentDescription = null, tint = TealDeep, modifier = Modifier.size(17.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("添加视频（上传前压缩，不限数量）", color = TealDeep, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("对客户可见", color = Ink, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold)
                        Text("保存后客户 App 可见并收到消息提醒；完成后媒体保留 3 天", color = Muted, fontSize = 11.sp)
                    }
                    Switch(checked = visible, onCheckedChange = { visible = it }, enabled = !saving, colors = SwitchDefaults.colors(checkedTrackColor = Teal, checkedThumbColor = Color.White))
                }
                PrimaryButton(
                    if (saving) "保存中…" else "保存洗护记录",
                    { onSave(coatSkin, style, advice, notes, visible) },
                    Modifier.fillMaxWidth(),
                    enabled = !saving && !mediaBusy,
                    busy = saving,
                )
            }
        }
    }
}

@Composable
private fun GroomField(label: String, value: String, onChange: (String) -> Unit, placeholder: String) {
    Column {
        Text(label, color = Ink2, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(3.dp))
        OutlinedTextField(
            value = value,
            onValueChange = onChange,
            modifier = Modifier.fillMaxWidth(),
            placeholder = { Text(placeholder, color = Color(0xFFA9B4B0), fontSize = 12.5.sp) },
            shape = RoundedCornerShape(11.dp),
            maxLines = 3,
        )
    }
}
