package dev.mojoaar.kilder.data

import dev.mojoaar.kilder.data.network.ItemDto
import dev.mojoaar.kilder.data.network.MeDto
import dev.mojoaar.kilder.data.network.SubscriptionDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class CacheStoreTest {
    @get:Rule
    val temp = TemporaryFolder()

    private fun item(id: String, saved: Boolean = false, read: Boolean = false) = ItemDto(
        id = id,
        sourceId = "source-1",
        sourceKey = "dr",
        sourceName = "DR",
        title = "Title $id",
        url = "https://dr.dk/$id",
        firstSeenAt = "2026-12-28T10:05:00Z",
        displayMode = "teaser",
        tags = listOf("climate"),
        saved = saved,
        read = read
    )

    private fun subscription(key: String, tags: List<String> = emptyList()) = SubscriptionDto(
        sourceKey = key,
        sourceName = "Source $key",
        displayMode = "headline",
        tags = tags,
        createdAt = "2026-12-28T10:00:00Z"
    )

    @Test
    fun missingFilesReadNull() {
        val store = CacheStore(temp.root)
        assertNull(store.readFeed())
        assertNull(store.readSubscriptions())
        assertNull(store.readWidgetItems())
    }

    @Test
    fun roundTripsFeedSubscriptionsAndWidgetItems() {
        val store = CacheStore(temp.newFolder("cache"))
        val feed = listOf(item("a", saved = true), item("b"))
        val subs = listOf(subscription("dr", listOf("climate")), subscription("bbc"))
        val widget = listOf(item("w"))

        store.writeFeed(feed)
        store.writeSubscriptions(subs)
        store.writeWidgetItems(widget)

        assertEquals(feed, store.readFeed())
        assertEquals(subs, store.readSubscriptions())
        assertEquals(widget, store.readWidgetItems())
    }

    @Test
    fun corruptJsonReadsNullAndNextWriteSucceeds() {
        val dir = temp.newFolder("cache")
        val store = CacheStore(dir)
        store.writeFeed(listOf(item("a")))

        val feedFile = dir.listFiles()!!.single { it.name.endsWith(".json") && !it.name.startsWith("subscriptions") && !it.name.startsWith("widget") }
        feedFile.writeText("{not valid json")

        assertNull(store.readFeed())

        val replacement = listOf(item("b"))
        store.writeFeed(replacement)
        assertEquals(replacement, store.readFeed())
    }

    @Test
    fun atomicWriteLeavesNoTempFileAndCompleteRead() {
        val dir = temp.newFolder("cache")
        val store = CacheStore(dir)
        val items = (1..50).map { item("item-$it") }
        store.writeFeed(items)

        val feedFile = dir.listFiles()!!.single { it.name.endsWith(".json") && !it.name.startsWith("subscriptions") && !it.name.startsWith("widget") }
        assertTrue(feedFile.name.endsWith(".json"))
        val leftovers = dir.listFiles()!!.filter { it.name.endsWith(".tmp") }
        assertTrue("Expected no temp files, found $leftovers", leftovers.isEmpty())
        assertEquals(items, store.readFeed())
    }

    @Test
    fun updateFeedItemChangesMatchingItemAndKeepsOthers() {
        val store = CacheStore(temp.newFolder("cache"))
        val original = listOf(item("a"), item("b"), item("c"))
        store.writeFeed(original)

        store.updateFeedItem("b") { it.copy(saved = true, read = true) }

        val updated = store.readFeed()!!
        assertEquals(3, updated.size)
        assertEquals(item("a"), updated[0])
        assertEquals(item("b", saved = true, read = true), updated[1])
        assertEquals(item("c"), updated[2])
    }

    @Test
    fun updateFeedItemWithoutCacheOrMatchIsNoOp() {
        val store = CacheStore(temp.newFolder("cache"))
        store.updateFeedItem("missing") { it.copy(saved = true) }
        assertNull(store.readFeed())

        val original = listOf(item("a"))
        store.writeFeed(original)
        store.updateFeedItem("missing") { it.copy(saved = true) }
        assertEquals(original, store.readFeed())
    }

    @Test
    fun roundTripsAccount() {
        val store = CacheStore(temp.newFolder("cache"))
        assertNull(store.readAccount())
        val account = MeDto("user-1", "Test User", "a@example.test", "user", "en")
        store.writeAccount(account)
        assertEquals(account, store.readAccount())
    }

    @Test
    fun clearDeletesAllCacheFilesIncludingTempFiles() {
        val dir = temp.newFolder("cache")
        val store = CacheStore(dir)
        store.writeFeed(listOf(item("a")))
        store.writeSubscriptions(listOf(subscription("dr")))
        store.writeWidgetItems(listOf(item("w")))
        store.writeAccount(MeDto("user-1", "Test User", "a@example.test", "user", "en"))
        File(dir, "feed.json.tmp").writeText("partial")
        File(dir, "leftover.tmp").writeText("partial")

        store.clear()

        assertNull(store.readFeed())
        assertNull(store.readSubscriptions())
        assertNull(store.readWidgetItems())
        assertNull(store.readAccount())
        assertTrue(dir.listFiles().orEmpty().isEmpty())
    }

    @Test
    fun createsMissingCacheDirectory() {
        val dir = File(temp.root, "nested/cache")
        val store = CacheStore(dir)
        val items = listOf(item("a"))
        store.writeFeed(items)
        assertTrue(dir.isDirectory)
        assertEquals(items, store.readFeed())
    }
}
