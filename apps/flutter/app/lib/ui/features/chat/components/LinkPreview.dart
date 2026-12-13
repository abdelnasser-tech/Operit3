// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';
import 'dart:io' show InternetAddress, InternetAddressType;

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../../../../core/logging/ClientLogger.dart';
import '../../../common/markdown/MarkdownLink.dart' show activateMarkdownLink;

/// Maximum preview cards shown under one message.
const int maxLinkPreviewsPerMessage = 20;

/// Sentence punctuation trimmed from the end of a matched URL.
const List<String> _trailingPunctuation = ['.', ',', ';', ':', '!', '?', ')', "'"];

/// Extracts bare `http(s)` URLs from message text for inline preview cards.
///
/// Markdown links `[text](url)` already render inline as tappable text, so
/// they do not get a card; only URLs pasted raw into the message do. Image
/// and video file URLs are skipped because they render as media already.
/// Returns at most [maxUrls] distinct URLs, in first-seen order.
List<Uri> extractPreviewUrls(String text, {int maxUrls = maxLinkPreviewsPerMessage}) {
  // Strip Markdown links (including image links) so their destinations are
  // not mistaken for bare URLs, then strip XML/HTML tags so URLs hidden in
  // markup attributes (for example search-result sources) do not get a card
  // for text the reader never sees as a link.
  final withoutLinks = text
      .replaceAllMapped(
        RegExp(r'!?\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)'),
        (_) => '',
      )
      .replaceAll(RegExp(r'<[^>]*>'), ' ');
  final found = <String>[];
  for (final match in RegExp(r'https?://[^\s<>"\)\]]+').allMatches(withoutLinks)) {
    var raw = match.group(0)!;
    // Trim trailing punctuation that is sentence punctuation, not URL.
    while (raw.isNotEmpty && _trailingPunctuation.contains(raw[raw.length - 1])) {
      raw = raw.substring(0, raw.length - 1);
    }
    if (raw.isEmpty) continue;
    final uri = Uri.tryParse(raw);
    if (uri == null || !uri.hasScheme || uri.host.isEmpty) continue;
    if (uri.scheme != 'http' && uri.scheme != 'https') continue;
    if (_isMediaUrl(uri)) continue;
    if (!found.contains(raw)) found.add(raw);
    if (found.length >= maxUrls) break;
  }
  return found.map(Uri.parse).toList(growable: false);
}

bool _isMediaUrl(Uri uri) {
  final path = uri.path.toLowerCase();
  const mediaExtensions = <String>{
    '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.svg', '.avif', '.ico',
    '.mp4', '.webm', '.mov', '.mp3', '.wav', '.ogg',
  };
  return mediaExtensions.any(path.endsWith);
}

/// Metadata fetched for one link preview card.
class LinkPreviewMetadata {
  const LinkPreviewMetadata({
    required this.url,
    this.title,
    this.description,
    this.faviconUrl,
    this.siteName,
  });

  final Uri url;
  final String? title;
  final String? description;
  final Uri? faviconUrl;
  final String? siteName;

  /// Title shown on the card: the page title, falling back to the host.
  String get displayTitle {
    final value = title?.trim();
    return value != null && value.isNotEmpty ? value : url.host;
  }
}

class _CachedPreview {
  const _CachedPreview({required this.metadata, required this.fetchedAt});

  final LinkPreviewMetadata? metadata;
  final DateTime fetchedAt;
}

/// Fetches Open Graph / `<title>` metadata for link preview cards.
///
/// Privacy: only public `http`/`https` URLs are fetched. Literal private,
/// loopback, and link-local addresses (including `localhost` and `.local`)
/// are rejected without a request, no cookies or credentials are sent, and
/// the response body is capped. Fetches never block message rendering: the
/// card renders nothing until metadata arrives, and a failure or timeout
/// simply means no card. Results are cached in memory with a TTL and
/// concurrent fetches for the same URL share one request.
class LinkPreviewService {
  LinkPreviewService({
    http.Client? client,
    this.timeout = const Duration(seconds: 5),
    this.cacheTtl = const Duration(minutes: 10),
    this.maxBodyBytes = 1024 * 1024,
  }) : _client = client ?? http.Client();

  /// Shared instance used by message bubbles.
  static final LinkPreviewService shared = LinkPreviewService();

  final http.Client _client;
  final Duration timeout;
  final Duration cacheTtl;
  final int maxBodyBytes;

  final Map<String, _CachedPreview> _cache = <String, _CachedPreview>{};
  final Map<String, Future<LinkPreviewMetadata?>> _pending =
      <String, Future<LinkPreviewMetadata?>>{};

