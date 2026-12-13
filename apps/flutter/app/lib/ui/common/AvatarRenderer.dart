// ignore_for_file: file_names

import 'dart:convert';
import 'dart:typed_data';

/// Emotional states an avatar can express, ported from Operit 1
/// AvatarEmotion. The key is the animation or file name stem every
/// backend used: idle.mp4, happy.mp4, and so on.
enum AvatarEmotion {
  idle,
  listening,
  thinking,
  happy,
  sad,
  confused,
  surprised;

  /// File and animation name stem for this emotion.
  String get key => name;

  /// Parses an emotion name, returning null for mood triggers and
  /// unknown names so callers can apply mood fallbacks explicitly.
  static AvatarEmotion? parse(String? raw) {
    if (raw == null) return null;
    final normalized = normalizeAvatarTrigger(raw);
    if (normalized == 'neutral' || normalized == 'default') {
      return AvatarEmotion.idle;
    }
    for (final emotion in AvatarEmotion.values) {
      if (emotion.key == normalized) return emotion;
    }
    return null;
  }
}

/// Normalizes a mood trigger key the way Operit 1 AvatarMoodTypes did:
/// lowercase, spaces and other punctuation become single underscores.
String normalizeAvatarTrigger(String raw) {
  final lowered = raw.trim().toLowerCase().replaceAll(' ', '_');
  final cleaned = lowered.replaceAll(RegExp(r'[^a-z0-9_\-]'), '_');
  return cleaned
      .replaceAll(RegExp(r'_+'), '_')
      .replaceAll(RegExp(r'^[_-]+|[_-]+$'), '');
}

/// Built-in mood triggers and the emotion each falls back to, ported
/// from Operit 1 AvatarMoodTypes.builtInDefinitions.
const Map<String, AvatarEmotion> avatarMoodFallbackEmotions = {
  'angry': AvatarEmotion.sad,
  'happy': AvatarEmotion.happy,
  'shy': AvatarEmotion.confused,
  'aojiao': AvatarEmotion.confused,
  'cry': AvatarEmotion.sad,
};

/// Resolves a trigger name to the emotion it should display, or null
/// when the trigger is a custom animation with no emotion meaning.
AvatarEmotion? avatarTriggerEmotion(String? trigger) {
  if (trigger == null || trigger.trim().isEmpty) return null;
  return AvatarEmotion.parse(trigger) ??
      avatarMoodFallbackEmotions[normalizeAvatarTrigger(trigger)];
}

/// Rendering backend a chat avatar source belongs to. Unknown means
/// the URI alone does not say, so local bytes must be inspected.
enum ChatAvatarKind { image, video, dragonBones, gltf, unknown }

/// Result of inspecting avatar bytes or a URI: the backend, the
/// animation names a model declares, and a plain English detail.
class ChatAvatarInspection {
  const ChatAvatarInspection({
    required this.kind,
    this.animationNames = const <String>[],
    this.detail = '',
  });

  final ChatAvatarKind kind;
  final List<String> animationNames;
  final String detail;

  /// True when ChatAvatarImage can render this backend itself today.
  /// DragonBones needs the Operit 1 native OpenGL module and glTF
  /// needs a 3D engine, neither is bundled, so both report false and
  /// the widget shows the poster or default avatar instead of
  /// pretending to render the model.
  bool get rendererAvailable =>
      kind == ChatAvatarKind.image || kind == ChatAvatarKind.video;

  @override
  String toString() =>
      'ChatAvatarInspection($kind, animations: $animationNames, $detail)';
}

const Set<String> _videoExtensions = {'mp4', 'm4v', 'mov', 'webm'};
const Set<String> _imageExtensions = {
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'bmp',
  'heic',
  'heif',
  'avif',
  'svg',
};

/// Lowercase file extension of a URI path, ignoring query and fragment.
String chatAvatarExtension(String source) {
  final trimmed = source.trim();
  final uri = Uri.tryParse(trimmed);
  final path = uri != null && uri.hasScheme && uri.scheme != 'data'
      ? uri.path
      : trimmed.split('?').first.split('#').first;
  final segment = path.split('/').last;
  final dot = segment.lastIndexOf('.');
  if (dot <= 0 || dot == segment.length - 1) return '';
  return segment.substring(dot + 1).toLowerCase();
}

