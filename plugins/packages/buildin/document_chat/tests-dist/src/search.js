"use strict";
/**
 * Keyword chunk search for Document Chat.
 *
 * Honest limits, stated to the user wherever results are shown: this is
 * keyword search over chunked text, not embeddings and not a vector DB.
 * It cannot find paraphrases or synonyms, it ranks by term frequency with
 * a bonus for matches in the section heading and for the exact phrase,
 * and it only searches documents that were ingested. That is the whole
 * retrieval model, and the answer step says so.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.tokenize = tokenize;
exports.scoreChunk = scoreChunk;
exports.searchChunks = searchChunks;
exports.citationFor = citationFor;
function tokenize(text) {
    return text
        .toLowerCase()
        .split(/[^a-z0-9_]+/i)
        .filter((t) => t.length >= 2);
}
function countOccurrences(haystack, needle) {
    if (needle === "")
        return 0;
    let count = 0;
    let from = 0;
    for (;;) {
        const at = haystack.indexOf(needle, from);
        if (at === -1)
            return count;
        count++;
        from = at + needle.length;
    }
}
function makeSnippet(text, terms, maxLen = 320) {
    const lower = text.toLowerCase();
    let first = -1;
    for (const term of terms) {
        const at = lower.indexOf(term);
        if (at !== -1 && (first === -1 || at < first))
            first = at;
    }
    if (first === -1)
        return text.slice(0, maxLen);
    const start = Math.max(0, first - 80);
    const end = Math.min(text.length, first + maxLen - 80);
    const prefix = start > 0 ? "..." : "";
    const suffix = end < text.length ? "..." : "";
    return prefix + text.slice(start, end).replace(/\s+/g, " ").trim() + suffix;
}
/** Score one chunk against the query terms. 0 means no match. */
function scoreChunk(chunk, terms, phrase) {
    const text = chunk.text.toLowerCase();
    const heading = chunk.section.toLowerCase();
    let score = 0;
    for (const term of terms) {
        const inText = countOccurrences(text, term);
        if (inText > 0)
            score += Math.min(inText, 5);
        if (heading.includes(term))
            score += 3;
    }
    if (phrase.length > 3 && text.includes(phrase))
        score += 5;
    if (phrase.length > 3 && heading.includes(phrase))
        score += 3;
    return score;
}
/** Return the best-matching chunks, best first, up to topK. */
function searchChunks(chunks, query, topK) {
    const terms = [...new Set(tokenize(query))];
    if (terms.length === 0)
        return [];
    const phrase = query.toLowerCase().replace(/\s+/g, " ").trim();
    const scored = [];
    for (const chunk of chunks) {
        const score = scoreChunk(chunk, terms, phrase);
        if (score > 0)
            scored.push({ chunk, score, snippet: makeSnippet(chunk.text, terms) });
    }
    scored.sort((a, b) => b.score - a.score || a.chunk.file.localeCompare(b.chunk.file) || a.chunk.charStart - b.chunk.charStart);
    return scored.slice(0, Math.max(1, Math.min(20, Math.floor(topK))));
}
function citationFor(chunk) {
    return `${chunk.file} > ${chunk.section}`;
}
