package dev.mojoaar.kilder.widget

import dev.mojoaar.kilder.data.ThemeMode
import dev.mojoaar.kilder.data.WidgetBackground
import dev.mojoaar.kilder.data.network.ItemDto
import dev.mojoaar.kilder.ui.theme.isDarkTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetSupportTest {
    private fun item(id: String) = ItemDto(
        id = id,
        sourceId = "source-1",
        sourceKey = "dr",
        sourceName = "DR",
        title = "Title $id",
        url = "https://dr.dk/$id",
        firstSeenAt = "2026-12-28T10:05:00Z",
        displayMode = "teaser"
    )

    @Test
    fun solidBackgroundForcesOpaqueAlphaAndPreservesRgb() {
        assertEquals(0xFF0F3645L, widgetBackgroundArgb(0xFF0F3645L, WidgetBackground.SOLID))
        assertEquals(0xFF0F3645L, widgetBackgroundArgb(0x000F3645L, WidgetBackground.SOLID))
        assertEquals(0xFF000000L, widgetBackgroundArgb(0x12000000L, WidgetBackground.SOLID))
    }

    @Test
    fun seeThroughBackgroundUsesSpecifiedAlphaAndPreservesRgb() {
        assertEquals(0x9E0F3645L, widgetBackgroundArgb(0xFF0F3645L, WidgetBackground.SEE_THROUGH))
        assertEquals(0x9E0F3645L, widgetBackgroundArgb(0x000F3645L, WidgetBackground.SEE_THROUGH))
        assertEquals(0x9EABCDEFL, widgetBackgroundArgb(0xFFABCDEFL, WidgetBackground.SEE_THROUGH))
    }

    @Test
    fun transparentBackgroundIsFullyTransparent() {
        assertEquals(0L, widgetBackgroundArgb(0xFF0F3645L, WidgetBackground.TRANSPARENT))
        assertEquals(0L, widgetBackgroundArgb(0x000F3645L, WidgetBackground.TRANSPARENT))
    }

    @Test
    fun transparentWidgetRespectsThemeModeAndSystemPalette() {
        assertTrue(widgetUsesDarkPalette(ThemeMode.DARK, WidgetBackground.TRANSPARENT, systemDark = false))
        assertFalse(widgetUsesDarkPalette(ThemeMode.LIGHT, WidgetBackground.TRANSPARENT, systemDark = true))
        assertTrue(widgetUsesDarkPalette(ThemeMode.SYSTEM, WidgetBackground.TRANSPARENT, systemDark = true))
        assertFalse(widgetUsesDarkPalette(ThemeMode.SYSTEM, WidgetBackground.TRANSPARENT, systemDark = false))
        assertTrue(widgetUsesDarkPalette(ThemeMode.DARK, WidgetBackground.SOLID, systemDark = false))
        assertFalse(widgetUsesDarkPalette(ThemeMode.LIGHT, WidgetBackground.SOLID, systemDark = true))
    }

    @Test
    fun widgetItemsAreTruncatedToFifteen() {
        val items = (1..40).map { item("item-$it") }
        val truncated = widgetItems(items)
        assertEquals(15, truncated.size)
        assertEquals("item-1", truncated.first().id)
        assertEquals("item-15", truncated.last().id)
    }

    @Test
    fun widgetItemsHandlesNullAndEmpty() {
        assertTrue(widgetItems(null).isEmpty())
        assertTrue(widgetItems(emptyList()).isEmpty())
        assertEquals(2, widgetItems(listOf(item("a"), item("b"))).size)
    }

    @Test
    fun darkPaletteRespectsThemeModeOverSystemSetting() {
        assertFalse(isDarkTheme(ThemeMode.LIGHT, systemDark = true))
        assertTrue(isDarkTheme(ThemeMode.DARK, systemDark = false))
        assertTrue(isDarkTheme(ThemeMode.SYSTEM, systemDark = true))
        assertFalse(isDarkTheme(ThemeMode.SYSTEM, systemDark = false))
    }

    @Test
    fun widgetImageNameIsSafeAndStable() {
        val ids = listOf(
            "abc",
            "../evil",
            "../../etc/passwd",
            "a/b",
            "a\\b",
            "",
            "..",
            "with space/and?chars"
        )
        for (id in ids) {
            val name = widgetImageName(id)
            assertTrue("must be png: $name", name.endsWith(".png"))
            assertFalse("must not contain slash: $name", name.contains('/'))
            assertFalse("must not contain backslash: $name", name.contains('\\'))
            assertFalse("must not contain ..: $name", name.contains(".."))
            assertTrue("must be hex: $name", name.matches(Regex("^[0-9a-f]{64}\\.png$")))
            assertEquals(name, widgetImageName(id))
        }
        assertFalse(widgetImageName("a/b") == widgetImageName("a_b"))
    }
}
