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
/// reads never hit the undeclared-owner crash. Provider network
/// secrets, proxy credentials and structured header values, are
/// split out on save into the encrypted provider_network file, key
/// provider_network_v1, and merged back on load, so they never sit
/// in the plaintext system settings object. The in-memory [current]
/// notifier is the live cache every consumer reads synchronously:
/// browser navigation, notification delivery, the FPS overlay, and
/// the scheduler. Rust reads both files directly for sends.
class SystemSettingsStore {
  SystemSettingsStore({GeneratedCoreProxyClients? clients})
    : _clients =
          clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  static final SystemSettingsStore instance = SystemSettingsStore();

  static const String fileName = 'extra_settings.preferences.json';
  static const String key = 'system_settings_v1';
  static const String providerNetworkFileName =
      'provider_network.preferences.json';
  static const String providerNetworkKey = 'provider_network_v1';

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
      final storedNetwork = await _clients.preferencesPreferenceStorageManager
          .getPreference(
            fileName: providerNetworkFileName,
            key: providerNetworkKey,
          );
      if (stored != null || storedNetwork != null) {
        final merged = <String, Object?>{
          if (stored is Map) ...Map<String, Object?>.from(stored),
          // The encrypted file is the authority for provider network
          // secrets. A providerNetwork object inside system_settings_v1
          // only exists in an imported backup and is ignored here so a
          // stale plaintext copy cannot shadow the encrypted one.
          'providerNetwork': storedNetwork,
        };
        current.value = SystemSettings.fromJson(merged);
        // Persist migrations (e.g. rootScope session -> unlimited) so the
        // stored file matches live settings, not just in-memory state.
        await save(current.value);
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
    // The Rust tool preflight records approved project tools into the
    // stored workspaceDefaults.knownProjectTools between Dart saves.
    // Merge the stored map in so a settings save never wipes approvals
    // and makes the trust prompt repeat.
    try {
      final stored = await _clients.preferencesPreferenceStorageManager
          .getPreference(fileName: fileName, key: key);
      if (stored is Map) {
        final storedDefaults = WorkspaceDefaultsSettings.fromJson(
          stored['workspaceDefaults'],
        );
        if (storedDefaults.knownProjectTools.isNotEmpty) {
          next = next.copyWith(
            workspaceDefaults: next.workspaceDefaults.copyWith(
              knownProjectTools: <String, String>{
                ...next.workspaceDefaults.knownProjectTools,
                ...storedDefaults.knownProjectTools,
              },
            ),
          );
        }
      }
    } catch (_) {
      // Core not ready: save what we have, approvals re-record on use.
    }
    current.value = next;
    _loaded = true;
    await _clients.preferencesPreferenceStorageManager.setPreference(
      fileName: fileName,
      key: key,
      value: next.toStoredJson(),
    );
    await _clients.preferencesPreferenceStorageManager.setPreference(
      fileName: providerNetworkFileName,
      key: providerNetworkKey,
      value: next.providerNetwork.toJson(),
    );
  }

  /// Test seam: replaces the live value without touching storage.
  @visibleForTesting
  static void debugSetCurrent(SystemSettings settings) {
    current.value = settings;
    _loaded = true;
  }
}
