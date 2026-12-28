package dev.mojoaar.kilder.data

enum class TagError(val message: String) {
    TOO_MANY_TAGS("At most 8 tags are allowed"),
    TAG_TOO_LONG("Each tag must be at most 24 characters")
}

class TagInputException(val error: TagError) : Exception(error.message)

fun parseTags(raw: String): Result<List<String>> {
    val tags = raw.split(',').map { it.trim() }.filter { it.isNotEmpty() }.distinct()
    if (tags.size > MAX_TAGS) return Result.failure(TagInputException(TagError.TOO_MANY_TAGS))
    if (tags.any { it.length > MAX_TAG_LENGTH }) {
        return Result.failure(TagInputException(TagError.TAG_TOO_LONG))
    }
    return Result.success(tags)
}

private const val MAX_TAGS = 8
private const val MAX_TAG_LENGTH = 24
