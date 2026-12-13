// ignore_for_file: file_names

import 'dart:convert';
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

/// Software renderer for DragonBones and glTF chat avatars.
///
/// Operit 1 rendered DragonBones through a native OpenGL module and glTF
/// through a 3D engine; neither is bundled here. This renderer parses both
/// formats in Dart and paints them with Canvas instead:
///
/// DragonBones: skeleton JSON armature, bone hierarchy, slots, image and
/// mesh displays, texture atlas JSON, and bone and slot animation timelines
/// with linear interpolation. Binary .dbbin skeletons are not parsed.
///
/// glTF: GLB and JSON containers, embedded and sibling buffers, node
/// hierarchy, mesh primitives with base color factor and vertex colors,
/// skinning with inverse bind matrices, and translation, rotation and scale
/// animation channels. Texture images are not sampled; materials render
/// with their base color factor, so textured models keep their shape,
/// animation and flat colors rather than surface detail.
///
/// Parsing and pose evaluation are pure Dart so tests can verify geometry
/// without a widget. Painting sorts glTF triangles by depth and shades them
/// with a fixed directional light.
class AvatarModelFormatException implements Exception {
  const AvatarModelFormatException(this.message);

  final String message;

  @override
  String toString() => 'AvatarModelFormatException: $message';
}

/// Minimal 3D vector for glTF pose evaluation.
class AvatarVec3 {
  const AvatarVec3(this.x, this.y, this.z);

  final double x;
  final double y;
  final double z;

  AvatarVec3 operator +(AvatarVec3 other) =>
      AvatarVec3(x + other.x, y + other.y, z + other.z);

  AvatarVec3 operator -(AvatarVec3 other) =>
      AvatarVec3(x - other.x, y - other.y, z - other.z);

  AvatarVec3 scale(double factor) =>
      AvatarVec3(x * factor, y * factor, z * factor);

  double dot(AvatarVec3 other) => x * other.x + y * other.y + z * other.z;

  AvatarVec3 cross(AvatarVec3 other) => AvatarVec3(
    y * other.z - z * other.y,
    z * other.x - x * other.z,
    x * other.y - y * other.x,
  );

  double get length => math.sqrt(dot(this));

  AvatarVec3 normalized() {
    final len = length;
    return len == 0 ? const AvatarVec3(0, 0, 1) : scale(1 / len);
  }
}

/// Column-major 4x4 matrix, the glTF storage order.
class AvatarMat4 {
  AvatarMat4(this.values);

  factory AvatarMat4.identity() => AvatarMat4(
    Float64List.fromList([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  );

  factory AvatarMat4.fromList(List<dynamic> raw) {
    if (raw.length != 16) {
      throw const AvatarModelFormatException('Matrix must have 16 values');
    }
    return AvatarMat4(
      Float64List.fromList([
        for (final value in raw) (value as num).toDouble(),
      ]),
    );
  }

  factory AvatarMat4.fromTrs(
    List<double> translation,
    List<double> rotation,
    List<double> scale,
  ) {
    final x = rotation[0], y = rotation[1], z = rotation[2], w = rotation[3];
    final xx = x * x, yy = y * y, zz = z * z;
    final xy = x * y, xz = x * z, yz = y * z;
    final wx = w * x, wy = w * y, wz = w * z;
    final sx = scale[0], sy = scale[1], sz = scale[2];
    return AvatarMat4(
      Float64List.fromList([
        (1 - 2 * (yy + zz)) * sx,
        2 * (xy + wz) * sx,
        2 * (xz - wy) * sx,
        0,
        2 * (xy - wz) * sy,
        (1 - 2 * (xx + zz)) * sy,
        2 * (yz + wx) * sy,
        0,
        2 * (xz + wy) * sz,
        2 * (yz - wx) * sz,
        (1 - 2 * (xx + yy)) * sz,
        0,
        translation[0],
        translation[1],
        translation[2],
        1,
      ]),
    );
  }

  final Float64List values;

  AvatarMat4 operator *(AvatarMat4 other) {
    final a = values, b = other.values;
    final out = Float64List(16);
    for (var column = 0; column < 4; column++) {
      for (var row = 0; row < 4; row++) {
        var sum = 0.0;
        for (var k = 0; k < 4; k++) {
          sum += a[k * 4 + row] * b[column * 4 + k];
        }
        out[column * 4 + row] = sum;
      }
    }
    return AvatarMat4(out);
  }

  AvatarVec3 transformPoint(AvatarVec3 point) {
    final v = values;
    final w = v[3] * point.x + v[7] * point.y + v[11] * point.z + v[15];
    final invW = w == 0 ? 1.0 : 1 / w;
    return AvatarVec3(
      (v[0] * point.x + v[4] * point.y + v[8] * point.z + v[12]) * invW,
      (v[1] * point.x + v[5] * point.y + v[9] * point.z + v[13]) * invW,
      (v[2] * point.x + v[6] * point.y + v[10] * point.z + v[14]) * invW,
    );
  }

  AvatarVec3 transformDirection(AvatarVec3 direction) {
    final v = values;
    return AvatarVec3(
      v[0] * direction.x + v[4] * direction.y + v[8] * direction.z,
      v[1] * direction.x + v[5] * direction.y + v[9] * direction.z,
      v[2] * direction.x + v[6] * direction.y + v[10] * direction.z,
    );
  }
}

/// One posed glTF triangle in model space with its flat color.
class AvatarTriangle {
  const AvatarTriangle(this.a, this.b, this.c, this.color);

  final AvatarVec3 a;
  final AvatarVec3 b;
  final AvatarVec3 c;
  final Color color;
}

/// Axis-aligned bounds of a posed model, used to frame the camera.
class AvatarBounds {
  const AvatarBounds(this.min, this.max);

  final AvatarVec3 min;
  final AvatarVec3 max;

  AvatarVec3 get center =>
      AvatarVec3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);

  double get radius {
    final extent = max - min;
    final radius = extent.length / 2;
    return radius == 0 ? 1 : radius;
  }
}

List<double> _doubleList(Object? raw, List<double> fallback) {
  if (raw is! List) return List.of(fallback);
  return [
    for (var i = 0; i < fallback.length; i++)
      i < raw.length && raw[i] is num
          ? (raw[i] as num).toDouble()
          : fallback[i],
  ];
}

double _num(Object? raw, double fallback) =>
    raw is num ? raw.toDouble() : fallback;

int _int(Object? raw, int fallback) => raw is num ? raw.toInt() : fallback;

/// Parsed glTF model ready for pose evaluation.
class GltfAvatarModel {
  GltfAvatarModel._(this._json, this._buffers, this.animationNames);

