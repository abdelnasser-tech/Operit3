import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/common/AvatarModelRenderer.dart';

/// Builds a one-triangle glTF with an embedded buffer, a red material,
/// and a translation animation moving the node from x 0 to x 2 in 1s.
Uint8List _triangleGltf() {
  final positions = Float32List.fromList([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  final times = Float32List.fromList([0, 1]);
  final translations = Float32List.fromList([0, 0, 0, 2, 0, 0]);
  final buffer = BytesBuilder()
    ..add(positions.buffer.asUint8List())
    ..add(times.buffer.asUint8List())
    ..add(translations.buffer.asUint8List());
  final bytes = buffer.toBytes();
  return utf8.encode(
    jsonEncode({
      'asset': {'version': '2.0'},
      'scene': 0,
      'scenes': [
        {
          'nodes': [0],
        },
      ],
      'nodes': [
        {'mesh': 0, 'name': 'root'},
      ],
      'meshes': [
        {
          'primitives': [
            {
              'attributes': {'POSITION': 0},
              'material': 0,
            },
          ],
        },
      ],
      'materials': [
        {
          'pbrMetallicRoughness': {
            'baseColorFactor': [1, 0, 0, 1],
          },
        },
      ],
      'buffers': [
        {
          'uri': 'data:application/octet-stream;base64,${base64Encode(bytes)}',
          'byteLength': bytes.length,
        },
      ],
      'bufferViews': [
        {'buffer': 0, 'byteOffset': 0, 'byteLength': 36},
        {'buffer': 0, 'byteOffset': 36, 'byteLength': 8},
        {'buffer': 0, 'byteOffset': 44, 'byteLength': 24},
      ],
      'accessors': [
        {'bufferView': 0, 'componentType': 5126, 'count': 3, 'type': 'VEC3'},
        {'bufferView': 1, 'componentType': 5126, 'count': 2, 'type': 'SCALAR'},
        {'bufferView': 2, 'componentType': 5126, 'count': 2, 'type': 'VEC3'},
      ],
      'animations': [
        {
          'name': 'idle',
          'samplers': [
            {'input': 1, 'output': 2, 'interpolation': 'LINEAR'},
          ],
          'channels': [
            {
              'sampler': 0,
              'target': {'node': 0, 'path': 'translation'},
            },
          ],
        },
      ],
    }),
  );
}

void main() {
  group('GltfAvatarModel', () {
    test('parses embedded buffer, material color and animation names', () {
      final model = GltfAvatarModel.parse(_triangleGltf());
      expect(model.animationNames, ['idle']);
      expect(model.animationDuration('idle'), 1);
      final triangles = model.pose(animation: 'idle');
      expect(triangles, hasLength(1));
      expect(triangles.single.a.x, 0);
      expect(triangles.single.b.x, 1);
      expect(triangles.single.c.y, 1);
      expect(triangles.single.color, const Color.fromARGB(255, 255, 0, 0));
    });

    test('interpolates translation animation and loops', () {
      final model = GltfAvatarModel.parse(_triangleGltf());
      final half = model.pose(animation: 'idle', timeSeconds: 0.5);
      expect(half.single.a.x, closeTo(1, 0.001));
      final looped = model.pose(animation: 'idle', timeSeconds: 1.5);
      expect(looped.single.a.x, closeTo(1, 0.001));
    });

    test('missing external buffer is an explicit format error', () {
      final bytes = utf8.encode(
        jsonEncode({
          'asset': {'version': '2.0'},
          'buffers': [
            {'uri': 'model.bin', 'byteLength': 4},
          ],
        }),
      );
      expect(GltfAvatarModel.externalBufferUris(bytes), ['model.bin']);
      expect(
        () => GltfAvatarModel.parse(bytes),
        throwsA(isA<AvatarModelFormatException>()),
      );
      final model = GltfAvatarModel.parse(
        bytes,
        externalBuffers: {'model.bin': Uint8List(4)},
      );
      expect(model.pose(), isEmpty);
    });

    test('bounds frame the bind pose', () {
      final model = GltfAvatarModel.parse(_triangleGltf());
      final bounds = model.bounds();
      expect(bounds.min.x, 0);
      expect(bounds.max.x, 1);
      expect(bounds.max.y, 1);
    });
  });

  group('DragonBonesAvatarModel', () {
    final skeleton = utf8.encode(
      jsonEncode({
        'frameRate': 24,
        'armature': [
          {
            'name': 'armature',
            'bone': [
              {
                'name': 'root',
                'transform': {'x': 10, 'y': 20},
              },
              {
                'name': 'arm',
                'parent': 'root',
                'transform': {'x': 5, 'y': 0, 'skX': 90, 'skY': 90},
              },
            ],
            'slot': [
              {'name': 'body', 'parent': 'root', 'displayIndex': 0},
              {'name': 'hand', 'parent': 'arm', 'displayIndex': 0},
            ],
            'skin': [
              {
                'slot': [
                  {
                    'name': 'body',
                    'display': [
                      {'name': 'body', 'type': 'image'},
                    ],
                  },
                  {
                    'name': 'hand',
                    'display': [
                      {'name': 'hand', 'type': 'image'},
                    ],
                  },
                ],
              },
            ],
            'animation': [
              {
                'name': 'idle',
                'duration': 24,
                'bone': [
                  {
                    'name': 'root',
                    'frame': [
                      {
                        'duration': 24,
                        'transform': {'x': 0, 'y': 0},
                      },
                      {
                        'duration': 0,
                        'transform': {'x': 24, 'y': 0},
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    );
    final atlas = utf8.encode(
      jsonEncode({
        'imagePath': 'model_tex.png',
        'SubTexture': [
          {
            'name': 'body',
            'x': 0,
            'y': 0,
            'width': 40,
            'height': 60,
            'frameX': 0,
            'frameY': 0,
            'frameWidth': 40,
            'frameHeight': 60,
          },
          {'name': 'hand', 'x': 40, 'y': 0, 'width': 10, 'height': 10},
        ],
      }),
    );

    test('poses image displays through the bone hierarchy', () {
      final model = DragonBonesAvatarModel.parse(skeleton, atlas);
      expect(model.animationNames, ['idle']);
      expect(model.animationDuration('idle'), 1);
      final items = model.pose(animation: 'idle');
      expect(items, hasLength(2));
      // Body is centered on the root bone at (10, 20).
      expect(items[0].transform.tx, 10);
      expect(items[0].transform.ty, 20);
      expect(items[0].localRect, const Rect.fromLTWH(-20, -30, 40, 60));
      expect(items[0].sourceRect, const Rect.fromLTWH(0, 0, 40, 60));
      // Hand bone inherits root translation plus its own offset.
      expect(items[1].transform.tx, 15);
      expect(items[1].transform.ty, 20);
    });

    test('interpolates bone animation timelines', () {
      final model = DragonBonesAvatarModel.parse(skeleton, atlas);
      final items = model.pose(animation: 'idle', timeSeconds: 0.5);
      expect(items[0].transform.tx, closeTo(22, 0.001));
    });

    test('binary or atlas-less input is an explicit format error', () {
      expect(
        () => DragonBonesAvatarModel.parse(
          Uint8List.fromList([0, 1, 2, 3]),
          atlas,
        ),
        throwsA(anything),
      );
      expect(
        () => DragonBonesAvatarModel.parse(
          skeleton,
          utf8.encode(jsonEncode({'imagePath': 'x.png'})),
        ),
        throwsA(isA<AvatarModelFormatException>()),
      );
    });
  });

  testWidgets('AvatarModelView paints a glTF model', (tester) async {
    final model = GltfAvatarModel.parse(_triangleGltf());
    await tester.pumpWidget(
      MaterialApp(
        home: Center(
          child: SizedBox(
            width: 64,
            height: 64,
            child: AvatarModelView(gltf: model, animation: 'idle'),
          ),
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.byType(CustomPaint), findsWidgets);
    expect(tester.takeException(), isNull);
  });
}
