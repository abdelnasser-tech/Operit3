// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;

/// User settings for automatic provider model sync.
///
/// Every trigger is exposed, nothing syncs on a hidden schedule. Defaults:
/// enabled, sync on app start, sync when models open if stale, every 6 hours
/// while the app runs, stale after 6 hours, new catalog entries stay hidden
/// after a list is customized.
class ModelAutoSyncSettings {
  const ModelAutoSyncSettings({
    this.enabled = true,
    this.syncOnStart = true,
    this.syncOnOpen = true,
    this.intervalHours = 6,
    this.staleAfterHours = 6,
    this.showNewModels = false,
  });

  factory ModelAutoSyncSettings.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    int hours(String key, int fallback) {
      final raw = (json[key] as num?)?.toInt() ?? fallback;
      return raw.clamp(1, 168);
    }

    return ModelAutoSyncSettings(
      enabled: json['enabled'] as bool? ?? true,
      syncOnStart: json['syncOnStart'] as bool? ?? true,
      syncOnOpen: json['syncOnOpen'] as bool? ?? true,
      intervalHours: hours('intervalHours', 6),
      staleAfterHours: hours('staleAfterHours', 6),
      showNewModels: json['showNewModels'] as bool? ?? false,
    );
  }

  final bool enabled;
  final bool syncOnStart;
  final bool syncOnOpen;

  /// Periodic sync interval while the app runs, in hours. 0 is not stored,
  /// the master toggle turns periodic sync off with everything else.
  final int intervalHours;

  /// A provider list older than this counts as stale for on-open sync.
  final int staleAfterHours;

  /// Show new catalog entries in the picker even after the list was
  /// customized. Off keeps the existing rule, new entries stay hidden.
  final bool showNewModels;

  ModelAutoSyncSettings copyWith({
    bool? enabled,
    bool? syncOnStart,
    bool? syncOnOpen,
    int? intervalHours,
    int? staleAfterHours,
    bool? showNewModels,
  }) {
    return ModelAutoSyncSettings(
      enabled: enabled ?? this.enabled,
      syncOnStart: syncOnStart ?? this.syncOnStart,
      syncOnOpen: syncOnOpen ?? this.syncOnOpen,
      intervalHours: intervalHours ?? this.intervalHours,
      staleAfterHours: staleAfterHours ?? this.staleAfterHours,
      showNewModels: showNewModels ?? this.showNewModels,
    );
  }

  Map<String, Object?> toJson() {
    return <String, Object?>{
      'enabled': enabled,
      'syncOnStart': syncOnStart,
      'syncOnOpen': syncOnOpen,
      'intervalHours': intervalHours,
      'staleAfterHours': staleAfterHours,
      'showNewModels': showNewModels,
    };
  }
}

/// Live sync state of one provider, for the provider header and settings.
class ProviderSyncStatus {
  const ProviderSyncStatus({
    this.syncing = false,
    this.notConfigured = false,
    this.lastError,
    this.lastSummary,
  });

  final bool syncing;

  /// No credentials configured, auto sync skips this provider quietly.
  final bool notConfigured;

  /// Last sync error, surfaced with a retry action. Never silent.
  final String? lastError;

  /// Last change summary, for example "+3 added, 1 unavailable, 40 unchanged".
  final String? lastSummary;

  ProviderSyncStatus copyWith({
    bool? syncing,
    bool? notConfigured,
    String? lastError,
    bool clearError = false,
    String? lastSummary,
  }) {
    return ProviderSyncStatus(
      syncing: syncing ?? this.syncing,
      notConfigured: notConfigured ?? this.notConfigured,
      lastError: clearError ? null : (lastError ?? this.lastError),
      lastSummary: lastSummary ?? this.lastSummary,
    );
  }
}

/// Whether a provider exposes a model inventory auto sync can fetch.
/// Mirrors the manual sync rule in ModelSettingsPanel.
bool providerSupportsModelSync(core_proxy.ProviderProfile provider) {
  return provider.providerType != core_proxy.ApiProviderType.localModel &&
      provider.providerType != core_proxy.ApiProviderType.baidu &&
      provider.providerType != core_proxy.ApiProviderType.xunfei;
}

