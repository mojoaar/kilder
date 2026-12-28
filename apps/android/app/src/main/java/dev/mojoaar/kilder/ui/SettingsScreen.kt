package dev.mojoaar.kilder.ui

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.mojoaar.kilder.BuildConfig
import dev.mojoaar.kilder.R
import dev.mojoaar.kilder.applyAppIcon
import dev.mojoaar.kilder.data.AppSettings
import dev.mojoaar.kilder.data.DisplayStyle
import dev.mojoaar.kilder.data.ImageStore
import dev.mojoaar.kilder.data.SettingsRepository
import dev.mojoaar.kilder.data.ThemeColor
import dev.mojoaar.kilder.data.ThemeMode
import dev.mojoaar.kilder.data.WidgetBackground
import dev.mojoaar.kilder.data.network.MeDto
import dev.mojoaar.kilder.ui.theme.KilderColors
import dev.mojoaar.kilder.work.RefreshScheduler
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(
    account: MeDto,
    origin: String,
    settings: AppSettings,
    settingsRepository: SettingsRepository,
    imageStore: ImageStore,
    signingOut: Boolean,
    onSignOut: () -> Unit,
    onChangeInstance: () -> Unit
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val cacheClearedMessage = stringResource(R.string.settings_image_cache_cleared)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = stringResource(R.string.settings_account_section),
            style = MaterialTheme.typography.titleLarge
        )
        Text(text = account.name, style = MaterialTheme.typography.titleMedium)
        Text(
            text = account.email,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Text(
            text = stringResource(R.string.settings_instance_label, origin),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(enabled = !signingOut, onClick = onSignOut) {
                ButtonContent(busy = signingOut, textRes = R.string.settings_sign_out)
            }
            OutlinedButton(enabled = !signingOut, onClick = onChangeInstance) {
                Text(stringResource(R.string.settings_change_instance))
            }
        }

        HorizontalDivider()

        Text(
            text = stringResource(R.string.settings_appearance_section),
            style = MaterialTheme.typography.titleLarge
        )
        SectionLabel(stringResource(R.string.settings_theme_mode))
        ChoiceChips(
            options = ThemeMode.entries,
            selected = settings.themeMode,
            label = { mode ->
                stringResource(
                    when (mode) {
                        ThemeMode.SYSTEM -> R.string.settings_theme_system
                        ThemeMode.LIGHT -> R.string.settings_theme_light
                        ThemeMode.DARK -> R.string.settings_theme_dark
                    }
                )
            },
            onSelect = { mode ->
                scope.launch {
                    settingsRepository.setThemeMode(mode)
                    WidgetUpdater.updateAll(context)
                }
            }
        )
        SectionLabel(stringResource(R.string.settings_theme_color))
        ColorSwatches(
            current = settings.themeColor,
            onSelect = { color ->
                scope.launch {
                    settingsRepository.setThemeColor(color)
                    WidgetUpdater.updateAll(context)
                }
            }
        )
        SectionLabel(stringResource(R.string.settings_app_icon_color))
        ColorSwatches(
            current = settings.appIconColor,
            onSelect = { color ->
                applyAppIcon(context, color)
                scope.launch { settingsRepository.setAppIconColor(color) }
            }
        )
        SectionLabel(stringResource(R.string.settings_display_style))
        ChoiceChips(
            options = DisplayStyle.entries,
            selected = settings.displayStyle,
            label = { style ->
                stringResource(
                    when (style) {
                        DisplayStyle.COMPACT -> R.string.settings_display_compact
                        DisplayStyle.THUMBNAIL -> R.string.settings_display_thumbnail
                        DisplayStyle.CARD -> R.string.settings_display_cards
                    }
                )
            },
            onSelect = { style -> scope.launch { settingsRepository.setDisplayStyle(style) } }
        )
        SwitchRow(
            label = stringResource(R.string.settings_show_teaser),
            checked = settings.showTeaser,
            onCheckedChange = { value -> scope.launch { settingsRepository.setShowTeaser(value) } }
        )
        SwitchRow(
            label = stringResource(R.string.settings_show_tags),
            checked = settings.showTags,
            onCheckedChange = { value -> scope.launch { settingsRepository.setShowTags(value) } }
        )
        SwitchRow(
            label = stringResource(R.string.settings_open_in_app_browser),
            checked = settings.openInAppBrowser,
            onCheckedChange = { value -> scope.launch { settingsRepository.setOpenInAppBrowser(value) } }
        )
        OutlinedButton(
            onClick = {
                imageStore.clear()
                Toast.makeText(context, cacheClearedMessage, Toast.LENGTH_SHORT).show()
            }
        ) {
            Text(stringResource(R.string.settings_clear_image_cache))
        }

        HorizontalDivider()

        Text(
            text = stringResource(R.string.settings_widget_section),
            style = MaterialTheme.typography.titleLarge
        )
        SwitchRow(
            label = stringResource(R.string.settings_widget_images),
            checked = settings.widgetImages,
            onCheckedChange = { value ->
                scope.launch {
                    settingsRepository.setWidgetImages(value)
                    WidgetUpdater.updateAll(context)
                    if (value) RefreshScheduler.refreshNow(context)
                }
            }
        )
        SectionLabel(stringResource(R.string.settings_widget_background))
        ChoiceChips(
            options = WidgetBackground.entries,
            selected = settings.widgetBackground,
            label = { background ->
                stringResource(
                    when (background) {
                        WidgetBackground.SOLID -> R.string.settings_widget_solid
                        WidgetBackground.SEE_THROUGH -> R.string.settings_widget_see_through
                        WidgetBackground.TRANSPARENT -> R.string.settings_widget_transparent
                    }
                )
            },
            onSelect = { background ->
                scope.launch {
                    settingsRepository.setWidgetBackground(background)
                    WidgetUpdater.updateAll(context)
                }
            }
        )

        HorizontalDivider()

        Text(
            text = stringResource(R.string.settings_about_section),
            style = MaterialTheme.typography.titleLarge
        )
        Text(
            text = stringResource(R.string.settings_version, BuildConfig.VERSION_NAME),
            style = MaterialTheme.typography.titleMedium
        )
        Text(
            text = stringResource(R.string.settings_build, BuildConfig.VERSION_CODE),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        AboutLinks()
    }
}

