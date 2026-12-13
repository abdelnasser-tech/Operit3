// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../core/proxy/generated/CoreProxyClients.g.dart';
import 'SystemSettings.dart';

/// Persistence for the system settings categories.
///
/// Stored in Core's generic preference store, file
/// extra_settings.preferences.json (already a declared preference
/// owner in Rust PreferenceSpaceMerge), key system_settings_v1, so
/// reads never hit the undeclared-owner crash and no Rust declaration
/// change is needed. The in-memory [current] notifier is the live
/// cache every consumer reads synchronously: browser navigation,
/// notification delivery, the FPS overlay, and the scheduler.
class SystemSettingsStore {
  SystemSettingsStore({GeneratedCoreProxyClients? clients})
    : _clients =
          clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  static final SystemSettingsStore instance = SystemSettingsStore();

  static const String fileName = 'extra_settings.preferences.json';
  static const String key = 'system_settings_v1';

  final GeneratedCoreProxyClients _clients;

  /// Live settings. Defaults until [load] completes.
  static final ValueNotifier<SystemSettings> current =
      ValueNotifier<SystemSettings>(const SystemSettings());

  static bool _loaded = false;
  static Future<SystemSettings>? _loading;

  /// Loads once per process. Safe to call from every consumer.
  Future<SystemSettings> load() {
    if (_loaded) return Future<SystemSettings>.value(current.value);
    return _loading ??= _loadOnce();
  }

  Future<SystemSettings> _loadOnce() async {
    try {
      final stored = await _clients.preferencesPreferenceStorageManager
          .getPreference(fileName: fileName, key: key);
      if (stored != null) {
        current.value = SystemSettings.fromJson(stored);
      }
    } catch (_) {
      // Core not ready yet, for example during early startup or in
      // widget tests without a runtime. Defaults stay live and a
      // later load retries because _loaded stays false.
      _loading = null;
      return current.value;
    }
    _loaded = true;
    return current.value;
  }

  /// Applies [next] live, then writes it through. The live value is
  /// updated first so consumers react in the same frame.
  Future<void> save(SystemSettings next) async {
    current.value = next;
    _loaded = true;
    await _clients.preferencesPreferenceStorageManager.setPreference(
      fileName: fileName,
      key: key,
      value: next.toJson(),
    );
  }

  /// Test seam: replaces the live value without touching storage.
  @visibleForTesting
  static void debugSetCurrent(SystemSettings settings) {
    current.value = settings;
    _loaded = true;
  }
}
