import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/bridge/OperitRuntimeBridge.dart';
import 'package:operit2/core/link/CoreLinkCodec.dart';
import 'package:operit2/core/link/CoreLinkProtocol.dart';
import 'package:operit2/core/proxy/generated/CoreProxyClients.g.dart';
import 'package:operit2/ui/common/ChatAvatarImage.dart';
import 'package:video_player/video_player.dart';
import 'package:video_player_platform_interface/video_player_platform_interface.dart';

final _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAANSURBVBhXY2Bg+P8fAAMCAf/Jsq3uAAAAAElFTkSuQmCC',
);

Uint8List _ftyp(String brand) => Uint8List.fromList([
  0,
  0,
  0,
  24,
  ...ascii.encode('ftyp'),
  ...ascii.encode(brand),
  0,
  0,
  0,
  0,
  ...ascii.encode('isom'),
  ...ascii.encode('iso2'),
]);

final _mp4 = _ftyp('isom');

Uint8List _glb(List<String> animations) {
  final json = utf8.encode(
    jsonEncode({
      'asset': {'version': '2.0'},
      'animations': [
        for (final name in animations) {'name': name},
      ],
    }),
  );
  final padded = Uint8List((json.length + 3) & ~3)
    ..setRange(0, json.length, json)
    ..fillRange(json.length, (json.length + 3) & ~3, 0x20);
  final bytes = BytesBuilder()
    ..add(ascii.encode('glTF'))
    ..add([2, 0, 0, 0])
    ..add([0, 0, 0, 0])
    ..add([
      padded.length & 0xff,
      (padded.length >> 8) & 0xff,
      (padded.length >> 16) & 0xff,
      (padded.length >> 24) & 0xff,
    ])
    ..add(ascii.encode('JSON'))
    ..add(padded);
  return bytes.toBytes();
}

