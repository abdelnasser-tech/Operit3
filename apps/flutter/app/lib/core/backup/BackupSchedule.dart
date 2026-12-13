// ignore_for_file: file_names

/// Automatic database backup schedule, ported from Operit 1
/// RoomDatabaseBackupScheduler and RoomDatabaseBackupPreferences:
/// an enable switch, a repeat interval, a time of day, and a
/// retention count. Operit 3 previously ran a hardcoded daily check
/// on app open and kept ten copies with no way to change either.
///
/// Defaults preserve that behavior exactly: enabled, every day, from
/// midnight, catch up on open, keep the newest ten.
class ChatBackupSchedule {
  const ChatBackupSchedule({
    this.enabled = true,
    this.intervalDays = 1,
    this.hour = 0,
    this.minute = 0,
    this.retentionCount = 10,
    this.catchUpOnOpen = true,
  });

  /// Master switch for automatic backups. Manual backup always works.
  final bool enabled;

  /// Days between automatic backups, 1 to 365.
  final int intervalDays;

  /// Earliest local time of day an automatic backup may run.
  final int hour;
  final int minute;

  /// Newest copies kept after each backup. Zero keeps every copy.
  final int retentionCount;

  /// Run a missed backup on the next app open, instead of waiting
  /// for the next scheduled day.
  final bool catchUpOnOpen;

  ChatBackupSchedule copyWith({
    bool? enabled,
    int? intervalDays,
    int? hour,
    int? minute,
    int? retentionCount,
    bool? catchUpOnOpen,
  }) {
    return ChatBackupSchedule(
      enabled: enabled ?? this.enabled,
      intervalDays: (intervalDays ?? this.intervalDays).clamp(1, 2147483647),
      hour: (hour ?? this.hour).clamp(0, 23),
      minute: (minute ?? this.minute).clamp(0, 59),
      retentionCount: (retentionCount ?? this.retentionCount).clamp(0, 2147483647),
      catchUpOnOpen: catchUpOnOpen ?? this.catchUpOnOpen,
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'enabled': enabled,
    'intervalDays': intervalDays,
    'hour': hour,
    'minute': minute,
    'retentionCount': retentionCount,
    'catchUpOnOpen': catchUpOnOpen,
  };

  /// Decodes a stored schedule. Missing or invalid fields fall back
  /// to the defaults, so a schedule saved by another build still loads.
  factory ChatBackupSchedule.fromJson(Object? value) {
    if (value is! Map) return const ChatBackupSchedule();
    final json = Map<String, Object?>.from(value);
    int intField(String key, int fallback) {
      final raw = json[key];
      return raw is num ? raw.toInt() : fallback;
    }

    return const ChatBackupSchedule().copyWith(
      enabled: json['enabled'] is bool ? json['enabled'] as bool : null,
      intervalDays: intField('intervalDays', 1),
      hour: intField('hour', 0),
      minute: intField('minute', 0),
      retentionCount: intField('retentionCount', 10),
      catchUpOnOpen: json['catchUpOnOpen'] is bool
          ? json['catchUpOnOpen'] as bool
          : null,
    );
  }

  DateTime _atTime(DateTime day) =>
      DateTime(day.year, day.month, day.day, hour, minute);

  /// The next instant an automatic backup becomes due, given the
  /// newest existing backup. Null when automatic backup is off.
  ///
  /// With catch-up on, a missed slot stays due, so the result can be
  /// in the past. With catch-up off, missed slots are skipped and
  /// the result is the next future slot.
  DateTime? nextDueAt({required DateTime now, DateTime? lastBackupAt}) {
    if (!enabled) return null;
    final localNow = now.toLocal();
    if (lastBackupAt == null) {
      // No copy exists yet, so catch-up means due right now.
      if (catchUpOnOpen) return localNow;
      return _atTime(localNow);
    }
    final last = lastBackupAt.toLocal();
    var slot = _atTime(
      DateTime(last.year, last.month, last.day + intervalDays),
    );
    if (catchUpOnOpen) return slot;
    while (slot.isBefore(localNow) &&
        !(slot.year == localNow.year &&
            slot.month == localNow.month &&
            slot.day == localNow.day)) {
      slot = _atTime(DateTime(slot.year, slot.month, slot.day + intervalDays));
    }
    return slot;
  }

  /// Whether an automatic backup should run at [now].
  bool isDue({required DateTime now, DateTime? lastBackupAt}) {
    if (!enabled) return false;
    final localNow = now.toLocal();
    if (lastBackupAt == null) {
      return catchUpOnOpen || !localNow.isBefore(_atTime(localNow));
    }
    final due = nextDueAt(now: localNow, lastBackupAt: lastBackupAt);
    return due != null && !localNow.isBefore(due);
  }

  /// How many of [total] existing copies retention should delete,
  /// oldest first. Zero retention deletes nothing.
  int copiesToDelete(int total) {
    if (retentionCount == 0) return 0;
    final excess = total - retentionCount;
    return excess > 0 ? excess : 0;
  }

  @override
  bool operator ==(Object other) =>
      other is ChatBackupSchedule &&
      other.enabled == enabled &&
      other.intervalDays == intervalDays &&
      other.hour == hour &&
      other.minute == minute &&
      other.retentionCount == retentionCount &&
      other.catchUpOnOpen == catchUpOnOpen;

  @override
  int get hashCode => Object.hash(
    enabled,
    intervalDays,
    hour,
    minute,
    retentionCount,
    catchUpOnOpen,
  );
}
