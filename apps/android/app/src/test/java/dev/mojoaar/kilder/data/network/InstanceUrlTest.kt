package dev.mojoaar.kilder.data.network

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class InstanceUrlTest {
    @Test
    fun trimsAndStripsTrailingSlash() {
        assertEquals("https://kilder.johansen.foo", normalizeInstanceUrl("  https://kilder.johansen.foo/  "))
        assertEquals("https://kilder.johansen.foo", normalizeInstanceUrl("https://kilder.johansen.foo"))
    }

    @Test
    fun lowercasesSchemeAndHostAndDropsDefaultPort() {
        assertEquals("https://kilder.example.com", normalizeInstanceUrl("HTTPS://Kilder.Example.COM:443"))
        assertEquals("https://kilder.example.com", normalizeInstanceUrl("https://kilder.example.com:443/"))
    }

    @Test
    fun acceptsHttpsAndKeepsNonDefaultPort() {
        assertEquals("https://kilder.johansen.foo", normalizeInstanceUrl("https://kilder.johansen.foo"))
        assertEquals("https://host:8443", normalizeInstanceUrl("https://host:8443"))
        assertEquals("https://host:8443", normalizeInstanceUrl("https://host:8443/"))
    }

    @Test
    fun acceptsHttpOnlyForLocalNetworkHosts() {
        assertEquals("http://localhost:3000", normalizeInstanceUrl("http://localhost:3000"))
        assertEquals("http://127.0.0.1:8080", normalizeInstanceUrl("http://127.0.0.1:8080"))
        assertEquals("http://10.0.2.2:3000", normalizeInstanceUrl("http://10.0.2.2:3000"))
        assertEquals("http://localhost", normalizeInstanceUrl("http://localhost:80"))
    }

    @Test
    fun rejectsHttpForNonLocalHosts() {
        assertNull(normalizeInstanceUrl("http://example.com"))
        assertNull(normalizeInstanceUrl("http://kilder.johansen.foo"))
        assertNull(normalizeInstanceUrl("http://localhost.example.com"))
    }

    @Test
    fun rejectsPathsQueriesFragmentsAndCredentials() {
        assertNull(normalizeInstanceUrl("https://host/foo"))
        assertNull(normalizeInstanceUrl("https://host/foo/"))
        assertNull(normalizeInstanceUrl("https://host?x=1"))
        assertNull(normalizeInstanceUrl("https://host/?x=1"))
        assertNull(normalizeInstanceUrl("https://host#fragment"))
        assertNull(normalizeInstanceUrl("https://user:pass@host"))
        assertNull(normalizeInstanceUrl("https://user@host"))
    }

    @Test
    fun rejectsBlankMalformedAndUnsupportedSchemes() {
        assertNull(normalizeInstanceUrl(""))
        assertNull(normalizeInstanceUrl("   "))
        assertNull(normalizeInstanceUrl("not a url"))
        assertNull(normalizeInstanceUrl("ftp://host"))
        assertNull(normalizeInstanceUrl("https://"))
    }

    @Test
    fun safeImageUrlResolvesRelativePathsAgainstOrigin() {
        assertEquals(
            "https://kilder.example.com/api/media/abc.webp",
            safeImageUrl("https://kilder.example.com", "/api/media/abc.webp")
        )
        assertEquals(
            "https://kilder.example.com/media/abc.webp",
            safeImageUrl("https://kilder.example.com/", "media/abc.webp")
        )
        assertEquals(
            "https://cdn.example.com/image.webp",
            safeImageUrl("https://kilder.example.com", "https://cdn.example.com/image.webp")
        )
    }

    @Test
    fun safeImageUrlRejectsNonHttpSchemesAndBlankOrInvalidInput() {
        assertNull(safeImageUrl("https://kilder.example.com", "javascript:alert(1)"))
        assertNull(safeImageUrl("https://kilder.example.com", "data:image/png;base64,AAAA"))
        assertNull(safeImageUrl("https://kilder.example.com", "file:///etc/passwd"))
        assertNull(safeImageUrl("https://kilder.example.com", ""))
        assertNull(safeImageUrl("https://kilder.example.com", "   "))
        assertNull(safeImageUrl("not-a-url", "/api/media/abc.webp"))
    }

    @Test
    fun strictModeRejectsLocalHttpHosts() {
        assertNull(normalizeInstanceUrl("http://localhost:3000", allowLocalHttp = false))
        assertNull(normalizeInstanceUrl("http://127.0.0.1:8080", allowLocalHttp = false))
        assertNull(normalizeInstanceUrl("http://10.0.2.2:3000", allowLocalHttp = false))
        assertEquals(
            "https://localhost:3000",
            normalizeInstanceUrl("https://localhost:3000", allowLocalHttp = false)
        )
        assertEquals(
            "https://kilder.example.com",
            normalizeInstanceUrl("https://kilder.example.com", allowLocalHttp = false)
        )
    }
}
