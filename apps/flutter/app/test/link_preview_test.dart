import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:operit2/ui/features/chat/components/LinkPreview.dart';

class _FakeClient extends http.BaseClient {
  _FakeClient({
    required this.handler,
  });

  final Future<http.StreamedResponse> Function(http.BaseRequest request) handler;
  int requests = 0;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) {
    requests++;
    return handler(request);
  }
}

http.StreamedResponse _htmlResponse(String body, {int statusCode = 200}) {
  final bytes = utf8.encode(body);
  return http.StreamedResponse(
    Stream<List<int>>.value(bytes),
    statusCode,
    contentLength: bytes.length,
    headers: {'content-type': 'text/html; charset=utf-8'},
  );
}

void main() {
  group('extractPreviewUrls', () {
    test('finds bare URLs and trims sentence punctuation', () {
      expect(
        extractPreviewUrls(
          'Read https://example.com/guide, and http://docs.example.org/x.',
        ).map((uri) => uri.toString()).toList(),
        <String>['https://example.com/guide', 'http://docs.example.org/x'],
      );
    });

    test('ignores markdown links, which already render inline', () {
      expect(
        extractPreviewUrls('See [the guide](https://example.com/guide).'),
        isEmpty,
      );
    });

    test('ignores image and video URLs', () {
      expect(
        extractPreviewUrls(
          'Photo https://example.com/cat.png and clip https://example.com/v.mp4',
        ),
        isEmpty,
      );
    });

    test('ignores URLs hidden in markup attributes', () {
      expect(
        extractPreviewUrls(
          '<search><source url="https://example.com/hidden" /></search> done.',
        ),
        isEmpty,
      );
    });

    test('deduplicates and keeps up to twenty URLs', () {
      expect(
        extractPreviewUrls(
          'https://a.example/1 https://a.example/1 https://b.example/2 https://c.example/3',
        ).map((uri) => uri.host).toList(),
        <String>['a.example', 'b.example', 'c.example'],
      );
    });
  });

  group('LinkPreviewService.isFetchableUri', () {
    test('rejects private, loopback, and link-local addresses', () {
      for (final raw in <String>[
        'http://localhost/x',
        'http://127.0.0.1/x',
        'http://10.0.0.5/x',
        'http://192.168.1.1/x',
        'http://172.16.0.9/x',
        'http://169.254.1.2/x',
        'http://[::1]/x',
        'http://[fc00::1]/x',
        'http://app.local/x',
        'ftp://example.com/x',
      ]) {
        expect(LinkPreviewService.isFetchableUri(Uri.parse(raw)), isFalse, reason: raw);
      }
    });

    test('accepts public hosts', () {
      expect(
        LinkPreviewService.isFetchableUri(Uri.parse('https://example.com/x')),
        isTrue,
      );
    });
  });

  group('parseLinkPreviewMetadata', () {
    test('prefers Open Graph tags and resolves relative favicon', () {
      final metadata = parseLinkPreviewMetadata(
        Uri.parse('https://example.com/docs/page'),
        '''
<html><head>
<title>Fallback Title</title>
<meta property="og:title" content="OG Title &amp; More">
<meta property="og:description" content="A description.">
<meta property="og:site_name" content="Example">
<link rel="icon" href="/icons/favicon.png">
</head><body></body></html>
''',
      );
      expect(metadata.title, 'OG Title & More');
      expect(metadata.description, 'A description.');
      expect(metadata.siteName, 'Example');
      expect(metadata.faviconUrl.toString(), 'https://example.com/icons/favicon.png');
      expect(metadata.displayTitle, 'OG Title & More');
    });

    test('falls back to title tag and host favicon', () {
      final metadata = parseLinkPreviewMetadata(
        Uri.parse('https://example.com/page'),
        '<html><head><title>  Plain&nbsp;Title </title></head></html>',
      );
      expect(metadata.title, 'Plain Title');
      expect(metadata.description, isNull);
      expect(metadata.faviconUrl.toString(), 'https://example.com/favicon.ico');
      expect(metadata.displayTitle, 'Plain Title');
    });

    test('falls back to the host when there is no title', () {
      final metadata = parseLinkPreviewMetadata(
        Uri.parse('https://example.com/page'),
        '<html><head></head></html>',
      );
      expect(metadata.displayTitle, 'example.com');
    });
  });

  group('LinkPreviewService.fetch', () {
    test('fetches once and serves the second call from cache', () async {
      final client = _FakeClient(
        handler: (_) async => _htmlResponse(
          '<html><head><title>Cached</title></head></html>',
        ),
      );
      final service = LinkPreviewService(client: client);
      final uri = Uri.parse('https://example.com/cached');
      final first = await service.fetch(uri);
      final second = await service.fetch(uri);
      expect(first?.title, 'Cached');
      expect(second?.title, 'Cached');
      expect(client.requests, 1);
    });

    test('returns null on HTTP errors without throwing', () async {
      final client = _FakeClient(
        handler: (_) async => _htmlResponse('nope', statusCode: 404),
      );
      final service = LinkPreviewService(client: client);
      expect(await service.fetch(Uri.parse('https://example.com/missing')), isNull);
    });

    test('returns null on timeout without throwing', () async {
      final client = _FakeClient(
        handler: (_) => Completer<http.StreamedResponse>().future,
      );
      final service = LinkPreviewService(
        client: client,
        timeout: const Duration(milliseconds: 50),
      );
      expect(await service.fetch(Uri.parse('https://example.com/slow')), isNull);
    });
  });

  group('LinkPreviewCard', () {
    testWidgets('shows title and description once metadata arrives',
        (tester) async {
      final client = _FakeClient(
        handler: (_) async => _htmlResponse(
          '<html><head><title>Card Title</title>'
          '<meta name="description" content="Card description.">'
          '</head></html>',
        ),
      );
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: LinkPreviewCard(
              url: Uri.parse('https://example.com/card'),
              service: LinkPreviewService(client: client),
            ),
          ),
        ),
      );
      // Nothing renders while the fetch is in flight.
      expect(find.text('Card Title'), findsNothing);
      // The fetch uses real timers (Future.timeout / Stream.timeout),
      // which never fire under the widget test's fake async clock, so
      // let it finish in real async, then rebuild.
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 100));
      });
      await tester.pump();
      expect(find.text('Card Title'), findsOneWidget);
      expect(find.text('Card description.'), findsOneWidget);
      expect(find.text('example.com'), findsOneWidget);
    });

    testWidgets('renders nothing when the fetch fails', (tester) async {
      final client = _FakeClient(
        handler: (_) async => _htmlResponse('nope', statusCode: 500),
      );
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: LinkPreviewCard(
              url: Uri.parse('https://example.com/dead'),
              service: LinkPreviewService(client: client),
            ),
          ),
        ),
      );
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 100));
      });
      await tester.pump();
      expect(find.byType(LinkPreviewCard), findsOneWidget);
      expect(find.byType(InkWell), findsNothing);
    });
  });

  group('MessageLinkPreviews', () {
    testWidgets('renders a card per bare URL and nothing otherwise',
        (tester) async {
      final client = _FakeClient(
        handler: (_) async => _htmlResponse(
          '<html><head><title>T</title></head></html>',
        ),
      );
      final service = LinkPreviewService(client: client);
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: MessageLinkPreviews(
              text: 'No links here.',
              service: service,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(LinkPreviewCard), findsNothing);

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: MessageLinkPreviews(
              text: 'See https://example.com/one for details.',
              service: service,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(LinkPreviewCard), findsOneWidget);
    });
  });
}
