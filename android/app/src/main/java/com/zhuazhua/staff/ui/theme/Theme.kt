package com.zhuazhua.staff.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// ---- 品牌色（与 Web 管理端 / 客户 PWA 同一套：松石绿 + 杏色） ----
val Teal = Color(0xFF167A6D)
val TealDark = Color(0xFF154B45)
val TealDeep = Color(0xFF0E3B36)
val TealSoft = Color(0xFFE1F1ED)
val Apricot = Color(0xFFEE8A3C)
val ApricotDark = Color(0xFFD2732A)
val ApricotSoft = Color(0xFFFFEEE0)
val ApricotInk = Color(0xFF9C5110)
val Bg = Color(0xFFF5F7F4)
val Ink = Color(0xFF1E2A28)
val Ink2 = Color(0xFF4E5C59)
val Muted = Color(0xFF87938F)
val CardBorder = Color(0xFFE4EAE7)
val Danger = Color(0xFFD6455D)
val DangerSoft = Color(0xFFFDE8EC)
val DangerInk = Color(0xFFA3263B)
val Ok = Color(0xFF1F8F5F)
val OkSoft = Color(0xFFE3F5EC)
val OkInk = Color(0xFF12603F)
val Warn = Color(0xFFB57A10)
val WarnSoft = Color(0xFFFDF4DC)
val WarnInk = Color(0xFF855A05)
val Purple = Color(0xFF6A48B0)
val PurpleSoft = Color(0xFFF0E7FB)
val Blue = Color(0xFF3F7FA6)
val BlueSoft = Color(0xFFE6F0F7)

private val ZzColors = lightColorScheme(
    primary = Teal,
    onPrimary = Color.White,
    primaryContainer = TealSoft,
    onPrimaryContainer = TealDeep,
    secondary = Apricot,
    onSecondary = Color.White,
    secondaryContainer = ApricotSoft,
    onSecondaryContainer = ApricotInk,
    tertiary = Blue,
    onTertiary = Color.White,
    tertiaryContainer = BlueSoft,
    onTertiaryContainer = Color(0xFF234B63),
    background = Bg,
    onBackground = Ink,
    surface = Color.White,
    onSurface = Ink,
    surfaceVariant = Color(0xFFEDF2EF),
    onSurfaceVariant = Ink2,
    outline = Color(0xFFC9D4D0),
    outlineVariant = CardBorder,
    error = Danger,
    onError = Color.White,
    errorContainer = DangerSoft,
    onErrorContainer = DangerInk,
    surfaceContainer = Color.White,
    surfaceContainerHigh = Color.White,
    surfaceContainerLow = Color.White,
    surfaceContainerLowest = Color.White,
)

private val ZzTypography = Typography(
    headlineSmall = TextStyle(fontSize = 24.sp, lineHeight = 30.sp, fontWeight = FontWeight.Bold, color = Ink),
    titleLarge = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.Bold, color = Ink),
    titleMedium = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.Bold, color = Ink),
    titleSmall = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, color = Ink),
    bodyLarge = TextStyle(fontSize = 15.sp, lineHeight = 22.sp, color = Ink),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, color = Ink),
    bodySmall = TextStyle(fontSize = 12.5.sp, lineHeight = 18.sp, color = Ink2),
    labelLarge = TextStyle(fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold),
    labelMedium = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium),
    labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 14.sp, fontWeight = FontWeight.Medium),
)

private val ZzShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(20.dp),
    extraLarge = RoundedCornerShape(26.dp),
)

@Composable
fun ZhuazhuaTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = ZzColors,
        typography = ZzTypography,
        shapes = ZzShapes,
        content = content,
    )
}
