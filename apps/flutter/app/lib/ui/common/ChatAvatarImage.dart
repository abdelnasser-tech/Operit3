// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../core/proxy/generated/CoreProxyClients.g.dart';
import '../features/packages/screens/ComposeDslImageSource.dart';
import '../features/settings/model/ProviderLogo.dart';
import 'AvatarModelRenderer.dart';
import 'AvatarRenderer.dart';

export 'AvatarModelRenderer.dart';
export 'AvatarRenderer.dart';

/// Called once per source when the avatar backend has no in-chat
/// renderer yet, with the inspection that proves what the file is.
typedef AvatarUnsupportedCallback =
    void Function(ChatAvatarInspection inspection, String source);

/// Called once per source when loading finally fails, after the
/// idle-source retry has also failed or does not apply.
typedef AvatarErrorCallback = void Function(Object error, String source);

/// Chat avatar with the Operit 1 avatar backends wired in.
///
/// Still and animated images render through the shared image loader.
/// MP4 and other video avatars play through video_player, muted and
/// looping by default like Operit 1 Mp4Renderer, with emotion and
/// mood trigger sources switching the clip. A base URI ending in a
/// slash is an Operit 1 standard MP4 folder holding idle.mp4,
/// happy.mp4, and the rest. DragonBones and glTF sources are
/// detected by extension and by content, their declared animations
/// are resolved against the emotion, and the model renders through
/// the Dart software renderer in AvatarModelRenderer. Files that
/// cannot render (binary .dbbin, missing texture atlas or external
/// buffer, remote model) show the poster or default avatar with
/// onUnsupported called instead of pretending to render.
/// Sources stored without a meaningful extension, character avatars
/// are saved as .image whatever the content is, are sniffed from
/// their bytes so an MP4 avatar still plays.
class ChatAvatarImage extends StatefulWidget {
  const ChatAvatarImage({
    super.key,
    required this.avatarUri,
    required this.fit,
    this.clients = const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge()),
    this.emotion = AvatarEmotion.idle,
    this.trigger,
    this.emotionSources = const {},
    this.triggerSources = const {},
    this.looping = true,
    this.autoPlay = true,
    this.volume = 0,
    this.playbackSpeed = 1,
    this.scale = 1,
    this.translateX = 0,
    this.translateY = 0,
    this.alignment = Alignment.center,
    this.posterUri,
    this.respectReduceMotion = true,
    this.returnToIdleOnComplete = true,
    this.onAnimationCompleted,
    this.onUnsupported,
    this.onError,
    this.semanticLabel,
  });

  final String? avatarUri;
  final BoxFit fit;
  final GeneratedCoreProxyClients clients;

  /// Emotion to display. Selects emotionSources[emotion], the
  /// emotion file in a standard MP4 folder, or the animation of
  /// that name in a DragonBones or glTF model.
  final AvatarEmotion emotion;

  /// Mood trigger such as angry, shy, or a custom animation name.
  /// Takes precedence over emotion, with Operit 1 mood fallbacks.
  final String? trigger;

  /// Per-emotion sources. A bare file name such as happy.mp4 is
  /// resolved beside the base avatar; a full URI is used as given.
  final Map<AvatarEmotion, String> emotionSources;

  /// Per-trigger sources, keyed by normalized trigger name, with
  /// the same relative file name rule as emotionSources.
  final Map<String, String> triggerSources;

  /// Loop video avatars. Non-looping clips fire
  /// onAnimationCompleted and return to idle when enabled.
  final bool looping;

  /// Start video playback without waiting for a tap.
  final bool autoPlay;

  /// Video volume from 0 to 1. Avatars are muted by default.
  final double volume;

  /// Video playback speed multiplier.
  final double playbackSpeed;

  /// Avatar scale, clamped to the Operit 1 range 0.1 to 5.
  final double scale;

  /// Horizontal offset in logical pixels.
  final double translateX;

  /// Vertical offset in logical pixels.
  final double translateY;

  /// Alignment of the avatar inside its box.
  final Alignment alignment;

  /// Image shown while a video loads, when a model backend has no
  /// renderer, and after a final load failure.
  final String? posterUri;

  /// Pause video avatars when the platform asks to disable
  /// animations.
  final bool respectReduceMotion;

  /// After a non-looping emotion clip ends, switch back to the
  /// idle source and loop it, as Operit 1 controllers did.
  final bool returnToIdleOnComplete;

  final VoidCallback? onAnimationCompleted;
  final AvatarUnsupportedCallback? onUnsupported;
  final AvatarErrorCallback? onError;
  final String? semanticLabel;

  @override
  State<ChatAvatarImage> createState() => _ChatAvatarImageState();
}

