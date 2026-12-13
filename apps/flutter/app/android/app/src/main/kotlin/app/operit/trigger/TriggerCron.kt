package app.operit.trigger

import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime

/** Five field cron: minute hour day-of-month month day-of-week. */
object TriggerCron {
    private fun field(source: String, min: Int, max: Int): Set<Int> {
        val out = mutableSetOf<Int>()
        for (part in source.split(",")) {
            val match = Regex("""^(\*|\d+(?:-\d+)?)(?:/(\d+))?$""").matchEntire(part.trim())
                ?: throw IllegalArgumentException("Invalid cron field: $source")
            val step = match.groupValues[2].toIntOrNull() ?: 1
            require(step >= 1) { "Invalid cron step: $source" }
            val range = when {
                match.groupValues[1] == "*" -> min..max
                "-" in match.groupValues[1] -> {
                    val ends = match.groupValues[1].split("-").map { it.toInt() }
                    ends[0]..ends[1]
                }
                else -> {
                    val start = match.groupValues[1].toInt()
                    start..(if (match.groupValues[2].isEmpty()) start else max)
                }
            }
            require(range.first >= min && range.last <= max && range.first <= range.last) {
                "Cron field out of range: $source"
            }
            var value = range.first
            while (value <= range.last) {
                out.add(value)
                value += step
            }
        }
        return out
    }

    fun parse(expression: String): List<Set<Int>> {
        val fields = expression.trim().split(Regex("\\s+"))
        require(fields.size == 5) { "Cron requires five fields: minute hour day month weekday" }
        return fields.mapIndexed { index, value ->
            field(value, listOf(0, 0, 1, 1, 0)[index], listOf(59, 23, 31, 12, 7)[index])
        }
    }

    fun matches(expression: String, atMillis: Long, zone: ZoneId = ZoneId.systemDefault()): Boolean {
        val fields = parse(expression)
        val raw = expression.trim().split(Regex("\\s+"))
        val date = Instant.ofEpochMilli(atMillis).atZone(zone)
        val dom = date.dayOfMonth in fields[2]
        // java.time: Monday 1 to Sunday 7. Cron: Sunday 0 or 7.
        val cronDow = date.dayOfWeek.value % 7
        val dow = cronDow in fields[4] || (cronDow == 0 && 7 in fields[4])
        val day = when {
            raw[2] == "*" -> dow
            raw[4] == "*" -> dom
            else -> dom || dow
        }
        return date.minute in fields[0] && date.hour in fields[1] &&
            date.monthValue in fields[3] && day
    }

    /** Next minute boundary strictly after [afterMillis] matching the expression. */
    fun nextAfter(
        expression: String, afterMillis: Long, zone: ZoneId = ZoneId.systemDefault(),
    ): Long {
        parse(expression)
        var candidate: ZonedDateTime = Instant.ofEpochMilli(afterMillis).atZone(zone)
            .withSecond(0).withNano(0).plusMinutes(1)
        // Four years of minutes bounds impossible dates such as February 30.
        repeat(4 * 366 * 24 * 60) {
            if (matches(expression, candidate.toInstant().toEpochMilli(), zone)) {
                return candidate.toInstant().toEpochMilli()
            }
            candidate = candidate.plusMinutes(1)
        }
        throw IllegalArgumentException("Cron expression never fires: $expression")
    }

    /** Next daily HH:mm strictly after [afterMillis]. */
    fun nextDaily(dailyTime: String, afterMillis: Long, zone: ZoneId = ZoneId.systemDefault()): Long {
        val parts = dailyTime.trim().split(":")
        require(parts.size == 2) { "Daily time must be HH:mm" }
        val hour = parts[0].toInt()
        val minute = parts[1].toInt()
        require(hour in 0..23 && minute in 0..59) { "Daily time out of range" }
        val now = Instant.ofEpochMilli(afterMillis).atZone(zone)
        var candidate = now.withHour(hour).withMinute(minute).withSecond(0).withNano(0)
        if (!candidate.isAfter(now)) candidate = candidate.plusDays(1)
        return candidate.toInstant().toEpochMilli()
    }

    /**
     * Missed occurrences between [fromMillis] exclusive and [nowMillis] inclusive
     * for an interval schedule anchored at [anchorMillis].
     */
    fun missedIntervalCount(anchorMillis: Long, intervalMillis: Long, nowMillis: Long): Long {
        if (intervalMillis <= 0 || nowMillis < anchorMillis) return 0
        return (nowMillis - anchorMillis) / intervalMillis + 1
    }
}
