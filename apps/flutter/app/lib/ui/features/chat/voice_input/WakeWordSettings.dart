// ignore_for_file: file_names

import 'package:flutter/services.dart';

/// Wake recognition mode, ported from Operit 1 WakeWordPreferences.
enum WakeRecognitionMode {
  stt('stt', 'STT (text)'),
  personalTemplate('personal_template', 'Personal template (3 recordings)');

  const WakeRecognitionMode(this.wireName, this.label);

  final String wireName;
  final String label;

  static WakeRecognitionMode fromWire(Object? value) =>
      value == personalTemplate.wireName ? personalTemplate : stt;
}

/// Voice keyword attachment kind, ported from Operit 1.
enum VoiceAutoAttachType {
  screenOcr('SCREEN_OCR', 'Screen', 'Screenshot + OCR', 'Screen keywords'),
  notifications(
    'NOTIFICATIONS',
    'Notifications',
    'Attach current notifications',
    'Notification keywords',
  ),
  location(
    'LOCATION',
    'Location',
    'Attach current location',
    'Location keywords',
  ),
  time('TIME', 'Time', 'Attach current time', 'Time keywords');

  const VoiceAutoAttachType(
    this.wireName,
    this.title,
    this.description,
    this.keywordLabel,
  );

  final String wireName;
  final String title;
  final String description;
  final String keywordLabel;

  static VoiceAutoAttachType? fromWire(Object? value) {
    for (final type in values) {
      if (type.wireName == value) return type;
    }
    return null;
  }
}

/// One voice keyword attachment rule.
class VoiceAutoAttachItem {
  const VoiceAutoAttachItem({
    required this.id,
    required this.type,
    required this.enabled,
    required this.keywords,
    this.params = const <String, String>{},
  });

  final String id;
  final VoiceAutoAttachType type;
  final bool enabled;
  final String keywords;
  final Map<String, String> params;

  VoiceAutoAttachItem copyWith({bool? enabled, String? keywords}) =>
      VoiceAutoAttachItem(
        id: id,
        type: type,
        enabled: enabled ?? this.enabled,
        keywords: keywords ?? this.keywords,
        params: params,
      );

  Map<String, Object?> toMap() => <String, Object?>{
    'id': id,
    'type': type.wireName,
    'enabled': enabled,
    'keywords': keywords,
    'params': params,
  };

  static VoiceAutoAttachItem? fromMap(Object? raw) {
    if (raw is! Map) return null;
    final type = VoiceAutoAttachType.fromWire(raw['type']);
    if (type == null) return null;
    final params = <String, String>{};
    final rawParams = raw['params'];
    if (rawParams is Map) {
      for (final entry in rawParams.entries) {
        params[entry.key.toString()] = entry.value.toString();
      }
    }
    return VoiceAutoAttachItem(
      id: raw['id'] as String? ?? type.wireName.toLowerCase(),
      type: type,
      enabled: raw['enabled'] as bool? ?? true,
      keywords: raw['keywords'] as String? ?? '',
      params: params,
    );
  }

  /// Keyword match, ported from Operit 1: split on | or comma, substring.
  bool matches(String text) {
    if (!enabled || text.isBlank || keywords.isBlank) return false;
    final haystack = text.toLowerCase();
    return keywords
        .split(RegExp(r'[|,]'))
        .map((keyword) => keyword.trim().toLowerCase())
        .where((keyword) => keyword.isNotEmpty)
        .any(haystack.contains);
  }
}

extension on String {
  bool get isBlank => trim().isEmpty;
}

/// Wake word and voice floating window settings, Operit 1 defaults.
class WakeWordSettings {
  const WakeWordSettings({
    this.alwaysListeningEnabled = false,
    this.wakePhrase = 'Xiao Ou',
    this.wakePhraseRegexEnabled = false,
    this.wakeRecognitionMode = WakeRecognitionMode.stt,
    this.personalTemplateCount = 0,
    this.voiceCallInactivityTimeoutSeconds = 5,
    this.wakeGreetingEnabled = true,
    this.wakeGreetingText = "I'm here",
    this.wakeCreateNewChatOnWakeEnabled = false,
    this.autoNewChatGroup = 'Global Assistant',
    this.voiceAutoAttachEnabled = true,
    this.voiceAutoAttachItems = defaultVoiceAutoAttachItems,
    this.sensitivity = 0.865,
    this.language = 'en-US',
  });