/// Detects the avatar backend from the URI alone: data URI mime type,
/// then file extension. Sources stored without a meaningful extension
/// (character avatars are saved as .image whatever the content is)
/// return unknown and must be inspected from bytes.
ChatAvatarKind detectChatAvatarKindFromUri(String source) {
  final trimmed = source.trim();
  if (trimmed.startsWith('data:')) {
    final mime = trimmed
        .substring(5)
        .split(RegExp(r'[;,]'))
        .first
        .trim()
        .toLowerCase();
    if (mime.startsWith('video/')) return ChatAvatarKind.video;
    if (mime.startsWith('image/')) return ChatAvatarKind.image;
    if (mime == 'model/gltf-binary' || mime == 'model/gltf+json') {
      return ChatAvatarKind.gltf;
    }
    return ChatAvatarKind.unknown;
  }
  final lowerPath = trimmed.split('?').first.split('#').first.toLowerCase();
  if (lowerPath.endsWith('_ske.json') ||
      lowerPath.endsWith('_tex.json') ||
      lowerPath.endsWith('.dbbin') ||
      lowerPath.endsWith('.dragonbones')) {
    return ChatAvatarKind.dragonBones;
  }
  final extension = chatAvatarExtension(trimmed);
  if (_videoExtensions.contains(extension)) return ChatAvatarKind.video;
  if (extension == 'gltf' || extension == 'glb') return ChatAvatarKind.gltf;
  if (_imageExtensions.contains(extension)) return ChatAvatarKind.image;
  return ChatAvatarKind.unknown;
}

/// ISO-BMFF major brands that are still images, not video. HEIC and
/// AVIF share the ftyp box with MP4, so brand decides.
const Set<String> _imageFtypBrands = {
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'mif2',
  'msf1',
  'avif',
  'avis',
  'avio',
};

String _ascii(Uint8List bytes, int start, int length) {
  final end = start + length > bytes.length ? bytes.length : start + length;
  if (start >= end) return '';
  return String.fromCharCodes(bytes.sublist(start, end));
}

bool _startsWith(Uint8List bytes, List<int> magic) {
  if (bytes.length < magic.length) return false;
  for (var i = 0; i < magic.length; i++) {
    if (bytes[i] != magic[i]) return false;
  }
  return true;
}

/// Inspects avatar bytes by header, mirroring the Toolbox avatar
/// inspection, and extracts declared animation names for DragonBones
/// skeleton JSON and glTF or GLB models so emotion resolution works
/// against the animations the model actually has.
ChatAvatarInspection inspectChatAvatarBytes(Uint8List bytes) {
  if (bytes.length < 12) {
    return const ChatAvatarInspection(
      kind: ChatAvatarKind.unknown,
      detail: 'Too small to identify',
    );
  }
  if (_ascii(bytes, 4, 4) == 'ftyp') {
    final brand = _ascii(bytes, 8, 4).trim().toLowerCase();
    if (_imageFtypBrands.contains(brand)) {
      return ChatAvatarInspection(
        kind: ChatAvatarKind.image,
        detail: 'HEIF or AVIF image, brand $brand',
      );
    }
    return ChatAvatarInspection(
      kind: ChatAvatarKind.video,
      detail: 'MP4 container, major brand $brand',
    );
  }
  if (_ascii(bytes, 0, 4) == 'glTF') {
    return ChatAvatarInspection(
      kind: ChatAvatarKind.gltf,
      animationNames: _glbAnimationNames(bytes),
      detail: 'Binary glTF container',
    );
  }
  if (_startsWith(bytes, const [0x1a, 0x45, 0xdf, 0xa3])) {
    return const ChatAvatarInspection(
      kind: ChatAvatarKind.video,
      detail: 'WebM or Matroska container',
    );
  }
  if (_ascii(bytes, 0, 4) == 'RIFF' && _ascii(bytes, 8, 4) == 'WEBP') {
    final head = _ascii(bytes, 0, bytes.length < 4096 ? bytes.length : 4096);
    return ChatAvatarInspection(
      kind: ChatAvatarKind.image,
      detail: head.contains('ANIM') || head.contains('ANMF')
          ? 'Animated WebP'
          : 'WebP image',
    );
  }
  if (_ascii(bytes, 0, 6) == 'GIF87a' || _ascii(bytes, 0, 6) == 'GIF89a') {
    return const ChatAvatarInspection(
      kind: ChatAvatarKind.image,
      detail: 'GIF image',
    );
  }
  if (_startsWith(bytes, const [0x89, 0x50, 0x4e, 0x47])) {
    return const ChatAvatarInspection(
      kind: ChatAvatarKind.image,
      detail: 'PNG image',
    );
  }
  if (_startsWith(bytes, const [0xff, 0xd8])) {
    return const ChatAvatarInspection(
      kind: ChatAvatarKind.image,
      detail: 'JPEG image',
    );
  }
  if (_ascii(bytes, 0, 2) == 'BM') {
    return const ChatAvatarInspection(
      kind: ChatAvatarKind.image,
      detail: 'BMP image',
    );
  }
  final text = _leadingText(bytes);
  if (text != null) {
    final trimmed = text.trimLeft();
    if (trimmed.startsWith('<') && trimmed.contains('<svg')) {
      return const ChatAvatarInspection(
        kind: ChatAvatarKind.image,
        detail: 'SVG image',
      );
    }
    if (trimmed.startsWith('{')) {
      return _inspectJsonAvatar(text);
    }
  }
  return const ChatAvatarInspection(
    kind: ChatAvatarKind.unknown,
    detail: 'No known avatar or image header matched',
  );
}

