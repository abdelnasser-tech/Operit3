// ignore_for_file: file_names

// Local AI servers: Ollama, LM Studio, llama.cpp server, LocalAI, GPT4All,
// KoboldCpp, Jan, and Text Generation WebUI.
import 'dart:convert';
//
// Pure Dart mirror of the Rust `LocalServer` module
// (`core/crates/provider/services/src/chat/llmprovider/LocalServer.rs`):
// URL handling, request bodies, response parsing, and the VRAM
// ("can I run it locally") estimate. No network calls live here, so every
// function is unit-testable without a server. The settings panel owns the
// network calls and delegates every pure decision here.

/// A local server product, identified by its well-known default port.
enum LocalServerKind {
  ollama,
  lmStudio,
  llamaCpp,
  localAi,
  gpt4All,
  koboldCpp,
  jan,
  textGen,
  genericOpenAi;

  /// Parses a kind from its stable id (`"ollama"`, `"lmstudio"`, ...).
  static LocalServerKind? fromId(String id) {
    switch (id.trim().toLowerCase()) {
      case 'ollama':
        return LocalServerKind.ollama;
      case 'lmstudio':
      case 'lm-studio':
      case 'lm_studio':
        return LocalServerKind.lmStudio;
      case 'llamacpp':
      case 'llama.cpp':
      case 'llama-cpp':
      case 'llama_cpp':
        return LocalServerKind.llamaCpp;
      case 'localai':
      case 'local-ai':
      case 'local_ai':
        return LocalServerKind.localAi;
      case 'gpt4all':
      case 'gpt4-all':
        return LocalServerKind.gpt4All;
      case 'koboldcpp':
      case 'kobold-cpp':
        return LocalServerKind.koboldCpp;
      case 'jan':
        return LocalServerKind.jan;
      case 'textgen':
      case 'text-generation-webui':
      case 'oobabooga':
        return LocalServerKind.textGen;
      case 'generic':
      case 'openai-local':
      case 'openai_local':
      case 'openai':
        return LocalServerKind.genericOpenAi;
      default:
        return null;
    }
  }

  /// Maps a configured provider type id to the local server behind it.
  static LocalServerKind? fromProviderTypeId(String providerTypeId) {
    switch (providerTypeId.trim().toUpperCase()) {
      case 'OLLAMA':
        return LocalServerKind.ollama;
      case 'LMSTUDIO':
        return LocalServerKind.lmStudio;
      case 'OPENAI_LOCAL':
        return LocalServerKind.genericOpenAi;
      default:
        return null;
    }
  }

  /// Stable id used by settings screens and logs.
  String get id {
    switch (this) {
      case LocalServerKind.ollama:
        return 'ollama';
      case LocalServerKind.lmStudio:
        return 'lmstudio';
      case LocalServerKind.llamaCpp:
        return 'llamacpp';
      case LocalServerKind.localAi:
        return 'localai';
      case LocalServerKind.gpt4All:
        return 'gpt4all';
      case LocalServerKind.koboldCpp:
        return 'koboldcpp';
      case LocalServerKind.jan:
        return 'jan';
      case LocalServerKind.textGen:
        return 'textgen';
      case LocalServerKind.genericOpenAi:
        return 'openai-local';
    }
  }

  /// Provider type id used when creating the provider profile in Core.
  /// llama.cpp server, LocalAI, GPT4All, KoboldCpp, Jan, and TextGen have no
  /// dedicated provider type, so they use the generic OpenAI-compatible one.
  String get providerTypeId {
    switch (this) {
      case LocalServerKind.ollama:
        return 'OLLAMA';
      case LocalServerKind.lmStudio:
        return 'LMSTUDIO';
      case LocalServerKind.llamaCpp:
      case LocalServerKind.localAi:
      case LocalServerKind.gpt4All:
      case LocalServerKind.koboldCpp:
      case LocalServerKind.jan:
      case LocalServerKind.textGen:
      case LocalServerKind.genericOpenAi:
        return 'OPENAI_LOCAL';
    }
  }

