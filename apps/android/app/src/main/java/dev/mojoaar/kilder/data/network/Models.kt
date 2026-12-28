package dev.mojoaar.kilder.data.network

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.HttpUrl.Companion.toHttpUrl

internal val KilderJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
}

@Serializable
data class ItemDto(
    val id: String,
    val sourceId: String,
    val sourceKey: String,
    val sourceName: String,
    val title: String,
    val url: String,
    val section: String? = null,
    val publishedAt: String? = null,
    val teaser: String? = null,
    val imageUrl: String? = null,
    val firstSeenAt: String,
    val displayMode: String,
    val tags: List<String> = emptyList(),
    val saved: Boolean = false,
    val read: Boolean = false
)

@Serializable
data class ItemPageDto(
    val data: List<ItemDto>,
    val page: PageDto
)

@Serializable
data class PageDto(
    val nextCursor: String? = null,
    val hasMore: Boolean = false,
    val total: Int = 0
)

@Serializable
data class ItemStateDto(
    val itemId: String,
    val saved: Boolean,
    val read: Boolean
)

@Serializable
internal data class MarkItemsReadResponse(val count: Int = 0)

@Serializable
data class SubscriptionDto(
    val sourceKey: String,
    val sourceName: String = "",
    val displayMode: String,
    val tags: List<String> = emptyList(),
    val createdAt: String = ""
)

@Serializable
data class SourceDto(
    val key: String,
    val name: String,
    val url: String,
    val enabled: Boolean,
    val stale: Boolean
)

@Serializable
data class MeDto(
    val id: String,
    val name: String,
    val email: String,
    val role: String,
    val locale: String
)

@Serializable
internal data class SourcesResponse(val data: List<SourceDto>)

@Serializable
internal data class SubscriptionsResponse(val data: List<SubscriptionDto>)

data class ItemQuery(
    val q: String? = null,
    val source: String? = null,
    val tag: String? = null,
    val saved: Boolean? = null,
    val unread: Boolean? = null,
    val cursor: String? = null,
    val limit: Int = 30
)

fun itemsPath(query: ItemQuery): String {
    val url = "https://kilder.invalid/api/v1/items".toHttpUrl().newBuilder().apply {
        query.q?.let { addQueryParameter("q", it) }
        query.source?.let { addQueryParameter("source", it) }
        query.tag?.let { addQueryParameter("tag", it) }
        query.saved?.let { addQueryParameter("saved", it.toString()) }
        query.unread?.let { addQueryParameter("unread", it.toString()) }
        query.cursor?.let { addQueryParameter("cursor", it) }
        addQueryParameter("limit", query.limit.toString())
    }.build()
    return buildString {
        append(url.encodedPath)
        url.encodedQuery?.let { append('?').append(it) }
    }
}
