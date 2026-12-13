import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/bridge/OperitRuntimeBridge.dart';
import 'package:operit2/core/link/CoreLinkCodec.dart';
import 'package:operit2/core/link/CoreLinkProtocol.dart';
import 'package:operit2/core/logging/ClientLogger.dart';
import 'package:operit2/core/proxy/generated/CoreProxyClients.g.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart';
import 'package:operit2/l10n/generated/app_localizations.dart';
import 'package:operit2/ui/features/chat/components/MessageContextMenu.dart';
import 'package:operit2/ui/features/chat/components/style/common/HiddenUserMessagePlaceholder.dart';
import 'package:operit2/ui/features/chat/viewmodel/ChatViewModel.dart';
import 'package:operit2/ui/common/components/RetainedPage.dart';

/// Verifies message editing, selected-revision deletion and generic plugin menu dispatch.
void main() {
  setUpAll(ClientLogger.initialize);

  for (final favorite in [false, true]) {
    testWidgets('toggles favorite $favorite before refreshing', (tester) async {
      final actions = <String>[];
      await _openMenu(
        tester,
        selectedVariantIndex: 0,
        variantCount: 1,
        isFavorite: favorite,
        onToggleFavorite: (timestamp, value) async =>
            actions.add('$timestamp:$value'),
        onRefresh: () async => actions.add('refresh'),
      );
      await tester.tap(
        find.text(favorite ? 'Remove favorite' : 'Favorite message'),
      );
      await tester.pumpAndSettle();
      expect(actions, ['123:${!favorite}', 'refresh']);
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('disables regeneration while the chat is busy', (tester) async {
    final actions = <int>[];
    await _openMenu(
      tester,
      selectedVariantIndex: 0,
      variantCount: 1,
      isChatBusy: true,
      onRegenerateMessage: (timestamp) async => actions.add(timestamp),
    );
    final entry = tester.widget<PopupMenuItem<dynamic>>(
      find
          .ancestor(
            of: find.text('Regenerate'),
            matching: find.byWidgetPredicate(
              (widget) => widget is PopupMenuItem,
            ),
          )
          .first,
    );
    expect(entry.enabled, isFalse);
    await tester.tap(find.text('Regenerate'));
    await tester.pumpAndSettle();
    expect(actions, isEmpty);
    expect(tester.takeException(), isNull);
  });

  testWidgets('regenerates without reloading the live preview', (tester) async {
    final actions = <String>[];
    await _openMenu(
      tester,
      selectedVariantIndex: 0,
      variantCount: 1,
      onRegenerateMessage: (timestamp) async =>
          actions.add('regenerate:$timestamp'),
      onRefresh: () async => actions.add('refresh'),
    );
    await tester.tap(find.text('Regenerate'));
    await tester.pumpAndSettle();
    expect(actions, ['regenerate:123']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('shows a rejected regeneration without an unhandled error', (
    tester,
  ) async {
    var refreshed = false;
    await _openMenu(
      tester,
      selectedVariantIndex: 0,
      variantCount: 1,
      onRegenerateMessage: (_) async => throw StateError('Chat is busy'),
      onRefresh: () async => refreshed = true,
    );
    await tester.tap(find.text('Regenerate'));
    await tester.pumpAndSettle();
    expect(find.text('Bad state: Chat is busy'), findsOneWidget);
    expect(refreshed, isFalse);
    expect(tester.takeException(), isNull);
  });

  test(
    'copy preserves plugin-owned markup without interpreting its business',
    () {
      const text = '<memory>Plugin-owned payload</memory>\nVisible message';
      expect(cleanMessageContent(text), text);
    },
  );

  test(
    'xml copy strips provider meta but preserves tool markup, mirroring '
    'Operit 1 cleanMessageContentForXmlCopy',
    () {
      const content =
          '<meta provider="openai:responses_output_item">payload</meta>'
          '<tool name="run"><param name="command">pwd</param></tool>'
          '<tool_result name="run"><content>ok</content></tool_result>';
      expect(
        cleanMessageContentForXmlCopy(content),
        '<tool name="run"><param name="command">pwd</param></tool>'
        '<tool_result name="run"><content>ok</content></tool_result>',
      );
    },
  );

  test('xml copy strips gemini thought signatures and responses reasoning '
      'but keeps other meta tags', () {
    const content =
        '<meta provider="gemini:thought_signature">sig</meta>'
        'Hello <meta provider="openai:responses_reasoning">secret</meta>'
        '<meta provider="other">keep</meta><metadata>also keep</metadata>';
    expect(
      cleanMessageContentForXmlCopy(content),
      'Hello <meta provider="other">keep</meta><metadata>also keep</metadata>',
    );
  });

  test('xml copy preserves think, status, search, emotion and attachment '
      'markup that plain copy strips', () {
    const content =
        '<think>private reasoning</think>'
        '<status type="working">Running</status>'
        '<search>query</search>'
        '<emotion>happy</emotion>'
        '<attachment id="1" filename="a.txt" type="file">data</attachment>'
        '<tool name="read_file"><param name="path">README.md</param></tool>'
        'Visible text';
    expect(cleanMessageContentForXmlCopy(content), content);
    expect(cleanMessageContent(content), 'Visible text');
  });

  test('xml copy for an AI message keeps markdown, thinking, tool call, '
      'tool result and status in order', () {
    final message = ChatMessage(
      pluginExtensions: const {},
      sender: 'ai',
      parts: <MessagePart>[
        MessagePart(
          partId: 'status',
          sequence: 4,
          kind: MessagePartKind.status,
          content: 'Running',
          toolCallId: null,
          toolName: null,
          attributes: <String, String>{'type': 'working'},
        ),
        MessagePart(
          partId: 'markdown',
          sequence: 0,
          kind: MessagePartKind.markdown,
          content: 'Answer',
          toolCallId: null,
          toolName: null,
          attributes: <String, String>{},
        ),
        MessagePart(
          partId: 'thinking',
          sequence: 1,
          kind: MessagePartKind.thinking,
          content: 'reasoning',
          toolCallId: null,
          toolName: null,
          attributes: <String, String>{},
        ),
        MessagePart(
          partId: 'tool-call',
          sequence: 2,
          kind: MessagePartKind.toolCall,
          content: '',
          toolCallId: 'call1',
          toolName: 'read_file',
          attributes: <String, String>{},
          arguments: ToolCallArguments(
            values: {'path': ToolArgumentValue.string(text: 'README.md')},
          ),
        ),
        MessagePart(
          partId: 'tool-result',
          sequence: 3,
          kind: MessagePartKind.toolResult,
          content: 'file contents',
          toolCallId: 'call1',
          toolName: 'read_file',
          attributes: <String, String>{'status': 'success'},
        ),
      ],
      timestamp: 123,
      roleName: 'assistant',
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
      displayMode: ChatMessageDisplayMode.normal,
      isFavorite: false,
      references: const [],
      contentStream: null,
    );
    expect(
      cleanMessageContentForXmlCopy(message.xmlCopySourceText),
      'Answer'
      '<think>reasoning</think>'
      '<tool name="read_file" call_id="call1">'
      '<param name="path">README.md</param>'
      '</tool>'
      '<tool_result name="read_file" call_id="call1" status="success">'
      'file contents</tool_result>'
      '<status type="working">Running</status>',
    );
  });

  test('xml copy for a user message is just its visible text', () {
    final message = ChatMessage(
      pluginExtensions: const {},
      sender: 'user',
      parts: const <MessagePart>[
        MessagePart(
          partId: 'markdown',
          sequence: 0,
          kind: MessagePartKind.markdown,
          content: 'User text',
          toolCallId: null,
          toolName: null,
          attributes: <String, String>{},
        ),
      ],
      timestamp: 123,
      roleName: 'user',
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
      displayMode: ChatMessageDisplayMode.normal,
      isFavorite: false,
      references: const [],
      contentStream: null,
    );
    expect(
      cleanMessageContentForXmlCopy(message.xmlCopySourceText),
      'User text',
    );
  });

  test('xml copy strips self-closing and unterminated provider meta tags '
      'regardless of quoting, case, or attribute order', () {
    expect(
      cleanMessageContentForXmlCopy(
        'A<meta provider=\'openai:responses_reasoning\' />B',
      ),
      'AB',
    );
    expect(
      cleanMessageContentForXmlCopy(
        'A<META data-x="1" PROVIDER="GEMINI:THOUGHT_SIGNATURE">sig</META>B',
      ),
      'AB',
    );
    expect(
      cleanMessageContentForXmlCopy(
        'Visible <meta provider=openai:responses_output_item>payload',
      ),
      'Visible',
    );
  });

  testWidgets('hidden user menu omits source actions and plugin lookup', (
    tester,
  ) async {
    final bridge = _MessageMenuBridge(withPluginAction: true);
    await _openMenu(
      tester,
      bridge: bridge,
      sender: 'user',
      displayMode: ChatMessageDisplayMode.hiddenPlaceholder,
      selectedVariantIndex: 0,
      variantCount: 1,
    );
    expect(find.text('Copy message'), findsNothing);
    expect(find.text('Edit and resend'), findsNothing);
    expect(find.text('Opaque plugin action'), findsNothing);
    expect(bridge.menuRequests, 0);
    expect(find.byType(AlertDialog), findsNothing);
    for (final action in [
      'Favorite message',
      'Roll back to here',
      'Delete',
      'Message Details',
      'Select messages',
    ]) {
      expect(find.text(action), findsOneWidget);
    }
    expect(tester.takeException(), isNull);
  });

  for (final sender in ['user', 'ai']) {
    testWidgets('native $sender menu preserves its editing action', (
      tester,
    ) async {
      await _openMenu(
        tester,
        sender: sender,
        selectedVariantIndex: 0,
        variantCount: 1,
      );
      expect(find.text('Add to memory queue'), findsNothing);
      expect(
        find.text('Edit memory'),
        sender == 'ai' ? findsOneWidget : findsNothing,
      );
    });
  }

  testWidgets('toggles pin before refreshing', (tester) async {
    final actions = <String>[];
    await _openMenu(
      tester,
      selectedVariantIndex: 0,
      variantCount: 1,
      onTogglePin: (timestamp, pinned) async =>
          actions.add('$timestamp:$pinned'),
      onRefresh: () async => actions.add('refresh'),
    );
    await tester.tap(find.text('Pin message'));
    await tester.pumpAndSettle();
    expect(actions, ['123:true', 'refresh']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('unpins a pinned message before refreshing', (tester) async {
    final actions = <String>[];
    await _openMenu(
      tester,
      selectedVariantIndex: 0,
      variantCount: 1,
      isPinned: true,
      onTogglePin: (timestamp, pinned) async =>
          actions.add('$timestamp:$pinned'),
      onRefresh: () async => actions.add('refresh'),
    );
    await tester.tap(find.text('Unpin message'));
    await tester.pumpAndSettle();
    expect(actions, ['123:false', 'refresh']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('quotes a message into the composer callback', (tester) async {
    final quoted = <ChatMessage>[];
    await _openMenu(
      tester,
      selectedVariantIndex: 0,
      variantCount: 1,
      onQuoteMessage: quoted.add,
    );
    await tester.tap(find.text('Quote message'));
    await tester.pumpAndSettle();
    expect(quoted, hasLength(1));
    expect(quoted.single.timestamp, 123);
    expect(tester.takeException(), isNull);
  });

  testWidgets('pin and quote are disabled without callbacks', (tester) async {
    await _openMenu(tester, selectedVariantIndex: 0, variantCount: 1);
    for (final label in ['Pin message', 'Quote message']) {
      final item = tester.widget<PopupMenuItem<dynamic>>(
        find
            .ancestor(
              of: find.text(label),
              matching: find.byWidgetPredicate(
                (widget) => widget is PopupMenuItem,
              ),
            )
            .first,
      );
      expect(item.enabled, isFalse, reason: label);
    }
    expect(tester.takeException(), isNull);
  });

  for (final selectedVariantIndex in <int>[0, 1, 2]) {
    testWidgets(
      'AI memory edit forwards selected revision $selectedVariantIndex to the message editor',
      (tester) async {
        final selected = <ChatMessage>[];
        await _openMenu(
          tester,
          selectedVariantIndex: selectedVariantIndex,
          variantCount: 3,
          onSelectMessageToEdit: selected.add,
        );
        await tester.tap(find.text('Edit memory'));
        await tester.pumpAndSettle();
        expect(selected, hasLength(1));
        expect(selected.single.timestamp, 123);
        expect(selected.single.sender, 'ai');
        expect(selected.single.selectedVariantIndex, selectedVariantIndex);
        expect(selected.single.pluginExtensions, {
          'arbitrary.plugin': {'opaque': 'unchanged'},
        });
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets(
    'forwards arbitrary registered action and opaque message namespace',
    (tester) async {
      final bridge = _MessageMenuBridge(withPluginAction: true);
      await _openMenu(
        tester,
        bridge: bridge,
        selectedVariantIndex: 2,
        variantCount: 3,
      );
      await tester.tap(find.text('Opaque plugin action'));
      await tester.pumpAndSettle();
      expect(bridge.invocations, hasLength(1));
      final args = bridge.invocations.single;
      expect(args['containerPackageName'], 'arbitrary.plugin');
      expect(args['itemId'], 'opaque_action');
      expect(args['chatId'], 'chat');
      final message = args['message'] as Map;
      expect(message['timestamp'], 123);
      expect(message['selectedVariantIndex'], 2);
      expect(message['pluginExtensions'], {
        'arbitrary.plugin': {'opaque': 'unchanged'},
      });
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'tool package snapshot content keeps thinking, tool call and tool result for an AI message',
    (tester) async {
      final bridge = _MessageMenuBridge(withPluginAction: true);
      await _openMenu(
        tester,
        bridge: bridge,
        selectedVariantIndex: 0,
        variantCount: 1,
        parts: <MessagePart>[
          MessagePart(
            partId: 'markdown',
            sequence: 0,
            kind: MessagePartKind.markdown,
            content: 'Answer',
            toolCallId: null,
            toolName: null,
            attributes: <String, String>{},
          ),
          MessagePart(
            partId: 'thinking',
            sequence: 1,
            kind: MessagePartKind.thinking,
            content: 'reasoning',
            toolCallId: null,
            toolName: null,
            attributes: <String, String>{},
          ),
          MessagePart(
            partId: 'tool-call',
            sequence: 2,
            kind: MessagePartKind.toolCall,
            content: '',
            toolCallId: 'call1',
            toolName: 'read_file',
            attributes: <String, String>{},
            arguments: ToolCallArguments(
              values: {'path': ToolArgumentValue.string(text: 'README.md')},
            ),
          ),
          MessagePart(
            partId: 'tool-result',
            sequence: 3,
            kind: MessagePartKind.toolResult,
            content: 'file contents',
            toolCallId: 'call1',
            toolName: 'read_file',
            attributes: <String, String>{'status': 'success'},
          ),
          MessagePart(
            partId: 'status',
            sequence: 4,
            kind: MessagePartKind.status,
            content: 'Running',
            toolCallId: null,
            toolName: null,
            attributes: <String, String>{'type': 'working'},
          ),
        ],
      );
      await tester.tap(find.text('Opaque plugin action'));
      await tester.pumpAndSettle();
      expect(bridge.invocations, hasLength(1));
      final message = bridge.invocations.single['message'] as Map;
      final content = message['content'] as String;
      expect(content, contains('Answer'));
      expect(content, contains('<think>reasoning</think>'));
      expect(
        content,
        contains(
          '<tool name="read_file" call_id="call1">'
          '<param name="path">README.md</param></tool>',
        ),
      );
      expect(
        content,
        contains(
          '<tool_result name="read_file" call_id="call1" '
          'status="success">file contents</tool_result>',
        ),
      );
      expect(content, contains('<status type="working">Running</status>'));
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'does not offer variant deletion for a reply without alternates',
    (tester) async {
      await _openMenu(tester, selectedVariantIndex: 0, variantCount: 1);

      expect(find.text('Delete current variant'), findsNothing);
      expect(find.text('Delete'), findsOneWidget);
    },
  );

  for (final selectedVariantIndex in <int>[0, 1, 2]) {
    testWidgets(
      'deletes selected revision $selectedVariantIndex before refreshing',
      (tester) async {
        final actions = <String>[];
        await _openMenu(
          tester,
          selectedVariantIndex: selectedVariantIndex,
          variantCount: 3,
          onDeleteMessageVariant: (timestamp, variantIndex) async {
            actions.add('delete:$timestamp:$variantIndex');
          },
          onRefresh: () async {
            actions.add('refresh');
          },
        );

        expect(find.text('Delete current variant'), findsOneWidget);
        await tester.tap(find.text('Delete current variant'));
        await tester.pumpAndSettle();

        expect(actions, <String>[
          'delete:123:$selectedVariantIndex',
          'refresh',
        ]);
        expect(tester.takeException(), isNull);
      },
    );
  }
}

/// Opens the real long-press menu for a message with explicit variant metadata.
Future<void> _openMenu(
  WidgetTester tester, {
  required int selectedVariantIndex,
  required int variantCount,
  String sender = 'ai',
  List<MessagePart> parts = const <MessagePart>[],
  ChatMessageDisplayMode displayMode = ChatMessageDisplayMode.normal,
  bool isFavorite = false,
  bool isPinned = false,
  MessageFavoriteAction? onToggleFavorite,
  MessageFavoriteAction? onTogglePin,
  ValueChanged<ChatMessage>? onQuoteMessage,
  _MessageMenuBridge? bridge,
  MessageVariantAction? onDeleteMessageVariant,
  MessageSelectionAction? onSelectMessageToEdit,
  MessageTimestampAction? onRegenerateMessage,
  bool isChatBusy = false,
  Future<void> Function()? onRefresh,
}) async {
  await tester.binding.setSurfaceSize(const Size(800, 1200));
  addTearDown(() => tester.binding.setSurfaceSize(null));
  final clients = GeneratedCoreProxyClients(bridge ?? _MessageMenuBridge());
  final message = ChatMessage(
    pluginExtensions: const {
      'arbitrary.plugin': {'opaque': 'unchanged'},
    },
    sender: sender,
    parts: parts,
    timestamp: 123,
    roleName: 'assistant',
    selectedVariantIndex: selectedVariantIndex,
    variantCount: variantCount,
    provider: 'test',
    modelName: 'test',
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    sentAt: 0,
    outputDurationMs: 0,
    waitDurationMs: 0,
    completedAt: 1,
    displayMode: displayMode,
    isFavorite: isFavorite,
    references: const [],
    contentStream: null,
  );
  await tester.pumpWidget(
    MaterialApp(
      locale: const Locale('en'),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: Scaffold(
        body: Padding(
          padding: const EdgeInsets.only(left: 80, top: 100),
          child: RetainedPage(
            active: true,
            child: Center(
              child: MessageContextMenu(
                message: message,
                chatId: 'chat',
                messageIndex: 0,
                clients: clients,
                packageManager: clients.application.packageManager(),
                onToggleFavoriteMessage:
                    onToggleFavorite ?? (timestamp, isFavorite) async {},
                isPinned: isPinned,
                onTogglePinMessage: onTogglePin,
                onQuoteMessage: onQuoteMessage,
                onDeleteMessageVariant: onDeleteMessageVariant,
                onSelectMessageToEdit: onSelectMessageToEdit,
                onRegenerateMessage: onRegenerateMessage,
                isChatBusy: isChatBusy,
                onRefresh: onRefresh,
                child: SizedBox(
                  width: 200,
                  height: 60,
                  child: displayMode == ChatMessageDisplayMode.hiddenPlaceholder
                      ? HiddenUserMessagePlaceholder(
                          message: message,
                          textColor: Colors.black,
                          enableDialogs: true,
                        )
                      : const Text('Assistant reply'),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
  final content = find.text(
    displayMode == ChatMessageDisplayMode.hiddenPlaceholder
        ? 'AUTO'
        : 'Assistant reply',
  );
  final anchor = tester.getCenter(content);
  await tester.longPress(content);
  await tester.pumpAndSettle();
  expect(
    find.text(
      sender == 'ai'
          ? 'Regenerate'
          : displayMode == ChatMessageDisplayMode.hiddenPlaceholder
          ? 'Roll back to here'
          : 'Edit and resend',
    ),
    findsOneWidget,
  );
  final menuItems =
      find.byWidgetPredicate((widget) => widget is PopupMenuItem);
  final firstItem = tester.getRect(menuItems.first);
  final lastItem = tester.getRect(menuItems.last);
  if (anchor.dx < 400) {
    expect(firstItem.left, closeTo(anchor.dx, 0.1));
  } else {
    expect(firstItem.right, closeTo(anchor.dx + 1, 0.1));
  }
  // The menu opens 8px below the anchor, unless it would run off the
  // 1200px-tall test surface, in which case Flutter shifts it up to fit.
  // The item rects exclude the menu's 8px top and bottom padding.
  final menuHeight = lastItem.bottom - firstItem.top + 16;
  expect(
    firstItem.top,
    closeTo(math.min(anchor.dy + 8, 1200 - menuHeight), 0.1),
  );
}

/// Supplies an empty extension menu through the actual Core bridge codec.
class _MessageMenuBridge extends OperitRuntimeBridge {
  _MessageMenuBridge({this.withPluginAction = false});
  final bool withPluginAction;
  final invocations = <Map<String, Object?>>[];
  int menuRequests = 0;

  /// Returns only the extension-menu response expected by this fixture.
  @override
  Future<Uint8List> callBytes(CoreCallRequest request) async {
    expect(request.target, 'core/application.packageManager');
    switch (request.methodName) {
      case 'getToolPkgChatMessageMenuItems':
        menuRequests++;
        return encodeCoreLink({'Ok': [
            if (withPluginAction)
              const ToolPkgChatMessageMenuItem(
                containerPackageName: 'arbitrary.plugin',
                itemId: 'opaque_action',
                title: 'Opaque plugin action',
                icon: null,
                order: 1,
                dialog: null,
              ).toJson(),
          ]});
      case 'invokeToolPkgChatMessageMenuItem':
        invocations.add(Map<String, Object?>.from(request.args as Map));
        return encodeCoreLink({'Ok': null});
      default:
        throw StateError(
          'Unexpected host menu operation: ${request.methodName}',
        );
    }
  }

  /// Rejects push operations outside this menu fixture.
  @override
  Future<CorePushSink> push(CorePushRequest request) =>
      throw UnimplementedError();

  /// Rejects snapshot operations outside this menu fixture.
  @override
  Future<CoreEvent> watchSnapshot(CoreWatchRequest request) =>
      throw UnimplementedError();

  /// Rejects stream operations outside this menu fixture.
  @override
  Stream<CoreEvent> watchStream(CoreWatchRequest request) =>
      throw UnimplementedError();
}