  /// Display name shown in settings and the model picker.
  String get displayName {
    switch (this) {
      case LocalServerKind.ollama:
        return 'Ollama';
      case LocalServerKind.lmStudio:
        return 'LM Studio';
      case LocalServerKind.llamaCpp:
        return 'llama.cpp server';
      case LocalServerKind.localAi:
        return 'LocalAI';
      case LocalServerKind.gpt4All:
        return 'GPT4All';
      case LocalServerKind.koboldCpp:
        return 'KoboldCpp';
      case LocalServerKind.jan:
        return 'Jan';
      case LocalServerKind.textGen:
        return 'Text Generation WebUI';
      case LocalServerKind.genericOpenAi:
        return 'OpenAI-compatible local server';
    }
  }

  /// Well-known default port for the server's HTTP API.
  int get defaultPort {
    switch (this) {
      case LocalServerKind.ollama:
        return 11434;
      case LocalServerKind.lmStudio:
        return 1234;
      case LocalServerKind.llamaCpp:
        return 8080;
      case LocalServerKind.localAi:
        return 8080;
      case LocalServerKind.gpt4All:
        return 4891;
      case LocalServerKind.koboldCpp:
        return 5001;
      case LocalServerKind.jan:
        return 1337;
      case LocalServerKind.textGen:
        return 5000;
      case LocalServerKind.genericOpenAi:
        return 8000;
    }
  }

  /// Default base URL when the user has not typed an address yet.
  String get defaultBaseUrl => 'http://localhost:$defaultPort';

  /// Whether this server speaks the native Ollama API (`/api/tags`, `/api/pull`).
  bool get hasNativeOllamaApi => this == LocalServerKind.ollama;
}

/// Runtime options a llama.cpp-style server takes per request.
///
/// These are server options, not model parameters: they control how the local
/// server loads and runs the model, and they travel inside the Ollama native
/// `options` object.
class LocalServerOptions {
  const LocalServerOptions({this.contextSize, this.threads, this.gpuLayers});

  /// Context window in tokens (`num_ctx`); null leaves the server default.
  final int? contextSize;

  /// CPU threads (`num_thread`); null leaves the server default.
  final int? threads;

  /// GPU layers to offload (`num_gpu`); null leaves the server default.
  /// -1 asks the server to offload every layer it can.
  final int? gpuLayers;

  /// True when no option is set, so no `options` object is sent at all.
  bool get isEmpty =>
      contextSize == null && threads == null && gpuLayers == null;

  LocalServerOptions copyWith({
    int? contextSize,
    int? threads,
    int? gpuLayers,
  }) {
    return LocalServerOptions(
      contextSize: contextSize ?? this.contextSize,
      threads: threads ?? this.threads,
      gpuLayers: gpuLayers ?? this.gpuLayers,
    );
  }
}

/// Everything needed to talk to one local server about one model.
class LocalServerConfig {
  const LocalServerConfig({
    required this.kind,
    required this.baseUrl,
    required this.model,
    this.options = const LocalServerOptions(),
    this.timeoutSecs = LocalServerConfig.defaultTimeoutSecs,
    this.autoDiscover = true,
  });

  /// Default timeout in seconds for a local chat request.
  static const int defaultTimeoutSecs = 120;

  final LocalServerKind kind;

  /// User-typed server address; normalized on use (see [normalizedBaseUrl]).
  final String baseUrl;

  final String model;
  final LocalServerOptions options;

  /// HTTP timeout in seconds for one request.
  final int timeoutSecs;

  /// When true, list the server's models on connect instead of trusting the
  /// configured model name.
  final bool autoDiscover;

  /// Normalized base URL: scheme added when missing, trailing slash and any
  /// API path suffix (`/v1/chat/completions`, `/v1`, `/api/chat`, ...) removed.
  String get normalizedBaseUrl => normalizeLocalServerBaseUrl(baseUrl);

  /// OpenAI-compatible chat endpoint (`POST /v1/chat/completions`).
  String get chatCompletionsUrl => '$normalizedBaseUrl/v1/chat/completions';

