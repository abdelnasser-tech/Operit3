import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/l10n/generated/app_localizations.dart';
import 'package:operit2/ui/features/chat/components/MessageCopyPreview.dart';

import 'support/semantic_markdown_fixture.dart';

void main() {
  test(
    'copies semantic inline styles, links and code without losing spaces',
    () async {
      final source = semanticMarkdownFixtures[4]['source'] as String;
      final result = await markdownToPlainTextForCopy(
        source,
        splitMarkdownContent: splitSemanticMarkdownFixture,
      );
      expect(
        result,
        '标题 链接 (https://example.com)\n\n----dart-----\nfinal value = 1;',
      );
    },
  );

  test(
    'copies footnote markers and definitions without losing their association',
    () async {
      final source =
          semanticMarkdownFixtures.singleWhere(
                (fixture) => (fixture['source'] as String).startsWith('正文[^1]'),
              )['source']
              as String;
      final result = await markdownToPlainTextForCopy(
        source,
        splitMarkdownContent: splitSemanticMarkdownFixture,
      );
      expect(result, contains('正文[1]和加粗[note]，重复[1]'));
      expect(result, contains('[1] 第一条脚注与链接 (https://example.com)'));
      expect(result, contains('[note] 第二条注释'));
    },
  );

  test('converts tables through the same Core inline semantics', () async {
    final source = semanticMarkdownFixtures[5]['source'] as String;
    final result = await markdownToPlainTextForCopy(
      source,
      splitMarkdownContent: splitSemanticMarkdownFixture,
    );
    expect(result, '名称\t数量\n苹果\t2');
  });

  testWidgets('copy sheet offers XML source alongside plain text and '
      'Markdown, showing the raw markup when selected', (tester) async {
    const xmlText =
        '<tool name="run"><param name="command">pwd</param></tool>'
        '<tool_result name="run"><content>ok</content></tool_result>';
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('en'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: const Scaffold(
          body: MessageCopyPreviewSheet(
            markdownText: 'Visible text',
            xmlText: xmlText,
          ),
        ),
      ),
    );
    await tester.pump();
    expect(find.text('XML source'), findsOneWidget);
    expect(find.text('Copy XML source'), findsNothing);
    await tester.tap(find.text('XML source'));
    await tester.pump();
    expect(find.text(xmlText), findsOneWidget);
    expect(find.text('Copy XML source'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
