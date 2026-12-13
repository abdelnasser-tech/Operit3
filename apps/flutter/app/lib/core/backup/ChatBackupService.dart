// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'BackupSchedule.dart';
import 'ChatBackupDirectoryStorage.dart';
import '../host/MountedChatBackupDirectoryStorage.dart';

import '../bridge/ProxyCoreRuntimeBridge.dart';
import '../logging/ClientLogger.dart';
import '../proxy/generated/CoreProxyClients.g.dart';
import '../proxy/generated/CoreProxyModels.g.dart';
import '../runtime/RuntimeBootstrapManager.dart';

/// Copies the database on the configured schedule through the
/// registered persistent directory Host. The schedule defaults to
/// the previous behavior: daily, from midnight, keep ten copies.
class ChatBackupService extends ChangeNotifier {
  /// Creates a process owner; injectable clients and storage keep checks independent of UI.
  ChatBackupService({
    GeneratedCoreProxyClients clients = const GeneratedCoreProxyClients(
      ProxyCoreRuntimeBridge(),
    ),
    PersistentDirectoryStorage? storage,
    DateTime Function()? now,
    Future<ChatBackupSchedule> Function()? loadSchedule,
    Future<void> Function(ChatBackupSchedule schedule)? saveSchedule,
  }) : _clients = clients,
       _storage = storage ?? MountedChatBackupDirectoryStorage(clients),
       _now = now ?? DateTime.now,
       _loadScheduleOverride = loadSchedule,
       _saveScheduleOverride = saveSchedule;

  static final ChatBackupService instance = ChatBackupService();

  /// Declared preference owner file, shared with the other extra
  /// settings screens, so schedule reads never hit the
  /// undeclared-owner error.
  static const String scheduleFileName = 'extra_settings.preferences.json';
  static const String scheduleKey = 'backup_schedule_v1';

  final GeneratedCoreProxyClients _clients;
  final PersistentDirectoryStorage _storage;
  final DateTime Function() _now;
  final Future<ChatBackupSchedule> Function()? _loadScheduleOverride;
  final Future<void> Function(ChatBackupSchedule schedule)?
  _saveScheduleOverride;
  ChatBackupSchedule _schedule = const ChatBackupSchedule();
  bool _scheduleLoaded = false;
  Timer? _scheduleTimer;
  Future<void>? _active;
  bool _selecting = false;
  bool _restoring = false;
  bool needsDirectory = false;
  bool promptDeferred = false;
  bool directorySelectionFailed = false;
  String? error;
  DateTime? lastSuccess;
  PersistentDirectory? _directory;

  /// Exposes the last validated descriptor without throwing during widget rendering.
  PersistentDirectory? get directory => _directory;

  /// Indicates that a scheduled or manual backup check is running.
  bool get backingUp => _active != null;

  /// The live automatic backup schedule. Defaults until [loadSchedule]
  /// completes, matching the previous hardcoded daily behavior.
  ChatBackupSchedule get schedule => _schedule;

  /// When the next automatic backup becomes due, or null when it is
  /// off or no backup folder is configured yet.
  DateTime? get nextScheduledBackup {
    if (!_schedule.enabled || configuredDirectorySafe == null) return null;
    return _schedule.nextDueAt(now: _now(), lastBackupAt: lastSuccess);
  }

  PersistentDirectory? get configuredDirectorySafe {
    try {
      return configuredDirectory;
    } catch (_) {
      return null;
    }
  }

  /// Loads the saved schedule once per process. A store that cannot
  /// be read yet, for example before Core is ready, keeps the
  /// defaults and a later call retries.
  Future<ChatBackupSchedule> loadSchedule() async {
    if (_scheduleLoaded) return _schedule;
    try {
      final loaded =
          await (_loadScheduleOverride?.call() ??
              _clients.preferencesPreferenceStorageManager
                  .getPreference(fileName: scheduleFileName, key: scheduleKey)
                  .then(ChatBackupSchedule.fromJson));
      _schedule = loaded;
      _scheduleLoaded = true;
      notifyListeners();
    } catch (failure, stack) {
      ClientLogger.e(
        'Chat backup schedule load failed',
        tag: 'ChatBackup',
        error: failure,
        stackTrace: stack,
      );
    }
    return _schedule;
  }

