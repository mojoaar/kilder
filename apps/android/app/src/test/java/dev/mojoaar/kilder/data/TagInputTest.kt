package dev.mojoaar.kilder.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TagInputTest {
    @Test
    fun trimsDropsBlanksAndDedupesPreservingOrder() {
        val result = parseTags("  climate, , news ,climate,   , news ")
        assertEquals(listOf("climate", "news"), result.getOrThrow())
    }

    @Test
    fun emptyInputReturnsEmptyList() {
        assertEquals(emptyList<String>(), parseTags("").getOrThrow())
        assertEquals(emptyList<String>(), parseTags(" , , ").getOrThrow())
    }

    @Test
    fun acceptsEightTags() {
        val raw = (1..8).joinToString(",") { "tag$it" }
        val result = parseTags(raw)
        assertEquals((1..8).map { "tag$it" }, result.getOrThrow())
    }

    @Test
    fun rejectsNineTags() {
        val raw = (1..9).joinToString(",") { "tag$it" }
        val result = parseTags(raw)
        assertTrue(result.isFailure)
        val error = result.exceptionOrNull()
        assertTrue(error is TagInputException)
        assertEquals(TagError.TOO_MANY_TAGS, (error as TagInputException).error)
    }

    @Test
    fun acceptsTwentyFourCharTag() {
        val tag = "a".repeat(24)
        assertEquals(listOf(tag), parseTags(tag).getOrThrow())
    }

    @Test
    fun rejectsTwentyFiveCharTag() {
        val tag = "a".repeat(25)
        val result = parseTags(tag)
        assertTrue(result.isFailure)
        val error = result.exceptionOrNull()
        assertTrue(error is TagInputException)
        assertEquals(TagError.TAG_TOO_LONG, (error as TagInputException).error)
    }

    @Test
    fun duplicateTagsCountOnceTowardLimit() {
        val raw = (1..8).joinToString(",") { "tag$it" } + ",tag1"
        assertEquals(8, parseTags(raw).getOrThrow().size)
    }
}
