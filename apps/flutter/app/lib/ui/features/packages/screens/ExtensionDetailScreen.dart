// ignore_for_file: file_names

import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import '../../../../l10n/generated/app_localizations.dart';
import '../../../common/components/PageActivityMixin.dart';
import '../../../main/navigation/AppNavigationModels.dart';
import '../../settings/components/SettingsControlStyles.dart';
import '../components/DeviceSpaceVisuals.dart';
import '../components/ExtensionAvatar.dart';
import '../components/ExtensionMotion.dart';
import '../components/ExtensionTopBar.dart';
import '../components/StoreDetailKit.dart';
import '../components/StoreVisuals.dart';
import '../components/ToolPkgDependencyTree.dart';
import '../dialogs/MCPConfigDialogs.dart';
import '../dialogs/A2AImportDialog.dart';
import '../dialogs/A2ATaskDialog.dart';
import '../dialogs/MCPToolRunDialog.dart';
import '../dialogs/PackageToolRunDialog.dart';
import '../dialogs/SkillBulkManagerDialog.dart';
import '../../../common/device/DeviceSpaceState.dart';
import '../market/MarketEntryTranslator.dart';
import '../model/ExtensionCatalogController.dart';
import '../model/ToolPkgDependencyGraph.dart';
import '../utils/MCPCommandRunner.dart';
import '../utils/PackageDisplayUtils.dart';
import 'ToolPkgDesktopWidgetsScreen.dart';
import 'ToolPkgUiLauncherScreen.dart';

/// Detail route shared by installed extensions and offline official ones.
class ExtensionDetailScreen extends StatefulWidget {
  const ExtensionDetailScreen({
    super.key,
    required this.kind,
    required this.id,
    GeneratedCoreProxyClients? clients,
  }) : clients =
           clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  final String kind;
  final String id;
  final GeneratedCoreProxyClients clients;

  @override
  State<ExtensionDetailScreen> createState() => _ExtensionDetailScreenState();
}

sealed class _KindDetails {
  const _KindDetails();
}

class _ToolPkgDetails extends _KindDetails {
  const _ToolPkgDetails({
    required this.runtime,
    required this.details,
    required this.runtimes,
  });

  final core_proxy.ToolPkgContainerRuntime runtime;
  final core_proxy.ToolPkgContainerDetails? details;
  final List<core_proxy.ToolPkgContainerRuntime> runtimes;

  /// Excludes routes that are exposed only through a workspace surface.
  List<core_proxy.ToolPkgUiRouteRuntime> get standaloneRoutes {
    final workspaceRoutes = <String>{};
    final standaloneRouteIds = <String>{};
    for (final entry in runtime.navigationEntries) {
      switch (entry.surface) {
        case 'workspace' || 'workspace_file' || 'workspace_home':
          workspaceRoutes.add(entry.routeId);
        case 'toolbox' || 'main_sidebar_plugins' || 'app_bar':
          if (entry.action == null) standaloneRouteIds.add(entry.routeId);
      }
    }
    return runtime.uiRoutes
        .where(
          (route) =>
              !workspaceRoutes.contains(route.routeId) ||
              standaloneRouteIds.contains(route.routeId),
        )
        .toList();
  }
}

class _ScriptDetails extends _KindDetails {
  const _ScriptDetails({required this.package});

  final core_proxy.ToolPackage package;
}

class _SkillDetails extends _KindDetails {
  const _SkillDetails({required this.content});

  final String? content;
}

class _A2ADetails extends _KindDetails {
  const _A2ADetails(this.config);
  final Map<String, dynamic> config;
}

class _McpDetails extends _KindDetails {
  const _McpDetails({
    required this.server,
    required this.metadata,
    required this.status,
  });

  final core_proxy.ServerConfig? server;
  final core_proxy.PluginMetadata? metadata;
  final core_proxy.ServerStatus? status;
}

