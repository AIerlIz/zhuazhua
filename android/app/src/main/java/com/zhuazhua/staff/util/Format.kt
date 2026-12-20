package com.zhuazhua.staff.util

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import kotlin.math.abs
import kotlin.math.max

/** 纯函数格式化/日期/校验工具，便于单元测试。 */
object Format {

    private val WEEKDAYS = arrayOf("周一", "周二", "周三", "周四", "周五", "周六", "周日")

    fun yuan(cents: Long?): String {
        val n = cents ?: 0L
        val sign = if (n < 0) "-" else ""
        val a = abs(n)
        val frac = (a % 100).toString().padStart(2, '0')
        return "${sign}¥${a / 100}.$frac"
    }

    fun yuan(cents: Int?): String = yuan(cents?.toLong() ?: 0L)

    /** 金额不带小数（用于整数元展示），仍以分传入。 */
    fun yuanShort(cents: Long?): String {
        val n = cents ?: 0L
        return if (n % 100 == 0L) "¥${n / 100}" else yuan(n)
    }

    fun roleLabel(role: String?): String = when (role) {
        "owner" -> "店长"
        "frontdesk" -> "前台"
        "groomer" -> "美容师"
        else -> role ?: ""
    }

    fun speciesLabel(species: String?): String = when (species) {
        "dog" -> "狗狗"
        "cat" -> "猫咪"
        "other" -> "其他"
        else -> ""
    }

    fun boardingStatusLabel(status: String?): String = when (status) {
        "pending" -> "待确认"
        "confirmed" -> "已确认"
        "in_house" -> "在住"
        "checked_out" -> "已退房"
        "cancelled" -> "已取消"
        else -> status ?: ""
    }

    fun todayStr(): String = LocalDate.now().toString()

    fun dateAdd(date: String, days: Long): String = LocalDate.parse(date).plusDays(days).toString()

    fun weekdayShort(date: String): String {
        val d = runCatching { LocalDate.parse(date) }.getOrNull() ?: return ""
        return WEEKDAYS[d.dayOfWeek.value - 1]
    }

    fun monthDayLabel(date: String): String {
        val d = runCatching { LocalDate.parse(date) }.getOrNull() ?: return date
        return "${d.monthValue}月${d.dayOfMonth}日"
    }

    fun dayNum(date: String): String = date.drop(8).take(2).trimStart('0').ifEmpty { "0" }

    fun dateLabel(date: String, today: String = todayStr()): String {
        val prefix = when (date) {
            today -> "今天"
            dateAdd(today, 1) -> "明天"
            dateAdd(today, -1) -> "昨天"
            else -> null
        }
        val md = "${monthDayLabel(date)} ${weekdayShort(date)}"
        return if (prefix != null) "$prefix · $md" else md
    }

    /** "2026-12-18 16:00" -> "16:00" */
    fun timeOf(dateTime: String?): String {
        val s = dateTime ?: return ""
        return if (s.length >= 16) s.substring(11, 16) else s
    }

    private fun minutesOfDay(dateTime: String): Int {
        val t = timeOf(dateTime)
        val parts = t.split(":")
        if (parts.size < 2) return 0
        val h = parts[0].toIntOrNull() ?: 0
        val m = parts[1].toIntOrNull() ?: 0
        return h * 60 + m
    }

    /** 开始时间 + 时长（分钟）→ "HH:mm"（跨天取模）。 */
    fun endTime(startAt: String, durationMinutes: Int): String {
        val total = (minutesOfDay(startAt) + max(0, durationMinutes)) % 1440
        val h = total / 60
        val m = total % 60
        return "%02d:%02d".format(h, m)
    }

    /** 开始时间 + 时长 → 结束时间展示；跨午夜时加“次日”前缀，如 "次日 00:30"。 */
    fun endTimeLabel(startAt: String, durationMinutes: Int): String {
        val start = parseDateTime(startAt) ?: return endTime(startAt, durationMinutes)
        val end = start.plusMinutes(max(0, durationMinutes).toLong())
        val hhmm = "%02d:%02d".format(end.hour, end.minute)
        return if (end.toLocalDate() != start.toLocalDate()) "次日 $hhmm" else hhmm
    }

