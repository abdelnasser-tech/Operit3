// ignore_for_file: file_names

import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/chat/components/ChatMessageActions.dart';
import 'package:operit2/ui/features/settings/extra/ExtraSettingsStore.dart';
import 'package:operit2/ui/features/settings/model/ModelFilter.dart';

/// Reproduces the Dec 9, 2026 crash: opening the in-chat model picker
/// threw an unhandled Zone error, COMMAND_ERROR "Undeclared preference
/// owner: runtime/config/preferences/model_filters.preferences.json",
/// because the model filter file was never declared in Rust Core and
/// ModelFilterStore.load had no error handling. The picker must open
/// with no saved filters instead of crashing, and the same must hold for
/// the extra settings and pinned message stores, which used the same
/// undeclared-file pattern.
void main() {
  group('undeclared preference owner', () {
    test('model filter load returns empty instead of throwing', () async {
      final store = ModelFilterStore(_ThrowingModelFilterStorage());
      final loaded = await store.load('openrouter');
      expect(loaded.saved, isEmpty);
      expect(loaded.active, isNull);
    });

    test('extra settings loads return empty instead of throwing', () async {
      final store = ExtraSettingsStore(_ThrowingExtraSettingsStorage());
      expect(await store.loadTags(), isEmpty);
      expect((await store.loadPersonaCards()).cards, isEmpty);
      expect(await store.loadEmoji(), isEmpty);
    });

    test('pinned message load returns empty instead of throwing', () async {
      final store = PinnedMessageStore(_ThrowingPinnedStorage());
      expect(await store.load('chat-1'), isEmpty);
    });
  });
}

/// Stand-in for Core's generic preference store when the requested file
/// was never declared as a preference owner in Rust: every read fails
/// with the exact COMMAND_ERROR from the Dec 9, 2026 crash report.
class _ThrowingModelFilterStorage implements ModelFilterStorage {
  @override
  Future<Object?> read(String fileName, String key) async {
    throw Exception(
      'COMMAND_ERROR: Undeclared preference owner: '
      'runtime/config/preferences/$fileName',
    );
  }

  @override
  Future<void> write(String fileName, String key, Object? value) async {
    throw UnimplementedError();
  }

  @override
  Future<void> remove(String fileName, String key) async {
    throw UnimplementedError();
  }
}

class _ThrowingExtraSettingsStorage implements ExtraSettingsStorage {
  @override
  Future<Object?> read(String fileName, String key) async {
    throw Exception(
      'COMMAND_ERROR: Undeclared preference owner: '
      'runtime/config/preferences/$fileName',
    );
  }

  @override
  Future<void> write(String fileName, String key, Object? value) async {
    throw UnimplementedError();
  }
}

class _ThrowingPinnedStorage implements PinnedMessageStorage {
  @override
  Future<Object?> read(String fileName, String key) async {
    throw Exception(
      'COMMAND_ERROR: Undeclared preference owner: '
      'runtime/config/preferences/$fileName',
    );
  }

  @override
  Future<void> write(String fileName, String key, Object? value) async {
    throw UnimplementedError();
  }
}