  /// OpenAI-compatible model list (`GET /v1/models`).
  String get modelsUrl => '$normalizedBaseUrl/v1/models';

  /// Ollama native model list (`GET /api/tags`).
  String get ollamaTagsUrl => '$normalizedBaseUrl/api/tags';

  /// Ollama native version probe (`GET /api/version`).
  String get ollamaVersionUrl => '$normalizedBaseUrl/api/version';

  /// Ollama native chat endpoint (`POST /api/chat`).
  String get ollamaChatUrl => '$normalizedBaseUrl/api/chat';

  /// Ollama native pull endpoint (`POST /api/pull`).
  String get ollamaPullUrl => '$normalizedBaseUrl/api/pull';

  /// Ollama native delete endpoint (`DELETE /api/delete`).
  String get ollamaDeleteUrl => '$normalizedBaseUrl/api/delete';

  /// Ollama native show endpoint (`POST /api/show`).
  String get ollamaShowUrl => '$normalizedBaseUrl/api/show';

  LocalServerConfig copyWith({
    LocalServerKind? kind,
    String? baseUrl,
    String? model,
    LocalServerOptions? options,
    int? timeoutSecs,
    bool? autoDiscover,
  }) {
    return LocalServerConfig(
      kind: kind ?? this.kind,
      baseUrl: baseUrl ?? this.baseUrl,
      model: model ?? this.model,
      options: options ?? this.options,
      timeoutSecs: timeoutSecs ?? this.timeoutSecs,
      autoDiscover: autoDiscover ?? this.autoDiscover,
    );
  }
}

/// Normalizes a user-typed server address to a bare base URL.
///
/// Accepts a bare host (`localhost:11434`), a host without a scheme
/// (`192.168.1.10:1234`), a full base URL, or a full API endpoint
/// (`http://localhost:11434/v1/chat/completions`), and always returns the
/// scheme + host + port with no path. An unparseable value is returned
/// trimmed, so the caller can still report it instead of crashing.
String normalizeLocalServerBaseUrl(String raw) {
  var url = raw.trim();
  if (url.isEmpty) {
    return url;
  }
  // Strip a trailing `#` escape hatch, matching the endpoint completer.
  while (url.endsWith('#')) {
    url = url.substring(0, url.length - 1).trimRight();
  }
  // Strip API path suffixes, longest first, so a chat endpoint collapses
  // to its server and a versioned base keeps working.
  const suffixes = <String>[
    '/v1/chat/completions',
    '/v1/completions',
    '/v1/models',
    '/v1/responses',
    '/v1/messages',
    '/api/chat',
    '/api/tags',
    '/api/version',
    '/api/pull',
    '/api/delete',
    '/api/show',
    '/v1',
    '/api',
  ];
  var stripped = url;
  while (stripped.endsWith('/')) {
    stripped = stripped.substring(0, stripped.length - 1);
  }
  for (final suffix in suffixes) {
    if (stripped.endsWith(suffix) && stripped.length > suffix.length) {
      stripped = stripped.substring(0, stripped.length - suffix.length);
      break;
    }
  }
  while (stripped.endsWith('/')) {
    stripped = stripped.substring(0, stripped.length - 1);
  }
  if (!stripped.contains('://')) {
    stripped = 'http://$stripped';
  }
  return stripped;
}

/// Builds an OpenAI-compatible chat request body for a local server.
///
/// LM Studio, llama.cpp server, LocalAI, GPT4All, Jan, TextGen, and Ollama's
/// own `/v1` endpoint all accept this shape. [messages] is the already-built
/// `[{role, content}]` list.
Map<String, Object?> buildOpenAiChatBody(
  LocalServerConfig config,
  List<Map<String, Object?>> messages, {
  required bool stream,
}) {
  return <String, Object?>{
    'model': config.model,
    'messages': messages,
    'stream': stream,
  };
}

