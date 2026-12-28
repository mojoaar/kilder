package dev.mojoaar.kilder.ui

import dev.mojoaar.kilder.data.network.MeDto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SessionDecisionTest {
    private val cached = MeDto("user-1", "Cached User", "cached@example.test", "user", "en")
    private val fetched = MeDto("user-1", "Fresh User", "fresh@example.test", "user", "en")

    @Test
    fun noStoredTokenIsSignedOutEvenWithCachedAccount() {
        val result = resolveSession(
            hasToken = false,
            fetchResult = null,
            cachedAccount = cached
        )
        assertEquals(SessionStatus.SIGNED_OUT, result.status)
        assertNull(result.account)
    }

    @Test
    fun successfulFetchIsSignedInWithFetchedAccount() {
        val result = resolveSession(
            hasToken = true,
            fetchResult = AccountFetchResult.Success(fetched),
            cachedAccount = cached
        )
        assertEquals(SessionStatus.SIGNED_IN, result.status)
        assertEquals(fetched, result.account)
    }

    @Test
    fun unauthorizedIsSignedOutEvenWithCachedAccount() {
        val result = resolveSession(
            hasToken = true,
            fetchResult = AccountFetchResult.Unauthorized,
            cachedAccount = cached
        )
        assertEquals(SessionStatus.SIGNED_OUT, result.status)
        assertNull(result.account)
    }

    @Test
    fun non401FailureWithCachedAccountIsSignedInOffline() {
        val result = resolveSession(
            hasToken = true,
            fetchResult = AccountFetchResult.Failed,
            cachedAccount = cached
        )
        assertEquals(SessionStatus.SIGNED_IN, result.status)
        assertEquals(cached, result.account)
    }

    @Test
    fun non401FailureWithoutCachedAccountIsError() {
        val result = resolveSession(
            hasToken = true,
            fetchResult = AccountFetchResult.Failed,
            cachedAccount = null
        )
        assertEquals(SessionStatus.ERROR, result.status)
        assertNull(result.account)
    }
}
