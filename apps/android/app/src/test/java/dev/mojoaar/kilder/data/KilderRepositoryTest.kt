package dev.mojoaar.kilder.data

import dev.mojoaar.kilder.data.network.ApiException
import dev.mojoaar.kilder.data.network.ItemDto
import dev.mojoaar.kilder.data.network.ItemQuery
import dev.mojoaar.kilder.data.network.KilderApi
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.IOException
import java.util.concurrent.TimeUnit

class KilderRepositoryTest {
    @get:Rule
    val temp = TemporaryFolder()

    private lateinit var server: MockWebServer
    private lateinit var api: KilderApi
    private lateinit var cache: CacheStore
    private lateinit var repository: KilderRepository

    private class MemorySessionStore(var token: String? = "session-token") : SessionStore {
        override fun get(): String? = token
        override fun save(token: String) {
            this.token = token
        }

        override fun clear() {
            token = null
        }
    }

    private fun client() = OkHttpClient.Builder()
        .retryOnConnectionFailure(false)
        .connectTimeout(2, TimeUnit.SECONDS)
        .readTimeout(2, TimeUnit.SECONDS)
        .callTimeout(5, TimeUnit.SECONDS)
        .build()

    private fun enqueue(code: Int, body: String) {
        server.enqueue(MockResponse().setResponseCode(code).setBody(body))
    }

    private fun takeRequest(): RecordedRequest = server.takeRequest(2, TimeUnit.SECONDS)
        ?: error("no request received")

    private fun itemJson(id: String, saved: Boolean = false, read: Boolean = false) = """
        {
          "id": "$id",
          "sourceId": "source-1",
          "sourceKey": "dr",
          "sourceName": "DR",
          "title": "Title $id",
          "url": "https://dr.dk/$id",
          "firstSeenAt": "2026-12-28T10:05:00Z",
          "displayMode": "teaser",
          "tags": ["climate"],
          "saved": $saved,
          "read": $read
        }
    """.trimIndent()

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

    private fun pageJson(items: List<String>, nextCursor: String? = null, hasMore: Boolean = false) = """
        {
          "data": [${items.joinToString(",")}],
          "page": {
            "nextCursor": ${nextCursor?.let { "\"$it\"" } ?: "null"},
            "hasMore": $hasMore,
            "total": ${items.size}
          }
        }
    """.trimIndent()

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        cache = CacheStore(temp.newFolder("cache"))
        val origin = server.url("/").toString().trimEnd('/')
        api = KilderApi(origin, MemorySessionStore(), client())
        repository = KilderRepository(api, cache)
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun firstPageWritesFeedCacheOnSuccess() = runBlocking {
        assertNull(repository.cachedFeed())
        enqueue(200, pageJson(listOf(itemJson("item-1"), itemJson("item-2", saved = true)), nextCursor = "cursor-2", hasMore = true))

        val page = repository.firstPage(ItemQuery(tag = "climate", limit = 20))
        val req = takeRequest()
        assertEquals("/api/v1/items", req.requestUrl!!.encodedPath)
        assertEquals("climate", req.requestUrl!!.queryParameter("tag"))
        assertEquals("20", req.requestUrl!!.queryParameter("limit"))

        assertEquals(listOf("item-1", "item-2"), page.data.map { it.id })
        assertEquals(listOf(item("item-1"), item("item-2", saved = true)), repository.cachedFeed())
    }

    @Test
    fun allPagesFollowsCursorsAndCachesAllItems() = runBlocking {
        enqueue(200, pageJson(listOf(itemJson("item-1")), nextCursor = "cursor-2", hasMore = true))
        enqueue(200, pageJson(listOf(itemJson("item-2")), nextCursor = "cursor-3", hasMore = true))
        enqueue(200, pageJson(listOf(itemJson("item-3")), hasMore = false))
        val pages = mutableListOf<List<String>>()

        repository.allPages(ItemQuery(limit = 100)) { page ->
            pages.add(page.data.map { it.id })
            true
        }

        val requests = (1..3).map { takeRequest() }
        assertEquals(listOf("100", "100", "100"), requests.map { it.requestUrl!!.queryParameter("limit") })
        assertNull(requests[0].requestUrl!!.queryParameter("cursor"))
        assertEquals("cursor-2", requests[1].requestUrl!!.queryParameter("cursor"))
        assertEquals("cursor-3", requests[2].requestUrl!!.queryParameter("cursor"))
        assertEquals(listOf(listOf("item-1"), listOf("item-2"), listOf("item-3")), pages)
        assertEquals(listOf("item-1", "item-2", "item-3"), repository.cachedFeed()!!.map { it.id })
    }