  final Map<String, dynamic> _json;
  final List<Uint8List> _buffers;
  final List<String> animationNames;

  /// Parses GLB or glTF JSON bytes. External buffer URIs resolve through
  /// [externalBuffers] keyed by the URI as written in the model; the caller
  /// loads sibling files first so parsing stays synchronous and testable.
  factory GltfAvatarModel.parse(
    Uint8List bytes, {
    Map<String, Uint8List> externalBuffers = const {},
  }) {
    Map<String, dynamic> json;
    Uint8List? binaryChunk;
    if (bytes.length >= 12 &&
        bytes[0] == 0x67 &&
        bytes[1] == 0x6c &&
        bytes[2] == 0x54 &&
        bytes[3] == 0x46) {
      final data = ByteData.sublistView(bytes);
      final version = data.getUint32(4, Endian.little);
      if (version != 2) {
        throw AvatarModelFormatException('Unsupported GLB version $version');
      }
      var offset = 12;
      Map<String, dynamic>? parsedJson;
      while (offset + 8 <= bytes.length) {
        final length = data.getUint32(offset, Endian.little);
        final type = data.getUint32(offset + 4, Endian.little);
        final start = offset + 8;
        if (start + length > bytes.length) {
          throw const AvatarModelFormatException('Truncated GLB chunk');
        }
        if (type == 0x4e4f534a) {
          parsedJson =
              jsonDecode(utf8.decode(bytes.sublist(start, start + length)))
                  as Map<String, dynamic>;
        } else if (type == 0x004e4942) {
          binaryChunk = Uint8List.sublistView(bytes, start, start + length);
        }
        offset = start + length;
      }
      if (parsedJson == null) {
        throw const AvatarModelFormatException('GLB has no JSON chunk');
      }
      json = parsedJson;
    } else {
      final decoded = jsonDecode(utf8.decode(bytes));
      if (decoded is! Map<String, dynamic>) {
        throw const AvatarModelFormatException('glTF JSON is not an object');
      }
      json = decoded;
    }
    final buffers = <Uint8List>[];
    for (final entry in (json['buffers'] as List? ?? const [])) {
      final buffer = entry as Map;
      final uri = buffer['uri'] as String?;
      if (uri == null) {
        if (binaryChunk == null) {
          throw const AvatarModelFormatException(
            'glTF buffer has no URI and no GLB binary chunk',
          );
        }
        buffers.add(binaryChunk);
      } else if (uri.startsWith('data:')) {
        buffers.add(UriData.parse(uri).contentAsBytes());
      } else {
        final external =
            externalBuffers[uri] ?? externalBuffers[Uri.decodeComponent(uri)];
        if (external == null) {
          throw AvatarModelFormatException(
            'glTF external buffer not loaded: $uri',
          );
        }
        buffers.add(external);
      }
    }
    final names = <String>[
      for (final animation in (json['animations'] as List? ?? const []))
        if (animation is Map && animation['name'] is String)
          animation['name'] as String,
    ];
    return GltfAvatarModel._(json, buffers, names);
  }

  /// External buffer URIs the caller must load before parsing JSON models.
  static List<String> externalBufferUris(Uint8List bytes) {
    try {
      final decoded = jsonDecode(utf8.decode(bytes));
      if (decoded is! Map) return const [];
      return [
        for (final entry in (decoded['buffers'] as List? ?? const []))
          if (entry is Map &&
              entry['uri'] is String &&
              !(entry['uri'] as String).startsWith('data:'))
            entry['uri'] as String,
      ];
    } on FormatException {
      return const [];
    }
  }

  /// Duration of an animation in seconds, or zero for a static pose.
  double animationDuration(String? name) {
    final animation = _animation(name);
    if (animation == null) return 0;
    var duration = 0.0;
    for (final sampler in (animation['samplers'] as List? ?? const [])) {
      final times = _accessorValues(_int((sampler as Map)['input'], -1), 1);
      if (times.isNotEmpty) duration = math.max(duration, times.last);
    }
    return duration;
  }

  Map? _animation(String? name) {
    final animations = _json['animations'] as List? ?? const [];
    if (animations.isEmpty) return null;
    for (final animation in animations) {
      if (animation is Map && animation['name'] == name) return animation;
    }
    return animations.first as Map;
  }

