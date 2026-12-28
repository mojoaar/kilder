package dev.mojoaar.kilder.data.network

import dev.mojoaar.kilder.data.SessionStore
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Before
import org.junit.Test
import java.util.concurrent.TimeUnit

class KilderApiTest {
    private lateinit var server: MockWebServer
    private lateinit var store: MemorySessionStore
    private lateinit var api: KilderApi
    private val json = Json { ignoreUnknownKeys = true }

    private class MemorySessionStore(var token: String? = null) : SessionStore {
        override fun get(): String? = token
        override fun save(token: String) {
            this.token = token
        }
        override fun clear() {
            token = null
        }
    }

    private fun client() = OkHttpClient.Builder()
        .connectTimeout(2, TimeUnit.SECONDS)
        .readTimeout(2, TimeUnit.SECONDS)
        .callTimeout(5, TimeUnit.SECONDS)
        .build()

    private fun origin() = server.url("/").toString().trimEnd('/')

    private fun enqueue(code: Int, body: String, headers: Map<String, String> = emptyMap()) {
        val response = MockResponse().setResponseCode(code).setBody(body)
        for ((name, value) in headers) response.addHeader(name, value)
        server.enqueue(response)
    }

    private fun takeRequest(): RecordedRequest = server.takeRequest(2, TimeUnit.SECONDS)
        ?: error("no request received")

    private fun bodyJson(req: RecordedRequest) = json.parseToJsonElement(req.body.readUtf8()).jsonObject

    private fun assertApiException(expectedStatus: Int, block: suspend () -> Unit): ApiException {
        try {
            runBlocking { block() }
        } catch (error: ApiException) {
            assertEquals(expectedStatus, error.status)
            return error
        }
        fail("Expected ApiException with status $expectedStatus")
        throw AssertionError("unreachable")
    }

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        store = MemorySessionStore()
        api = KilderApi(origin(), store, client())
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun probeCheckReturnsVersionOnOk() = runBlocking {
        enqueue(200, """{"status":"ok","version":"1.12.0"}""")
        val result = InstanceProbe(client()).check(origin())
        assertEquals("1.12.0", result.getOrThrow())
        val req = takeRequest()
        assertEquals("GET", req.method)
        assertEquals("/api/health", req.path)
    }

    @Test
    fun probeCheckFailsOn503() = runBlocking {
        enqueue(503, """{"status":"error","version":"1.12.0"}""")
        val result = InstanceProbe(client()).check(origin())
        assertTrue(result.isFailure)
        val error = result.exceptionOrNull()
        assertTrue(error is ApiException)
        assertEquals(503, (error as ApiException).status)
    }

    @Test
    fun probeCheckFailsOnNetworkError() = runBlocking {
        val dead = MockWebServer()
        dead.start()
        val deadOrigin = dead.url("/").toString().trimEnd('/')
        dead.shutdown()
        val result = InstanceProbe(client()).check(deadOrigin)
        assertTrue(result.isFailure)
    }

    @Test
    fun signInPostsJsonWithoutOriginAndSavesToken() = runBlocking {
        enqueue(200, """{"user":{"email":"a@example.test"}}""", mapOf("set-auth-token" to "tok_123"))
        val result = api.signIn("a@example.test", "password123")
        assertEquals(SignInResult.Success("tok_123"), result)
        assertEquals("tok_123", store.token)

        val req = takeRequest()
        assertEquals("POST", req.method)
        assertEquals("/api/auth/sign-in/email", req.path)
        assertNull(req.getHeader("Origin"))
        assertNull(req.getHeader("Cookie"))
        assertTrue(req.getHeader("Content-Type")!!.startsWith("application/json"))
        val body = bodyJson(req)
        assertEquals("a@example.test", body["email"]!!.jsonPrimitive.content)
        assertEquals("password123", body["password"]!!.jsonPrimitive.content)
    }

