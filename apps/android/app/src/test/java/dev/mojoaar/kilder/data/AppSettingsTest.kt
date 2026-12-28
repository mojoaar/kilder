package dev.mojoaar.kilder.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AppSettingsTest {
    @Test
    fun defaults() {
        val settings = AppSettings()
        assertEquals(ThemeMode.SYSTEM, settings.themeMode)
        assertEquals(ThemeColor.PETROL, settings.themeColor)
        assertEquals(ThemeColor.PETROL, settings.appIconColor)
        assertEquals(DisplayStyle.COMPACT, settings.displayStyle)
        assertFalse(settings.showTeaser)
        assertTrue(settings.showTags)
        assertTrue(settings.openInAppBrowser)
        assertTrue(settings.widgetImages)
        assertEquals(WidgetBackground.SOLID, settings.widgetBackground)
        assertNull(settings.instanceUrl)
    }

    @Test
    fun everyEnumRoundTripsThroughKey() {
        ThemeMode.entries.forEach { assertEquals(it, ThemeMode.fromKey(it.key)) }
        ThemeColor.entries.forEach { assertEquals(it, ThemeColor.fromKey(it.key)) }
        DisplayStyle.entries.forEach { assertEquals(it, DisplayStyle.fromKey(it.key)) }
        WidgetBackground.entries.forEach { assertEquals(it, WidgetBackground.fromKey(it.key)) }
    }

    @Test
    fun enumKeysAreUnique() {
        assertEquals(ThemeMode.entries.size, ThemeMode.entries.map { it.key }.toSet().size)
        assertEquals(ThemeColor.entries.size, ThemeColor.entries.map { it.key }.toSet().size)
        assertEquals(DisplayStyle.entries.size, DisplayStyle.entries.map { it.key }.toSet().size)
        assertEquals(WidgetBackground.entries.size, WidgetBackground.entries.map { it.key }.toSet().size)
    }

    @Test
    fun unknownOrNullKeysFallBackToDefaults() {
        assertEquals(ThemeMode.SYSTEM, ThemeMode.fromKey(null))
        assertEquals(ThemeMode.SYSTEM, ThemeMode.fromKey("unknown"))
        assertEquals(ThemeColor.PETROL, ThemeColor.fromKey(null))
        assertEquals(ThemeColor.PETROL, ThemeColor.fromKey("unknown"))
        assertEquals(DisplayStyle.COMPACT, DisplayStyle.fromKey(null))
        assertEquals(DisplayStyle.COMPACT, DisplayStyle.fromKey("unknown"))
        assertEquals(WidgetBackground.SOLID, WidgetBackground.fromKey(null))
        assertEquals(WidgetBackground.SOLID, WidgetBackground.fromKey("unknown"))
    }
}