  List<double> _accessorValues(int accessorIndex, int components) {
    final accessors = _json['accessors'] as List? ?? const [];
    if (accessorIndex < 0 || accessorIndex >= accessors.length) {
      throw AvatarModelFormatException('Missing accessor $accessorIndex');
    }
    final accessor = accessors[accessorIndex] as Map;
    final count = _int(accessor['count'], 0);
    final componentType = _int(accessor['componentType'], 5126);
    final typeComponents = switch (accessor['type']) {
      'SCALAR' => 1,
      'VEC2' => 2,
      'VEC3' => 3,
      'VEC4' => 4,
      'MAT4' => 16,
      _ => components,
    };
    final viewIndex = accessor['bufferView'];
    if (viewIndex is! num) return List.filled(count * typeComponents, 0);
    final views = _json['bufferViews'] as List? ?? const [];
    final view = views[viewIndex.toInt()] as Map;
    final buffer = _buffers[_int(view['buffer'], 0)];
    final viewOffset = _int(view['byteOffset'], 0);
    final accessorOffset = _int(accessor['byteOffset'], 0);
    final componentSize = switch (componentType) {
      5120 || 5121 => 1,
      5122 || 5123 => 2,
      5125 || 5126 => 4,
      _ => throw AvatarModelFormatException(
        'Unsupported accessor componentType $componentType',
      ),
    };
    final stride = _int(view['byteStride'], componentSize * typeComponents);
    final normalized = accessor['normalized'] == true;
    final data = ByteData.sublistView(buffer);
    final out = List<double>.filled(count * typeComponents, 0);
    for (var i = 0; i < count; i++) {
      for (var c = 0; c < typeComponents; c++) {
        final offset =
            viewOffset + accessorOffset + i * stride + c * componentSize;
        if (offset + componentSize > buffer.length) {
          throw const AvatarModelFormatException('Accessor reads past buffer');
        }
        out[i * typeComponents + c] = switch (componentType) {
          5120 =>
            normalized
                ? math.max(data.getInt8(offset) / 127, -1)
                : data.getInt8(offset).toDouble(),
          5121 =>
            normalized
                ? data.getUint8(offset) / 255
                : data.getUint8(offset).toDouble(),
          5122 =>
            normalized
                ? math.max(data.getInt16(offset, Endian.little) / 32767, -1)
                : data.getInt16(offset, Endian.little).toDouble(),
          5123 =>
            normalized
                ? data.getUint16(offset, Endian.little) / 65535
                : data.getUint16(offset, Endian.little).toDouble(),
          5125 => data.getUint32(offset, Endian.little).toDouble(),
          _ => data.getFloat32(offset, Endian.little),
        };
      }
    }
    return out;
  }

  /// Evaluates the pose at [timeSeconds] into model-space triangles.
  List<AvatarTriangle> pose({String? animation, double timeSeconds = 0}) {
    final nodes = _json['nodes'] as List? ?? const [];
    final translations = <List<double>>[];
    final rotations = <List<double>>[];
    final scales = <List<double>>[];
    final matrices = <AvatarMat4?>[];
    for (final entry in nodes) {
      final node = entry as Map;
      translations.add(_doubleList(node['translation'], const [0, 0, 0]));
      rotations.add(_doubleList(node['rotation'], const [0, 0, 0, 1]));
      scales.add(_doubleList(node['scale'], const [1, 1, 1]));
      matrices.add(
        node['matrix'] is List
            ? AvatarMat4.fromList(node['matrix'] as List)
            : null,
      );
    }
    final anim = _animation(animation);
    if (anim != null) {
      final duration = animationDuration(animation);
      final time = duration > 0 ? timeSeconds % duration : 0.0;
      final samplers = anim['samplers'] as List? ?? const [];
      for (final channelEntry in (anim['channels'] as List? ?? const [])) {
        final channel = channelEntry as Map;
        final target = channel['target'] as Map? ?? const {};
        final nodeIndex = _int(target['node'], -1);
        if (nodeIndex < 0 || nodeIndex >= nodes.length) continue;
        final sampler = samplers[_int(channel['sampler'], 0)] as Map;
        final path = target['path'] as String?;
        final components = path == 'rotation' ? 4 : 3;
        final value = _sampleSampler(sampler, time, components);
        switch (path) {
          case 'translation':
            translations[nodeIndex] = value;
          case 'rotation':
            rotations[nodeIndex] = value;
          case 'scale':
            scales[nodeIndex] = value;
        }
        matrices[nodeIndex] = null;
      }
    }
    final world = List<AvatarMat4?>.filled(nodes.length, null);
    AvatarMat4 worldOf(int index, Set<int> visiting) {
      final cached = world[index];
      if (cached != null) return cached;
      if (!visiting.add(index)) return AvatarMat4.identity();
      var local =
          matrices[index] ??
          AvatarMat4.fromTrs(
            translations[index],
            rotations[index],
            scales[index],
          );
      // Parent links are derived from children lists below.
      final parent = _parents[index];
      if (parent != null) local = worldOf(parent, visiting) * local;
      visiting.remove(index);
      world[index] = local;
      return local;
    }

    _buildParents(nodes);
    final triangles = <AvatarTriangle>[];
    final scenes = _json['scenes'] as List? ?? const [];
    final sceneIndex = _int(_json['scene'], 0);
    final roots = scenes.isNotEmpty && sceneIndex < scenes.length
        ? ((scenes[sceneIndex] as Map)['nodes'] as List? ?? const [])
        : [for (var i = 0; i < nodes.length; i++) i];
    void visit(int index) {
      final node = nodes[index] as Map;
      final meshIndex = node['mesh'];
      if (meshIndex is num) {
        _emitMesh(
          meshIndex.toInt(),
          worldOf(index, <int>{}),
          node['skin'] is num ? (node['skin'] as num).toInt() : null,
          (joint) => worldOf(joint, <int>{}),
          triangles,
        );
      }
      for (final child in (node['children'] as List? ?? const [])) {
        visit((child as num).toInt());
      }
    }

    for (final root in roots) {
      visit((root as num).toInt());
    }
    return triangles;
  }

  final Map<int, int> _parents = {};

  void _buildParents(List<dynamic> nodes) {
    _parents.clear();
    for (var i = 0; i < nodes.length; i++) {
      for (final child
          in ((nodes[i] as Map)['children'] as List? ?? const [])) {
        _parents[(child as num).toInt()] = i;
      }
    }
  }