    @Test
    fun signInTwoFactorRetainsChallengeCookieAndVerifiesTotp() = runBlocking {
        enqueue(
            200,
            """{"twoFactorRedirect":true}""",
            mapOf("Set-Cookie" to "better-auth.two_factor=challenge123; Path=/; HttpOnly; Max-Age=600")
        )
        assertEquals(SignInResult.NeedsTwoFactor, api.signIn("a@example.test", "password123"))
        assertNull(store.token)
        assertEquals("/api/auth/sign-in/email", takeRequest().path)

        enqueue(200, """{"token":"tok_2fa"}""", mapOf("set-auth-token" to "tok_2fa"))
        val result = api.verifyTwoFactor("123456")
        assertEquals(SignInResult.Success("tok_2fa"), result)
        assertEquals("tok_2fa", store.token)

        val verify = takeRequest()
        assertEquals("POST", verify.method)
        assertEquals("/api/auth/two-factor/verify-totp", verify.path)
        assertNull(verify.getHeader("Origin"))
        assertEquals("better-auth.two_factor=challenge123", verify.getHeader("Cookie"))
        assertEquals("123456", bodyJson(verify)["code"]!!.jsonPrimitive.content)
    }

    @Test
    fun verifyTwoFactorBackupCodeUsesBackupEndpoint() = runBlocking {
        enqueue(
            200,
            """{"twoFactorRedirect":true}""",
            mapOf("Set-Cookie" to "better-auth.two_factor=challenge123; Path=/; HttpOnly")
        )
        assertEquals(SignInResult.NeedsTwoFactor, api.signIn("a@example.test", "password123"))
        takeRequest()

        enqueue(200, """{"token":"tok_backup"}""", mapOf("set-auth-token" to "tok_backup"))
        val result = api.verifyTwoFactor("backup-code", backupCode = true)
        assertEquals(SignInResult.Success("tok_backup"), result)
        assertEquals("tok_backup", store.token)

        val verify = takeRequest()
        assertEquals("/api/auth/two-factor/verify-backup-code", verify.path)
        assertEquals("backup-code", bodyJson(verify)["code"]!!.jsonPrimitive.content)
        assertEquals("better-auth.two_factor=challenge123", verify.getHeader("Cookie"))
    }

    @Test
    fun signIn403MapsToEmailNotVerified() = runBlocking {
        enqueue(403, """{"code":"EMAIL_NOT_VERIFIED","message":"Email not verified"}""")
        val result = api.signIn("a@example.test", "password123")
        assertEquals(SignInResult.EmailNotVerified, result)
        assertNull(store.token)
    }

    @Test
    fun signIn403BannedUserShowsServerMessageInsteadOfEmailVerification() = runBlocking {
        enqueue(
            403,
            """{"code":"BANNED_USER","message":"You have been banned from this application."}"""
        )
        assertEquals(
            SignInResult.InvalidCredentials("You have been banned from this application."),
            api.signIn("a@example.test", "password123")
        )
        assertNull(store.token)
    }

    @Test
    fun signIn401And400MapToInvalidCredentialsWithServerMessage() = runBlocking {
        enqueue(401, """{"code":"INVALID_EMAIL_OR_PASSWORD","message":"Invalid email or password"}""")
        assertEquals(
            SignInResult.InvalidCredentials("Invalid email or password"),
            api.signIn("a@example.test", "wrongpassword")
        )
        takeRequest()

        enqueue(400, """{"message":"Invalid input"}""")
        assertEquals(
            SignInResult.InvalidCredentials("Invalid input"),
            api.signIn("a@example.test", "wrongpassword")
        )
        assertNull(store.token)
    }

    @Test
    fun verifyTwoFactor401MapsToInvalidCredentials() = runBlocking {
        enqueue(
            200,
            """{"twoFactorRedirect":true}""",
            mapOf("Set-Cookie" to "better-auth.two_factor=challenge123; Path=/; HttpOnly")
        )
        api.signIn("a@example.test", "password123")
        takeRequest()

        enqueue(401, """{"message":"Invalid code"}""")
        assertEquals(SignInResult.InvalidCredentials("Invalid code"), api.verifyTwoFactor("000000"))
        assertNull(store.token)
    }

