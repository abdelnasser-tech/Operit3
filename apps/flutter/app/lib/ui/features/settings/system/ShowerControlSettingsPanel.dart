// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';

/// Shower virtual display control plane settings.
///
/// Stored in extra_settings shower_control_v1 and pushed to the native
/// control plane, which enforces per-agent tokens, permission tiers,
/// blocked and read-only app lists, exclusive leases with idle deadlines,
/// observation receipts, high-risk confirmation, take-over, handoff, and
/// the audit log. Defaults: tokens optional so existing flows keep
/// working, lease idle 300 seconds, observation receipts required for
/// token agents and valid 120 seconds, high-risk confirmation on,
/// preview off, audit keeps 500 entries (0 means unlimited).
class ShowerControlSettings {
  const ShowerControlSettings({
    this.requireAgentToken = false,
    this.leaseIdleSeconds = 300,
    this.observationMaxAgeSeconds = 120,
    this.requireObservationReceipt = true,
    this.confirmHighRisk = true,
    this.confirmationExpirySeconds = 300,
    this.pipPreview = false,
    this.auditMaxEntries = 500,
    this.onboardingCodeMinutes = 15,
    this.blockedApps = const <String>[],
    this.readOnlyApps = const <String>[],
    this.highRiskApps = const <String>[],
    this.highRiskKeywords = defaultHighRiskKeywords,
  });

  static const List<String> defaultHighRiskKeywords = <String>[
    'pay',
    'payment',
    'purchase',
    'buy now',
    'checkout',
    'transfer',
    'send money',
    'confirm order',
    'place order',
    'delete account',
    'wire',
    'withdraw',
  ];

  final bool requireAgentToken;
  final int leaseIdleSeconds;
  final int observationMaxAgeSeconds;
  final bool requireObservationReceipt;
  final bool confirmHighRisk;
  final int confirmationExpirySeconds;
  final bool pipPreview;
  final int auditMaxEntries;
  final int onboardingCodeMinutes;
  final List<String> blockedApps;
  final List<String> readOnlyApps;
  final List<String> highRiskApps;
  final List<String> highRiskKeywords;

  factory ShowerControlSettings.fromJson(Object? value) {
    final json = value is Map
        ? Map<String, Object?>.from(value)
        : const <String, Object?>{};
    int num_(String key, int fallback) =>
        ((json[key] as num?)?.toInt() ?? fallback).clamp(0, 1 << 30);
    bool flag(String key, bool fallback) => json[key] as bool? ?? fallback;
    List<String> strings(String key, List<String> fallback) {
      final raw = json[key];
      if (raw is! List) return fallback;
      return raw
          .map((entry) => '$entry'.trim())
          .where((entry) => entry.isNotEmpty)
          .toList();
    }

    return ShowerControlSettings(
      requireAgentToken: flag('requireAgentToken', false),
      leaseIdleSeconds: num_('leaseIdleSeconds', 300),
      observationMaxAgeSeconds: num_('observationMaxAgeSeconds', 120),
      requireObservationReceipt: flag('requireObservationReceipt', true),
      confirmHighRisk: flag('confirmHighRisk', true),
      confirmationExpirySeconds: num_(
        'confirmationExpirySeconds',
        300,
      ).clamp(1, 1 << 30),
      pipPreview: flag('pipPreview', false),
      auditMaxEntries: num_('auditMaxEntries', 500),
      onboardingCodeMinutes: num_('onboardingCodeMinutes', 15).clamp(1, 1 << 30),
      blockedApps: strings('blockedApps', const <String>[]),
      readOnlyApps: strings('readOnlyApps', const <String>[]),
      highRiskApps: strings('highRiskApps', const <String>[]),
      highRiskKeywords: strings('highRiskKeywords', defaultHighRiskKeywords),
    );
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'requireAgentToken': requireAgentToken,
    'leaseIdleSeconds': leaseIdleSeconds,
    'observationMaxAgeSeconds': observationMaxAgeSeconds,
    'requireObservationReceipt': requireObservationReceipt,
    'confirmHighRisk': confirmHighRisk,
    'confirmationExpirySeconds': confirmationExpirySeconds,
    'pipPreview': pipPreview,
    'auditMaxEntries': auditMaxEntries,
    'onboardingCodeMinutes': onboardingCodeMinutes,
    'blockedApps': blockedApps,
    'readOnlyApps': readOnlyApps,
    'highRiskApps': highRiskApps,
    'highRiskKeywords': highRiskKeywords,
  };