  /// Applies a new schedule live, persists it, and re-arms the
  /// in-process timer. Throws when persistence fails so the caller
  /// can report it; the live value stays applied either way.
  Future<void> saveSchedule(ChatBackupSchedule schedule) async {
    _schedule = schedule;
    _scheduleLoaded = true;
    notifyListeners();
    _armScheduleTimer();
    if (_saveScheduleOverride != null) {
      await _saveScheduleOverride(schedule);
    } else {
      await _clients.preferencesPreferenceStorageManager.setPreference(
        fileName: scheduleFileName,
        key: scheduleKey,
        value: schedule.toJson(),
      );
    }
  }

  /// While the app stays open, wake at the next due time and run the
  /// scheduled check. A missed slot also runs on the next app open
  /// when catch-up is on, so closing the app never loses a backup.
  void _armScheduleTimer() {
    _scheduleTimer?.cancel();
    _scheduleTimer = null;
    if (!_schedule.enabled) return;
    final due = _schedule.nextDueAt(now: _now(), lastBackupAt: lastSuccess);
    if (due == null) return;
    var delay = due.difference(_now());
    if (delay.isNegative) delay = Duration.zero;
    // Re-check at least daily so clock and timezone changes heal.
    if (delay > const Duration(days: 1)) delay = const Duration(days: 1);
    _scheduleTimer = Timer(delay, () {
      unawaited(checkAndBackup());
    });
  }

  @override
  void dispose() {
    _scheduleTimer?.cancel();
    super.dispose();
  }

  /// Decodes the machine-local directory record independently of synced preferences.
  PersistentDirectory? get configuredDirectory {
    final value = RuntimeBootstrapManager.instance.config.chatBackupDirectory;
    if (value == null) return null;
    final record = jsonDecode(value) as Map<String, Object?>;
    return PersistentDirectory(
      path: record['path'] as String,
      label: record['label'] as String,
    );
  }

  /// Runs the scheduled backup when it is due. Does nothing when
  /// automatic backup is off or the next slot is still ahead.
  Future<void> checkAndBackup() => _runBackup(manual: false);

  /// Creates a fresh copy even when the selected folder already has today's backup.
  Future<void> backupNow() => _runBackup(manual: true);

  /// Serializes daily checks and preserves explicit requests during an active check.
  Future<void> _runBackup({required bool manual}) {
    if (_selecting || _restoring) return Future<void>.value();
    final current = _active;
    if (current != null) {
      return manual ? current.then((_) => _runBackup(manual: true)) : current;
    }
    final future = Future<void>.microtask(() => _checkAndBackup(manual: manual))
        .whenComplete(() {
          _active = null;
          notifyListeners();
        });
    _active = future;
    notifyListeners();
    return future;
  }

  /// Copies on manual requests or a due scheduled backup, then
  /// updates status, retention, and the next-slot timer.
  Future<void> _checkAndBackup({required bool manual}) async {
    await loadSchedule();
    if (!manual && !_schedule.enabled) {
      // Automatic backup is off: never prompt for a folder and
      // never copy. Manual backup stays available in settings.
      needsDirectory = false;
      _armScheduleTimer();
      notifyListeners();
      return;
    }
    final PersistentDirectory? selected;
    try {
      selected = configuredDirectory;
      if (_directory?.path != selected?.path) lastSuccess = null;
      _directory = selected;
    } catch (failure, stack) {
      _directory = null;
      _report(failure, stack, invalidDirectory: true);
      return;
    }
    if (selected == null) {
      needsDirectory = true;
      notifyListeners();
      return;
    }
    try {
      await _storage.check(selected);
    } catch (failure, stack) {
      _report(failure, stack, invalidDirectory: true);
      return;
    }
    needsDirectory = false;
    promptDeferred = false;
    error = null;
    directorySelectionFailed = false;
    notifyListeners();
    try {
      final now = _now().toLocal();
      final identity = RuntimeBootstrapManager.instance.activeIdentity.id;
      final prefix = 'operit-chats-$identity-';
      final day =
          '${now.year.toString().padLeft(4, '0')}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
      final backups = <({String name, String day, int timestamp})>[];
      final pattern = RegExp(
        '^${RegExp.escape(prefix)}(?:manual-)?(\\d{4}-\\d{2}-\\d{2})-(\\d+)\\.sqlite\$',
      );
      for (final name in await _storage.list(selected)) {
        final match = pattern.firstMatch(name);
        if (match == null) continue;
        backups.add((
          name: name,
          day: match.group(1)!,
          timestamp: int.parse(match.group(2)!),
        ));
      }
      backups.sort((a, b) {
        final dateOrder = a.day.compareTo(b.day);
        if (dateOrder != 0) return dateOrder;
        final timeOrder = a.timestamp.compareTo(b.timestamp);
        return timeOrder != 0 ? timeOrder : a.name.compareTo(b.name);
      });
      // The filename day counts too: a copy named for today satisfies
      // today's slot even if its embedded timestamp is stale.
      final lastExisting = backups.isEmpty
          ? null
          : () {
              final byTimestamp = DateTime.fromMillisecondsSinceEpoch(
                backups.last.timestamp,
              );
              final byDay = DateTime.tryParse(backups.last.day);
              return byDay != null && byDay.isAfter(byTimestamp)
                  ? byDay
                  : byTimestamp;
            }();
      if (manual || _schedule.isDue(now: now, lastBackupAt: lastExisting)) {
        final name = '$prefix$day-${now.millisecondsSinceEpoch}.sqlite';
        final snapshot = await _storage.create(selected, name);
        backups.add((name: name, day: day, timestamp: snapshot.createdAt));
        backups.sort((a, b) => a.timestamp.compareTo(b.timestamp));
      }
      lastSuccess = backups.isEmpty
          ? null
          : DateTime.fromMillisecondsSinceEpoch(backups.last.timestamp);
      for (final old in backups.take(
        _schedule.copiesToDelete(backups.length),
      )) {
        await _storage.remove(selected, old.name);
      }
      _armScheduleTimer();
      notifyListeners();
    } catch (failure, stack) {
      _report(failure, stack, invalidDirectory: false);
      // A revoked grant or removed folder must also reopen the directory page.
      try {
        await _storage.check(selected);
      } catch (failure, stack) {
        _report(failure, stack, invalidDirectory: true);
      }
    }
  }

