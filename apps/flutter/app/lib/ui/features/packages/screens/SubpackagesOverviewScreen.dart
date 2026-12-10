// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import '../../../../l10n/generated/app_localizations.dart';
import '../components/ExtensionNavigation.dart';
import '../components/StoreDetailKit.dart';
import '../components/StoreVisuals.dart';
import '../model/ExtensionCatalogController.dart';

/// One parent package and the subpackages it declares.
class SubpackageParentGroup {
  const SubpackageParentGroup({
    required this.entry,
    required this.containerEnabled,
    required this.subpackages,
  });

  final core_proxy.ExtensionCatalogEntry entry;
  final bool containerEnabled;
  final List<core_proxy.ToolPkgSubpackageInfo> subpackages;

  int get offCount =>
      subpackages.where((subpackage) => !subpackage.enabled).length;
}

/// Pure filter used by the overview and its tests: search matches the
/// subpackage name, id or description, or its parent package name.
List<SubpackageParentGroup> filterSubpackageGroups(
  List<SubpackageParentGroup> groups, {
  required String query,
  required bool offOnly,
}) {
  final needle = query.trim().toLowerCase();
  final filtered = <SubpackageParentGroup>[];
  for (final group in groups) {
    final subpackages = group.subpackages.where((subpackage) {
      if (offOnly && subpackage.enabled) return false;
      if (needle.isEmpty) return true;
      return <String>[
        subpackage.displayName,
        subpackage.packageName,
        subpackage.subpackageId,
        subpackage.description,
        group.entry.displayName,
        group.entry.id,
      ].any((value) => value.toLowerCase().contains(needle));
    }).toList(growable: false);
    if (subpackages.isNotEmpty) {
      filtered.add(
        SubpackageParentGroup(
          entry: group.entry,
          containerEnabled: group.containerEnabled,
          subpackages: subpackages,
        ),
      );
    }
  }
  return filtered;
}

/// Every subpackage, across all packages, in one list. Tapping a row opens
/// its parent package detail; the switch on each row is the same switch as
/// the detail screen, calling the same
/// `setToolPkgSubpackageEnabled` on the same Core state, never a copy.
class SubpackagesOverviewScreen extends StatefulWidget {
  const SubpackagesOverviewScreen({
    super.key,
    required this.controller,
    GeneratedCoreProxyClients? clients,
  }) : clients =
           clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  final ExtensionCatalogController controller;
  final GeneratedCoreProxyClients clients;

  /// Opens the overview as a pushed route from the Extensions screen.
  static Future<void> open(
    BuildContext context, {
    required ExtensionCatalogController controller,
    GeneratedCoreProxyClients? clients,
  }) {
    return Navigator.of(context).push<void>(
      MaterialPageRoute<void>(
        builder: (context) => SubpackagesOverviewScreen(
          controller: controller,
          clients: clients,
        ),
      ),
    );
  }

  @override
  State<SubpackagesOverviewScreen> createState() =>
      _SubpackagesOverviewScreenState();
}

class _SubpackagesOverviewScreenState extends State<SubpackagesOverviewScreen> {
  final TextEditingController _searchController = TextEditingController();
  String _query = '';
  bool _offOnly = false;
  bool _loading = true;
  Object? _error;
  List<SubpackageParentGroup> _groups = const <SubpackageParentGroup>[];
  final Set<String> _toggling = <String>{};

  ExtensionCatalogController get _controller => widget.controller;

  GeneratedCoreProxyClients get _clients => widget.clients;

  bool get _useEnglish =>
      Localizations.localeOf(context).languageCode.toLowerCase() != 'zh';

  @override
  void initState() {
    super.initState();
    _controller.addListener(_onCatalogChanged);
    _searchController.addListener(() {
      if (_query != _searchController.text) {
        setState(() => _query = _searchController.text);
      }
    });
    unawaited(_load());
  }

  @override
  void dispose() {
    _controller.removeListener(_onCatalogChanged);
    _searchController.dispose();
    super.dispose();
  }

  void _onCatalogChanged() {
    // A toggle here, or in a detail screen, bumps the catalog revision;
    // reload so the overview never shows stale enabled state.
    if (mounted && !_loading) {
      unawaited(_load());
    }
  }