String? _leadingText(Uint8List bytes) {
  final length = bytes.length < 1048576 ? bytes.length : 1048576;
  try {
    return utf8.decode(bytes.sublist(0, length), allowMalformed: false);
  } on FormatException {
    // A truncated multi-byte sequence at the cut point is not a
    // reason to miss a JSON model; retry malformed only when the
    // first non-space byte already says JSON or XML.
    for (final byte in bytes.take(64)) {
      if (byte == 0x20 || byte == 0x09 || byte == 0x0a || byte == 0x0d) {
        continue;
      }
      if (byte == 0x7b || byte == 0x3c) {
        return utf8.decode(bytes.sublist(0, length), allowMalformed: true);
      }
      return null;
    }
    return null;
  }
}

ChatAvatarInspection _inspectJsonAvatar(String text) {
  Object? parsed;
  try {
    parsed = jsonDecode(text);
  } on FormatException {
    return const ChatAvatarInspection(
      kind: ChatAvatarKind.unknown,
      detail: 'Starts like JSON but did not parse',
    );
  }
  if (parsed is! Map) {
    return const ChatAvatarInspection(
      kind: ChatAvatarKind.unknown,
      detail: 'JSON value is not an avatar model',
    );
  }
  final armature = parsed['armature'];
  if (armature is List) {
    final names = <String>[];
    for (final entry in armature) {
      if (entry is Map && entry['animation'] is List) {
        for (final animation in entry['animation'] as List) {
          if (animation is Map && animation['name'] is String) {
            names.add(animation['name'] as String);
          }
        }
      }
    }
    return ChatAvatarInspection(
      kind: ChatAvatarKind.dragonBones,
      animationNames: names,
      detail:
          'DragonBones skeleton JSON, ${armature.length} armature(s), '
          '${names.length} animation(s). Needs its texture atlas PNG '
          'and texture JSON beside it.',
    );
  }
  if (parsed.containsKey('SubTexture') || parsed.containsKey('imagePath')) {
    return const ChatAvatarInspection(
      kind: ChatAvatarKind.dragonBones,
      detail:
          'DragonBones texture atlas JSON. Pair it with the skeleton '
          'JSON and atlas PNG.',
    );
  }
  final asset = parsed['asset'];
  if (asset is Map && asset['version'] is String) {
    final names = _animationNames(parsed['animations']);
    return ChatAvatarInspection(
      kind: ChatAvatarKind.gltf,
      animationNames: names,
      detail: 'glTF JSON ${asset['version']}, ${names.length} animation(s)',
    );
  }
  return const ChatAvatarInspection(
    kind: ChatAvatarKind.unknown,
    detail: 'JSON value is not an avatar model',
  );
}

List<String> _animationNames(Object? animations) {
  if (animations is! List) return const <String>[];
  return [
    for (final animation in animations)
      if (animation is Map && animation['name'] is String)
        animation['name'] as String,
  ];
}

List<String> _glbAnimationNames(Uint8List bytes) {
  if (bytes.length < 20 || _ascii(bytes, 16, 4) != 'JSON') {
    return const <String>[];
  }
  final chunkLength =
      bytes[12] | (bytes[13] << 8) | (bytes[14] << 16) | (bytes[15] << 24);
  if (chunkLength <= 0 || 20 + chunkLength > bytes.length) {
    return const <String>[];
  }
  try {
    final parsed = jsonDecode(utf8.decode(bytes.sublist(20, 20 + chunkLength)));
    if (parsed is Map) return _animationNames(parsed['animations']);
  } on FormatException {
    return const <String>[];
  }
  return const <String>[];
}

