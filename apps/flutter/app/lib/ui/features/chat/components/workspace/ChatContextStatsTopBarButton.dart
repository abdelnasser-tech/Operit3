// ignore_for_file: file_names

import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../../../../core/application/AppVisibilityService.dart';
import '../../../../../core/logging/ClientLogger.dart';
import '../../../../../core/proxy/generated/CoreProxyModels.g.dart'
    as core_proxy;
import 'package:operit2/l10n/AppLocalization.dart';
import '../../../../common/device/DeviceSpaceState.dart';
import '../../../../common/components/OperitModalOverlay.dart';
import '../../../../common/layout/OverlayGeometry.dart';
import '../../../../main/navigation/AppNavigationModels.dart';
import '../../../../main/screens/OperitScreens.dart';
import '../../../../main/screens/ScreenRouteRegistry.dart';
import '../../../settings/models/SettingsModels.dart';
import '../../viewmodel/ChatViewModel.dart';
import 'context_stats/ContextUsagePanel.dart';
import 'context_stats/DecentralizedFiberTopologyPanel.dart';
import 'context_stats/TopBarCapsuleModels.dart';
import 'context_stats/TopBarDynamicCapsule.dart';

/// Shows live context and routing activity in an elongated top-bar capsule
/// paired with a modular context-usage and decentralized fiber-topology menu.
class ChatContextStatsTopBarButton extends StatefulWidget {
  /// Creates the context and node-routing menu for the current conversation.
  const ChatContextStatsTopBarButton({
    super.key,
    required this.viewModel,
    required this.currentChatId,
    this.processingStateListenable,
  });

  final ChatViewModel viewModel;
  final String? currentChatId;
  final ValueListenable<core_proxy.InputProcessingState>?
  processingStateListenable;

  /// Creates the statistics polling, live status, and menu state.
  @override
  State<ChatContextStatsTopBarButton> createState() =>
      _ChatContextStatsTopBarButtonState();
}

