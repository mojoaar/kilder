package dev.mojoaar.kilder.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import dev.mojoaar.kilder.R
import dev.mojoaar.kilder.data.network.ApiException
import dev.mojoaar.kilder.data.network.KilderApi
import dev.mojoaar.kilder.data.network.SignInResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

const val ERROR_EMAIL_REQUIRED = "error_email_required"
const val ERROR_EMAIL_INVALID = "error_email_invalid"
const val ERROR_PASSWORD_REQUIRED = "error_password_required"
const val ERROR_TOTP_INVALID = "error_totp_invalid"
const val ERROR_BACKUP_CODE_INVALID = "error_backup_code_invalid"

private val EMAIL_PATTERN = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")

fun validateSignIn(email: String, password: String): String? {
    val trimmedEmail = email.trim()
    return when {
        trimmedEmail.isEmpty() -> ERROR_EMAIL_REQUIRED
        !EMAIL_PATTERN.matches(trimmedEmail) -> ERROR_EMAIL_INVALID
        password.isEmpty() -> ERROR_PASSWORD_REQUIRED
        else -> null
    }
}

fun validateTwoFactorCode(code: String, backupCode: Boolean): Boolean {
    val trimmed = code.trim()
    return if (backupCode) {
        trimmed.length in 6..64 && trimmed.none { it.isWhitespace() }
    } else {
        trimmed.length == 6 && trimmed.all { it in '0'..'9' }
    }
}