  List<double> _sampleSampler(Map sampler, double time, int components) {
    final times = _accessorValues(_int(sampler['input'], -1), 1);
    final values = _accessorValues(_int(sampler['output'], -1), components);
    if (times.isEmpty) return List.filled(components, 0);
    final cubic = sampler['interpolation'] == 'CUBICSPLINE';
    final stride = cubic ? components * 3 : components;
    List<double> at(int frame) {
      final start = frame * stride + (cubic ? components : 0);
      return values.sublist(start, start + components);
    }

    if (time <= times.first) return at(0);
    if (time >= times.last) return at(times.length - 1);
    var frame = 0;
    while (frame + 1 < times.length && times[frame + 1] < time) {
      frame++;
    }
    final span = times[frame + 1] - times[frame];
    final t = span == 0 ? 0.0 : (time - times[frame]) / span;
    final a = at(frame);
    final b = at(frame + 1);
    if (sampler['interpolation'] == 'STEP') return a;
    if (components == 4) {
      // Quaternion slerp.
      var dot = 0.0;
      for (var i = 0; i < 4; i++) {
        dot += a[i] * b[i];
      }
      final sign = dot < 0 ? -1.0 : 1.0;
      dot = dot.abs().clamp(-1, 1);
      if (dot > 0.9995) {
        return _normalizeQuaternion([
          for (var i = 0; i < 4; i++) a[i] + (sign * b[i] - a[i]) * t,
        ]);
      }
      final theta = math.acos(dot);
      final sinTheta = math.sin(theta);
      final wa = math.sin((1 - t) * theta) / sinTheta;
      final wb = sign * math.sin(t * theta) / sinTheta;
      return [for (var i = 0; i < 4; i++) wa * a[i] + wb * b[i]];
    }
    return [for (var i = 0; i < components; i++) a[i] + (b[i] - a[i]) * t];
  }

  List<double> _normalizeQuaternion(List<double> q) {
    final length = math.sqrt(q.fold(0.0, (sum, v) => sum + v * v));
    return length == 0 ? const [0, 0, 0, 1] : [for (final v in q) v / length];
  }

  void _emitMesh(
    int meshIndex,
    AvatarMat4 nodeWorld,
    int? skinIndex,
    AvatarMat4 Function(int joint) jointWorld,
    List<AvatarTriangle> out,
  ) {
    final meshes = _json['meshes'] as List? ?? const [];
    if (meshIndex < 0 || meshIndex >= meshes.length) return;
    List<AvatarMat4>? skinMatrices;
    List<int>? joints;
    if (skinIndex != null) {
      final skins = _json['skins'] as List? ?? const [];
      if (skinIndex < skins.length) {
        final skin = skins[skinIndex] as Map;
        joints = [
          for (final joint in (skin['joints'] as List? ?? const []))
            (joint as num).toInt(),
        ];
        final inverseBind = skin['inverseBindMatrices'] is num
            ? _accessorValues((skin['inverseBindMatrices'] as num).toInt(), 16)
            : null;
        skinMatrices = [
          for (var i = 0; i < joints.length; i++)
            jointWorld(joints[i]) *
                (inverseBind == null
                    ? AvatarMat4.identity()
                    : AvatarMat4(
                        Float64List.fromList(
                          inverseBind.sublist(i * 16, i * 16 + 16),
                        ),
                      )),
        ];
      }
    }
    final materials = _json['materials'] as List? ?? const [];
    for (final primitiveEntry
        in ((meshes[meshIndex] as Map)['primitives'] as List? ?? const [])) {
      final primitive = primitiveEntry as Map;
      final mode = _int(primitive['mode'], 4);
      if (mode != 4 && mode != 5 && mode != 6) continue;
      final attributes = primitive['attributes'] as Map? ?? const {};
      if (attributes['POSITION'] is! num) continue;
      final positions = _accessorValues(
        (attributes['POSITION'] as num).toInt(),
        3,
      );
      final vertexCount = positions.length ~/ 3;
      final colors = attributes['COLOR_0'] is num
          ? _accessorValues((attributes['COLOR_0'] as num).toInt(), 4)
          : null;
      final colorComponents = colors == null
          ? 0
          : (colors.length ~/ math.max(vertexCount, 1));
      final jointIndices = attributes['JOINTS_0'] is num
          ? _accessorValues((attributes['JOINTS_0'] as num).toInt(), 4)
          : null;
      final weights = attributes['WEIGHTS_0'] is num
          ? _accessorValues((attributes['WEIGHTS_0'] as num).toInt(), 4)
          : null;
      var baseColor = const [1.0, 1.0, 1.0, 1.0];
      final materialIndex = primitive['material'];
      if (materialIndex is num && materialIndex.toInt() < materials.length) {
        final material = materials[materialIndex.toInt()] as Map;
        final pbr = material['pbrMetallicRoughness'] as Map?;
        if (pbr?['baseColorFactor'] is List) {
          baseColor = _doubleList(pbr!['baseColorFactor'], baseColor);
        }
      }
      AvatarVec3 vertexAt(int index) {
        final point = AvatarVec3(
          positions[index * 3],
          positions[index * 3 + 1],
          positions[index * 3 + 2],
        );
        if (skinMatrices != null && jointIndices != null && weights != null) {
          var result = const AvatarVec3(0, 0, 0);
          var totalWeight = 0.0;
          for (var k = 0; k < 4; k++) {
            final weight = weights[index * 4 + k];
            final joint = jointIndices[index * 4 + k].toInt();
            if (weight == 0 || joint < 0 || joint >= skinMatrices.length) {
              continue;
            }
            result =
                result +
                skinMatrices[joint].transformPoint(point).scale(weight);
            totalWeight += weight;
          }
          if (totalWeight > 0) return result;
        }
        return nodeWorld.transformPoint(point);
      }

      Color colorAt(int index) {
        var r = baseColor[0], g = baseColor[1], b = baseColor[2];
        var a = baseColor[3];
        if (colors != null && colorComponents >= 3) {
          r *= colors[index * colorComponents];
          g *= colors[index * colorComponents + 1];
          b *= colors[index * colorComponents + 2];
          if (colorComponents >= 4) a *= colors[index * colorComponents + 3];
        }
        return Color.fromARGB(
          (a.clamp(0, 1) * 255).round(),
          (r.clamp(0, 1) * 255).round(),
          (g.clamp(0, 1) * 255).round(),
          (b.clamp(0, 1) * 255).round(),
        );
      }

      final indices = primitive['indices'] is num
          ? _accessorValues(
              (primitive['indices'] as num).toInt(),
              1,
            ).map((value) => value.toInt()).toList()
          : [for (var i = 0; i < vertexCount; i++) i];
      void emit(int a, int b, int c) {
        if (a < 0 || b < 0 || c < 0) return;
        if (a >= vertexCount || b >= vertexCount || c >= vertexCount) return;
        out.add(
          AvatarTriangle(vertexAt(a), vertexAt(b), vertexAt(c), colorAt(a)),
        );
      }

      if (mode == 4) {
        for (var i = 0; i + 2 < indices.length; i += 3) {
          emit(indices[i], indices[i + 1], indices[i + 2]);
        }
      } else if (mode == 5) {
        for (var i = 0; i + 2 < indices.length; i++) {
          if (i.isEven) {
            emit(indices[i], indices[i + 1], indices[i + 2]);
          } else {
            emit(indices[i + 1], indices[i], indices[i + 2]);
          }
        }
      } else {
        for (var i = 1; i + 1 < indices.length; i++) {
          emit(indices[0], indices[i], indices[i + 1]);
        }
      }
    }
  }

