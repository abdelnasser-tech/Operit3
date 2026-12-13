// ignore_for_file: file_names
import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:file_selector_platform_interface/file_selector_platform_interface.dart';
import 'package:flutter/material.dart';
import '../../core/bridge/PlatformCoreProxy.dart';
import '../../core/host/FileSaveService.dart';

typedef DataRescueRequest =
    Future<Object?> Function(Map<String, Object?> request);

/// Matches explicit maintenance launch contracts before any business startup work.
bool isDataRescueLaunch({
  required List<String> arguments,
  required String route,
  required Uri uri,
  bool hostRequested = false,
}) {
  return hostRequested ||
      arguments.any((argument) => argument == '--data-rescue') ||
      route == '/data-rescue' ||
      uri.queryParameters['mode'] == 'data-rescue';
}

/// Runs a fixed, standalone Flutter interface with no application services or plugin UI.
class DataRescueApp extends StatelessWidget {
  /// Creates the standalone maintenance app with an injectable offline request boundary.
  const DataRescueApp({
    super.key,
    this.request,
    this.canStopNormalProcess = false,
    this.canManageFiles = false,
  });
  final DataRescueRequest? request;
  final bool canStopNormalProcess;
  final bool canManageFiles;

  /// Builds only framework widgets and a fixed theme independent of user preferences.
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Operit 3 Data Rescue',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff245f9e)),
      useMaterial3: true,
    ),
    // Edge-to-edge: keep the maintenance controls clear of the
    // system navigation bar, gesture or three-button alike.
    builder: (context, child) => SafeArea(
      top: false,
      left: false,
      right: false,
      child: child ?? const SizedBox.shrink(),
    ),
    home: _DataRescueScreen(
      request: request ?? platformCoreProxy.dataRescue,
      canStopNormalProcess: canStopNormalProcess,
      canManageFiles: canManageFiles,
    ),
  );
}

class _DataRescueScreen extends StatefulWidget {
  /// Receives the independent Host request function without acquiring any business dependency.
  const _DataRescueScreen({
    required this.request,
    required this.canStopNormalProcess,
    required this.canManageFiles,
  });
  final DataRescueRequest request;
  final bool canStopNormalProcess;
  final bool canManageFiles;

  /// Creates the maintenance state owned by this standalone launch.
  @override
  State<_DataRescueScreen> createState() => _DataRescueScreenState();
}

class _DataRescueScreenState extends State<_DataRescueScreen> {
  Map<String, Object?>? _startup;
  Map<String, Object?>? _manifest;
  String? _archiveId;
  String? _error;
  String _status = 'Opening the standalone storage maintenance session...';
  bool _busy = true;
  bool _configured = false;
  bool _closed = false;
  double? _progress;
  String? _progressDetail;

  /// Acquires exclusive storage access without initializing Core or reading a database.
  @override
  void initState() {
    super.initState();
    unawaited(_open());
  }

  /// Releases the maintenance session when its owning screen leaves the widget tree.
  @override
  void dispose() {
    unawaited(_releaseMaintenance());
    super.dispose();
  }

  /// Closes Host access after accepted work finishes and reports any resource-release failure.
  Future<void> _releaseMaintenance() async {
    if (_closed) return;
    _closed = true;
    try {
      await widget.request({'operation': 'close'});
    } catch (error, stackTrace) {
      FlutterError.reportError(
        FlutterErrorDetails(
          exception: error,
          stack: stackTrace,
          library: 'data rescue',
          context: ErrorDescription('while closing the maintenance session'),
        ),
      );
    }
  }

  /// Validates a structured response at the independent maintenance boundary.
  Future<Map<String, Object?>> _map(Map<String, Object?> request) async =>
      Map<String, Object?>.from((await widget.request(request))! as Map);

