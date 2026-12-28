package dev.mojoaar.kilder.widget

import android.content.Context
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.state.updateAppWidgetState
import dev.mojoaar.kilder.KilderApplication
import dev.mojoaar.kilder.data.AppSettings
import dev.mojoaar.kilder.data.network.ItemDto
import dev.mojoaar.kilder.data.network.KilderJson
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.first
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

internal val WIDGET_SNAPSHOT_KEY = stringPreferencesKey("widget_snapshot_v1")

@Serializable
data class WidgetSnapshot(
    val themeMode: String = "system",
    val themeColor: String = "petrol",
    val widgetBackground: String = "solid",
    val widgetImages: Boolean = true,
    val hasCache: Boolean = false,
    val items: List<ItemDto> = emptyList(),
)

internal fun buildWidgetSnapshot(settings: AppSettings, cached: List<ItemDto>?): WidgetSnapshot =
    WidgetSnapshot(
        themeMode = settings.themeMode.key,
        themeColor = settings.themeColor.key,
        widgetBackground = settings.widgetBackground.key,
        widgetImages = settings.widgetImages,
        hasCache = cached != null,
        items = widgetItems(cached),
    )

internal fun encodeWidgetSnapshot(snapshot: WidgetSnapshot): String = KilderJson.encodeToString(snapshot)

internal fun decodeWidgetSnapshot(raw: String?): WidgetSnapshot? {
    if (raw.isNullOrBlank()) return null
    return try {
        KilderJson.decodeFromString<WidgetSnapshot>(raw)
    } catch (_: Exception) {
        null
    }
}

suspend fun loadWidgetSnapshot(context: Context): WidgetSnapshot {
    val graph = (context.applicationContext as? KilderApplication)?.graph
    val settings = try {
        graph?.settingsRepository?.settings?.first() ?: AppSettings()
    } catch (error: CancellationException) {
        throw error
    } catch (_: Exception) {
        AppSettings()
    }
    val cached = try {
        graph?.cacheStore?.readWidgetItems()
    } catch (error: CancellationException) {
        throw error
    } catch (_: Exception) {
        null
    }
    return buildWidgetSnapshot(settings, cached)
}

suspend fun writeWidgetSnapshot(context: Context, snapshot: WidgetSnapshot) {
    val raw = encodeWidgetSnapshot(snapshot)
    val ids = GlanceAppWidgetManager(context).getGlanceIds(KilderWidget::class.java)
    for (id in ids) {
        updateAppWidgetState(context, id) { prefs ->
            prefs[WIDGET_SNAPSHOT_KEY] = raw
        }
    }
}