  Future<LinkPreviewMetadata?> fetch(Uri uri) {
    if (!isFetchableUri(uri)) return Future<LinkPreviewMetadata?>.value(null);
    final key = uri.toString();
    final cached = _cache[key];
    if (cached != null &&
        DateTime.now().difference(cached.fetchedAt) < cacheTtl) {
      return Future<LinkPreviewMetadata?>.value(cached.metadata);
    }
    final pending = _pending[key];
    if (pending != null) return pending;
    final future = _fetch(uri).then<LinkPreviewMetadata?>((metadata) {
      _cache[key] = _CachedPreview(metadata: metadata, fetchedAt: DateTime.now());
      return metadata;
    }).catchError((Object error, StackTrace stackTrace) {
      // Logging must never break the failure path: a failed preview is
      // routine (dead link, offline), and the logger may not be set up
      // in every context that uses this service.
      if (ClientLogger.isInitialized) {
        ClientLogger.w(
          'Link preview failed: $uri',
          tag: 'LinkPreview',
          error: error,
          stackTrace: stackTrace,
        );
      }
      return null;
    }).whenComplete(() {
      // Block body on purpose: Map.remove returns the removed future, and
      // returning it here would make this future wait for itself forever.
      _pending.remove(key);
    });
    _pending[key] = future;
    return future;
  }

  Future<LinkPreviewMetadata?> _fetch(Uri uri) async {
    final request = http.Request('GET', uri)
      ..headers['User-Agent'] = 'Operit/2.0 (link preview)'
      ..headers['Accept'] = 'text/html,application/xhtml+xml';
    final streamed = await _client.send(request).timeout(timeout);
    if (streamed.statusCode < 200 || streamed.statusCode >= 300) {
      await streamed.stream.drain<void>();
      return null;
    }
    final contentType = streamed.headers['content-type'] ?? '';
    if (!contentType.contains('text/html') && contentType.isNotEmpty) {
      await streamed.stream.drain<void>();
      return null;
    }
    final bytes = <int>[];
    await for (final chunk in streamed.stream.timeout(timeout)) {
      final remaining = maxBodyBytes - bytes.length;
      if (remaining <= 0) break;
      bytes.addAll(chunk.take(remaining));
    }
    final html = utf8.decode(bytes, allowMalformed: true);
    return parseLinkPreviewMetadata(uri, html);
  }

  /// Whether a URL may be fetched for a preview at all.
  static bool isFetchableUri(Uri uri) {
    if (uri.scheme != 'http' && uri.scheme != 'https') return false;
    final host = uri.host.toLowerCase();
    if (host.isEmpty ||
        host == 'localhost' ||
        host == '::1' ||
        host.endsWith('.local') ||
        host.endsWith('.localhost')) {
      return false;
    }
    final address = InternetAddress.tryParse(host);
    if (address == null) return true;
    if (address.isLoopback || address.isLinkLocal || address.isMulticast) {
      return false;
    }
    if (address.type == InternetAddressType.IPv4) {
      final bytes = address.rawAddress;
      if (bytes[0] == 10) return false;
      if (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31) return false;
      if (bytes[0] == 192 && bytes[1] == 168) return false;
      if (bytes[0] == 169 && bytes[1] == 254) return false;
    }
    if (address.type == InternetAddressType.IPv6) {
      // Unique-local fc00::/7.
      if ((address.rawAddress[0] & 0xfe) == 0xfc) return false;
    }
    return true;
  }
}

/// Parses a page title, description, and favicon out of raw HTML.
///
/// Open Graph tags win over plain `<title>` / `<meta name="description">`.
/// Pure function, so it is unit-testable without network access.
LinkPreviewMetadata parseLinkPreviewMetadata(Uri url, String html) {
  String? metaContent(String attribute, String value) {
    final pattern = RegExp(
      "<meta[^>]*$attribute\\s*=\\s*[\"']$value[\"'][^>]*>",
      caseSensitive: false,
    );
    final tag = pattern.firstMatch(html)?.group(0);
    if (tag == null) return null;
    final content = RegExp(
      'content\\s*=\\s*"([^"]*)"|content\\s*=\\s*\'([^\']*)\'',
      caseSensitive: false,
    ).firstMatch(tag);
    final raw = content?.group(1) ?? content?.group(2);
    return raw == null ? null : _cleanText(_decodeHtmlEntities(raw));
  }

  String? titleTag() {
    final match = RegExp(
      r'<title[^>]*>(.*?)</title>',
      caseSensitive: false,
      dotAll: true,
    ).firstMatch(html);
    if (match == null) return null;
    return _cleanText(_decodeHtmlEntities(match.group(1)!));
  }

  String? iconHref() {
    for (final match in RegExp(r'<link[^>]*>', caseSensitive: false).allMatches(html)) {
      final tag = match.group(0)!;
      final rel = RegExp(
        'rel\\s*=\\s*"([^"]*)"|rel\\s*=\\s*\'([^\']*)\'',
        caseSensitive: false,
      ).firstMatch(tag);
      final relValue = (rel?.group(1) ?? rel?.group(2) ?? '').toLowerCase();
      if (!relValue.split(RegExp(r'\s+')).contains('icon')) continue;
      final href = RegExp(
        'href\\s*=\\s*"([^"]*)"|href\\s*=\\s*\'([^\']*)\'',
        caseSensitive: false,
      ).firstMatch(tag);
      final raw = href?.group(1) ?? href?.group(2);
      if (raw != null && raw.isNotEmpty) return raw;
    }
    return null;
  }

  final title = metaContent('property', 'og:title') ?? titleTag();
  final description =
      metaContent('property', 'og:description') ??
      metaContent('name', 'description');
  final siteName = metaContent('property', 'og:site_name');
  Uri? resolve(String? raw) {
    if (raw == null || raw.isEmpty) return null;
    return Uri.tryParse(url.resolve(raw).toString());
  }

  final favicon = resolve(iconHref()) ??
      resolve('/favicon.ico');
  return LinkPreviewMetadata(
    url: url,
    title: title,
    description: description,
    faviconUrl: favicon,
    siteName: siteName,
  );
}

