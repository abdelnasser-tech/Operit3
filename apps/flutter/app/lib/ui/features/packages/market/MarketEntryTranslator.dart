// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;

/// Returns true when [text] contains CJK text that needs translation.
///
/// Covers the Han blocks publishers actually use (Extension A, the main
/// block, compatibility ideographs, and the supplementary planes), plus
/// Japanese kana and Korean Hangul, which also appear in market entries.
/// The old check only covered U+4E00..U+9FFF, so a title written with
/// Extension A characters was shown untranslated. Entries are never
/// hidden for their language, they are translated instead.
bool marketTextHasHan(String text) {
  for (final rune in text.runes) {
    if ((rune >= 0x3400 && rune <= 0x4DBF) ||
        (rune >= 0x4E00 && rune <= 0x9FFF) ||
        (rune >= 0xF900 && rune <= 0xFAFF) ||
        (rune >= 0x20000 && rune <= 0x2FA1F) ||
        (rune >= 0x3040 && rune <= 0x30FF) ||
        (rune >= 0xAC00 && rune <= 0xD7AF)) {
      return true;
    }
  }
  return false;
}

/// Translates market entry text from Chinese to English on demand, using the
/// same configured translation model as the built-in message_translation
/// plugin: the `call_chat_model` tool with function type TRANSLATION.
///
/// A successful result is cached in memory for the life of the app, keyed
/// by the exact source text, so scrolling a list never re-translates the
/// same title, and at most three model calls run at once so a long list
/// does not flood the model. When no translation model is configured, or
/// a call fails, the original text is returned so the entry stays visible
/// instead of disappearing or showing an error, but the failure is only
/// remembered briefly: configuring a model, or a transient error clearing,
/// must not leave the entry in Chinese until the app restarts.
class MarketEntryTranslator {
  MarketEntryTranslator._();

  static final Map<String, String> _cache = <String, String>{};
  static final Map<String, DateTime> _failedAt = <String, DateTime>{};

  /// How long a failed translation is remembered before a retry is allowed.
  static const Duration failureRetryDelay = Duration(minutes: 2);
  static final Map<String, Future<String>> _inFlight =
      <String, Future<String>>{};
  static int _activeCalls = 0;
  static const int _maxConcurrentCalls = 3;
  static final List<Completer<void>> _waiters = <Completer<void>>[];

  /// The cached translation for [text], or null when it was never translated.
  static String? cachedTranslation(String text) => _cache[text];

  /// True when [text] failed recently enough that a retry is not due yet.
  static bool recentlyFailed(String text, {DateTime? now}) {
    final failedAt = _failedAt[text];
    if (failedAt == null) return false;
    return (now ?? DateTime.now()).difference(failedAt) < failureRetryDelay;
  }

  /// Test seam: seeds a cached translation without a model call.
  static void debugSeedTranslation(String text, String translated) {
    _cache[text] = translated;
    _failedAt.remove(text);
  }

  /// Test seam: clears every cached translation and failure.
  static void debugReset() {
    _cache.clear();
    _failedAt.clear();
    _inFlight.clear();
  }

  /// Returns the English translation of [text], or [text] itself when it has
  /// no Chinese characters, no translation model is configured, or the call
  /// fails. Never throws.
  static Future<String> translate(
    GeneratedCoreProxyClients clients,
    String text,
  ) {
    if (!marketTextHasHan(text)) return Future.value(text);
    final cached = _cache[text];
    if (cached != null) return Future.value(cached);
    if (recentlyFailed(text)) return Future.value(text);
    final inFlight = _inFlight[text];
    if (inFlight != null) return inFlight;
    final future = _translateUncached(clients, text);
    _inFlight[text] = future;
    return future;
  }

  static String _cacheFallback(String text) {
    _failedAt[text] = DateTime.now();
    return text;
  }