    @Test
    fun itemsBuildsAllQueryParamsWithBearerToken() = runBlocking {
        store.token = "session-token"
        enqueue(
            200,
            """
            {
              "data": [{
                "id": "item-1",
                "sourceId": "source-1",
                "sourceKey": "dr",
                "sourceName": "DR",
                "title": "Climate news",
                "url": "https://dr.dk/story",
                "section": "Nyheder",
                "publishedAt": "2026-12-28T10:00:00Z",
                "teaser": "Short teaser",
                "imageUrl": "https://kilder.example.com/api/media/abc.webp",
                "firstSeenAt": "2026-12-28T10:05:00Z",
                "displayMode": "teaser",
                "tags": ["climate"],
                "saved": true,
                "read": false
              }],
              "page": { "nextCursor": "cursor-2", "hasMore": true, "total": 42 }
            }
            """.trimIndent()
        )
        val page = api.items(
            ItemQuery(
                q = "climate",
                source = "dr",
                tag = "news",
                saved = true,
                unread = false,
                cursor = "cursor-1",
                limit = 50
            )
        )
        val req = takeRequest()
        assertEquals("GET", req.method)
        val url = req.requestUrl!!
        assertEquals("/api/v1/items", url.encodedPath)
        assertEquals("climate", url.queryParameter("q"))
        assertEquals("dr", url.queryParameter("source"))
        assertEquals("news", url.queryParameter("tag"))
        assertEquals("true", url.queryParameter("saved"))
        assertEquals("false", url.queryParameter("unread"))
        assertEquals("cursor-1", url.queryParameter("cursor"))
        assertEquals("50", url.queryParameter("limit"))
        assertEquals("Bearer session-token", req.getHeader("Authorization"))

        assertEquals("item-1", page.data.single().id)
        assertEquals("teaser", page.data[0].displayMode)
        assertEquals(listOf("climate"), page.data[0].tags)
        assertTrue(page.data[0].saved)
        assertFalse(page.data[0].read)
        assertEquals("cursor-2", page.page.nextCursor)
        assertTrue(page.page.hasMore)
        assertEquals(42, page.page.total)
    }

    @Test
    fun itemsDefaultQueryUsesLimit30AndOmitsOtherParams() = runBlocking {
        store.token = "session-token"
        enqueue(200, """{"data":[],"page":{"nextCursor":null,"hasMore":false,"total":0}}""")
        val page = api.items(ItemQuery())
        val req = takeRequest()
        val url = req.requestUrl!!
        assertEquals("/api/v1/items", url.encodedPath)
        assertEquals("30", url.queryParameter("limit"))
        assertEquals(setOf("limit"), url.queryParameterNames)
        assertNull(page.page.nextCursor)
        assertFalse(page.page.hasMore)
        assertTrue(page.data.isEmpty())
    }

    @Test
    fun itemStatePutAndParse() = runBlocking {
        store.token = "session-token"
        enqueue(200, """{"itemId":"item-1","saved":true,"read":false}""")
        val state = api.setItemState("item-1", saved = true, read = false)
        val req = takeRequest()
        assertEquals("PUT", req.method)
        assertEquals("/api/v1/items/item-1/state", req.path)
        assertEquals("Bearer session-token", req.getHeader("Authorization"))
        val body = bodyJson(req)
        assertEquals(true, body["saved"]!!.jsonPrimitive.boolean)
        assertEquals(false, body["read"]!!.jsonPrimitive.boolean)
        assertEquals(ItemStateDto("item-1", saved = true, read = false), state)
    }

    @Test
    fun itemStateOmitsNullFields() = runBlocking {
        store.token = "session-token"
        enqueue(200, """{"itemId":"item-1","saved":true,"read":false}""")
        api.setItemState("item-1", saved = true)
        val body = bodyJson(takeRequest())
        assertEquals(setOf("saved"), body.keys)
    }

    @Test
    fun putSubscriptionAndDeleteSubscription() = runBlocking {
        store.token = "session-token"
        enqueue(200, """{"sourceKey":"dr","displayMode":"teaser","tags":["climate"]}""")
        val sub = api.putSubscription("dr", listOf("climate"))
        val put = takeRequest()
        assertEquals("PUT", put.method)
        assertEquals("/api/v1/subscriptions/dr", put.path)
        assertEquals("Bearer session-token", put.getHeader("Authorization"))
        assertEquals("""{"tags":["climate"]}""", put.body.readUtf8())
        assertEquals("dr", sub.sourceKey)
        assertEquals("teaser", sub.displayMode)
        assertEquals(listOf("climate"), sub.tags)

        enqueue(200, """{"sourceKey":"dr","displayMode":"headline","tags":[]}""")
        api.putSubscription("dr")
        assertEquals("""{}""", takeRequest().body.readUtf8())

        enqueue(204, "")
        api.deleteSubscription("dr")
        val delete = takeRequest()
        assertEquals("DELETE", delete.method)
        assertEquals("/api/v1/subscriptions/dr", delete.path)
        assertEquals("Bearer session-token", delete.getHeader("Authorization"))
    }