  static const double minSensitivity = 0.0;
  static const double maxSensitivity = 1.0;
  static const List<VoiceAutoAttachItem> defaultVoiceAutoAttachItems =
      <VoiceAutoAttachItem>[
        VoiceAutoAttachItem(
          id: 'screen_ocr',
          type: VoiceAutoAttachType.screenOcr,
          enabled: true,
          keywords: 'Screen',
        ),
        VoiceAutoAttachItem(
          id: 'notifications',
          type: VoiceAutoAttachType.notifications,
          enabled: true,
          keywords: 'Notification',
        ),
        VoiceAutoAttachItem(
          id: 'location',
          type: VoiceAutoAttachType.location,
          enabled: true,
          keywords: 'Which location',
        ),
        VoiceAutoAttachItem(
          id: 'time',
          type: VoiceAutoAttachType.time,
          enabled: true,
          keywords: 'Time|What time',
        ),
      ];

  final bool alwaysListeningEnabled;
  final String wakePhrase;
  final bool wakePhraseRegexEnabled;
  final WakeRecognitionMode wakeRecognitionMode;
  final int personalTemplateCount;
  final int voiceCallInactivityTimeoutSeconds;
  final bool wakeGreetingEnabled;
  final String wakeGreetingText;
  final bool wakeCreateNewChatOnWakeEnabled;
  final String autoNewChatGroup;
  final bool voiceAutoAttachEnabled;
  final List<VoiceAutoAttachItem> voiceAutoAttachItems;

  /// Personal template similarity threshold. Operit 1 fixed this at 0.865.
  final double sensitivity;

  /// Recognition language tag. Operit 1 always listened in zh-CN.
  final String language;

  WakeWordSettings copyWith({
    bool? alwaysListeningEnabled,
    String? wakePhrase,
    bool? wakePhraseRegexEnabled,
    WakeRecognitionMode? wakeRecognitionMode,
    int? personalTemplateCount,
    int? voiceCallInactivityTimeoutSeconds,
    bool? wakeGreetingEnabled,
    String? wakeGreetingText,
    bool? wakeCreateNewChatOnWakeEnabled,
    String? autoNewChatGroup,
    bool? voiceAutoAttachEnabled,
    List<VoiceAutoAttachItem>? voiceAutoAttachItems,
    double? sensitivity,
    String? language,
  }) => WakeWordSettings(
    alwaysListeningEnabled:
        alwaysListeningEnabled ?? this.alwaysListeningEnabled,
    wakePhrase: wakePhrase ?? this.wakePhrase,
    wakePhraseRegexEnabled:
        wakePhraseRegexEnabled ?? this.wakePhraseRegexEnabled,
    wakeRecognitionMode: wakeRecognitionMode ?? this.wakeRecognitionMode,
    personalTemplateCount: personalTemplateCount ?? this.personalTemplateCount,
    voiceCallInactivityTimeoutSeconds:
        (voiceCallInactivityTimeoutSeconds ??
                this.voiceCallInactivityTimeoutSeconds)
            .clamp(1, 2147483647),
    wakeGreetingEnabled: wakeGreetingEnabled ?? this.wakeGreetingEnabled,
    wakeGreetingText: wakeGreetingText ?? this.wakeGreetingText,
    wakeCreateNewChatOnWakeEnabled:
        wakeCreateNewChatOnWakeEnabled ?? this.wakeCreateNewChatOnWakeEnabled,
    autoNewChatGroup: autoNewChatGroup ?? this.autoNewChatGroup,
    voiceAutoAttachEnabled:
        voiceAutoAttachEnabled ?? this.voiceAutoAttachEnabled,
    voiceAutoAttachItems: voiceAutoAttachItems ?? this.voiceAutoAttachItems,
    sensitivity: (sensitivity ?? this.sensitivity).clamp(
      minSensitivity,
      maxSensitivity,
    ),
    language: language ?? this.language,
  );

  Map<String, Object?> toMap() => <String, Object?>{
    'alwaysListeningEnabled': alwaysListeningEnabled,
    'wakePhrase': wakePhrase,
    'wakePhraseRegexEnabled': wakePhraseRegexEnabled,
    'wakeRecognitionMode': wakeRecognitionMode.wireName,
    'personalTemplateCount': personalTemplateCount,
    'voiceCallInactivityTimeoutSeconds': voiceCallInactivityTimeoutSeconds,
    'wakeGreetingEnabled': wakeGreetingEnabled,
    'wakeGreetingText': wakeGreetingText,
    'wakeCreateNewChatOnWakeEnabled': wakeCreateNewChatOnWakeEnabled,
    'autoNewChatGroup': autoNewChatGroup,
    'voiceAutoAttachEnabled': voiceAutoAttachEnabled,
    'voiceAutoAttachItems': voiceAutoAttachItems
        .map((item) => item.toMap())
        .toList(),
    'sensitivity': sensitivity,
    'language': language,
  };

