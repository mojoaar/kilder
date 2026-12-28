package dev.mojoaar.kilder.ui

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
