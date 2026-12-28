package dev.mojoaar.kilder.ui.theme

import dev.mojoaar.kilder.data.ThemeColor
import dev.mojoaar.kilder.data.ThemeMode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ThemeTest {
    @Test
    fun systemFollowsSystemSetting() {
        assertTrue(isDarkTheme(ThemeMode.SYSTEM, systemDark = true))
        assertFalse(isDarkTheme(ThemeMode.SYSTEM, systemDark = false))
    }

    @Test
    fun lightAndDarkOverrideSystemSetting() {
        assertFalse(isDarkTheme(ThemeMode.LIGHT, systemDark = true))
        assertFalse(isDarkTheme(ThemeMode.LIGHT, systemDark = false))
        assertTrue(isDarkTheme(ThemeMode.DARK, systemDark = true))
        assertTrue(isDarkTheme(ThemeMode.DARK, systemDark = false))
    }

    @Test
    fun allSixPalettesHaveDistinctAccentBackgroundPairs() {
        for (dark in listOf(false, true)) {
            val pairs = ThemeColor.entries.map { color ->
                val palette = KilderColors.of(color, dark)
                palette.accentMid to palette.background
            }
            assertEquals(
                "palettes must have distinct accent/background pairs (dark=$dark)",
                6,
                pairs.toSet().size
            )
        }
    }

    @Test
    fun eachPaletteHasAccentDifferentFromBackground() {
        for (dark in listOf(false, true)) {
            for (color in ThemeColor.entries) {
                val palette = KilderColors.of(color, dark)
                assertTrue(
                    "${color.name} accent should differ from background (dark=$dark)",
                    palette.accentMid != palette.background
                )
            }
        }
    }
}
