package dev.mojoaar.kilder.data

import dev.mojoaar.kilder.data.network.ItemDto
import dev.mojoaar.kilder.data.network.ItemPageDto
import dev.mojoaar.kilder.data.network.ItemQuery
import dev.mojoaar.kilder.data.network.ItemStateDto
import dev.mojoaar.kilder.data.network.KilderApi
import dev.mojoaar.kilder.data.network.SourceDto
import dev.mojoaar.kilder.data.network.SubscriptionDto

class KilderRepository(
    private val api: KilderApi,
    private val cache: CacheStore
) {
    companion object {
        const val MARK_READ_CHUNK = 200
    }
    suspend fun firstPage(query: ItemQuery, writeCache: Boolean = true): ItemPageDto {
        val page = api.items(query)
        if (writeCache) cache.writeFeed(page.data)
        return page
    }

    suspend fun nextPage(query: ItemQuery, cursor: String): ItemPageDto =
        api.items(query.copy(cursor = cursor))

    /** Follows every cursor page, writing the accumulated feed cache once when done. */
    suspend fun allPages(
        query: ItemQuery,
        onPage: suspend (ItemPageDto) -> Boolean
    ): List<ItemDto> {
        val collected = ArrayList<ItemDto>()
        val seenItems = HashSet<String>()
        val seenCursors = HashSet<String>()
        query.cursor?.let { seenCursors.add(it) }
        var cursor = query.cursor
        var acceptedAny = false
        try {
            while (true) {
                val page = api.items(if (cursor == null) query else query.copy(cursor = cursor))
                val fresh = page.data.filter { seenItems.add(it.id) }
                collected.addAll(fresh)
                if (!onPage(page.copy(data = fresh))) break
                acceptedAny = true
                if (!page.page.hasMore) break
                val next = page.page.nextCursor?.takeIf { it.isNotBlank() } ?: break
                if (!seenCursors.add(next)) break
                cursor = next
            }
        } finally {
            if (acceptedAny) cache.writeFeed(collected)
        }
        return collected
    }

    fun cachedFeed(): List<ItemDto>? = cache.readFeed()

    suspend fun setItemState(id: String, saved: Boolean? = null, read: Boolean? = null): ItemStateDto {
        val state = api.setItemState(id, saved = saved, read = read)
        cache.updateFeedItem(id) { it.copy(saved = state.saved, read = state.read) }
        return state
    }

    suspend fun markRead(itemIds: List<String>): Int {
        var total = 0
        for (chunk in itemIds.distinct().chunked(MARK_READ_CHUNK)) {
            total += api.markItemsRead(chunk)
            cache.markFeedItemsRead(chunk.toSet())
        }
        return total
    }

    suspend fun subscriptions(): List<SubscriptionDto> {
        val subs = api.subscriptions()
        cache.writeSubscriptions(subs)
        return subs
    }

    fun cachedSubscriptions(): List<SubscriptionDto>? = cache.readSubscriptions()

    suspend fun putSubscription(sourceKey: String, tags: List<String>? = null): SubscriptionDto {
        val sub = api.putSubscription(sourceKey, tags)
        val current = cache.readSubscriptions().orEmpty()
        val existingIndex = current.indexOfFirst { it.sourceKey == sourceKey }
        val updated = if (existingIndex >= 0) {
            current.toMutableList().also { it[existingIndex] = sub }
        } else {
            current + sub
        }
        cache.writeSubscriptions(updated)
        return sub
    }

    suspend fun deleteSubscription(sourceKey: String) {
        api.deleteSubscription(sourceKey)
        val current = cache.readSubscriptions() ?: return
        cache.writeSubscriptions(current.filterNot { it.sourceKey == sourceKey })
    }

    suspend fun sources(): List<SourceDto> = api.sources()

    suspend fun refreshWidget(limit: Int = 15): List<ItemDto> {
        val page = api.items(ItemQuery(limit = limit.coerceIn(1, 100)))
        cache.writeWidgetItems(page.data)
        return page.data
    }
}