  ShowerControlSettings copyWith({
    bool? requireAgentToken,
    int? leaseIdleSeconds,
    int? observationMaxAgeSeconds,
    bool? requireObservationReceipt,
    bool? confirmHighRisk,
    int? confirmationExpirySeconds,
    bool? pipPreview,
    int? auditMaxEntries,
    int? onboardingCodeMinutes,
    List<String>? blockedApps,
    List<String>? readOnlyApps,
    List<String>? highRiskApps,
    List<String>? highRiskKeywords,
  }) {
    return ShowerControlSettings(
      requireAgentToken: requireAgentToken ?? this.requireAgentToken,
      leaseIdleSeconds: leaseIdleSeconds ?? this.leaseIdleSeconds,
      observationMaxAgeSeconds:
          observationMaxAgeSeconds ?? this.observationMaxAgeSeconds,
      requireObservationReceipt:
          requireObservationReceipt ?? this.requireObservationReceipt,
      confirmHighRisk: confirmHighRisk ?? this.confirmHighRisk,
      confirmationExpirySeconds:
          confirmationExpirySeconds ?? this.confirmationExpirySeconds,
      pipPreview: pipPreview ?? this.pipPreview,
      auditMaxEntries: auditMaxEntries ?? this.auditMaxEntries,
      onboardingCodeMinutes:
          onboardingCodeMinutes ?? this.onboardingCodeMinutes,
      blockedApps: blockedApps ?? this.blockedApps,
      readOnlyApps: readOnlyApps ?? this.readOnlyApps,
      highRiskApps: highRiskApps ?? this.highRiskApps,
      highRiskKeywords: highRiskKeywords ?? this.highRiskKeywords,
    );
  }
}

/// Settings panel for agents, leases, confirmations, and the audit log.
class ShowerControlSettingsPanel extends StatefulWidget {
  const ShowerControlSettingsPanel({super.key});

  @override
  State<ShowerControlSettingsPanel> createState() =>
      _ShowerControlSettingsPanelState();
}