class _ChatAvatarImageState extends State<ChatAvatarImage> {
  bool _started = false;
  bool _reduceMotion = false;
  int _generation = 0;

  String? _source;
  String? _overrideSource;
  bool? _overrideLooping;
  ChatAvatarKind _kind = ChatAvatarKind.unknown;
  Future<ImageProvider>? _imageProvider;
  ChatAvatarInspection? _inspection;
  String? _selectedAnimation;
  GltfAvatarModel? _gltfModel;
  DragonBonesAvatarModel? _dragonBonesModel;
  ui.Image? _atlasImage;
  Object? _loadError;
  String? _errorNotifiedFor;
  String? _unsupportedNotifiedFor;

  VideoPlayerController? _video;
  bool _videoReady = false;
  bool _completionHandled = false;
  bool _videoErrorHandled = false;

  /// Sniffed avatar bytes shared across the many message copies of
  /// one avatar. Bounded like the data image cache; a changed file
  /// at the same path needs a new path, as with Flutter image cache.
  static final Map<String, Future<Uint8List>> _bytesCache = {};
  static final Map<String, int> _bytesCacheSizes = {};
  static final Expando<int> _bridgeIds = Expando<int>('avatarBridgeIds');
  static int _nextBridgeId = 0;
  static const int _bytesCacheMaxEntries = 24;
  static const int _bytesCacheMaxBytes = 32 * 1024 * 1024;

  String? get _baseSource => resolveAvatarEmotionSource(
    avatarUri: widget.avatarUri,
    emotion: widget.emotion,
    trigger: widget.trigger,
    emotionSources: widget.emotionSources,
    triggerSources: widget.triggerSources,
  );

  String? get _idleSource => resolveAvatarEmotionSource(
    avatarUri: widget.avatarUri,
    emotion: AvatarEmotion.idle,
    emotionSources: widget.emotionSources,
  );

  bool get _effectiveLooping => _overrideLooping ?? widget.looping;

  bool get _shouldPlay =>
      widget.autoPlay && !(widget.respectReduceMotion && _reduceMotion);

  double get _effectiveVolume =>
      widget.volume.isFinite ? widget.volume.clamp(0.0, 1.0) : 0;