@Composable
private fun AboutLinks() {
    val uriHandler = LocalUriHandler.current
    val links = listOf(
        stringResource(R.string.settings_about_author) to "https://johansen.foo",
        stringResource(R.string.settings_about_github) to "https://github.com/mojoaar/kilder",
        stringResource(R.string.settings_about_releases) to "https://github.com/mojoaar/kilder/releases",
        stringResource(R.string.settings_about_privacy) to "https://kilder.johansen.foo/privacy",
        stringResource(R.string.settings_about_license) to "https://github.com/mojoaar/kilder/blob/main/LICENSE"
    )
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        links.forEach { (label, url) ->
            TextButton(
                onClick = {
                    try {
                        uriHandler.openUri(url)
                    } catch (_: Exception) {
                        // No browser available to open the link.
                    }
                }
            ) {
                Text(label)
            }
        }
    }
}

@Composable
private fun SectionLabel(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.titleSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant
    )
}

@Composable
private fun <T> ChoiceChips(
    options: List<T>,
    selected: T,
    label: @Composable (T) -> String,
    onSelect: (T) -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        options.forEach { option ->
            FilterChip(
                selected = option == selected,
                onClick = { onSelect(option) },
                label = { Text(label(option)) }
            )
        }
    }
}

@Composable
private fun ColorSwatches(
    current: ThemeColor,
    onSelect: (ThemeColor) -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        ThemeColor.entries.forEach { color ->
            val isSelected = color == current
            val label = themeColorLabel(color)
            val palette = KilderColors.of(color, dark = true)
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Box(
                    modifier = Modifier
                        .size(36.dp)
                        .clip(CircleShape)
                        .background(palette.background)
                        .border(
                            width = if (isSelected) 3.dp else 2.dp,
                            color = if (isSelected) MaterialTheme.colorScheme.onSurface else palette.accentMid,
                            shape = CircleShape
                        )
                        .clickable { onSelect(color) }
                        .semantics {
                            contentDescription = label
                            selected = isSelected
                        }
                )
                Text(text = label, style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}

@Composable
private fun themeColorLabel(color: ThemeColor): String = stringResource(
    when (color) {
        ThemeColor.PETROL -> R.string.settings_color_petrol
        ThemeColor.PURPLE -> R.string.settings_color_purple
        ThemeColor.YELLOW -> R.string.settings_color_yellow
        ThemeColor.BLUE -> R.string.settings_color_blue
        ThemeColor.RED -> R.string.settings_color_red
        ThemeColor.BLACK -> R.string.settings_color_black
    }
)

@Composable
private fun SwitchRow(
    label: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyLarge,
            modifier = Modifier.weight(1f)
        )
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
