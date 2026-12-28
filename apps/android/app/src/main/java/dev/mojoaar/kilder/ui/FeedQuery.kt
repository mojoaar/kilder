package dev.mojoaar.kilder.ui

import dev.mojoaar.kilder.data.network.ItemQuery

data class FeedFilters(
    val q: String = "",
    val source: String? = null,
    val tag: String? = null,
    val unread: Boolean = false,
    val saved: Boolean = false
)

fun FeedFilters.toQuery(cursor: String? = null, limit: Int = 30): ItemQuery = ItemQuery(
    q = q.trim().takeIf { it.isNotEmpty() },
    source = source?.trim()?.takeIf { it.isNotEmpty() },
    tag = tag?.trim()?.takeIf { it.isNotEmpty() },
    unread = if (unread) true else null,
    saved = if (saved) true else null,
    cursor = cursor,
    limit = limit
)