String _cleanText(String value) =>
    value.replaceAll(RegExp(r'\s+'), ' ').trim();

String _decodeHtmlEntities(String value) {
  var result = value
      .replaceAll('&amp;', '&')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"')
      .replaceAll('&#39;', "'")
      .replaceAll('&#x27;', "'")
      .replaceAll('&nbsp;', ' ');
  result = result.replaceAllMapped(
    RegExp(r'&#(\d+);'),
    (match) {
      final code = int.tryParse(match.group(1)!);
      return code == null ? match.group(0)! : String.fromCharCode(code);
    },
  );
  result = result.replaceAllMapped(
    RegExp(r'&#x([0-9a-fA-F]+);'),
    (match) {
      final code = int.tryParse(match.group(1)!, radix: 16);
      return code == null ? match.group(0)! : String.fromCharCode(code);
    },
  );
  return result;
}

/// One inline preview card for a URL in a message.
///
/// Renders nothing while loading and nothing on failure, so a slow or dead
/// link never blocks the message itself. Tapping opens the link the same way
/// a tapped Markdown link does.
class LinkPreviewCard extends StatefulWidget {
  const LinkPreviewCard({
    super.key,
    required this.url,
    this.service,
    this.onLinkClick,
  });

  final Uri url;
  final LinkPreviewService? service;
  final void Function(String url)? onLinkClick;

  @override
  State<LinkPreviewCard> createState() => _LinkPreviewCardState();
}

class _LinkPreviewCardState extends State<LinkPreviewCard> {
  LinkPreviewMetadata? _metadata;
  bool _done = false;

  @override
  void initState() {
    super.initState();
    unawaited(
      (widget.service ?? LinkPreviewService.shared).fetch(widget.url).then(
        (metadata) {
          if (!mounted) return;
          setState(() {
            _metadata = metadata;
            _done = true;
          });
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (!_done || _metadata == null) return const SizedBox.shrink();
    final metadata = _metadata!;
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: InkWell(
        onTap: () => activateMarkdownLink(widget.url.toString(), widget.onLinkClick),
        borderRadius: BorderRadius.circular(12),
        child: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: theme.colorScheme.surfaceContainerHighest.withValues(alpha: 0.45),
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: theme.dividerColor.withValues(alpha: 0.5)),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              _FaviconImage(uri: metadata.faviconUrl),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      metadata.displayTitle,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleSmall,
                    ),
                    if (metadata.description != null &&
                        metadata.description!.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text(
                          metadata.description!,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall,
                        ),
                      ),
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Text(
                        metadata.siteName ?? metadata.url.host,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const Icon(Icons.open_in_new, size: 16),
            ],
          ),
        ),
      ),
    );
  }
}

class _FaviconImage extends StatelessWidget {
  const _FaviconImage({required this.uri});

  final Uri? uri;

  @override
  Widget build(BuildContext context) {
    if (uri == null) {
      return const Icon(Icons.link, size: 20);
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(4),
      child: Image.network(
        uri.toString(),
        width: 20,
        height: 20,
        fit: BoxFit.contain,
        errorBuilder: (_, _, _) => const Icon(Icons.link, size: 20),
      ),
    );
  }
}

/// Inline preview cards for the bare URLs in one message's text.
///
/// Renders nothing when the text has no previewable URL.
class MessageLinkPreviews extends StatelessWidget {
  const MessageLinkPreviews({
    super.key,
    required this.text,
    this.service,
    this.onLinkClick,
  });

  final String text;
  final LinkPreviewService? service;
  final void Function(String url)? onLinkClick;

  @override
  Widget build(BuildContext context) {
    final urls = extractPreviewUrls(text);
    if (urls.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        for (final url in urls)
          LinkPreviewCard(
            url: url,
            service: service,
            onLinkClick: onLinkClick,
          ),
      ],
    );
  }
}