  /// Bounds of the bind pose, for camera framing.
  AvatarBounds bounds({String? animation}) =>
      boundsOfTriangles(pose(animation: animation));
}

/// Bounds covering every triangle vertex.
AvatarBounds boundsOfTriangles(List<AvatarTriangle> triangles) {
  if (triangles.isEmpty) {
    return const AvatarBounds(AvatarVec3(-1, -1, -1), AvatarVec3(1, 1, 1));
  }
  var minX = double.infinity, minY = double.infinity, minZ = double.infinity;
  var maxX = -double.infinity, maxY = -double.infinity, maxZ = -double.infinity;
  for (final triangle in triangles) {
    for (final point in [triangle.a, triangle.b, triangle.c]) {
      minX = math.min(minX, point.x);
      minY = math.min(minY, point.y);
      minZ = math.min(minZ, point.z);
      maxX = math.max(maxX, point.x);
      maxY = math.max(maxY, point.y);
      maxZ = math.max(maxZ, point.z);
    }
  }
  return AvatarBounds(
    AvatarVec3(minX, minY, minZ),
    AvatarVec3(maxX, maxY, maxZ),
  );
}

/// 2D affine transform for DragonBones bones and displays.
class AvatarAffine {
  const AvatarAffine(this.a, this.b, this.c, this.d, this.tx, this.ty);

  static const identity = AvatarAffine(1, 0, 0, 1, 0, 0);

  final double a, b, c, d, tx, ty;

  AvatarAffine operator *(AvatarAffine other) => AvatarAffine(
    a * other.a + c * other.b,
    b * other.a + d * other.b,
    a * other.c + c * other.d,
    b * other.c + d * other.d,
    a * other.tx + c * other.ty + tx,
    b * other.tx + d * other.ty + ty,
  );

  Offset transform(Offset point) => Offset(
    a * point.dx + c * point.dy + tx,
    b * point.dx + d * point.dy + ty,
  );
}

AvatarAffine _dragonBonesTransform(Map? raw) {
  if (raw == null) return AvatarAffine.identity;
  final x = _num(raw['x'], 0);
  final y = _num(raw['y'], 0);
  final skX = _num(raw['skX'], 0) * math.pi / 180;
  final skY = _num(raw['skY'], 0) * math.pi / 180;
  final scX = _num(raw['scX'], 1);
  final scY = _num(raw['scY'], 1);
  return AvatarAffine(
    math.cos(skY) * scX,
    math.sin(skY) * scX,
    -math.sin(skX) * scY,
    math.cos(skX) * scY,
    x,
    y,
  );
}

/// One posed DragonBones display ready to paint.
class DragonBonesDrawItem {
  const DragonBonesDrawItem({
    required this.sourceRect,
    required this.transform,
    required this.localRect,
    this.meshVertices,
    this.meshUvs,
    this.meshTriangles,
  });

  /// Rectangle inside the texture atlas.
  final Rect sourceRect;

  /// Bone and display transform into armature space.
  final AvatarAffine transform;

  /// Destination rectangle in display local space for image displays.
  final Rect localRect;

  /// Mesh vertices in display local space, when this is a mesh display.
  final List<Offset>? meshVertices;
  final List<Offset>? meshUvs;
  final List<int>? meshTriangles;

  bool get isMesh => meshVertices != null;
}

/// Parsed DragonBones skeleton and texture atlas.
class DragonBonesAvatarModel {
  DragonBonesAvatarModel._(
    this._armature,
    this._subTextures,
    this.animationNames,
  );

  final Map _armature;
  final Map<String, Map> _subTextures;
  final List<String> animationNames;

  /// Parses skeleton JSON plus texture atlas JSON bytes.
  factory DragonBonesAvatarModel.parse(
    Uint8List skeletonBytes,
    Uint8List atlasBytes,
  ) {
    final skeleton = jsonDecode(utf8.decode(skeletonBytes));
    if (skeleton is! Map || skeleton['armature'] is! List) {
      throw const AvatarModelFormatException(
        'DragonBones skeleton JSON has no armature list; binary .dbbin skeletons are not supported',
      );
    }
    final armatures = skeleton['armature'] as List;
    if (armatures.isEmpty) {
      throw const AvatarModelFormatException(
        'DragonBones skeleton has no armature',
      );
    }
    final armature = armatures.first as Map;
    final atlas = jsonDecode(utf8.decode(atlasBytes));
    if (atlas is! Map || atlas['SubTexture'] is! List) {
      throw const AvatarModelFormatException(
        'DragonBones texture atlas JSON has no SubTexture list',
      );
    }
    final subTextures = <String, Map>{
      for (final entry in atlas['SubTexture'] as List)
        if (entry is Map && entry['name'] is String)
          entry['name'] as String: entry,
    };
    final names = <String>[
      for (final animation in (armature['animation'] as List? ?? const []))
        if (animation is Map && animation['name'] is String)
          animation['name'] as String,
    ];
    return DragonBonesAvatarModel._(armature, subTextures, names);
  }

