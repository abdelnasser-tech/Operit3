// ignore_for_file: file_names

import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';

/// External MCP relay and tunnel mode settings.
///
/// External MCP clients get scoped `list_devices` and `run_shell`
/// tools. Default off. Every tunnel mode is explicit opt-in:
/// loopback, LAN, Tailscale-only, or relay outbound where the phone
/// dials out over WebSocket to a self-hosted relay, so no inbound
/// port and no VPN are needed and it works behind CGNAT.
///
/// A token with the run_shell scope effectively grants remote shell.
/// Tokens are hashed at rest, shown once, and every call is audited.
class McpRelaySettingsPanel extends StatefulWidget {
  const McpRelaySettingsPanel({
    super.key,
    GeneratedCoreProxyClients? clients,
    this.loadConfigOverride,
    this.saveConfigOverride,
    this.loadStatusOverride,
    this.loadAuditOverride,
  }) : clients =
           clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  final GeneratedCoreProxyClients clients;

  /// Test seams. Production uses the generated core proxy.
  final Future<Map<String, dynamic>> Function()? loadConfigOverride;
  final Future<Map<String, dynamic>> Function(Map<String, dynamic> config)?
  saveConfigOverride;
  final Future<Map<String, dynamic>> Function()? loadStatusOverride;
  final Future<List<dynamic>> Function()? loadAuditOverride;

  @override
  State<McpRelaySettingsPanel> createState() => _McpRelaySettingsPanelState();
}

/// Tunnel modes in display order: value, title, explanation.
const List<(String, String, String)> mcpRelayModes =
    <(String, String, String)>[
      (
        'off',
        'Off',
        'No MCP surface. Nothing listens and nothing dials out.',
      ),
      (
        'loopback',
        'Loopback only',
        'Listens on 127.0.0.1. Only apps on this device can connect.',
      ),
      (
        'lan',
        'LAN',
        'Listens on the local network. Private and link-local peers '
            'only; public peers are denied even with port forwarding.',
      ),
      (
        'tailscale',
        'Tailscale only',
        'Accepts tailnet peers (100.64.0.0/10 and fd7a:115c:a1e0::/48) '
            'plus loopback. Everything else is denied.',
      ),
      (
        'relay',
        'Relay outbound',
        'No inbound port. The phone dials out over WebSocket to your '
            'self-hosted relay, so it works behind CGNAT with no VPN. '
            'The relay routes requests; this device validates every '
            'token and scope itself.',
      ),
    ];

/// Validates the form the same way Rust does, so problems show before
/// saving. Returns an error message, or null when valid.
String? validateMcpRelayConfig(Map<String, dynamic> config) {
  final mode = config['mode']?.toString() ?? 'off';
  final port = config['port'];
  if (port is! int || port < 1024 || port > 65535) {
    return 'Port must be between 1024 and 65535.';
  }
  final timeout = config['commandTimeoutSeconds'];
  if (timeout is! int || timeout < 1 || timeout > 3600) {
    return 'Command timeout must be between 1 and 3600 seconds.';
  }
  if (mode != 'off') {
    final tokens = config['tokens'];
    final active =
        tokens is List &&
        tokens.any((token) => token is Map && token['revoked'] != true);
    if (!active) {
      return 'Create at least one client token before enabling a '
          'tunnel mode.';
    }
  }
  if (mode == 'relay') {
    final url = config['relayUrl']?.toString().trim() ?? '';
    if (url.isEmpty) return 'Relay mode needs a relay URL.';
    final uri = Uri.tryParse(url);
    if (uri == null || uri.host.isEmpty) {
      return 'Relay URL is not a valid URL.';
    }
    if (uri.scheme != 'wss' && uri.scheme != 'ws') {
      return 'Relay URL must start with wss:// (ws:// only for loopback '
          'or a private relay you explicitly allow).';
    }
    if (uri.userInfo.isNotEmpty) {
      return 'Relay URL must not contain a username or password.';
    }
    if (uri.scheme == 'ws' &&
        uri.host != '127.0.0.1' &&
        uri.host != 'localhost' &&
        uri.host != '::1' &&
        config['allowPrivateRelayUrl'] != true) {
      return 'Plain ws:// is only allowed for loopback. Use wss://, or '
          'allow a private relay below.';
    }
    if (config['hasRelayDeviceSecret'] != true) {
      return 'Generate a device secret before enabling relay mode.';
    }
  }
  return null;
}

