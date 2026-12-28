package dev.mojoaar.kilder

import dev.mojoaar.kilder.data.ThemeColor
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

class AppIconTest {
    @Test
    fun sixAliasesAreUnique() {
        val aliases = ThemeColor.entries.map(::appIconAlias)
        assertEquals(6, aliases.size)
        assertEquals(6, aliases.toSet().size)
        assertEquals("MainActivityPetrol", appIconAlias(ThemeColor.PETROL))
    }

    @Test
    fun aliasesMatchManifestActivityAliases() {
        val manifestAliases = manifestAliasElements()
        val manifestNames = manifestAliases.map { it.getAttribute("android:name").removePrefix(".") }.toSet()
        val expectedNames = ThemeColor.entries.map(::appIconAlias).toSet()
        assertEquals(expectedNames, manifestNames)
    }

    @Test
    fun onlyPetrolAliasIsEnabledByDefault() {
        val enabledAliases = manifestAliasElements()
            .filter { it.getAttribute("android:enabled") != "false" }
            .map { it.getAttribute("android:name").removePrefix(".") }
        assertEquals(listOf("MainActivityPetrol"), enabledAliases)
        assertTrue(manifestAliasElements().all { it.getAttribute("android:targetActivity") == ".MainActivity" })
    }

    private fun manifestAliasElements(): List<Element> {
        val manifest = listOf(
            File("src/main/AndroidManifest.xml"),
            File("app/src/main/AndroidManifest.xml"),
            File("../app/src/main/AndroidManifest.xml")
        ).firstOrNull { it.isFile } ?: error("AndroidManifest.xml not found from ${File(".").absolutePath}")
        val document = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(manifest)
        val nodes = document.getElementsByTagName("activity-alias")
        return (0 until nodes.length).map { index -> nodes.item(index) as Element }
    }
}
