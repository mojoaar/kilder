package dev.mojoaar.kilder.data

enum class ThemeMode(val key: String) {
    SYSTEM("system"),
    LIGHT("light"),
    DARK("dark");

    companion object {
        fun fromKey(key: String?): ThemeMode = entries.firstOrNull { it.key == key } ?: SYSTEM
    }
}

enum class ThemeColor(val key: String) {
    PETROL("petrol"),
    PURPLE("purple"),
    YELLOW("yellow"),
    BLUE("blue"),
    RED("red"),
    BLACK("black");

    companion object {
        fun fromKey(key: String?): ThemeColor = entries.firstOrNull { it.key == key } ?: PETROL
    }
}

enum class DisplayStyle(val key: String) {
    COMPACT("compact"),
    THUMBNAIL("thumbnail"),
    CARD("card");

    companion object {
        fun fromKey(key: String?): DisplayStyle = entries.firstOrNull { it.key == key } ?: COMPACT
    }
}

enum class WidgetBackground(val key: String) {
    SOLID("solid"),
    SEE_THROUGH("seeThrough"),
    TRANSPARENT("transparent");

    companion object {
        fun fromKey(key: String?): WidgetBackground = entries.firstOrNull { it.key == key } ?: SOLID
    }
}

data class AppSettings(
    val themeMode: ThemeMode = ThemeMode.SYSTEM,
    val themeColor: ThemeColor = ThemeColor.PETROL,
    val appIconColor: ThemeColor = ThemeColor.PETROL,
    val displayStyle: DisplayStyle = DisplayStyle.COMPACT,
    val showTeaser: Boolean = false,
    val widgetImages: Boolean = true,
    val widgetBackground: WidgetBackground = WidgetBackground.SOLID,
    val instanceUrl: String? = null,
    val showTags: Boolean = true,
    val openInAppBrowser: Boolean = true
)