/// Builds a native Ollama `/api/chat` request body, including the server
/// `options` (`num_ctx`, `num_thread`, `num_gpu`) when any are configured.
Map<String, Object?> buildOllamaChatBody(
  LocalServerConfig config,
  List<Map<String, Object?>> messages, {
  required bool stream,
}) {
  final body = <String, Object?>{
    'model': config.model,
    'messages': messages,
    'stream': stream,
    'keep_alive': '5m',
  };
  if (!config.options.isEmpty) {
    final options = <String, Object?>{};
    final contextSize = config.options.contextSize;
    if (contextSize != null) {
      options['num_ctx'] = contextSize;
    }
    final threads = config.options.threads;
    if (threads != null) {
      options['num_thread'] = threads;
    }
    final gpuLayers = config.options.gpuLayers;
    if (gpuLayers != null) {
      options['num_gpu'] = gpuLayers;
    }
    body['options'] = options;
  }
  return body;
}

/// Builds an Ollama `/api/pull` request body (`stream: false` waits for the
/// whole download instead of emitting progress lines).
Map<String, Object?> buildLocalServerPullBody(String model, {bool stream = false}) {
  return <String, Object?>{'name': model, 'stream': stream};
}

/// Builds an Ollama `/api/delete` request body.
Map<String, Object?> buildLocalServerDeleteBody(String model) {
  return <String, Object?>{'name': model};
}

/// Builds an Ollama `/api/show` request body.
Map<String, Object?> buildLocalServerShowBody(String model) {
  return <String, Object?>{'name': model};
}

/// One model as a local server lists it.
class LocalServerModel {
  const LocalServerModel({
    required this.name,
    this.sizeBytes,
    this.parameterSize,
    this.quantization,
    this.family,
    this.modifiedAt,
  });

  final String name;

  /// On-disk size in bytes, when the server reports it (Ollama `/api/tags`).
  final int? sizeBytes;

  /// Parameter size as reported, e.g. `"8.0B"`.
  final String? parameterSize;

  /// Quantization as reported, e.g. `"Q4_K_M"`.
  final String? quantization;

  /// Model family as reported, e.g. `"llama"`.
  final String? family;

  /// Last modified timestamp as reported, e.g. `"2026-01-05T12:00:00Z"`.
  final String? modifiedAt;

  /// Size in GiB, when the server reported a size.
  double? get sizeGib =>
      sizeBytes == null ? null : sizeBytes! / 1073741824.0;
}

/// Parses an Ollama `/api/tags` response (`{"models": [...]}`).
///
/// Entries without a name are skipped; every other field is optional, so a
/// server that omits `details` still yields a usable name list.
List<LocalServerModel> parseOllamaTags(Map<String, Object?> response) {
  final models = response['models'];
  if (models is! List) {
    return const <LocalServerModel>[];
  }
  final parsed = <LocalServerModel>[];
  for (final item in models) {
    if (item is! Map<String, Object?>) {
      continue;
    }
    final name = (item['name'] as String?)?.trim();
    if (name == null || name.isEmpty) {
      continue;
    }
    final details = item['details'];
    final detailMap = details is Map<String, Object?> ? details : null;
    parsed.add(
      LocalServerModel(
        name: name,
        sizeBytes: item['size'] is num ? (item['size'] as num).toInt() : null,
        parameterSize: detailMap?['parameter_size'] as String?,
        quantization: detailMap?['quantization_level'] as String?,
        family: detailMap?['family'] as String?,
        modifiedAt: item['modified_at'] as String?,
      ),
    );
  }
  return parsed;
}

/// Parses an OpenAI-compatible `/v1/models` response (`{"data": [{"id": ...}]}`).
///
/// Order is preserved and duplicate ids are dropped, so a server that lists
/// the same model twice does not show it twice.
List<String> parseOpenAiModels(Map<String, Object?> response) {
  final data = response['data'];
  if (data is! List) {
    return const <String>[];
  }
  final seen = <String>{};
  final parsed = <String>[];
  for (final item in data) {
    if (item is! Map<String, Object?>) {
      continue;
    }
    final id = (item['id'] as String?)?.trim();
    if (id == null || id.isEmpty || !seen.add(id)) {
      continue;
    }
    parsed.add(id);
  }
  return parsed;
}

