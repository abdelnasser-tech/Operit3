// ignore_for_file: file_names

// Local server settings: Ollama, LM Studio, llama.cpp server, LocalAI,
// GPT4All, KoboldCpp, Jan, Text Generation WebUI, and any other
// OpenAI-compatible local endpoint.
//
// This is the settings half of local models. The on-device GGUF catalog in
// `LocalModelSettingsPanel` covers models that run inside the app; this panel
// covers models that run on a server (this device or another machine on the
// LAN) and are reached over HTTP.
//
// The "Test connection" button really pings the server: it GETs the native
// Ollama version endpoint (or `/v1/models` for other servers), lists the
// models the server actually has, saves the server as a provider profile in
// Core so the chat model picker can select its models, and runs Core's chat
// connection test for the chosen model. A dead server reports a
// plain-language unreachable error instead of crashing.
//
// English-only strings are intentional: Operit 3 ships English-only.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import 'LocalServerSettings.dart';

/// Result of probing one local server over HTTP.
class LocalServerProbeResult {
  const LocalServerProbeResult({
    required this.reachable,
    required this.detail,
    this.version,
    this.models = const <LocalServerModel>[],
    this.modelIds = const <String>[],
    this.error,
  });

  /// True when the server answered at all.
  final bool reachable;

  /// One-line summary the UI can show as-is.
  final String detail;

  /// Ollama version string, when the native version endpoint answered.
  final String? version;

  /// Models from native `/api/tags`, with sizes when reported.
  final List<LocalServerModel> models;

  /// Model ids from OpenAI-compatible `/v1/models`.
  final List<String> modelIds;

  /// Plain-language error when [reachable] is false.
  final String? error;

  /// Every model name the probe found, native list first.
  List<String> get modelNames {
    if (models.isNotEmpty) {
      return models.map((model) => model.name).toList(growable: false);
    }
    return modelIds;
  }
}

/// Pings one local server and lists its models.
///
/// Ollama is probed on its native `/api/version` first (which also proves
/// the server is Ollama and reports its version), then on `/api/tags` for
/// the model list with sizes. Other servers are probed on `/v1/models`.
/// Any transport failure returns an unreachable result instead of throwing.
Future<LocalServerProbeResult> probeLocalServer(
  LocalServerConfig config,
  http.Client client,
) async {
  final baseUrl = config.normalizedBaseUrl;
  final timeout = Duration(seconds: config.timeoutSecs);
  try {
    if (config.kind.hasNativeOllamaApi) {
      final versionResponse = await client
          .get(Uri.parse(config.ollamaVersionUrl))
          .timeout(timeout);
      if (versionResponse.statusCode < 200 || versionResponse.statusCode >= 300) {
        return LocalServerProbeResult(
          reachable: false,
          detail: 'Server answered but is not Ollama.',
          error: localServerHttpErrorMessage(
            versionResponse.statusCode,
            versionResponse.body,
          ),
        );
      }
      final version = parseOllamaVersion(
        jsonDecode(versionResponse.body) as Map<String, Object?>,
      );
      final tagsResponse = await client
          .get(Uri.parse(config.ollamaTagsUrl))
          .timeout(timeout);
      final models = tagsResponse.statusCode >= 200 && tagsResponse.statusCode < 300
          ? parseOllamaTags(
              jsonDecode(tagsResponse.body) as Map<String, Object?>,
            )
          : const <LocalServerModel>[];
      final versionLabel =
          version == null ? 'Ollama' : 'Ollama $version';
      return LocalServerProbeResult(
        reachable: true,
        detail:
            '$versionLabel at $baseUrl, ${models.length} model${models.length == 1 ? '' : 's'}.',
        version: version,
        models: models,
      );
    }
    final modelsResponse = await client
        .get(Uri.parse(config.modelsUrl))
        .timeout(timeout);
    if (modelsResponse.statusCode < 200 || modelsResponse.statusCode >= 300) {
      return LocalServerProbeResult(
        reachable: false,
        detail: 'Server answered with an error.',
        error: localServerHttpErrorMessage(
          modelsResponse.statusCode,
          modelsResponse.body,
        ),
      );
    }
    final modelIds = parseOpenAiModels(
      jsonDecode(modelsResponse.body) as Map<String, Object?>,
    );
    return LocalServerProbeResult(
      reachable: true,
      detail:
          '${config.kind.displayName} at $baseUrl, ${modelIds.length} model${modelIds.length == 1 ? '' : 's'}.',
      modelIds: modelIds,
    );
  } on TimeoutException {
    return LocalServerProbeResult(
      reachable: false,
      detail: 'Server did not answer in time.',
      error:
          'Local server at $baseUrl did not answer within ${config.timeoutSecs}s. Check the server URL and that the server is running.',
    );
  } catch (error) {
    return LocalServerProbeResult(
      reachable: false,
      detail: 'Server is unreachable.',
      error: localServerUnreachableMessage(baseUrl),
    );
  }
}

