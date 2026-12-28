package dev.mojoaar.kilder.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import java.net.URI

fun isHttpSchemeUrl(url: String): Boolean {
    val uri = try {
        URI(url.trim())
    } catch (error: Exception) {
        return false
    }
    val scheme = uri.scheme?.lowercase() ?: return false
    return (scheme == "http" || scheme == "https") && !uri.host.isNullOrBlank()
}

fun openArticleUrl(context: Context, url: String, inApp: Boolean): Boolean {
    if (!isHttpSchemeUrl(url)) return false
    val uri = Uri.parse(url.trim())
    if (inApp) {
        val customTabsLaunched = try {
            val customTabsIntent = CustomTabsIntent.Builder()
                .setShowTitle(true)
                .build()
            customTabsIntent.intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            customTabsIntent.launchUrl(context, uri)
            true
        } catch (_: Exception) {
            false
        }
        if (customTabsLaunched) return true
    }
    return try {
        val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
        true
    } catch (_: Exception) {
        false
    }
}