  factory WakeWordSettings.fromMap(Map<Object?, Object?> map) {
    const defaults = WakeWordSettings();
    final items = <VoiceAutoAttachItem>[];
    final rawItems = map['voiceAutoAttachItems'];
    if (rawItems is List) {
      for (final raw in rawItems) {
        final item = VoiceAutoAttachItem.fromMap(raw);
        if (item != null) items.add(item);
      }
    }
    return WakeWordSettings(
      alwaysListeningEnabled:
          map['alwaysListeningEnabled'] as bool? ??
          defaults.alwaysListeningEnabled,
      wakePhrase: map['wakePhrase'] as String? ?? defaults.wakePhrase,
      wakePhraseRegexEnabled:
          map['wakePhraseRegexEnabled'] as bool? ??
          defaults.wakePhraseRegexEnabled,
      wakeRecognitionMode: WakeRecognitionMode.fromWire(
        map['wakeRecognitionMode'],
      ),
      personalTemplateCount:
          (map['personalTemplateCount'] as num?)?.toInt() ?? 0,
      voiceCallInactivityTimeoutSeconds:
          ((map['voiceCallInactivityTimeoutSeconds'] as num?)?.toInt() ??
                  defaults.voiceCallInactivityTimeoutSeconds)
              .clamp(1, 2147483647),
      wakeGreetingEnabled:
          map['wakeGreetingEnabled'] as bool? ?? defaults.wakeGreetingEnabled,
      wakeGreetingText:
          map['wakeGreetingText'] as String? ?? defaults.wakeGreetingText,
      wakeCreateNewChatOnWakeEnabled:
          map['wakeCreateNewChatOnWakeEnabled'] as bool? ??
          defaults.wakeCreateNewChatOnWakeEnabled,
      autoNewChatGroup:
          map['autoNewChatGroup'] as String? ?? defaults.autoNewChatGroup,
      voiceAutoAttachEnabled:
          map['voiceAutoAttachEnabled'] as bool? ??
          defaults.voiceAutoAttachEnabled,
      voiceAutoAttachItems: items.isEmpty
          ? defaults.voiceAutoAttachItems
          : items,
      sensitivity:
          ((map['sensitivity'] as num?)?.toDouble() ?? defaults.sensitivity)
              .clamp(minSensitivity, maxSensitivity),
      language: map['language'] as String? ?? defaults.language,
    );
  }
}

/// Native wake word bridge. Android only, other platforms report defaults.
class WakeWordChannel {
  const WakeWordChannel([
    this._channel = const MethodChannel('operit/wake_word'),
  ]);

  final MethodChannel _channel;

  Future<WakeWordSettings> getSettings() async {
    final map = await _channel.invokeMapMethod<Object?, Object?>('getSettings');
    if (map == null) return const WakeWordSettings();
    return WakeWordSettings.fromMap(map);
  }

  Future<WakeWordSettings> saveSettings(WakeWordSettings settings) async {
    final map = await _channel.invokeMapMethod<Object?, Object?>(
      'saveSettings',
      settings.toMap(),
    );
    if (map == null) return settings;
    return WakeWordSettings.fromMap(map);
  }

  Future<bool> openVoiceWindow({bool wakeLaunched = false}) async =>
      await _channel.invokeMethod<bool>('openVoiceWindow', <String, Object?>{
        'wakeLaunched': wakeLaunched,
      }) ??
      false;

  /// Records one personal wake template. Throws [PlatformException] with
  /// code NO_SPEECH when nothing usable was heard, like Operit 1 enrollment.
  Future<List<double>> enrollTemplate() async {
    final values = await _channel.invokeListMethod<Object?>('enrollTemplate');
    return <double>[
      for (final value in values ?? const <Object?>[])
        (value as num).toDouble(),
    ];
  }

  Future<WakeWordSettings> saveTemplates(List<List<double>> templates) async {
    final map = await _channel.invokeMapMethod<Object?, Object?>(
      'saveTemplates',
      <String, Object?>{'templates': templates},
    );
    if (map == null) return getSettings();
    return WakeWordSettings.fromMap(map);
  }

  Future<WakeWordSettings> clearTemplates() async {
    final map = await _channel.invokeMapMethod<Object?, Object?>(
      'clearTemplates',
    );
    if (map == null) return getSettings();
    return WakeWordSettings.fromMap(map);
  }

  Future<bool> hasMicrophonePermission() async =>
      await _channel.invokeMethod<bool>('hasMicrophonePermission') ?? false;

  Future<bool> requestMicrophonePermission() async =>
      await _channel.invokeMethod<bool>('requestMicrophonePermission') ?? false;

  Future<bool> hasOverlayPermission() async =>
      await _channel.invokeMethod<bool>('hasOverlayPermission') ?? false;

  Future<bool> requestOverlayPermission() async =>
      await _channel.invokeMethod<bool>('requestOverlayPermission') ?? false;
}
