package app.operit.voice

/**
* Wake phrase matching, ported from Operit 1 AIForegroundService.
*
* Plain mode lowercases and strips whitespace and punctuation from both the
* recognized text and the phrase, then checks containment. Regex mode applies
* the phrase as a regular expression to the raw recognized text. An invalid
* regex never matches.
*/
object WakePhraseMatcher {
private val stripped = Regex("[\\s\\p{Punct}，。！？；：、“”‘’（）()\\[\\]{}<>《》]+")

fun matches(recognized: String, phrase: String, regexEnabled: Boolean): Boolean {
if (regexEnabled) {
if (phrase.isBlank()) return false
return runCatching { Regex(phrase).containsMatchIn(recognized)}
.getOrDefault(false)
}
val target = normalize(phrase)
if (target.isBlank()) return false
return normalize(recognized).contains(target)
}

fun normalize(text: String): String = text.lowercase().replace(stripped, "")

/** Voice keyword attachment match, ported from Operit 1 keyword splitting. */
fun matchesKeywords(text: String, keywordConfig: String): Boolean {
if (text.isBlank() || keywordConfig.isBlank()) return false
val haystack = text.lowercase()
return keywordConfig.split('|', ',')
.map { it.trim().lowercase()}
.filter { it.isNotEmpty()}
.any { haystack.contains(it)}
}
}