/// Pulls a model onto an Ollama server (`POST /api/pull`).
Future<String> pullLocalServerModel(
  LocalServerConfig config,
  String model,
  http.Client client,
) async {
  final response = await client
      .post(
        Uri.parse(config.ollamaPullUrl),
        headers: <String, String>{'Content-Type': 'application/json'},
        body: jsonEncode(buildLocalServerPullBody(model)),
      )
      .timeout(const Duration(minutes: 10));
  if (response.statusCode >= 200 && response.statusCode < 300) {
    return 'Pulled $model on ${config.normalizedBaseUrl}.';
  }
  throw StateError(
    localServerHttpErrorMessage(response.statusCode, response.body, model: model),
  );
}

/// Deletes a model from an Ollama server (`DELETE /api/delete`).
Future<String> deleteLocalServerModel(
  LocalServerConfig config,
  String model,
  http.Client client,
) async {
  final response = await client
      .delete(
        Uri.parse(config.ollamaDeleteUrl),
        headers: <String, String>{'Content-Type': 'application/json'},
        body: jsonEncode(buildLocalServerDeleteBody(model)),
      )
      .timeout(Duration(seconds: config.timeoutSecs));
  if (response.statusCode >= 200 && response.statusCode < 300) {
    return 'Deleted $model from ${config.normalizedBaseUrl}.';
  }
  throw StateError(
    localServerHttpErrorMessage(response.statusCode, response.body, model: model),
  );
}

/// Settings form for one local AI server.
class LocalServerSettingsPanel extends StatefulWidget {
  const LocalServerSettingsPanel({
    super.key,
    GeneratedCoreProxyClients? clients,
    this.httpClient,
  })  : clients =
          clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  /// Core clients. Defaults to the live bridge when omitted; tests pass a
  /// fake bridge through [GeneratedCoreProxyClients].
  final GeneratedCoreProxyClients clients;

  /// HTTP client for the server probe and pull/delete. Tests pass a mock.
  final http.Client? httpClient;

  @override
  State<LocalServerSettingsPanel> createState() =>
      _LocalServerSettingsPanelState();
}

class _LocalServerSettingsPanelState extends State<LocalServerSettingsPanel> {
  LocalServerKind _kind = LocalServerKind.ollama;
  final _hostController = TextEditingController(text: 'localhost');
  final _portController = TextEditingController(text: '11434');
  bool _portEdited = false;
  final _modelController = TextEditingController();
  final _contextController = TextEditingController();
  final _threadsController = TextEditingController();
  final _gpuLayersController = TextEditingController();
  final _timeoutController = TextEditingController(
    text: '${LocalServerConfig.defaultTimeoutSecs}',
  );
  final _vramController = TextEditingController();
  final _ramController = TextEditingController();
  bool _autoDiscover = true;

  bool _busy = false;
  String? _status;
  bool _statusOk = false;
  List<LocalServerModel> _models = const <LocalServerModel>[];
  List<String> _modelIds = const <String>[];
  String? _providerId;
  String? _pullingModel;
  String? _deletingModel;

  http.Client? _defaultHttpClient;

  http.Client get _http =>
      widget.httpClient ?? (_defaultHttpClient ??= http.Client());

  @override
  void dispose() {
    _defaultHttpClient?.close();
    _hostController.dispose();
    _portController.dispose();
    _modelController.dispose();
    _contextController.dispose();
    _threadsController.dispose();
    _gpuLayersController.dispose();
    _timeoutController.dispose();
    _vramController.dispose();
    _ramController.dispose();
    super.dispose();
  }

  /// Server config built from the form as it stands right now.
  LocalServerConfig get _config {
    final host = _hostController.text.trim();
    final port = int.tryParse(_portController.text.trim()) ?? _kind.defaultPort;
    final baseUrl = host.contains('://') ? host : '$host:$port';
    return LocalServerConfig(
      kind: _kind,
      baseUrl: baseUrl,
      model: _modelController.text.trim(),
      options: LocalServerOptions(
        contextSize: int.tryParse(_contextController.text.trim()),
        threads: int.tryParse(_threadsController.text.trim()),
        gpuLayers: int.tryParse(_gpuLayersController.text.trim()),
      ),
      timeoutSecs:
          int.tryParse(_timeoutController.text.trim()) ??
          LocalServerConfig.defaultTimeoutSecs,
      autoDiscover: _autoDiscover,
    );
  }

