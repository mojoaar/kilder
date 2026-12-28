package dev.mojoaar.kilder.data.network

import dev.mojoaar.kilder.BuildConfig
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

private val LOCAL_HTTP_HOSTS = setOf("localhost", "127.0.0.1", "10.0.2.2")

/** Release builds require HTTPS; debug builds also allow local HTTP instances for development. */
fun normalizeInstanceUrl(raw: String, allowLocalHttp: Boolean = BuildConfig.DEBUG): String? {
    val trimmed = raw.trim()
    if (trimmed.isEmpty()) return null
    val url = trimmed.toHttpUrlOrNull() ?: return null
    if (url.username.isNotEmpty() || url.password.isNotEmpty()) return null
    if (url.encodedPath != "/") return null
    if (url.encodedQuery != null || url.encodedFragment != null) return null
    if (url.scheme == "http" && (!allowLocalHttp || url.host !in LOCAL_HTTP_HOSTS)) return null
    return url.newBuilder().encodedPath("/").build().toString().removeSuffix("/")
}

/** Resolves [url] against [base] and returns it only when it is an http(s) URL. */
fun safeImageUrl(base: String, url: String): String? {
    val trimmed = url.trim()
    if (trimmed.isEmpty()) return null
    val origin = normalizeInstanceUrl(base)?.toHttpUrl() ?: return null
    val resolved = origin.resolve(trimmed) ?: return null
    if (resolved.scheme != "http" && resolved.scheme != "https") return null
    return resolved.toString()
}