  double get _frameRate => _num(_armature['frameRate'], 24);

  Map? _animation(String? name) {
    final animations = _armature['animation'] as List? ?? const [];
    if (animations.isEmpty) return null;
    for (final animation in animations) {
      if (animation is Map && animation['name'] == name) return animation;
    }
    return animations.first as Map;
  }

  /// Duration of an animation in seconds.
  double animationDuration(String? name) {
    final animation = _animation(name);
    if (animation == null) return 0;
    return _num(animation['duration'], 0) / _frameRate;
  }

  /// Evaluates the pose at [timeSeconds] into draw items in slot order.
  List<DragonBonesDrawItem> pose({String? animation, double timeSeconds = 0}) {
    final bones = <String, Map>{};
    final boneOrder = <String>[];
    for (final entry in (_armature['bone'] as List? ?? const [])) {
      final bone = entry as Map;
      final name = bone['name'] as String;
      bones[name] = bone;
      boneOrder.add(name);
    }
    final anim = _animation(animation);
    final durationFrames = anim == null ? 0.0 : _num(anim['duration'], 0);
    final frame = durationFrames > 0
        ? (timeSeconds * _frameRate) % durationFrames
        : 0.0;
    final boneOffsets = <String, Map>{};
    final slotDisplay = <String, int>{};
    if (anim != null) {
      for (final timeline in (anim['bone'] as List? ?? const [])) {
        final entry = timeline as Map;
        boneOffsets[entry['name'] as String] = _sampleTimeline(
          entry['frame'] as List? ?? const [],
          frame,
          durationFrames,
        );
      }
      for (final timeline in (anim['slot'] as List? ?? const [])) {
        final entry = timeline as Map;
        final sampled = _sampleTimeline(
          entry['frame'] as List? ?? const [],
          frame,
          durationFrames,
        );
        if (sampled['displayIndex'] is num) {
          slotDisplay[entry['name'] as String] =
              (sampled['displayIndex'] as num).toInt();
        }
      }
    }
    final world = <String, AvatarAffine>{};
    AvatarAffine worldOf(String name, Set<String> visiting) {
      final cached = world[name];
      if (cached != null) return cached;
      final bone = bones[name];
      if (bone == null || !visiting.add(name)) return AvatarAffine.identity;
      var local = _dragonBonesTransform(bone['transform'] as Map?);
      final offset = boneOffsets[name];
      if (offset != null && offset['transform'] is Map) {
        local = local * _dragonBonesTransform(offset['transform'] as Map);
      }
      final parent = bone['parent'] as String?;
      final result = parent == null ? local : worldOf(parent, visiting) * local;
      visiting.remove(name);
      world[name] = result;
      return result;
    }

    final skinSlots = <String, List<dynamic>>{};
    final skins = _armature['skin'] as List? ?? const [];
    if (skins.isNotEmpty) {
      for (final entry in ((skins.first as Map)['slot'] as List? ?? const [])) {
        final slot = entry as Map;
        skinSlots[slot['name'] as String] =
            slot['display'] as List? ?? const [];
      }
    }
    final items = <DragonBonesDrawItem>[];
    for (final entry in (_armature['slot'] as List? ?? const [])) {
      final slot = entry as Map;
      final slotName = slot['name'] as String;
      final displays = skinSlots[slotName] ?? const [];
      if (displays.isEmpty) continue;
      final displayIndex =
          slotDisplay[slotName] ?? _int(slot['displayIndex'], 0);
      if (displayIndex < 0 || displayIndex >= displays.length) continue;
      final display = displays[displayIndex] as Map;
      final type = display['type'] as String? ?? 'image';
      if (type != 'image' && type != 'mesh') continue;
      final textureName =
          (display['path'] as String?) ??
          (display['name'] as String?) ??
          slotName;
      final subTexture = _subTextures[textureName];
      if (subTexture == null) continue;
      final sourceRect = Rect.fromLTWH(
        _num(subTexture['x'], 0),
        _num(subTexture['y'], 0),
        _num(subTexture['width'], 0),
        _num(subTexture['height'], 0),
      );
      if (sourceRect.width <= 0 || sourceRect.height <= 0) continue;
      final parentBone = slot['parent'] as String?;
      final boneWorld = parentBone == null
          ? AvatarAffine.identity
          : worldOf(parentBone, <String>{});
      final transform =
          boneWorld * _dragonBonesTransform(display['transform'] as Map?);
      final pivot = display['pivot'] as Map?;
      final pivotX = _num(pivot?['x'], 0.5);
      final pivotY = _num(pivot?['y'], 0.5);
      final frameWidth = _num(subTexture['frameWidth'], sourceRect.width);
      final frameHeight = _num(subTexture['frameHeight'], sourceRect.height);
      final frameX = _num(subTexture['frameX'], 0);
      final frameY = _num(subTexture['frameY'], 0);
      final localRect = Rect.fromLTWH(
        -pivotX * frameWidth - frameX,
        -pivotY * frameHeight - frameY,
        sourceRect.width,
        sourceRect.height,
      );
      if (type == 'mesh' && display['vertices'] is List) {
        final rawVertices = display['vertices'] as List;
        final rawUvs = display['uvs'] as List? ?? const [];
        final rawTriangles = display['triangles'] as List? ?? const [];
        items.add(
          DragonBonesDrawItem(
            sourceRect: sourceRect,
            transform: transform,
            localRect: localRect,
            meshVertices: [
              for (var i = 0; i + 1 < rawVertices.length; i += 2)
                Offset(_num(rawVertices[i], 0), _num(rawVertices[i + 1], 0)),
            ],
            meshUvs: [
              for (var i = 0; i + 1 < rawUvs.length; i += 2)
                Offset(
                  sourceRect.left + _num(rawUvs[i], 0) * sourceRect.width,
                  sourceRect.top + _num(rawUvs[i + 1], 0) * sourceRect.height,
                ),
            ],
            meshTriangles: [for (final index in rawTriangles) _int(index, 0)],
          ),
        );
      } else {
        items.add(
          DragonBonesDrawItem(
            sourceRect: sourceRect,
            transform: transform,
            localRect: localRect,
          ),
        );
      }
    }
    return items;
  }

