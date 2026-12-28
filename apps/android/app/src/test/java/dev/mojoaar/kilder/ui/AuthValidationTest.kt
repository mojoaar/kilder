package dev.mojoaar.kilder.ui

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AuthValidationTest {
    @Test
    fun validSignInPasses() {
        assertNull(validateSignIn("user@example.com", "secret"))
    }

    @Test
    fun emailIsTrimmedBeforeValidation() {
        assertNull(validateSignIn("  user@example.com  ", "secret"))
    }

    @Test
    fun blankEmailIsRequired() {
        assertEquals(ERROR_EMAIL_REQUIRED, validateSignIn("", "secret"))
        assertEquals(ERROR_EMAIL_REQUIRED, validateSignIn("   ", "secret"))
    }

    @Test
    fun malformedEmailIsInvalid() {
        assertEquals(ERROR_EMAIL_INVALID, validateSignIn("not-an-email", "secret"))
        assertEquals(ERROR_EMAIL_INVALID, validateSignIn("user@", "secret"))
        assertEquals(ERROR_EMAIL_INVALID, validateSignIn("user@example", "secret"))
        assertEquals(ERROR_EMAIL_INVALID, validateSignIn("us er@example.com", "secret"))
    }

    @Test
    fun blankPasswordIsRequired() {
        assertEquals(ERROR_PASSWORD_REQUIRED, validateSignIn("user@example.com", ""))
    }

    @Test
    fun totpAcceptsSixDigits() {
        assertTrue(validateTwoFactorCode("123456", backupCode = false))
        assertTrue(validateTwoFactorCode(" 123456 ", backupCode = false))
    }

    @Test
    fun totpRejectsWrongShape() {
        assertFalse(validateTwoFactorCode("", backupCode = false))
        assertFalse(validateTwoFactorCode("12345", backupCode = false))
        assertFalse(validateTwoFactorCode("1234567", backupCode = false))
        assertFalse(validateTwoFactorCode("12345a", backupCode = false))
        assertFalse(validateTwoFactorCode("12 345", backupCode = false))
    }

    @Test
    fun backupCodeAcceptsNonBlankCode() {
        assertTrue(validateTwoFactorCode("ABCD123456", backupCode = true))
        assertTrue(validateTwoFactorCode("  abcd-1234  ", backupCode = true))
    }

    @Test
    fun backupCodeRejectsBlankAndTooShort() {
        assertFalse(validateTwoFactorCode("", backupCode = true))
        assertFalse(validateTwoFactorCode("   ", backupCode = true))
        assertFalse(validateTwoFactorCode("12345", backupCode = true))
        assertFalse(validateTwoFactorCode("ABCD 123456", backupCode = true))
    }
}
