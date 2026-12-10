// ignore_for_file: file_names

import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart'
    as core_proxy;
import '../viewmodel/ChatViewModel.dart';

/// The Core preference store behind pinned messages. Kept behind an
/// interface so the store can be tested with an in-memory fake.
abstract class PinnedMessageStorage {
  Future<Object?> read(String fileName, String key);
  Future<void> write(String fileName, String key, Object? value);
}

/// Stores pinned message timestamps through Core's generic preference
/// store, the same store the sidebar layout and saved model filters use.
class CorePinnedMessageStorage implements PinnedMessageStorage {
  CorePinnedMessageStorage(this._clients);

  final GeneratedCoreProxyClients _clients;

  @override
  Future<Object?> read(String fileName, String key) {
    return _clients.preferencesPreferenceStorageManager.getPreference(
      fileName: fileName,
      key: key,
    );
  }

  @override
  Future<void> write(String fileName, String key, Object? value) {
    return _clients.preferencesPreferenceStorageManager.setPreference(
      fileName: fileName,
      key: key,
      value: value,
    );
  }
}

/// Loads and saves pinned messages, one timestamp set per chat.
///
/// Stored in Core's preference store, file
/// `pinned_messages.preferences.json`, one key per chat
/// (`chat:<chatId>`), so pins survive a restart and switching chats.
/// Pins are deliberately separate from favorites: a favorite is a
/// personal bookmark, a pin is a message kept visible at the top of
/// the chat. There is no pin field on the Core ChatMessage model, so
/// the set lives here on the Flutter side instead of in Rust.
class PinnedMessageStore {
  PinnedMessageStore(this._storage);

  /// Builds a store backed by the Core preference store.
  factory PinnedMessageStore.withClients(GeneratedCoreProxyClients clients) {
    return PinnedMessageStore(CorePinnedMessageStorage(clients));
  }

  static const String fileName = 'pinned_messages.preferences.json';

  static String keyForChat(String chatId) => 'chat:$chatId';

  final PinnedMessageStorage _storage;

  /// Loads one chat's pinned timestamps, empty when nothing was pinned.
  ///
  /// A Core error reading the store (for example an undeclared preference
  /// owner on a build without the Rust declaration) must never crash the
  /// chat screen: fall back to no pins instead.
  Future<Set<int>> load(String chatId) async {
    try {
      final stored = await _storage.read(fileName, keyForChat(chatId));
      if (stored is! List) {
        return <int>{};
      }
      return <int>{
        for (final value in stored)
          if (value is num) value.toInt(),
      };
    } catch (_) {
      return <int>{};
    }
  }

  /// Saves one chat's whole pinned set, sorted for a stable file.
  Future<void> save(String chatId, Set<int> timestamps) {
    final sorted = timestamps.toList(growable: false)..sort();
    return _storage.write(fileName, keyForChat(chatId), sorted);
  }

  /// Pins or unpins one message and persists the result.
  Future<Set<int>> togglePin(
    String chatId,
    int timestamp,
    bool pinned,
  ) async {
    final current = await load(chatId);
    final updated = Set<int>.of(current);
    if (pinned) {
      updated.add(timestamp);
    } else {
      updated.remove(timestamp);
    }
    await save(chatId, updated);
    return updated;
  }
}

/// Formats a message as a blockquote to insert into the composer.
///
/// A quote is deliberately different from a reply: a reply links the
/// new message to the old one through the reply-to tag, while a quote
/// copies the quoted text into the input so the user can write under
/// it, edit it, or delete it before sending. At most three lines are
/// kept, so a long message does not flood the composer.
String formatQuoteForComposer(ChatUiMessage message) {
  final text = message.displayText.trim();
  if (text.isEmpty) {
    return '';
  }
  final sender = message.sender == 'ai' ? 'AI' : message.sender;
  final allLines = text
      .split(RegExp(r'\r?\n'))
      .map((line) => line.trim())
      .where((line) => line.isNotEmpty)
      .toList(growable: false);
  final lines = allLines.take(3).toList(growable: false);
  if (lines.isEmpty) {
    return '';
  }
  final buffer = StringBuffer()..writeln('> $sender: ${lines.first}');
  for (final line in lines.skip(1)) {
    buffer.writeln('> $line');
  }
  if (allLines.length > 3) {
    buffer.writeln('> ...');
  }
  buffer.writeln();
  return buffer.toString();
}

/// Finds the first message on or after [date] in locator entries.
///
/// Entries are ordered oldest first, and timestamps are milliseconds
/// since the epoch. Returns null when no message is that recent, so
/// the caller can tell the user instead of jumping nowhere.
int? firstTimestampOnOrAfterDate(
  List<core_proxy.ChatMessageLocatorPreview> entries,
  DateTime date,
) {
  final startOfDay = DateTime(date.year, date.month, date.day);
  final startMs = startOfDay.millisecondsSinceEpoch;
  for (final entry in entries) {
    if (entry.timestamp >= startMs) {
      return entry.timestamp;
    }
  }
  return null;
}