  double get _effectiveSpeed =>
      widget.playbackSpeed.isFinite && widget.playbackSpeed > 0
      ? widget.playbackSpeed.clamp(0.1, 4.0)
      : 1;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    if (!_started) {
      _started = true;
      _reduceMotion = reduceMotion;
      _restart();
      return;
    }
    if (reduceMotion != _reduceMotion) {
      _reduceMotion = reduceMotion;
      _applyPlaybackState();
    }
  }

  @override
  void didUpdateWidget(covariant ChatAvatarImage oldWidget) {
    super.didUpdateWidget(oldWidget);
    final sourceChanged =
        oldWidget.avatarUri != widget.avatarUri ||
        oldWidget.emotion != widget.emotion ||
        oldWidget.trigger != widget.trigger ||
        !_mapEquals(oldWidget.emotionSources, widget.emotionSources) ||
        !_mapEquals(oldWidget.triggerSources, widget.triggerSources) ||
        oldWidget.clients.bridge != widget.clients.bridge;
    if (sourceChanged) {
      _overrideSource = null;
      _overrideLooping = null;
      _errorNotifiedFor = null;
      _unsupportedNotifiedFor = null;
      _restart();
      return;
    }
    if (oldWidget.looping != widget.looping ||
        oldWidget.volume != widget.volume ||
        oldWidget.playbackSpeed != widget.playbackSpeed ||
        oldWidget.autoPlay != widget.autoPlay ||
        oldWidget.respectReduceMotion != widget.respectReduceMotion) {
      unawaited(_applyPlaybackOptions());
    }
  }

  @override
  void dispose() {
    _generation++;
    _releaseVideo();
    super.dispose();
  }

  static bool _mapEquals<K>(Map<K, String> a, Map<K, String> b) {
    if (identical(a, b)) return true;
    if (a.length != b.length) return false;
    for (final entry in a.entries) {
      if (b[entry.key] != entry.value) return false;
    }
    return true;
  }

  /// Routes the effective source to its backend renderer.
  void _restart() {
    final generation = ++_generation;
    _releaseVideo();
    _imageProvider = null;
    _inspection = null;
    _selectedAnimation = null;
    _gltfModel = null;
    _dragonBonesModel = null;
    _atlasImage = null;
    _loadError = null;
    _videoReady = false;
    _completionHandled = false;
    _videoErrorHandled = false;
    _source = _overrideSource ?? _baseSource;
    final source = _source;
    if (source == null || source.isEmpty) {
      _kind = ChatAvatarKind.unknown;
      return;
    }
    if (Uri.tryParse(source)?.scheme == 'provider-logo') {
      _kind = ChatAvatarKind.image;
      return;
    }
    _kind = detectChatAvatarKindFromUri(source);
    switch (_kind) {
      case ChatAvatarKind.image:
        _imageProvider = _resolveImageProvider(source);
      case ChatAvatarKind.video:
        unawaited(_startVideo(source, generation));
      case ChatAvatarKind.dragonBones:
      case ChatAvatarKind.gltf:
        unawaited(_loadModelInspection(source, generation));
      case ChatAvatarKind.unknown:
        if (_isNetworkSource(source)) {
          // Never download a model just to sniff it in a chat list.
          _kind = ChatAvatarKind.image;
          _imageProvider = _resolveImageProvider(source);
        } else {
          unawaited(_sniffSource(source, generation));
        }
    }
  }

  bool _isNetworkSource(String source) {
    final scheme = Uri.tryParse(source)?.scheme;
    return scheme == 'http' || scheme == 'https';
  }

  Future<ImageProvider> _resolveImageProvider(String source) {
    if (source.startsWith('assets/')) {
      return Future.value(AssetImage(source));
    }
    if (source.startsWith('asset:')) {
      return Future.value(AssetImage(source.substring('asset:'.length)));
    }
    final clients = widget.clients;
    return resolveComposeDslImage(
      source,
      readVfsBytes: (path) => readComposeDslVfsBytes(clients, path),
      vfsOwner: clients.bridge,
    );
  }

  /// Reads local avatar bytes through the Core file service for VFS
  /// paths, the file system for native paths, and the data URI
  /// payload for inline avatars. Network sources are never fetched.
  Future<Uint8List> _loadBytes(String source) {
    if (source.startsWith('data:')) {
      return Future.value(UriData.parse(source).contentAsBytes());
    }
    final vfsPath = composeDslVfsImagePath(source);
    final bridge = widget.clients.bridge;
    final bridgeId = _bridgeIds[bridge] ??= ++_nextBridgeId;
    final cacheKey = '$bridgeId|${vfsPath ?? source}';
    final cached = _bytesCache.remove(cacheKey);
    if (cached != null) {
      _bytesCache[cacheKey] = cached;
      return cached;
    }
    final clients = widget.clients;
    final future = () async {
      if (vfsPath != null) {
        return readComposeDslVfsBytes(clients, vfsPath);
      }
      final uri = Uri.tryParse(source);
      if (uri != null && uri.scheme == 'file') {
        return File.fromUri(uri).readAsBytes();
      }
      if (source.startsWith('/')) {
        return File(source).readAsBytes();
      }
      return readComposeDslVfsBytes(clients, source);
    }();
    _bytesCache[cacheKey] = future;
    unawaited(
      future.then(
        (bytes) {
          _bytesCacheSizes[cacheKey] = bytes.length;
          _trimBytesCache(keep: cacheKey);
        },
        onError: (Object _) {
          if (_bytesCache[cacheKey] == future) {
            _bytesCache.remove(cacheKey);
            _bytesCacheSizes.remove(cacheKey);
          }
        },
      ),
    );
    _trimBytesCache(keep: cacheKey);
    return future;
  }

  static void _trimBytesCache({required String keep}) {
    var total = _bytesCacheSizes.values.fold(0, (sum, size) => sum + size);
    while (_bytesCache.length > _bytesCacheMaxEntries ||
        total > _bytesCacheMaxBytes) {
      final oldest = _bytesCache.keys.firstWhere(
        (key) => key != keep,
        orElse: () => keep,
      );
      if (oldest == keep) return;
      _bytesCache.remove(oldest);
      total -= _bytesCacheSizes.remove(oldest) ?? 0;
    }
  }

  /// Inspects an extensionless or .image source and routes it to
  /// the renderer its content actually belongs to.
  Future<void> _sniffSource(String source, int generation) async {
    try {
      final bytes = await _loadBytes(source);
      if (!mounted || generation != _generation) return;
      final inspection = inspectChatAvatarBytes(bytes);
      _inspection = inspection;
      switch (inspection.kind) {
        case ChatAvatarKind.video:
          _kind = ChatAvatarKind.video;
          await _startVideo(source, generation, bytes: bytes);
        case ChatAvatarKind.dragonBones:
        case ChatAvatarKind.gltf:
          _kind = inspection.kind;
          await _parseModel(source, inspection, bytes, generation);
        case ChatAvatarKind.image:
        case ChatAvatarKind.unknown:
          // Unknown bytes still get the image decoder, preserving
          // exotic formats Flutter supports that sniffing missed.
          _kind = ChatAvatarKind.image;
          final displayBytes = await readImageDisplayBytes(
            bytes,
            clients: widget.clients,
          );
          if (!mounted || generation != _generation) return;
          _imageProvider = Future.value(MemoryImage(displayBytes));
      }
      if (mounted && generation == _generation) setState(() {});
    } catch (error) {
      if (!mounted || generation != _generation) return;
      _handleSourceError(source, error);
    }
  }

  /// Loads a DragonBones or glTF model when it is local and parses it
  /// for the software renderer. Remote models are never downloaded
  /// just to render a chat avatar.
  Future<void> _loadModelInspection(String source, int generation) async {
    if (_isNetworkSource(source) || source.startsWith('assets/')) {
      final inspection = ChatAvatarInspection(
        kind: _kind,
        detail: 'Remote model, not downloaded for avatar rendering',
      );
      _inspection = inspection;
      _resolveSelectedAnimation(inspection);
      _notifyUnsupported(source, inspection);
      if (mounted && generation == _generation) setState(() {});
      return;
    }
    try {
      final bytes = await _loadBytes(source);
      if (!mounted || generation != _generation) return;
      final inspection = inspectChatAvatarBytes(bytes);
      _inspection = inspection.kind == ChatAvatarKind.unknown
          ? ChatAvatarInspection(kind: _kind, detail: inspection.detail)
          : inspection;
      _kind = _inspection!.kind;
      await _parseModel(source, _inspection!, bytes, generation);
      if (mounted && generation == _generation) setState(() {});
    } catch (error) {
      if (!mounted || generation != _generation) return;
      _handleSourceError(source, error);
    }
  }

  /// Parses the model and its sibling files. A parse failure is an
  /// honest unsupported report with the poster shown, not a fake render
  /// and not a load error, because the file itself loaded fine.
  Future<void> _parseModel(
    String source,
    ChatAvatarInspection inspection,
    Uint8List bytes,
    int generation,
  ) async {
    _resolveSelectedAnimation(inspection);
    try {
      if (inspection.kind == ChatAvatarKind.gltf) {
        final external = <String, Uint8List>{};
        for (final uri in GltfAvatarModel.externalBufferUris(bytes)) {
          external[uri] = await _loadBytes(_siblingSource(source, uri));
          if (!mounted || generation != _generation) return;
        }
        _gltfModel = GltfAvatarModel.parse(bytes, externalBuffers: external);
      } else if (inspection.kind == ChatAvatarKind.dragonBones) {
        final atlasSource = _dragonBonesAtlasSource(source);
        final atlasBytes = await _loadBytes(atlasSource);
        if (!mounted || generation != _generation) return;
        final model = DragonBonesAvatarModel.parse(bytes, atlasBytes);
        final imageSource = _dragonBonesImageSource(source, atlasBytes);
        final imageBytes = await _loadBytes(imageSource);
        if (!mounted || generation != _generation) return;
        final codec = await ui.instantiateImageCodec(imageBytes);
        final frame = await codec.getNextFrame();
        if (!mounted || generation != _generation) return;
        _dragonBonesModel = model;
        _atlasImage = frame.image;
      }
    } catch (error) {
      _gltfModel = null;
      _dragonBonesModel = null;
      _atlasImage = null;
      _notifyUnsupported(
        source,
        ChatAvatarInspection(
          kind: inspection.kind,
          animationNames: inspection.animationNames,
          detail: 'Model could not render: $error',
        ),
      );
    }
  }

  /// Joins a sibling file name or relative path onto the model folder.
  String _siblingSource(String source, String sibling) {
    final decoded = Uri.decodeComponent(sibling);
    if (decoded.startsWith('/') || decoded.contains('://')) return decoded;
    final slash = source.lastIndexOf('/');
    if (slash < 0) return decoded;
    return '${source.substring(0, slash + 1)}$decoded';
  }

  /// Texture atlas JSON beside a DragonBones skeleton: the standard
  /// name_ske.json pairs with name_tex.json.
  String _dragonBonesAtlasSource(String source) {
    if (source.endsWith('_ske.json')) {
      return '${source.substring(0, source.length - '_ske.json'.length)}_tex.json';
    }
    if (source.endsWith('.json')) {
      return '${source.substring(0, source.length - '.json'.length)}_tex.json';
    }
    return '${source}_tex.json';
  }

  /// Texture atlas image named by the atlas JSON imagePath, or the
  /// standard name_tex.png beside the skeleton.
  String _dragonBonesImageSource(String source, Uint8List atlasBytes) {
    try {
      final atlas = jsonDecode(utf8.decode(atlasBytes));
      if (atlas is Map && atlas['imagePath'] is String) {
        return _siblingSource(source, atlas['imagePath'] as String);
      }
    } on FormatException {
      // The model parse already reported the atlas problem.
    }
    if (source.endsWith('_ske.json')) {
      return '${source.substring(0, source.length - '_ske.json'.length)}_tex.png';
    }
    return _siblingSource(source, 'texture.png');
  }

  /// Resolves the requested emotion or trigger against the model
  /// animations the inspection declared.
  void _resolveSelectedAnimation(ChatAvatarInspection inspection) {
    final mapping = <String, String>{
      for (final entry in widget.emotionSources.entries)
        if (_looksLikeAnimationName(entry.value)) entry.key.key: entry.value,
      for (final entry in widget.triggerSources.entries)
        if (_looksLikeAnimationName(entry.value)) entry.key: entry.value,
    };
    _selectedAnimation = resolveAvatarAnimation(
      requested: widget.trigger ?? widget.emotion.key,
      mapping: mapping,
      available: inspection.animationNames,
    );
  }

  /// Reports a model that cannot render once per source.
  void _notifyUnsupported(String source, ChatAvatarInspection inspection) {
    if (_unsupportedNotifiedFor == source) return;
    _unsupportedNotifiedFor = source;
    final callback = widget.onUnsupported;
    if (callback != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) callback(inspection, source);
      });
    }
  }

  static bool _looksLikeAnimationName(String value) {
    final trimmed = value.trim();
    return trimmed.isNotEmpty &&
        !trimmed.contains('/') &&
        !trimmed.contains('.') &&
        !trimmed.contains(':');
  }

  Future<void> _startVideo(
    String source,
    int generation, {
    Uint8List? bytes,
  }) async {
    VideoPlayerController? controller;
    try {
      controller = await _createVideoController(source, bytes: bytes);
      if (!mounted || generation != _generation) {
        await controller.dispose();
        return;
      }
      _video = controller;
      controller.addListener(_handleVideoChanged);
      // Options set before initialize are applied by the controller
      // when the first frame is ready, so a muted avatar never
      // plays an audible frame and looping is right from the start.
      await controller.setLooping(_effectiveLooping);
      await controller.setVolume(_effectiveVolume);
      await controller.setPlaybackSpeed(_effectiveSpeed);
      if (_shouldPlay) {
        await controller.play();
      }
      await controller.initialize();
      if (!mounted || generation != _generation) return;
      setState(() => _videoReady = true);
      // Options may have changed while the clip was loading.
      await _applyPlaybackOptions();
    } catch (error) {
      if (controller != null && !identical(controller, _video)) {
        await controller.dispose();
      }
      if (!mounted || generation != _generation) return;
      _handleSourceError(source, error);
    }
  }

  Future<VideoPlayerController> _createVideoController(
    String source, {
    Uint8List? bytes,
  }) async {
    if (_isNetworkSource(source) || source.startsWith('data:')) {
      return VideoPlayerController.networkUrl(Uri.parse(source));
    }
    if (source.startsWith('assets/')) {
      return VideoPlayerController.asset(source);
    }
    if (source.startsWith('asset:')) {
      return VideoPlayerController.asset(source.substring('asset:'.length));
    }
    final vfsPath = composeDslVfsImagePath(source);
    if (vfsPath == null) {
      final uri = Uri.tryParse(source);
      if (uri != null && uri.scheme == 'file') {
        return VideoPlayerController.file(File.fromUri(uri));
      }
      if (source.startsWith('/')) {
        return VideoPlayerController.file(File(source));
      }
    }
    final payload = bytes ?? await _loadBytes(source);
    return VideoPlayerController.networkUrl(
      Uri.dataFromBytes(payload, mimeType: _videoMimeType(source, payload)),
    );
  }

  static String _videoMimeType(String source, Uint8List bytes) {
    if (bytes.length >= 4 &&
        bytes[0] == 0x1a &&
        bytes[1] == 0x45 &&
        bytes[2] == 0xdf &&
        bytes[3] == 0xa3) {
      return 'video/webm';
    }
    return switch (chatAvatarExtension(source)) {
      'webm' => 'video/webm',
      'mov' => 'video/quicktime',
      _ => 'video/mp4',
    };
  }

  void _handleVideoChanged() {
    final controller = _video;
    if (controller == null || !mounted) return;
    final value = controller.value;
    if (value.hasError && !_videoErrorHandled) {
      _videoErrorHandled = true;
      final source = _source;
      if (source != null) {
        _handleSourceError(
          source,
          StateError(value.errorDescription ?? 'Video avatar failed'),
        );
      }
      return;
    }
    if (value.isCompleted && !_effectiveLooping && !_completionHandled) {
      _completionHandled = true;
      widget.onAnimationCompleted?.call();
      if (!mounted) return;
      final idle = _idleSource;
      if (widget.returnToIdleOnComplete &&
          idle != null &&
          idle.isNotEmpty &&
          idle != _source) {
        _overrideSource = idle;
        _overrideLooping = true;
        _restart();
        if (mounted) setState(() {});
      }
    }
  }

  /// Retries the idle source once when an emotion clip fails, then
  /// reports the error and shows the poster or default avatar.
  void _handleSourceError(String source, Object error) {
    final idle = _idleSource;
    if (_overrideSource == null &&
        idle != null &&
        idle.isNotEmpty &&
        idle != source) {
      _overrideSource = idle;
      _overrideLooping = true;
      _restart();
      if (mounted) setState(() {});
      return;
    }
    _releaseVideo();
    _videoReady = false;
    _loadError = error;
    if (_errorNotifiedFor != source) {
      _errorNotifiedFor = source;
      final callback = widget.onError;
      if (callback != null) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) callback(error, source);
        });
      }
    }
    if (mounted) setState(() {});
  }

  Future<void> _applyPlaybackOptions() async {
    final controller = _video;
    if (controller == null || !_videoReady) return;
    if (controller.value.isLooping != _effectiveLooping) {
      await controller.setLooping(_effectiveLooping);
    }
    if (controller.value.volume != _effectiveVolume) {
      await controller.setVolume(_effectiveVolume);
    }
    if (controller.value.playbackSpeed != _effectiveSpeed) {
      await controller.setPlaybackSpeed(_effectiveSpeed);
    }
    await _applyPlaybackState();
  }

  Future<void> _applyPlaybackState() async {
    final controller = _video;
    if (controller == null || !_videoReady) return;
    if (_shouldPlay) {
      if (!controller.value.isPlaying && !controller.value.isCompleted) {
        await controller.play();
      }
    } else if (controller.value.isPlaying) {
      await controller.pause();
    }
  }

  void _releaseVideo() {
    final controller = _video;
    _video = null;
    _videoReady = false;
    if (controller == null) return;
    controller.removeListener(_handleVideoChanged);
    unawaited(controller.dispose());
  }

  Widget _defaultAvatar() => Image.asset(
    'assets/images/operit_avatar.png',
    fit: widget.fit,
    alignment: widget.alignment,
  );

  Widget _posterOrDefault() {
    final poster = widget.posterUri?.trim();
    if (poster == null || poster.isEmpty) return _defaultAvatar();
    final posterKind = detectChatAvatarKindFromUri(poster);
    if (posterKind == ChatAvatarKind.video ||
        posterKind == ChatAvatarKind.dragonBones ||
        posterKind == ChatAvatarKind.gltf) {
      return _defaultAvatar();
    }
    return ChatAvatarImage(
      avatarUri: poster,
      fit: widget.fit,
      alignment: widget.alignment,
      clients: widget.clients,
    );
  }

  Widget _loadingPlaceholder() {
    final poster = widget.posterUri?.trim();
    if (poster == null || poster.isEmpty) return const SizedBox.expand();
    return _posterOrDefault();
  }

  String get _semanticLabel {
    if (widget.semanticLabel != null) return widget.semanticLabel!;
    return switch (_kind) {
      ChatAvatarKind.video => 'Video avatar, ${widget.emotion.key}',
      ChatAvatarKind.dragonBones =>
        'DragonBones avatar'
            '${_selectedAnimation == null ? '' : ', animation $_selectedAnimation'}'
            '${_dragonBonesModel == null ? ', renderer not available' : ''}',
      ChatAvatarKind.gltf =>
        'glTF avatar'
            '${_selectedAnimation == null ? '' : ', animation $_selectedAnimation'}'
            '${_gltfModel == null ? ', renderer not available' : ''}',
      _ => 'Avatar',
    };
  }

  @override
  Widget build(BuildContext context) {
    final source = _source;
    Widget child;
    if (source == null || source.isEmpty) {
      child = _posterOrDefault();
    } else if (Uri.tryParse(source)?.scheme == 'provider-logo') {
      final uri = Uri.parse(source);
      if (uri.hasAuthority ||
          uri.hasQuery ||
          uri.hasFragment ||
          uri.path.isEmpty) {
        throw const FormatException('Invalid provider logo avatar URI.');
      }
      child = LayoutBuilder(
        builder: (context, constraints) => ProviderIdentityLogo(
          providerTypeId: Uri.decodeComponent(uri.path),
          size: constraints.biggest.shortestSide,
        ),
      );
    } else if (_loadError != null) {
      child = _posterOrDefault();
    } else if (_kind == ChatAvatarKind.video) {
      final controller = _video;
      if (_videoReady && controller != null && controller.value.isInitialized) {
        final size = controller.value.size;
        child = FittedBox(
          fit: widget.fit,
          alignment: widget.alignment,
          clipBehavior: Clip.hardEdge,
          child: SizedBox(
            width: size.width > 0 ? size.width : 1,
            height: size.height > 0 ? size.height : 1,
            child: VideoPlayer(controller),
          ),
        );
      } else {
        child = _loadingPlaceholder();
      }
    } else if (_kind == ChatAvatarKind.dragonBones ||
        _kind == ChatAvatarKind.gltf) {
      if (_gltfModel != null || _dragonBonesModel != null) {
        child = AvatarModelView(
          gltf: _gltfModel,
          dragonBones: _dragonBonesModel,
          atlasImage: _atlasImage,
          animation: _selectedAnimation,
          playing: _shouldPlay,
          speed: _effectiveSpeed,
          fit: widget.fit,
          alignment: widget.alignment,
        );
      } else if (_inspection == null) {
        child = _loadingPlaceholder();
      } else {
        child = _posterOrDefault();
      }
    } else if (_imageProvider != null) {
      child = FutureBuilder<ImageProvider>(
        future: _imageProvider,
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            Error.throwWithStackTrace(snapshot.error!, snapshot.stackTrace!);
          }
          if (!snapshot.hasData) return _loadingPlaceholder();
          return Image(
            image: snapshot.requireData,
            fit: widget.fit,
            alignment: widget.alignment,
          );
        },
      );
    } else {
      child = _loadingPlaceholder();
    }

    final scale = widget.scale.isFinite ? widget.scale.clamp(0.1, 5.0) : 1.0;
    final translateX = widget.translateX.isFinite
        ? widget.translateX.clamp(-2000.0, 2000.0)
        : 0.0;
    final translateY = widget.translateY.isFinite
        ? widget.translateY.clamp(-2000.0, 2000.0)
        : 0.0;
    if (scale != 1 || translateX != 0 || translateY != 0) {
      child = Transform(
        alignment: Alignment.center,
        transform: Matrix4.identity()
          ..translateByDouble(translateX, translateY, 0, 1)
          ..scaleByDouble(scale, scale, 1, 1),
        child: child,
      );
    }
    return Semantics(
      label: _semanticLabel,
      image: true,
      child: SizedBox.expand(child: child),
    );
  }
}
