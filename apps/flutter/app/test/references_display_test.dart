import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart' as core;
import 'package:operit2/ui/features/chat/components/ReferencesDisplay.dart';

void main() {
  group('extractReferencesFromText', () {
    test('extracts markdown links in order', () {
      // AiReference has no value equality, so compare title/url pairs.
      expect(
        extractReferencesFromText(
          'See [Rust](https://www.rust-lang.org) and [Docs](https://doc.rust-lang.org).',
        ).map((reference) => (reference.title, reference.url)).toList(),
        <(String, String)>[
          ('Rust', 'https://www.rust-lang.org'),
          ('Docs', 'https://doc.rust-lang.org'),
        ],
      );
    });

    test('deduplicates by URL and skips images and non-http links', () {
      expect(
        extractReferencesFromText(
          '![Logo](https://example.com/logo.png) [A](https://example.com/a) '
          '[again](https://example.com/a) [local](file:///tmp/x)',
        ).map((reference) => (reference.title, reference.url)).toList(),
        <(String, String)>[('A', 'https://example.com/a')],
      );
    });

    test('extracts explicit reference tags', () {
      final refs = extractReferencesFromText(
        'Sources: <reference text="Rust Book" url="https://doc.rust-lang.org/book/"/> '
        "<reference title='Guide' url='https://example.com/guide'></reference>",
      );
      expect(refs.length, 2);
      expect(refs[0].title, 'Rust Book');
      expect(refs[1].title, 'Guide');
    });

    test('returns empty for plain text', () {
      expect(extractReferencesFromText('plain text, no links'), isEmpty);
    });
  });

  group('referencesForMessage', () {
    test('carried references win over text parsing', () {
      expect(
        referencesForMessage(
          carried: const <core.AiReference>[
            core.AiReference(title: 'Carried', url: 'https://example.com/carried'),
          ],
          text: 'See [Other](https://example.com/other).',
        ).map((reference) => reference.title).toList(),
        <String>['Carried'],
      );
    });

    test('falls back to text parsing when nothing is carried', () {
      expect(
        referencesForMessage(
          carried: const <core.AiReference>[],
          text: 'See [Other](https://example.com/other).',
        ).map((reference) => reference.title).toList(),
        <String>['Other'],
      );
    });
  });

  group('ReferencesDisplay', () {
    testWidgets('shows a chip per reference and opens it on tap',
        (tester) async {
      core.AiReference? tapped;
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ReferencesDisplay(
              references: const <core.AiReference>[
                core.AiReference(title: 'Rust', url: 'https://www.rust-lang.org'),
                core.AiReference(title: 'Docs', url: 'https://doc.rust-lang.org'),
              ],
              onReferenceTap: (reference) => tapped = reference,
            ),
          ),
        ),
      );
      expect(find.text('References:'), findsOneWidget);
      expect(find.text('Rust'), findsOneWidget);
      expect(find.text('Docs'), findsOneWidget);
      await tester.tap(find.text('Docs'));
      expect(tapped?.url, 'https://doc.rust-lang.org');
    });

    testWidgets('renders nothing when there are no references',
        (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: ReferencesDisplay(references: <core.AiReference>[]),
          ),
        ),
      );
      expect(find.text('References:'), findsNothing);
    });
  });
}
