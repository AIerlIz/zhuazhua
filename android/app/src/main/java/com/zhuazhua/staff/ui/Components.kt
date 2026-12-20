package com.zhuazhua.staff.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.zhuazhua.staff.ui.theme.Apricot
import com.zhuazhua.staff.ui.theme.ApricotInk
import com.zhuazhua.staff.ui.theme.ApricotSoft
import com.zhuazhua.staff.ui.theme.CardBorder
import com.zhuazhua.staff.ui.theme.Danger
import com.zhuazhua.staff.ui.theme.DangerInk
import com.zhuazhua.staff.ui.theme.DangerSoft
import com.zhuazhua.staff.ui.theme.Ink
import com.zhuazhua.staff.ui.theme.Ink2
import com.zhuazhua.staff.ui.theme.Muted
import com.zhuazhua.staff.ui.theme.Ok
import com.zhuazhua.staff.ui.theme.OkInk
import com.zhuazhua.staff.ui.theme.OkSoft
import com.zhuazhua.staff.ui.theme.Teal
import com.zhuazhua.staff.ui.theme.TealDark
import com.zhuazhua.staff.ui.theme.TealDeep
import com.zhuazhua.staff.ui.theme.TealSoft
import com.zhuazhua.staff.ui.theme.WarnInk
import com.zhuazhua.staff.ui.theme.WarnSoft

/** 杏色爪印矢量（Canvas 绘制，用于登录页与空状态）。 */
@Composable
fun PawMark(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val w = size.width
        val h = size.height
        drawOval(color, topLeft = Offset(w * 0.27f, h * 0.47f), size = Size(w * 0.46f, h * 0.36f))
        fun toe(cx: Float, cy: Float, rw: Float, rh: Float, deg: Float) {
            rotate(degrees = deg, pivot = Offset(w * cx, h * cy)) {
                drawOval(
                    color = color,
                    topLeft = Offset(w * (cx - rw / 2f), h * (cy - rh / 2f)),
                    size = Size(w * rw, h * rh),
                )
            }
        }
        toe(0.185f, 0.37f, 0.155f, 0.20f, -18f)
        toe(0.40f, 0.215f, 0.155f, 0.21f, -6f)
        toe(0.60f, 0.215f, 0.155f, 0.21f, 6f)
        toe(0.815f, 0.37f, 0.155f, 0.20f, 18f)
    }
}

/** 品牌渐变头部背景（顶部松石绿渐变，底部大圆角）。 */
fun headerBrush(): Brush = Brush.verticalGradient(listOf(TealDark, Color(0xFF1F5E56), Color(0xFF286E63)))

val HeaderShape = RoundedCornerShape(bottomStart = 26.dp, bottomEnd = 26.dp)

@Composable
fun StatusBadge(text: String, bg: Color, fg: Color) {
    Box(
        Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(bg)
            .padding(horizontal = 9.dp, vertical = 2.5.dp),
    ) {
        Text(text, color = fg, fontSize = 11.5.sp, fontWeight = FontWeight.Bold, maxLines = 1)
    }
}

data class BadgeColors(val bg: Color, val fg: Color)

fun apptStatusStyle(status: String): BadgeColors = when (status) {
    "pending" -> BadgeColors(WarnSoft, WarnInk)
    "booked" -> BadgeColors(TealSoft, TealDeep)
    "arrived" -> BadgeColors(ApricotSoft, ApricotInk)
    "in_service" -> BadgeColors(OkSoft, OkInk)
    "completed" -> BadgeColors(Color(0xFFEDF1EF), Ink2)
    "cancelled" -> BadgeColors(Color(0xFFEDF1EF), Muted)
    "no_show" -> BadgeColors(DangerSoft, DangerInk)
    else -> BadgeColors(Color(0xFFEDF1EF), Ink2)
}