class _McpRelaySettingsPanelState extends State<McpRelaySettingsPanel> {
  Map<String, dynamic>? _config;
  Map<String, dynamic>? _status;
  List<dynamic> _audit = <dynamic>[];
  Object? _error;
  bool _busy = false;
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

  Future<void> _load() async {
    try {
      final config = widget.loadConfigOverride != null
          ? await widget.loadConfigOverride!()
          : jsonDecode(
                  await widget.clients.application.getMcpRelayConfig(),
                )
                as Map<String, dynamic>;
      final status = widget.loadStatusOverride != null
          ? await widget.loadStatusOverride!()
          : jsonDecode(
                  await widget.clients.application.getMcpRelayStatus(),
                )
                as Map<String, dynamic>;
      final audit = widget.loadAuditOverride != null
          ? await widget.loadAuditOverride!()
          : jsonDecode(await widget.clients.application.getMcpRelayAudit())
                as List<dynamic>;
      if (!mounted) return;
      setState(() {
        _config = config;
        _status = status;
        _audit = audit;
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

  String? _collect() {
    final config = _config;
    if (config == null) return 'Settings are still loading.';
    const intFields = <String>[
      'port',
      'commandTimeoutSeconds',
      'maxCommandChars',
      'maxOutputBytes',
      'auditRetention',
    ];
    for (final key in intFields) {
      final parsed = int.tryParse(_controller(key).text.trim());
      if (parsed == null) return '$key must be a whole number.';
      config[key] = parsed;
    }
    for (final key in const <String>['deviceName', 'relayUrl']) {
      config[key] = _controller(key).text.trim();
    }
    return validateMcpRelayConfig(config);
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
    }
  }

  Future<void> _run(
    Future<Map<String, dynamic>> Function() action, {
    String? doneMessage,
  }) async {
    setState(() => _busy = true);
    try {
      final result = await action();
      await _applyResult(result);
      if (doneMessage != null) _notify(doneMessage);
    } catch (error) {
      _notify('$error', error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _save() async {
    final problem = _collect();
    if (problem != null) {
      _notify(problem, error: true);
      return;
    }
    final config = Map<String, dynamic>.from(_config!);
    await _run(() async {
      return widget.saveConfigOverride != null
          ? await widget.saveConfigOverride!(config)
          : jsonDecode(
                  await widget.clients.application.saveMcpRelayConfig(
                    configJson: jsonEncode(config),
                  ),
                )
                as Map<String, dynamic>;
    }, doneMessage: 'Saved and applied.');
    await _load();
  }

  Future<void> _showSecretOnce({
    required String title,
    required String explanation,
    required List<(String, String)> values,
  }) async {
    if (!mounted) return;
    await showDialog<void>(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          title: Text(title),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(explanation),
                const SizedBox(height: 12),
                for (final (label, value) in values) ...<Widget>[
                  Text(label, style: Theme.of(dialogContext).textTheme.labelLarge),
                  SelectableText(value),
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton.icon(
                      icon: const Icon(Icons.copy),
                      label: const Text('Copy'),
                      onPressed: () =>
                          Clipboard.setData(ClipboardData(text: value)),
                    ),
                  ),
                ],
              ],
            ),
          ),
          actions: <Widget>[
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: const Text('Done'),
            ),
          ],
        );
      },
    );
  }

  Future<void> _createToken() async {
    final labelController = TextEditingController();
    var listDevices = true;
    var runShell = false;
    var runShellRoot = false;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        return StatefulBuilder(
          builder: (dialogContext, setDialogState) {
            return AlertDialog(
              title: const Text('Create client token'),
              content: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    const Text(
                      'A token with run_shell effectively grants remote '
                      'shell on this device. Treat it like an SSH '
                      'private key. It is shown once; only a hash is '
                      'stored.',
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: labelController,
                      decoration: const InputDecoration(
                        labelText: 'Label',
                        hintText: 'For example: laptop',
                      ),
                    ),
                    CheckboxListTile(
                      value: listDevices,
                      onChanged: (value) =>
                          setDialogState(() => listDevices = value ?? false),
                      title: const Text('list_devices'),
                      subtitle: const Text('Name this device and its tools.'),
                    ),
                    CheckboxListTile(
                      value: runShell,
                      onChanged: (value) =>
                          setDialogState(() => runShell = value ?? false),
                      title: const Text('run_shell'),
                      subtitle: const Text(
                        'Run shell commands. This is remote shell access.',
                      ),
                    ),
                    CheckboxListTile(
                      value: runShellRoot,
                      onChanged: runShell
                          ? (value) => setDialogState(
                              () => runShellRoot = value ?? false,
                            )
                          : null,
                      title: const Text('run_shell_root'),
                      subtitle: const Text(
                        'Also allow root shell, when Allow root shell '
                        'is on below.',
                      ),
                    ),
                  ],
                ),
              ),
              actions: <Widget>[
                TextButton(
                  onPressed: () => Navigator.of(dialogContext).pop(false),
                  child: const Text('Cancel'),
                ),
                FilledButton(
                  onPressed: listDevices || runShell
                      ? () => Navigator.of(dialogContext).pop(true)
                      : null,
                  child: const Text('Create'),
                ),
              ],
            );
          },
        );
      },
    );
    if (confirmed != true) return;
    final scopes = <String>[
      if (listDevices) 'list_devices',
      if (runShell) 'run_shell',
      if (runShell && runShellRoot) 'run_shell_root',
    ];
    await _run(() async {
      final result =
          jsonDecode(
                await widget.clients.application.createMcpRelayToken(
                  label: labelController.text.trim(),
                  scopesJson: jsonEncode(scopes),
                ),
              )
              as Map<String, dynamic>;
      await _showSecretOnce(
        title: 'Client token created',
        explanation:
            'Copy this token now. It will not be shown again. Anyone '
            'holding it can use its scopes on this device.',
        values: <(String, String)>[('Token', result['token'].toString())],
      );
      return result;
    });
    await _load();
  }

  Future<void> _rotateToken(Map<String, dynamic> token) async {
    await _run(() async {
      final result =
          jsonDecode(
                await widget.clients.application.rotateMcpRelayToken(
                  tokenId: token['id'].toString(),
                ),
              )
              as Map<String, dynamic>;
      await _showSecretOnce(
        title: 'Token rotated',
        explanation:
            'The old token no longer works. Copy the new token now; '
            'it will not be shown again.',
        values: <(String, String)>[('Token', result['token'].toString())],
      );
      return result;
    });
    await _load();
  }

  Future<void> _revokeToken(Map<String, dynamic> token) async {
    await _run(
      () async =>
          jsonDecode(
                await widget.clients.application.revokeMcpRelayToken(
                  tokenId: token['id'].toString(),
                ),
              )
              as Map<String, dynamic>,
      doneMessage: 'Token revoked. It no longer works.',
    );
    await _load();
  }

  Future<void> _generateDeviceSecret() async {
    await _run(() async {
      final result =
          jsonDecode(
                await widget.clients.application
                    .regenerateMcpRelayDeviceSecret(),
              )
              as Map<String, dynamic>;
      await _showSecretOnce(
        title: 'Device secret generated',
        explanation:
            'Put the device id and secret hash in the relay registry '
            'file. The plaintext secret stays on this device and is '
            'shown here once for your records; the relay never needs '
            'the plaintext. Generating again replaces it.',
        values: <(String, String)>[
          ('Device id', result['deviceId'].toString()),
          ('Secret hash for registry', result['deviceSecretHash'].toString()),
          ('Device secret', result['deviceSecret'].toString()),
        ],
      );
      return result;
    });
    await _load();
  }

  Widget _textField(
    String key,
    String label, {
    String? helper,
    bool number = false,
  }) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: TextField(
        controller: _controller(key),
        keyboardType: number ? TextInputType.number : TextInputType.text,
        decoration: InputDecoration(
          labelText: label,
          helperText: helper,
          border: const OutlineInputBorder(),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (_error != null) {
      return ListTile(
        leading: Icon(Icons.error_outline, color: theme.colorScheme.error),
        title: const Text('External MCP relay'),
        subtitle: Text('Could not load settings: $_error'),
        trailing: IconButton(
          icon: const Icon(Icons.refresh),
          onPressed: _load,
        ),
      );
    }
    final config = _config;
    if (config == null) {
      return const ListTile(
        leading: CircularProgressIndicator(),
        title: Text('External MCP relay'),
        subtitle: Text('Loading settings.'),
      );
    }
    final mode = config['mode']?.toString() ?? 'off';
    final modeInfo = mcpRelayModes.firstWhere(
      (entry) => entry.$1 == mode,
      orElse: () => mcpRelayModes.first,
    );
    final tokens = (config['tokens'] as List<dynamic>? ?? <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .toList();
    final status = _status;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.hub_outlined),
          title: const Text('External MCP relay'),
          subtitle: const Text(
            'Scoped list_devices and run_shell for external MCP '
            'clients. Default off.',
          ),
        ),
        Card(
          color: theme.colorScheme.errorContainer,
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Icon(
                  Icons.warning_amber_outlined,
                  color: theme.colorScheme.onErrorContainer,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'A token with the run_shell scope effectively grants '
                    'remote shell on this device. Treat tokens like SSH '
                    'private keys: shown once, stored hashed, rotate or '
                    'revoke them here if one leaks. Every call is '
                    'written to the audit log below.',
                    style: TextStyle(
                      color: theme.colorScheme.onErrorContainer,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          value: mode,
          decoration: const InputDecoration(
            labelText: 'Tunnel mode',
            border: OutlineInputBorder(),
          ),
          items: mcpRelayModes
              .map(
                (entry) => DropdownMenuItem<String>(
                  value: entry.$1,
                  child: Text(entry.$2),
                ),
              )
              .toList(),
          onChanged: _busy
              ? null
              : (value) => setState(() => config['mode'] = value ?? 'off'),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(4, 8, 4, 12),
          child: Text(modeInfo.$3, style: theme.textTheme.bodySmall),
        ),
        if (status != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Text(
              status['running'] == true
                  ? mode == 'relay'
                        ? status['relayConnected'] == true
                              ? 'Status: relay connected. Clients use '
                                    '${status['mcpUrl']}'
                              : 'Status: dialing the relay. Clients use '
                                    '${status['mcpUrl']}'
                        : 'Status: listening on ${status['boundAddress']}. '
                              'Clients use ${status['mcpUrl']}'
                  : 'Status: off.${status['lastError'] != null ? ' Last error: ${status['lastError']}' : ''}',
              style: theme.textTheme.bodySmall,
            ),
          ),
        _textField('deviceName', 'Device name'),
        if (mode != 'relay' && mode != 'off')
          _textField(
            'port',
            'Port',
            number: true,
            helper: 'Inbound modes listen on this port.',
          ),
        if (mode == 'relay') ...<Widget>[
          _textField(
            'relayUrl',
            'Relay URL',
            helper:
                'Your self-hosted relay, for example '
                'wss://relay.example.com/device. See tools/mcp-relay '
                'in the Operit 3 repository.',
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: config['allowPrivateRelayUrl'] == true,
            onChanged: _busy
                ? null
                : (value) =>
                      setState(() => config['allowPrivateRelayUrl'] = value),
            title: const Text('Allow private relay address'),
            subtitle: const Text(
              'Allow ws:// or a private, loopback, or tailnet relay '
              'address. Off by default so a mistyped or hostile URL '
              'cannot aim this device at your LAN.',
            ),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: Text(
              config['hasRelayDeviceSecret'] == true
                  ? 'Device secret is set'
                  : 'No device secret yet',
            ),
            subtitle: Text('Device id: ${config['deviceId'] ?? ''}'),
            trailing: OutlinedButton(
              onPressed: _busy ? null : _generateDeviceSecret,
              child: const Text('Generate'),
            ),
          ),
        ],
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          value: config['allowRootShell'] == true,
          onChanged: _busy
              ? null
              : (value) => setState(() => config['allowRootShell'] = value),
          title: const Text('Allow root shell'),
          subtitle: const Text(
            'Root also needs the run_shell_root token scope. Off by '
            'default.',
          ),
        ),
        _textField('commandTimeoutSeconds', 'Command timeout seconds',
            number: true),
        _textField('maxCommandChars', 'Maximum command characters',
            number: true),
        _textField('maxOutputBytes', 'Maximum output bytes', number: true),
        _textField('auditRetention', 'Audit entries kept', number: true),
        FilledButton.icon(
          onPressed: _busy ? null : _save,
          icon: const Icon(Icons.save_outlined),
          label: const Text('Save and apply'),
        ),
        const SizedBox(height: 20),
        Row(
          children: <Widget>[
            Expanded(
              child: Text('Client tokens', style: theme.textTheme.titleMedium),
            ),
            OutlinedButton.icon(
              onPressed: _busy ? null : _createToken,
              icon: const Icon(Icons.add),
              label: const Text('Create token'),
            ),
          ],
        ),
        if (tokens.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 8),
            child: Text('No tokens yet. A tunnel mode needs at least one.'),
          ),
        for (final token in tokens)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: Icon(
              token['revoked'] == true
                  ? Icons.key_off_outlined
                  : Icons.key_outlined,
            ),
            title: Text(
              '${token['label']} (${token['prefix']}...)'
              '${token['revoked'] == true ? ' revoked' : ''}',
            ),
            subtitle: Text(
              'Scopes: ${(token['scopes'] as List<dynamic>? ?? <dynamic>[]).join(', ')}',
            ),
            trailing: token['revoked'] == true
                ? null
                : PopupMenuButton<String>(
                    onSelected: (value) {
                      if (value == 'rotate') _rotateToken(token);
                      if (value == 'revoke') _revokeToken(token);
                    },
                    itemBuilder: (context) => const <PopupMenuEntry<String>>[
                      PopupMenuItem<String>(
                        value: 'rotate',
                        child: Text('Rotate'),
                      ),
                      PopupMenuItem<String>(
                        value: 'revoke',
                        child: Text('Revoke'),
                      ),
                    ],
                  ),
          ),
        const SizedBox(height: 20),
        Row(
          children: <Widget>[
            Expanded(
              child: Text('Audit log', style: theme.textTheme.titleMedium),
            ),
            IconButton(
              icon: const Icon(Icons.refresh),
              tooltip: 'Refresh audit log',
              onPressed: _busy ? null : _load,
            ),
            TextButton(
              onPressed: _busy || _audit.isEmpty
                  ? null
                  : () async {
                      await widget.clients.application.clearMcpRelayAudit();
                      await _load();
                    },
              child: const Text('Clear'),
            ),
          ],
        ),
        if (_audit.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 8),
            child: Text('No calls recorded yet.'),
          ),
        for (final entry in _audit.take(50).whereType<Map<String, dynamic>>())
          ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            title: Text(
              '${entry['tool']} ${entry['outcome']}'
              '${entry['exitCode'] != null ? ' exit ${entry['exitCode']}' : ''}'
              ' ${entry['durationMs']} ms',
            ),
            subtitle: Text(
              '${entry['transport']} ${entry['peer']} '
              '${entry['tokenLabel']}\n${entry['command']}',
            ),
            isThreeLine: true,
          ),
      ],
    );
  }
}
