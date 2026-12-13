// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/backup/BackupSchedule.dart';
import '../../../../core/backup/ChatBackupService.dart';

/// Every automatic backup option, wired to [ChatBackupService]:
/// enable, repeat interval including a custom day count, time of
/// day, retention including unlimited and a custom count, and
/// catch-up on app open. Nothing here is a dead toggle.
class BackupScheduleControls extends StatefulWidget {
  const BackupScheduleControls({super.key, required this.service});

  final ChatBackupService service;

  @override
  State<BackupScheduleControls> createState() => _BackupScheduleControlsState();
}

class _BackupScheduleControlsState extends State<BackupScheduleControls> {
  static const List<int> _intervalPresets = <int>[1, 2, 7, 14, 30];
  static const List<int> _retentionPresets = <int>[5, 10, 20, 50, 0];

  bool? _customInterval;
  bool? _customRetention;

  @override
  void initState() {
    super.initState();
    unawaited(widget.service.loadSchedule());
  }

  Future<void> _save(ChatBackupSchedule schedule) async {
    try {
      await widget.service.saveSchedule(schedule);
      // A newly enabled or shortened schedule may already be due.
      unawaited(widget.service.checkAndBackup());
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not save backup schedule: $error')),
        );
      }
    }
  }

  String _intervalLabel(int days) => switch (days) {
    1 => 'Daily',
    2 => 'Every 2 days',
    7 => 'Weekly',
    14 => 'Every 2 weeks',
    30 => 'Monthly (every 30 days)',
    _ => 'Every $days days',
  };

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: widget.service,
      builder: (context, _) {
        final service = widget.service;
        final schedule = service.schedule;
        final customInterval =
            _customInterval ??
            !_intervalPresets.contains(schedule.intervalDays);
        final customRetention =
            _customRetention ??
            !_retentionPresets.contains(schedule.retentionCount);
        final material = MaterialLocalizations.of(context);
        final next = service.nextScheduledBackup;
        return ExpansionTile(
          tilePadding: EdgeInsets.zero,
          title: const Text('Automatic backup schedule'),
          subtitle: Text(
            schedule.enabled
                ? 'On, ${_intervalLabel(schedule.intervalDays).toLowerCase()}'
                : 'Off, manual backup only',
          ),
          children: <Widget>[
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Automatic backup'),
              subtitle: Text(
                schedule.enabled
                    ? 'Runs on the schedule below while the app is open, '
                          'and on the next open when a slot was missed.'
                    : 'Off. Manual backup above still works.',
              ),
              value: schedule.enabled,
              onChanged: (value) =>
                  unawaited(_save(schedule.copyWith(enabled: value))),
            ),
            if (schedule.enabled) ...<Widget>[
              DropdownButtonFormField<int>(
                isExpanded: true,
                initialValue: customInterval ? -1 : schedule.intervalDays,
                decoration: const InputDecoration(labelText: 'Repeat'),
                items: <DropdownMenuItem<int>>[
                  for (final days in _intervalPresets)
                    DropdownMenuItem<int>(
                      value: days,
                      child: Text(_intervalLabel(days)),
                    ),
                  const DropdownMenuItem<int>(
                    value: -1,
                    child: Text('Custom interval'),
                  ),
                ],
                onChanged: (value) {
                  if (value == null) return;
                  setState(() => _customInterval = value == -1);
                  if (value != -1) {
                    unawaited(_save(schedule.copyWith(intervalDays: value)));
                  }
                },
              ),
              if (customInterval)
                _StepperRow(
                  label: 'Interval in days',
                  value: schedule.intervalDays,
                  min: 1,
                  max: 365,
                  onChanged: (value) =>
                      unawaited(_save(schedule.copyWith(intervalDays: value))),
                ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                icon: const Icon(Icons.schedule_outlined, size: 18),
                label: Align(
                  alignment: Alignment.centerLeft,
                  child: Text(
                    'Earliest time of day: '
                    '${material.formatTimeOfDay(TimeOfDay(hour: schedule.hour, minute: schedule.minute))}',
                  ),
                ),
                onPressed: () async {
                  final picked = await showTimePicker(
                    context: context,
                    initialTime: TimeOfDay(
                      hour: schedule.hour,
                      minute: schedule.minute,
                    ),
                  );
                  if (picked != null) {
                    await _save(
                      schedule.copyWith(
                        hour: picked.hour,
                        minute: picked.minute,
                      ),
                    );
                  }
                },
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Catch up on app open'),
                subtitle: const Text(
                  'Run a missed backup on the next open instead of '
                  'waiting for the next scheduled day.',
                ),
                value: schedule.catchUpOnOpen,
                onChanged: (value) =>
                    unawaited(_save(schedule.copyWith(catchUpOnOpen: value))),
              ),
              if (next != null)
                Text(
                  'Next automatic backup: '
                  '${material.formatMediumDate(next.toLocal())} '
                  '${material.formatTimeOfDay(TimeOfDay.fromDateTime(next.toLocal()))}',
                ),
            ],
            const SizedBox(height: 8),
            DropdownButtonFormField<int>(
              isExpanded: true,
              initialValue: customRetention ? -1 : schedule.retentionCount,
              decoration: const InputDecoration(
                labelText: 'Copies to keep',
                helperText: 'Older copies are deleted after each backup.',
              ),
              items: <DropdownMenuItem<int>>[
                for (final count in _retentionPresets)
                  DropdownMenuItem<int>(
                    value: count,
                    child: Text(
                      count == 0 ? 'Keep every copy' : 'Keep newest $count',
                    ),
                  ),
                const DropdownMenuItem<int>(
                  value: -1,
                  child: Text('Custom count'),
                ),
              ],
              onChanged: (value) {
                if (value == null) return;
                setState(() => _customRetention = value == -1);
                if (value != -1) {
                  unawaited(_save(schedule.copyWith(retentionCount: value)));
                }
              },
            ),
            if (customRetention)
              _StepperRow(
                label: 'Copies to keep (0 keeps every copy)',
                value: schedule.retentionCount,
                min: 0,
                max: 999,
                onChanged: (value) =>
                    unawaited(_save(schedule.copyWith(retentionCount: value))),
              ),
          ],
        );
      },
    );
  }
}

class _StepperRow extends StatelessWidget {
  const _StepperRow({
    required this.label,
    required this.value,
    required this.min,
    required this.max,
    required this.onChanged,
  });

  final String label;
  final int value;
  final int min;
  final int max;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: <Widget>[
        Expanded(child: Text(label)),
        IconButton(
          tooltip: 'Decrease',
          icon: const Icon(Icons.remove_circle_outline),
          onPressed: value > min ? () => onChanged(value - 1) : null,
        ),
        SizedBox(width: 48, child: Text('$value', textAlign: TextAlign.center)),
        IconButton(
          tooltip: 'Increase',
          icon: const Icon(Icons.add_circle_outline),
          onPressed: value < max ? () => onChanged(value + 1) : null,
        ),
      ],
    );
  }
}
