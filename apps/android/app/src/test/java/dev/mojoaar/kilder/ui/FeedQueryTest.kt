package dev.mojoaar.kilder.ui

import dev.mojoaar.kilder.data.network.ItemDto
import dev.mojoaar.kilder.data.network.SubscriptionDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class FeedQueryTest {
    @Test
    fun emptyFiltersProduceOnlyLimit() {
        val query = FeedFilters().toQuery()
        assertNull(query.q)
        assertNull(query.source)
        assertNull(query.tag)
        assertNull(query.saved)
        assertNull(query.unread)
        assertNull(query.cursor)
        assertEquals(30, query.limit)
    }

    @Test
    fun qIsTrimmedAndBlankBecomesNull() {
        assertEquals("rust", FeedFilters(q = "  rust  ").toQuery().q)
        assertNull(FeedFilters(q = "   ").toQuery().q)
    }

    @Test
    fun sourceAndTagMapWhenPresentAndBlankBecomesNull() {
        val query = FeedFilters(source = "hn", tag = "kotlin").toQuery()
        assertEquals("hn", query.source)
        assertEquals("kotlin", query.tag)
        assertNull(FeedFilters(source = " ", tag = "").toQuery().source)
        assertNull(FeedFilters(source = " ", tag = "").toQuery().tag)
    }

    @Test
    fun unreadAndSavedOnlySetWhenEnabled() {
        val off = FeedFilters(unread = false, saved = false).toQuery()
        assertNull(off.unread)
        assertNull(off.saved)

        val on = FeedFilters(unread = true, saved = true).toQuery()
        assertEquals(true, on.unread)
        assertEquals(true, on.saved)
    }

    @Test
    fun cursorAndCustomLimitPassThrough() {
        val query = FeedFilters(q = "news").toQuery(cursor = "abc", limit = 12)
        assertEquals("abc", query.cursor)
        assertEquals(12, query.limit)
        assertEquals("news", query.q)
    }

    @Test
    fun activeFilterCountExcludesSearchButHasAnyIncludesIt() {
        assertEquals(0, FeedFilters().activeFilterCount())
        assertFalse(FeedFilters().hasAnyFilter())
        assertTrue(FeedFilters(q = "news").hasAnyFilter())
        assertEquals(0, FeedFilters(q = "news").activeFilterCount())
        assertEquals(
            4,
            FeedFilters(q = "news", source = "dr", tag = "tech", unread = true, saved = true).activeFilterCount()
        )
    }

    @Test
    fun sourceOptionsPreferSubscriptionNamesAndIncludeSelected() {
        val items = listOf(item("item-1", "dr", "DR"), item("item-2", "apai", "AP News"))
        val subs = listOf(sub("dr", "DR News"), sub("gov", "Gov"))
        val options = feedSourceOptions(items, subs, selected = "missing")
        assertEquals(
            listOf(
                "apai" to "AP News",
                "dr" to "DR News",
                "gov" to "Gov",
                "missing" to "missing"
            ),
            options
        )
    }

    @Test
    fun tagOptionsCombineSubscriptionsAndSelectionDistinctSorted() {
        val subs = listOf(sub("dr", "DR", listOf("tech")), sub("apai", "AP", listOf("news", "tech")))
        assertEquals(listOf("news", "tech"), feedTagOptions(subs, selected = "tech"))
        assertEquals(listOf("news", "selected", "tech"), feedTagOptions(subs, selected = "selected"))
    }

    @Test
    fun scrollToTopShowsAfterOffsetOrSixthItem() {
        assertFalse(shouldShowScrollToTop(0, 0))
        assertTrue(shouldShowScrollToTop(0, 1))
        assertFalse(shouldShowScrollToTop(5, 0))
        assertTrue(shouldShowScrollToTop(6, 0))
    }

    @Test
    fun bottomBarHidesAfterDownwardThresholdAndShowsAfterUpwardThreshold() {
        val start = BottomBarScrollState(lastPosition = feedScrollPosition(1, 0))
        val smallDown = updateBottomBarScroll(
            start,
            position = feedScrollPosition(1, 20),
            scrolling = true,
            threshold = 48,
            atTop = false
        )
        assertTrue(smallDown.visible)
        assertEquals(20L, smallDown.accumulated)

        val hidden = updateBottomBarScroll(
            smallDown,
            position = feedScrollPosition(1, 60),
            scrolling = true,
            threshold = 48,
            atTop = false
        )
        assertFalse(hidden.visible)

        val smallUp = updateBottomBarScroll(
            hidden,
            position = feedScrollPosition(1, 40),
            scrolling = true,
            threshold = 48,
            atTop = false
        )
        assertFalse(smallUp.visible)

        val shown = updateBottomBarScroll(
            smallUp,
            position = feedScrollPosition(0, 500),
            scrolling = true,
            threshold = 48,
            atTop = false
        )
        assertTrue(shown.visible)
    }

    @Test
    fun bottomBarAlwaysShowsAtTopAndResetsPartialScrollWhenStopped() {
        val hidden = BottomBarScrollState(lastPosition = 100, accumulated = 0, visible = false)
        assertTrue(
            updateBottomBarScroll(hidden, position = 80, scrolling = true, threshold = 48, atTop = true).visible
        )

        val partial = BottomBarScrollState(lastPosition = 100, accumulated = 30, visible = true)
        val stopped = updateBottomBarScroll(partial, position = 130, scrolling = false, threshold = 48, atTop = false)
        assertTrue(stopped.visible)
        assertEquals(0L, stopped.accumulated)
    }

    private fun item(id: String, sourceKey: String, sourceName: String) = ItemDto(
        id = id,
        sourceId = "source-$sourceKey",
        sourceKey = sourceKey,
        sourceName = sourceName,
        title = "Title $id",
        url = "https://example.test/$id",
        firstSeenAt = "2026-12-28T10:05:00Z",
        displayMode = "teaser"
    )

    private fun sub(key: String, name: String, tags: List<String> = emptyList()) = SubscriptionDto(
        sourceKey = key,
        sourceName = name,
        displayMode = "teaser",
        tags = tags
    )
}