/// Whether a provider has credentials auto sync can use. Codex serves a fixed
/// list behind its login and ToolPkg providers carry their own auth, so both
/// count as configured without an API key.
bool providerHasSyncCredentials(core_proxy.ProviderProfile provider) {
  if (provider.apiKey.trim().isNotEmpty || provider.apiKeyPool.isNotEmpty) {
    return true;
  }
  if (provider.authMethodId != null) {
    return true;
  }
  if (provider.providerTypeId.toLowerCase().startsWith('toolpkg:')) {
    return true;
  }
  return provider.providerTypeId.toUpperCase() == 'OPENAI_CODEX';
}

/// Automatic provider model sync.
///
/// Reuses the same Core sync path as manual Sync all models, one provider at
/// a time with a stagger gap, so a failing or rate limited provider never
/// blocks the others and requests never burst. Failures back off
/// exponentially, a 429 pauses that provider until the next scheduled sync.
/// Settings and per-provider status are observable for the settings UI.
class ModelAutoSyncService {
  ModelAutoSyncService({GeneratedCoreProxyClients? clients})
    : _clients =
          clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  static final ModelAutoSyncService instance = ModelAutoSyncService();

  static const String fileName = 'extra_settings.preferences.json';
  static const String key = 'model_auto_sync_v1';

  /// Gap between provider syncs in one round, so requests stagger.
  static const Duration staggerGap = Duration(seconds: 2);

  final GeneratedCoreProxyClients _clients;

  final ValueNotifier<ModelAutoSyncSettings> settings =
      ValueNotifier<ModelAutoSyncSettings>(const ModelAutoSyncSettings());

  final ValueNotifier<Map<String, ProviderSyncStatus>> statuses =
      ValueNotifier<Map<String, ProviderSyncStatus>>(
        const <String, ProviderSyncStatus>{},
      );

  bool _loaded = false;
  Timer? _periodicTimer;
  bool _roundRunning = false;
  final Map<String, int> _failureCounts = <String, int>{};
  final Map<String, DateTime> _nextAllowedAt = <String, DateTime>{};

  /// Loads settings once, then arms the periodic timer. Call at app start,
  /// then [syncOnAppStart] for the start trigger.
  Future<void> start() async {
    await loadSettings();
    _armPeriodicTimer();
  }

  Future<ModelAutoSyncSettings> loadSettings() async {
    if (_loaded) {
      return settings.value;
    }
    try {
      final stored = await _clients.preferencesPreferenceStorageManager
          .getPreference(fileName: fileName, key: key);
      settings.value = ModelAutoSyncSettings.fromJson(stored);
      _loaded = true;
    } catch (_) {
      // Core not ready yet. Defaults stay live, a later load retries.
    }
    return settings.value;
  }

  Future<void> saveSettings(ModelAutoSyncSettings next) async {
    settings.value = next;
    _loaded = true;
    _armPeriodicTimer();
    await _clients.preferencesPreferenceStorageManager.setPreference(
      fileName: fileName,
      key: key,
      value: next.toJson(),
    );
  }

  void _armPeriodicTimer() {
    _periodicTimer?.cancel();
    _periodicTimer = null;
    final current = settings.value;
    if (!current.enabled) {
      return;
    }
    // Check four times per interval so a provider that becomes due syncs
    // close to its interval without a timer per provider.
    final checkMinutes = (current.intervalHours * 60 / 4).ceil().clamp(5, 360);
    _periodicTimer = Timer.periodic(
      Duration(minutes: checkMinutes),
      (_) => unawaited(_syncDueProviders(periodic: true)),
    );
  }

  /// App start trigger. Syncs providers whose list is stale.
  Future<void> syncOnAppStart() async {
    await loadSettings();
    final current = settings.value;
    if (!current.enabled || !current.syncOnStart) {
      return;
    }
    await _syncDueProviders(periodic: false);
  }

  /// Models-open trigger, for Models and AI settings and the model picker.
  /// Syncs providers whose list is stale, in the background.
  void syncOnModelsOpen() {
    unawaited(() async {
      await loadSettings();
      final current = settings.value;
      if (!current.enabled || !current.syncOnOpen) {
        return;
      }
      await _syncDueProviders(periodic: false);
    }());
  }

