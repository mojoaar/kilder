package dev.mojoaar.kilder.ui

import dev.mojoaar.kilder.data.network.MeDto

internal enum class SessionStatus { ERROR, SIGNED_OUT, SIGNED_IN }

internal sealed interface AccountFetchResult {
    data class Success(val account: MeDto) : AccountFetchResult
    data object Unauthorized : AccountFetchResult
    data object Failed : AccountFetchResult
}

internal data class SessionResolution(val status: SessionStatus, val account: MeDto?)

internal fun resolveSession(
    hasToken: Boolean,
    fetchResult: AccountFetchResult?,
    cachedAccount: MeDto?
): SessionResolution = when {
    !hasToken -> SessionResolution(SessionStatus.SIGNED_OUT, null)
    fetchResult is AccountFetchResult.Unauthorized -> SessionResolution(SessionStatus.SIGNED_OUT, null)
    fetchResult is AccountFetchResult.Success -> SessionResolution(SessionStatus.SIGNED_IN, fetchResult.account)
    cachedAccount != null -> SessionResolution(SessionStatus.SIGNED_IN, cachedAccount)
    else -> SessionResolution(SessionStatus.ERROR, null)
}