  /// Samples a keyframe timeline at a frame position, interpolating the
  /// transform between keyframes. The last keyframe wraps to the first.
  Map _sampleTimeline(List<dynamic> frames, double frame, double duration) {
    if (frames.isEmpty) return const {};
    var start = 0.0;
    for (var i = 0; i < frames.length; i++) {
      final keyframe = frames[i] as Map;
      final length = _num(keyframe['duration'], 0);
      final isLast = i == frames.length - 1;
      if (frame < start + length || isLast) {
        final next = frames[(i + 1) % frames.length] as Map;
        final t = length <= 0 ? 0.0 : ((frame - start) / length).clamp(0, 1);
        final from = keyframe['transform'] as Map?;
        final to = next['transform'] as Map?;
        final result = <String, dynamic>{...keyframe};
        if (from != null || to != null) {
          double lerp(String key, double fallback) {
            final a = _num(from?[key], fallback);
            final b = _num(to?[key], fallback);
            return a + (b - a) * t;
          }

          result['transform'] = {
            'x': lerp('x', 0),
            'y': lerp('y', 0),
            'skX': lerp('skX', 0),
            'skY': lerp('skY', 0),
            'scX': lerp('scX', 1),
            'scY': lerp('scY', 1),
          };
        }
        return result;
      }
      start += length;
    }
    return frames.last as Map;
  }

  /// Bounds of the bind pose in armature space.
  Rect bounds({String? animation}) {
    final items = pose(animation: animation);
    if (items.isEmpty) return const Rect.fromLTWH(-50, -50, 100, 100);
    var rect = _itemBounds(items.first);
    for (final item in items.skip(1)) {
      rect = rect.expandToInclude(_itemBounds(item));
    }
    return rect;
  }

  Rect _itemBounds(DragonBonesDrawItem item) {
    final points = item.isMesh
        ? item.meshVertices!
        : [
            item.localRect.topLeft,
            item.localRect.topRight,
            item.localRect.bottomRight,
            item.localRect.bottomLeft,
          ];
    var minX = double.infinity, minY = double.infinity;
    var maxX = -double.infinity, maxY = -double.infinity;
    for (final point in points) {
      final transformed = item.transform.transform(point);
      minX = math.min(minX, transformed.dx);
      minY = math.min(minY, transformed.dy);
      maxX = math.max(maxX, transformed.dx);
      maxY = math.max(maxY, transformed.dy);
    }
    return Rect.fromLTRB(minX, minY, maxX, maxY);
  }
}

/// Animated view for a parsed glTF or DragonBones avatar model.
class AvatarModelView extends StatefulWidget {
  const AvatarModelView({
    super.key,
    this.gltf,
    this.dragonBones,
    this.atlasImage,
    this.animation,
    this.playing = true,
    this.speed = 1,
    this.fit = BoxFit.contain,
    this.alignment = Alignment.center,
  }) : assert(gltf != null || dragonBones != null);

  final GltfAvatarModel? gltf;
  final DragonBonesAvatarModel? dragonBones;

  /// Decoded DragonBones texture atlas image.
  final ui.Image? atlasImage;
  final String? animation;
  final bool playing;
  final double speed;
  final BoxFit fit;
  final Alignment alignment;

  @override
  State<AvatarModelView> createState() => _AvatarModelViewState();
}

class _AvatarModelViewState extends State<AvatarModelView>
    with SingleTickerProviderStateMixin {
  late final Ticker _ticker;
  Duration _elapsed = Duration.zero;
  Duration? _lastTick;

  double get _duration =>
      widget.gltf?.animationDuration(widget.animation) ??
      widget.dragonBones?.animationDuration(widget.animation) ??
      0;

  @override
  void initState() {
    super.initState();
    _ticker = createTicker(_onTick);
    if (widget.playing && _duration > 0) _ticker.start();
  }

  void _onTick(Duration elapsed) {
    final last = _lastTick;
    _lastTick = elapsed;
    if (last == null) return;
    setState(() {
      _elapsed += (elapsed - last) * widget.speed;
    });
  }

  @override
  void didUpdateWidget(covariant AvatarModelView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.animation != widget.animation) {
      _elapsed = Duration.zero;
      _lastTick = null;
    }
    final shouldPlay = widget.playing && _duration > 0;
    if (shouldPlay && !_ticker.isActive) {
      _lastTick = null;
      _ticker.start();
    } else if (!shouldPlay && _ticker.isActive) {
      _ticker.stop();
      _lastTick = null;
    }
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final time = _elapsed.inMicroseconds / Duration.microsecondsPerSecond;
    return CustomPaint(
      painter: _AvatarModelPainter(
        gltf: widget.gltf,
        dragonBones: widget.dragonBones,
        atlasImage: widget.atlasImage,
        animation: widget.animation,
        timeSeconds: time,
        fit: widget.fit,
        alignment: widget.alignment,
      ),
      size: Size.infinite,
    );
  }
}

class _AvatarModelPainter extends CustomPainter {
  const _AvatarModelPainter({
    required this.gltf,
    required this.dragonBones,
    required this.atlasImage,
    required this.animation,
    required this.timeSeconds,
    required this.fit,
    required this.alignment,
  });

