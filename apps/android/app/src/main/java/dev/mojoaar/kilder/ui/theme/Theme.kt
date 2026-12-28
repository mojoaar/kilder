package dev.mojoaar.kilder.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import dev.mojoaar.kilder.data.AppSettings
import dev.mojoaar.kilder.data.ThemeColor
import dev.mojoaar.kilder.data.ThemeMode

data class KilderColors(
    val background: Color,
    val surface: Color,
    val elevated: Color,
    val text: Color,
    val muted: Color,
    val faint: Color,
    val outline: Color,
    val accentStart: Color,
    val accentMid: Color,
    val accentEnd: Color,
    val blue: Color,
    val green: Color,
    val orange: Color,
    val red: Color
) {
    companion object {
        fun of(themeColor: ThemeColor, dark: Boolean): KilderColors {
            if (themeColor == ThemeColor.BLACK) return BlackColors
            return when (themeColor) {
                ThemeColor.PETROL -> if (dark) PetrolDark else PetrolLight
                ThemeColor.PURPLE -> if (dark) PurpleDark else PurpleLight
                ThemeColor.YELLOW -> if (dark) YellowDark else YellowLight
                ThemeColor.BLUE -> if (dark) BlueDark else BlueLight
                ThemeColor.RED -> if (dark) RedDark else RedLight
                ThemeColor.BLACK -> BlackColors
            }
        }
    }
}

fun isDarkTheme(mode: ThemeMode, systemDark: Boolean): Boolean = when (mode) {
    ThemeMode.SYSTEM -> systemDark
    ThemeMode.LIGHT -> false
    ThemeMode.DARK -> true
}

private fun palette(
    background: Long,
    surface: Long,
    elevated: Long,
    text: Long,
    muted: Long,
    faint: Long,
    outline: Long,
    accentStart: Long,
    accentMid: Long,
    accentEnd: Long
) = KilderColors(
    background = Color(background),
    surface = Color(surface),
    elevated = Color(elevated),
    text = Color(text),
    muted = Color(muted),
    faint = Color(faint),
    outline = Color(outline),
    accentStart = Color(accentStart),
    accentMid = Color(accentMid),
    accentEnd = Color(accentEnd),
    blue = Color(0xFF0A84FF),
    green = Color(0xFF34C759),
    orange = Color(0xFFFF9F0A),
    red = Color(0xFFFF453A)
)

