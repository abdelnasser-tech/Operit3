// ignore_for_file: file_names

import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';

/// Encrypted settings backup, AndroidHarness shape: password minimum
/// 6 characters, restore preview before anything is applied, and a
/// conflict choice of skip or keep both for list entries.
///
/// Format v1 is JSON: magic, version, kdf iterations, salt, nonce,
/// ciphertext, and Poly1305 tag, all base64. The key is
/// PBKDF2-HMAC-SHA256, 210000 iterations, 32 bytes. Encryption is
/// ChaCha20-Poly1305 as in RFC 8439, implemented here because the
/// app has no AEAD package dependency. The implementation is tested
/// against the RFC 8439 test vector.
class EncryptedSettingsBackup {
  static const String magic = 'operit3-encrypted-settings-backup';
  static const int version = 1;
  static const int minPasswordLength = 6;
  static const int iterations = 210000;

  /// Encrypts [plaintext] JSON text. Throws ArgumentError when the
  /// password is shorter than 6 characters.
  static String encrypt(String plaintext, String password) {
    if (password.length < minPasswordLength) {
      throw ArgumentError(
        'The backup password must be at least $minPasswordLength characters.',
      );
    }
    final random = Random.secure();
    final salt = Uint8List.fromList(
      List<int>.generate(16, (_) => random.nextInt(256)),
    );
    final nonce = Uint8List.fromList(
      List<int>.generate(12, (_) => random.nextInt(256)),
    );
    final key = _pbkdf2(utf8.encode(password), salt, iterations, 32);
    final sealed = _chacha20Poly1305Encrypt(
      key,
      nonce,
      utf8.encode(plaintext),
      utf8.encode(magic),
    );
    return jsonEncode(<String, Object?>{
      'magic': magic,
      'version': version,
      'kdf': 'PBKDF2-HMAC-SHA256',
      'iterations': iterations,
      'salt': base64Encode(salt),
      'nonce': base64Encode(nonce),
      'ciphertext': base64Encode(sealed.ciphertext),
      'tag': base64Encode(sealed.tag),
    });
  }

  /// Decrypts a backup made by [encrypt]. Throws FormatException on
  /// a wrong password, tampering, or a file that is not a backup.
  static String decrypt(String fileText, String password) {
    final Object? decoded;
    try {
      decoded = jsonDecode(fileText);
    } on FormatException {
      throw const FormatException('This file is not an encrypted backup.');
    }
    if (decoded is! Map || decoded['magic'] != magic) {
      throw const FormatException('This file is not an encrypted backup.');
    }
    final json = Map<String, Object?>.from(decoded);
    if (json['version'] != version) {
      throw FormatException('Unsupported backup version: ${json['version']}.');
    }
    final salt = base64Decode(json['salt'] as String);
    final nonce = base64Decode(json['nonce'] as String);
    final ciphertext = base64Decode(json['ciphertext'] as String);
    final tag = base64Decode(json['tag'] as String);
    final rounds = json['iterations'] as int? ?? iterations;
    if (rounds < 10000 || rounds > 2000000) {
      throw const FormatException('Backup key derivation rounds are invalid.');
    }
    final key = _pbkdf2(utf8.encode(password), salt, rounds, 32);
    final plain = _chacha20Poly1305Decrypt(
      key,
      nonce,
      ciphertext,
      tag,
      utf8.encode(magic),
    );
    if (plain == null) {
      throw const FormatException(
        'Wrong password, or the backup file is damaged.',
      );
    }
    return utf8.decode(plain);
  }

  static Uint8List _pbkdf2(
    List<int> password,
    List<int> salt,
    int rounds,
    int length,
  ) {
    final hmac = Hmac(sha256, password);
    final out = BytesBuilder();
    var block = 1;
    while (out.length < length) {
      var u = hmac.convert(<int>[
        ...salt,
        (block >> 24) & 0xff,
        (block >> 16) & 0xff,
        (block >> 8) & 0xff,
        block & 0xff,
      ]).bytes;
      final t = List<int>.from(u);
      for (var i = 1; i < rounds; i++) {
        u = hmac.convert(u).bytes;
        for (var j = 0; j < t.length; j++) {
          t[j] ^= u[j];
        }
      }
      out.add(t);
      block++;
    }
    return Uint8List.fromList(out.toBytes().sublist(0, length));
  }
}

class _Sealed {
  const _Sealed(this.ciphertext, this.tag);
  final Uint8List ciphertext;
  final Uint8List tag;
}

int _rotl(int value, int bits) =>
    ((value << bits) | (value >> (32 - bits))) & 0xffffffff;

void _quarterRound(List<int> state, int a, int b, int c, int d) {
  state[a] = (state[a] + state[b]) & 0xffffffff;
  state[d] = _rotl(state[d] ^ state[a], 16);
  state[c] = (state[c] + state[d]) & 0xffffffff;
  state[b] = _rotl(state[b] ^ state[c], 12);
  state[a] = (state[a] + state[b]) & 0xffffffff;
  state[d] = _rotl(state[d] ^ state[a], 8);
  state[c] = (state[c] + state[d]) & 0xffffffff;
  state[b] = _rotl(state[b] ^ state[c], 7);
}

int _load32(List<int> bytes, int offset) =>
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24);

