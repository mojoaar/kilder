package dev.mojoaar.kilder.ui

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OpenUrlTest {
    @Test
    fun allowsHttpAndHttpsCaseInsensitively() {
        assertTrue(isHttpSchemeUrl("http://example.com/story"))
        assertTrue(isHttpSchemeUrl("https://example.com/story?q=1#top"))
        assertTrue(isHttpSchemeUrl("HTTPS://EXAMPLE.COM/Story"))
        assertTrue(isHttpSchemeUrl("Http://example.com"))
    }

    @Test
    fun rejectsOtherSchemesAndMalformedUrls() {
        assertFalse(isHttpSchemeUrl("tel:+4512345678"))
        assertFalse(isHttpSchemeUrl("market://details?id=dev.mojoaar.kilder"))
        assertFalse(isHttpSchemeUrl("file:///etc/passwd"))
        assertFalse(isHttpSchemeUrl("javascript:alert(1)"))
        assertFalse(isHttpSchemeUrl("mailto:user@example.com"))
        assertFalse(isHttpSchemeUrl("https:opaque"))
        assertFalse(isHttpSchemeUrl(""))
        assertFalse(isHttpSchemeUrl("not a url"))
        assertFalse(isHttpSchemeUrl("//example.com/story"))
    }
}