class _ExtensionDetailScreenState extends State<ExtensionDetailScreen>
    with PageActivityMixin<ExtensionDetailScreen> {
  late final ExtensionCatalogController _controller =
      ExtensionCatalogController.of(widget.clients);
  late final DeviceSpaceState _space = DeviceSpaceState.of(widget.clients);
  String _installScope = defaultExtensionInstallScope;
  _KindDetails? _details;
  Object? _detailsError;
  String? _detailsMarker;
  bool _useEnglish = false;
  bool _active = false;
  bool _mcpBusy = false;
  String? _mcpLifecycleError;
  bool _describing = false;
  final Set<String> _togglingSubpackages = <String>{};

  GeneratedCoreProxyClients get _clients => widget.clients;

  @override
  void initState() {
    super.initState();
    _controller.addListener(_onCatalogChanged);
    _space.addListener(_onSpaceChanged);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _useEnglish =
        Localizations.localeOf(context).languageCode.toLowerCase() != 'zh';
  }

  @override
  void onPageActivityChanged(bool active) {
    if (active == _active) {
      return;
    }
    _active = active;
    if (active) {
      _controller.attach();
      _space.attach();
      // Activity can change mid-build; read details after this frame.
      scheduleMicrotask(_syncDetails);
    } else {
      _controller.detach();
      _space.detach();
    }
  }

  @override
  void dispose() {
    if (_active) {
      _controller.detach();
      _space.detach();
    }
    _controller.removeListener(_onCatalogChanged);
    _space.removeListener(_onSpaceChanged);
    super.dispose();
  }

  void _onCatalogChanged() {
    if (!mounted) {
      return;
    }
    setState(() {});
    _syncDetails();
  }

  void _onSpaceChanged() {
    if (mounted) {
      setState(() {});
    }
  }

  /// Loads kind details once installed and again when its state changes.
  void _syncDetails() {
    if (!mounted) {
      return;
    }
    final entry = _controller.findEntry(widget.kind, widget.id);
    if (entry == null) {
      return;
    }
    final catalogRevision = widget.kind == 'toolpkg'
        ? _controller.snapshot?.revision
        : null;
    final marker =
        '${entry.activationState}|${entry.runtimeState}|${entry.version}|${entry.scope}|$catalogRevision';
    if (marker == _detailsMarker) {
      return;
    }
    _detailsMarker = marker;
    unawaited(_loadDetails());
  }

  Future<void> _loadDetails() async {
    setState(() => _detailsError = null);
    try {
      final details = await _fetchDetails();
      if (!mounted) {
        return;
      }
      setState(() => _details = details);
    } catch (error, stackTrace) {
      debugPrint('Failed to load extension details: $error\n$stackTrace');
      if (!mounted) {
        return;
      }
      setState(() => _detailsError = error);
    }
  }

  Future<_KindDetails> _fetchDetails() async {
    switch (widget.kind) {
      case 'toolpkg':
        final packageManager = _clients.application.packageManager();
        final runtimes = await packageManager.getToolPkgContainerRuntimes();
        final runtime = runtimes.firstWhere(
          (item) => item.packageName == widget.id,
        );
        final details = await packageManager.getToolPkgContainerDetails(
          packageName: widget.id,
          useEnglish: _useEnglish,
        );
        return _ToolPkgDetails(
          runtime: runtime,
          details: details,
          runtimes: runtimes,
        );
      case 'script':
        final packages = await _clients.application
            .packageManager()
            .getExecutableAvailablePackages();
        final package = packages[widget.id];
        if (package == null) {
          throw StateError('Package details are unavailable: ${widget.id}');
        }
        return _ScriptDetails(package: package);
      case 'skill':
        final content = await _clients.application
            .skillRepository()
            .readSkillContent(skillName: widget.id);
        return _SkillDetails(content: content);
      case 'a2a':
        final text = await _clients.application.getA2AConfig(id: widget.id);
        return _A2ADetails(jsonDecode(text) as Map<String, dynamic>);
      case 'mcp':
        final server = _clients.permissionsMcpRuntimeMcpLocalServer;
        final servers = await server.getAllMcpServers();
        final metadata = await server.getAllPluginMetadata();
        final statuses = await server.getAllServerStatus();
        return _McpDetails(
          server: servers[widget.id],
          metadata: metadata[widget.id],
          status: statuses[widget.id],
        );
      default:
        throw StateError('Unsupported extension kind: ${widget.kind}');
    }
  }

  @override
  Widget build(BuildContext context) {
    final entry = _controller.findEntry(widget.kind, widget.id);
    final candidate = entry == null
        ? _controller.findCandidate(widget.kind, widget.id)
        : null;
    final title = entry?.displayName ?? candidate?.displayName;
    final Widget body;
    if (entry != null) {
      body = _buildInstalled(context, entry);
    } else if (candidate != null) {
      body = _buildCandidate(context, candidate);
    } else if (_controller.snapshot == null) {
      body = const Align(
        alignment: Alignment.topCenter,
        child: Padding(
          padding: EdgeInsets.fromLTRB(24, 0, 24, 0),
          child: _DetailsSkeleton(),
        ),
      );
    } else {
      body = Center(
        child: Text(
          'This extension is no longer in the catalog',
          style: Theme.of(context).textTheme.titleMedium,
        ),
      );
    }
    return ExtensionTopBar(
      title: title == null
          ? null
          : (context) => TranslatedMarketText(
              clients: _clients,
              original: title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(
                context,
              ).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w600),
            ),
      actions: entry == null
          ? null
          : (context) => <Widget>[_overflowMenu(entry)],
      child: body,
    );
  }

  // ---------------------------------------------------------------- installed

  Widget _buildInstalled(
    BuildContext context,
    core_proxy.ExtensionCatalogEntry entry,
  ) {
    final key = ExtensionCatalogController.entryKey(entry);
    final busy = _controller.isBusy(key);
    final enabled = ExtensionCatalogController.isEnabled(entry);
    final toggleValue = _controller.pendingEnabled(key) ?? enabled;
    final hasUpdate = _controller.hasUpdate(entry);
    final details = _details;
    final toolPkg = details is _ToolPkgDetails ? details : null;
    final standaloneRoutes = toolPkg?.standaloneRoutes ?? const [];
    final subtitle = <String>[
      if (entry.authors.isNotEmpty) entry.authors.join(', '),
      storeSourceLabel(entry.source),
    ].join(' · ');
    final mcpError =
        _mcpLifecycleError ??
        (entry.runtimeState.startsWith('error:')
            ? entry.runtimeState.substring('error:'.length)
            : null);
    final wide = MediaQuery.sizeOf(context).width >= 600;
    return StoreDetailScaffold(
      header: StoreDetailHeader(
        icon: CatalogEntryAvatar(
          clients: _clients,
          entry: entry,
          size: wide ? 88 : 72,
          enabled: toggleValue,
          busy: busy,
          badge: ExtensionCatalogController.hasProblem(entry)
              ? ExtensionAvatarBadge.error
              : hasUpdate
              ? ExtensionAvatarBadge.update
              : ExtensionAvatarBadge.none,
        ),
        title: entry.displayName,
        subtitle: subtitle,
        clients: _clients,
        badges: _entryBadges(entry, hasUpdate),
        actions: <Widget>[
          if (hasUpdate)
            StoreGetButton(
              label: 'Update',
              icon: Icons.arrow_circle_up_rounded,
              prominent: true,
              large: true,
              busy: busy,
              onPressed: () => _run(() => _controller.update(entry)),
            )
          else if (toolPkg != null && standaloneRoutes.isNotEmpty)
            StoreGetButton(
              label: 'Open',
              icon: Icons.open_in_new_rounded,
              prominent: true,
              large: true,
              onPressed: enabled
                  ? () => _chooseUi(toolPkg.runtime, standaloneRoutes)
                  : null,
            ),
          _EnableToggle(
            label: _toggleLabel(entry, toggleValue),
            value: toggleValue,
            busy: busy,
            onChanged: (value) {
              unawaited(HapticFeedback.selectionClick());
              unawaited(_run(() => _controller.setEnabled(entry, value)));
            },
          ),
        ],
        footer: entry.scope == 'space'
            ? const Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Icon(Icons.hub_outlined, size: 14),
                  SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      'The enabled state is synced across all devices in the device space',
                    ),
                  ),
                ],
              )
            : null,
      ),
      children: <Widget>[
        StoreStatsStrip(stats: _installedStats(entry, enabled)),
        if (mcpError != null)
          Padding(
            padding: const EdgeInsets.only(top: 20),
            child: StoreNoticeCard(
              icon: Icons.error_outline_rounded,
              tone: StoreNoticeTone.error,
              title: 'MCP service failed to start',
              message: mcpError,
            ),
          ),
        if (entry.description.trim().isNotEmpty || entry.kind == 'mcp')
          StoreDetailSection(
            title: 'Description',
            trailing: details is _McpDetails
                ? _mcpDescriptionActions(entry, details)
                : null,
            child: entry.description.trim().isEmpty
                ? const _EmptyLine(
                    text:
                        'No description yet. You can fill one in manually or have AI generate one.',
                  )
                : StoreExpandableText(
                    text: entry.description,
                    clients: _clients,
                  ),
          ),
        _availability(entry, busy),
        ..._kindSections(entry, enabled),
        StoreDetailSection(
          title: 'Info',
          child: StoreInfoTable(items: _infoItems(entry)),
        ),
        StoreDetailSection(title: 'Manage', child: _manageCard(entry, busy)),
      ],
    );
  }

  String _toggleLabel(core_proxy.ExtensionCatalogEntry entry, bool enabled) {
    if (entry.kind == 'skill') {
      return enabled ? 'Visible to AI' : 'Not visible to AI';
    }
    return enabled ? 'Enabled' : 'Disabled';
  }

  List<Widget> _entryBadges(
    core_proxy.ExtensionCatalogEntry entry,
    bool hasUpdate,
  ) {
    final colorScheme = Theme.of(context).colorScheme;
    final kind = StoreKind.of(entry.kind);
    return <Widget>[
      StoreBadge(label: kind.label, icon: kind.icon),
      if (entry.version.trim().isNotEmpty)
        StoreBadge(label: 'v${entry.version}'),
      StoreBadge(
        label: storeScopeLabel(entry.scope),
        icon: storeScopeIcon(entry.scope),
      ),
      if (entry.isCustomized)
        const StoreBadge(label: 'Customized', icon: Icons.edit_outlined),
      if (hasUpdate)
        StoreBadge(
          label: 'New version available',
          icon: Icons.arrow_upward_rounded,
          color: colorScheme.primaryContainer,
          foreground: colorScheme.onPrimaryContainer,
        ),
    ];
  }

  List<StoreStat> _installedStats(
    core_proxy.ExtensionCatalogEntry entry,
    bool enabled,
  ) {
    final kind = StoreKind.of(entry.kind);
    return <StoreStat>[
      StoreStat(label: 'Type', value: kind.label, icon: kind.icon),
      StoreStat(label: 'Status', value: _statusLabel(entry, enabled)),
      if (entry.version.trim().isNotEmpty)
        StoreStat(label: 'Version', value: entry.version),
      if (entry.kind == 'toolpkg')
        StoreStat(label: 'Subpackages', value: '${entry.subpackageCount}'),
      if (entry.kind == 'toolpkg' && entry.uiModuleCount > 0)
        StoreStat(label: 'UI', value: '${entry.uiModuleCount}'),
      if (entry.kind == 'script' || entry.kind == 'mcp')
        StoreStat(label: 'Tools', value: '${entry.toolCount}'),
      StoreStat(
        label: 'Location',
        value: storeScopeLabel(entry.scope),
        icon: storeScopeIcon(entry.scope),
      ),
    ];
  }

  String _statusLabel(core_proxy.ExtensionCatalogEntry entry, bool enabled) {
    if (entry.kind == 'skill') {
      return enabled ? 'Visible to AI' : 'Not visible to AI';
    }
    if (entry.kind == 'mcp') {
      if (entry.runtimeState.startsWith('error:')) {
        return 'Error';
      }
      return switch (entry.runtimeState) {
        'running' => 'Running',
        'stopped' => enabled ? 'Not running' : 'Disabled',
        _ => entry.runtimeState,
      };
    }
    if (entry.runtimeState == 'error') {
      return entry.kind == 'a2a' ? 'Configuration error' : 'Dependency error';
    }
    return enabled ? 'Enabled' : 'Disabled';
  }

  // ------------------------------------------------------------ availability

  /// Which devices can use the extension, and the switch that changes it.
  Widget _availability(core_proxy.ExtensionCatalogEntry entry, bool busy) {
    final theme = Theme.of(context);
    final current = _space.currentDevice;
    final devices = _space.devices;
    final reach = entry.scope == 'space'
        ? devices
        : <core_proxy.RuntimeDeviceSpaceDevice>[?current];
    final here = current == null ? 'This device' : '"${current.deviceName}"';
    final description = switch (entry.scope) {
      'space' =>
        devices.length > 1
            ? 'Synced to ${devices.length} devices in the device space, with the enabled state and configuration synced together; conversations on every device can use it.'
            : 'Already shared to the device space; devices that join later will sync it and its configuration.',
      'device' => 'Only on $here; only conversations running here can use it.',
      'localOnly' =>
        'An MCP started by a local command can only run on $here and cannot be shared.',
      _ => throw StateError('Unknown extension scope: ${entry.scope}'),
    };
    final movable = entry.scope == 'device' || entry.scope == 'space';
    final target = entry.scope == 'space' ? 'device' : 'space';
    final name = '"${entry.displayName}"';
    final message = target == 'space'
        ? (devices.length > 1
              ? 'After sharing, $name will sync to ${devices.length} devices in the device space, and the enabled state and the secrets in its configuration will sync together.'
              : 'After sharing, devices that join the device space later will sync $name, and the secrets in its configuration will sync together.')
        : 'After moving it back to this device, other devices in the device space will remove $name and its configuration.';
    Widget summary(VoidCallback? requestConfirm) => Padding(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              if (reach.isNotEmpty) ...<Widget>[
                DeviceSphereStack(
                  devices: reach,
                  currentDeviceId: _space.currentDeviceId,
                  diameter: 28,
                ),
                const SizedBox(width: 12),
              ],
              Expanded(
                child: Text(
                  description,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurfaceVariant,
                    height: 1.45,
                  ),
                ),
              ),
            ],
          ),
          if (requestConfirm != null) ...<Widget>[
            const SizedBox(height: 12),
            // English scope labels outgrow a phone card; shrink to fit
            // so both choices stay visible and tappable.
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: SettingsSegmentedSelector<String>(
                value: entry.scope,
                onChanged: (scope) {
                  if (scope != entry.scope && !busy) {
                    requestConfirm();
                  }
                },
                segments: <ButtonSegment<String>>[
                  ButtonSegment<String>(
                    value: 'device',
                    icon: Icon(storeScopeIcon('device'), size: 16),
                    label: Text(storeScopeLabel('device')),
                  ),
                  ButtonSegment<String>(
                    value: 'space',
                    icon: Icon(storeScopeIcon('space'), size: 16),
                    label: Text(storeScopeLabel('space')),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
    return StoreDetailSection(
      title: 'Available locations',
      child: StoreGroupedList(
        children: <Widget>[
          if (movable)
            StoreInlineConfirm(
              message: message,
              confirmLabel: target == 'space'
                  ? 'Share to device space'
                  : 'Move back to this device',
              onConfirm: () => _run(() => _controller.moveScope(entry, target)),
              trigger: (context, requestConfirm) => summary(requestConfirm),
            )
          else
            summary(null),
        ],
      ),
    );
  }

  // ------------------------------------------------------------ kind details

  List<Widget> _kindSections(
    core_proxy.ExtensionCatalogEntry entry,
    bool enabled,
  ) {
    final details = _details;
    if (details == null) {
      final error = _detailsError;
      if (error != null) {
        return <Widget>[
          Padding(
            padding: const EdgeInsets.only(top: 24),
            child: StoreNoticeCard(
              icon: Icons.error_outline_rounded,
              tone: StoreNoticeTone.error,
              title: 'Failed to load details',
              message: '$error',
              action: TextButton(
                onPressed: _loadDetails,
                child: const Text('Retry'),
              ),
            ),
          ),
        ];
      }
      return const <Widget>[_DetailsSkeleton()];
    }
    return switch (details) {
      _ToolPkgDetails toolPkg => _toolPkgSections(enabled, toolPkg),
      _ScriptDetails script => _scriptSections(script),
      _SkillDetails skill => _skillSections(skill),
      _McpDetails mcp => _mcpSections(entry, enabled, mcp),
      _A2ADetails a2a => _a2aSections(enabled, a2a),
    };
  }

  List<Widget> _a2aSections(bool enabled, _A2ADetails data) {
    final card = data.config['card'] as Map<String, dynamic>?;
    final skills = card?['skills'] as List<dynamic>? ?? const [];
    return <Widget>[
      StoreDetailSection(
        title: 'Connection',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            StoreInfoTable(
              items: <StoreInfoItem>[
                StoreInfoItem('Service URL', '${data.config['url'] ?? ''}'),
                StoreInfoItem('Package name', 'a2a.${widget.id}'),
                StoreInfoItem(
                  'Agent Card',
                  card == null ? 'Not read yet; fetched on first call' : 'Read',
                ),
              ],
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: <Widget>[
                OutlinedButton.icon(
                  onPressed: () => _editA2A(data),
                  icon: const Icon(Icons.edit_outlined),
                  label: const Text('Edit configuration'),
                ),
                OutlinedButton.icon(
                  onPressed: () => _refreshA2A(data),
                  icon: const Icon(Icons.refresh_rounded),
                  label: const Text('Refresh Agent Card'),
                ),
                FilledButton.icon(
                  onPressed: enabled
                      ? () => showDialog<void>(
                          context: context,
                          builder: (context) =>
                              A2ATaskDialog(clients: _clients, id: widget.id),
                        )
                      : null,
                  icon: const Icon(Icons.play_arrow_rounded),
                  label: const Text('Test task'),
                ),
              ],
            ),
          ],
        ),
      ),
      StoreDetailSection(
        title: 'Capabilities',
        count: skills.length,
        child: skills.isEmpty
            ? const _EmptyLine(
                text: 'The Agent Card does not provide capability details yet.',
              )
            : StoreGroupedList(
                children: <Widget>[
                  for (final skill in skills)
                    StoreListRow(
                      leading: const StoreRowGlyph(icon: Icons.hub_outlined),
                      title: '${skill['name'] ?? skill['id'] ?? ''}',
                      subtitle: '${skill['description'] ?? ''}',
                    ),
                ],
              ),
      ),
      const StoreDetailSection(
        title: 'Package tools',
        child: Text(
          'send_message · Send tasks and follow-up messages\nget_task · Check task status and results\ncancel_task · Request task cancellation',
        ),
      ),
    ];
  }

  Future<void> _editA2A(_A2ADetails data) async {
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => A2AImportDialog(
        clients: _clients,
        id: widget.id,
        configJson: jsonEncode(data.config),
      ),
    );
    if (saved == true) {
      await _controller.refresh();
      await _loadDetails();
    }
  }

  Future<void> _refreshA2A(_A2ADetails data) => _run(() async {
    final text = await _clients.application.discoverA2AAgent(
      configJson: jsonEncode(data.config),
    );
    await _clients.application.importA2AConfig(
      configJson: jsonEncode({
        'a2aAgents': {widget.id: jsonDecode(text)},
      }),
    );
    await _controller.refresh();
    await _loadDetails();
  });

  // ------------------------------------------------------------------ toolpkg

  /// Builds plugin details and localized dependency diagnostics.
  List<Widget> _toolPkgSections(bool enabled, _ToolPkgDetails data) {
    final l10n = AppLocalizations.of(context)!;
    final runtime = data.runtime;
    final details = data.details;
    final graph = ToolPkgDependencyGraph(
      root: runtime,
      runtimes: data.runtimes,
      installed: _controller.snapshot?.installed ?? const [],
    );
    return <Widget>[
      if (runtime.dependencyIssues.isNotEmpty)
        StoreDetailSection(
          title: l10n.extensionDependencyIssues,
          count: runtime.dependencyIssues.length,
          child: Column(
            children: <Widget>[
              for (final issue in runtime.dependencyIssues)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: _dependencyIssueCard(context, issue, data.runtimes),
                ),
            ],
          ),
        ),
      if (details != null && details.toolboxUiModules.isNotEmpty)
        StoreDetailSection(
          title: 'UI',
          count: details.toolboxUiModules.length,
          child: StoreGroupedList(
            children: <Widget>[
              for (final module in details.toolboxUiModules)
                StoreListRow(
                  leading: const StoreRowGlyph(
                    icon: Icons.dashboard_customize_outlined,
                  ),
                  title: module.title,
                  subtitle: module.description.trim().isNotEmpty
                      ? module.description
                      : '${module.uiModuleId} · ${module.runtime}',
                  trailing: StoreGetButton(
                    label: 'Open',
                    onPressed: enabled
                        ? () => _openUi(runtime, module.routeId)
                        : null,
                  ),
                ),
            ],
          ),
        ),
      if (details != null)
        StoreDetailSection(
          title: 'Subpackages',
          count: details.subpackages.length,
          child: details.subpackages.isEmpty
              ? const _EmptyLine(text: 'This plugin has no subpackages.')
              : StoreGroupedList(
                  children: <Widget>[
                    for (final subpackage in details.subpackages)
                      StoreListRow(
                        leading: const StoreRowGlyph(
                          icon: Icons.inventory_2_outlined,
                        ),
                        title: subpackage.displayName,
                        subtitle: subpackage.description.trim().isNotEmpty
                            ? subpackage.description
                            : '${subpackage.packageName} · ${subpackage.toolCount} tools',
                        trailing: _subpackageSwitch(subpackage, enabled),
                      ),
                  ],
                ),
        ),
      if (graph.nodes.isNotEmpty)
        ToolPkgDependencyTree(
          clients: _clients,
          rootId: runtime.packageName,
          nodes: graph.nodes.toList(),
        ),
      if (details != null && details.workspaceTemplates.isNotEmpty)
        StoreDetailSection(
          title: 'Workspace templates',
          count: details.workspaceTemplates.length,
          child: StoreGroupedList(
            children: <Widget>[
              for (final template in details.workspaceTemplates)
                StoreListRow(
                  leading: const StoreRowGlyph(
                    icon: Icons.folder_copy_outlined,
                  ),
                  title: template.displayName,
                  subtitle: template.description,
                  trailing: StoreBadge(label: template.projectType),
                ),
            ],
          ),
        ),
      if (runtime.desktopWidgets.isNotEmpty)
        StoreDetailSection(
          title: 'Desktop widgets',
          count: runtime.desktopWidgets.length,
          child: StoreGroupedList(
            children: <Widget>[
              StoreListRow(
                leading: const StoreRowGlyph(icon: Icons.widgets_outlined),
                title: 'Manage desktop widgets',
                subtitle: enabled
                    ? 'View and add widgets provided by this plugin'
                    : 'Available after enabling the plugin',
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: enabled ? () => _openDesktopWidgets(runtime) : null,
              ),
            ],
          ),
        ),
      StoreDetailSection(
        title: 'Contents',
        child: Wrap(
          spacing: 8,
          runSpacing: 8,
          children: <Widget>[
            _ContentCount(label: 'Resources', count: runtime.resources.length),
            _ContentCount(label: 'UI modules', count: runtime.uiModules.length),
            _ContentCount(
              label: 'Navigation entries',
              count: runtime.navigationEntries.length,
            ),
            _ContentCount(
              label: 'Desktop widgets',
              count: runtime.desktopWidgets.length,
            ),
            _ContentCount(
              label: 'Workspace templates',
              count: runtime.workspaceTemplates.length,
            ),
            _ContentCount(
              label: 'AI providers',
              count: runtime.aiProviders.length,
            ),
          ],
        ),
      ),
    ];
  }

  Widget _subpackageSwitch(
    core_proxy.ToolPkgSubpackageInfo subpackage,
    bool containerEnabled,
  ) {
    if (_togglingSubpackages.contains(subpackage.packageName)) {
      return const SizedBox.square(
        dimension: 22,
        child: CircularProgressIndicator(strokeWidth: 2),
      );
    }
    return Switch(
      value: subpackage.enabled,
      materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
      onChanged: containerEnabled
          ? (value) => _setSubpackageEnabled(subpackage, value)
          : null,
    );
  }

  Future<void> _setSubpackageEnabled(
    core_proxy.ToolPkgSubpackageInfo subpackage,
    bool enabled,
  ) async {
    setState(() => _togglingSubpackages.add(subpackage.packageName));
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
      await _loadDetails();
    } catch (error, stackTrace) {
      debugPrint('Failed to toggle ToolPkg subpackage: $error\n$stackTrace');
      _showError(error);
    } finally {
      if (mounted) {
        setState(() => _togglingSubpackages.remove(subpackage.packageName));
      }
    }
  }

  /// Opens the only standalone route directly or asks the user to select one.
  Future<void> _chooseUi(
    core_proxy.ToolPkgContainerRuntime runtime,
    List<core_proxy.ToolPkgUiRouteRuntime> routes,
  ) async {
    if (routes.length == 1) {
      _openUi(runtime, routes.single.routeId);
      return;
    }
    final selected = await showDialog<String>(
      context: context,
      builder: (context) => SimpleDialog(
        title: const Text('Choose a UI to open'),
        children: [
          for (final route in routes)
            SimpleDialogOption(
              onPressed: () => Navigator.of(context).pop(route.routeId),
              child: Text(
                localizedText(route.title).trim().isEmpty
                    ? route.id
                    : localizedText(route.title),
              ),
            ),
        ],
      ),
    );
    if (!mounted || selected == null) return;
    _openUi(runtime, selected);
  }

  /// Launches the exact route selected by the detail page.
  void _openUi(core_proxy.ToolPkgContainerRuntime runtime, String routeId) {
    // Use the same back stack as the sidebar so a plugin can navigate to
    // another shell page without a Flutter overlay covering the destination.
    if (AppRouteDiscoveryGateway.contains(routeId)) {
      AppRouterGateway.navigate(
        routeId: routeId,
        source: RouteEntrySource.script,
      );
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (context) => ToolPkgUiLauncherScreen(
          clients: _clients,
          plugin: runtime,
          initialRouteId: routeId,
          dismissOnExternalNavigation: true,
        ),
      ),
    );
  }

  void _openDesktopWidgets(core_proxy.ToolPkgContainerRuntime runtime) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (context) =>
            ToolPkgDesktopWidgetsScreen(clients: _clients, plugin: runtime),
      ),
    );
  }

  // ------------------------------------------------------------------- script

  List<Widget> _scriptSections(_ScriptDetails data) {
    final package = data.package;
    final colorScheme = Theme.of(context).colorScheme;
    return <Widget>[
      StoreDetailSection(
        title: 'Tools',
        count: package.tools.length,
        child: package.tools.isEmpty
            ? const _EmptyLine(text: 'This package has no tools.')
            : StoreGroupedList(
                children: <Widget>[
                  for (final tool in package.tools)
                    StoreListRow(
                      leading: const StoreRowGlyph(icon: Icons.build_outlined),
                      title: _toolTitle(tool),
                      subtitle: localizedText(tool.description),
                      footer: Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: <Widget>[
                          StoreBadge(label: tool.name, icon: Icons.tag_rounded),
                          for (final parameter in tool.parameters)
                            StoreBadge(
                              label:
                                  '${parameter.name}${parameter.requiredValue ? ' *' : ''}',
                            ),
                        ],
                      ),
                      trailing: StoreGetButton(
                        label: 'Run',
                        icon: Icons.play_arrow_rounded,
                        onPressed: () => _runPackageTool(package, tool),
                      ),
                    ),
                ],
              ),
      ),
      if (package.env.isNotEmpty)
        StoreDetailSection(
          title: 'Environment variables',
          count: package.env.length,
          child: StoreGroupedList(
            children: <Widget>[
              for (final env in package.env)
                StoreListRow(
                  leading: const StoreRowGlyph(icon: Icons.key_outlined),
                  title: env.name,
                  monospaceTitle: true,
                  subtitle: localizedText(env.description),
                  trailing: env.requiredValue
                      ? StoreBadge(
                          label: 'Required',
                          color: colorScheme.errorContainer,
                          foreground: colorScheme.onErrorContainer,
                        )
                      : null,
                ),
            ],
          ),
        ),
      if (package.states.isNotEmpty)
        StoreDetailSection(
          title: 'Status',
          count: package.states.length,
          child: StoreGroupedList(
            children: <Widget>[
              for (final state in package.states)
                StoreListRow(
                  leading: const StoreRowGlyph(icon: Icons.rule_outlined),
                  title: state.id,
                  subtitle: <String>[
                    'Condition: ${state.condition}',
                    '${state.tools.length} tools',
                    if (state.excludeTools.isNotEmpty)
                      'Excluding ${state.excludeTools.length}',
                    if (state.inheritTools) 'Inherit tools',
                  ].join(' · '),
                ),
            ],
          ),
        ),
    ];
  }

  String _toolTitle(core_proxy.PackageTool tool) {
    final display = tool.display;
    if (display != null) {
      final label = localizedText(display.label).trim();
      if (label.isNotEmpty) {
        return label;
      }
    }
    return tool.name;
  }

  void _runPackageTool(
    core_proxy.ToolPackage package,
    core_proxy.PackageTool tool,
  ) {
    showDialog<void>(
      context: context,
      builder: (context) => PackageToolRunDialog(
        packageName: package.name,
        tool: tool,
        clients: _clients,
      ),
    );
  }

  // -------------------------------------------------------------------- skill

  List<Widget> _skillSections(_SkillDetails data) {
    final content = data.content;
    return <Widget>[
      StoreDetailSection(
        title: 'SKILL.md',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            if (content == null || content.trim().isEmpty)
              const _EmptyLine(text: 'Cannot read the skill content.')
            else
              _CollapsibleCode(text: content),
            const SizedBox(height: 12),
            Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton.icon(
                onPressed: content == null
                    ? null
                    : () => unawaited(_editSkillContent(content)),
                icon: const Icon(Icons.edit_note_outlined, size: 18),
                label: const Text('Edit SKILL.md'),
              ),
            ),
          ],
        ),
      ),
    ];
  }

  Future<void> _editSkillContent(String content) async {
    final repository = _clients.application.skillRepository();
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => SkillMarkdownEditorDialog(
        skillId: widget.id,
        initialContent: content,
        onSave: (next) =>
            repository.writeSkillContent(skillName: widget.id, content: next),
      ),
    );
    if (saved == true) {
      await _controller.refresh();
      await _loadDetails();
    }
  }

  // ---------------------------------------------------------------------- mcp

  List<Widget> _mcpSections(
    core_proxy.ExtensionCatalogEntry entry,
    bool enabled,
    _McpDetails data,
  ) {
    final theme = Theme.of(context);
    final server = data.server;
    final tools =
        data.status?.cachedTools ?? const <core_proxy.CachedToolInfo>[];
    final running = entry.runtimeState == 'running';
    final success = theme.brightness == Brightness.dark
        ? const Color(0xFF7BD88F)
        : const Color(0xFF2E7D4F);
    final configItems = server == null
        ? const <StoreInfoItem>[]
        : _mcpConfigItems(server);
    return <Widget>[
      StoreDetailSection(
        title: 'Run',
        child: StoreGroupedList(
          children: <Widget>[
            StoreListRow(
              leading: StoreRowGlyph(
                icon: running
                    ? Icons.play_circle_outline_rounded
                    : Icons.pause_circle_outline_rounded,
                color: running ? success : null,
              ),
              title: running
                  ? 'Running'
                  : (enabled ? 'Not running' : 'Disabled'),
              subtitle: entry.scope == 'localOnly'
                  ? 'Started by a local command, it only runs on this device.'
                  : 'Connects to a remote service.',
              trailing: _mcpBusy
                  ? const SizedBox.square(
                      dimension: 22,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Wrap(
                      spacing: 4,
                      children: <Widget>[
                        TextButton.icon(
                          style: SettingsControlStyles.sectionTextButton(),
                          onPressed: !enabled || server == null
                              ? null
                              : () => _runMcpLifecycle(
                                  () => running
                                      ? restartMcpServer(
                                          clients: _clients,
                                          serverId: entry.id,
                                        )
                                      : startMcpServer(
                                          clients: _clients,
                                          serverId: entry.id,
                                        ),
                                ),
                          icon: Icon(
                            running
                                ? Icons.restart_alt_rounded
                                : Icons.play_arrow_rounded,
                            size: 18,
                          ),
                          label: Text(running ? 'Restart' : 'Start'),
                        ),
                        if (running)
                          TextButton.icon(
                            style: SettingsControlStyles.sectionTextButton(),
                            onPressed: () => _runMcpLifecycle(
                              () => killMcpServer(
                                clients: _clients,
                                serverId: entry.id,
                              ),
                            ),
                            icon: const Icon(Icons.stop_rounded, size: 18),
                            label: const Text('Stop'),
                          ),
                      ],
                    ),
            ),
          ],
        ),
      ),
      StoreDetailSection(
        title: 'Configuration',
        trailing: TextButton.icon(
          style: SettingsControlStyles.sectionTextButton(),
          onPressed: server == null || _mcpBusy
              ? null
              : () => _editMcpConfig(server),
          icon: const Icon(Icons.edit_outlined, size: 18),
          label: const Text('Edit'),
        ),
        child: configItems.every((item) => item.value.trim().isEmpty)
            ? const _EmptyLine(text: 'No configuration to display.')
            : StoreInfoTable(items: configItems),
      ),
      StoreDetailSection(
        title: 'Tools',
        count: tools.length,
        child: tools.isEmpty
            ? const _EmptyLine(
                text:
                    'No cached tools yet; they will be fetched automatically after the service starts.',
              )
            : StoreGroupedList(
                children: <Widget>[
                  for (final tool in tools)
                    StoreListRow(
                      leading: const StoreRowGlyph(icon: Icons.build_outlined),
                      title: tool.name,
                      subtitle: tool.description,
                      footer: _mcpParameterBadges(tool),
                      trailing: StoreGetButton(
                        label: 'Run',
                        icon: Icons.play_arrow_rounded,
                        onPressed: () => _runMcpTool(entry.id, tool),
                      ),
                    ),
                ],
              ),
      ),
    ];
  }

  Widget? _mcpParameterBadges(core_proxy.CachedToolInfo tool) {
    final names = mcpToolParameterNames(tool.inputSchema);
    if (names.isEmpty) {
      return null;
    }
    return Wrap(
      spacing: 6,
      runSpacing: 6,
      children: <Widget>[for (final name in names) StoreBadge(label: name)],
    );
  }

  List<StoreInfoItem> _mcpConfigItems(core_proxy.ServerConfig server) {
    return <StoreInfoItem>[
      StoreInfoItem('URL', server.url ?? ''),
      StoreInfoItem('Transport', server.type ?? ''),
      StoreInfoItem(
        'Command',
        server.command.trim().isEmpty
            ? ''
            : <String>[server.command, ...server.args].join(' '),
      ),
      StoreInfoItem('Environment variables', server.env.keys.join(', ')),
      StoreInfoItem('Headers', server.headers.keys.join(', ')),
      StoreInfoItem('Auto-approve', server.autoApprove.join(', ')),
    ];
  }

  Widget _mcpDescriptionActions(
    core_proxy.ExtensionCatalogEntry entry,
    _McpDetails details,
  ) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        IconButton(
          tooltip: 'Edit description',
          onPressed: _mcpBusy ? null : () => _editMcpMetadata(entry, details),
          icon: const Icon(Icons.edit_note_outlined),
        ),
        IconButton(
          tooltip: 'Have AI regenerate the description',
          onPressed: _mcpBusy
              ? null
              : () => _regenerateMcpDescription(entry, details),
          icon: _describing
              ? const SizedBox.square(
                  dimension: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.auto_fix_high_outlined),
        ),
      ],
    );
  }

  /// Metadata to edit; servers without saved metadata start from the catalog entry.
  core_proxy.PluginMetadata _mcpMetadata(
    core_proxy.ExtensionCatalogEntry entry,
    _McpDetails details,
  ) {
    final metadata = details.metadata;
    if (metadata != null) {
      return metadata;
    }
    return core_proxy.PluginMetadata(
      name: entry.displayName,
      description: entry.description,
      author: entry.authors.join(', '),
      version: entry.version,
    );
  }

  Future<void> _afterMcpChange() async {
    await _controller.refresh();
    await _loadDetails();
  }

  /// Keeps lifecycle failures visible in the detail page after the toast closes.
  Future<void> _runMcpLifecycle(Future<String> Function() action) async {
    setState(() => _mcpBusy = true);
    try {
      await action();
      if (mounted) {
        setState(() => _mcpLifecycleError = null);
      }
      await _afterMcpChange();
    } catch (error, stackTrace) {
      debugPrint('Failed to update MCP lifecycle: $error\n$stackTrace');
      if (mounted) {
        setState(() => _mcpLifecycleError = error.toString());
      }
      _showError(error);
    } finally {
      if (mounted) {
        setState(() => _mcpBusy = false);
      }
    }
  }

  Future<void> _regenerateMcpDescription(
    core_proxy.ExtensionCatalogEntry entry,
    _McpDetails details,
  ) async {
    setState(() {
      _mcpBusy = true;
      _describing = true;
    });
    try {
      final metadata = _mcpMetadata(entry, details);
      final generated = await _clients.application
          .mcpRepository()
          .generatePluginDescription(
            pluginId: entry.id,
            pluginName: metadata.name,
          );
      await _clients.permissionsMcpRuntimeMcpLocalServer
          .addOrUpdatePluginMetadata(
            pluginId: entry.id,
            metadata: core_proxy.PluginMetadata(
              name: metadata.name,
              description: generated,
              author: metadata.author,
              version: metadata.version,
            ),
          );
      await _afterMcpChange();
    } catch (error, stackTrace) {
      debugPrint('Failed to regenerate MCP description: $error\n$stackTrace');
      _showError(error);
    } finally {
      if (mounted) {
        setState(() {
          _mcpBusy = false;
          _describing = false;
        });
      }
    }
  }

  void _editMcpMetadata(
    core_proxy.ExtensionCatalogEntry entry,
    _McpDetails details,
  ) {
    showDialog<void>(
      context: context,
      builder: (context) => MCPMetadataEditDialog(
        serverId: entry.id,
        metadata: _mcpMetadata(entry, details),
        clients: _clients,
        onSaved: _afterMcpChange,
      ),
    );
  }

  void _editMcpConfig(core_proxy.ServerConfig server) {
    showDialog<void>(
      context: context,
      builder: (context) => MCPConfigEditDialog(
        serverId: widget.id,
        server: server,
        clients: _clients,
        onSaved: _afterMcpChange,
      ),
    );
  }

  void _runMcpTool(String serverId, core_proxy.CachedToolInfo tool) {
    showDialog<void>(
      context: context,
      builder: (context) =>
          MCPToolRunDialog(serverId: serverId, tool: tool, clients: _clients),
    );
  }

  // ----------------------------------------------------------- info & manage

  List<StoreInfoItem> _infoItems(core_proxy.ExtensionCatalogEntry entry) {
    final details = _details;
    final marketEntryId = entry.marketEntryId;
    return <StoreInfoItem>[
      StoreInfoItem('ID', entry.id),
      StoreInfoItem('Type', StoreKind.of(entry.kind).label),
      StoreInfoItem('Version', entry.version),
      StoreInfoItem('Author', entry.authors.join(', ')),
      StoreInfoItem(
        'Source',
        entry.isCustomized
            ? '${storeSourceLabel(entry.source)} (customized)'
            : storeSourceLabel(entry.source),
      ),
      StoreInfoItem('Category', entry.category),
      if (details is _ToolPkgDetails) ...<StoreInfoItem>[
        StoreInfoItem('API version', details.runtime.apiVersion),
        StoreInfoItem('Entry point', details.runtime.mainEntry),
        StoreInfoItem('Path', details.runtime.sourcePath),
        StoreInfoItem('License', details.runtime.license ?? ''),
      ],
      if (details is _ScriptDetails) ...<StoreInfoItem>[
        StoreInfoItem('API version', details.package.apiVersion),
        StoreInfoItem(
          'Default state',
          details.package.enabledByDefault
              ? 'Enabled by default'
              : 'Disabled by default',
        ),
      ],
      if (marketEntryId != null) StoreInfoItem('Market entry', marketEntryId),
    ];
  }

  Widget _manageCard(core_proxy.ExtensionCatalogEntry entry, bool busy) {
    final colorScheme = Theme.of(context).colorScheme;
    final customized = entry.isCustomized;
    final removable = entry.source != 'builtin' || customized;
    if (!removable) {
      return const _EmptyLine(
        text:
            'Built-in extensions cannot be removed, but you can disable them.',
      );
    }
    final name = '"${entry.displayName}"';
    final message = customized
        ? 'Uninstall the customized version of $name and restore the built-in version. Data and configuration will be kept.'
        : entry.scope == 'space'
        ? '$name will be removed from all devices in the device space, along with its files and configuration. This cannot be undone.'
        : 'Delete $name and its files. You will need to reinstall it to use it again. This cannot be undone.';
    return StoreGroupedList(
      children: <Widget>[
        StoreInlineConfirm(
          message: message,
          confirmLabel: customized ? 'Uninstall customized version' : 'Remove',
          destructive: true,
          onConfirm: () => _remove(entry),
          trigger: (context, requestConfirm) => StoreListRow(
            leading: StoreRowGlyph(
              icon: customized
                  ? Icons.restore_rounded
                  : Icons.delete_outline_rounded,
              color: colorScheme.error,
            ),
            title: customized
                ? 'Uninstall customized version'
                : 'Remove extension',
            subtitle: customized
                ? 'Restore the built-in version'
                : 'Delete this extension and its files',
            trailing: TextButton(
              onPressed: busy ? null : requestConfirm,
              style: SettingsControlStyles.sectionTextButton().copyWith(
                foregroundColor: WidgetStatePropertyAll<Color>(
                  colorScheme.error,
                ),
              ),
              child: Text(customized ? 'Uninstall' : 'Remove'),
            ),
          ),
        ),
      ],
    );
  }

  Future<void> _remove(core_proxy.ExtensionCatalogEntry entry) async {
    final removed = await _run(() => _controller.remove(entry));
    if (removed && !entry.isCustomized && mounted) {
      // The extension is gone; return to where the user came from.
      unawaited(Navigator.of(context).maybePop());
    }
  }

  Widget _overflowMenu(core_proxy.ExtensionCatalogEntry entry) {
    return PopupMenuButton<String>(
      tooltip: 'More',
      icon: const Icon(Icons.more_vert_rounded),
      onSelected: (value) {
        switch (value) {
          case 'copy-id':
            unawaited(Clipboard.setData(ClipboardData(text: entry.id)));
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(
                content: Text('ID copied'),
                behavior: SnackBarBehavior.floating,
              ),
            );
          case 'reload':
            unawaited(_loadDetails());
        }
      },
      itemBuilder: (context) => const <PopupMenuEntry<String>>[
        PopupMenuItem<String>(
          value: 'copy-id',
          child: ListTile(
            leading: Icon(Icons.copy_rounded),
            title: Text('Copy ID'),
          ),
        ),
        PopupMenuItem<String>(
          value: 'reload',
          child: ListTile(
            leading: Icon(Icons.refresh_rounded),
            title: Text('Reload details'),
          ),
        ),
      ],
    );
  }

  // ---------------------------------------------------------------- candidate

  Widget _buildCandidate(
    BuildContext context,
    core_proxy.ExtensionCatalogCandidate candidate,
  ) {
    final kind = StoreKind.of(candidate.kind);
    final busy = _controller.isBusy(
      ExtensionCatalogController.candidateKey(candidate),
    );
    final requiredScope = candidate.requiredScope;
    final scope = requiredScope ?? _installScope;
    final wide = MediaQuery.sizeOf(context).width >= 600;
    return StoreDetailScaffold(
      header: StoreDetailHeader(
        icon: ExtensionAvatar(
          seed: '${candidate.kind}:${candidate.id}',
          label: candidate.displayName,
          size: wide ? 88 : 72,
          busy: busy,
        ),
        title: candidate.displayName,
        subtitle: <String>[
          if (candidate.authors.isNotEmpty) candidate.authors.join(', '),
          'Operit 3 official',
        ].join(' · '),
        clients: _clients,
        badges: <Widget>[
          StoreBadge(label: kind.label, icon: kind.icon),
          if (candidate.version.trim().isNotEmpty)
            StoreBadge(label: 'v${candidate.version}'),
          const StoreBadge(
            label: 'No internet needed',
            icon: Icons.offline_bolt_outlined,
          ),
        ],
        actions: <Widget>[
          StoreGetButton(
            label: 'Install',
            icon: Icons.download_rounded,
            prominent: true,
            large: true,
            busy: busy,
            onPressed: () =>
                _run(() => _controller.installCandidate(candidate, scope)),
          ),
          if (requiredScope == null)
            SettingsSegmentedSelector<String>(
              value: _installScope,
              onChanged: (value) {
                if (!busy) {
                  setState(() => _installScope = value);
                }
              },
              segments: <ButtonSegment<String>>[
                for (final option in const <String>['device', 'space'])
                  ButtonSegment<String>(
                    value: option,
                    icon: Icon(storeScopeIcon(option), size: 16),
                    label: Text(storeScopeLabel(option)),
                  ),
              ],
            )
          else
            StoreBadge(
              label:
                  'Can only be installed on ${storeScopeLabel(requiredScope)}',
              icon: storeScopeIcon(requiredScope),
            ),
        ],
      ),
      children: <Widget>[
        StoreStatsStrip(
          stats: <StoreStat>[
            StoreStat(label: 'Type', value: kind.label, icon: kind.icon),
            if (candidate.version.trim().isNotEmpty)
              StoreStat(label: 'Version', value: candidate.version),
            if (candidate.subpackageCount > 0)
              StoreStat(
                label: 'Subpackages',
                value: '${candidate.subpackageCount}',
              ),
            if (candidate.kind == 'script' && candidate.toolCount > 0)
              StoreStat(label: 'Tools', value: '${candidate.toolCount}'),
            StoreStat(
              label: 'Install to',
              value: storeScopeLabel(scope),
              icon: storeScopeIcon(scope),
            ),
          ],
        ),
        if (candidate.description.trim().isNotEmpty)
          StoreDetailSection(
            title: 'Description',
            child: StoreExpandableText(
              text: candidate.description,
              clients: _clients,
            ),
          ),
        StoreDetailSection(
          title: 'Install location',
          child: StoreGroupedList(
            children: <Widget>[
              StoreListRow(
                leading: StoreRowGlyph(icon: storeScopeIcon(scope)),
                title: storeScopeLabel(scope),
                subtitle: scope == 'space'
                    ? 'Syncs to all devices in the device space, with the enabled state and configuration synced together and the secrets in the configuration shared; conversations on every device can use it.'
                    : 'Installed only on this device; only conversations running here can use it. After installation, you can share it from the extension details.',
              ),
            ],
          ),
        ),
        StoreDetailSection(
          title: 'Info',
          child: StoreInfoTable(
            items: <StoreInfoItem>[
              StoreInfoItem('ID', candidate.id),
              StoreInfoItem('Type', kind.label),
              StoreInfoItem('Version', candidate.version),
              StoreInfoItem('Author', candidate.authors.join(', ')),
              StoreInfoItem('Category', candidate.category),
              const StoreInfoItem('Source', 'Operit official offline package'),
            ],
          ),
        ),
      ],
    );
  }

  // ------------------------------------------------------------------ helpers

  /// Runs an action and reports a failure in a SnackBar; returns success.
  Future<bool> _run(Future<void> Function() action) async {
    try {
      await action();
      return true;
    } catch (error, stackTrace) {
      debugPrint('Extension action failed: $error\n$stackTrace');
      _showError(error);
      return false;
    }
  }

  void _showError(Object error) {
    if (!mounted) {
      return;
    }
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('$error'), behavior: SnackBarBehavior.floating),
    );
  }
}