    @Test
    fun sourcesSubscriptionsAndMeParseResponses() = runBlocking {
        store.token = "session-token"
        enqueue(
            200,
            """{"data":[{"key":"dr","name":"DR","url":"https://dr.dk","enabled":true,"stale":false}]}"""
        )
        val sources = api.sources()
        val sourcesReq = takeRequest()
        assertEquals("GET", sourcesReq.method)
        assertEquals("/api/v1/sources", sourcesReq.path)
        assertEquals("Bearer session-token", sourcesReq.getHeader("Authorization"))
        assertEquals(SourceDto("dr", "DR", "https://dr.dk", enabled = true, stale = false), sources.single())

        enqueue(
            200,
            """{"data":[{"sourceKey":"dr","sourceName":"DR","displayMode":"headline","tags":["news"],"createdAt":"2026-12-28T10:00:00Z"}]}"""
        )
        val subscriptions = api.subscriptions()
        val subsReq = takeRequest()
        assertEquals("GET", subsReq.method)
        assertEquals("/api/v1/subscriptions", subsReq.path)
        assertEquals("Bearer session-token", subsReq.getHeader("Authorization"))
        assertEquals("DR", subscriptions.single().sourceName)
        assertEquals("2026-12-28T10:00:00Z", subscriptions.single().createdAt)

        enqueue(
            200,
            """{"id":"user-1","name":"Test User","email":"a@example.test","role":"user","locale":"en"}"""
        )
        val me = api.me()
        val meReq = takeRequest()
        assertEquals("GET", meReq.method)
        assertEquals("/api/v1/me", meReq.path)
        assertEquals("Bearer session-token", meReq.getHeader("Authorization"))
        assertEquals(MeDto("user-1", "Test User", "a@example.test", "user", "en"), me)
    }

    @Test
    fun non2xxThrowsApiExceptionWithServerError() = runBlocking {
        store.token = "session-token"
        enqueue(500, """{"error":{"code":"internal_error","message":"Internal server error"}}""")
        val error = assertApiException(500) { api.me() }
        assertEquals("internal_error", error.code)
        assertEquals("Internal server error", error.message)

        enqueue(404, """{"error":{"code":"not_found","message":"Item not found"}}""")
        val stateError = assertApiException(404) { api.setItemState("missing", saved = true) }
        assertEquals("not_found", stateError.code)
    }

    @Test
    fun signOutPostsBearerAndClearsTokenEvenOn500() = runBlocking {
        store.token = "tok_signout"
        enqueue(500, """{"message":"boom"}""")
        api.signOut()
        val req = takeRequest()
        assertEquals("POST", req.method)
        assertEquals("/api/auth/sign-out", req.path)
        assertEquals("Bearer tok_signout", req.getHeader("Authorization"))
        assertNull(store.token)
    }

    @Test
    fun resendVerificationPostsEmailAndCallbackUrl() = runBlocking {
        enqueue(200, """{"status":true}""")
        api.resendVerification("a@example.test")
        val req = takeRequest()
        assertEquals("POST", req.method)
        assertEquals("/api/auth/send-verification-email", req.path)
        assertNull(req.getHeader("Origin"))
        val body = bodyJson(req)
        assertEquals("a@example.test", body["email"]!!.jsonPrimitive.content)
        assertEquals("${origin()}/verify-email?verified=1", body["callbackURL"]!!.jsonPrimitive.content)
    }

    @Test
    fun resendVerificationNormalizesTrailingSlashInCallbackUrl() = runBlocking {
        val slashApi = KilderApi("${origin()}/", store, client())
        enqueue(200, """{"status":true}""")
        slashApi.resendVerification("a@example.test")
        val req = takeRequest()
        val body = bodyJson(req)
        assertEquals("${origin()}/verify-email?verified=1", body["callbackURL"]!!.jsonPrimitive.content)
    }

    @Test
    fun itemsPathEncodesSpecialCharacters() {
        val path = itemsPath(ItemQuery(q = "a b&c", tag = "x/y"))
        assertNotNull(path)
        assertTrue(path.startsWith("/api/v1/items?"))
        assertTrue(path.contains("q=a+b%26c") || path.contains("q=a%20b%26c"))
        assertTrue(path.contains("tag=x%2Fy"))
        assertTrue(path.contains("limit=30"))
    }
}