private val PetrolDark = palette(
    background = 0xFF081E28, surface = 0xFF0F3645, elevated = 0xFF132631,
    text = 0xFFF1F7FA, muted = 0xFF9DB6C2, faint = 0xFF7792A0, outline = 0x33FFFFFF,
    accentStart = 0xFFFFE9A8, accentMid = 0xFFFFB02E, accentEnd = 0xFFFF6A00
)
private val PetrolLight = palette(
    background = 0xFFEEF5F7, surface = 0xFFFFFFFF, elevated = 0xFFF7FBFC,
    text = 0xFF0B2530, muted = 0xFF45606D, faint = 0xFF68808C, outline = 0xFFCFDFE5,
    accentStart = 0xFFFFE9A8, accentMid = 0xFFFFB02E, accentEnd = 0xFFFF6A00
)
private val PurpleDark = palette(
    background = 0xFF1A0F2E, surface = 0xFF2A1B45, elevated = 0xFF352455,
    text = 0xFFF5EEFF, muted = 0xFFB9A9D6, faint = 0xFF9382B3, outline = 0x33FFFFFF,
    accentStart = 0xFFF0D9FF, accentMid = 0xFFC77DFF, accentEnd = 0xFF8E3FE0
)
private val PurpleLight = palette(
    background = 0xFFF7F0FF, surface = 0xFFFFFFFF, elevated = 0xFFF0E6FA,
    text = 0xFF241438, muted = 0xFF5E4E78, faint = 0xFF786991, outline = 0xFFDCCFE8,
    accentStart = 0xFFE0C2FF, accentMid = 0xFF9D4EDD, accentEnd = 0xFF7B2CBF
)
private val YellowDark = palette(
    background = 0xFF201A05, surface = 0xFF332B0F, elevated = 0xFF403614,
    text = 0xFFFFF7D6, muted = 0xFFD6C68F, faint = 0xFFB0A06B, outline = 0x33FFFFFF,
    accentStart = 0xFFFFF3B0, accentMid = 0xFFFFD43B, accentEnd = 0xFFE6A700
)
private val YellowLight = palette(
    background = 0xFFFFF9DB, surface = 0xFFFFFFFF, elevated = 0xFFFFF3C4,
    text = 0xFF2B2100, muted = 0xFF6B5A16, faint = 0xFF8A7728, outline = 0xFFE8D9A5,
    accentStart = 0xFFFFE066, accentMid = 0xFFF5B700, accentEnd = 0xFFD99A00
)
private val BlueDark = palette(
    background = 0xFF081426, surface = 0xFF10233F, elevated = 0xFF163052,
    text = 0xFFEEF5FF, muted = 0xFF9DB8DA, faint = 0xFF7A97BE, outline = 0x33FFFFFF,
    accentStart = 0xFFCFE5FF, accentMid = 0xFF5AA9FF, accentEnd = 0xFF1D6FE0
)
private val BlueLight = palette(
    background = 0xFFEEF5FF, surface = 0xFFFFFFFF, elevated = 0xFFE0EDFF,
    text = 0xFF0A1C33, muted = 0xFF435E80, faint = 0xFF627C9E, outline = 0xFFC7D9F2,
    accentStart = 0xFFA8D0FF, accentMid = 0xFF3B8BEB, accentEnd = 0xFF1D6FE0
)
private val RedDark = palette(
    background = 0xFF25090D, surface = 0xFF3B1118, elevated = 0xFF4A1720,
    text = 0xFFFFF1F2, muted = 0xFFD9A3A8, faint = 0xFFB07B80, outline = 0x33FFFFFF,
    accentStart = 0xFFFFD1D4, accentMid = 0xFFFF6B6B, accentEnd = 0xFFD64545
)
private val RedLight = palette(
    background = 0xFFFFF1F2, surface = 0xFFFFFFFF, elevated = 0xFFFFE1E3,
    text = 0xFF33060B, muted = 0xFF7A4A50, faint = 0xFF98666C, outline = 0xFFF2C6CA,
    accentStart = 0xFFFFB3B8, accentMid = 0xFFE85D65, accentEnd = 0xFFC93C45
)
private val BlackColors = palette(
    background = 0xFF000000, surface = 0xFF0B0B0B, elevated = 0xFF141414,
    text = 0xFFF7F7F7, muted = 0xFFA8A8A8, faint = 0xFF808080, outline = 0x33FFFFFF,
    accentStart = 0xFFFFE9A8, accentMid = 0xFFFFB02E, accentEnd = 0xFFFF6A00
)

val LocalKilderColors = staticCompositionLocalOf { KilderColors.of(ThemeColor.PETROL, dark = true) }

@Composable
fun KilderTheme(settings: AppSettings, content: @Composable () -> Unit) {
    val systemDark = isSystemInDarkTheme()
    val dark = settings.themeColor == ThemeColor.BLACK ||
        isDarkTheme(settings.themeMode, systemDark)
    val c = KilderColors.of(settings.themeColor, dark)
    val onPrimary = if (settings.themeColor == ThemeColor.YELLOW && !dark) {
        Color(0xFF2B2100)
    } else if (dark) {
        Color(0xFF081E28)
    } else {
        Color.White
    }
    val scheme = if (dark) {
        darkColorScheme(
            primary = c.accentMid,
            secondary = c.blue,
            background = c.background,
            surface = c.surface,
            onPrimary = onPrimary,
            onSecondary = Color.White,
            onBackground = c.text,
            onSurface = c.text,
            surfaceVariant = c.elevated,
            onSurfaceVariant = c.muted,
            outline = c.outline,
            error = c.red
        )
    } else {
        lightColorScheme(
            primary = c.accentEnd,
            secondary = c.blue,
            background = c.background,
            surface = c.surface,
            onPrimary = onPrimary,
            onSecondary = Color.White,
            onBackground = c.text,
            onSurface = c.text,
            surfaceVariant = c.elevated,
            onSurfaceVariant = c.muted,
            outline = c.outline,
            error = c.red
        )
    }
    MaterialTheme(colorScheme = scheme) {
        Surface(
            modifier = Modifier.fillMaxSize(),
            color = MaterialTheme.colorScheme.background,
            contentColor = MaterialTheme.colorScheme.onBackground
        ) {
            CompositionLocalProvider(LocalKilderColors provides c, content = content)
        }
    }
}
