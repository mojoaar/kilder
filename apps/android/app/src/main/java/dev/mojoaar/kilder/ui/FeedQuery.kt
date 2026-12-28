package dev.mojoaar.kilder.ui

import dev.mojoaar.kilder.data.network.ItemDto
import dev.mojoaar.kilder.data.network.ItemQuery
import dev.mojoaar.kilder.data.network.SubscriptionDto

data class FeedFilters(
    val q: String = "",
    val source: String? = null,
    val tag: String? = null,
    val unread: Boolean = false,
    val saved: Boolean = false
)

fun FeedFilters.activeFilterCount(): Int =
    listOf(source != null, tag != null, unread, saved).count { it }

fun FeedFilters.hasAnyFilter(): Boolean = q.isNotBlank() || activeFilterCount() > 0

fun feedSourceOptions(
    items: List<ItemDto>,
    subscriptions: List<SubscriptionDto>,
    selected: String?
): List<Pair<String, String>> = buildMap {
    items.forEach { putIfAbsent(it.sourceKey, it.sourceName) }
    subscriptions.forEach { sub ->
        put(sub.sourceKey, sub.sourceName.ifBlank { get(sub.sourceKey) ?: sub.sourceKey })
    }
    selected?.let { putIfAbsent(it, it) }
}.entries.sortedBy { it.value.lowercase() }.map { it.key to it.value }

fun feedTagOptions(subscriptions: List<SubscriptionDto>, selected: String?): List<String> =
    (subscriptions.flatMap { it.tags } + listOfNotNull(selected))
        .filter { it.isNotBlank() }
        .distinct()
        .sorted()

fun shouldShowScrollToTop(firstVisibleItemIndex: Int, firstVisibleItemScrollOffset: Int): Boolean =
    firstVisibleItemIndex > 5 || firstVisibleItemScrollOffset > 0

data class BottomBarScrollState(
    val lastPosition: Long = 0L,
    val accumulated: Long = 0L,
    val visible: Boolean = true
)

fun feedScrollPosition(firstVisibleItemIndex: Int, firstVisibleItemScrollOffset: Int): Long =
    firstVisibleItemIndex.toLong() * 1_000_000L + firstVisibleItemScrollOffset

fun updateBottomBarScroll(
    state: BottomBarScrollState,
    position: Long,
    scrolling: Boolean,
    threshold: Long,
    atTop: Boolean
): BottomBarScrollState {
    if (atTop) return BottomBarScrollState(lastPosition = position, visible = true)
    if (!scrolling) return state.copy(lastPosition = position, accumulated = 0L)
    val delta = position - state.lastPosition
    if (delta == 0L) return state.copy(lastPosition = position)
    val accumulated = state.accumulated + delta
    return when {
        accumulated >= threshold -> state.copy(lastPosition = position, accumulated = 0L, visible = false)
        accumulated <= -threshold -> state.copy(lastPosition = position, accumulated = 0L, visible = true)
        else -> state.copy(lastPosition = position, accumulated = accumulated)
    }
}

fun FeedFilters.toQuery(cursor: String? = null, limit: Int = 30): ItemQuery = ItemQuery(
    q = q.trim().takeIf { it.isNotEmpty() },
    source = source?.trim()?.takeIf { it.isNotEmpty() },
    tag = tag?.trim()?.takeIf { it.isNotEmpty() },
    unread = if (unread) true else null,
    saved = if (saved) true else null,
    cursor = cursor,
    limit = limit
)