  /// Reads subpackages from the same source as the detail screen:
  /// `getToolPkgContainerDetails` per installed ToolPkg, in parallel.
  Future<void> _load() async {
    final snapshot = _controller.snapshot;
    if (snapshot == null) {
      setState(() {
        _loading = true;
        _error = null;
      });
      await _controller.refresh();
      if (!mounted) return;
    }
    final entries = _controller.snapshot?.installed
            .where(
              (entry) =>
                  entry.kind == 'toolpkg' && entry.subpackageCount > 0,
            )
            .toList(growable: false) ??
        const <core_proxy.ExtensionCatalogEntry>[];
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final groups = await Future.wait(
        entries.map((entry) async {
          final details = await _clients.application
              .packageManager()
              .getToolPkgContainerDetails(
                packageName: entry.id,
                useEnglish: _useEnglish,
              );
          if (details == null) return null;
          return SubpackageParentGroup(
            entry: entry,
            containerEnabled: ExtensionCatalogController.isEnabled(entry),
            subpackages: details.subpackages,
          );
        }),
      );
      if (!mounted) return;
      setState(() {
        _groups = groups
            .whereType<SubpackageParentGroup>()
            .where((group) => group.subpackages.isNotEmpty)
            .toList(growable: false);
        _loading = false;
      });
    } catch (error, stackTrace) {
      debugPrint('Failed to load subpackages: $error\n$stackTrace');
      if (!mounted) return;
      setState(() {
        _error = error;
        _loading = false;
      });
    }
  }

  Future<void> _setEnabled(
    core_proxy.ToolPkgSubpackageInfo subpackage,
    bool enabled,
  ) async {
    setState(() => _toggling.add(subpackage.packageName));
    try {
      final success = await _clients.application
          .packageManager()
          .setToolPkgSubpackageEnabled(
            subpackagePackageName: subpackage.packageName,
            enabled: enabled,
          );
      if (!success) {
        throw StateError(
          'Failed to switch subpackage state: ${subpackage.packageName}',
        );
      }
      await _load();
    } catch (error, stackTrace) {
      debugPrint('Failed to toggle ToolPkg subpackage: $error\n$stackTrace');
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('$error'), behavior: SnackBarBehavior.floating),
      );
      await _load();
    } finally {
      if (mounted) {
        setState(() => _toggling.remove(subpackage.packageName));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final groups = filterSubpackageGroups(
      _groups,
      query: _query,
      offOnly: _offOnly,
    );
    final total = _groups.fold<int>(
      0,
      (sum, group) => sum + group.subpackages.length,
    );
    final off = _groups.fold<int>(
      0,
      (sum, group) => sum + group.offCount,
    );
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.subpackages),
        actions: <Widget>[
          IconButton(
            tooltip: l10n.extensionsReload,
            onPressed: _loading ? null : () => unawaited(_load()),
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Text(
              l10n.subpackagesOverviewSubtitle,
              style: theme.textTheme.bodySmall?.copyWith(
                color: colorScheme.onSurfaceVariant,
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: TextField(
              controller: _searchController,
              decoration: InputDecoration(
                hintText: l10n.subpackagesSearchHint,
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _query.isEmpty
                    ? null
                    : IconButton(
                        tooltip: l10n.clearSearch,
                        onPressed: _searchController.clear,
                        icon: const Icon(Icons.clear_rounded),
                      ),
                border: const OutlineInputBorder(),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: <Widget>[
                FilterChip(
                  label: Text(l10n.subpackagesOffOnly),
                  selected: _offOnly,
                  onSelected: (value) => setState(() => _offOnly = value),
                ),
                if (!_loading)
                  Text(
                    off > 0
                        ? '${l10n.subpackagesCount(total)} · ${l10n.subpackagesOffCount(off)}'
                        : '${l10n.subpackagesCount(total)} · ${l10n.subpackagesAllOn}',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: off > 0
                          ? colorScheme.error
                          : colorScheme.onSurfaceVariant,
                      fontWeight: off > 0 ? FontWeight.w600 : null,
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text('$_error', textAlign: TextAlign.center),
                    ),
                  )
                : groups.isEmpty
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(
                        _groups.isEmpty
                            ? l10n.subpackagesNoneInstalled
                            : _offOnly
                            ? l10n.subpackagesNoOff
                            : l10n.subpackagesNoMatch,
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                  )
                : ListView.builder(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
                    itemCount: groups.length,
                    itemBuilder: (context, index) {
                      final group = groups[index];
                      return Padding(
                        padding: const EdgeInsets.only(top: 16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            StoreSectionHeader(
                              icon: Icons.inventory_2_outlined,
                              title: group.entry.displayName,
                              count: group.subpackages.length,
                              subtitle: group.offCount > 0
                                  ? l10n.subpackagesOffCount(group.offCount)
                                  : null,
                              trailing: IconButton(
                                tooltip: group.entry.displayName,
                                onPressed: () => openExtensionDetail(
                                  kind: group.entry.kind,
                                  id: group.entry.id,
                                ),
                                icon: const Icon(
                                  Icons.chevron_right_rounded,
                                ),
                              ),
                            ),
                            StoreGroupedList(
                              children: <Widget>[
                                for (final subpackage
                                    in group.subpackages)
                                  StoreListRow(
                                    leading: const StoreRowGlyph(
                                      icon: Icons.inventory_2_outlined,
                                    ),
                                    title: subpackage.displayName,
                                    subtitle:
                                        subpackage.description.trim().isNotEmpty
                                        ? subpackage.description
                                        : '${subpackage.packageName} · ${subpackage.toolCount} tools',
                                    trailing: _toggling.contains(
                                      subpackage.packageName,
                                    )
                                        ? const SizedBox.square(
                                            dimension: 22,
                                            child: CircularProgressIndicator(
                                              strokeWidth: 2,
                                            ),
                                          )
                                        : Switch(
                                            value: subpackage.enabled,
                                            materialTapTargetSize:
                                                MaterialTapTargetSize
                                                    .shrinkWrap,
                                            // Same rule as the detail screen:
                                            // a subpackage cannot be toggled
                                            // while its parent is off.
                                            onChanged: group.containerEnabled
                                                ? (value) {
                                                    unawaited(
                                                      HapticFeedback
                                                          .selectionClick(),
                                                    );
                                                    unawaited(
                                                      _setEnabled(
                                                        subpackage,
                                                        value,
                                                      ),
                                                    );
                                                  }
                                                : null,
                                          ),
                                    onTap: () => openExtensionDetail(
                                      kind: group.entry.kind,
                                      id: group.entry.id,
                                    ),
                                  ),
                              ],
                            ),
                          ],
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}
