// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Separate Background Triggers settings. This panel is searchable from
/// Settings and shows live native status. Full route, schedule, poll,
/// push, token, permission, acknowledgement and log configuration lives
/// in the native settings screen opened from here, so every option stays
/// reachable even when the Flutter chat UI is not open.
class BackgroundTriggersSettingsPanel extends StatefulWidget {
  const BackgroundTriggersSettingsPanel({super.key});

  @override
  State<BackgroundTriggersSettingsPanel> createState() =>
      _BackgroundTriggersSettingsPanelState();
}

class _BackgroundTriggersSettingsPanelState
    extends State<BackgroundTriggersSettingsPanel> {
  static const MethodChannel _channel = MethodChannel(
    'operit/background_triggers',
  );

  Map<String, Object?> _status = const <String, Object?>{};
  String? _error;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    unawaited(_refresh());
  }

  Future<void> _refresh() async {
    setState(() => _loading = true);
    try {
      final raw = await _channel.invokeMethod<String>('status');
      final decoded = raw == null ? null : jsonDecode(raw);
      if (!mounted) return;
      setState(() {
        _status = decoded is Map
            ? decoded.map((key, value) => MapEntry('$key', value))
            : const <String, Object?>{};
        _error = null;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _error = '$error';
        _loading = false;
      });
    }
  }

  Future<void> _call(String method, [Map<String, Object?>? args]) async {
    try {
      await _channel.invokeMethod<Object?>(method, args);
      await _refresh();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Background Triggers: $error')));
    }
  }

  String _value(String key) {
    final value = _status[key];
    if (value == null) return 'unknown';
    if (value is bool) return value ? 'yes' : 'no';
    if (value is List) return value.isEmpty ? 'none' : value.join(', ');
    return '$value';
  }

  String _nextFire() {
    final millis = (_status['nextFireAtMillis'] as num?)?.toInt() ?? 0;
    if (millis <= 0) return 'none armed';
    return DateTime.fromMillisecondsSinceEpoch(millis).toLocal().toString();
  }

  Future<void> _confirmDeleteSchedule(String id) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Delete schedule'),
        content: Text(
          'Delete schedule $id? Its alarm is cancelled and its '
          'pending deliveries are removed. Other triggers keep running.',
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Delete schedule'),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await _call('deleteSchedule', <String, Object?>{'id': id});
    }
  }

  Widget _scheduleTile(Map schedule) {
    final id = '${schedule['id']}';
    final enabled = schedule['enabled'] == true;
    final exact = schedule['exact'] == true;
    final nextMillis = (schedule['nextFireAtMillis'] as num?)?.toInt() ?? 0;
    // Scheduler panel entries re-sync every minute, so disabling or
    // deleting one here would silently resurrect. Label the owner.
    final managedInScheduler = id.startsWith('scheduler:');
    final state = managedInScheduler
        ? 'managed in Scheduler'
        : enabled
        ? 'enabled'
        : 'disabled';
    final next = !enabled || nextMillis <= 0
        ? 'next fire none'
        : 'next fire ${DateTime.fromMillisecondsSinceEpoch(nextMillis).toLocal()}';
    return ListTile(
      contentPadding: EdgeInsets.zero,
      dense: true,
      title: Text(id),
      subtitle: Text('$state, exact $exact, $next'),
      trailing: managedInScheduler
          ? null
          : Wrap(
              spacing: 4,
              children: <Widget>[
                OutlinedButton(
                  onPressed: () => unawaited(
                    _call(
                      enabled ? 'disableSchedule' : 'enableSchedule',
                      <String, Object?>{'id': id},
                    ),
                  ),
                  child: Text(enabled ? 'Disable schedule' : 'Enable schedule'),
                ),
                IconButton(
                  tooltip: 'Delete schedule',
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () => unawaited(_confirmDeleteSchedule(id)),
                ),
              ],
            ),
    );
  }

  Widget _row(String title, String value) {
    return ListTile(
      contentPadding: EdgeInsets.zero,
      dense: true,
      title: Text(title),
      subtitle: Text(value),
    );
  }

  @override
  Widget build(BuildContext context) {
    final schedules = _status['schedules'];
    final routes = _status['routes'];
    final log = _status['deliveryLog'];
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: <Widget>[
          Text(
            'Background Triggers',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 8),
          const Text(
            'Webhook, schedules, polling, ntfy, UnifiedPush and FCM wake '
            'the agent in the background. Exact alarms, the foreground '
            'service and expedited work keep them armed after process '
            'death and reboot. Force-stop is the one Android state '
            'nothing can wake from until the app is opened once.',
          ),
          const SizedBox(height: 16),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: <Widget>[
              FilledButton.icon(
                onPressed: () => unawaited(_call('openSettings')),
                icon: const Icon(Icons.tune),
                label: const Text('Configure Background Triggers'),
              ),
              OutlinedButton.icon(
                onPressed: _loading ? null : () => unawaited(_refresh()),
                icon: const Icon(Icons.refresh),
                label: const Text('Refresh status'),
              ),
              OutlinedButton.icon(
                onPressed: () => unawaited(_call('ensureStarted')),
                icon: const Icon(Icons.play_arrow),
                label: const Text('Start / re-arm'),
              ),
              OutlinedButton.icon(
                onPressed: () => unawaited(
                  _call('testDelivery', const <String, Object?>{
                    'routeId': 'generic',
                  }),
                ),
                icon: const Icon(Icons.send),
                label: const Text('Test generic route'),
              ),
            ],
          ),
          const SizedBox(height: 16),
          if (_loading) const LinearProgressIndicator(),
          if (_error != null) Text('Status error: $_error'),
          _row('Webhook server enabled', _value('enabled')),
          _row('Webhook listening', _value('serverListening')),
          _row(
            'Webhook port / bind',
            '${_value('port')} / ${_value('bindMode')}',
          ),
          _row(
            'Foreground service running',
            _value('foregroundServiceRunning'),
          ),
          _row('Expedited work', _value('expeditedWork')),
          _row('Watchdog armed', _value('watchdogArmed')),
          _row('Exact alarms allowed', _value('exactAlarmsAllowed')),
          _row('Battery optimization exempt', _value('batteryExempt')),
          _row('Schedules armed', _value('schedulesArmed')),
          _row('Next fire', _nextFire()),
          _row('Pending deliveries', _value('pendingCount')),
          _row('Acknowledgements pending', _value('ackPendingCount')),
          _row('Control server listening', _value('controlListening')),
          _row('Polling targets enabled', _value('pollCount')),
          _row('ntfy subscriptions enabled', _value('ntfyCount')),
          _row('UnifiedPush endpoint', _value('unifiedPushEndpoint')),
          _row(
            'FCM compiled / configured',
            '${_value('fcmCompiledIn')} / ${_value('fcmConfigured')}',
          ),
          const SizedBox(height: 16),
          Text('Schedules', style: Theme.of(context).textTheme.titleMedium),
          if (schedules is List && schedules.isNotEmpty)
            for (final schedule in schedules) _scheduleTile(schedule as Map)
          else
            const Text(
              'No schedules. Add one in Configure Background Triggers.',
            ),
          const SizedBox(height: 16),
          Text(
            'Webhook routes',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          if (routes is List && routes.isNotEmpty)
            for (final route in routes)
              _row(
                '${(route as Map)['id']}',
                '${(route)['kind']}, enabled ${(route)['enabled']}',
              )
          else
            const Text('No routes reported.'),
          const SizedBox(height: 16),
          Text('Delivery log', style: Theme.of(context).textTheme.titleMedium),
          if (log is List && log.isNotEmpty)
            for (final entry in log.reversed.take(20))
              _row(
                '${(entry as Map)['kind']} ${(entry)['routeId']}',
                '${(entry)['event']} ${(entry)['status']} ${(entry)['detail']}',
              )
          else
            const Text('No deliveries yet.'),
        ],
      ),
    );
  }
}
