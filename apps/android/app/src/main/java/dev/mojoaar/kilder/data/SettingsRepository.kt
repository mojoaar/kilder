package dev.mojoaar.kilder.data

import android.content.Context
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.dataStore by preferencesDataStore(name = "kilder_settings")

class SettingsRepository(private val context: Context) {
    private object Keys {
        val themeMode = stringPreferencesKey("theme_mode")
        val themeColor = stringPreferencesKey("theme_color")
        val appIconColor = stringPreferencesKey("app_icon_color")
        val displayStyle = stringPreferencesKey("display_style")
        val showTeaser = booleanPreferencesKey("show_teaser")
        val showTags = booleanPreferencesKey("show_tags")
        val openInAppBrowser = booleanPreferencesKey("open_in_app_browser")
        val widgetImages = booleanPreferencesKey("widget_images")
        val widgetBackground = stringPreferencesKey("widget_background")
        val instanceUrl = stringPreferencesKey("instance_url")
    }

    val settings: Flow<AppSettings> = context.dataStore.data.map { prefs ->
        AppSettings(
            themeMode = ThemeMode.fromKey(prefs[Keys.themeMode]),
            themeColor = ThemeColor.fromKey(prefs[Keys.themeColor]),
            appIconColor = ThemeColor.fromKey(prefs[Keys.appIconColor]),
            displayStyle = DisplayStyle.fromKey(prefs[Keys.displayStyle]),
            showTeaser = prefs[Keys.showTeaser] ?: false,
            showTags = prefs[Keys.showTags] ?: true,
            openInAppBrowser = prefs[Keys.openInAppBrowser] ?: true,
            widgetImages = prefs[Keys.widgetImages] ?: true,
            widgetBackground = WidgetBackground.fromKey(prefs[Keys.widgetBackground]),
            instanceUrl = prefs[Keys.instanceUrl]
        )
    }

    private suspend fun <T> set(key: Preferences.Key<T>, value: T) {
        context.dataStore.edit { it[key] = value }
    }

    suspend fun setInstanceUrl(url: String?) {
        context.dataStore.edit { prefs ->
            if (url == null) prefs.remove(Keys.instanceUrl) else prefs[Keys.instanceUrl] = url
        }
    }

    suspend fun setThemeMode(mode: ThemeMode) = set(Keys.themeMode, mode.key)

    suspend fun setThemeColor(color: ThemeColor) = set(Keys.themeColor, color.key)

    suspend fun setAppIconColor(color: ThemeColor) = set(Keys.appIconColor, color.key)

    suspend fun setDisplayStyle(style: DisplayStyle) = set(Keys.displayStyle, style.key)

    suspend fun setShowTeaser(value: Boolean) = set(Keys.showTeaser, value)

    suspend fun setShowTags(value: Boolean) = set(Keys.showTags, value)

    suspend fun setOpenInAppBrowser(value: Boolean) = set(Keys.openInAppBrowser, value)

    suspend fun setWidgetImages(value: Boolean) = set(Keys.widgetImages, value)

    suspend fun setWidgetBackground(background: WidgetBackground) =
        set(Keys.widgetBackground, background.key)
}