Uint8List _chachaBlock(List<int> key, List<int> nonce, int counter) {
  const constants = <int>[0x61707865, 0x3320646e, 0x79622d32, 0x6b206574];
  final state = List<int>.filled(16, 0);
  for (var i = 0; i < 4; i++) {
    state[i] = constants[i];
  }
  for (var i = 0; i < 8; i++) {
    state[4 + i] = _load32(key, i * 4);
  }
  state[12] = counter;
  for (var i = 0; i < 3; i++) {
    state[13 + i] = _load32(nonce, i * 4);
  }
  final working = List<int>.from(state);
  for (var round = 0; round < 10; round++) {
    _quarterRound(working, 0, 4, 8, 12);
    _quarterRound(working, 1, 5, 9, 13);
    _quarterRound(working, 2, 6, 10, 14);
    _quarterRound(working, 3, 7, 11, 15);
    _quarterRound(working, 0, 5, 10, 15);
    _quarterRound(working, 1, 6, 11, 12);
    _quarterRound(working, 2, 7, 8, 13);
    _quarterRound(working, 3, 4, 9, 14);
  }
  final out = Uint8List(64);
  for (var i = 0; i < 16; i++) {
    final value = (working[i] + state[i]) & 0xffffffff;
    out[i * 4] = value & 0xff;
    out[i * 4 + 1] = (value >> 8) & 0xff;
    out[i * 4 + 2] = (value >> 16) & 0xff;
    out[i * 4 + 3] = (value >> 24) & 0xff;
  }
  return out;
}

Uint8List _chacha20(
  List<int> key,
  List<int> nonce,
  int counter,
  List<int> input,
) {
  final out = Uint8List(input.length);
  var blockCounter = counter;
  for (var offset = 0; offset < input.length; offset += 64) {
    final keystream = _chachaBlock(key, nonce, blockCounter++);
    final end = min(offset + 64, input.length);
    for (var i = offset; i < end; i++) {
      out[i] = input[i] ^ keystream[i - offset];
    }
  }
  return out;
}

/// Poly1305 one-time authenticator, RFC 8439 section 2.5.
Uint8List _poly1305Mac(List<int> message, List<int> key) {
  final rBytes = List<int>.from(key.sublist(0, 16));
  rBytes[3] &= 15;
  rBytes[7] &= 15;
  rBytes[11] &= 15;
  rBytes[15] &= 15;
  rBytes[4] &= 252;
  rBytes[8] &= 252;
  rBytes[12] &= 252;
  BigInt load(List<int> bytes) {
    var value = BigInt.zero;
    for (var i = bytes.length - 1; i >= 0; i--) {
      value = (value << 8) | BigInt.from(bytes[i]);
    }
    return value;
  }

  final r = load(rBytes);
  final s = load(key.sublist(16, 32));
  final prime = (BigInt.one << 130) - BigInt.from(5);
  var accumulator = BigInt.zero;
  for (var offset = 0; offset < message.length; offset += 16) {
    final end = min(offset + 16, message.length);
    final block = message.sublist(offset, end);
    final n = load(block) + (BigInt.one << (8 * block.length));
    accumulator = ((accumulator + n) * r) % prime;
  }
  final tagValue = (accumulator + s) % (BigInt.one << 128);
  final out = Uint8List(16);
  var rest = tagValue;
  for (var i = 0; i < 16; i++) {
    out[i] = (rest & BigInt.from(0xff)).toInt();
    rest >>= 8;
  }
  return out;
}

Uint8List _pad16(List<int> input) =>
    input.length % 16 == 0 ? Uint8List(0) : Uint8List(16 - input.length % 16);

Uint8List _lengthBlock(int aadLength, int ciphertextLength) {
  final out = Uint8List(16);
  for (var i = 0; i < 8; i++) {
    out[i] = (aadLength >> (8 * i)) & 0xff;
    out[8 + i] = (ciphertextLength >> (8 * i)) & 0xff;
  }
  return out;
}

Uint8List _aeadTag(
  List<int> key,
  List<int> nonce,
  List<int> ciphertext,
  List<int> aad,
) {
  final polyKey = _chachaBlock(key, nonce, 0).sublist(0, 32);
  final macData = BytesBuilder()
    ..add(aad)
    ..add(_pad16(aad))
    ..add(ciphertext)
    ..add(_pad16(ciphertext))
    ..add(_lengthBlock(aad.length, ciphertext.length));
  return _poly1305Mac(macData.toBytes(), polyKey);
}

_Sealed _chacha20Poly1305Encrypt(
  List<int> key,
  List<int> nonce,
  List<int> plaintext,
  List<int> aad,
) {
  final ciphertext = _chacha20(key, nonce, 1, plaintext);
  return _Sealed(ciphertext, _aeadTag(key, nonce, ciphertext, aad));
}

Uint8List? _chacha20Poly1305Decrypt(
  List<int> key,
  List<int> nonce,
  List<int> ciphertext,
  List<int> tag,
  List<int> aad,
) {
  final expected = _aeadTag(key, nonce, ciphertext, aad);
  if (expected.length != tag.length) return null;
  var diff = 0;
  for (var i = 0; i < tag.length; i++) {
    diff |= expected[i] ^ tag[i];
  }
  if (diff != 0) return null;
  return _chacha20(key, nonce, 1, ciphertext);
}

/// Exposed for the RFC 8439 vector test.
Uint8List debugChaCha20Poly1305Tag({
  required List<int> key,
  required List<int> nonce,
  required List<int> ciphertext,
  required List<int> aad,
}) => _aeadTag(key, nonce, ciphertext, aad);