  /// Live VRAM estimate for the typed model and context size, if any.
  VramEstimate? get _vramEstimate {
    final model = _modelController.text.trim();
    if (model.isEmpty) {
      return null;
    }
    final contextSize =
        int.tryParse(_contextController.text.trim()) ?? 4096;
    return estimateVramForModel(model, contextSize);
  }

  void _onKindChanged(LocalServerKind? kind) {
    if (kind == null || kind == _kind) {
      return;
    }
    setState(() {
      _kind = kind;
      if (!_portEdited) {
        _portController.text = '${kind.defaultPort}';
      }
    });
  }

  void _setStatus(String message, {required bool ok}) {
    setState(() {
      _status = message;
      _statusOk = ok;
    });
  }

  /// Pings the server, lists its models, saves it as a Core provider, and
  /// runs Core's chat connection test for the chosen model.
  Future<void> _testConnection() async {
    final config = _config;
    if (config.normalizedBaseUrl.isEmpty ||
        _hostController.text.trim().isEmpty) {
      _setStatus('Enter a server host first.', ok: false);
      return;
    }
    setState(() {
      _busy = true;
      _status = 'Connecting to ${config.normalizedBaseUrl}...';
      _statusOk = false;
    });
    try {
      final probe = await probeLocalServer(config, _http);
      if (!mounted) {
        return;
      }
      if (!probe.reachable) {
        setState(() {
          _models = const <LocalServerModel>[];
          _modelIds = const <String>[];
        });
        _setStatus(probe.error ?? probe.detail, ok: false);
        return;
      }
      setState(() {
        _models = probe.models;
        _modelIds = probe.modelIds;
      });
      var detail = probe.detail;
      final providerId = await _ensureProvider(config);
      if (!mounted) {
        return;
      }
      setState(() => _providerId = providerId);
      detail += ' Saved as provider "${config.kind.displayName}".';
      final model = _modelController.text.trim();
      if (model.isNotEmpty) {
        await _ensureModel(providerId, model);
        if (!mounted) {
          return;
        }
        final report = await widget.clients.application.testModelConnection(
          providerId: providerId,
          modelId: model,
        );
        if (!mounted) {
          return;
        }
        if (report.success) {
          detail += ' Chat test passed for $model.';
        } else {
          final failures = report.items
              .where((item) => !item.success)
              .map((item) => item.error ?? item.type.value)
              .join('; ');
          detail += ' Chat test failed for $model'
              '${failures.isEmpty ? '.' : ': $failures'}';
        }
        _setStatus(detail, ok: report.success);
        return;
      }
      if (probe.modelNames.isNotEmpty) {
        detail += ' Pick a model below to finish setup.';
      } else {
        detail += ' No models found on the server yet.';
      }
      _setStatus(detail, ok: true);
    } catch (error) {
      if (!mounted) {
        return;
      }
      _setStatus('Connection test failed: $error', ok: false);
    } finally {
      if (mounted) {
        setState(() => _busy = false);
      }
    }
  }

  /// Finds the provider profile for this server kind, creating it when missing.
  Future<String> _ensureProvider(LocalServerConfig config) async {
    final manager = widget.clients.preferencesModelConfigManager;
    final profiles = await manager.getProviderProfiles();
    for (final profile in profiles) {
      if (profile.providerTypeId == config.kind.providerTypeId) {
        return profile.id;
      }
    }
    return manager.createProvider(
      name: config.kind.displayName,
      providerTypeId: config.kind.providerTypeId,
      endpoint: config.chatCompletionsUrl,
    );
  }

  /// Adds the model to the provider profile when it is not there yet, so the
  /// chat model picker can select it.
  Future<void> _ensureModel(String providerId, String model) async {
    final manager = widget.clients.preferencesModelConfigManager;
    final profiles = await manager.getProviderProfiles();
    final profile = profiles
        .where((candidate) => candidate.id == providerId)
        .firstOrNull;
    if (profile != null &&
        profile.models.any((existing) => existing.id == model)) {
      return;
    }
    await manager.createProviderModel(providerId: providerId, modelId: model);
  }