/// Presents dependency issues using the installed plugin's localized name.
Widget _dependencyIssueCard(
  BuildContext context,
  core_proxy.ToolPkgDependencyIssue issue,
  List<core_proxy.ToolPkgContainerRuntime> runtimes,
) {
  final l10n = AppLocalizations.of(context)!;
  // Missing dependencies have no installed manifest from which to read a name.
  final name = issue.code == 'missing'
      ? issue.id
      : localizedText(
          runtimes
              .singleWhere((runtime) => runtime.packageName == issue.id)
              .displayName,
          languageCode: Localizations.localeOf(context).languageCode,
        );
  return StoreNoticeCard(
    icon: Icons.link_off_rounded,
    tone: StoreNoticeTone.error,
    title: l10n.extensionDependencyIssueTitle(
      name,
      _dependencyIssueStatus(issue, l10n),
    ),
    message: _dependencyIssueDescription(issue, name, l10n),
  );
}

/// Describes why a prerequisite prevents automatic loading.
String _dependencyIssueStatus(
  core_proxy.ToolPkgDependencyIssue issue,
  AppLocalizations l10n,
) {
  return switch (issue.code) {
    'missing' => l10n.extensionDependencyMissing,
    'disabled' => l10n.extensionDependencyDisabled,
    'version_incompatible' => l10n.extensionDependencyIncompatible,
    'unresolved' => l10n.extensionDependencyUnresolved,
    'suspended' => l10n.extensionDependencySuspended,
    'suspended_by' => l10n.extensionDependencySuspendedBy,
    _ => throw StateError(
      'Unsupported ToolPkg dependency issue code: ${issue.code}',
    ),
  };
}