@Composable
fun ApptStatusBadge(appt: com.zhuazhua.staff.data.Appointment) {
    val c = apptStatusStyle(appt.status)
    StatusBadge(appt.statusLabel.ifBlank { appt.status }, c.bg, c.fg)
}

/** 白色圆角卡片，带细边框；传入 onClick 可点击（带水波纹）。 */
@Composable
fun ZzCard(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(16.dp)
    val base = Modifier
        .clip(shape)
        .background(Color.White)
        .border(1.dp, CardBorder, shape)
        .let { m -> if (onClick != null) m.clickable(role = Role.Button, onClick = onClick) else m }
    Column(modifier.then(base), content = content)
}

/** 圆形首字头像。 */
@Composable
fun ZzAvatar(text: String, bg: Color = TealSoft, fg: Color = TealDeep, size: Dp = 44.dp) {
    Box(
        Modifier
            .size(size)
            .clip(CircleShape)
            .background(bg),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text.ifBlank { "?" }.take(1),
            color = fg,
            fontWeight = FontWeight.Bold,
            fontSize = (size.value * 0.42f).sp,
        )
    }
}

@Composable
fun EmptyState(title: String, hint: String? = null, modifier: Modifier = Modifier) {
    Column(
        modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 42.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            Modifier.size(64.dp).clip(CircleShape).background(TealSoft),
            contentAlignment = Alignment.Center,
        ) {
            PawMark(color = Teal, modifier = Modifier.size(32.dp))
        }
        Spacer(Modifier.height(12.dp))
        Text(title, color = Ink, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, textAlign = TextAlign.Center)
        if (hint != null) {
            Spacer(Modifier.height(4.dp))
            Text(hint, color = Muted, fontSize = 12.5.sp, textAlign = TextAlign.Center)
        }
    }
}

@Composable
fun ErrorBanner(text: String, onRetry: (() -> Unit)? = null, modifier: Modifier = Modifier) {
    Row(
        modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(DangerSoft).padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text, color = DangerInk, fontSize = 13.sp, modifier = Modifier.weight(1f), maxLines = 3, overflow = TextOverflow.Ellipsis)
        if (onRetry != null) {
            Spacer(Modifier.width(8.dp))
            FilledTonalButton(onClick = onRetry, shape = RoundedCornerShape(999.dp)) {
                Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(15.dp), tint = TealDeep)
                Spacer(Modifier.width(4.dp))
                Text("重试", color = TealDeep, fontSize = 12.5.sp)
            }
        }
    }
}

@Composable
fun InfoNotice(text: String, modifier: Modifier = Modifier, tone: String = "teal") {
    val bg = if (tone == "warn") WarnSoft else TealSoft
    val fg = if (tone == "warn") WarnInk else TealDeep
    Row(
        modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(bg).padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        Text(text, color = fg, fontSize = 12.5.sp, lineHeight = 18.sp)
    }
}

@Composable
fun MetricCell(label: String, value: String, modifier: Modifier = Modifier, valueColor: Color = Ink) {
    Column(
        modifier.clip(RoundedCornerShape(12.dp)).background(Color(0xFFF3F6F4)).padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        Text(label, color = Muted, fontSize = 11.5.sp)
        Spacer(Modifier.height(2.dp))
        Text(value, color = valueColor, fontWeight = FontWeight.Bold, fontSize = 17.sp, maxLines = 1)
    }
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier) {
    Text(
        text,
        modifier = modifier.padding(start = 2.dp, top = 4.dp),
        fontSize = 15.sp,
        fontWeight = FontWeight.Bold,
        color = Ink,
    )
}

@Composable
fun DetailRow(label: String, content: @Composable () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(vertical = 5.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(label, color = Muted, fontSize = 13.sp, modifier = Modifier.width(62.dp).padding(top = 1.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) { content() }
    }
}

@Composable
fun PillButtonText(text: String, color: Color = MaterialTheme.colorScheme.onPrimary) {
    Text(text, color = color, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
}
