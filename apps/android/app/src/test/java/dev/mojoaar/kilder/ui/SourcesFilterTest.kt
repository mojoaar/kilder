package dev.mojoaar.kilder.ui

import dev.mojoaar.kilder.data.network.SourceDto
import dev.mojoaar.kilder.data.network.SubscriptionDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SourcesFilterTest {
    private fun source(key: String, name: String) = SourceDto(
        key = key,
        name = name,
        url = "https://example.com/$key",
        enabled = true,
        stale = false
    )

    @Test
    fun matchesNameCaseInsensitively() {
        val rows = filterSources(
            sources = listOf(source("dr", "DR Nyheder"), source("hn", "Hacker News")),
            subscriptions = emptyList(),
            query = "hacker"
        )
        assertEquals(listOf("hn"), rows.map { it.source.key })
    }

    @Test
    fun matchesKeyCaseInsensitively() {
        val rows = filterSources(
            sources = listOf(source("dr", "DR Nyheder"), source("hn", "Hacker News")),
            subscriptions = emptyList(),
            query = "dr"
        )
        assertEquals(listOf("dr"), rows.map { it.source.key })
    }

    @Test
    fun trimsQueryAndBlankReturnsAllInOrder() {
        val sources = listOf(source("hn", "Hacker News"), source("dr", "DR Nyheder"))
        assertEquals(
            listOf("hn", "dr"),
            filterSources(sources, emptyList(), "  ").map { it.source.key }
        )
        assertEquals(
            listOf("dr"),
            filterSources(sources, emptyList(), "  dr  ").map { it.source.key }
        )
    }

    @Test
    fun preservesSubscriptionStateAndTags() {
        val subscription = SubscriptionDto(
            sourceKey = "dr",
            sourceName = "DR Nyheder",
            displayMode = "teaser",
            tags = listOf("news", "climate")
        )
        val rows = filterSources(
            sources = listOf(source("dr", "DR Nyheder"), source("hn", "Hacker News")),
            subscriptions = listOf(subscription),
            query = ""
        )
        assertEquals(2, rows.size)
        val dr = rows.first { it.source.key == "dr" }
        val hn = rows.first { it.source.key == "hn" }
        assertEquals(subscription, dr.subscription)
        assertEquals(listOf("news", "climate"), dr.subscription?.tags)
        assertNull(hn.subscription)
    }

    @Test
    fun noMatchReturnsEmptyList() {
        val rows = filterSources(
            sources = listOf(source("dr", "DR Nyheder")),
            subscriptions = emptyList(),
            query = "zzz"
        )
        assertEquals(emptyList<SourceRow>(), rows)
    }
}