/// Parses one Ollama `/api/chat` streamed line into its text delta.
///
/// Returns null for the terminal `{"done": true}` line, for keep-alive
/// empty lines, and for lines that are not JSON.
String? parseOllamaChatLine(String line) {
  final trimmed = line.trim();
  if (trimmed.isEmpty) {
    return null;
  }
  final value = _tryDecodeJson(trimmed);
  if (value == null) {
    return null;
  }
  if (value['done'] == true) {
    return null;
  }
  final message = value['message'];
  if (message is! Map<String, Object?>) {
    return null;
  }
  final content = message['content'] as String?;
  if (content == null || content.isEmpty) {
    return null;
  }
  return content;
}

/// Parses one OpenAI-compatible SSE line (`data: {...}`) into its text delta.
///
/// Returns null for `[DONE]`, for SSE comments and empty lines, and for
/// lines that are not JSON.
String? parseOpenAiSseLine(String line) {
  final trimmed = line.trim();
  if (trimmed.isEmpty || trimmed.startsWith(':')) {
    return null;
  }
  if (!trimmed.startsWith('data:')) {
    return null;
  }
  final data = trimmed.substring('data:'.length).trim();
  if (data == '[DONE]') {
    return null;
  }
  final value = _tryDecodeJson(data);
  if (value == null) {
    return null;
  }
  final choices = value['choices'];
  if (choices is! List || choices.isEmpty) {
    return null;
  }
  final first = choices.first;
  if (first is! Map<String, Object?>) {
    return null;
  }
  final delta = first['delta'] ?? first['message'];
  if (delta is! Map<String, Object?>) {
    return null;
  }
  final content = delta['content'] as String?;
  if (content == null || content.isEmpty) {
    return null;
  }
  return content;
}

Map<String, Object?>? _tryDecodeJson(String source) {
  try {
    final decoded = jsonDecode(source);
    if (decoded is Map<String, Object?>) {
      return decoded;
    }
    return null;
  } catch (_) {
    return null;
  }
}

/// Reads the Ollama version from a `/api/version` response (`{"version": ...}`).
String? parseOllamaVersion(Map<String, Object?> response) {
  return response['version'] as String?;
}

/// Plain-language error for a server that cannot be reached at all.
///
/// Never includes a stack trace or a raw transport error; it tells the user
/// what to start and what address was tried.
String localServerUnreachableMessage(String baseUrl) {
  return 'Local server at $baseUrl is unreachable. Start the local server '
      '(for example Ollama or LM Studio) and check the server URL, then try again.';
}

/// Plain-language error for a local server HTTP failure.
String localServerHttpErrorMessage(int status, String body, {String? model}) {
  final trimmed = body.trim();
  final shown = trimmed.length > 300 ? '${trimmed.substring(0, 300)}...' : trimmed;
  if (status == 404 && model != null && model.isNotEmpty) {
    return "Model '$model' is not on the local server (HTTP 404). Pull or download it on the server first, then try again.";
  }
  if (status == 401 || status == 403) {
    return 'Local server refused the request (HTTP $status). Check the server URL and whether the server needs an API key.';
  }
  if (shown.isEmpty) {
    return 'Local server request failed (HTTP $status).';
  }
  return 'Local server request failed (HTTP $status): $shown';
}

// ---------------------------------------------------------------------------
// VRAM estimate ("can I run it locally")
//
// Weights dominate: parameters x bytes per parameter for the quantization.
// The KV cache is 2 (K and V) x layers x hidden size x 2 bytes (fp16) per
// token, which is the standard llama.cpp accounting. A fixed 0.5 GiB covers
// the runtime and CUDA context. The result is an estimate, not a guarantee:
// the server's actual allocation also depends on batch size and offloading.
// ---------------------------------------------------------------------------

