// ignore_for_file: file_names

import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';

/// External HTTP Chat and native A2A server settings.
///
/// One native server serves the web chat page, `/api/chat`,
/// `/v1/chat/completions`, the A2A agent card at
/// `/.well-known/agent-card.json`, and A2A JSON-RPC `message/send` and
/// `tasks/get`. It is off by default. Every field here maps to a server
/// behavior in Rust; there are no dead toggles.
///
/// Replies come from the configured chat model directly: no tool
/// execution, no character card or memory, and nothing is written into
/// the in-app chat history. Streaming and A2A push notifications are
/// not implemented, and the agent card says so.
class ExternalHttpChatSettingsPanel extends StatefulWidget {
  const ExternalHttpChatSettingsPanel({
    super.key,
    GeneratedCoreProxyClients? clients,
    this.loadConfigOverride,
    this.saveConfigOverride,
    this.loadStatusOverride,
    this.resetTokenOverride,
    this.restartOverride,
  }) : clients =
           clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  final GeneratedCoreProxyClients clients;

  /// Test seams. Production uses the generated core proxy.
  final Future<Map<String, dynamic>> Function()? loadConfigOverride;
  final Future<Map<String, dynamic>> Function(Map<String, dynamic> config)?
  saveConfigOverride;
  final Future<Map<String, dynamic>> Function()? loadStatusOverride;
  final Future<Map<String, dynamic>> Function()? resetTokenOverride;
  final Future<Map<String, dynamic>> Function()? restartOverride;

  @override
  State<ExternalHttpChatSettingsPanel> createState() =>
      _ExternalHttpChatSettingsPanelState();
}

