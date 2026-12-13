// ignore_for_file: file_names

import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../../../../data/preferences/SystemSettings.dart';
import '../../../../data/preferences/SystemSettingsStore.dart';

/// Market agreement gate and plugin denylist enforcement.
///
/// Browsing the market never requires the agreement. Installing or
/// updating a market entry does, matching Operit 1 where
/// isAgreementAccepted gated installs. The denylist blocks package
/// and skill imports by file SHA-256 or package name, refreshes
/// from a pointer document when due, and honors the fail open or
/// fail closed choice when a refresh fails.
class MarketGate {
  MarketGate._();

  static const Duration fetchTimeout = Duration(seconds: 8);

  /// True when the current agreement version is accepted. Shows the
  /// agreement dialog first when it is not, and records acceptance
  /// with the acceptance time. Declining returns false and the
  /// caller must not install.
  static Future<bool> ensureAgreementAccepted(BuildContext context) async {
    final settings = await SystemSettingsStore.instance.load();
    if (settings.market.isAgreementAccepted) return true;
    if (!context.mounted) return false;
    final accepted = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (context) => AlertDialog(
        icon: const Icon(Icons.storefront_outlined),
        title: const Text('Market agreement'),
        content: SingleChildScrollView(
          child: Text(
            'Agreement version $currentMarketAgreementVersion\n\n'
            'Market entries are published by the community and by '
            'official publishers. Installing one runs its code with '
            'the tools and permissions you grant it, and skills add '
            'instructions the model follows.\n\n'
            'Review the publisher, description and permissions '
            'before installing. Entries stay visible whether or not '
            'you accept; accepting is only required to install or '
            'update from the market. You can review or reset this '
            'acceptance in Market and denylist settings.',
          ),
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Decline'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Accept and install'),
          ),
        ],
      ),
    );
    if (accepted != true) return false;
    final latest = SystemSettingsStore.current.value;
    await SystemSettingsStore.instance.save(
      latest.copyWith(
        market: latest.market.copyWith(
          acceptedAgreementVersion: currentMarketAgreementVersion,
          agreementAcceptedAtMs: DateTime.now().millisecondsSinceEpoch,
        ),
      ),
    );
    return true;
  }

  /// Throws a [StateError] with a user readable message when the
  /// agreement is not accepted. For non-UI callers such as catalog
  /// updates, where no dialog can be shown.
  static Future<void> requireAgreementAccepted() async {
    final settings = await SystemSettingsStore.instance.load();
    if (!settings.market.isAgreementAccepted) {
      throw StateError(
        'Market agreement version $currentMarketAgreementVersion is '
        'not accepted. Open the Market tab and accept it to install '
        'or update market entries.',
      );
    }
  }

  /// Refreshes the denylist when it is due, or always when [force]
  /// is set. Returns the number of cached entries after the
  /// refresh. Throws on fetch or parse failure and leaves the
  /// cached list untouched.
  static Future<int> refreshDenylist({bool force = false}) async {
    var settings = await SystemSettingsStore.instance.load();
    final market = settings.market;
    if (!market.denylistEnabled) {
      throw StateError('Plugin denylist is disabled.');
    }
    final pointerUrl = market.denylistPointerUrl.trim();
    if (pointerUrl.isEmpty) {
      throw StateError(
        'No denylist pointer URL is set, so no remote list is fetched.',
      );
    }
    if (!force &&
        !market.denylistRefreshDue(DateTime.now().millisecondsSinceEpoch)) {
      return market.denylistEntries.length;
    }
    final pointerBody = await _fetchText(pointerUrl);
    final payloadUrl = parseDenylistPointer(_decodeJson(pointerBody));
    if (payloadUrl == null) {
      throw StateError('Denylist pointer did not name a payload URL.');
    }
    final payloadBody = await _fetchText(payloadUrl);
    final entries = parseDenylistPayload(_decodeJson(payloadBody));
    settings = SystemSettingsStore.current.value;
    await SystemSettingsStore.instance.save(
      settings.copyWith(
        market: settings.market.copyWith(
          denylistEntries: entries,
          denylistLastRefreshMs: DateTime.now().millisecondsSinceEpoch,
        ),
      ),
    );
    return entries.length;
  }

  /// Checks an import against the denylist, refreshing first when
  /// due. Throws a [StateError] when the import is denied, or when
  /// a due refresh fails and fail open is off. Cached entries keep
  /// blocking while offline.
  static Future<void> checkImport({
    String sha256 = '',
    String packageName = '',
  }) async {
    var settings = await SystemSettingsStore.instance.load();
    var market = settings.market;
    if (!market.denylistEnabled) return;
    if (market.denylistRefreshDue(DateTime.now().millisecondsSinceEpoch)) {
      try {
        await refreshDenylist();
        settings = SystemSettingsStore.current.value;
        market = settings.market;
      } catch (error) {
        if (!market.denylistFailOpen) {
          throw StateError(
            'Plugin denylist refresh failed and fail open is off, so '
            'the import is blocked. $error',
          );
        }
      }
    }
    final denied = market.findDeniedImport(
      sha256: sha256,
      packageName: packageName,
    );
    if (denied != null) {
      final reason = denied.reason.trim();
      throw StateError(
        'Import blocked by the plugin denylist'
        '${denied.packageName.trim().isEmpty ? '' : ' for ${denied.packageName.trim()}'}'
        '${reason.isEmpty ? '.' : ': $reason'}',
      );
    }
  }

  /// Checks a local package or skill file by SHA-256. Files that
  /// cannot be read fall through to the name check in the caller,
  /// because Core will report the unreadable file itself.
  static Future<void> checkImportFile(String path) async {
    String hash = '';
    try {
      final file = File(path);
      if (await file.exists()) {
        hash = (await sha256.bind(file.openRead()).first).toString();
      }
    } catch (_) {
      hash = '';
    }
    await checkImport(sha256: hash);
  }

  static Future<String> _fetchText(String url) async {
    final uri = Uri.tryParse(url.trim());
    if (uri == null ||
        uri.host.isEmpty ||
        (uri.scheme != 'http' && uri.scheme != 'https')) {
      throw StateError('Denylist URL must be http or https: $url');
    }
    final response = await http.get(uri).timeout(fetchTimeout);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw StateError(
        'Denylist fetch failed with HTTP ${response.statusCode}: $url',
      );
    }
    return response.body;
  }

  static Object? _decodeJson(String body) {
    final trimmed = body.trim();
    if (trimmed.isEmpty) return null;
    try {
      return jsonDecode(trimmed);
    } catch (_) {
      // A bare payload URL is a valid pointer document.
      return trimmed;
    }
  }
}