/// Bytes per parameter for a GGUF quantization label (uppercased, `_` kept).
///
/// Unknown labels default to Q4_K_M (0.59), the most common local download,
/// rather than failing the estimate.
double bytesPerParameterForQuant(String quantization) {
  switch (quantization.trim().toUpperCase()) {
    case 'F32':
    case 'FP32':
      return 4.0;
    case 'F16':
    case 'FP16':
    case 'BF16':
      return 2.0;
    case 'Q8_0':
      return 1.05;
    case 'Q6_K':
      return 0.82;
    case 'Q5_K_M':
    case 'Q5_K_S':
    case 'Q5_0':
    case 'Q5_1':
      return 0.68;
    case 'Q4_K_M':
    case 'Q4_K_S':
      return 0.59;
    case 'Q4_0':
    case 'Q4_1':
      return 0.56;
    case 'Q3_K_M':
    case 'Q3_K_S':
    case 'Q3_K_L':
      return 0.44;
    case 'Q2_K':
      return 0.37;
    default:
      return 0.59;
  }
}

/// Infers the quantization label embedded in a model name, if any.
///
/// Looks for a `Q<digit>...` token, e.g. `llama3.1:8b-instruct-q4_k_m`.
String? inferQuantization(String modelName) {
  for (final token in modelName.split(RegExp(r'[^A-Za-z0-9_]'))) {
    final upper = token.toUpperCase();
    if (upper.length >= 3 &&
        upper.startsWith('Q') &&
        upper.codeUnitAt(1) >= 0x30 &&
        upper.codeUnitAt(1) <= 0x39 &&
        upper.contains('_')) {
      return upper;
    }
  }
  return null;
}

/// Parses the parameter count in billions from a model name, if any.
///
/// Reads the first `<number>b` token, e.g. `llama3.1:8b` -> 8.0,
/// `qwen2.5:0.5b-instruct-q4_k_m` -> 0.5, `mistral-7b` -> 7.0.
double? parseParameterCountBillions(String modelName) {
  final lower = modelName.toLowerCase();
  for (var index = 0; index < lower.length; index++) {
    if (lower.codeUnitAt(index) != 0x62 /* b */) {
      continue;
    }
    var start = index;
    while (start > 0) {
      final code = lower.codeUnitAt(start - 1);
      if ((code >= 0x30 && code <= 0x39) || code == 0x2E /* . */) {
        start--;
      } else {
        break;
      }
    }
    if (start == index) {
      continue;
    }
    if (start > 0) {
      final before = lower.codeUnitAt(start - 1);
      // The number must not be part of a longer word (`web`, `abc123b`).
      // A `-` or `:` separator before the number is fine
      // (`mistral-7b`, `llama3.1:8b`).
      final isWordChar =
          (before >= 0x30 && before <= 0x39) ||
          (before >= 0x61 && before <= 0x7A) ||
          before == 0x5F /* _ */;
      if (isWordChar) {
        continue;
      }
    }
    final value = double.tryParse(lower.substring(start, index));
    if (value != null && value > 0 && value < 10000) {
      return value;
    }
  }
  return null;
}

/// Approximate (layers, hidden size) for a model of the given size, used only
/// for the KV-cache estimate when the server did not report a shape.
({int layers, int hiddenSize}) defaultShapeForParams(double parameterBillions) {
  if (parameterBillions <= 2.0) {
    return (layers: 28, hiddenSize: 2048);
  }
  if (parameterBillions <= 9.0) {
    return (layers: 32, hiddenSize: 4096);
  }
  if (parameterBillions <= 15.0) {
    return (layers: 40, hiddenSize: 5120);
  }
  if (parameterBillions <= 35.0) {
    return (layers: 48, hiddenSize: 6144);
  }
  return (layers: 80, hiddenSize: 8192);
}

/// KV-cache bytes for one token: K and V, one entry per layer, fp16 values.
int kvCacheBytesPerToken(int layers, int hiddenSize) {
  return 2 * layers * hiddenSize * 2;
}

/// Estimated memory footprint of running one model.
class VramEstimate {
  const VramEstimate({
    required this.weightsBytes,
    required this.kvCacheBytes,
    required this.overheadBytes,
    required this.totalBytes,
  });

  final int weightsBytes;
  final int kvCacheBytes;

