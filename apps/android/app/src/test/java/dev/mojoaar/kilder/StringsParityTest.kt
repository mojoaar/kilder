package dev.mojoaar.kilder

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import javax.xml.parsers.DocumentBuilderFactory

class StringsParityTest {
    private val expectedLocales = listOf("da", "de", "es", "fr", "it", "sv", "nb", "no")
    private val placeholderRegex = Regex("%\\d+\\$[sd]")

    @Test
    fun allLocalesMatchBaseTranslatableKeysAndPlaceholders() {
        val resDir = locateResDir()
        val baseEntries = parseStrings(File(resDir, "values/strings.xml"))
        val translatable = baseEntries.filterValues { it.translatable }
        assertTrue("Expected translatable strings in base values/strings.xml", translatable.isNotEmpty())

        for (locale in expectedLocales) {
            val localeFile = File(resDir, "values-$locale/strings.xml")
            assertTrue("Missing $localeFile", localeFile.isFile)
            val localeEntries = parseStrings(localeFile)
            assertEquals("Key mismatch in values-$locale/strings.xml", translatable.keys, localeEntries.keys)
            for ((key, base) in translatable) {
                val localized = localeEntries.getValue(key)
                assertTrue("Blank string '$key' in values-$locale", localized.text.isNotBlank())
                val expectedPlaceholders = placeholderRegex.findAll(base.text).map { it.value }.toList()
                val actualPlaceholders = placeholderRegex.findAll(localized.text).map { it.value }.toList()
                assertEquals(
                    "Placeholder mismatch for '$key' in values-$locale",
                    expectedPlaceholders,
                    actualPlaceholders
                )
            }
        }
    }

    private fun locateResDir(): File {
        val candidates = listOf(
            File("src/main/res"),
            File("app/src/main/res"),
            File("apps/android/app/src/main/res")
        )
        return candidates.firstOrNull { File(it, "values/strings.xml").isFile }
            ?: error("Could not locate Android res directory from ${File("").absolutePath}")
    }

    private fun parseStrings(file: File): Map<String, StringEntry> {
        val doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file)
        val nodes = doc.getElementsByTagName("string")
        val result = linkedMapOf<String, StringEntry>()
        for (i in 0 until nodes.length) {
            val element = nodes.item(i) as org.w3c.dom.Element
            val name = element.getAttribute("name")
            val translatable = element.getAttribute("translatable") != "false"
            result[name] = StringEntry(text = element.textContent, translatable = translatable)
        }
        return result
    }

    private data class StringEntry(val text: String, val translatable: Boolean)
}