  /// Lets the Host obtain a new persistent grant, preserving the old record on cancel or error.
  Future<bool> selectDirectory() async {
    if (_selecting || _restoring) return false;
    _selecting = true;
    var validatingDirectory = false;
    try {
      await _active;
      validatingDirectory = true;
      final selected = await _storage.select();
      if (selected == null) return false;
      await _storage.check(selected);
      validatingDirectory = false;
      await RuntimeBootstrapManager.instance.saveChatBackupDirectory(
        jsonEncode({'path': selected.path, 'label': selected.label}),
      );
      _directory = selected;
      needsDirectory = false;
      promptDeferred = false;
      error = null;
      directorySelectionFailed = false;
      lastSuccess = null;
      notifyListeners();
      return true;
    } catch (failure, stack) {
      directorySelectionFailed = validatingDirectory;
      _report(
        failure,
        stack,
        invalidDirectory: directory == null || needsDirectory,
      );
      return false;
    } finally {
      _selecting = false;
    }
  }

  /// Opens a folder for this recovery session without changing the backup destination.
  Future<PersistentDirectory?> selectRestoreDirectory() => _storage.select();

  /// Lists backups in the chosen source by filename without reading their contents.
  Future<List<ChatBackupSnapshot>> listSnapshots(
    PersistentDirectory source,
  ) async {
    await _active;
    final snapshots = <ChatBackupSnapshot>[];
    final pattern = RegExp(r'^operit-chats-.+-(\d+)\.sqlite$');
    for (final name in await _storage.list(source)) {
      final match = pattern.firstMatch(name);
      if (match == null) continue;
      snapshots.add(
        ChatBackupSnapshot(name: name, createdAt: int.parse(match.group(1)!)),
      );
    }
    snapshots.sort((a, b) => b.createdAt.compareTo(a.createdAt));
    return snapshots;
  }

  /// Copies the selected backup back while lifecycle backup checks are paused.
  Future<void> restoreSnapshot(PersistentDirectory source, String name) async {
    if (_selecting || _restoring) {
      throw StateError('Another database backup operation is in progress');
    }
    _restoring = true;
    try {
      await _active;
      await _storage.restore(source, name);
    } finally {
      _restoring = false;
    }
  }

  /// Defers setup for this process only, while keeping the unprotected status visible in settings.
  void deferDirectoryPrompt() {
    promptDeferred = true;
    notifyListeners();
  }

  /// Retains actionable failures while keeping the lifecycle observer free of uncaught errors.
  void _report(
    Object failure,
    StackTrace stack, {
    required bool invalidDirectory,
  }) {
    error = '$failure';
    needsDirectory = invalidDirectory;
    ClientLogger.e(
      'Chat backup failed',
      tag: 'ChatBackup',
      error: failure,
      stackTrace: stack,
    );
    notifyListeners();
  }
}
