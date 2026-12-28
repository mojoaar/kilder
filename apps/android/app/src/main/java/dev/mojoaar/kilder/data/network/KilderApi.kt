package dev.mojoaar.kilder.data.network

import dev.mojoaar.kilder.data.SessionStore
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.Headers
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

sealed interface SignInResult {
    data class Success(val token: String) : SignInResult
    data object NeedsTwoFactor : SignInResult
    data object EmailNotVerified : SignInResult
    data class InvalidCredentials(val message: String) : SignInResult
}

class ApiException(status: Int, val code: String, message: String) : Exception(message) {
    val status: Int = status
}

class KilderApi(
    origin: String,
    private val sessions: SessionStore,
    baseClient: OkHttpClient = defaultClient()
) {
    private val baseUrl: HttpUrl = origin.trimEnd('/').toHttpUrl()
    private val challengeCookies = mutableListOf<Cookie>()
    private val challengeCookieJar = object : CookieJar {
        override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
            if (url.host != baseUrl.host || !url.encodedPath.startsWith("/api/auth/")) return
            synchronized(challengeCookies) {
                for (cookie in cookies) {
                    challengeCookies.removeAll { it.name == cookie.name && it.domain == cookie.domain && it.path == cookie.path }
                    challengeCookies.add(cookie)
                }
            }
        }

        override fun loadForRequest(url: HttpUrl): List<Cookie> {
            if (url.host != baseUrl.host || !url.encodedPath.startsWith("/api/auth/two-factor/")) {
                return emptyList()
            }
            val now = System.currentTimeMillis()
            return synchronized(challengeCookies) {
                challengeCookies.removeAll { it.expiresAt <= now }
                challengeCookies.filter { it.matches(url) }
            }
        }
    }
    private val client: OkHttpClient = if (baseClient.cookieJar == CookieJar.NO_COOKIES) {
        baseClient.newBuilder().cookieJar(challengeCookieJar).build()
    } else {
        baseClient
    }

    private fun clearChallengeCookies() {
        synchronized(challengeCookies) {
            challengeCookies.clear()
        }
    }

    suspend fun signIn(email: String, password: String): SignInResult {
        clearChallengeCookies()
        val body = buildJsonObject {
            put("email", email)
            put("password", password)
        }.toString()
        val response = execute(jsonRequest("POST", authUrl("sign-in/email"), body))
        return when {
            response.status == 403 -> {
                val (code, message) = parseError(response.body)
                if (code == "BANNED_USER") {
                    SignInResult.InvalidCredentials(message ?: "Forbidden")
                } else {
                    SignInResult.EmailNotVerified
                }
            }
            response.status == 400 || response.status == 401 ->
                SignInResult.InvalidCredentials(parseError(response.body).second ?: "Invalid credentials")
            response.status !in 200..299 -> throw apiError(response)
            else -> {
                val twoFactorRedirect = parseObject(response.body)
                    ?.get("twoFactorRedirect")
                    ?.let { (it as? JsonPrimitive)?.booleanOrNull } == true
                if (twoFactorRedirect) {
                    SignInResult.NeedsTwoFactor
                } else {
                    val token = tokenFrom(response)
                        ?: throw ApiException(response.status, "invalid_response", "Sign-in response did not include a token")
                    sessions.save(token)
                    clearChallengeCookies()
                    SignInResult.Success(token)
                }
            }
        }
    }

    suspend fun verifyTwoFactor(code: String, backupCode: Boolean = false): SignInResult {
        val path = if (backupCode) "two-factor/verify-backup-code" else "two-factor/verify-totp"
        val body = buildJsonObject { put("code", code) }.toString()
        val request = jsonRequest("POST", authUrl(path), body)
        val response = execute(request)
        return when {
            response.status in 200..299 -> {
                val token = tokenFrom(response)
                    ?: throw ApiException(response.status, "invalid_response", "Two-factor response did not include a token")
                sessions.save(token)
                clearChallengeCookies()
                SignInResult.Success(token)
            }
            response.status == 400 || response.status == 401 || response.status == 403 ->
                SignInResult.InvalidCredentials(parseError(response.body).second ?: "Invalid code")
            else -> throw apiError(response)
        }
    }

    suspend fun resendVerification(email: String) {
        val callbackUrl = baseUrl.resolve("/verify-email?verified=1")?.toString()
            ?: error("Invalid callback URL")
        val body = buildJsonObject {
            put("email", email)
            put("callbackURL", callbackUrl)
        }.toString()
        ensureSuccess(execute(jsonRequest("POST", authUrl("send-verification-email"), body)))
    }

    suspend fun signOut() {
        try {
            val token = sessions.get()
            if (token != null) {
                val request = jsonRequest("POST", authUrl("sign-out"), "{}").newBuilder()
                    .header("Authorization", "Bearer $token")
                    .build()
                execute(request)
            }
        } finally {
            sessions.clear()
            clearChallengeCookies()
        }
    }

    suspend fun me(): MeDto {
        val response = execute(apiRequest("GET", apiUrl("me")))
        ensureSuccess(response)
        return KilderJson.decodeFromString<MeDto>(response.body)
    }

    suspend fun items(query: ItemQuery): ItemPageDto {
        val url = baseUrl.resolve(itemsPath(query)) ?: error("Invalid items path")
        val response = execute(apiRequest("GET", url))
        ensureSuccess(response)
        return KilderJson.decodeFromString<ItemPageDto>(response.body)
    }

    suspend fun setItemState(id: String, saved: Boolean? = null, read: Boolean? = null): ItemStateDto {
        val url = baseUrl.newBuilder()
            .addPathSegments("api/v1/items")
            .addPathSegment(id)
            .addPathSegment("state")
            .build()
        val body = buildJsonObject {
            saved?.let { put("saved", it) }
            read?.let { put("read", it) }
        }.toString()
        val response = execute(jsonRequest("PUT", url, body).newBuilder().applyAuth().build())
        ensureSuccess(response)
        return KilderJson.decodeFromString<ItemStateDto>(response.body)
    }

    suspend fun markItemsRead(itemIds: List<String>): Int {
        val url = apiUrl("items/read")
        val body = buildJsonObject {
            putJsonArray("itemIds") { itemIds.forEach { add(JsonPrimitive(it)) } }
        }.toString()
        val response = execute(jsonRequest("POST", url, body).newBuilder().applyAuth().build())
        ensureSuccess(response)
        return KilderJson.decodeFromString<MarkItemsReadResponse>(response.body).count
    }

    suspend fun subscriptions(): List<SubscriptionDto> {
        val response = execute(apiRequest("GET", apiUrl("subscriptions")))
        ensureSuccess(response)
        return KilderJson.decodeFromString<SubscriptionsResponse>(response.body).data
    }

    suspend fun putSubscription(sourceKey: String, tags: List<String>? = null): SubscriptionDto {
        val url = baseUrl.newBuilder()
            .addPathSegments("api/v1/subscriptions")
            .addPathSegment(sourceKey)
            .build()
        val body = buildJsonObject {
            if (tags != null) {
                putJsonArray("tags") { tags.forEach { add(JsonPrimitive(it)) } }
            }
        }.toString()
        val response = execute(jsonRequest("PUT", url, body).newBuilder().applyAuth().build())
        ensureSuccess(response)
        return KilderJson.decodeFromString<SubscriptionDto>(response.body)
    }

    suspend fun deleteSubscription(sourceKey: String) {
        val url = baseUrl.newBuilder()
            .addPathSegments("api/v1/subscriptions")
            .addPathSegment(sourceKey)
            .build()
        ensureSuccess(execute(apiRequest("DELETE", url)))
    }

    suspend fun sources(): List<SourceDto> {
        val response = execute(apiRequest("GET", apiUrl("sources")))
        ensureSuccess(response)
        return KilderJson.decodeFromString<SourcesResponse>(response.body).data
    }

    private fun authUrl(path: String): HttpUrl = baseUrl.resolve("/api/auth/$path") ?: error("Invalid auth URL")

    private fun apiUrl(path: String): HttpUrl = baseUrl.resolve("/api/v1/$path") ?: error("Invalid API URL")

    private fun jsonRequest(method: String, url: HttpUrl, body: String): Request =
        Request.Builder()
            .url(url)
            .method(method, body.toRequestBody(JSON_MEDIA_TYPE))
            .build()

    private fun apiRequest(method: String, url: HttpUrl): Request =
        Request.Builder()
            .url(url)
            .applyAuth()
            .method(method, null)
            .build()

    private fun Request.Builder.applyAuth(): Request.Builder = apply {
        sessions.get()?.let { header("Authorization", "Bearer $it") }
    }

    private suspend fun execute(request: Request): HttpResponse = withContext(Dispatchers.IO) {
        client.newCall(request).execute().use { response ->
            HttpResponse(response.code, response.headers, response.body.string())
        }
    }

    private fun ensureSuccess(response: HttpResponse) {
        if (response.status !in 200..299) throw apiError(response)
    }

    private fun apiError(response: HttpResponse): ApiException {
        val (code, message) = parseError(response.body)
        return ApiException(
            response.status,
            code ?: "http_${response.status}",
            message ?: "Request failed (${response.status})"
        )
    }

    private fun parseError(body: String): Pair<String?, String?> {
        val obj = parseObject(body) ?: return null to null
        val nested = obj["error"] as? JsonObject
        val code = (nested?.get("code") ?: obj["code"])?.let { (it as? JsonPrimitive)?.contentOrNull }
        val message = (nested?.get("message") ?: obj["message"])?.let { (it as? JsonPrimitive)?.contentOrNull }
        return code to message
    }

    private fun parseObject(body: String): JsonObject? = try {
        KilderJson.parseToJsonElement(body).jsonObject
    } catch (error: Exception) {
        null
    }

    private fun tokenFrom(response: HttpResponse): String? {
        response.headers["set-auth-token"]?.takeIf { it.isNotBlank() }?.let { return it }
        val token = parseObject(response.body)?.get("token")
        return (token as? JsonPrimitive)?.contentOrNull?.takeIf { it.isNotBlank() }
    }

    private data class HttpResponse(val status: Int, val headers: Headers, val body: String)

    companion object {
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

        fun defaultClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .callTimeout(30, TimeUnit.SECONDS)
            .build()
    }
}

class InstanceProbe(private val client: OkHttpClient = KilderApi.defaultClient()) {
    suspend fun check(origin: String): Result<String> = withContext(Dispatchers.IO) {
        try {
            val request = Request.Builder()
                .url("${origin.trimEnd('/')}/api/health")
                .get()
                .build()
            client.newCall(request).execute().use { response ->
                val body = response.body.string()
                if (!response.isSuccessful) {
                    return@use Result.failure(
                        ApiException(response.code, "health_failed", "Instance health check failed (${response.code})")
                    )
                }
                val obj = try {
                    KilderJson.parseToJsonElement(body).jsonObject
                } catch (error: Exception) {
                    null
                }
                val status = (obj?.get("status") as? JsonPrimitive)?.contentOrNull
                val version = (obj?.get("version") as? JsonPrimitive)?.contentOrNull
                if (status == "ok" && !version.isNullOrBlank()) {
                    Result.success(version)
                } else {
                    Result.failure(
                        ApiException(response.code, "invalid_response", "Unexpected instance health response")
                    )
                }
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            Result.failure(error)
        }
    }
}