/// Market agreement status and plugin denylist settings.
class MarketGateSettingsDialog extends StatefulWidget {
  const MarketGateSettingsDialog({super.key});

  static Future<void> show(BuildContext context) async {
    await SystemSettingsStore.instance.load();
    if (!context.mounted) return;
    await showDialog<void>(
      context: context,
      builder: (context) => const MarketGateSettingsDialog(),
    );
  }

  @override
  State<MarketGateSettingsDialog> createState() =>
      _MarketGateSettingsDialogState();
}

class _MarketGateSettingsDialogState extends State<MarketGateSettingsDialog> {
  late final TextEditingController _pointerController;
  bool _refreshing = false;
  String? _status;

  @override
  void initState() {
    super.initState();
    _pointerController = TextEditingController(
      text: SystemSettingsStore.current.value.market.denylistPointerUrl,
    );
  }

  @override
  void dispose() {
    _pointerController.dispose();
    super.dispose();
  }

  Future<void> _saveMarket(MarketSettings market) async {
    final settings = SystemSettingsStore.current.value;
    await SystemSettingsStore.instance.save(settings.copyWith(market: market));
    if (mounted) setState(() {});
  }

  Future<void> _refresh() async {
    setState(() {
      _refreshing = true;
      _status = null;
    });
    try {
      final count = await MarketGate.refreshDenylist(force: true);
      if (mounted) {
        setState(() => _status = 'Denylist refreshed: $count entries cached.');
      }
    } catch (error) {
      if (mounted) setState(() => _status = 'Refresh failed: $error');
    } finally {
      if (mounted) setState(() => _refreshing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final market = SystemSettingsStore.current.value.market;
    final acceptedAt = market.agreementAcceptedAtMs > 0
        ? DateTime.fromMillisecondsSinceEpoch(
            market.agreementAcceptedAtMs,
          ).toLocal().toString()
        : 'not accepted';
    final lastRefresh = market.denylistLastRefreshMs > 0
        ? DateTime.fromMillisecondsSinceEpoch(
            market.denylistLastRefreshMs,
          ).toLocal().toString()
        : 'never';
    return AlertDialog(
      icon: const Icon(Icons.shield_outlined),
      title: const Text('Market and denylist'),
      content: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 560),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(
                market.isAgreementAccepted
                    ? 'Market agreement $currentMarketAgreementVersion '
                          'accepted at $acceptedAt. Browsing never '
                          'requires acceptance; installing and updating '
                          'market entries do.'
                    : 'Market agreement $currentMarketAgreementVersion '
                          'is not accepted. Browsing stays open; '
                          'installing and updating market entries ask '
                          'first.',
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                children: <Widget>[
                  if (!market.isAgreementAccepted)
                    FilledButton(
                      onPressed: () async {
                        await MarketGate.ensureAgreementAccepted(context);
                        if (mounted) setState(() {});
                      },
                      child: const Text('Review and accept'),
                    ),
                  if (market.isAgreementAccepted)
                    TextButton(
                      onPressed: () => _saveMarket(
                        market.copyWith(
                          acceptedAgreementVersion: '',
                          agreementAcceptedAtMs: 0,
                        ),
                      ),
                      child: const Text('Reset acceptance'),
                    ),
                ],
              ),
              const Divider(height: 28),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Plugin denylist'),
                subtitle: const Text(
                  'Block package and skill imports by file SHA-256 or '
                  'package name. Cached entries keep blocking offline.',
                ),
                value: market.denylistEnabled,
                onChanged: (value) =>
                    _saveMarket(market.copyWith(denylistEnabled: value)),
              ),
              TextField(
                controller: _pointerController,
                enabled: market.denylistEnabled,
                decoration: const InputDecoration(
                  labelText: 'Denylist pointer URL',
                  helperText:
                      'Returns JSON naming the payload URL. Blank means '
                      'no remote list is fetched; cached entries still '
                      'apply.',
                  helperMaxLines: 3,
                ),
                onSubmitted: (value) => _saveMarket(
                  market.copyWith(denylistPointerUrl: value.trim()),
                ),
              ),
              const SizedBox(height: 8),
              Text(
                'Cached entries: ${market.denylistEntries.length}. '
                'Last refresh: $lastRefresh.',
              ),
              const SizedBox(height: 8),
              Text(
                'Refresh every ${market.denylistRefreshIntervalHours} hours',
              ),
              Slider(
                value: market.denylistRefreshIntervalHours.toDouble(),
                min: 1,
                max: 168,
                divisions: 167,
                label: '${market.denylistRefreshIntervalHours}h',
                onChanged: market.denylistEnabled
                    ? (value) => _saveMarket(
                        market.copyWith(
                          denylistRefreshIntervalHours: value.round(),
                        ),
                      )
                    : null,
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Fail open on refresh error'),
                subtitle: const Text(
                  'On: imports continue with the cached list when a '
                  'refresh fails. Off: imports are blocked until a '
                  'refresh succeeds.',
                ),
                value: market.denylistFailOpen,
                onChanged: market.denylistEnabled
                    ? (value) =>
                          _saveMarket(market.copyWith(denylistFailOpen: value))
                    : null,
              ),
              if (_status != null) ...<Widget>[
                const SizedBox(height: 8),
                Text(_status!),
              ],
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                children: <Widget>[
                  FilledButton.icon(
                    onPressed:
                        _refreshing ||
                            !market.denylistEnabled ||
                            market.denylistPointerUrl.trim().isEmpty
                        ? null
                        : _refresh,
                    icon: const Icon(Icons.refresh),
                    label: const Text('Refresh now'),
                  ),
                  TextButton(
                    onPressed: market.denylistEntries.isEmpty
                        ? null
                        : () => _saveMarket(
                            market.copyWith(
                              denylistEntries: const <PluginDenylistEntry>[],
                              denylistLastRefreshMs: 0,
                            ),
                          ),
                    child: const Text('Clear cached list'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () async {
            final value = _pointerController.text.trim();
            if (value != market.denylistPointerUrl) {
              await _saveMarket(market.copyWith(denylistPointerUrl: value));
            }
            if (context.mounted) Navigator.of(context).pop();
          },
          child: const Text('Close'),
        ),
      ],
    );
  }
}
