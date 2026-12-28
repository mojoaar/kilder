package dev.mojoaar.kilder.widget

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import dev.mojoaar.kilder.data.ThemeMode
import dev.mojoaar.kilder.data.WidgetBackground
import dev.mojoaar.kilder.data.downsampleSize
import dev.mojoaar.kilder.data.imageCacheKey
import dev.mojoaar.kilder.data.network.ItemDto
import java.io.File

const val WIDGET_ITEM_LIMIT = 15
const val WIDGET_IMAGE_TARGET_PX = 192

private const val SEE_THROUGH_ALPHA = 0x9EL
private const val OPAQUE_ALPHA = 0xFF000000L
private const val RGB_MASK = 0x00FFFFFFL

fun isDarkTheme(themeMode: ThemeMode, systemDark: Boolean): Boolean = when (themeMode) {
    ThemeMode.LIGHT -> false
    ThemeMode.DARK -> true
    ThemeMode.SYSTEM -> systemDark
}

fun widgetUsesDarkPalette(themeMode: ThemeMode, background: WidgetBackground, systemDark: Boolean): Boolean =
    if (background == WidgetBackground.TRANSPARENT) false else isDarkTheme(themeMode, systemDark)

fun widgetBackgroundArgb(baseArgb: Long, background: WidgetBackground): Long {
    if (background == WidgetBackground.TRANSPARENT) return 0L
    val alpha = if (background == WidgetBackground.SEE_THROUGH) SEE_THROUGH_ALPHA shl 24 else OPAQUE_ALPHA
    return (baseArgb and RGB_MASK) or alpha
}

fun widgetItems(items: List<ItemDto>?): List<ItemDto> = items.orEmpty().take(WIDGET_ITEM_LIMIT)

fun widgetImageName(itemId: String): String = "${imageCacheKey(itemId)}.png"

fun widgetImageTarget(baseDir: File, itemId: String): File = File(baseDir, widgetImageName(itemId))

fun widgetImageFile(context: Context, itemId: String): File =
    widgetImageTarget(File(context.filesDir, "widget-images"), itemId)

fun loadWidgetBitmap(file: File, targetPx: Int = WIDGET_IMAGE_TARGET_PX): Bitmap? {
    if (!file.isFile) return null
    return try {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        val options = BitmapFactory.Options().apply {
            inSampleSize = downsampleSize(bounds.outWidth, bounds.outHeight, targetPx)
        }
        BitmapFactory.decodeFile(file.path, options)
    } catch (error: Exception) {
        null
    }
}