  static Future<String> _translateUncached(
    GeneratedCoreProxyClients clients,
    String text,
  ) async {
    try {
      await _acquire();
      try {
        final result = await clients.application.aiToolHandler().executeTool(
          tool: core_proxy.CoreOperitToolsToolExecutionManagerAiTool(
            name: 'call_chat_model',
            parameters: <core_proxy.CoreOperitToolsToolExecutionManagerToolParameter>[
              core_proxy.CoreOperitToolsToolExecutionManagerToolParameter(
                name: 'function_type',
                value: 'TRANSLATION',
              ),
              core_proxy.CoreOperitToolsToolExecutionManagerToolParameter(
                name: 'turns',
                value: jsonEncode(<Map<String, Object?>>[
                  <String, Object?>{
                    'kind': 'SYSTEM',
                    'content':
                        'Translate the following app marketplace entry text into English. '
                        'Return only the translated text. Preserve product names, brand names, and formatting.',
                    'metadata': <String, Object?>{},
                  },
                  <String, Object?>{
                    'kind': 'USER',
                    'content': text,
                    'metadata': <String, Object?>{'targetLanguage': 'English'},
                  },
                ]),
              ),
              core_proxy.CoreOperitToolsToolExecutionManagerToolParameter(
                name: 'record_token_usage',
                value: 'false',
              ),
              core_proxy.CoreOperitToolsToolExecutionManagerToolParameter(
                name: 'enable_thinking',
                value: 'false',
              ),
            ],
          ),
        );
        if (!result.success) return _cacheFallback(text);
        final value = result.result.value;
        if (value is core_proxy.ChatCallResultData) {
          // A tool call means the model did not return plain translated text.
          if (value.finishReason == 'tool_call') return _cacheFallback(text);
          final translated = value.text.trim();
          if (translated.isEmpty) return _cacheFallback(text);
          _cache[text] = translated;
          _failedAt.remove(text);
          return translated;
        }
        return _cacheFallback(text);
      } finally {
        _release();
      }
    } catch (error, stackTrace) {
      debugPrint('Market entry translation failed: $error\n$stackTrace');
      return _cacheFallback(text);
    } finally {
      _inFlight.remove(text);
    }
  }

  static Future<void> _acquire() async {
    while (_activeCalls >= _maxConcurrentCalls) {
      final waiter = Completer<void>();
      _waiters.add(waiter);
      await waiter.future;
    }
    _activeCalls++;
  }

  static void _release() {
    _activeCalls--;
    if (_waiters.isNotEmpty) {
      _waiters.removeAt(0).complete();
    }
  }
}

/// Shows [original] immediately, then swaps in its English translation once
/// [MarketEntryTranslator] returns it. Text without Chinese characters is
/// never sent to the model. When translation is unavailable the original
/// text stays on screen.
class TranslatedMarketText extends StatefulWidget {
  const TranslatedMarketText({
    super.key,
    required this.clients,
    required this.original,
    this.style,
    this.maxLines,
    this.overflow,
    this.softWrap,
    this.textAlign,
  });

  final GeneratedCoreProxyClients clients;
  final String original;
  final TextStyle? style;
  final int? maxLines;
  final TextOverflow? overflow;
  final bool? softWrap;
  final TextAlign? textAlign;

  @override
  State<TranslatedMarketText> createState() => _TranslatedMarketTextState();
}

class _TranslatedMarketTextState extends State<TranslatedMarketText> {
  late String _display =
      MarketEntryTranslator.cachedTranslation(widget.original) ??
      widget.original;
  bool _requested = false;

  @override
  void initState() {
    super.initState();
    _maybeTranslate();
  }

  @override
  void didUpdateWidget(TranslatedMarketText oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.original != oldWidget.original) {
      _display =
          MarketEntryTranslator.cachedTranslation(widget.original) ??
          widget.original;
      _requested = false;
      _maybeTranslate();
    }
  }

  void _maybeTranslate() {
    if (_requested) return;
    if (!marketTextHasHan(widget.original)) return;
    if (MarketEntryTranslator.cachedTranslation(widget.original) != null) {
      return;
    }
    if (MarketEntryTranslator.recentlyFailed(widget.original)) return;
    _requested = true;
    scheduleMicrotask(() async {
      final translated = await MarketEntryTranslator.translate(
        widget.clients,
        widget.original,
      );
      if (!mounted) return;
      if (translated != _display) {
        setState(() => _display = translated);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    return Text(
      _display,
      style: widget.style,
      maxLines: widget.maxLines,
      overflow: widget.overflow,
      softWrap: widget.softWrap,
      textAlign: widget.textAlign,
    );
  }
}