    private fun parseDateTime(s: String): LocalDateTime? {
        if (s.length < 16) return null
        return runCatching { LocalDateTime.parse(s.substring(0, 16).replace(' ', 'T')) }.getOrNull()
    }

    /** "2026-12-18 16:00" 或 "2026-12-18 16:00:00" -> "12-18 16:00" */
    fun shortDateTime(dateTime: String?): String {
        val s = dateTime ?: return ""
        return when {
            s.length >= 16 -> s.substring(5, 16)
            s.length >= 10 -> s.substring(5, 10)
            else -> s
        }
    }

    fun nightsBetween(checkin: String, checkout: String): Int {
        val a = runCatching { LocalDate.parse(checkin) }.getOrNull() ?: return 1
        val b = runCatching { LocalDate.parse(checkout) }.getOrNull() ?: return 1
        return max(1, ChronoUnit.DAYS.between(a, b).toInt())
    }

    /** 两个预约时间区间 [start, start+dur) 是否重叠（按完整日期时间比较，支持跨午夜）。 */
    fun overlaps(startA: String, durA: Int, startB: String, durB: Int): Boolean {
        val a = parseDateTime(startA) ?: return false
        val b = parseDateTime(startB) ?: return false
        val endA = a.plusMinutes(max(0, durA).toLong())
        val endB = b.plusMinutes(max(0, durB).toLong())
        return a.isBefore(endB) && b.isBefore(endA)
    }

    /** 规范服务器地址：补全 https://、去尾部斜杠。 */
    fun normalizeServerUrl(raw: String): String {
        var s = raw.trim()
        if (s.isEmpty()) return ""
        if (!s.contains("://")) s = "https://$s"
        while (s.endsWith("/")) s = s.dropLast(1)
        return s
    }

    fun isValidServerUrl(raw: String): Boolean {
        val u = raw.trim()
        if (!u.startsWith("https://") && !u.startsWith("http://")) return false
        if (u.any { it.isWhitespace() }) return false
        val authority = u.substringAfter("://").substringBefore("/").substringBefore("?").substringBefore("#")
        if (authority.isEmpty() || authority.contains("@")) return false
        val host = authority.substringBefore(":").lowercase()
        if (authority.contains(":")) {
            val port = authority.substringAfter(":").toIntOrNull() ?: return false
            if (port !in 1..65535) return false
        }
        if (host == "localhost") return true
        // 必须是带点的域名或 IP（如 zhuazhua.aierliz.top、10.0.2.2），拒绝「abc」这类随手输入
        val labels = host.split(".")
        if (labels.size < 2) return false
        return labels.all { label ->
            label.isNotEmpty() && label.length <= 63 &&
                label.all { it in 'a'..'z' || it in '0'..'9' || it == '-' } &&
                !label.startsWith("-") && !label.endsWith("-")
        }
    }

    fun isHttpUrl(raw: String): Boolean = raw.trim().startsWith("http://")

    fun monthOf(dateTime: String): String = if (dateTime.length >= 7) dateTime.substring(0, 7) else dateTime

    fun monthLabel(month: String): String {
        val ym = runCatching { YearMonth.parse(month) }.getOrNull() ?: return month
        return "${ym.year}年${ym.monthValue}月"
    }

    fun monthAdd(month: String, delta: Long): String = YearMonth.parse(month).plusMonths(delta).toString()

    fun nowStr(): String = LocalDateTime.now().withNano(0).toString().replace('T', ' ')

    fun todayStart(): String = "${todayStr()} 00:00"

    fun timeAt(date: String, minutes: Int): String = "${date} %02d:%02d".format(minutes / 60, minutes % 60)

    fun parseTimeOrNull(t: String): LocalTime? = runCatching { LocalTime.parse(t) }.getOrNull()
}
