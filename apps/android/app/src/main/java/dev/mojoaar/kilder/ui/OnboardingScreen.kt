package dev.mojoaar.kilder.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import dev.mojoaar.kilder.R
import dev.mojoaar.kilder.data.network.InstanceProbe
import dev.mojoaar.kilder.data.network.normalizeInstanceUrl
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
fun OnboardingScreen(
    probe: InstanceProbe,
    onConnected: suspend (String) -> Unit
) {
    var input by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var errorRes by remember { mutableStateOf<Int?>(null) }
    val scope = rememberCoroutineScope()
    val invalidUrl = R.string.instance_url_invalid
    val connectFailed = R.string.instance_connect_failed

    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = stringResource(R.string.onboarding_title),
            style = MaterialTheme.typography.headlineMedium
        )
        Text(
            text = stringResource(R.string.onboarding_subtitle),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        OutlinedTextField(
            value = input,
            onValueChange = {
                input = it
                errorRes = null
            },
            label = { Text(stringResource(R.string.instance_url_label)) },
            singleLine = true,
            enabled = !busy,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Done),
            modifier = Modifier.fillMaxWidth()
        )
        errorRes?.let { res ->
            Text(
                text = stringResource(res),
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodyMedium
            )
        }
        Button(
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
            onClick = {
                val normalized = normalizeInstanceUrl(input)
                if (normalized == null) {
                    errorRes = invalidUrl
                } else {
                    busy = true
                    errorRes = null
                    scope.launch {
                        try {
                            val result = probe.check(normalized)
                            if (result.isSuccess) {
                                onConnected(normalized)
                            } else {
                                errorRes = connectFailed
                            }
                        } catch (error: CancellationException) {
                            throw error
                        } catch (error: Exception) {
                            errorRes = connectFailed
                        } finally {
                            busy = false
                        }
                    }
                }
            }
        ) {
            ButtonContent(busy = busy, textRes = R.string.connect)
        }
    }
}