  /// Displays measured stage counters without inventing an overall percentage.
  void _showProgress(Map<String, Object?> progress) {
    const phases = <String, String>{
      'scan': 'Counting data',
      'export': 'Reading and packaging data',
      'finalizeExport': 'Finalizing the backup archive',
      'readManifest': 'Reading the backup file list',
      'verifyArchive': 'Verifying backup integrity',
      'prepareRestore': 'Preparing the restore location',
      'restore': 'Extracting and writing restored data',
      'verifyRestored': 'Rechecking restored data',
      'publish': 'Applying restored data',
      'retain': 'Keeping the existing data',
      'save': 'Saving the backup file',
      'readSource': 'Reading the selected backup',
      'decodeRecord': 'Restoring database binary records',
      'snapshotBytes': 'Reading browser data',
      'snapshotRuntime': 'Organizing runtime data',
      'snapshotDatabase': 'Reading database records',
      'validateBrowser': 'Checking browser restore data',
      'publishDatabase': 'Restoring database records',
      'publishSettings': 'Restoring app settings',
    };
    final phase = progress['phase']! as String;
    final label = phases[phase];
    if (label == null) {
      throw StateError('Unknown rescue progress phase: $phase');
    }
    final completed = (progress['completed']! as num).toInt();
    final total = (progress['total'] as num?)?.toInt();
    if (completed < 0 || (total != null && (total < completed || total < 0))) {
      throw StateError('Invalid rescue progress counter');
    }
    final unit = switch (progress['unit']) {
      'bytes' => 'bytes',
      'files' => 'files',
      'items' => 'items',
      _ => throw StateError('Unknown rescue progress unit'),
    };
    if (!mounted) return;
    setState(() {
      _status = label;
      _progress = total == null
          ? null
          : total == 0
          ? 1
          : completed / total;
      _progressDetail = total == null
          ? 'Processed $completed $unit, total unknown...'
          : '$completed / $total $unit (${((_progress!) * 100).toStringAsFixed(1)}%)';
    });
  }

  /// Polls a Host-owned task while the platform executes its storage work independently.
  Future<Object?> _task(Map<String, Object?> request) async {
    final started = await _map({'operation': 'start', 'request': request});
    while (true) {
      final response = await _map({
        'operation': 'poll',
        'jobId': started['jobId'],
      });
      final progress = response['progress'];
      if (progress != null) {
        _showProgress(Map<String, Object?>.from(progress as Map));
      }
      if (response['done'] == true) return response['value'];
      await Future<void>.delayed(const Duration(milliseconds: 80));
    }
  }

  /// Requires an object result for operations that return an archive or storage description.
  Future<Map<String, Object?>> _taskMap(Map<String, Object?> request) async =>
      Map<String, Object?>.from((await _task(request))! as Map);

  /// Prepares Host-owned data locations without exposing storage paths to the user.
  Future<void> _open({bool stopNormalProcess = false}) async {
    await _run('Opening data rescue. Please close other Operit windows and background processes first...', () async {
      if (_startup != null) {
        await widget.request({'operation': 'close'});
        _startup = null;
        _configured = false;
        _archiveId = null;
        _manifest = null;
      }
      if (stopNormalProcess) {
        await widget.request({'operation': 'stopNormalProcess'});
      }
      final startup = await _map({'operation': 'open'});
      _startup = startup;
      final description = await _taskMap({'operation': 'configureAutomatic'});
      _startup = {...startup, ...description};
      _configured = true;
      _status = 'Ready. You can export all data or restore from a backup.';
    });
  }

  /// Requests the platform-owned normal process stop action before retrying the exclusive lease.
  Future<void> _stopNormalProcess() => _open(stopNormalProcess: true);

  /// Opens Host-provided file management even when automatic rescue configuration failed.
  Future<void> _manageFiles() async {
    await _run('Opening app files...', () async {
      await widget.request({'operation': 'manageFiles'});
      _status = 'The system file manager is open. You can manage Operit 3 app files directly.';
    });
  }