class _ExternalHttpChatSettingsPanelState
    extends State<ExternalHttpChatSettingsPanel> {
  Map<String, dynamic>? _config;
  Map<String, dynamic>? _status;
  Object? _error;
  bool _busy = false;
  bool _tokenVisible = false;
  final Map<String, TextEditingController> _controllers =
      <String, TextEditingController>{};

  TextEditingController _controller(String key) {
    return _controllers.putIfAbsent(key, () {
      final value = _config?[key];
      return TextEditingController(text: value?.toString() ?? '');
    });
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final controller in _controllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  Future<Map<String, dynamic>> _loadConfig() async {
    if (widget.loadConfigOverride != null) return widget.loadConfigOverride!();
    final json = await widget.clients.application.getExternalHttpChatConfig();
    return jsonDecode(json) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> _loadStatus() async {
    if (widget.loadStatusOverride != null) return widget.loadStatusOverride!();
    final json = await widget.clients.application.getExternalHttpChatStatus();
    return jsonDecode(json) as Map<String, dynamic>;
  }

  Future<void> _load() async {
    try {
      final config = await _loadConfig();
      final status = await _loadStatus();
      if (!mounted) return;
      setState(() {
        _config = config;
        _status = status;
        _error = null;
        for (final entry in _controllers.entries) {
          entry.value.text = config[entry.key]?.toString() ?? '';
        }
      });
    } catch (error) {
      if (!mounted) return;
      setState(() => _error = error);
    }
  }

  void _notify(String message, {bool error = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          backgroundColor: error ? Theme.of(context).colorScheme.error : null,
        ),
      );
  }

  bool _bool(String key) => _config?[key] == true;

  void _setBool(String key, bool value) {
    setState(() => _config?[key] = value);
  }

  /// Reads every text field back into the config map, parsing numbers.
  /// Returns an error message, or null when the form is valid.
  String? _collect() {
    final config = _config;
    if (config == null) return 'Settings are still loading.';
    const intFields = <String>[
      'port',
      'historyTurns',
      'maxTasks',
      'taskRetentionMinutes',
      'maxRequestBytes',
      'requestTimeoutSeconds',
    ];
    for (final key in intFields) {
      final parsed = int.tryParse(_controller(key).text.trim());
      if (parsed == null) return '$key must be a whole number.';
      config[key] = parsed;
    }
    const textFields = <String>[
      'bindAddress',
      'bearerToken',
      'corsAllowedOrigins',
      'agentName',
      'agentDescription',
      'agentVersion',
      'providerOrganization',
      'providerUrl',
      'documentationUrl',
      'publicBaseUrl',
      'skillId',
      'skillName',
      'skillDescription',
      'skillTags',
      'systemPrompt',
    ];
    for (final key in textFields) {
      config[key] = _controller(key).text.trim();
    }
    return validateExternalHttpConfig(config);
  }

  Future<void> _applyResult(Map<String, dynamic> result) async {
    final config = result['config'] as Map<String, dynamic>?;
    final status = result['status'] as Map<String, dynamic>?;
    if (!mounted) return;
    setState(() {
      if (config != null) {
        _config = config;
        for (final entry in _controllers.entries) {
          entry.value.text = config[entry.key]?.toString() ?? '';
        }
      }
      if (status != null) _status = status;
    });
    final lastError = status?['lastError']?.toString();
    if (lastError != null && lastError.isNotEmpty) {
      _notify(lastError, error: true);
    } else if (status?['running'] == true) {
      _notify('Server running on ${status?['boundAddress']}.');
    } else {
      _notify('Saved. Server is off.');
    }
  }

  Future<void> _save() async {
    final problem = _collect();
    if (problem != null) {
      _notify(problem, error: true);
      return;
    }
    setState(() => _busy = true);
    try {
      final config = Map<String, dynamic>.from(_config!);
      final result = widget.saveConfigOverride != null
          ? await widget.saveConfigOverride!(config)
          : jsonDecode(
                  await widget.clients.application.saveExternalHttpChatConfig(
                    configJson: jsonEncode(config),
                  ),
                )
                as Map<String, dynamic>;
      await _applyResult(result);
    } catch (error) {
      _notify('$error', error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _resetToken() async {
    setState(() => _busy = true);
    try {
      final result = widget.resetTokenOverride != null
          ? await widget.resetTokenOverride!()
          : jsonDecode(
                  await widget.clients.application.resetExternalHttpChatToken(),
                )
                as Map<String, dynamic>;
      await _applyResult(result);
      _notify('New token generated. The old token no longer works.');
    } catch (error) {
      _notify('$error', error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _restart() async {
    setState(() => _busy = true);
    try {
      final status = widget.restartOverride != null
          ? await widget.restartOverride!()
          : jsonDecode(
                  await widget.clients.application.restartExternalHttpChat(),
                )
                as Map<String, dynamic>;
      if (!mounted) return;
      setState(() => _status = status);
      final lastError = status['lastError']?.toString();
      if (lastError != null && lastError.isNotEmpty) {
        _notify(lastError, error: true);
      } else {
        _notify(
          status['running'] == true
              ? 'Server running on ${status['boundAddress']}.'
              : 'Server is off. Enable it and save to start it.',
        );
      }
    } catch (error) {
      _notify('$error', error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _copy(String label, String text) async {
    await Clipboard.setData(ClipboardData(text: text));
    _notify('$label copied.');
  }

  @override
  Widget build(BuildContext context) {
    if (_error != null) {
      return ListTile(
        leading: const Icon(Icons.error_outline),
        title: const Text('External HTTP Chat and A2A server'),
        subtitle: Text('Could not load settings: $_error'),
        trailing: IconButton(icon: const Icon(Icons.refresh), onPressed: _load),
      );
    }
    if (_config == null) {
      return const ListTile(
        leading: Icon(Icons.dns_outlined),
        title: Text('External HTTP Chat and A2A server'),
        subtitle: Text('Loading...'),
      );
    }
    final status = _status ?? const <String, dynamic>{};
    final urls =
        (status['urls'] as Map?)?.cast<String, dynamic>() ??
        const <String, dynamic>{};
    final running = status['running'] == true;
    final lastError = status['lastError']?.toString();
    final bind = _controller('bindAddress').text.trim();
    final loopback = bind == '127.0.0.1' || bind == '::1';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        ListTile(
          leading: const Icon(Icons.dns_outlined),
          title: const Text('External HTTP Chat and A2A server'),
          subtitle: Text(
            running
                ? 'Running on ${status['boundAddress']}. '
                      '${status['requestCount'] ?? 0} requests, '
                      '${status['taskCount'] ?? 0} tasks, '
                      '${status['contextCount'] ?? 0} conversations.'
                : 'Off. Nothing listens until you enable it and save.',
          ),
        ),
        if (lastError != null && lastError.isNotEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text(
              lastError,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ),
        _switch(
          'enabled',
          'Enable server',
          'Starts listening when you save. Default off.',
        ),
        _switch(
          'a2aEnabled',
          'A2A agent',
          'Agent card plus JSON-RPC message/send and tasks/get.',
        ),
        _switch(
          'externalChatEnabled',
          'External HTTP Chat API',
          'POST /api/chat and POST /v1/chat/completions.',
        ),
        _switch(
          'webUiEnabled',
          'Web chat page',
          'Built-in chat page at the server root URL.',
        ),
        _section('Network'),
        _text(
          'bindAddress',
          'Bind address',
          helper:
              '0.0.0.0 reaches the whole local network. 127.0.0.1 is this device only.',
        ),
        Wrap(
          spacing: 8,
          children: <Widget>[
            ChoiceChip(
              label: const Text('All interfaces (0.0.0.0)'),
              selected: bind == '0.0.0.0',
              onSelected: (_) =>
                  setState(() => _controller('bindAddress').text = '0.0.0.0'),
            ),
            ChoiceChip(
              label: const Text('This device only (127.0.0.1)'),
              selected: bind == '127.0.0.1',
              onSelected: (_) =>
                  setState(() => _controller('bindAddress').text = '127.0.0.1'),
            ),
          ],
        ),
        _text(
          'port',
          'Port',
          helper: '1024 to 65535. Ports below 1024 need root on Android.',
          keyboardType: TextInputType.number,
        ),
        _text(
          'publicBaseUrl',
          'Public base URL (optional)',
          helper:
              'For the agent card behind a proxy, for example https://agent.example.com. Empty uses the request address.',
        ),
        _section('Authentication'),
        _switch(
          'requireAuth',
          'Require bearer token',
          'Clients send Authorization: Bearer <token>.',
        ),
        if (!_bool('requireAuth') && !loopback)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Text(
              'Warning: with auth off and a non-loopback bind, anyone on '
              'the network can use your configured model and spend your '
              'API quota.',
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: TextField(
            controller: _controller('bearerToken'),
            obscureText: !_tokenVisible,
            decoration: InputDecoration(
              labelText: 'Bearer token',
              helperText:
                  'At least 8 characters. Empty generates one when you enable the server.',
              suffixIcon: Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  IconButton(
                    icon: Icon(
                      _tokenVisible
                          ? Icons.visibility_off_outlined
                          : Icons.visibility_outlined,
                    ),
                    tooltip: _tokenVisible ? 'Hide token' : 'Show token',
                    onPressed: () =>
                        setState(() => _tokenVisible = !_tokenVisible),
                  ),
                  IconButton(
                    icon: const Icon(Icons.copy_outlined),
                    tooltip: 'Copy token',
                    onPressed: () =>
                        _copy('Token', _controller('bearerToken').text.trim()),
                  ),
                ],
              ),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: OutlinedButton.icon(
            onPressed: _busy ? null : _resetToken,
            icon: const Icon(Icons.key_outlined),
            label: const Text('Generate new token'),
          ),
        ),
        _switch(
          'agentCardPublic',
          'Public agent card',
          'Serve /.well-known/agent-card.json without auth. The card never contains the token.',
        ),
        _section('CORS'),
        _switch(
          'corsEnabled',
          'Enable CORS',
          'Answer browser preflights and send CORS headers.',
        ),
        _text(
          'corsAllowedOrigins',
          'Allowed origins',
          helper: 'Comma separated, or * for any origin.',
        ),
        _section('Agent card'),
        _text('agentName', 'Agent name'),
        _text('agentDescription', 'Agent description', maxLines: 3),
        _text('agentVersion', 'Agent version'),
        _text('providerOrganization', 'Provider organization'),
        _text('providerUrl', 'Provider URL'),
        _text('documentationUrl', 'Documentation URL'),
        _text('skillId', 'Skill id'),
        _text('skillName', 'Skill name'),
        _text('skillDescription', 'Skill description', maxLines: 3),
        _text('skillTags', 'Skill tags', helper: 'Comma separated.'),
        _section('Chat behavior'),
        _text(
          'systemPrompt',
          'System prompt (optional)',
          helper: 'Prepended to every external conversation.',
          maxLines: 4,
        ),
        _switch(
          'enableThinking',
          'Allow model thinking',
          'The chat model thinks at the level set on the model.',
        ),
        _switch(
          'recordTokenUsage',
          'Record token usage',
          'Count external calls in usage statistics.',
        ),
        _text(
          'historyTurns',
          'History turns per conversation',
          helper: '0 to 200. 0 is stateless. History is in memory only.',
          keyboardType: TextInputType.number,
        ),
        _switch(
          'defaultBlocking',
          'A2A waits by default',
          'message/send waits for the reply unless the caller asks to return immediately.',
        ),
        _switch(
          'allowTaskCancel',
          'Allow tasks/cancel',
          'Marks the task canceled and discards the reply. The model call itself is not aborted.',
        ),
        _section('Limits'),
        _text(
          'maxTasks',
          'Max retained tasks',
          helper: '1 to 1000 finished tasks kept for tasks/get.',
          keyboardType: TextInputType.number,
        ),
        _text(
          'taskRetentionMinutes',
          'Task retention (minutes)',
          helper: '1 to 10080.',
          keyboardType: TextInputType.number,
        ),
        _text(
          'maxRequestBytes',
          'Max request size (bytes)',
          helper: '1024 to 10485760.',
          keyboardType: TextInputType.number,
        ),
        _text(
          'requestTimeoutSeconds',
          'Model reply timeout (seconds)',
          helper: '5 to 1800.',
          keyboardType: TextInputType.number,
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
          child: FilledButton.icon(
            onPressed: _busy ? null : _save,
            icon: const Icon(Icons.save_outlined),
            label: Text(_busy ? 'Working...' : 'Save and apply'),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: OutlinedButton.icon(
            onPressed: _busy ? null : _restart,
            icon: const Icon(Icons.restart_alt_outlined),
            label: const Text('Restart server'),
          ),
        ),
        _section('URLs and examples'),
        const Padding(
          padding: EdgeInsets.symmetric(horizontal: 16),
          child: Text(
            'With a 0.0.0.0 bind, replace <device-ip> with this device '
            'local network address. The server is plain HTTP, not HTTPS. '
            'Use it on a network you trust, or behind your own proxy.',
          ),
        ),
        _copyTile('Web chat URL', urls['webUrl']?.toString() ?? ''),
        _copyTile('Agent card URL', urls['agentCardUrl']?.toString() ?? ''),
        _copyTile('A2A JSON-RPC URL', urls['a2aUrl']?.toString() ?? ''),
        _copyTile('Chat API URL', urls['chatUrl']?.toString() ?? ''),
        _copyTile('OpenAI-compatible URL', urls['openAiUrl']?.toString() ?? ''),
        _copyTile(
          'A2A message/send example',
          const JsonEncoder.withIndent('  ').convert(<String, dynamic>{
            'jsonrpc': '2.0',
            'id': 1,
            'method': 'message/send',
            'params': <String, dynamic>{
              'message': <String, dynamic>{
                'role': 'user',
                'parts': <Map<String, dynamic>>[
                  <String, dynamic>{'kind': 'text', 'text': 'Hello'},
                ],
                'messageId': 'msg-1',
              },
              'configuration': <String, dynamic>{'blocking': true},
            },
          }),
        ),
        const Padding(
          padding: EdgeInsets.fromLTRB(16, 12, 16, 20),
          child: Text(
            'Limits, plainly: replies are direct chat model calls. No '
            'tool execution, character card, memory, or in-app chat '
            'history. No streaming, no A2A push notifications, text '
            'parts only. Conversation history and tasks live in memory '
            'and are lost when the server stops.',
          ),
        ),
      ],
    );
  }

  Widget _section(String title) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 4),
      child: Text(
        title,
        style: Theme.of(context).textTheme.titleSmall?.copyWith(
          color: Theme.of(context).colorScheme.primary,
        ),
      ),
    );
  }

  Widget _switch(String key, String title, String subtitle) {
    return SwitchListTile(
      title: Text(title),
      subtitle: Text(subtitle),
      value: _bool(key),
      onChanged: _busy ? null : (value) => _setBool(key, value),
    );
  }

  Widget _text(
    String key,
    String label, {
    String? helper,
    TextInputType? keyboardType,
    int maxLines = 1,
  }) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
      child: TextField(
        controller: _controller(key),
        keyboardType: keyboardType,
        maxLines: maxLines,
        decoration: InputDecoration(labelText: label, helperText: helper),
      ),
    );
  }

  Widget _copyTile(String label, String text) {
    return ListTile(
      title: Text(label),
      subtitle: SelectableText(text),
      trailing: IconButton(
        icon: const Icon(Icons.copy_outlined),
        tooltip: 'Copy $label',
        onPressed: text.isEmpty ? null : () => _copy(label, text),
      ),
    );
  }
}

/// Client-side mirror of the Rust validation, so mistakes are caught
/// before saving. Rust validates again and is the authority.
String? validateExternalHttpConfig(Map<String, dynamic> config) {
  final port = config['port'];
  if (port is! int || port < 1024 || port > 65535) {
    return 'Port must be between 1024 and 65535. Ports below 1024 need root on Android.';
  }
  final bind = (config['bindAddress']?.toString() ?? '').trim();
  if (bind.isEmpty || bind.contains(' ') || bind.contains('/')) {
    return 'Bind address must be an IP address, for example 0.0.0.0 or 127.0.0.1.';
  }
  final token = (config['bearerToken']?.toString() ?? '').trim();
  if (token.isNotEmpty && token.length < 8) {
    return 'Bearer token must be at least 8 characters, or empty to generate one.';
  }
  if ((config['agentName']?.toString() ?? '').trim().isEmpty) {
    return 'Agent name must not be empty.';
  }
  final ranges = <String, (int, int)>{
    'historyTurns': (0, 200),
    'maxTasks': (1, 1000),
    'taskRetentionMinutes': (1, 10080),
    'maxRequestBytes': (1024, 10485760),
    'requestTimeoutSeconds': (5, 1800),
  };
  for (final entry in ranges.entries) {
    final value = config[entry.key];
    if (value is! int || value < entry.value.$1 || value > entry.value.$2) {
      return '${entry.key} must be between ${entry.value.$1} and ${entry.value.$2}.';
    }
  }
  if (config['enabled'] == true &&
      config['a2aEnabled'] != true &&
      config['externalChatEnabled'] != true &&
      config['webUiEnabled'] != true) {
    return 'Enable at least one of A2A, External HTTP Chat, or the web page, or turn the server off.';
  }
  return null;
}