class _ChatContextStatsTopBarButtonState
    extends State<ChatContextStatsTopBarButton> {
  final GlobalKey _menuAnchorKey = GlobalKey();
  final ScrollController _menuScrollController = ScrollController();
  double _menuScrollOffset = 0;
  OverlayEntry? _menuEntry;
  Timer? _refreshTimer;
  Timer? _compactBannerTimer;
  Timer? _routeBannerTimer;
  StreamSubscription<core_proxy.BindingRouteStatus?>? _routeSubscription;
  core_proxy.ChatInputMenuSummary? _summary;
  core_proxy.RuntimeDeviceSpaceTopology? _topology;
  core_proxy.BindingRouteStatus? _bindingStatus;
  bool _pollingSummary = false;
  bool _pollingTopology = false;
  bool _topologyFailed = false;
  bool _loading = true;
  bool _loadFailed = false;
  bool _routeFailed = false;
  bool _isOpen = false;
  late DeviceSpaceState _space;
  String? _spaceId;
  List<core_proxy.SpaceSyncObservation> _observedSync = const [];
  bool _pollingObservedSync = false;
  int _observationEpoch = 0;
  bool _compacting = false;
  bool _recentCompactCompleted = false;
  int? _recentCompactedSavedTokens;
  String? _compactError;
  String? _switchingDeviceId;
  String? _recentSwitchedDeviceName;
  String? _switchError;
  int _requestEpoch = 0;
  Map<String, Object?>? _pendingSummary;
  TextEditingController? _pendingSummaryController;

  ContextVisualMode _contextVisualMode = ContextVisualMode.segmented;
  NodeLabelDisplayMode _nodeDisplayMode = NodeLabelDisplayMode.auto;

  core_proxy.InputProcessingState get _processingState =>
      widget.processingStateListenable?.value ??
      core_proxy.InputProcessingState.idle();

  @override
  void initState() {
    super.initState();
    _attachSpace();
    widget.processingStateListenable?.addListener(_onProcessingStateChanged);
    _bindRouteStatus();
    unawaited(_loadAllData());
    _refreshTimer = Timer.periodic(const Duration(seconds: 4), (_) {
      if (AppVisibilityService.instance.value == AppVisibility.hidden) {
        return;
      }
      unawaited(_loadAllData());
    });
    AppVisibilityService.instance.addListener(_onVisibilityChanged);
  }

  @override
  void didUpdateWidget(covariant ChatContextStatsTopBarButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.viewModel.clients.bridge != widget.viewModel.clients.bridge) {
      _detachSpace();
      _attachSpace();
    }
    if (oldWidget.processingStateListenable !=
        widget.processingStateListenable) {
      oldWidget.processingStateListenable?.removeListener(
        _onProcessingStateChanged,
      );
      widget.processingStateListenable?.addListener(_onProcessingStateChanged);
    }
    if (oldWidget.currentChatId != widget.currentChatId ||
        oldWidget.viewModel != widget.viewModel) {
      _requestEpoch++;
      _compactBannerTimer?.cancel();
      _routeBannerTimer?.cancel();
      _pollingSummary = false;
      _pollingTopology = false;
      _topologyFailed = false;
      _summary = null;
      _topology = null;
      _bindingStatus = null;
      _loading = true;
      _loadFailed = false;
      _routeFailed = false;
      _compacting = false;
      _recentCompactCompleted = false;
      _recentCompactedSavedTokens = null;
      _compactError = null;
      _switchingDeviceId = null;
      _recentSwitchedDeviceName = null;
      _switchError = null;
      _bindRouteStatus();
      unawaited(_loadAllData());
    }
  }

  @override
  void dispose() {
    _menuEntry?.remove();
    _menuEntry?.dispose();
    _menuEntry = null;
    _menuScrollController.dispose();
    _pendingSummaryController?.dispose();
    _requestEpoch++;
    _detachSpace();
    widget.processingStateListenable?.removeListener(_onProcessingStateChanged);
    AppVisibilityService.instance.removeListener(_onVisibilityChanged);
    _refreshTimer?.cancel();
    _compactBannerTimer?.cancel();
    _routeBannerTimer?.cancel();
    _routeSubscription?.cancel();
    super.dispose();
  }

  /// Shares the local progress watch with other Space surfaces.
  void _attachSpace() {
    _space = DeviceSpaceState.of(widget.viewModel.clients);
    _spaceId = _space.snapshot?.space.spaceId;
    _space.addListener(_onSpaceChanged);
    _space.attach();
  }

  /// Drops old observations and releases the shared watch.
  void _detachSpace() {
    _space.removeListener(_onSpaceChanged);
    _space.detach();
    _clearObservations();
  }

  /// Invalidates results from an earlier menu or Space.
  void _clearObservations() {
    _observationEpoch++;
    _pollingObservedSync = false;
    _observedSync = const [];
  }

  /// Updates participant status and refreshes observations after a Space change.
  void _onSpaceChanged() {
    final spaceId = _space.snapshot?.space.spaceId;
    final changed = spaceId != _spaceId;
    setState(() {
      if (changed) {
        _spaceId = spaceId;
        _clearObservations();
      }
    });
    if (changed) unawaited(_loadObservedSync());
  }

  /// Reads progress between other devices only while the user is viewing it.
  Future<void> _loadObservedSync() async {
    final space = _space.snapshot?.space;
    if (!_isOpen ||
        _pollingObservedSync ||
        space == null ||
        space.members.length < 3) {
      return;
    }
    final epoch = _observationEpoch;
    _pollingObservedSync = true;
    try {
      final results = await widget
          .viewModel
          .clients
          .server
          .runtimeRemoteLinkService
          .observeSpaceSyncProgress();
      if (!mounted || epoch != _observationEpoch) return;
      setState(
        () => _observedSync = results
            .where((item) => item.progress.spaceId == space.spaceId)
            .toList(),
      );
    } catch (error, stackTrace) {
      if (!mounted || epoch != _observationEpoch) return;
      setState(() => _observedSync = const []);
      ClientLogger.e(
        'Could not read observed Space sync',
        tag: 'SpaceSync',
        error: error,
        stackTrace: stackTrace,
      );
    } finally {
      if (epoch == _observationEpoch) _pollingObservedSync = false;
    }
  }

  void _onProcessingStateChanged() {
    if (!mounted) return;
    setState(() {});
    final tag = _processingState.tag;
    if (tag == 'Completed' || tag == 'Idle') {
      unawaited(_loadSummary());
    }
  }

  void _onVisibilityChanged() {
    if (!mounted) return;
    if (AppVisibilityService.instance.value == AppVisibility.hidden) {
      return;
    }
    unawaited(_loadAllData());
  }

  void _bindRouteStatus() {
    _routeSubscription?.cancel();
    final chatId = widget.currentChatId;
    if (chatId == null || chatId.trim().isEmpty) return;
    final epoch = _requestEpoch;
    _routeSubscription = widget.viewModel
        .watchRouteStatus(chatId)
        .listen(
          (status) {
            if (!mounted || epoch != _requestEpoch) return;
            setState(() {
              _bindingStatus = status;
              _routeFailed = false;
            });
          },
          onError: (Object error) {
            if (!mounted || epoch != _requestEpoch) return;
            setState(() {
              _bindingStatus = null;
              _routeFailed = true;
            });
          },
        );
  }

  Future<void> _loadAllData() async {
    await Future.wait<void>(<Future<void>>[
      _loadSummary(),
      _loadTopology(),
      _loadObservedSync(),
      _loadPendingSummary(),
    ]);
  }

  /// Pending summary awaiting review, stored by Rust in preferences
  /// when review-before-apply is on.
  Future<void> _loadPendingSummary() async {
    final chatId = widget.currentChatId;
    if (chatId == null || chatId.trim().isEmpty) return;
    try {
      final stored = await widget.viewModel.clients
          .preferencesPreferenceStorageManager
          .getPreference(
            fileName: 'extra_settings.preferences.json',
            key: 'pending_summary_v1',
          );
      if (!mounted) return;
      Map<String, Object?>? entry;
      if (stored is Map && stored[chatId] is Map) {
        entry = Map<String, Object?>.from(stored[chatId] as Map);
      }
      setState(() {
        _pendingSummary = entry;
        final text = entry?['text']?.toString() ?? '';
        if (_pendingSummaryController == null ||
            _pendingSummaryController!.text != text) {
          _pendingSummaryController?.dispose();
          _pendingSummaryController = TextEditingController(text: text);
        }
      });
    } catch (_) {
      // No pending summary surface on builds without the preference.
    }
  }

  Future<void> _writePendingSummary(Map<String, Object?>? entry) async {
    final chatId = widget.currentChatId;
    if (chatId == null || chatId.trim().isEmpty) return;
    final manager =
        widget.viewModel.clients.preferencesPreferenceStorageManager;
    final stored = await manager.getPreference(
      fileName: 'extra_settings.preferences.json',
      key: 'pending_summary_v1',
    );
    final pending = stored is Map
        ? Map<String, Object?>.from(stored)
        : <String, Object?>{};
    if (entry == null) {
      pending.remove(chatId);
    } else {
      pending[chatId] = entry;
    }
    await manager.setPreference(
      fileName: 'extra_settings.preferences.json',
      key: 'pending_summary_v1',
      value: pending,
    );
  }

  Future<void> _applyPendingSummary() async {
    final entry = _pendingSummary;
    if (entry == null) return;
    await _writePendingSummary(<String, Object?>{
      ...entry,
      'text': _pendingSummaryController?.text ?? entry['text'],
      'approved': true,
    });
    setState(() => _pendingSummary = null);
    await _triggerCompaction();
    await _loadPendingSummary();
  }

  Future<void> _discardPendingSummary() async {
    await _writePendingSummary(null);
    if (mounted) setState(() => _pendingSummary = null);
  }

  Widget _buildPendingSummarySection(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        const Divider(height: 12),
        Text(
          'Summary ready for review',
          style: theme.textTheme.labelLarge,
        ),
        const SizedBox(height: 4),
        Text(
          'Edit if needed, then apply. Nothing is compacted until you apply.',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 6),
        TextField(
          controller: _pendingSummaryController,
          maxLines: 8,
          minLines: 3,
          decoration: const InputDecoration(
            border: OutlineInputBorder(),
            isDense: true,
          ),
        ),
        const SizedBox(height: 6),
        Row(
          mainAxisAlignment: MainAxisAlignment.end,
          children: <Widget>[
            TextButton(
              onPressed: _discardPendingSummary,
              child: const Text('Discard'),
            ),
            const SizedBox(width: 8),
            FilledButton(
              onPressed: _compacting ? null : _applyPendingSummary,
              child: const Text('Apply summary'),
            ),
          ],
        ),
      ],
    );
  }

  /// Bounds each poll and keeps the last snapshot alongside any refresh error.
  Future<void> _loadSummary() async {
    if (_pollingSummary ||
        _compacting ||
        _processingState.tag == 'Summarizing') {
      return;
    }
    setState(() => _pollingSummary = true);
    final epoch = _requestEpoch;
    try {
      final summary = await widget.viewModel.chatCore
          .chatInputMenuSummary(chatId: widget.currentChatId)
          .timeout(const Duration(seconds: 5));
      if (!mounted || epoch != _requestEpoch) return;
      setState(() {
        _summary = summary;
        _loading = false;
        _loadFailed = false;
      });
    } catch (error, stackTrace) {
      if (!mounted || epoch != _requestEpoch) return;
      final summarizing = _compacting || _processingState.tag == 'Summarizing';
      if (!summarizing && !_loadFailed) {
        ClientLogger.e(
          'Failed to load chat context summary chatId=${widget.currentChatId}',
          tag: 'ChatContextStats',
          error: error,
          stackTrace: stackTrace,
        );
      }
      // Keep the last snapshot; the panel displays the refresh error alongside it.
      setState(() {
        _loading = summarizing && _summary == null;
        if (!summarizing) _loadFailed = true;
      });
    } finally {
      if (epoch == _requestEpoch) _pollingSummary = false;
    }
  }

  Future<void> _loadTopology() async {
    if (_pollingTopology) return;
    _pollingTopology = true;
    final epoch = _requestEpoch;
    try {
      final topology = await widget
          .viewModel
          .clients
          .server
          .runtimeRemoteLinkService
          .deviceSpaceTopology();
      if (!mounted || epoch != _requestEpoch) return;
      setState(() {
        _topology = topology;
        _topologyFailed = false;
      });
    } catch (_) {
      if (!mounted || epoch != _requestEpoch) return;
      setState(() {
        _topology = null;
        _topologyFailed = true;
      });
    } finally {
      if (epoch == _requestEpoch) _pollingTopology = false;
    }
  }

  Future<void> _triggerCompaction() async {
    final chatId = widget.currentChatId;
    if (chatId == null || chatId.trim().isEmpty || _compacting) return;
    final epoch = _requestEpoch;
    final beforeTokens = _summary?.currentWindowSize;
    _compactBannerTimer?.cancel();
    setState(() {
      _compacting = true;
      _recentCompactCompleted = false;
      _recentCompactedSavedTokens = null;
      _compactError = null;
    });
    try {
      final compacted = await widget.viewModel.compactChat(chatId);
      if (!mounted || epoch != _requestEpoch) return;
      if (!compacted) {
        setState(() {
          _compactError =
              context.l10n.uiChatContextStatsTopBarButtonTriggerCompaction;
        });
        return;
      }
      await _loadSummary();
      if (!mounted || epoch != _requestEpoch) return;
      final afterTokens = _summary?.currentWindowSize;
      final saved =
          beforeTokens != null &&
              afterTokens != null &&
              beforeTokens > afterTokens
          ? beforeTokens - afterTokens
          : null;
      setState(() {
        _recentCompactCompleted = true;
        _recentCompactedSavedTokens = saved;
      });
      _compactBannerTimer = Timer(const Duration(milliseconds: 3200), () {
        if (!mounted || epoch != _requestEpoch) return;
        setState(() {
          _recentCompactCompleted = false;
          _recentCompactedSavedTokens = null;
        });
      });
    } catch (error) {
      if (!mounted || epoch != _requestEpoch) return;
      setState(
        () => _compactError = context.l10n
            .uiChatContextStatsTopBarButtonTriggerCompaction2(
              (error).toString(),
            ),
      );
    } finally {
      if (mounted && epoch == _requestEpoch) {
        setState(() => _compacting = false);
      }
    }
  }

  Future<void> _switchExecutionDevice(
    core_proxy.RuntimeDeviceSpaceDevice device,
  ) async {
    final chatId = widget.currentChatId;
    if (chatId == null || chatId.trim().isEmpty || _switchingDeviceId != null) {
      return;
    }
    final epoch = _requestEpoch;
    _routeBannerTimer?.cancel();
    setState(() {
      _switchingDeviceId = device.deviceId;
      _recentSwitchedDeviceName = null;
      _switchError = null;
    });
    try {
      final service = widget.viewModel.clients.server.runtimeRemoteLinkService;
      final status = await service.changeChatExecutionDevice(
        chatId: chatId,
        targetNodeId: device.deviceId,
      );
      if (!mounted || epoch != _requestEpoch) return;
      final targetLabel = shortDeviceLabel(
        device,
        l10n: context.l10n,
        isLocal: device.deviceId == _topology?.currentDeviceId,
      );
      setState(() {
        _bindingStatus = status;
        _routeFailed = false;
        _recentSwitchedDeviceName = targetLabel;
      });
      _routeBannerTimer = Timer(const Duration(milliseconds: 2800), () {
        if (!mounted || epoch != _requestEpoch) return;
        setState(() => _recentSwitchedDeviceName = null);
      });
      unawaited(_loadAllData());
    } catch (error) {
      if (!mounted || epoch != _requestEpoch) return;
      setState(
        () => _switchError = context.l10n
            .uiChatContextStatsTopBarButtonSwitchExecutionDevice(
              (error).toString(),
            ),
      );
    } finally {
      if (mounted && epoch == _requestEpoch) {
        setState(() => _switchingDeviceId = null);
      }
    }
  }

  String? get _ownerDeviceId => _bindingStatus?.ownerIsLocal == true
      ? _topology?.currentDeviceId
      : _bindingStatus?.ownerNodeId;

  bool _canSelectDevice(core_proxy.RuntimeDeviceSpaceDevice device) {
    final chatId = widget.currentChatId;
    if (chatId == null || chatId.trim().isEmpty) return false;
    if (_switchingDeviceId != null) return false;
    if (device.deviceId == _ownerDeviceId) return false;
    if (!device.online) return false;
    return device.deviceId == _topology?.currentDeviceId ||
        device.coreVersion != null;
  }

  void _openDeviceSpaceSettings() {
    _closeMenu();
    final entry = ScreenRouteRegistry.toEntry(
      screen: const SettingsScreenRoute(category: SettingsCategory.accessLinks),
    );
    AppRouterGateway.navigate(
      routeId: entry.routeId,
      args: entry.args,
      source: entry.source,
    );
  }

  void _cycleNodeDisplayMode() {
    setState(() {
      _nodeDisplayMode = switch (_nodeDisplayMode) {
        NodeLabelDisplayMode.auto => NodeLabelDisplayMode.taskOnly,
        NodeLabelDisplayMode.taskOnly => NodeLabelDisplayMode.nameOnly,
        NodeLabelDisplayMode.nameOnly => NodeLabelDisplayMode.auto,
      };
    });
  }

  /// Removes the modal layer and restores the underlying chat's semantics.
  void _closeMenu() {
    if (_menuScrollController.hasClients) {
      _menuScrollOffset = _menuScrollController.offset;
    }
    _menuEntry?.remove();
    _menuEntry?.dispose();
    _menuEntry = null;
    if (mounted) {
      setState(() {
        _isOpen = false;
        _clearObservations();
      });
    }
  }

  /// Attaches the menu independently of the anchor's covered semantics subtree.
  void _toggleMenu() {
    if (_isOpen) {
      _closeMenu();
      return;
    }
    _menuEntry = OverlayEntry(builder: _buildMenu);
    Overlay.of(context).insert(_menuEntry!);
    setState(() => _isOpen = true);
    // Reopening restores where the user left the popup scrolled to.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_menuScrollController.hasClients) return;
      final position = _menuScrollController.position;
      final target = _menuScrollOffset.clamp(0.0, position.maxScrollExtent);
      if ((position.pixels - target).abs() > 0.5) {
        _menuScrollController.jumpTo(target);
      }
    });
    unawaited(_loadAllData());
  }

  /// Resolves the pill rect, or null when it is not measurable right now.
  ///
  /// The popup must never crash or fall back to screen center because the
  /// anchor was mid-rebuild, so any failure here means the layout delegate
  /// uses its top-anchored fallback under the app bar instead.
  Rect? _anchorRect(BuildContext context) {
    try {
      final anchorBox =
          _menuAnchorKey.currentContext?.findRenderObject() as RenderBox?;
      if (anchorBox == null) return null;
      return overlayTargetRectOf(context, anchorBox);
    } catch (_) {
      return null;
    }
  }

  /// Builds the live menu in its owning pane's overlay coordinate space.
  ///
  /// The card hangs directly under the top-bar pill, trailing edges aligned,
  /// with a caret pointing back at the pill. It is wider than the pill, so
  /// without that alignment and caret it reads as a card floating in the
  /// middle of the chat, which is exactly what the user reported.
  Widget _buildMenu(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final mediaQuery = MediaQuery.of(context);
    final anchor = _anchorRect(context);
    final overlaySize = overlaySizeOf(context);
    final direction = Directionality.of(context);
    final safePadding = mediaQuery.padding;
    const margin = _ContextStatsPopupLayout.margin;
    final cardWidth = math.min(
      336.0,
      math.max(0.0, overlaySize.width - safePadding.horizontal - margin * 2),
    );
    // Height is bounded by the space actually below the pill, so a short
    // landscape window scrolls inside the card instead of the clamp pulling
    // the card up over the top bar or down over the composer.
    final topLimit = (anchor?.bottom ?? safePadding.top + 64) +
        _ContextStatsPopupLayout.gap;
    final availableHeight = overlaySize.height -
        topLimit -
        safePadding.bottom -
        mediaQuery.viewInsets.bottom -
        margin;
    final maxCardHeight = availableHeight.clamp(120.0, 480.0);
    final cardLeft = _ContextStatsPopupLayout.cardLeft(
      overlayWidth: overlaySize.width,
      cardWidth: cardWidth,
      anchor: anchor,
      direction: direction,
      safePadding: safePadding,
    );
    final caretCenter = anchor == null
        ? cardWidth - 28
        : (anchor.center.dx - cardLeft)
            .clamp(20.0, math.max(20.0, cardWidth - 20));
    final canCompact =
        widget.currentChatId?.trim().isNotEmpty == true &&
        (_summary?.currentWindowSize ?? 0) > 0 &&
        _processingState.tag != 'Summarizing';
    return BackButtonListener(
      onBackButtonPressed: () async {
        _closeMenu();
        return true;
      },
      child: OperitModalOverlay(
        onDismiss: _closeMenu,
        children: <Widget>[
          CustomSingleChildLayout(
            delegate: _ContextStatsPopupLayout(
              anchor: anchor,
              direction: direction,
              safePadding: safePadding,
              bottomInset: mediaQuery.viewInsets.bottom,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                SizedBox(
                  height: 8,
                  child: CustomPaint(
                    painter: _PopupCaretPainter(
                      centerX: caretCenter,
                      color: colorScheme.surfaceContainer,
                      borderColor:
                          colorScheme.outlineVariant.withValues(alpha: 0.65),
                    ),
                  ),
                ),
                Material(
                  color: colorScheme.surfaceContainer,
                  elevation: 3,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(14),
                    side: BorderSide(
                      color:
                          colorScheme.outlineVariant.withValues(alpha: 0.65),
                    ),
                  ),
                  clipBehavior: Clip.antiAlias,
                  child: SizedBox(
                    width: cardWidth,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(maxHeight: maxCardHeight),
                      child: NotificationListener<ScrollNotification>(
                        onNotification: (notification) {
                          if (notification.depth == 0) {
                            _menuScrollOffset = notification.metrics.pixels;
                          }
                          return false;
                        },
                        child: SingleChildScrollView(
                          controller: _menuScrollController,
                          primary: false,
                          padding: const EdgeInsets.all(10),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: <Widget>[
                              ContextUsagePanel(
                                summary: _summary,
                                loading: _loading,
                                loadFailed: _loadFailed,
                                visualMode: _contextVisualMode,
                                compacting: _compacting,
                                canCompact: canCompact,
                                compactError: _compactError,
                                onVisualModeChanged: (mode) =>
                                    setState(() => _contextVisualMode = mode),
                                onCompactPressed: _triggerCompaction,
                                onRefreshPressed: _loadAllData,
                                pollingSummary: _pollingSummary,
                              ),
                              if (_pendingSummary != null)
                                _buildPendingSummarySection(context),
                              const Divider(height: 12),
                              DecentralizedFiberTopologyPanel(
                                topology: _topology,
                                topologyFailed: _topologyFailed,
                                bindingStatus: _bindingStatus,
                                routeFailed: _routeFailed,
                                processingState: _processingState,
                                switchingDeviceId: _switchingDeviceId,
                                switchError: _switchError,
                                ownerDeviceId: _ownerDeviceId,
                                localSync: _space.syncProgress.toList(),
                                observedSync: _observedSync,
                                displayMode: _nodeDisplayMode,
                                onDisplayModeCycle: _cycleNodeDisplayMode,
                                canSelectDevice: _canSelectDevice,
                                onSelectDevice: _switchExecutionDevice,
                                onAddDevice: _openDeviceSpaceSettings,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// Updates the independent overlay after its anchor and live data rebuild.
  @override
  Widget build(BuildContext context) {
    if (_menuEntry != null) {
      WidgetsBinding.instance.addPostFrameCallback(
        (_) => _menuEntry?.markNeedsBuild(),
      );
    }
    final l10n = context.l10n;
    final processingState = _processingState;
    final localSync = _space.syncProgress.toList();
    final localSyncActive = localSync.any(
      (item) => item.status == core_proxy.SpaceSyncStatus.syncing,
    );
    final capsulePresentation = TopBarCapsuleResolver.resolve(
      TopBarActivitySnapshot(
        summary: _summary,
        loadingSummary: _loading,
        summaryFailed: _loadFailed,
        processingState: processingState,
        routeStatus: _bindingStatus,
        routeFailed: _routeFailed,
        topology: _topology,
        compacting: _compacting,
        recentCompactedSavedTokens: _recentCompactedSavedTokens,
        recentCompactCompleted: _recentCompactCompleted,
        switchingDeviceId: _switchingDeviceId,
        recentSwitchedDeviceName: _recentSwitchedDeviceName,
      ),
      l10n,
    );

    return Padding(
      padding: const EdgeInsetsDirectional.only(end: 2),
      child: Center(
        child: TopBarDynamicCapsule(
          key: _menuAnchorKey,
          presentation: capsulePresentation,
          isOpen: _isOpen,
          syncing: localSyncActive,
          onPressed: _toggleMenu,
        ),
      ),
    );
  }
}

/// Keeps the context popup under its pill, inside the owning overlay.
///
/// The trailing edge aligns with the pill and the top sits one small gap
/// below it. Clamping respects safe areas (cutout, side nav bar) and the
/// keyboard inset. A missing anchor falls back to top-anchored under the
/// app bar, never to screen center.
class _ContextStatsPopupLayout extends SingleChildLayoutDelegate {
  _ContextStatsPopupLayout({
    required this.anchor,
    required this.direction,
    required this.safePadding,
    required this.bottomInset,
  });

  final Rect? anchor;
  final TextDirection direction;
  final EdgeInsets safePadding;
  final double bottomInset;

  static const double margin = 12;
  static const double gap = 2;

  /// Left edge for a card of [cardWidth], shared with the caret placement.
  static double cardLeft({
    required double overlayWidth,
    required double cardWidth,
    required Rect? anchor,
    required TextDirection direction,
    required EdgeInsets safePadding,
  }) {
    final desired = anchor == null
        ? overlayWidth - safePadding.right - margin - cardWidth
        : direction == TextDirection.ltr
        ? anchor.right - cardWidth
        : anchor.left;
    final minLeft = safePadding.left + margin;
    final maxLeft = math.max(
      minLeft,
      overlayWidth - safePadding.right - margin - cardWidth,
    );
    return desired.clamp(minLeft, maxLeft);
  }

  @override
  BoxConstraints getConstraintsForChild(BoxConstraints constraints) =>
      BoxConstraints.loose(
        Size(
          math.max(
            0,
            constraints.maxWidth - safePadding.horizontal - margin * 2,
          ),
          math.max(
            0,
            constraints.maxHeight -
                safePadding.vertical -
                bottomInset -
                margin * 2,
          ),
        ),
      );

  @override
  Offset getPositionForChild(Size size, Size childSize) {
    final left = cardLeft(
      overlayWidth: size.width,
      cardWidth: childSize.width,
      anchor: anchor,
      direction: direction,
      safePadding: safePadding,
    );
    final desiredTop = anchor == null
        ? safePadding.top + 64
        : anchor!.bottom + gap;
    final minTop = safePadding.top + margin;
    final maxTop = math.max(
      minTop,
      size.height - safePadding.bottom - bottomInset - margin - childSize.height,
    );
    return Offset(left, desiredTop.clamp(minTop, maxTop));
  }

  @override
  bool shouldRelayout(covariant _ContextStatsPopupLayout oldDelegate) =>
      anchor != oldDelegate.anchor ||
      direction != oldDelegate.direction ||
      safePadding != oldDelegate.safePadding ||
      bottomInset != oldDelegate.bottomInset;
}

/// Small triangle on the card top edge, pointing at the pill it came from.
class _PopupCaretPainter extends CustomPainter {
  const _PopupCaretPainter({
    required this.centerX,
    required this.color,
    required this.borderColor,
  });

  final double centerX;
  final Color color;
  final Color borderColor;

  @override
  void paint(Canvas canvas, Size size) {
    const halfWidth = 8.0;
    final path = Path()
      ..moveTo(centerX - halfWidth, size.height)
      ..lineTo(centerX, 0)
      ..lineTo(centerX + halfWidth, size.height)
      ..close();
    canvas.drawPath(path, Paint()..color = color);
    canvas.drawPath(
      path,
      Paint()
        ..color = borderColor
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1,
    );
    // Cover the card top border under the caret so the two read as one shape.
    canvas.drawRect(
      Rect.fromLTWH(centerX - halfWidth + 1, size.height - 1, halfWidth * 2 - 2, 2),
      Paint()..color = color,
    );
  }

  @override
  bool shouldRepaint(covariant _PopupCaretPainter oldDelegate) =>
      centerX != oldDelegate.centerX ||
      color != oldDelegate.color ||
      borderColor != oldDelegate.borderColor;
}