  /// Runs a user-requested operation and displays its concrete diagnostic on failure.
  Future<void> _run(String status, Future<void> Function() action) async {
    if (!mounted) return;
    setState(() {
      _busy = true;
      _error = null;
      _status = status;
      _progress = null;
      _progressDetail = null;
    });
    try {
      await action();
    } catch (error) {
      var diagnostic = '$error';
      if (_configured && !_closed) {
        try {
          final description = await _map({'operation': 'describe'});
          _startup = {
            ...?_startup,
            'commitPending': description['commitPending'] == true,
          };
        } catch (descriptionError) {
          diagnostic = '$diagnostic\nCannot read the maintenance status: $descriptionError';
        }
      }
      if (mounted) {
        setState(() {
          _status = 'The operation did not finish. Please check the error message.';
          _error = diagnostic;
        });
      }
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _progress = null;
          _progressDetail = null;
        });
      }
    }
  }

  /// Saves a streamed, portable archive using the registered system file picker.
  Future<void> _export() async {
    await _run('Packaging all data. Please keep the device powered...', () async {
      Map<String, Object?>? archive;
      final name =
          'operit-data-rescue-${DateTime.now().toUtc().toIso8601String().replaceAll(':', '-')}.zip';
      try {
        final saved = await FileSaveService.saveGeneratedFileWithProgress(
          onChooseDestination: () {
            if (!mounted) return;
            setState(() {
              _status = 'Please choose where to save the backup...';
              _progress = null;
              _progressDetail = null;
            });
          },
          generate: () async {
            archive = await _taskMap({'operation': 'export'});
            return XFile(
              archive!['fileReference']! as String,
              name: name,
              mimeType: 'application/zip',
              length: archive!['byteLength']! as int,
            );
          },
          write: (file, destination) async {
            await _task({
              'operation': 'saveArchive',
              'archiveId': archive!['archiveId'],
              'destination': destination,
            });
          },
          onProgress: (completed, total) => _showProgress({
            'phase': 'save',
            'completed': completed,
            'total': total,
            'unit': 'bytes',
          }),
          name: name,
          acceptedTypeGroups: const [
            XTypeGroup(
              label: 'Operit data rescue',
              extensions: ['zip'],
              mimeTypes: ['application/zip'],
            ),
          ],
        );
        _status = saved == null ? 'Saving was cancelled.' : 'Backup saved: $saved\nPlease store the backup on another device.';
      } finally {
        final id = archive?['archiveId'];
        if (id != null) {
          await widget.request({
            'operation': 'discardArchive',
            'archiveId': id,
          });
        }
      }
    });
  }

  /// Uploads bounded file chunks and verifies every payload before enabling import.
  Future<void> _inspect() async {
    await _run('Please choose a backup file...', () async {
      final picker = FileSelectorPlatform.instance;
      final file = await picker.openFileWithProgress(
        onProgress: (completed, total) => _showProgress({
          'phase': 'readSource',
          'completed': completed,
          'total': total,
          'unit': 'bytes',
        }),
        acceptedTypeGroups: const [
          XTypeGroup(
            label: 'Operit data rescue',
            extensions: ['zip'],
            mimeTypes: ['application/zip'],
          ),
        ],
      );
      if (file == null) {
        _status = 'Selection was cancelled.';
        return;
      }
      try {
        await _discardArchive();
        final length = await file.length();
        final upload = await _map({
          'operation': 'beginUpload',
          'byteLength': length,
        });
        _archiveId = upload['archiveId']! as String;
        var sent = 0;
        for (var start = 0; start < length; start += 1024 * 1024) {
          final end = (start + 1024 * 1024).clamp(0, length);
          var received = 0;
          await for (final chunk in file.openRead(start, end)) {
            if (received + chunk.length > end - start) {
              throw StateError(
                'Selected backup exceeded its requested read range',
              );
            }
            for (var offset = 0; offset < chunk.length; offset += 65536) {
              final limit = (offset + 65536).clamp(0, chunk.length);
              final bytes = Uint8List.sublistView(chunk, offset, limit);
              await widget.request({
                'operation': 'uploadChunk',
                'archiveId': _archiveId,
                'bytes': base64Encode(bytes),
              });
              received += bytes.length;
              sent += bytes.length;
              if (mounted) {
                setState(() {
                  _status = 'Reading and staging the backup';
                  _progress = sent / length;
                  _progressDetail =
                      '$sent / $length bytes (${(_progress! * 100).toStringAsFixed(1)}%)';
                });
              }
            }
          }
          if (received != end - start) {
            throw StateError('Selected backup was truncated while reading');
          }
        }
        await widget.request({
          'operation': 'sealUpload',
          'archiveId': _archiveId,
        });
      } finally {
        await picker.releaseFile(file);
      }
      if (mounted) {
        setState(() {
          _status = 'Verifying the file list and the integrity of all files...';
          _progress = null;
        });
      }
      _manifest = await _taskMap({
        'operation': 'inspect',
        'archiveId': _archiveId,
      });
      _status = 'Integrity check passed. Your current data will not be replaced before you confirm the import.';
    });
  }

  /// Requires an explicit destructive-action confirmation before publishing a verified archive.
  Future<void> _restore() async {
    final accepted = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Confirm importing all data?'),
        content: const Text(
          'This will switch to all identities, settings, chats, attachments, and workspaces in the backup. Your existing data will be kept in the maintenance directory. After importing, please exit the maintenance screen and start the software again.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Confirm import'),
          ),
        ],
      ),
    );
    if (accepted != true) return;
    await _run('Importing. Do not close the program or disconnect power...', () async {
      final result = await _taskMap({
        'operation': 'restore',
        'archiveId': _archiveId,
      });
      await _discardArchive();
      _manifest = null;
      _status = 'Import complete. Please close the maintenance session and restart the software.\n${jsonEncode(result)}';
    });
  }

  /// Explicitly completes an interrupted Host publication while normal startup stays blocked.
  Future<void> _resume() async {
    await _run('Finishing the interrupted import...', () async {
      final result = await _task({'operation': 'resumeRestore'});
      _startup = {...?_startup, 'commitPending': false};
      _status = 'The interrupted import is complete. Please close the maintenance session and restart the software.\n${jsonEncode(result)}';
    });
  }

  /// Releases a staged archive owned by this interface before replacing its selection.
  Future<void> _discardArchive() async {
    final id = _archiveId;
    if (id == null) return;
    await widget.request({'operation': 'discardArchive', 'archiveId': id});
    _archiveId = null;
    _manifest = null;
  }

  /// Closes maintenance access without entering normal application initialization.
  Future<void> _close() async {
    await _run('Closing the maintenance session...', () async {
      await _discardArchive();
      await widget.request({'operation': 'close'});
      _closed = true;
      _status = 'The maintenance session is closed. You can now close this window and start the software normally.';
    });
  }

  /// Builds an accessible, scrollable maintenance screen independent of custom user themes.
  @override
  Widget build(BuildContext context) {
    final ready = _configured && !_busy && !_closed;
    final pending = _startup?['commitPending'] == true;
    final files = _manifest?['files'] as List<Object?>?;
    return PopScope(
      canPop: !_busy,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Operit 3 Data Rescue'),
          automaticallyImplyLeading: false,
        ),
        body: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 800),
            child: ListView(
              padding: const EdgeInsets.all(24),
              children: [
                const Text(
                  'Backup and restore',
                  style: TextStyle(fontSize: 26, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 12),
                const Text('Use this to export or restore data when the app cannot start normally. Please close other Operit windows and background processes first.'),
                const SizedBox(height: 16),
                const Text(
                  'The backup contains data for all identities, workspaces, startup settings, and required keys, with settings exported in plain text. Please keep the backup safe and store it on another device.',
                ),
                const SizedBox(height: 20),
                Wrap(
                  spacing: 12,
                  runSpacing: 12,
                  children: [
                    FilledButton.icon(
                      onPressed: ready && !pending ? _export : null,
                      icon: const Icon(Icons.save_alt),
                      label: const Text('Export all data'),
                    ),
                    OutlinedButton.icon(
                      onPressed: ready && !pending ? _inspect : null,
                      icon: const Icon(Icons.fact_check_outlined),
                      label: const Text('Restore from backup'),
                    ),
                    if (widget.canManageFiles)
                      OutlinedButton.icon(
                        onPressed: _busy ? null : _manageFiles,
                        icon: const Icon(Icons.folder_open),
                        label: const Text('Manage app files'),
                      ),
                    if (files != null)
                      FilledButton.icon(
                        onPressed: ready ? _restore : null,
                        icon: const Icon(Icons.restore),
                        label: Text('Import the ${files.length} verified files'),
                      ),
                    if (pending)
                      FilledButton(
                        onPressed: ready ? _resume : null,
                        child: const Text('Finish the interrupted import'),
                      ),
                  ],
                ),
                const SizedBox(height: 20),
                if (_busy) ...[
                  LinearProgressIndicator(
                    value: _progress,
                    semanticsLabel: 'Current stage progress',
                  ),
                  const SizedBox(height: 12),
                ],
                SelectableText(_status),
                if (_busy && _progressDetail != null) ...[
                  const SizedBox(height: 8),
                  Text(_progressDetail!, semanticsLabel: 'Current stage completed and total amounts'),
                ],
                if (_error != null) ...[
                  const SizedBox(height: 16),
                  SelectableText(
                    _error!,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ],
                const SizedBox(height: 20),
                if (!_configured && !_closed && !_busy)
                  Wrap(
                    spacing: 12,
                    runSpacing: 12,
                    children: [
                      OutlinedButton(
                        onPressed: _open,
                        child: const Text('Reopen the maintenance session'),
                      ),
                      if (widget.canStopNormalProcess)
                        OutlinedButton(
                          onPressed: _stopNormalProcess,
                          child: const Text('Stop the running processes and try again'),
                        ),
                    ],
                  ),
                if (!_closed && _startup != null)
                  TextButton(
                    onPressed: _busy ? null : _close,
                    child: const Text('Close the maintenance session'),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