/// Explains the prerequisite failure and its declared version range.
String _dependencyIssueDescription(
  core_proxy.ToolPkgDependencyIssue issue,
  String pluginName,
  AppLocalizations l10n,
) {
  final base = switch (issue.code) {
    'missing' => l10n.extensionDependencyMissingDescription,
    'disabled' => l10n.extensionDependencyDisabledDescription,
    'version_incompatible' => l10n.extensionDependencyIncompatibleDescription,
    'unresolved' => l10n.extensionDependencyUnresolvedDescription,
    'suspended' => l10n.extensionDependencySuspendedDescription,
    'suspended_by' => l10n.extensionDependencySuspendedByDescription(
      pluginName,
    ),
    _ => throw StateError(
      'Unsupported ToolPkg dependency issue code: ${issue.code}',
    ),
  };
  final ranges = <String>[
    if (issue.requiredMinVersion != null)
      l10n.extensionDependencyMinVersion(issue.requiredMinVersion!),
    if (issue.requiredMaxVersion != null)
      l10n.extensionDependencyMaxVersion(issue.requiredMaxVersion!),
    if (issue.installedVersion != null)
      l10n.extensionDependencyInstalledVersion(issue.installedVersion!),
  ];
  return ranges.isEmpty
      ? base
      : l10n.extensionDependencyDescriptionWithVersions(
          base,
          ranges.join(' · '),
        );
}