    @Test
    fun allPagesDeduplicatesItemsAndStopsOnRepeatedCursor() = runBlocking {
        enqueue(
            200,
            pageJson(listOf(itemJson("item-1"), itemJson("item-2")), nextCursor = "same", hasMore = true)
        )
        enqueue(
            200,
            pageJson(listOf(itemJson("item-2"), itemJson("item-3")), nextCursor = "same", hasMore = true)
        )
        val pages = mutableListOf<List<String>>()

        repository.allPages(ItemQuery()) { page ->
            pages.add(page.data.map { it.id })
            true
        }

        takeRequest()
        takeRequest()
        assertEquals(2, server.requestCount)
        assertEquals(listOf(listOf("item-1", "item-2"), listOf("item-3")), pages)
        assertEquals(listOf("item-1", "item-2", "item-3"), repository.cachedFeed()!!.map { it.id })
    }

    @Test
    fun allPagesKeepsDeliveredPagesWhenLaterPageFails() = runBlocking {
        enqueue(200, pageJson(listOf(itemJson("item-1")), nextCursor = "cursor-2", hasMore = true))
        enqueue(500, """{"error":{"code":"internal_error","message":"boom"}}""")
        val pages = mutableListOf<List<String>>()

        try {
            repository.allPages(ItemQuery()) { page ->
                pages.add(page.data.map { it.id })
                true
            }
            fail("Expected ApiException")
        } catch (error: ApiException) {
            assertEquals(500, error.status)
        }

        assertEquals(listOf(listOf("item-1")), pages)
        assertEquals(listOf("item-1"), repository.cachedFeed()!!.map { it.id })
        assertEquals(2, server.requestCount)
    }

    @Test
    fun allPagesStopsWhenCallbackEnds() = runBlocking {
        enqueue(200, pageJson(listOf(itemJson("item-1")), nextCursor = "cursor-2", hasMore = true))
        val pages = mutableListOf<List<String>>()

        repository.allPages(ItemQuery()) { page ->
            pages.add(page.data.map { it.id })
            false
        }

        assertEquals(1, server.requestCount)
        assertEquals(listOf(listOf("item-1")), pages)
        assertNull(repository.cachedFeed())
    }

    @Test
    fun firstPageDoesNotOverwriteCacheOnFailure() = runBlocking {
        cache.writeFeed(listOf(item("cached")))
        enqueue(500, """{"error":{"code":"internal_error","message":"boom"}}""")
        try {
            repository.firstPage(ItemQuery())
            fail("Expected ApiException")
        } catch (error: ApiException) {
            assertEquals(500, error.status)
        }
        assertEquals(listOf(item("cached")), repository.cachedFeed())
    }

    @Test
    fun firstPageSkipsCacheWhenWriteCacheIsFalse() = runBlocking {
        cache.writeFeed(listOf(item("cached")))
        enqueue(200, pageJson(listOf(itemJson("filtered"))))

        val page = repository.firstPage(ItemQuery(q = "filtered"), writeCache = false)

        assertEquals(listOf("filtered"), page.data.map { it.id })
        assertEquals(listOf(item("cached")), repository.cachedFeed())
    }

    @Test
    fun nextPageDoesNotOverwriteFirstPageCache() = runBlocking {
        enqueue(200, pageJson(listOf(itemJson("item-1")), nextCursor = "cursor-2", hasMore = true))
        repository.firstPage(ItemQuery())
        takeRequest()

        enqueue(200, pageJson(listOf(itemJson("item-3")), hasMore = false))
        val page = repository.nextPage(ItemQuery(), "cursor-2")
        val req = takeRequest()
        assertEquals("/api/v1/items", req.requestUrl!!.encodedPath)
        assertEquals("cursor-2", req.requestUrl!!.queryParameter("cursor"))
        assertEquals("30", req.requestUrl!!.queryParameter("limit"))

        assertEquals(listOf("item-3"), page.data.map { it.id })
        assertEquals(listOf(item("item-1")), repository.cachedFeed())
    }