  /// Re-lists the server's models without touching provider or chat-test state.
  Future<void> _refreshDiscoveredModels() async {
    final probe = await probeLocalServer(_config, _http);
    if (!mounted || !probe.reachable) {
      return;
    }
    setState(() {
      _models = probe.models;
      _modelIds = probe.modelIds;
    });
  }

  Future<void> _pullModel(String model) async {
    final config = _config;
    setState(() => _pullingModel = model);
    try {
      final message = await pullLocalServerModel(config, model, _http);
      if (!mounted) {
        return;
      }
      await _refreshDiscoveredModels();
      if (!mounted) {
        return;
      }
      _setStatus(message, ok: true);
    } catch (error) {
      if (!mounted) {
        return;
      }
      _setStatus('$error', ok: false);
    } finally {
      if (mounted) {
        setState(() => _pullingModel = null);
      }
    }
  }

  Future<void> _deleteModel(String model) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Delete local model'),
        content: Text('Delete $model from ${_config.normalizedBaseUrl}?'),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true) {
      return;
    }
    final config = _config;
    setState(() => _deletingModel = model);
    try {
      final message = await deleteLocalServerModel(config, model, _http);
      if (!mounted) {
        return;
      }
      await _refreshDiscoveredModels();
      if (!mounted) {
        return;
      }
      _setStatus(message, ok: true);
    } catch (error) {
      if (!mounted) {
        return;
      }
      _setStatus('$error', ok: false);
    } finally {
      if (mounted) {
        setState(() => _deletingModel = null);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final config = _config;
    final estimate = _vramEstimate;
    final vramGib = double.tryParse(_vramController.text.trim());
    final ramGib = double.tryParse(_ramController.text.trim());
    final canRun = estimate == null
        ? null
        : checkCanRun(
            estimate,
            availableVramGib: vramGib,
            systemRamGib: ramGib,
          );
    final discovered = _models.isNotEmpty
        ? _models.map((model) => model.name).toList(growable: false)
        : _modelIds;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        DropdownButtonFormField<LocalServerKind>(
          initialValue: _kind,
          decoration: const InputDecoration(
            labelText: 'Server',
            helperText:
                'Ollama, LM Studio, and llama.cpp speak OpenAI-compatible chat; Ollama also has native pull and delete.',
            helperMaxLines: 3,
          ),
          items: <DropdownMenuItem<LocalServerKind>>[
            for (final kind in LocalServerKind.values)
              DropdownMenuItem<LocalServerKind>(
                value: kind,
                child: Text(kind.displayName),
              ),
          ],
          onChanged: _busy ? null : _onKindChanged,
        ),
        const SizedBox(height: 12),
        Row(
          children: <Widget>[
            Expanded(
              flex: 3,
              child: TextField(
                controller: _hostController,
                decoration: const InputDecoration(
                  labelText: 'Server host',
                  hintText: 'localhost',
                  helperText:
                      'On this device, localhost means this phone. For a server on your computer, use its LAN address, e.g. 192.168.1.10.',
                  helperMaxLines: 3,
                ),
                keyboardType: TextInputType.url,
                onChanged: (_) => setState(() {}),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              flex: 2,
              child: TextField(
                controller: _portController,
                decoration: const InputDecoration(labelText: 'Port'),
                keyboardType: TextInputType.number,
                onChanged: (_) => setState(() => _portEdited = true),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        SelectableText(
          'Server URL: ${config.normalizedBaseUrl}',
          style: Theme.of(context).textTheme.bodySmall,
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _modelController,
          decoration: const InputDecoration(
            labelText: 'Model',
            hintText: 'llama3.1:8b',
            helperText:
                'Type a model name, or test the connection and pick one the server lists.',
            helperMaxLines: 2,
          ),
          onChanged: (_) => setState(() {}),
        ),
        if (discovered.isNotEmpty) ...<Widget>[
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: <Widget>[
              for (final name in discovered)
                ChoiceChip(
                  label: Text(name),
                  selected: _modelController.text.trim() == name,
                  onSelected: (_) => setState(
                    () => _modelController.text = name,
                  ),
                ),
            ],
          ),
        ],
        const SizedBox(height: 12),
        Row(
          children: <Widget>[
            Expanded(
              child: TextField(
                controller: _contextController,
                decoration: const InputDecoration(
                  labelText: 'Context size',
                  hintText: '4096',
                ),
                keyboardType: TextInputType.number,
                onChanged: (_) => setState(() {}),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: TextField(
                controller: _threadsController,
                decoration: const InputDecoration(
                  labelText: 'Threads',
                  hintText: 'Server default',
                ),
                keyboardType: TextInputType.number,
                onChanged: (_) => setState(() {}),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: TextField(
                controller: _gpuLayersController,
                decoration: const InputDecoration(
                  labelText: 'GPU layers',
                  hintText: '-1 = all',
                ),
                keyboardType: TextInputType.number,
                onChanged: (_) => setState(() {}),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Row(
          children: <Widget>[
            Expanded(
              child: TextField(
                controller: _timeoutController,
                decoration: const InputDecoration(
                  labelText: 'Timeout (seconds)',
                ),
                keyboardType: TextInputType.number,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: SwitchListTile(
                title: const Text('Auto-discover models'),
                value: _autoDiscover,
                onChanged: (value) => setState(() => _autoDiscover = value),
                contentPadding: EdgeInsets.zero,
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        if (estimate != null)
          Card(
            color: colors.surfaceContainerLow,
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    'Can I run it? About ${formatGib(estimate.totalGib)} '
                    '(${formatGib(estimate.weightsGib)} weights + '
                    '${formatGib(estimate.kvCacheGib)} KV cache)',
                    style: Theme.of(context).textTheme.titleSmall,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    canRun == null
                        ? 'Enter available VRAM and system RAM below for a verdict.'
                        : canRun.message,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: <Widget>[
                      Expanded(
                        child: TextField(
                          controller: _vramController,
                          decoration: const InputDecoration(
                            labelText: 'Available VRAM (GiB)',
                            hintText: 'e.g. 8',
                          ),
                          keyboardType: const TextInputType.numberWithOptions(
                            decimal: true,
                          ),
                          onChanged: (_) => setState(() {}),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextField(
                          controller: _ramController,
                          decoration: const InputDecoration(
                            labelText: 'System RAM (GiB)',
                            hintText: 'e.g. 16',
                          ),
                          keyboardType: const TextInputType.numberWithOptions(
                            decimal: true,
                          ),
                          onChanged: (_) => setState(() {}),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Estimate only. The server also needs room for batch size and offloading.',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
              ),
            ),
          ),
        const SizedBox(height: 12),
        Row(
          children: <Widget>[
            FilledButton.icon(
              onPressed: _busy ? null : _testConnection,
              icon: _busy
                  ? const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.wifi_tethering_rounded, size: 18),
              label: const Text('Test connection'),
            ),
            const SizedBox(width: 8),
            if (_kind.hasNativeOllamaApi) ...<Widget>[
              OutlinedButton.icon(
                onPressed: _busy ||
                        _pullingModel != null ||
                        _modelController.text.trim().isEmpty
                    ? null
                    : () => _pullModel(_modelController.text.trim()),
                icon: const Icon(Icons.download_rounded, size: 18),
                label: Text(
                  _pullingModel == null ? 'Pull model' : 'Pulling...',
                ),
              ),
              const SizedBox(width: 8),
              OutlinedButton.icon(
                onPressed: _busy ||
                        _deletingModel != null ||
                        _modelController.text.trim().isEmpty
                    ? null
                    : () => _deleteModel(_modelController.text.trim()),
                icon: const Icon(Icons.delete_outline_rounded, size: 18),
                label: Text(
                  _deletingModel == null ? 'Delete model' : 'Deleting...',
                ),
              ),
            ],
          ],
        ),
        if (_status != null) ...<Widget>[
          const SizedBox(height: 8),
          Text(
            _status!,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
              color: _statusOk
                  ? colors.primary
                  : colors.error,
            ),
          ),
        ],
        if (_providerId != null) ...<Widget>[
          const SizedBox(height: 4),
          Text(
            'Saved as a provider. Pick its model in the chat model picker to start chatting locally.',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
        if (_models.isNotEmpty) ...<Widget>[
          const SizedBox(height: 12),
          Text('Models on this server', style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: 4),
          for (final model in _models)
            ListTile(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text(model.name),
              subtitle: Text(
                <String>[
                  if (model.sizeGib != null)
                    formatGib(model.sizeGib!),
                  if (model.parameterSize != null) model.parameterSize!,
                  if (model.quantization != null) model.quantization!,
                ].join('  '),
              ),
              trailing: _kind.hasNativeOllamaApi
                  ? IconButton(
                      tooltip: 'Delete ${model.name}',
                      icon: const Icon(Icons.delete_outline_rounded, size: 20),
                      onPressed: _busy || _deletingModel != null
                          ? null
                          : () => _deleteModel(model.name),
                    )
                  : null,
              onTap: () => setState(
                () => _modelController.text = model.name,
              ),
            ),
        ],
      ],
    );
  }
}