@Composable
fun SignInScreen(
    api: KilderApi,
    origin: String,
    sessionResetError: Boolean = false,
    onSignedIn: () -> Unit,
    onChangeInstance: () -> Unit = {}
) {
    var email by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var needsTwoFactor by rememberSaveable { mutableStateOf(false) }
    var code by rememberSaveable { mutableStateOf("") }
    var backupCode by rememberSaveable { mutableStateOf(false) }
    var notVerified by rememberSaveable { mutableStateOf(false) }
    var resendSent by rememberSaveable { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var errorKey by remember { mutableStateOf<String?>(null) }
    var serverError by remember { mutableStateOf<String?>(null) }

    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val genericError = stringResource(R.string.sign_in_error_generic)
    val networkError = stringResource(R.string.sign_in_error_network)
    val invalidCredentials = stringResource(R.string.sign_in_invalid_credentials)
    val invalidCode = stringResource(R.string.sign_in_invalid_code)

    val errorText = when (errorKey) {
        ERROR_EMAIL_REQUIRED -> stringResource(R.string.error_email_required)
        ERROR_EMAIL_INVALID -> stringResource(R.string.error_email_invalid)
        ERROR_PASSWORD_REQUIRED -> stringResource(R.string.error_password_required)
        ERROR_TOTP_INVALID -> stringResource(R.string.error_totp_invalid)
        ERROR_BACKUP_CODE_INVALID -> stringResource(R.string.error_backup_code_invalid)
        else -> null
    } ?: serverError

    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = stringResource(
                if (needsTwoFactor) R.string.sign_in_two_factor_title else R.string.sign_in_title
            ),
            style = MaterialTheme.typography.headlineMedium
        )

        if (needsTwoFactor) {
            OutlinedTextField(
                value = code,
                onValueChange = {
                    code = it
                    errorKey = null
                    serverError = null
                },
                label = {
                    Text(
                        stringResource(
                            if (backupCode) R.string.sign_in_backup_code_label else R.string.sign_in_code_label
                        )
                    )
                },
                singleLine = true,
                enabled = !busy,
                keyboardOptions = KeyboardOptions(
                    keyboardType = if (backupCode) KeyboardType.Text else KeyboardType.Number,
                    imeAction = ImeAction.Done
                ),
                modifier = Modifier.fillMaxWidth()
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Checkbox(
                    checked = backupCode,
                    onCheckedChange = {
                        backupCode = it
                        code = ""
                        errorKey = null
                        serverError = null
                    },
                    enabled = !busy
                )
                Text(stringResource(R.string.sign_in_backup_code_toggle))
            }
            errorText?.let { AuthErrorText(it) }
            Button(
                enabled = !busy,
                modifier = Modifier.fillMaxWidth(),
                onClick = {
                    val valid = validateTwoFactorCode(code, backupCode)
                    if (!valid) {
                        errorKey = if (backupCode) ERROR_BACKUP_CODE_INVALID else ERROR_TOTP_INVALID
                        serverError = null
                    } else {
                        busy = true
                        errorKey = null
                        serverError = null
                        scope.launch {
                            try {
                                when (val result = api.verifyTwoFactor(code.trim(), backupCode)) {
                                    is SignInResult.Success -> onSignedIn()
                                    is SignInResult.InvalidCredentials ->
                                        serverError = result.message.ifBlank { invalidCode }
                                    else -> serverError = genericError
                                }
                            } catch (error: CancellationException) {
                                throw error
                            } catch (error: ApiException) {
                                serverError = genericError
                            } catch (error: Exception) {
                                serverError = networkError
                            } finally {
                                busy = false
                            }
                        }
                    }
                }
            ) {
                ButtonContent(busy = busy, textRes = R.string.sign_in_verify_button)
            }
            TextButton(
                enabled = !busy,
                onClick = {
                    needsTwoFactor = false
                    code = ""
                    backupCode = false
                    errorKey = null
                    serverError = null
                }
            ) {
                Text(stringResource(R.string.sign_in_back))
            }
        } else {
            OutlinedTextField(
                value = email,
                onValueChange = {
                    email = it
                    errorKey = null
                    serverError = null
                    notVerified = false
                    resendSent = false
                },
                label = { Text(stringResource(R.string.sign_in_email_label)) },
                singleLine = true,
                enabled = !busy,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = password,
                onValueChange = {
                    password = it
                    errorKey = null
                    serverError = null
                },
                label = { Text(stringResource(R.string.sign_in_password_label)) },
                singleLine = true,
                enabled = !busy,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                modifier = Modifier.fillMaxWidth()
            )
            if (notVerified) {
                Surface(
                    shape = MaterialTheme.shapes.medium,
                    color = MaterialTheme.colorScheme.surfaceVariant,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(stringResource(R.string.sign_in_email_not_verified))
                        if (resendSent) {
                            Text(stringResource(R.string.sign_in_resend_sent))
                        }
                        OutlinedButton(
                            enabled = !busy,
                            modifier = Modifier.fillMaxWidth(),
                            onClick = {
                                busy = true
                                serverError = null
                                resendSent = false
                                scope.launch {
                                    try {
                                        api.resendVerification(email.trim())
                                        resendSent = true
                                    } catch (error: CancellationException) {
                                        throw error
                                    } catch (error: ApiException) {
                                        serverError = genericError
                                    } catch (error: Exception) {
                                        serverError = networkError
                                    } finally {
                                        busy = false
                                    }
                                }
                            }
                        ) {
                            ButtonContent(busy = busy, textRes = R.string.sign_in_resend_email)
                        }
                        OutlinedButton(
                            enabled = !busy,
                            modifier = Modifier.fillMaxWidth(),
                            onClick = {
                                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(origin))
                                runCatching { context.startActivity(intent) }
                                    .onFailure { serverError = genericError }
                            }
                        ) {
                            Text(stringResource(R.string.sign_in_open_instance))
                        }
                    }
                }
            }
            errorText?.let { AuthErrorText(it) }
            if (sessionResetError && errorText == null) {
                AuthErrorText(stringResource(R.string.sign_in_session_reset))
            }
            Button(
                enabled = !busy,
                modifier = Modifier.fillMaxWidth(),
                onClick = {
                    val validation = validateSignIn(email, password)
                    if (validation != null) {
                        errorKey = validation
                        serverError = null
                    } else {
                        busy = true
                        errorKey = null
                        serverError = null
                        notVerified = false
                        resendSent = false
                        scope.launch {
                            try {
                                when (val result = api.signIn(email.trim(), password)) {
                                    is SignInResult.Success -> onSignedIn()
                                    SignInResult.NeedsTwoFactor -> {
                                        needsTwoFactor = true
                                        code = ""
                                        backupCode = false
                                    }
                                    SignInResult.EmailNotVerified -> notVerified = true
                                    is SignInResult.InvalidCredentials ->
                                        serverError = result.message.ifBlank { invalidCredentials }
                                }
                            } catch (error: CancellationException) {
                                throw error
                            } catch (error: ApiException) {
                                serverError = genericError
                            } catch (error: Exception) {
                                serverError = networkError
                            } finally {
                                busy = false
                            }
                        }
                    }
                }
            ) {
                ButtonContent(busy = busy, textRes = R.string.sign_in_button)
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                TextButton(
                    enabled = !busy,
                    onClick = {
                        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(origin))
                        runCatching { context.startActivity(intent) }
                            .onFailure { serverError = genericError }
                    }
                ) {
                    Text(stringResource(R.string.sign_in_open_instance))
                }
                TextButton(enabled = !busy, onClick = onChangeInstance) {
                    Text(stringResource(R.string.sign_in_change_instance))
                }
            }
        }
    }
}

@Composable
private fun AuthErrorText(text: String) {
    Text(
        text = text,
        color = MaterialTheme.colorScheme.error,
        style = MaterialTheme.typography.bodyMedium
    )
}