/// Labeled switch for enabling an installed extension.
class _EnableToggle extends StatelessWidget {
  const _EnableToggle({
    required this.label,
    required this.value,
    required this.busy,
    required this.onChanged,
  });

  final String label;
  final bool value;
  final bool busy;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final motion = ExtensionMotion.of(context);
    return AnimatedContainer(
      duration: motion.standard,
      curve: ExtensionMotion.enter,
      height: 38,
      padding: const EdgeInsets.only(left: 14, right: 4),
      decoration: ShapeDecoration(
        color: value
            ? colorScheme.primaryContainer.withValues(alpha: 0.45)
            : colorScheme.surface.withValues(alpha: 0),
        shape: StadiumBorder(
          side: BorderSide(
            color: value
                ? colorScheme.primary.withValues(alpha: 0.35)
                : colorScheme.outlineVariant,
          ),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          AnimatedSize(
            duration: motion.fast,
            child: busy
                ? const Padding(
                    padding: EdgeInsets.only(right: 8),
                    child: SizedBox.square(
                      dimension: 14,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  )
                : const SizedBox.shrink(),
          ),
          AnimatedSwitcher(
            duration: motion.fast,
            child: Text(
              label,
              key: ValueKey<String>(label),
              style: theme.textTheme.labelLarge?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
          ),
          const SizedBox(width: 6),
          SizedBox(
            width: 52,
            child: Center(
              child: Switch(
                value: value,
                materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                onChanged: busy ? null : onChanged,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ContentCount extends StatelessWidget {
  const _ContentCount({required this.label, required this.count});

  final String label;
  final int count;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final active = count > 0;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(
        color: storeCardColor(theme.colorScheme),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: storeCardBorderColor(theme.colorScheme)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(
            '$count',
            style: theme.textTheme.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
              color: active
                  ? theme.colorScheme.onSurface
                  : theme.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(width: 6),
          Text(
            label,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ],
      ),
    );
  }
}

class _EmptyLine extends StatelessWidget {
  const _EmptyLine({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return StoreGroupedList(
      children: <Widget>[
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
          child: Text(
            text,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
        ),
      ],
    );
  }
}

/// Monospace document preview that folds long content.
class _CollapsibleCode extends StatefulWidget {
  const _CollapsibleCode({required this.text});

  final String text;

  @override
  State<_CollapsibleCode> createState() => _CollapsibleCodeState();
}

class _CollapsibleCodeState extends State<_CollapsibleCode> {
  static const double _foldedHeight = 320;
  bool _expanded = false;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final motion = ExtensionMotion.of(context);
    final long = '\n'.allMatches(widget.text).length > 16;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        AnimatedSize(
          duration: motion.emphasized,
          curve: ExtensionMotion.enter,
          alignment: Alignment.topCenter,
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxHeight: !long || _expanded ? double.infinity : _foldedHeight,
            ),
            child: ClipRRect(
              borderRadius: storeCardRadius,
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.all(14),
                color: theme.colorScheme.surfaceContainerHighest.withValues(
                  alpha: 0.6,
                ),
                child: SingleChildScrollView(
                  physics: const NeverScrollableScrollPhysics(),
                  child: SelectableText(
                    widget.text,
                    style: theme.textTheme.bodySmall?.copyWith(
                      fontFamily: 'monospace',
                      height: 1.6,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
        if (long)
          TextButton(
            onPressed: () => setState(() => _expanded = !_expanded),
            style: SettingsControlStyles.sectionTextButton(),
            child: Text(_expanded ? 'Collapse' : 'Expand full text'),
          ),
      ],
    );
  }
}

class _DetailsSkeleton extends StatelessWidget {
  const _DetailsSkeleton();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 24),
      child: StoreShimmer(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            const StoreSkeletonBox(width: 120, height: 16),
            const SizedBox(height: 12),
            for (var index = 0; index < 3; index += 1) ...<Widget>[
              const StoreSkeletonBox(height: 60, radius: 12),
              const SizedBox(height: 8),
            ],
          ],
        ),
      ),
    );
  }
}