  /// Fixed runtime / CUDA-context allowance.
  final int overheadBytes;
  final int totalBytes;

  /// Total in GiB.
  double get totalGib => totalBytes / 1073741824.0;

  /// Weights in GiB.
  double get weightsGib => weightsBytes / 1073741824.0;

  /// KV cache in GiB.
  double get kvCacheGib => kvCacheBytes / 1073741824.0;
}

/// Fixed runtime overhead allowance (0.5 GiB).
const int vramOverheadBytes = 536870912;

/// Estimates VRAM for a model of known size, quantization, shape, and context.
VramEstimate estimateVram({
  required double parameterBillions,
  required String quantization,
  required int contextTokens,
  required int layers,
  required int hiddenSize,
}) {
  final weightsBytes =
      (parameterBillions * 1000000000.0 * bytesPerParameterForQuant(quantization))
          .toInt();
  final kvCacheBytes = kvCacheBytesPerToken(layers, hiddenSize) * contextTokens;
  return VramEstimate(
    weightsBytes: weightsBytes,
    kvCacheBytes: kvCacheBytes,
    overheadBytes: vramOverheadBytes,
    totalBytes: weightsBytes + kvCacheBytes + vramOverheadBytes,
  );
}

/// Estimates VRAM from a model name alone, inferring size, quantization, and
/// shape. Returns null when the name carries no parameter count.
VramEstimate? estimateVramForModel(String modelName, int contextTokens) {
  final parameterBillions = parseParameterCountBillions(modelName);
  if (parameterBillions == null) {
    return null;
  }
  final quantization = inferQuantization(modelName) ?? 'Q4_K_M';
  final shape = defaultShapeForParams(parameterBillions);
  return estimateVram(
    parameterBillions: parameterBillions,
    quantization: quantization,
    contextTokens: contextTokens,
    layers: shape.layers,
    hiddenSize: shape.hiddenSize,
  );
}

/// Outcome of the "can I run it" check.
enum CanRunVerdict {
  /// Fits in the reported VRAM.
  fitsVram,

  /// Does not fit in VRAM, but fits in system RAM (CPU / partial offload).
  fitsSystemRam,

  /// Fits in neither.
  tooLarge,
}

/// Result of the "can I run it" check, with a message the UI can show as-is.
class CanRunCheck {
  const CanRunCheck({required this.verdict, required this.message});

  final CanRunVerdict verdict;
  final String message;
}

/// Checks an estimate against the available VRAM and system RAM.
///
/// [availableVramGib] is null when the device reports no GPU (or the
/// server runs on CPU); [systemRamGib] is null when unknown. RAM is only
/// counted at 80% of its size, leaving room for the OS and the app.
CanRunCheck checkCanRun(
  VramEstimate estimate, {
  double? availableVramGib,
  double? systemRamGib,
}) {
  final total = estimate.totalGib;
  if (availableVramGib != null && total <= availableVramGib) {
    return CanRunCheck(
      verdict: CanRunVerdict.fitsVram,
      message:
          'Fits in VRAM: needs about ${total.toStringAsFixed(1)} GiB of the ${availableVramGib.toStringAsFixed(1)} GiB available.',
    );
  }
  if (systemRamGib != null) {
    final usableRam = systemRamGib * 0.8;
    if (total <= usableRam) {
      return CanRunCheck(
        verdict: CanRunVerdict.fitsSystemRam,
        message:
            'Does not fit in VRAM, but fits in system RAM (about ${total.toStringAsFixed(1)} GiB of ${usableRam.toStringAsFixed(1)} GiB usable). Expect slower CPU inference.',
      );
    }
  }
  return CanRunCheck(
    verdict: CanRunVerdict.tooLarge,
    message:
        'Too large for this device: needs about ${total.toStringAsFixed(1)} GiB. Pick a smaller model or a smaller quantization.',
  );
}

/// Formats a byte count as GiB with one decimal, e.g. `4.4 GiB`.
String formatGib(double gib) => '${gib.toStringAsFixed(1)} GiB';