/// Resolves a requested emotion or trigger to an animation the model
/// actually has: explicit mapping first, then a same-name animation,
/// then the mood fallback emotion, then the fallback chain, then
/// idle. Returns null when nothing matches, never inventing a name.
/// Mirrors the Operit 1 avatar controllers.
String? resolveAvatarAnimation({
  required String requested,
  Map<String, String> mapping = const {},
  required List<String> available,
  List<String> fallbackChain = const [],
}) {
  final byLower = <String, String>{
    for (final name in available) name.toLowerCase(): name,
  };
  final normalizedMapping = <String, String>{
    for (final entry in mapping.entries)
      if (entry.value.trim().isNotEmpty)
        normalizeAvatarTrigger(entry.key): entry.value.trim(),
  };
  final key = normalizeAvatarTrigger(requested);
  final mapped = normalizedMapping[key];
  if (mapped != null) {
    final hit = byLower[mapped.toLowerCase()];
    if (hit != null) return hit;
  }
  final direct = byLower[key];
  if (direct != null) return direct;
  final moodEmotion = avatarTriggerEmotion(requested);
  if (moodEmotion != null) {
    final mappedMood = normalizedMapping[moodEmotion.key];
    if (mappedMood != null) {
      final hit = byLower[mappedMood.toLowerCase()];
      if (hit != null) return hit;
    }
    final moodHit = byLower[moodEmotion.key];
    if (moodHit != null) return moodHit;
  }
  for (final fallback in fallbackChain) {
    final hit = byLower[normalizeAvatarTrigger(fallback)];
    if (hit != null) return hit;
  }
  return byLower[AvatarEmotion.idle.key];
}

/// Joins a relative emotion file name onto the folder holding the
/// base avatar. Values that already carry a scheme, a slash, or a
/// data URI are complete sources and pass through unchanged.
String resolveAvatarSourceValue(String baseSource, String value) {
  final trimmed = value.trim();
  if (trimmed.isEmpty) return trimmed;
  if (trimmed.startsWith('data:') ||
      trimmed.contains('/') ||
      RegExp(r'^[a-zA-Z][a-zA-Z0-9+.-]*:').hasMatch(trimmed)) {
    return trimmed;
  }
  final base = baseSource.trim();
  if (base.endsWith('/')) return '$base$trimmed';
  final slash = base.lastIndexOf('/');
  if (slash < 0) return trimmed;
  return '${base.substring(0, slash + 1)}$trimmed';
}

/// Picks the source to display for an emotion and optional mood
/// trigger, porting Operit 1 Mp4AvatarController resolution:
/// trigger source, mood fallback emotion source, emotion source,
/// idle source, then the base avatar. A base avatar ending in a
/// slash is an Operit 1 standard MP4 folder, so the emotion file
/// (idle.mp4, happy.mp4, ...) inside it is used.
String? resolveAvatarEmotionSource({
  required String? avatarUri,
  AvatarEmotion emotion = AvatarEmotion.idle,
  String? trigger,
  Map<AvatarEmotion, String> emotionSources = const {},
  Map<String, String> triggerSources = const {},
}) {
  final base = avatarUri?.trim();
  String? fromValue(String? value) {
    if (value == null || value.trim().isEmpty) return null;
    if (base == null || base.isEmpty) return value.trim();
    return resolveAvatarSourceValue(base, value);
  }

  if (trigger != null && trigger.trim().isNotEmpty) {
    final normalizedTriggerSources = <String, String>{
      for (final entry in triggerSources.entries)
        normalizeAvatarTrigger(entry.key): entry.value,
    };
    final triggered = fromValue(
      normalizedTriggerSources[normalizeAvatarTrigger(trigger)],
    );
    if (triggered != null) return triggered;
    final triggerEmotion = avatarTriggerEmotion(trigger);
    if (triggerEmotion != null) {
      final moodSource = fromValue(emotionSources[triggerEmotion]);
      if (moodSource != null) return moodSource;
      if (base != null && base.endsWith('/')) {
        return '$base${triggerEmotion.key}.mp4';
      }
    } else if (base != null && base.endsWith('/')) {
      // Custom trigger animation in a standard folder. If the file
      // is missing the widget falls back to the idle file on error.
      return '$base${normalizeAvatarTrigger(trigger)}.mp4';
    }
  }
  final emotionSource = fromValue(emotionSources[emotion]);
  if (emotionSource != null) return emotionSource;
  if (base != null && base.endsWith('/')) {
    return '$base${emotion.key}.mp4';
  }
  if (emotion != AvatarEmotion.idle) {
    final idleSource = fromValue(emotionSources[AvatarEmotion.idle]);
    if (idleSource != null) return idleSource;
  }
  return (base == null || base.isEmpty) ? null : base;
}
