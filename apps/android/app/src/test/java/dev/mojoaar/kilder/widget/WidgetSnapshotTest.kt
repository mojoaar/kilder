package dev.mojoaar.kilder.widget

import dev.mojoaar.kilder.data.AppSettings
import dev.mojoaar.kilder.data.ThemeColor
import dev.mojoaar.kilder.data.ThemeMode
import dev.mojoaar.kilder.data.WidgetBackground
import dev.mojoaar.kilder.data.network.ItemDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetSnapshotTest {
    private fun item(id: String) = ItemDto(
        id = id,
        sourceId = "source-1",
        sourceKey = "dr",
        sourceName = "DR",
        title = "Title $id",
        url = "https://dr.dk/$id",
        firstSeenAt = "2026-12-28T10:05:00Z",
        displayMode = "teaser",
    )

    @Test
    fun buildWidgetSnapshotMapsSettingsAndTruncatesItems() {
        val settings = AppSettings(
            themeMode = ThemeMode.DARK,
            themeColor = ThemeColor.PURPLE,
            widgetImages = false,
            widgetBackground = WidgetBackground.SEE_THROUGH,
        )
        val items = (1..20).map { item("item-$it") }

        val snapshot = buildWidgetSnapshot(settings, items)

        assertEquals("dark", snapshot.themeMode)
        assertEquals("purple", snapshot.themeColor)
        assertEquals("seeThrough", snapshot.widgetBackground)
        assertFalse(snapshot.widgetImages)
        assertTrue(snapshot.hasCache)
        assertEquals(15, snapshot.items.size)
        assertEquals("item-1", snapshot.items.first().id)
        assertEquals("item-15", snapshot.items.last().id)
    }

    @Test
    fun buildWidgetSnapshotMarksMissingCache() {
        val snapshot = buildWidgetSnapshot(AppSettings(), null)

        assertFalse(snapshot.hasCache)
        assertTrue(snapshot.items.isEmpty())
    }

    @Test
    fun encodeDecodeWidgetSnapshotRoundTrips() {
        val snapshot = WidgetSnapshot(
            themeMode = "light",
            themeColor = "blue",
            widgetBackground = "solid",
            widgetImages = true,
            hasCache = true,
            items = listOf(item("a"), item("b")),
        )

        assertEquals(snapshot, decodeWidgetSnapshot(encodeWidgetSnapshot(snapshot)))
    }

    @Test
    fun decodeWidgetSnapshotRejectsInvalidOrMissingJson() {
        assertNull(decodeWidgetSnapshot(null))
        assertNull(decodeWidgetSnapshot(""))
        assertNull(decodeWidgetSnapshot("not json"))
    }
}