class _ShowerControlSettingsPanelState
    extends State<ShowerControlSettingsPanel> {
  static const String _fileName = 'extra_settings.preferences.json';
  static const String _key = 'shower_control_v1';
  static const MethodChannel _channel = MethodChannel('operit/runtime');

  final GeneratedCoreProxyClients _clients = const GeneratedCoreProxyClients(
    ProxyCoreRuntimeBridge(),
  );
  ShowerControlSettings _settings = const ShowerControlSettings();
  Map<String, Object?> _state = const <String, Object?>{};
  bool _loaded = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<Map<String, Object?>> _native(Map<String, Object?> request) async {
    final raw = await _channel.invokeMethod<String>(
      'showerControl',
      jsonEncode(request),
    );
    final decoded = jsonDecode(raw ?? '{}');
    return decoded is Map
        ? Map<String, Object?>.from(decoded)
        : const <String, Object?>{};
  }

  Future<void> _load() async {
    try {
      final stored = await _clients.preferencesPreferenceStorageManager
          .getPreference(fileName: _fileName, key: _key);
      final state = await _native(<String, Object?>{'action': 'panel_state'});
      if (!mounted) return;
      setState(() {
        _settings = ShowerControlSettings.fromJson(
          stored ?? state['settings'],
        );
        _state = state;
        _loaded = true;
        _error = null;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loaded = true;
        _error = 'Shower control unavailable: $error';
      });
    }
  }

  Future<void> _save(ShowerControlSettings next) async {
    setState(() => _settings = next);
    try {
      await _clients.preferencesPreferenceStorageManager.setPreference(
        fileName: _fileName,
        key: _key,
        value: next.toJson(),
      );
      await _native(<String, Object?>{
        'action': 'update_settings',
        'settings': next.toJson(),
      });
      await _load();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Shower control save failed: $error')));
    }
  }

  Future<void> _run(
    Map<String, Object?> request, {
    String? doneMessage,
  }) async {
    try {
      await _native(request);
      await _load();
      if (!mounted || doneMessage == null) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(doneMessage)));
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Shower control failed: $error')));
    }
  }

  List<Map<String, Object?>> _rows(String key) {
    final raw = _state[key];
    if (raw is! List) return const <Map<String, Object?>>[];
    return raw
        .whereType<Map>()
        .map((row) => Map<String, Object?>.from(row))
        .toList();
  }

  Widget _switch(
    String title,
    String subtitle,
    bool value,
    ValueChanged<bool> onChanged,
  ) {
    return SwitchListTile(
      contentPadding: EdgeInsets.zero,
      title: Text(title),
      subtitle: Text(subtitle),
      value: value,
      onChanged: onChanged,
    );
  }

  Widget _stepper(
    String title,
    String subtitle,
    int value,
    int step,
    ValueChanged<int> onChanged,
  ) {
    return ListTile(
      contentPadding: EdgeInsets.zero,
      title: Text(title),
      subtitle: Text(subtitle),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          IconButton(
            icon: const Icon(Icons.remove_circle_outline),
            onPressed: value > 0
                ? () => onChanged((value - step).clamp(0, 1 << 30))
                : null,
          ),
          Text('$value', style: Theme.of(context).textTheme.titleMedium),
          IconButton(
            icon: const Icon(Icons.add_circle_outline),
            onPressed: () => onChanged(value + step),
          ),
        ],
      ),
    );
  }

  Widget _listEditor(
    String title,
    String subtitle,
    List<String> values,
    ValueChanged<List<String>> onChanged,
  ) {
    return ListTile(
      contentPadding: EdgeInsets.zero,
      title: Text(title),
      subtitle: Text(
        values.isEmpty ? '$subtitle None set.' : '$subtitle ${values.join(', ')}',
      ),
      trailing: const Icon(Icons.edit_outlined),
      onTap: () async {
        final controller = TextEditingController(text: values.join(', '));
        final saved = await showDialog<bool>(
          context: context,
          builder: (dialogContext) => AlertDialog(
            title: Text(title),
            content: TextField(
              controller: controller,
              maxLines: 4,
              decoration: const InputDecoration(
                hintText: 'Comma separated package names',
              ),
            ),
            actions: <Widget>[
              TextButton(
                onPressed: () => Navigator.pop(dialogContext, false),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(dialogContext, true),
                child: const Text('Save'),
              ),
            ],
          ),
        );
        if (saved == true) {
          onChanged(
            controller.text
                .split(',')
                .map((entry) => entry.trim())
                .where((entry) => entry.isNotEmpty)
                .toList(),
          );
        }
      },
    );
  }

  Future<void> _createAgent() async {
    final name = TextEditingController();
    final amount = TextEditingController(text: '30');
    final blocked = TextEditingController();
    final readOnly = TextEditingController();
    final allowed = TextEditingController();
    var tier = 'steady';
    var lifetime = 'days';
    final saved = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: const Text('Create Shower agent'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                TextField(
                  controller: name,
                  decoration: const InputDecoration(labelText: 'Agent name'),
                ),
                const SizedBox(height: 12),
                const Text('Permission tier'),
                DropdownButton<String>(
                  value: tier,
                  isExpanded: true,
                  items: const <DropdownMenuItem<String>>[
                    DropdownMenuItem(
                      value: 'look_only',
                      child: Text('Look only: observe, no input'),
                    ),
                    DropdownMenuItem(
                      value: 'steady',
                      child: Text('Steady: tap and swipe, no typing'),
                    ),
                    DropdownMenuItem(
                      value: 'easy',
                      child: Text('Easy: typing, high-risk asks first'),
                    ),
                    DropdownMenuItem(
                      value: 'full',
                      child: Text('Full: everything, high-risk still asks'),
                    ),
                  ],
                  onChanged: (value) =>
                      setDialogState(() => tier = value ?? tier),
                ),
                const SizedBox(height: 12),
                const Text('Token lifetime'),
                DropdownButton<String>(
                  value: lifetime,
                  isExpanded: true,
                  items: const <DropdownMenuItem<String>>[
                    DropdownMenuItem(
                      value: 'one_time_code',
                      child: Text('One-time onboarding code, single lease'),
                    ),
                    DropdownMenuItem(value: 'minutes', child: Text('Minutes')),
                    DropdownMenuItem(value: 'hours', child: Text('Hours')),
                    DropdownMenuItem(value: 'days', child: Text('Days')),
                    DropdownMenuItem(value: 'never', child: Text('Never expires')),
                  ],
                  onChanged: (value) =>
                      setDialogState(() => lifetime = value ?? lifetime),
                ),
                TextField(
                  controller: amount,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Amount for minutes, hours, or days',
                  ),
                ),
                TextField(
                  controller: blocked,
                  decoration: const InputDecoration(
                    labelText: 'Blocked apps, comma separated',
                  ),
                ),
                TextField(
                  controller: readOnly,
                  decoration: const InputDecoration(
                    labelText: 'Read-only apps, comma separated',
                  ),
                ),
                TextField(
                  controller: allowed,
                  decoration: const InputDecoration(
                    labelText: 'Allowed apps only, comma separated, empty means all',
                  ),
                ),
              ],
            ),
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dialogContext, true),
              child: const Text('Create'),
            ),
          ],
        ),
      ),
    );
    if (saved != true || !mounted) return;
    try {
      final created = await _native(<String, Object?>{
        'action': 'create_agent',
        'name': name.text.trim().isEmpty ? 'agent' : name.text.trim(),
        'tier': tier,
        'lifetime': lifetime,
        'amount': int.tryParse(amount.text.trim()) ?? 30,
        'blocked_apps': blocked.text,
        'read_only_apps': readOnly.text,
        'allowed_apps': allowed.text,
      });
      await _load();
      if (!mounted) return;
      final token = '${created['token'] ?? ''}';
      await showDialog<void>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('Copy this credential now'),
          content: SelectableText(
            '$token\n\nIt is shown once. Only its hash is stored, and it '
            'never appears in the audit log.',
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () async {
                await Clipboard.setData(ClipboardData(text: token));
                if (dialogContext.mounted) Navigator.pop(dialogContext);
              },
              child: const Text('Copy and close'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dialogContext),
              child: const Text('Done'),
            ),
          ],
        ),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Create agent failed: $error')));
    }
  }

  Future<void> _decideConfirmation(
    Map<String, Object?> confirmation,
    bool approve,
  ) async {
    final pinSet = _state['pinSet'] == true;
    var pin = '';
    if (pinSet) {
      final controller = TextEditingController();
      final saved = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: Text(approve ? 'Approve with PIN' : 'Reject with PIN'),
          content: TextField(
            controller: controller,
            obscureText: true,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(labelText: 'Confirmation PIN'),
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(dialogContext, true),
              child: Text(approve ? 'Approve' : 'Reject'),
            ),
          ],
        ),
      );
      if (saved != true) return;
      pin = controller.text.trim();
    }
    await _run(
      <String, Object?>{
        'action': 'decide_confirmation',
        'confirmation_id': confirmation['confirmationId'],
        'approve': approve,
        'pin': pin,
      },
      doneMessage: approve
          ? 'Approved. The agent retries with the confirmation ID once.'
          : 'Rejected.',
    );
  }

  Future<void> _setPin() async {
    final controller = TextEditingController();
    final saved = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Confirmation PIN'),
        content: TextField(
          controller: controller,
          obscureText: true,
          keyboardType: TextInputType.number,
          decoration: const InputDecoration(
            labelText: 'PIN, empty clears it',
            helperText:
                'Approving a payment or high-risk action asks for this PIN. '
                'Biometric approval is not wired yet; the PIN is the gate.',
          ),
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (saved != true) return;
    await _run(<String, Object?>{
      'action': 'set_pin',
      'pin': controller.text.trim(),
    }, doneMessage: 'Confirmation PIN updated.');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final s = _settings;
    final agents = _rows('agents');
    final sessions = _rows('sessions');
    final confirmations = _rows('pendingConfirmations');
    final audit = _rows('audit').reversed.take(50).toList();
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: <Widget>[
          Text('Shower control', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 8),
          const Text(
            'Per-agent control for Shower virtual displays. Tokens, tiers '
            'look only, steady, easy, and full, blocked and read-only apps, '
            'exclusive leases with idle deadlines, observation receipts '
            'that reject stale input, PIN confirmation for payments and '
            'high-risk actions, take-over, handoff to the main screen for '
            'passwords and codes, read-only preview, and an audit log. '
            'Failed or stale operations never fall back to the main screen.',
          ),
          if (!_loaded) const LinearProgressIndicator(),
          if (_error != null) ...<Widget>[
            const SizedBox(height: 8),
            Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
          ],
          const SizedBox(height: 12),
          _switch(
            'Require agent token',
            'Off by default so existing flows keep working. Blocked, '
                'read-only, lease, handoff, and confirmation rules still '
                'apply to legacy calls. On means every Shower operation '
                'needs a per-agent token.',
            s.requireAgentToken,
            (v) => unawaited(_save(s.copyWith(requireAgentToken: v))),
          ),
          _stepper(
            'Lease idle seconds',
            'Exclusive lease deadline, extended by every authorized '
                'operation. Default 300. Zero means the lease never idles out.',
            s.leaseIdleSeconds,
            30,
            (v) => unawaited(_save(s.copyWith(leaseIdleSeconds: v))),
          ),
          _switch(
            'Require observation receipt',
            'Token agents must pass the observationId from get_page_info '
                'with input. Stale receipts are always rejected.',
            s.requireObservationReceipt,
            (v) => unawaited(_save(s.copyWith(requireObservationReceipt: v))),
          ),
          _stepper(
            'Observation max age seconds',
            'Receipts older than this are stale. Default 120. Zero disables age checks.',
            s.observationMaxAgeSeconds,
            30,
            (v) => unawaited(_save(s.copyWith(observationMaxAgeSeconds: v))),
          ),
          _switch(
            'Confirm high-risk actions',
            'Payments and keyword-matched actions wait for your approval '
                'here, with the PIN when one is set.',
            s.confirmHighRisk,
            (v) => unawaited(_save(s.copyWith(confirmHighRisk: v))),
          ),
          _stepper(
            'Confirmation expiry seconds',
            'Pending confirmations expire after this. Default 300.',
            s.confirmationExpirySeconds,
            60,
            (v) => unawaited(
              _save(s.copyWith(confirmationExpirySeconds: v.clamp(1, 1 << 30))),
            ),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Confirmation PIN'),
            subtitle: Text(
              _state['pinSet'] == true
                  ? 'PIN is set. Approvals ask for it.'
                  : 'No PIN set. Approvals are a tap; setting a PIN is recommended.',
            ),
            trailing: const Icon(Icons.pin_outlined),
            onTap: () => unawaited(_setPin()),
          ),
          _switch(
            'Read-only preview after launch',
            'Dock new Shower windows as a small read-only preview. '
                'Take-over below revokes the agent lease instantly.',
            s.pipPreview,
            (v) => unawaited(_save(s.copyWith(pipPreview: v))),
          ),
          _stepper(
            'Onboarding code minutes',
            'One-time codes expire after this many minutes and work for one lease. Default 15.',
            s.onboardingCodeMinutes,
            5,
            (v) => unawaited(
              _save(s.copyWith(onboardingCodeMinutes: v.clamp(1, 1 << 30))),
            ),
          ),
          _stepper(
            'Audit entries kept',
            'Default 500. Zero means unlimited.',
            s.auditMaxEntries,
            100,
            (v) => unawaited(_save(s.copyWith(auditMaxEntries: v))),
          ),
          _listEditor(
            'Blocked apps',
            'Never launch, observe, or control these packages.',
            s.blockedApps,
            (v) => unawaited(_save(s.copyWith(blockedApps: v))),
          ),
          _listEditor(
            'Read-only apps',
            'Observation only for these packages, every tier.',
            s.readOnlyApps,
            (v) => unawaited(_save(s.copyWith(readOnlyApps: v))),
          ),
          _listEditor(
            'High-risk apps',
            'Every input in these packages needs confirmation.',
            s.highRiskApps,
            (v) => unawaited(_save(s.copyWith(highRiskApps: v))),
          ),
          _listEditor(
            'High-risk keywords',
            'Element labels containing these need confirmation.',
            s.highRiskKeywords,
            (v) => unawaited(_save(s.copyWith(highRiskKeywords: v))),
          ),
          const Divider(height: 32),
          Row(
            children: <Widget>[
              Expanded(
                child: Text('Agents', style: theme.textTheme.titleMedium),
              ),
              FilledButton.icon(
                onPressed: () => unawaited(_createAgent()),
                icon: const Icon(Icons.add),
                label: const Text('Create agent'),
              ),
            ],
          ),
          if (agents.isEmpty)
            const ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('No agents yet'),
              subtitle: Text(
                'Create one to get a token or a one-time onboarding code.',
              ),
            ),
          for (final agent in agents)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('${agent['name']} (${agent['tier']})'),
              subtitle: Text(
                '${agent['oneTimeCode'] == true ? 'One-time code' : 'Token'}'
                '${agent['revoked'] == true ? ', revoked' : ''}'
                '${agent['expired'] == true ? ', expired' : ''}'
                '${(agent['expiresAtMs'] as num? ?? 0) == 0 ? ', never expires' : ''}',
              ),
              trailing: agent['revoked'] == true
                  ? null
                  : IconButton(
                      icon: const Icon(Icons.block_outlined),
                      tooltip: 'Revoke agent and its leases',
                      onPressed: () => unawaited(
                        _run(
                          <String, Object?>{
                            'action': 'revoke_agent',
                            'agent_id': agent['agentId'],
                          },
                          doneMessage: 'Agent revoked.',
                        ),
                      ),
                    ),
            ),
          const Divider(height: 32),
          Text('Sessions', style: theme.textTheme.titleMedium),
          if (sessions.isEmpty)
            const ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('No Shower sessions'),
              subtitle: Text('Launch one with shower_launch.'),
            ),
          for (final session in sessions)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('${session['packageName']}'),
              subtitle: Text(
                '${session['state']}'
                '${session['handoff'] == true ? ', handed off to you' : ''}'
                '${session['preview'] == true ? ', preview' : ''}'
                '${session['lease'] is Map && (session['lease'] as Map)['leased'] == true ? ', leased to ${(session['lease'] as Map)['agentName']}' : ''}',
              ),
              trailing: Wrap(
                spacing: 4,
                children: <Widget>[
                  if (session['handoff'] == true)
                    TextButton(
                      onPressed: () => unawaited(
                        _run(
                          <String, Object?>{
                            'action': 'resume_handoff',
                            'session_id': session['sessionId'],
                          },
                          doneMessage: 'Session resumed. The agent must lease again.',
                        ),
                      ),
                      child: const Text('Resume'),
                    ),
                  TextButton(
                    onPressed: () => unawaited(
                      _run(
                        <String, Object?>{
                          'action': 'takeover',
                          'session_id': session['sessionId'],
                        },
                        doneMessage: 'Taken over. Agent lease revoked.',
                      ),
                    ),
                    child: const Text('Take over'),
                  ),
                ],
              ),
            ),
          const Divider(height: 32),
          Text('Pending confirmations', style: theme.textTheme.titleMedium),
          if (confirmations.isEmpty)
            const ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('None waiting'),
              subtitle: Text(
                'Payment and high-risk actions appear here for approval.',
              ),
            ),
          for (final confirmation in confirmations)
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text('${confirmation['summary']}'),
              subtitle: Text(
                '${confirmation['agentName']} in ${confirmation['packageName']}',
              ),
              trailing: Wrap(
                spacing: 4,
                children: <Widget>[
                  TextButton(
                    onPressed: () =>
                        unawaited(_decideConfirmation(confirmation, false)),
                    child: const Text('Reject'),
                  ),
                  FilledButton(
                    onPressed: () =>
                        unawaited(_decideConfirmation(confirmation, true)),
                    child: const Text('Approve'),
                  ),
                ],
              ),
            ),
          const Divider(height: 32),
          Row(
            children: <Widget>[
              Expanded(
                child: Text('Audit log', style: theme.textTheme.titleMedium),
              ),
              IconButton(
                icon: const Icon(Icons.refresh),
                tooltip: 'Refresh',
                onPressed: () => unawaited(_load()),
              ),
            ],
          ),
          const Text(
            'Every operation, allowed or denied. Tokens, PINs, and typed '
            'text never appear here.',
          ),
          for (final entry in audit)
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              title: Text(
                '${entry['operation']} ${entry['result']} '
                '${entry['packageName']}',
              ),
              subtitle: Text(
                '${entry['agentName']}'
                '${'${entry['reason'] ?? ''}'.isEmpty ? '' : ': ${entry['reason']}'}',
              ),
            ),
        ],
      ),
    );
  }
}
