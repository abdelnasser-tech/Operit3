// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import '../../../common/markdown/MarkdownLink.dart' show activateMarkdownLink;

/// Maximum references shown under one message.
const int maxReferencesPerMessage = 50;

/// References to show under a message: the ones carried on the message by
/// Rust Core first, otherwise references parsed from the visible text.
///
/// The Rust field is populated when a message is loaded from storage
/// (`ChatMessage::refresh_references`); live streaming messages have an
/// empty field until they are persisted, so the text fallback keeps their
/// sources visible too.
List<core_proxy.AiReference> referencesForMessage({
  required List<core_proxy.AiReference> carried,
  required String text,
}) {
  if (carried.isNotEmpty) return carried;
  return extractReferencesFromText(text);
}

/// Extracts references from message text, mirroring the Rust
/// `AiReference::extract_from_markdown` extractor:
///
/// * Markdown links `[title](https://…)` (image links are skipped).
/// * Explicit `<reference text="…" url="…"/>` elements (`title` is accepted
///   as an alias for `text`).
///
/// Only `http`/`https` URLs are kept, duplicates are removed by URL, and the
/// result is capped at [maxReferencesPerMessage].
List<core_proxy.AiReference> extractReferencesFromText(String text) {
  final refs = <core_proxy.AiReference>[];

  void push(String title, String url) {
    final cleanTitle = title.trim();
    final cleanUrl = url.trim();
    if (cleanTitle.isEmpty ||
        cleanUrl.isEmpty ||
        !(cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://')) ||
        refs.any((reference) => reference.url == cleanUrl)) {
      return;
    }
    if (refs.length < maxReferencesPerMessage) {
      refs.add(core_proxy.AiReference(title: cleanTitle, url: cleanUrl));
    }
  }

  var cursor = 0;
  while (true) {
    final open = text.indexOf('[', cursor);
    if (open < 0) break;
    if (open > 0 && text[open - 1] == '!') {
      cursor = open + 1;
      continue;
    }
    final titleStart = open + 1;
    final close = text.indexOf('](', titleStart);
    if (close < 0) break;
    final urlStart = close + 2;
    final urlEnd = text.indexOf(')', urlStart);
    if (urlEnd < 0) break;
    push(text.substring(titleStart, close), text.substring(urlStart, urlEnd));
    cursor = urlEnd + 1;
  }

  cursor = 0;
  while (true) {
    final open = text.indexOf('<reference', cursor);
    if (open < 0) break;
    final tagEnd = text.indexOf('>', open + '<reference'.length);
    if (tagEnd < 0) break;
    final tag = text.substring(open + '<reference'.length, tagEnd);
    final url = _readAttribute(tag, 'url');
    final title = _readAttribute(tag, 'text') ?? _readAttribute(tag, 'title') ?? '';
    if (url != null) push(title, url);
    cursor = tagEnd + 1;
  }

  return refs;
}

String? _readAttribute(String tag, String name) {
  var cursor = 0;
  while (true) {
    final start = tag.indexOf(name, cursor);
    if (start < 0) return null;
    final afterName = tag.substring(start + name.length).trimLeft();
    if (!afterName.startsWith('=')) {
      cursor = start + name.length;
      continue;
    }
    final value = afterName.substring(1).trimLeft();
    if (value.isEmpty || (value[0] != '"' && value[0] != "'")) return null;
    final quote = value[0];
    final end = value.indexOf(quote, 1);
    if (end < 0) return null;
    return value.substring(1, end);
  }
}

/// Displays references found in an AI response as clickable chips, matching
/// Operit 1's `ReferencesDisplay`: a "References:" label and a horizontal
/// row of chips with a link icon. Renders nothing when there are no
/// references. Tapping a chip opens its URL the same way a tapped Markdown
/// link does.
class ReferencesDisplay extends StatelessWidget {
  const ReferencesDisplay({
    super.key,
    required this.references,
    this.onReferenceTap,
  });

  final List<core_proxy.AiReference> references;
  final void Function(core_proxy.AiReference reference)? onReferenceTap;

  @override
  Widget build(BuildContext context) {
    if (references.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(
            'References:',
            style: theme.textTheme.titleSmall,
          ),
          const SizedBox(height: 8),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: <Widget>[
                for (var i = 0; i < references.length; i++) ...<Widget>[
                  if (i > 0) const SizedBox(width: 8),
                  ActionChip(
                    avatar: const Icon(Icons.link, size: 18),
                    label: Text(
                      references[i].title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    onPressed: () {
                      final reference = references[i];
                      if (onReferenceTap != null) {
                        onReferenceTap!(reference);
                      } else {
                        activateMarkdownLink(reference.url, null);
                      }
                    },
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
