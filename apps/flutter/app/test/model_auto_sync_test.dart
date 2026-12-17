import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/model/ModelAutoSync.dart';

/// Verifies automatic model sync settings: defaults, JSON round-trip, and
/// clamping of stored values from older or newer builds.
void main() {
  test('defaults sync stale providers on start and open, every 6 hours', () {
    const settings = ModelAutoSyncSettings();
    expect(settings.enabled, isTrue);
    expect(settings.syncOnStart, isTrue);
    expect(settings.syncOnOpen, isTrue);
    expect(settings.intervalHours, 6);
    expect(settings.staleAfterHours, 6);
    // New catalog entries stay hidden after a list is customized.
    expect(settings.showNewModels, isFalse);
  });

  test('settings survive a JSON round-trip', () {
    const settings = ModelAutoSyncSettings(
      enabled: false,
      syncOnStart: false,
      syncOnOpen: true,
      intervalHours: 12,
      staleAfterHours: 3,
      showNewModels: true,
    );
    final restored = ModelAutoSyncSettings.fromJson(settings.toJson());
    expect(restored.enabled, isFalse);
    expect(restored.syncOnStart, isFalse);
    expect(restored.syncOnOpen, isTrue);
    expect(restored.intervalHours, 12);
    expect(restored.staleAfterHours, 3);
    expect(restored.showNewModels, isTrue);
  });

  test('missing or malformed stored settings fall back to defaults', () {
    for (final stored in <Object?>[null, 'junk', 42, <String, Object?>{}]) {
      final settings = ModelAutoSyncSettings.fromJson(stored);
      expect(settings.enabled, isTrue);
      expect(settings.intervalHours, 6);
      expect(settings.staleAfterHours, 6);
    }
  });

  test('stored hour values are clamped to a sane range', () {
    final settings = ModelAutoSyncSettings.fromJson(<String, Object?>{
      'intervalHours': 0,
      'staleAfterHours': 99999,
    });
    expect(settings.intervalHours, 1);
    expect(settings.staleAfterHours, 168);
  });

  test('provider sync status copy keeps error until cleared', () {
    const status = ProviderSyncStatus(lastError: 'boom');
    expect(status.copyWith(syncing: true).lastError, 'boom');
    expect(status.copyWith(clearError: true).lastError, isNull);
  });
}
