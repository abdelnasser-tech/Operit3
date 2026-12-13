// ignore_for_file: file_names

import 'package:flutter/widgets.dart';

import '../../l10n/generated/app_localizations.dart';

/// Defines persisted application language choices independently of saved themes.
/// English-only patched build: Chinese was removed, and the system fallback
/// resolves to English instead of following the device locale.
enum AppLanguage {
  system(null, null),
  english('en', 'English'),
  french('fr', 'Français'),
  russian('ru', 'Русский');

  /// Creates a language choice with a stable storage code and native name.
  const AppLanguage(this.code, this.nativeName);

  final String? code;
  final String? nativeName;

  /// Leaves locale selection to Flutter when following the system.
  /// English-only patch: the system choice now means English.
  Locale? get locale => code == null ? const Locale('en') : Locale(code!);

  /// Resolves system preferences to English in this patched build.
  Locale resolveLocale(List<Locale> systemLocales) => basicLocaleListResolution(
    locale == null ? <Locale>[const Locale('en')] : <Locale>[locale!],
    AppLocalizations.supportedLocales,
  );

  /// Decodes a stored choice. A stored Chinese value, or any unknown value,
  /// falls back to English in this patched build. Flutter and Core clients
  /// share this device-local preference and may write regional language tags.
  static AppLanguage fromPreference(Object? value) {
    if (value is! String || value.isEmpty || value == 'system') {
      return system;
    }
    final tag = value.toLowerCase().replaceAll('_', '-');
    if (tag == 'zh' || tag.startsWith('zh-')) {
      return english;
    }
    for (final language in AppLanguage.values) {
      final code = language.code;
      if (code != null && (tag == code || tag.startsWith('$code-'))) {
        return language;
      }
    }
    return system;
  }
}
