// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart'
    as core_proxy;
import 'package:operit2/l10n/generated/app_localizations.dart';
import 'package:operit2/ui/features/chat/components/ChatMessageActions.dart';
import 'package:operit2/ui/features/chat/components/ChatMessageLocatorPanel.dart';
import 'package:operit2/ui/features/chat/components/FullscreenInputDialog.dart';
import 'package:operit2/ui/features/chat/viewmodel/ChatViewModel.dart';

class _MemoryPinnedStorage implements PinnedMessageStorage {
  final _values = <String, Object?>{};

  @override
  Future<Object?> read(String fileName, String key) async =>
      _values['$fileName:$key'];

  @override
  Future<void> write(String fileName, String key, Object? value) async {
    _values['$fileName:$key'] = value;
  }
}

ChatUiMessage _message(String sender, String text) {
  return core_proxy.ChatMessage(
    pluginExtensions: const {},
    sender: sender,
    parts: <core_proxy.MessagePart>[
      core_proxy.MessagePart(
        partId: 'text',
        sequence: 0,
        kind: core_proxy.MessagePartKind.markdown,
        content: text,
        toolCallId: null,
        toolName: null,
        attributes: const {},
      ),
    ],
    timestamp: 42,
    roleName: sender,
    selectedVariantIndex: 0,
    variantCount: 1,
    provider: 'test',
    modelName: 'test',
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    sentAt: 0,
    outputDurationMs: 0,
    waitDurationMs: 0,
    completedAt: 1,
    displayMode: core_proxy.ChatMessageDisplayMode.normal,
    isFavorite: false,
    references: const [],
    contentStream: null,
  );
}

core_proxy.ChatMessageLocatorPreview _entry(int timestamp) =>
    core_proxy.ChatMessageLocatorPreview(
      messageIndex: timestamp,
      timestamp: timestamp,
      sender: 'ai',
      displayName: 'Assistant',
      previewContent: 'message $timestamp',
      contentLength: 9,
      displayMode: 'NORMAL',
      isFavorite: false,
    );

void main() {
  group('PinnedMessageStore', () {
    test('loads empty, toggles pins, and persists per chat', () async {
      final store = PinnedMessageStore(_MemoryPinnedStorage());
      expect(await store.load('chat-a'), isEmpty);
      expect(await store.togglePin('chat-a', 10, true), {10});
      expect(await store.togglePin('chat-a', 20, true), {10, 20});
      expect(await store.togglePin('chat-a', 10, false), {20});
      expect(await store.load('chat-a'), {20});
      expect(await store.load('chat-b'), isEmpty);
    });

    test('ignores non-list stored values', () async {
      final storage = _MemoryPinnedStorage();
      final store = PinnedMessageStore(storage);
      await storage.write(
        PinnedMessageStore.fileName,
        PinnedMessageStore.keyForChat('chat-a'),
        'not a list',
      );
      expect(await store.load('chat-a'), isEmpty);
    });
  });

  group('formatQuoteForComposer', () {
    test('quotes an AI message as a blockquote with attribution', () {
      final quote = formatQuoteForComposer(
        _message('ai', 'Hello\nworld'),
      );
      expect(quote, '> AI: Hello\n> world\n\n');
    });

    test('keeps at most three lines and marks truncation', () {
      final quote = formatQuoteForComposer(
        _message('user', 'one\ntwo\nthree\nfour\nfive'),
      );
      expect(quote, '> user: one\n> two\n> three\n> ...\n\n');
    });

    test('returns empty for an empty message', () {
      expect(formatQuoteForComposer(_message('ai', '   ')), isEmpty);
    });
  });

  group('firstTimestampOnOrAfterDate', () {
    test('finds the first message on or after the date', () {
      final entries = [
        _entry(DateTime(2026, 12, 1, 10).millisecondsSinceEpoch),
        _entry(DateTime(2026, 12, 5, 10).millisecondsSinceEpoch),
        _entry(DateTime(2026, 12, 9, 10).millisecondsSinceEpoch),
      ];
      expect(
        firstTimestampOnOrAfterDate(entries, DateTime(2026, 12, 5)),
        entries[1].timestamp,
      );
      expect(
        firstTimestampOnOrAfterDate(entries, DateTime(2026, 12, 6)),
        entries[2].timestamp,
      );
      expect(
        firstTimestampOnOrAfterDate(entries, DateTime(2026, 12, 10)),
        isNull,
      );
      expect(firstTimestampOnOrAfterDate(const [], DateTime(2026, 12, 1)),
          isNull);
    });
  });

  testWidgets('fullscreen input edits the composer controller in place', (
    tester,
  ) async {
    final controller = TextEditingController(text: 'draft text');
    addTearDown(controller.dispose);
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('en'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () => showFullscreenInputDialog(context, controller),
              child: const Text('open'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    final field = find.byKey(const ValueKey('fullscreen-input-field'));
    expect(field, findsOneWidget);
    expect(tester.widget<TextField>(field).controller, same(controller));
    await tester.enterText(field, 'a much longer message');
    await tester.pump();
    expect(controller.text, 'a much longer message');
    await tester.tap(find.byKey(const ValueKey('fullscreen-input-done')));
    await tester.pumpAndSettle();
    expect(controller.text, 'a much longer message');
    expect(tester.takeException(), isNull);
  });

  testWidgets('locator panel filters pinned messages and jumps by date', (
    tester,
  ) async {
    final selected = <int>[];
    final savedPins = <String>[];
    final entries = [
      _entry(DateTime(2026, 12, 1, 10).millisecondsSinceEpoch),
      _entry(DateTime(2026, 12, 5, 10).millisecondsSinceEpoch),
      _entry(DateTime(2026, 12, 9, 10).millisecondsSinceEpoch),
    ];
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('zh'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: Center(
            child: SizedBox(
              width: 380,
              height: 560,
              child: ChatMessageLocatorPanel(
                loadEntries: (_) async => entries,
                onToggleFavorite: (_, _) async {},
                onSelected: selected.add,
                onClose: () {},
                pinnedMessageTimestamps: {
                  DateTime(2026, 12, 5, 10).millisecondsSinceEpoch,
                },
                onTogglePin: (timestamp, pinned) async =>
                    savedPins.add('$timestamp:$pinned'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ChoiceChip, '置顶'));
    await tester.pumpAndSettle();
    expect(
      find.byKey(
        ValueKey(
          'message-locator-entry-${DateTime(2026, 12, 5, 10).millisecondsSinceEpoch}',
        ),
      ),
      findsOneWidget,
    );
    expect(
      find.byKey(
        ValueKey(
          'message-locator-entry-${DateTime(2026, 12, 1, 10).millisecondsSinceEpoch}',
        ),
      ),
      findsNothing,
    );
    await tester.tap(
      find.byKey(
        ValueKey(
          'message-locator-pin-${DateTime(2026, 12, 5, 10).millisecondsSinceEpoch}',
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(
      savedPins,
      ['${DateTime(2026, 12, 5, 10).millisecondsSinceEpoch}:false'],
    );
    expect(tester.takeException(), isNull);
  });
}
