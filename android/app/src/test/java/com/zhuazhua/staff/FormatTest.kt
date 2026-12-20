package com.zhuazhua.staff

import com.zhuazhua.staff.util.Format
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FormatTest {
    @Test
    fun yuanFormatsCents() {
        assertEquals("¥0.00", Format.yuan(0))
        assertEquals("¥170.05", Format.yuan(17005))
        assertEquals("¥199.00", Format.yuan(19900))
        assertEquals("-¥19.90", Format.yuan(-1990))
        assertEquals("¥199", Format.yuanShort(19900))
        assertEquals("¥199.50", Format.yuanShort(19950))
    }

    @Test
    fun labels() {
        assertEquals("店长", Format.roleLabel("owner"))
        assertEquals("前台", Format.roleLabel("frontdesk"))
        assertEquals("美容师", Format.roleLabel("groomer"))
        assertEquals("狗狗", Format.speciesLabel("dog"))
        assertEquals("猫咪", Format.speciesLabel("cat"))
        assertEquals("在住", Format.boardingStatusLabel("in_house"))
        assertEquals("已退房", Format.boardingStatusLabel("checked_out"))
    }

    @Test
    fun timeHelpers() {
        assertEquals("16:00", Format.timeOf("2026-12-18 16:00"))
        assertEquals("16:00", Format.timeOf("2026-12-18 16:00:00"))
        assertEquals("17:30", Format.endTime("2026-12-18 16:00", 90))
        assertEquals("00:30", Format.endTime("2026-12-18 23:00", 90))
        assertEquals("17:30", Format.endTimeLabel("2026-12-18 16:00", 90))
        assertEquals("次日 00:30", Format.endTimeLabel("2026-12-18 23:00", 90))
        assertEquals("次日 00:00", Format.endTimeLabel("2026-12-18 23:00", 60))
        assertEquals("12-18 16:00", Format.shortDateTime("2026-12-18 16:00:00"))
        assertEquals("12-18", Format.shortDateTime("2026-12-18"))
        assertEquals("12月18日", Format.monthDayLabel("2026-12-18"))
        assertEquals("18", Format.dayNum("2026-12-18"))
        assertEquals("周五", Format.weekdayShort("2026-12-18"))
        assertEquals("周一", Format.weekdayShort("2026-12-21"))
    }

    @Test
    fun dateHelpers() {
        assertEquals("2026-12-19", Format.dateAdd("2026-12-18", 1))
        assertEquals("2027-01-01", Format.dateAdd("2026-12-31", 1))
        assertEquals("今天 · 12月18日 周五", Format.dateLabel("2026-12-18", "2026-12-18"))
        assertEquals("明天 · 12月19日 周六", Format.dateLabel("2026-12-19", "2026-12-18"))
        assertEquals("12月20日 周日", Format.dateLabel("2026-12-20", "2026-12-18"))
        assertEquals(2, Format.nightsBetween("2026-12-18", "2026-12-20"))
        assertEquals(1, Format.nightsBetween("2026-12-18", "2026-12-18"))
        assertEquals("2026-12", Format.monthOf("2026-12-18 10:00"))
        assertEquals("2026年12月", Format.monthLabel("2026-12"))
        assertEquals("2027-01", Format.monthAdd("2026-12", 1))
        assertEquals("2026-11", Format.monthAdd("2026-12", -1))
    }

    @Test
    fun overlapsDetectsSameDayOverlapOnly() {
        assertTrue(Format.overlaps("2026-12-19 10:30", 60, "2026-12-19 11:00", 60))
        assertFalse(Format.overlaps("2026-12-19 10:30", 60, "2026-12-19 11:30", 30))
        assertFalse(Format.overlaps("2026-12-19 10:00", 60, "2026-12-19 11:00", 60))
        assertTrue(Format.overlaps("2026-12-19 10:00", 60, "2026-12-19 10:30", 30))
        assertFalse(Format.overlaps("2026-12-19 10:00", 60, "2026-12-20 10:00", 60))
        // 跨午夜：23:00 起 90 分钟与次日 00:15 起 30 分钟重叠；与次日 00:30 起不重叠
        assertTrue(Format.overlaps("2026-12-18 23:00", 90, "2026-12-19 00:15", 30))
        assertFalse(Format.overlaps("2026-12-18 23:00", 90, "2026-12-19 00:30", 30))
        assertTrue(Format.overlaps("2026-12-19 00:00", 30, "2026-12-18 23:45", 30))
    }

    @Test
    fun serverUrlNormalization() {
        assertEquals("https://zhuazhua.aierliz.top:8443", Format.normalizeServerUrl("  zhuazhua.aierliz.top:8443/ "))
        assertEquals("https://zhuazhua.aierliz.top:8443", Format.normalizeServerUrl("https://zhuazhua.aierliz.top:8443/"))
        assertEquals("http://10.0.2.2:3000", Format.normalizeServerUrl("http://10.0.2.2:3000"))
        assertTrue(Format.isValidServerUrl("https://zhuazhua.aierliz.top:8443"))
        assertTrue(Format.isValidServerUrl("http://10.0.2.2:3000"))
        assertFalse(Format.isValidServerUrl("ftp://abc"))
        assertFalse(Format.isValidServerUrl("https://"))
        assertFalse(Format.isValidServerUrl("hello world"))
        assertFalse(Format.isValidServerUrl(""))
        // 主机名校验：必须形如域名/IP，端口必须是 1..65535
        assertFalse(Format.isValidServerUrl("https://abc"))
        assertFalse(Format.isValidServerUrl("https://abc/"))
        assertFalse(Format.isValidServerUrl("http://bad host:3000"))
        assertFalse(Format.isValidServerUrl("https://zhuazhua.aierliz.top:abc"))
        assertFalse(Format.isValidServerUrl("https://zhuazhua.aierliz.top:70000"))
        assertFalse(Format.isValidServerUrl("https://bad..top"))
        assertFalse(Format.isValidServerUrl("https://-bad.top"))
        assertFalse(Format.isValidServerUrl("https://user@bad.top"))
        assertTrue(Format.isValidServerUrl("http://localhost:3000"))
        assertTrue(Format.isValidServerUrl("https://zhuazhua.aierliz.top:8443/"))
        assertTrue(Format.isValidServerUrl("https://ZhuaZhua.Aierliz.Top"))
        assertTrue(Format.isHttpUrl("http://10.0.2.2:3000"))
        assertFalse(Format.isHttpUrl("https://a.b"))
    }
}