    @Test
    fun setItemStateUpdatesCacheItemOnSuccess() = runBlocking {
        cache.writeFeed(listOf(item("item-1"), item("item-2")))
        enqueue(200, """{"itemId":"item-1","saved":true,"read":true}""")

        val state = repository.setItemState("item-1", saved = true, read = true)
        val req = takeRequest()
        assertEquals("PUT", req.method)
        assertEquals("/api/v1/items/item-1/state", req.path)

        assertEquals(true, state.saved)
        assertEquals(true, state.read)
        assertEquals(
            listOf(item("item-1", saved = true, read = true), item("item-2")),
            repository.cachedFeed()
        )
    }

    @Test
    fun setItemStateLeavesCacheUntouchedOnApiException() = runBlocking {
        val original = listOf(item("item-1"))
        cache.writeFeed(original)
        enqueue(409, """{"error":{"code":"conflict","message":"nope"}}""")
        try {
            repository.setItemState("item-1", saved = true)
            fail("Expected ApiException")
        } catch (error: ApiException) {
            assertEquals(409, error.status)
        }
        assertEquals(original, repository.cachedFeed())
    }

    @Test
    fun setItemStateLeavesCacheUntouchedOnIOException() = runBlocking {
        val original = listOf(item("item-1"))
        cache.writeFeed(original)
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START))
        try {
            repository.setItemState("item-1", saved = true)
            fail("Expected IOException")
        } catch (error: IOException) {
            // expected
        }
        assertEquals(original, repository.cachedFeed())
    }

    @Test
    fun markReadChunksRequestsAndUpdatesFeedCache() = runBlocking {
        val ids = (1..205).map { "item-$it" }
        cache.writeFeed(ids.map { item(it) })
        enqueue(200, """{"count":200}""")
        enqueue(200, """{"count":5}""")

        val count = repository.markRead(ids)

        assertEquals(205, count)
        val first = takeRequest()
        val second = takeRequest()
        assertEquals("POST", first.method)
        assertEquals("/api/v1/items/read", first.path)
        assertEquals(200, Regex("\"item-").findAll(first.body.readUtf8()).count())
        assertEquals("POST", second.method)
        assertEquals("/api/v1/items/read", second.path)
        assertEquals(5, Regex("\"item-").findAll(second.body.readUtf8()).count())
        assertTrue(repository.cachedFeed()!!.all { it.read })
    }

    @Test
    fun markReadKeepsCacheUpdatedForCompletedChunksBeforeFailure() = runBlocking {
        val ids = (1..205).map { "item-$it" }
        cache.writeFeed(ids.map { item(it) })
        enqueue(200, """{"count":200}""")
        enqueue(500, """{"error":{"code":"internal_error","message":"boom"}}""")

        try {
            repository.markRead(ids)
            fail("Expected ApiException")
        } catch (error: ApiException) {
            assertEquals(500, error.status)
        }

        val cached = repository.cachedFeed()!!
        assertTrue(cached.take(200).all { it.read })
        assertTrue(cached.drop(200).none { it.read })
    }

    @Test
    fun subscriptionsCachesAndPutDeleteUpdatesSubscriptionCache() = runBlocking {
        assertNull(repository.cachedSubscriptions())
        enqueue(
            200,
            """{"data":[{"sourceKey":"dr","sourceName":"DR","displayMode":"teaser","tags":[],"createdAt":"2026-12-28T10:00:00Z"}]}"""
        )
        val subs = repository.subscriptions()
        takeRequest()
        assertEquals(listOf("dr"), subs.map { it.sourceKey })
        assertEquals(subs, repository.cachedSubscriptions())

        enqueue(200, """{"sourceKey":"bbc","sourceName":"BBC","displayMode":"headline","tags":["world"]}""")
        val added = repository.putSubscription("bbc", listOf("world"))
        takeRequest()
        assertEquals(
            listOf("dr", "bbc"),
            repository.cachedSubscriptions()!!.map { it.sourceKey }
        )
        assertEquals(added, repository.cachedSubscriptions()!!.last())

        enqueue(200, """{"sourceKey":"dr","sourceName":"DR","displayMode":"headline","tags":["news"]}""")
        val updated = repository.putSubscription("dr", listOf("news"))
        takeRequest()
        assertEquals(listOf("dr", "bbc"), repository.cachedSubscriptions()!!.map { it.sourceKey })
        assertEquals(updated, repository.cachedSubscriptions()!!.first())

        enqueue(204, "")
        repository.deleteSubscription("dr")
        val delete = takeRequest()
        assertEquals("DELETE", delete.method)
        assertEquals("/api/v1/subscriptions/dr", delete.path)
        assertEquals(listOf("bbc"), repository.cachedSubscriptions()!!.map { it.sourceKey })
    }

    @Test
    fun putSubscriptionDoesNotTouchCacheOnFailure() = runBlocking {
        cache.writeSubscriptions(
            listOf(
                dev.mojoaar.kilder.data.network.SubscriptionDto(
                    sourceKey = "dr",
                    displayMode = "teaser"
                )
            )
        )
        enqueue(500, """{"error":{"code":"internal_error","message":"boom"}}""")
        try {
            repository.putSubscription("bbc", listOf("world"))
            fail("Expected ApiException")
        } catch (error: ApiException) {
            assertEquals(500, error.status)
        }
        assertEquals(listOf("dr"), repository.cachedSubscriptions()!!.map { it.sourceKey })
    }

    @Test
    fun deleteSubscriptionDoesNotTouchCacheOnFailure() = runBlocking {
        cache.writeSubscriptions(
            listOf(
                dev.mojoaar.kilder.data.network.SubscriptionDto(
                    sourceKey = "dr",
                    displayMode = "teaser"
                )
            )
        )
        enqueue(500, """{"error":{"code":"internal_error","message":"boom"}}""")
        try {
            repository.deleteSubscription("dr")
            fail("Expected ApiException")
        } catch (error: ApiException) {
            assertEquals(500, error.status)
        }
        assertEquals(listOf("dr"), repository.cachedSubscriptions()!!.map { it.sourceKey })
    }

    @Test
    fun refreshWidgetUsesLimitAndWritesWidgetCache() = runBlocking {
        enqueue(200, pageJson(listOf(itemJson("w-1"), itemJson("w-2"))))
        val items = repository.refreshWidget(limit = 7)
        val req = takeRequest()
        assertEquals("/api/v1/items", req.requestUrl!!.encodedPath)
        assertEquals("7", req.requestUrl!!.queryParameter("limit"))
        assertEquals(listOf("w-1", "w-2"), items.map { it.id })
        assertEquals(items, cache.readWidgetItems())
    }

    @Test
    fun refreshWidgetCoercesLimitTo1Through100() = runBlocking {
        enqueue(200, pageJson(emptyList()))
        repository.refreshWidget(limit = 500)
        assertEquals("100", takeRequest().requestUrl!!.queryParameter("limit"))

        enqueue(200, pageJson(emptyList()))
        repository.refreshWidget(limit = 0)
        assertEquals("1", takeRequest().requestUrl!!.queryParameter("limit"))
    }

    @Test
    fun refreshWidgetDoesNotWriteCacheOnFailure() = runBlocking {
        cache.writeWidgetItems(listOf(item("old")))
        enqueue(503, """{"error":{"code":"unavailable","message":"down"}}""")
        try {
            repository.refreshWidget()
            fail("Expected ApiException")
        } catch (error: ApiException) {
            assertEquals(503, error.status)
        }
        assertEquals(listOf(item("old")), cache.readWidgetItems())
    }

    @Test
    fun sourcesReturnsApiSources() = runBlocking {
        enqueue(
            200,
            """{"data":[{"key":"dr","name":"DR","url":"https://dr.dk","enabled":true,"stale":false}]}"""
        )
        val sources = repository.sources()
        assertEquals("dr", sources.single().key)
        assertTrue(sources.single().enabled)
    }
}