/// Covers avatar backend detection, emotion resolution, and the
/// MP4, DragonBones, and glTF wiring inside ChatAvatarImage.
void main() {
  group('detection', () {
    test('URI extension and mime decide known backends', () {
      expect(
        detectChatAvatarKindFromUri('https://x.test/a.MP4?dl=1'),
        ChatAvatarKind.video,
      );
      expect(
        detectChatAvatarKindFromUri('/operitapp/a/pet_ske.json'),
        ChatAvatarKind.dragonBones,
      );
      expect(
        detectChatAvatarKindFromUri('/operitapp/a/model.glb'),
        ChatAvatarKind.gltf,
      );
      expect(
        detectChatAvatarKindFromUri('/operitapp/a/model.gltf'),
        ChatAvatarKind.gltf,
      );
      expect(
        detectChatAvatarKindFromUri('/operitapp/a/photo.webp'),
        ChatAvatarKind.image,
      );
      expect(
        detectChatAvatarKindFromUri('data:video/mp4;base64,AAAA'),
        ChatAvatarKind.video,
      );
      // Character avatars are stored as .image whatever the content.
      expect(
        detectChatAvatarKindFromUri('/operitapp/avatars/123.image'),
        ChatAvatarKind.unknown,
      );
    });

    test('byte sniffing separates MP4 from HEIC and reads animations', () {
      expect(inspectChatAvatarBytes(_mp4).kind, ChatAvatarKind.video);
      expect(inspectChatAvatarBytes(_ftyp('heic')).kind, ChatAvatarKind.image);
      expect(inspectChatAvatarBytes(_ftyp('avif')).kind, ChatAvatarKind.image);
      expect(inspectChatAvatarBytes(_png).kind, ChatAvatarKind.image);

      final dragonBones = inspectChatAvatarBytes(
        utf8.encode(
          jsonEncode({
            'version': '5.6',
            'armature': [
              {
                'animation': [
                  {'name': 'idle'},
                  {'name': 'happy'},
                ],
              },
            ],
          }),
        ),
      );
      expect(dragonBones.kind, ChatAvatarKind.dragonBones);
      expect(dragonBones.animationNames, ['idle', 'happy']);
      expect(dragonBones.rendererAvailable, isFalse);

      final gltf = inspectChatAvatarBytes(
        utf8.encode(
          jsonEncode({
            'asset': {'version': '2.0'},
            'animations': [
              {'name': 'wave'},
            ],
          }),
        ),
      );
      expect(gltf.kind, ChatAvatarKind.gltf);
      expect(gltf.animationNames, ['wave']);

      final glb = inspectChatAvatarBytes(_glb(['idle', 'wave']));
      expect(glb.kind, ChatAvatarKind.gltf);
      expect(glb.animationNames, ['idle', 'wave']);
    });
  });

  group('emotion resolution', () {
    test('mood triggers fall back like Operit 1', () {
      expect(avatarTriggerEmotion('angry'), AvatarEmotion.sad);
      expect(avatarTriggerEmotion('cry'), AvatarEmotion.sad);
      expect(avatarTriggerEmotion('shy'), AvatarEmotion.confused);
      expect(avatarTriggerEmotion('aojiao'), AvatarEmotion.confused);
      expect(avatarTriggerEmotion('thinking'), AvatarEmotion.thinking);
      expect(avatarTriggerEmotion('custom_wave'), isNull);
      expect(AvatarEmotion.parse('neutral'), AvatarEmotion.idle);
    });

    test('animation resolution uses map, direct, mood, chain, idle', () {
      const available = ['idle', 'happy', 'sad', 'wave'];
      expect(
        resolveAvatarAnimation(
          requested: 'happy',
          mapping: {'happy': 'wave'},
          available: available,
        ),
        'wave',
      );
      expect(
        resolveAvatarAnimation(requested: 'WAVE', available: available),
        'wave',
      );
      expect(
        resolveAvatarAnimation(requested: 'angry', available: available),
        'sad',
      );
      expect(
        resolveAvatarAnimation(
          requested: 'missing',
          available: available,
          fallbackChain: ['also_missing', 'happy'],
        ),
        'happy',
      );
      expect(
        resolveAvatarAnimation(requested: 'missing', available: available),
        'idle',
      );
      expect(
        resolveAvatarAnimation(requested: 'missing', available: const []),
        isNull,
      );
    });

    test('source resolution covers folder, relative, trigger, idle', () {
      expect(
        resolveAvatarEmotionSource(
          avatarUri: '/operitapp/pet/',
          emotion: AvatarEmotion.happy,
        ),
        '/operitapp/pet/happy.mp4',
      );
      expect(
        resolveAvatarEmotionSource(
          avatarUri: '/operitapp/pet/',
          trigger: 'shy',
        ),
        '/operitapp/pet/confused.mp4',
      );
      expect(
        resolveAvatarEmotionSource(
          avatarUri: '/operitapp/pet/idle.mp4',
          emotion: AvatarEmotion.happy,
          emotionSources: const {AvatarEmotion.happy: 'happy.mp4'},
        ),
        '/operitapp/pet/happy.mp4',
      );
      expect(
        resolveAvatarEmotionSource(
          avatarUri: '/operitapp/pet/base.png',
          emotion: AvatarEmotion.sad,
          emotionSources: const {AvatarEmotion.idle: 'idle.mp4'},
        ),
        '/operitapp/pet/idle.mp4',
      );
      expect(
        resolveAvatarEmotionSource(
          avatarUri: '/operitapp/pet/idle.mp4',
          trigger: 'angry',
          triggerSources: const {'angry': 'angry.mp4'},
          emotionSources: const {AvatarEmotion.sad: 'sad.mp4'},
        ),
        '/operitapp/pet/angry.mp4',
      );
    });
  });

  group('ChatAvatarImage video', () {
    final originalPlatform = VideoPlayerPlatform.instance;
    late _VideoPlatform player;
    setUp(() {
      player = _VideoPlatform();
      VideoPlayerPlatform.instance = player;
    });
    tearDown(() => VideoPlayerPlatform.instance = originalPlatform);

    Future<void> pumpAvatar(
      WidgetTester tester,
      ChatAvatarImage avatar, {
      bool disableAnimations = false,
    }) async {
      await tester.pumpWidget(
        MaterialApp(
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(disableAnimations: disableAnimations),
            child: child!,
          ),
          home: Center(child: SizedBox(width: 48, height: 48, child: avatar)),
        ),
      );
      await tester.pump();
      await tester.pump();
      await tester.pump();
    }

    testWidgets('MP4 stored as .image is sniffed and plays muted looping', (
      tester,
    ) async {
      const path = '/operitapp/avatars/sniff1.image';
      final bridge = _AvatarBridge({path: _mp4});
      await pumpAvatar(
        tester,
        ChatAvatarImage(
          avatarUri: path,
          fit: BoxFit.cover,
          clients: GeneratedCoreProxyClients(bridge),
        ),
      );
      expect(bridge.paths, [path]);
      expect(find.byType(VideoPlayer), findsOneWidget);
      expect(player.sources.single.sourceType, DataSourceType.network);
      expect(player.sources.single.uri, startsWith('data:video/mp4;base64,'));
      expect(player.looping, [true]);
      expect(player.volumes, [0]);
      expect(player.speeds, [1]);
      expect(player.plays, hasLength(1));
      expect(tester.takeException(), isNull);
    });

    testWidgets('emotion folder and trigger switch the clip', (tester) async {
      final bridge = _AvatarBridge({
        '/operitapp/pet2/happy.mp4': _mp4,
        '/operitapp/pet2/angry.mp4': _mp4,
        '/operitapp/pet2/confused.mp4': _mp4,
      });
      final clients = GeneratedCoreProxyClients(bridge);
      await pumpAvatar(
        tester,
        ChatAvatarImage(
          avatarUri: '/operitapp/pet2/',
          fit: BoxFit.cover,
          emotion: AvatarEmotion.happy,
          clients: clients,
        ),
      );
      expect(bridge.paths, ['/operitapp/pet2/happy.mp4']);
      await pumpAvatar(
        tester,
        ChatAvatarImage(
          avatarUri: '/operitapp/pet2/',
          fit: BoxFit.cover,
          emotion: AvatarEmotion.happy,
          trigger: 'angry',
          triggerSources: const {'angry': 'angry.mp4'},
          clients: clients,
        ),
      );
      expect(bridge.paths.last, '/operitapp/pet2/angry.mp4');
      await pumpAvatar(
        tester,
        ChatAvatarImage(
          avatarUri: '/operitapp/pet2/',
          fit: BoxFit.cover,
          trigger: 'shy',
          clients: clients,
        ),
      );
      expect(bridge.paths.last, '/operitapp/pet2/confused.mp4');
      expect(player.sources, hasLength(3));
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 50)),
      );
      await tester.pump();
      expect(player.disposed, hasLength(2));
    });

    testWidgets('every playback option reaches the player', (tester) async {
      final bridge = _AvatarBridge({'/operitapp/pet3/idle.mp4': _mp4});
      final clients = GeneratedCoreProxyClients(bridge);
      await pumpAvatar(
        tester,
        ChatAvatarImage(
          avatarUri: '/operitapp/pet3/idle.mp4',
          fit: BoxFit.contain,
          alignment: Alignment.topLeft,
          looping: false,
          autoPlay: false,
          volume: 0.5,
          playbackSpeed: 1.5,
          clients: clients,
        ),
      );
      expect(player.looping, [false]);
      expect(player.volumes, [0.5]);
      // Speed is stored on the controller and reaches the platform
      // when playback starts, per video_player iOS behavior.
      expect(player.speeds, isEmpty);
      expect(
        tester
            .widget<VideoPlayer>(find.byType(VideoPlayer))
            .controller
            .value
            .playbackSpeed,
        1.5,
      );
      expect(player.plays, isEmpty);
      expect(player.pauses, hasLength(1));
      final fitted = tester.widget<FittedBox>(find.byType(FittedBox));
      expect(fitted.fit, BoxFit.contain);
      expect(fitted.alignment, Alignment.topLeft);

      await pumpAvatar(
        tester,
        ChatAvatarImage(
          avatarUri: '/operitapp/pet3/idle.mp4',
          fit: BoxFit.contain,
          looping: true,
          autoPlay: true,
          volume: 0.25,
          playbackSpeed: 2,
          clients: clients,
        ),
      );
      // Option changes apply live without reloading the source.
      expect(player.sources, hasLength(1));
      expect(player.looping.last, isTrue);
      expect(player.volumes.last, 0.25);
      expect(player.speeds, [2]);
      expect(player.plays, hasLength(1));
    });

    testWidgets('non-looping emotion clip completes back to idle', (
      tester,
    ) async {
      final bridge = _AvatarBridge({
        '/operitapp/pet4/happy.mp4': _mp4,
        '/operitapp/pet4/idle.mp4': _mp4,
      });
      var completed = 0;
      await pumpAvatar(
        tester,
        ChatAvatarImage(
          avatarUri: '/operitapp/pet4/',
          fit: BoxFit.cover,
          emotion: AvatarEmotion.happy,
          looping: false,
          onAnimationCompleted: () => completed++,
          clients: GeneratedCoreProxyClients(bridge),
        ),
      );
      expect(bridge.paths, ['/operitapp/pet4/happy.mp4']);
      player.completeLatest();
      await tester.pump();
      await tester.pump();
      await tester.pump();
      expect(completed, 1);
      expect(bridge.paths.last, '/operitapp/pet4/idle.mp4');
      expect(player.looping.last, isTrue);
      expect(find.byType(VideoPlayer), findsOneWidget);
    });

    testWidgets('returnToIdleOnComplete false stays on the clip', (
      tester,
    ) async {
      final bridge = _AvatarBridge({'/operitapp/pet5/happy.mp4': _mp4});
      var completed = 0;
      await pumpAvatar(
        tester,
        ChatAvatarImage(
          avatarUri: '/operitapp/pet5/',
          fit: BoxFit.cover,
          emotion: AvatarEmotion.happy,
          looping: false,
          returnToIdleOnComplete: false,
          onAnimationCompleted: () => completed++,
          clients: GeneratedCoreProxyClients(bridge),
        ),
      );
      player.completeLatest();
      await tester.pump();
      await tester.pump();
      expect(completed, 1);
      expect(player.sources, hasLength(1));
    });

    testWidgets('reduce motion pauses unless opted out', (tester) async {
      final bridge = _AvatarBridge({
        '/operitapp/pet6/idle.mp4': _mp4,
        '/operitapp/pet7/idle.mp4': _mp4,
      });
      final clients = GeneratedCoreProxyClients(bridge);
      await pumpAvatar(
        tester,
        ChatAvatarImage(
          avatarUri: '/operitapp/pet6/idle.mp4',
          fit: BoxFit.cover,
          clients: clients,
        ),
        disableAnimations: true,
      );
      expect(player.plays, isEmpty);
      expect(player.pauses, hasLength(1));
      await pumpAvatar(
        tester,
        ChatAvatarImage(
          avatarUri: '/operitapp/pet7/idle.mp4',
          fit: BoxFit.cover,
          respectReduceMotion: false,
          clients: clients,
        ),
        disableAnimations: true,
      );
      expect(player.plays, hasLength(1));
    });

    testWidgets('failed emotion clip retries idle, then reports error', (
      tester,
    ) async {
      final bridge = _AvatarBridge(
        {'/operitapp/pet8/idle.mp4': _mp4},
        failPaths: {'/operitapp/pet8/happy.mp4'},
      );
      final errors = <Object>[];
      await pumpAvatar(
        tester,
        ChatAvatarImage(
          avatarUri: '/operitapp/pet8/',
          fit: BoxFit.cover,
          emotion: AvatarEmotion.happy,
          onError: (error, source) => errors.add(error),
          clients: GeneratedCoreProxyClients(bridge),
        ),
      );
      expect(bridge.paths, [
        '/operitapp/pet8/happy.mp4',
        '/operitapp/pet8/idle.mp4',
      ]);
      expect(find.byType(VideoPlayer), findsOneWidget);
      expect(errors, isEmpty);

      final deadBridge = _AvatarBridge(
        const {},
        failPaths: {'/operitapp/pet9/idle.mp4'},
      );
      await pumpAvatar(
        tester,
        ChatAvatarImage(
          avatarUri: '/operitapp/pet9/idle.mp4',
          fit: BoxFit.cover,
          posterUri: 'data:image/png;base64,${base64Encode(_png)}',
          onError: (error, source) => errors.add(error),
          clients: GeneratedCoreProxyClients(deadBridge),
        ),
      );
      await tester.pump();
      expect(errors, hasLength(1));
      expect(find.byType(VideoPlayer), findsNothing);
      expect(find.byType(Image), findsOneWidget);
    });

    testWidgets('network and asset MP4 sources play directly', (tester) async {
      await pumpAvatar(
        tester,
        const ChatAvatarImage(
          avatarUri: 'https://example.test/pet.mp4',
          fit: BoxFit.cover,
        ),
      );
      expect(player.sources.single.uri, 'https://example.test/pet.mp4');
      await pumpAvatar(
        tester,
        const ChatAvatarImage(
          avatarUri: 'assets/avatars/pet.mp4',
          fit: BoxFit.cover,
        ),
      );
      expect(player.sources.last.sourceType, DataSourceType.asset);
      expect(player.sources.last.asset, 'assets/avatars/pet.mp4');
    });

    testWidgets('scale and translate transform the avatar', (tester) async {
      await pumpAvatar(
        tester,
        const ChatAvatarImage(
          avatarUri: 'https://example.test/scaled.mp4',
          fit: BoxFit.cover,
          scale: 2,
          translateX: 5,
          translateY: -3,
          semanticLabel: 'Pet avatar',
        ),
      );
      final transform = tester.widget<Transform>(find.byType(Transform));
      final storage = transform.transform.storage;
      expect(storage[0], 2);
      expect(storage[5], 2);
      expect(storage[12], 5);
      expect(storage[13], -3);
      expect(find.bySemanticsLabel('Pet avatar'), findsOneWidget);
    });
  });

  group('ChatAvatarImage model backends', () {
    testWidgets('DragonBones is detected, emotion resolved, poster shown', (
      tester,
    ) async {
      const path = '/operitapp/avatars/dragon1.image';
      final bridge = _AvatarBridge({
        path: utf8.encode(
          jsonEncode({
            'armature': [
              {
                'animation': [
                  {'name': 'idle'},
                  {'name': 'happy'},
                ],
              },
            ],
          }),
        ),
      });
      final unsupported = <ChatAvatarInspection>[];
      await tester.pumpWidget(
        MaterialApp(
          home: Center(
            child: SizedBox(
              width: 48,
              height: 48,
              child: ChatAvatarImage(
                avatarUri: path,
                fit: BoxFit.cover,
                emotion: AvatarEmotion.happy,
                posterUri: 'data:image/png;base64,${base64Encode(_png)}',
                onUnsupported: (inspection, source) =>
                    unsupported.add(inspection),
                clients: GeneratedCoreProxyClients(bridge),
              ),
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump();
      await tester.pump();
      expect(unsupported, hasLength(1));
      expect(unsupported.single.kind, ChatAvatarKind.dragonBones);
      expect(unsupported.single.animationNames, ['idle', 'happy']);
      expect(unsupported.single.rendererAvailable, isFalse);
      expect(find.byType(Image), findsOneWidget);
      expect(
        find.bySemanticsLabel(
          'DragonBones avatar, animation happy, renderer not available',
        ),
        findsOneWidget,
      );
    });

    testWidgets('glTF GLB is detected and trigger animation resolved', (
      tester,
    ) async {
      const path = '/operitapp/avatars/model1.glb';
      final bridge = _AvatarBridge({
        path: _glb(['idle', 'wave']),
      });
      final unsupported = <ChatAvatarInspection>[];
      await tester.pumpWidget(
        MaterialApp(
          home: Center(
            child: SizedBox(
              width: 48,
              height: 48,
              child: ChatAvatarImage(
                avatarUri: path,
                fit: BoxFit.cover,
                trigger: 'wave',
                onUnsupported: (inspection, source) =>
                    unsupported.add(inspection),
                clients: GeneratedCoreProxyClients(bridge),
              ),
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump();
      await tester.pump();
      expect(unsupported.single.kind, ChatAvatarKind.gltf);
      expect(unsupported.single.animationNames, ['idle', 'wave']);
      expect(
        find.bySemanticsLabel(
          'glTF avatar, animation wave, renderer not available',
        ),
        findsOneWidget,
      );
      // No poster means the default avatar, never a fake model render.
      expect(find.byType(Image), findsOneWidget);
    });
  });
}

/// Serves avatar bytes by path through the generated file contract.
class _AvatarBridge extends OperitRuntimeBridge {
  _AvatarBridge(this.files, {this.failPaths = const {}});

  final Map<String, Uint8List> files;
  final Set<String> failPaths;
  final paths = <String>[];

  @override
  Future<Uint8List> callBytes(CoreCallRequest request) async {
    expect(request.methodName, 'readFileBytes');
    final path = (request.args as Map)['path'] as String;
    paths.add(path);
    if (failPaths.contains(path) || !files.containsKey(path)) {
      throw StateError('Missing avatar file: $path');
    }
    return encodeCoreLink({'Ok': files[path]});
  }

  @override
  Future<CorePushSink> push(CorePushRequest request) =>
      throw UnimplementedError();

  @override
  Future<CoreEvent> watchSnapshot(CoreWatchRequest request) =>
      throw UnimplementedError();

  @override
  Stream<CoreEvent> watchStream(CoreWatchRequest request) =>
      throw UnimplementedError();
}

/// Fake video backend recording every option the widget applies.
class _VideoPlatform extends VideoPlayerPlatform {
  final sources = <DataSource>[];
  final looping = <bool>[];
  final volumes = <double>[];
  final speeds = <double>[];
  final plays = <int>[];
  final pauses = <int>[];
  final disposed = <int>[];
  final _events = <int, StreamController<VideoEvent>>{};

  void completeLatest() {
    final id = sources.length;
    _events[id]?.add(VideoEvent(eventType: VideoEventType.completed));
  }

  @override
  Future<void> init() async {}

  @override
  Future<int?> createWithOptions(VideoCreationOptions options) async {
    sources.add(options.dataSource);
    return sources.length;
  }

  @override
  Stream<VideoEvent> videoEventsFor(int playerId) {
    final controller = _events.putIfAbsent(
      playerId,
      () => StreamController<VideoEvent>(),
    );
    scheduleMicrotask(() {
      if (!controller.isClosed) {
        controller.add(
          VideoEvent(
            eventType: VideoEventType.initialized,
            duration: const Duration(seconds: 2),
            size: const Size(320, 320),
          ),
        );
      }
    });
    return controller.stream;
  }

  @override
  Future<void> dispose(int playerId) async {
    disposed.add(playerId);
    await _events[playerId]?.close();
  }

  @override
  Future<void> setLooping(int playerId, bool value) async => looping.add(value);

  @override
  Future<void> play(int playerId) async => plays.add(playerId);

  @override
  Future<void> pause(int playerId) async => pauses.add(playerId);

  @override
  Future<void> setVolume(int playerId, double volume) async =>
      volumes.add(volume);

  @override
  Future<void> setPlaybackSpeed(int playerId, double speed) async =>
      speeds.add(speed);

  @override
  Future<void> seekTo(int playerId, Duration position) async {}

  @override
  Future<Duration> getPosition(int playerId) async => Duration.zero;

  @override
  Widget buildViewWithOptions(VideoViewOptions options) => const SizedBox();
}
