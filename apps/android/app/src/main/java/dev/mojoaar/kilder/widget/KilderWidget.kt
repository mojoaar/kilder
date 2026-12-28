package dev.mojoaar.kilder.widget

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.net.Uri
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.datastore.preferences.core.Preferences
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.action.actionStartActivity as actionStartIntentActivity
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.currentState
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import dev.mojoaar.kilder.MainActivity
import dev.mojoaar.kilder.R
import dev.mojoaar.kilder.data.AppSettings
import dev.mojoaar.kilder.data.ThemeColor
import dev.mojoaar.kilder.data.ThemeMode
import dev.mojoaar.kilder.data.WidgetBackground
import dev.mojoaar.kilder.data.network.ItemDto
import dev.mojoaar.kilder.ui.isHttpSchemeUrl
import dev.mojoaar.kilder.ui.theme.KilderColors

class KilderWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val appContext = context.applicationContext
        val fallback = loadWidgetSnapshot(appContext)
        val systemDark = (appContext.resources.configuration.uiMode and
            Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
        provideContent {
            val prefs = currentState<Preferences>()
            val snapshot = decodeWidgetSnapshot(prefs[WIDGET_SNAPSHOT_KEY]) ?: fallback
            val settings = AppSettings(
                themeMode = ThemeMode.fromKey(snapshot.themeMode),
                themeColor = ThemeColor.fromKey(snapshot.themeColor),
                widgetBackground = WidgetBackground.fromKey(snapshot.widgetBackground),
                widgetImages = snapshot.widgetImages,
            )
            val items = snapshot.items
            val images: Map<String, Bitmap> = if (settings.widgetImages) {
                items.mapNotNull { item ->
                    loadWidgetBitmap(widgetImageFile(appContext, item.id))?.let { item.id to it }
                }.toMap()
            } else {
                emptyMap()
            }
            val dark = widgetUsesDarkPalette(settings.themeMode, settings.widgetBackground, systemDark)
            val palette = KilderColors.of(settings.themeColor, dark)
            val baseArgb = palette.surface.toArgb().toLong() and 0xFFFFFFFFL
            val background = widgetBackgroundArgb(baseArgb, settings.widgetBackground).toInt()
            val textColor = palette.text.toArgb()
            val mutedColor = palette.muted.toArgb()
            WidgetBody(
                context = LocalContext.current,
                items = items,
                images = images,
                background = background,
                textColor = textColor,
                mutedColor = mutedColor,
                hasCache = snapshot.hasCache
            )
        }
    }
}

@Composable
private fun WidgetBody(
    context: Context,
    items: List<ItemDto>,
    images: Map<String, Bitmap>,
    background: Int,
    textColor: Int,
    mutedColor: Int,
    hasCache: Boolean
) {
    val openApp = actionStartActivity<MainActivity>()
    Box(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(Color(background))
            .clickable(openApp)
            .padding(10.dp),
        contentAlignment = Alignment.TopStart
    ) {
        if (items.isEmpty()) {
            Box(
                modifier = GlanceModifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = context.getString(
                        if (hasCache) R.string.widget_empty_no_items else R.string.widget_empty_open
                    ),
                    maxLines = 2,
                    style = TextStyle(
                        color = ColorProvider(Color(textColor)),
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Medium,
                        textAlign = TextAlign.Center
                    )
                )
            }
        } else {
            LazyColumn(modifier = GlanceModifier.fillMaxSize()) {
                items(items) { item ->
                    WidgetRow(
                        item = item,
                        bitmap = images[item.id],
                        textColor = textColor,
                        mutedColor = mutedColor
                    )
                }
            }
        }
    }
}

@Composable
private fun WidgetRow(
    item: ItemDto,
    bitmap: Bitmap?,
    textColor: Int,
    mutedColor: Int
) {
    val clickAction = if (isHttpSchemeUrl(item.url)) {
        actionStartIntentActivity(Intent(Intent.ACTION_VIEW, Uri.parse(item.url.trim())))
    } else {
        actionStartActivity<MainActivity>()
    }
    Row(
        modifier = GlanceModifier
            .fillMaxWidth()
            .padding(vertical = 5.dp)
            .clickable(clickAction),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = GlanceModifier.defaultWeight()) {
            Text(
                text = item.title,
                maxLines = 2,
                style = TextStyle(
                    color = ColorProvider(Color(textColor)),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    textAlign = TextAlign.Start
                )
            )
            if (item.sourceName.isNotBlank()) {
                Text(
                    text = item.sourceName,
                    maxLines = 1,
                    style = TextStyle(
                        color = ColorProvider(Color(mutedColor)),
                        fontSize = 11.sp,
                        textAlign = TextAlign.Start
                    )
                )
            }
        }
        if (bitmap != null) {
            Spacer(GlanceModifier.width(8.dp))
            Image(
                provider = ImageProvider(bitmap),
                contentDescription = null,
                modifier = GlanceModifier.size(48.dp),
                contentScale = ContentScale.Crop
            )
        }
    }
}