  bool _isStale(core_proxy.ProviderProfile provider, DateTime now) {
    final last = provider.lastModelSyncAtMillis;
    if (last <= 0) {
      return true;
    }
    final staleAfter = Duration(hours: settings.value.staleAfterHours);
    return now.difference(DateTime.fromMillisecondsSinceEpoch(last)) >=
        staleAfter;
  }

  bool _isDue(core_proxy.ProviderProfile provider, DateTime now) {
    final last = provider.lastModelSyncAtMillis;
    if (last <= 0) {
      return true;
    }
    final interval = Duration(hours: settings.value.intervalHours);
    return now.difference(DateTime.fromMillisecondsSinceEpoch(last)) >=
        interval;
  }

  Future<void> _syncDueProviders({required bool periodic}) async {
    if (_roundRunning || !settings.value.enabled) {
      return;
    }
    _roundRunning = true;
    try {
      final providers = await _clients.preferencesModelConfigManager
          .getProviderProfiles();
      final now = DateTime.now();
      var first = true;
      for (final provider in providers) {
        if (!providerSupportsModelSync(provider)) {
          continue;
        }
        if (!providerHasSyncCredentials(provider)) {
          _setStatus(
            provider.id,
            (status) => status.copyWith(notConfigured: true),
          );
          continue;
        }
        final due = periodic
            ? _isDue(provider, now)
            : _isStale(provider, now);
        if (!due) {
          continue;
        }
        final nextAllowed = _nextAllowedAt[provider.id];
        if (nextAllowed != null && now.isBefore(nextAllowed)) {
          continue;
        }
        if (!first) {
          await Future<void>.delayed(staggerGap);
        }
        first = false;
        await _syncOne(provider);
      }
    } catch (_) {
      // Provider list itself failed to load, for example Core not ready.
      // The next trigger retries, manual sync still surfaces its own error.
    } finally {
      _roundRunning = false;
    }
  }

  /// Manual retry for one provider, ignoring staleness and backoff.
  Future<void> retryProvider(core_proxy.ProviderProfile provider) async {
    _nextAllowedAt.remove(provider.id);
    await _syncOne(provider);
  }

  Future<void> _syncOne(core_proxy.ProviderProfile provider) async {
    _setStatus(
      provider.id,
      (status) => status.copyWith(syncing: true, notConfigured: false),
    );
    try {
      final result = await _clients.application.syncProviderModelsWithOptions(
        providerId: provider.id,
        showNewModels: settings.value.showNewModels,
      );
      _failureCounts.remove(provider.id);
      _nextAllowedAt.remove(provider.id);
      _setStatus(
        provider.id,
        (status) => status.copyWith(
          syncing: false,
          clearError: true,
          lastSummary:
              '+${result.addedCount} added, ${result.removedCount} unavailable, '
              '${result.unchangedCount} unchanged, ${result.keptCustomCount} custom kept',
        ),
      );
    } catch (error) {
      final message = '$error';
      final failures = (_failureCounts[provider.id] ?? 0) + 1;
      _failureCounts[provider.id] = failures;
      final interval = Duration(hours: settings.value.intervalHours);
      if (message.contains('429')) {
        // Rate limited. No retry storm, wait for the next scheduled sync.
        _nextAllowedAt[provider.id] = DateTime.now().add(interval);
      } else {
        // Exponential backoff from 5 minutes, capped at the sync interval.
        final backoffMinutes = 5 << (failures - 1).clamp(0, 6);
        final backoff = Duration(minutes: backoffMinutes);
        _nextAllowedAt[provider.id] = DateTime.now().add(
          backoff > interval ? interval : backoff,
        );
      }
      _setStatus(
        provider.id,
        (status) => status.copyWith(syncing: false, lastError: message),
      );
    }
  }

  void _setStatus(
    String providerId,
    ProviderSyncStatus Function(ProviderSyncStatus status) update,
  ) {
    final next = Map<String, ProviderSyncStatus>.from(statuses.value);
    next[providerId] = update(next[providerId] ?? const ProviderSyncStatus());
    statuses.value = next;
  }
}