  final GltfAvatarModel? gltf;
  final DragonBonesAvatarModel? dragonBones;
  final ui.Image? atlasImage;
  final String? animation;
  final double timeSeconds;
  final BoxFit fit;
  final Alignment alignment;

  @override
  void paint(Canvas canvas, Size size) {
    if (size.isEmpty) return;
    canvas.clipRect(Offset.zero & size);
    if (gltf != null) {
      _paintGltf(canvas, size);
    } else if (dragonBones != null && atlasImage != null) {
      _paintDragonBones(canvas, size);
    }
  }

  /// Fits a model-space rectangle into the canvas honoring fit/alignment.
  ({double scale, Offset offset}) _fitRect(Rect modelRect, Size size) {
    final modelSize = Size(
      math.max(modelRect.width, 1),
      math.max(modelRect.height, 1),
    );
    final scale = switch (fit) {
      BoxFit.cover => math.max(
        size.width / modelSize.width,
        size.height / modelSize.height,
      ),
      BoxFit.fill => 1.0,
      BoxFit.fitWidth => size.width / modelSize.width,
      BoxFit.fitHeight => size.height / modelSize.height,
      BoxFit.none => 1.0,
      BoxFit.scaleDown => math.min(
        1.0,
        math.min(size.width / modelSize.width, size.height / modelSize.height),
      ),
      BoxFit.contain => math.min(
        size.width / modelSize.width,
        size.height / modelSize.height,
      ),
    };
    final scaled = Size(modelSize.width * scale, modelSize.height * scale);
    final origin = alignment.alongSize(
      Size(size.width - scaled.width, size.height - scaled.height),
    );
    return (
      scale: scale,
      offset: Offset(
        origin.dx - modelRect.left * scale,
        origin.dy - modelRect.top * scale,
      ),
    );
  }

  void _paintDragonBones(Canvas canvas, Size size) {
    final model = dragonBones!;
    final items = model.pose(animation: animation, timeSeconds: timeSeconds);
    if (items.isEmpty) return;
    final fitted = _fitRect(model.bounds(animation: animation), size);
    canvas.save();
    canvas.translate(fitted.offset.dx, fitted.offset.dy);
    canvas.scale(fitted.scale);
    final paint = Paint()..filterQuality = FilterQuality.medium;
    for (final item in items) {
      canvas.save();
      final t = item.transform;
      canvas.transform(
        Float64List.fromList([
          t.a, t.b, 0, 0, //
          t.c, t.d, 0, 0, //
          0, 0, 1, 0, //
          t.tx, t.ty, 0, 1,
        ]),
      );
      if (item.isMesh) {
        final vertices = ui.Vertices(
          ui.VertexMode.triangles,
          item.meshVertices!,
          textureCoordinates: item.meshUvs,
          indices: item.meshTriangles,
        );
        final shaderPaint = Paint()
          ..shader = ui.ImageShader(
            atlasImage!,
            ui.TileMode.clamp,
            ui.TileMode.clamp,
            Matrix4.identity().storage,
          );
        canvas.drawVertices(vertices, BlendMode.srcOver, shaderPaint);
      } else {
        canvas.drawImageRect(
          atlasImage!,
          item.sourceRect,
          item.localRect,
          paint,
        );
      }
      canvas.restore();
    }
    canvas.restore();
  }

  void _paintGltf(Canvas canvas, Size size) {
    final model = gltf!;
    final triangles = model.pose(
      animation: animation,
      timeSeconds: timeSeconds,
    );
    if (triangles.isEmpty) return;
    final bounds = boundsOfTriangles(model.pose(animation: animation));
    final center = bounds.center;
    final radius = bounds.radius;
    // Frame the bind-pose bounds as a square so animation does not rescale.
    final fitted = _fitRect(
      Rect.fromCenter(
        center: Offset.zero,
        width: radius * 2,
        height: radius * 2,
      ),
      size,
    );
    final scale = fitted.scale;
    final origin = Offset(fitted.offset.dx, fitted.offset.dy);
    Offset project(AvatarVec3 point) => Offset(
      origin.dx + (point.x - center.x) * scale,
      // glTF is y-up; canvas is y-down.
      origin.dy - (point.y - center.y) * scale,
    );
    final sorted = [...triangles]
      ..sort((a, b) {
        final depthA = (a.a.z + a.b.z + a.c.z) / 3;
        final depthB = (b.a.z + b.b.z + b.c.z) / 3;
        return depthA.compareTo(depthB);
      });
    const light = AvatarVec3(0.4, 0.7, 0.8);
    final lightDirection = light.normalized();
    final paint = Paint()..style = PaintingStyle.fill;
    for (final triangle in sorted) {
      final normal = (triangle.b - triangle.a)
          .cross(triangle.c - triangle.a)
          .normalized();
      final diffuse = normal.dot(lightDirection).abs().clamp(0, 1);
      final shade = 0.45 + 0.55 * diffuse;
      final color = triangle.color;
      paint.color = Color.fromARGB(
        color.a.round(),
        (color.r * shade * 255).round().clamp(0, 255),
        (color.g * shade * 255).round().clamp(0, 255),
        (color.b * shade * 255).round().clamp(0, 255),
      );
      final path = Path()
        ..moveTo(project(triangle.a).dx, project(triangle.a).dy)
        ..lineTo(project(triangle.b).dx, project(triangle.b).dy)
        ..lineTo(project(triangle.c).dx, project(triangle.c).dy)
        ..close();
      canvas.drawPath(path, paint);
    }
  }

  @override
  bool shouldRepaint(covariant _AvatarModelPainter oldDelegate) =>
      oldDelegate.gltf != gltf ||
      oldDelegate.dragonBones != dragonBones ||
      oldDelegate.atlasImage != atlasImage ||
      oldDelegate.animation != animation ||
      oldDelegate.timeSeconds != timeSeconds ||
      oldDelegate.fit != fit ||
      oldDelegate.alignment != alignment;
}
