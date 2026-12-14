package app.operit.trigger

import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime

/** Five field cron: minute hour day-of-month month day-of-week. */
object TriggerCron {
    /**
     * Search horizon for [nextAfter]. The rarest valid five-field
     * schedule is February 29, whose longest gap is eight years
     * (2096 to 2104, across the non-leap century year), so eight
     * 366-day years never cuts off a schedule that can fire, while
     * impossible dates such as February 30 still terminate.
     */
    private const val MAX_SEARCH_DAYS = 8L * 366L

    /**
     * Iteration cap for the field-jumping search. Every step jumps
     * at least one minute and usually a whole field (next allowed
     * month, day, hour or minute), so a valid schedule needs at
     * most a few hundred steps even across the eight-year horizon;
     * the cap only stops pathological loops, never a real schedule.
     */
    private const val MAX_SEARCH_STEPS = 100_000

    /** One parsed expression. Parsing happens once per call, never per minute. */
    private data class ParsedCron(
        val minutes: Set<Int>,
        val hours: Set<Int>,
        val daysOfMonth: Set<Int>,
        val months: Set<Int>,
        val daysOfWeek: Set<Int>,
        val dayOfMonthRestricted: Boolean,
        val dayOfWeekRestricted: Boolean,
    )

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
            // Long arithmetic: a step larger than the range (*/100 in
            // the minute field) is valid and must not overflow the
            // loop counter into an endless scan.
            var value = range.first.toLong()
            while (value <= range.last) {
                out.add(value.toInt())
                value += step
            }
        }
        return out
    }

    private fun parseCron(expression: String): ParsedCron {
        val fields = expression.trim().split(Regex("\\s+"))
        require(fields.size == 5) { "Cron requires five fields: minute hour day month weekday" }
        val sets = fields.mapIndexed { index, value ->
            field(value, listOf(0, 0, 1, 1, 0)[index], listOf(59, 23, 31, 12, 7)[index])
        }
        return ParsedCron(
            minutes = sets[0],
            hours = sets[1],
            daysOfMonth = sets[2],
            months = sets[3],
            daysOfWeek = sets[4],
            dayOfMonthRestricted = fields[2] != "*",
            dayOfWeekRestricted = fields[4] != "*",
        )
    }

    fun parse(expression: String): List<Set<Int>> {
        val parsed = parseCron(expression)
        return listOf(
            parsed.minutes, parsed.hours, parsed.daysOfMonth,
            parsed.months, parsed.daysOfWeek,
        )
    }

    private fun dayMatches(parsed: ParsedCron, date: LocalDate): Boolean {
        val dom = date.dayOfMonth in parsed.daysOfMonth
        // java.time: Monday 1 to Sunday 7. Cron: Sunday 0 or 7.
        val cronDow = date.dayOfWeek.value % 7
        val dow = cronDow in parsed.daysOfWeek || (cronDow == 0 && 7 in parsed.daysOfWeek)
        return when {
            !parsed.dayOfMonthRestricted -> dow
            !parsed.dayOfWeekRestricted -> dom
            else -> dom || dow
        }
    }

    /**
     * True when [candidate] is the second pass through a repeated
     * local time at a DST fall-back. Cron fires a repeated local
     * time once, at its first occurrence; the second pass through
     * 01:30 must not fire the same slot again an hour later.
     */
    private fun isSecondOccurrence(candidate: ZonedDateTime): Boolean {
        val offsets = candidate.zone.rules.getValidOffsets(candidate.toLocalDateTime())
        return offsets.size > 1 && candidate.offset != offsets[0]
    }

    private fun matchesParsed(parsed: ParsedCron, candidate: ZonedDateTime): Boolean {
        if (isSecondOccurrence(candidate)) return false
        return candidate.minute in parsed.minutes &&
            candidate.hour in parsed.hours &&
            candidate.monthValue in parsed.months &&
            dayMatches(parsed, candidate.toLocalDate())
    }

    fun matches(expression: String, atMillis: Long, zone: ZoneId = ZoneId.systemDefault()): Boolean {
        return matchesParsed(
            parseCron(expression),
            Instant.ofEpochMilli(atMillis).atZone(zone),
        )
    }

    /**
     * Moves to [target] local time, guaranteeing forward progress.
     * A target inside a DST overlap resolves to its first
     * occurrence, which can already be past when the candidate sits
     * in the second pass; then step one minute instead and let the
     * field checks re-evaluate, which walks out of the repeated
     * hour in at most sixty steps.
     */
    private fun advance(
        candidate: ZonedDateTime,
        target: LocalDateTime,
        zone: ZoneId,
    ): ZonedDateTime {
        val zoned = target.atZone(zone)
        return if (zoned.isAfter(candidate)) zoned else candidate.plusMinutes(1)
    }

    /** Next minute boundary strictly after [afterMillis] matching the expression. */
    fun nextAfter(
        expression: String, afterMillis: Long, zone: ZoneId = ZoneId.systemDefault(),
    ): Long {
        val parsed = parseCron(expression)
        var candidate: ZonedDateTime = Instant.ofEpochMilli(afterMillis).atZone(zone)
            .withSecond(0).withNano(0).plusMinutes(1)
        val deadlineMillis = Math.addExact(afterMillis, MAX_SEARCH_DAYS * 24L * 60L * 60L * 1000L)
        var steps = 0
        while (candidate.toInstant().toEpochMilli() <= deadlineMillis) {
            if (++steps > MAX_SEARCH_STEPS) break
            val local = candidate.toLocalDateTime()
            candidate = when {
                candidate.monthValue !in parsed.months -> {
                    val nextMonth = parsed.months.filter { it > candidate.monthValue }.minOrNull()
                    val target = if (nextMonth != null) {
                        LocalDateTime.of(candidate.year, nextMonth, 1, 0, 0)
                    } else {
                        LocalDateTime.of(
                            candidate.year + 1,
                            parsed.months.minOrNull() ?: candidate.monthValue,
                            1, 0, 0,
                        )
                    }
                    advance(candidate, target, zone)
                }
                !dayMatches(parsed, candidate.toLocalDate()) -> advance(
                    candidate,
                    candidate.toLocalDate().plusDays(1).atStartOfDay(),
                    zone,
                )
                candidate.hour !in parsed.hours -> {
                    val nextHour = parsed.hours.filter { it > candidate.hour }.minOrNull()
                    val target = if (nextHour != null) {
                        local.withHour(nextHour).withMinute(0)
                    } else {
                        candidate.toLocalDate().plusDays(1).atStartOfDay()
                    }
                    advance(candidate, target, zone)
                }
                candidate.minute !in parsed.minutes -> {
                    val nextMinute = parsed.minutes.filter { it > candidate.minute }.minOrNull()
                    val target = if (nextMinute != null) {
                        local.withMinute(nextMinute)
                    } else {
                        local.plusHours(1).withMinute(0)
                    }
                    advance(candidate, target, zone)
                }
                // Repeated local time at fall-back: first occurrence
                // only, so walk past the second pass minute by minute.
                isSecondOccurrence(candidate) -> candidate.plusMinutes(1)
                else -> return candidate.toInstant().toEpochMilli()
            }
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
        // Build from the local date so a repeated fall-back time
        // resolves to its first occurrence; once that has passed,
        // the next fire is tomorrow, not the second pass an hour
        // later. A spring-forward gap time shifts forward past the
        // gap, the usual atZone resolution.
        var candidate = LocalDateTime.of(now.toLocalDate(), LocalTime.of(hour, minute))
            .atZone(zone)
        if (!candidate.isAfter(now)) {
            candidate = LocalDateTime.of(
                now.toLocalDate().plusDays(1), LocalTime.of(hour, minute),
            ).atZone(zone)
        }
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
