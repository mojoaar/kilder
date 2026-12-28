package dev.mojoaar.kilder.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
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
}
