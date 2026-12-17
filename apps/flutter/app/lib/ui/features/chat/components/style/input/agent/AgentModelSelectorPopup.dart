// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';
import 'package:operit_ui/operit_ui.dart';

import 'package:operit2/ui/main/navigation/AppNavigationModels.dart';
import 'package:operit2/ui/main/screens/OperitScreens.dart';
import 'package:operit2/ui/main/screens/ScreenRouteRegistry.dart';
import 'package:operit2/ui/features/settings/models/SettingsModels.dart';

import '../../../../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../../../../core/proxy/generated/CoreProxyModels.g.dart'
    as core_proxy;
import 'package:operit2/l10n/AppLocalization.dart';
import '../../../../../../common/ThinkingLevelText.dart';
import '../../../../../../common/ModelDisplayName.dart';
import '../../../../../../common/contributions/ChatModelSelection.dart';
import '../../../../../../common/contributions/ToolPkgChatUiCatalog.dart';
import '../../../../viewmodel/ChatViewModel.dart';
import '../../../../../../../core/logging/ClientLogger.dart';
import '../../../../../settings/model/ProviderLogo.dart';
import '../../../../../settings/model/ModelAutoSync.dart';
import '../../../../../settings/model/ModelFilter.dart';
import '../../../../../settings/model/ModelParameters.dart';

/// Widest the model picker popup may grow. On a phone the screen width,
/// minus safe areas and the placement margins, is the real limit, so the
/// picker uses nearly the full width and model names stop truncating.
const double modelPickerMaxWidth = 640;

/// Tallest the model picker popup may grow. The anchored placement still
/// caps it to the space above the composer, below the top safe area.
const double modelPickerMaxHeight = 760;

class AgentModelSelectorPopup extends StatefulWidget {
  const AgentModelSelectorPopup({
    super.key,
    required this.viewModel,
    this.currentChatId,
    this.settingsRevision = 0,
    required this.onDismiss,
    required this.onModelChanged,
    this.onThinkingChanged,
    this.transitionAnimation,
  });

  final ChatViewModel viewModel;
  final String? currentChatId;

  /// Reloads model settings without closing or recreating the popup.
  final int settingsRevision;
  final VoidCallback onDismiss;
  final void Function(
    String modelId, {
    String? providerTypeId,
    String? providerName,
  })
  onModelChanged;

  /// Called with the chat model's thinking after the user sets its level.
  final ValueChanged<core_proxy.ModelThinkingSettings>? onThinkingChanged;

  /// Optional container-morph animation driving the inner content reveal.
  final Animation<double>? transitionAnimation;

  /// Creates the mutable state for the standalone model selector popup.
  @override
  State<AgentModelSelectorPopup> createState() =>
      _AgentModelSelectorPopupState();
}

class _AgentModelSelectorPopupState extends State<AgentModelSelectorPopup> {
  Future<_AgentModelSelectorData>? _settingsFuture;
  _AgentModelSelectorData? _cachedData;
  String? _expandedProviderId;
  String? _expandedFamilyKey;

  /// The chat model's thinking as last set here, shown over the loaded data.
  core_proxy.ModelThinkingSettings? _thinking;

  GeneratedCoreProxyClients get _clients => widget.viewModel.clients;

  /// Initializes model selector settings loading from warm cache when present.
  @override
  void initState() {
    super.initState();
    _cachedData = _cachedAgentModelSelectorData(_clients, widget.currentChatId);
    _settingsFuture = _loadSettings(forceRefresh: _cachedData != null);
    // Models-open auto sync trigger. Background, stale providers only, the
    // picker itself never waits on it.
    ModelAutoSyncService.instance.syncOnModelsOpen();
  }

  /// Loads model, context, and thinking settings for the popup.
  Future<_AgentModelSelectorData> _loadSettings({bool forceRefresh = true}) {
    return _fetchAndCacheAgentModelSelectorData(
      _clients,
      widget.currentChatId,
      forceRefresh: forceRefresh,
    );
  }

  /// Reloads changed settings while preserving the open popup and its controls.
  @override
  void didUpdateWidget(covariant AgentModelSelectorPopup oldWidget) {
    super.didUpdateWidget(oldWidget);
    final targetChanged =
        oldWidget.currentChatId != widget.currentChatId ||
        oldWidget.viewModel != widget.viewModel;
    if (targetChanged ||
        oldWidget.settingsRevision != widget.settingsRevision) {
      _thinking = null;
      if (targetChanged) {
        _cachedData = _cachedAgentModelSelectorData(
          _clients,
          widget.currentChatId,
        );
      }
      _settingsFuture = _loadSettings(forceRefresh: true);
    }
  }

  /// Applies a provider model as the chat model.
  Future<void> _selectModel(
    core_proxy.ProviderProfile provider,
    core_proxy.ModelProfile model,
  ) async {
    final viewModel = widget.viewModel;
    final chatId = widget.currentChatId;
    if (model.unavailable) {
      // Kept for chats and bindings that already use it, not selectable anew.
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.settingsModelUnavailableSelect)),
      );
      return;
    }
    if (_isDisallowedChatModel(model.id)) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.uiAgentModelSelectorPopupContent)),
      );
      return;
    }
    final ChatModelSelection selection;
    try {
      selection = await ToolPkgChatUiCatalog(
        clients: viewModel.clients,
      ).loadModelSelection(chatId: chatId);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not select model: $error')),
        );
      }
      return;
    }
    if (!mounted ||
        widget.currentChatId != chatId ||
        widget.viewModel != viewModel) {
      return;
    }
    if (!selection.canSelectGlobal) {
      setState(() {
        _settingsFuture = _loadSettings();
      });
      return;
    }
    try {
      await _setChatModel(viewModel, chatId, provider, model);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not select model: $error')),
        );
      }
      return;
    }
    prewarmAgentModelSelectorData(
      viewModel.clients,
      chatId,
      forceRefresh: true,
    );
    if (!mounted) return;
    widget.onModelChanged(
      model.id,
      providerTypeId: provider.providerTypeId,
      providerName: provider.name,
    );
    widget.onDismiss();
  }

  /// Sets the chat model's thinking level and shows the level it now uses.
  Future<void> _setThinkingLevel(
    _AgentModelSelectorData data,
    core_proxy.ThinkingLevel level,
  ) async {
    final settings = await _setChatThinkingLevel(
      context,
      _clients,
      data,
      level,
      widget.currentChatId,
    );
    if (!mounted) {
      return;
    }
    if (settings != null) {
      _cachedData = _updateCachedThinkingSettings(
        _clients,
        widget.currentChatId,
        settings,
      );
    }
    setState(() {
      _thinking = settings;
      if (settings == null) {
        _settingsFuture = _loadSettings();
      }
    });
    if (settings != null) {
      widget.onThinkingChanged?.call(settings);
    }
  }

  /// Navigates to the model settings screen.
  void _openModelSettings() {
    widget.onDismiss();
    final entry = ScreenRouteRegistry.toEntry(
      screen: const SettingsScreenRoute(category: SettingsCategory.model),
    );
    AppRouterGateway.navigate(
      routeId: entry.routeId,
      args: entry.args,
      source: entry.source,
    );
  }

  /// Builds the model selector popup card.
  @override
  Widget build(BuildContext context) {
    final transition = widget.transitionAnimation;
    final popupContainerColor = ThemeComposerPopupSurface.surfaceColorOf(
      Theme.of(context),
    );

    Widget buildBody() {
      return ConstrainedBox(
        constraints: const BoxConstraints(
          maxWidth: modelPickerMaxWidth,
          maxHeight: modelPickerMaxHeight,
        ),
        child: FutureBuilder<_AgentModelSelectorData>(
            future: _settingsFuture,
            initialData: _cachedData,
            builder: (context, snapshot) {
              final Widget body;
              if (snapshot.hasError && snapshot.data == null) {
                body = Padding(
                  key: const ValueKey<String>('error'),
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Text(context.l10n.uiAgentModelSelectorPopupChild),
                      TextButton(
                        onPressed: () => setState(() {
                          _settingsFuture = _loadSettings(forceRefresh: true);
                        }),
                        child: const Text('Retry'),
                      ),
                    ],
                  ),
                );
              } else if (snapshot.data == null) {
                body = const _DelayedLoadingSpinner(
                  key: ValueKey<String>('loading'),
                );
              } else {
                final data = snapshot.data!;
                _cachedData = data;
                body = SingleChildScrollView(
                  key: const ValueKey<String>('loaded'),
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      if (_thinking ?? data.thinkingSettings
                          case final settings?)
                        _StaggeredReveal(
                          animation: transition,
                          index: 0,
                          child: AgentThinkingLevelRow(
                            settings: settings,
                            onChanged: (level) =>
                                _setThinkingLevel(data, level),
                          ),
                        ),
                      if (widget.currentChatId != null)
                        _StaggeredReveal(
                          animation: transition,
                          index: 1,
                          child: _ChatModelParametersRow(
                            onTap: () => unawaited(
                              showChatModelParametersSheet(
                                context: context,
                                clients: _clients,
                                chatId: widget.currentChatId!,
                              ),
                            ),
                          ),
                        ),
                      if (!data.selection.canSelectGlobal)
                        _BoundModelSelection(
                          selection: data.selection,
                          providers: data.providers,
                        ),
                      if (data.selection.canSelectGlobal)
                        _ModelSelectorItem(
                          clients: _clients,
                          popupContainerColor: popupContainerColor,
                          providers: data.providers,
                          summaries: data.summaries,
                          currentBinding: data.currentBinding,
                          expanded: true,
                          expandedProviderId: _expandedProviderId,
                          expandedFamilyKey: _expandedFamilyKey,
                          onExpandedChanged: (_) {},
                          onExpandedProviderChanged: (providerId) {
                            setState(() {
                              _expandedProviderId = providerId;
                              if (providerId == null) {
                                _expandedFamilyKey = null;
                              }
                            });
                          },
                          onFamilyExpandedChanged: (familyKey) {
                            setState(() {
                              _expandedFamilyKey = familyKey;
                            });
                          },
                          onSelectModel: _selectModel,
                          onManageClick: _openModelSettings,
                          onInfoClick: () {},
                          showChevron: false,
                          showInfoButton: false,
                          manageInHeader: true,
                          transitionAnimation: transition,
                        ),
                    ],
                  ),
                );
              }
              return AnimatedSwitcher(
                duration: const Duration(milliseconds: 180),
                switchInCurve: Curves.easeOutCubic,
                switchOutCurve: Curves.easeInCubic,
                child: body,
              );
            },
          ),
      );
    }

    return ThemeComposerPopupSurface(
      transitionAnimation: transition,
      child: buildBody(),
    );
  }
}

class AgentModelMenuSection extends StatefulWidget {
  const AgentModelMenuSection({
    super.key,
    required this.viewModel,
    this.currentChatId,
    required this.onDismiss,
  });

  final ChatViewModel viewModel;
  final String? currentChatId;
  final VoidCallback onDismiss;

  /// Creates the mutable state for the embedded model menu section.
  @override
  State<AgentModelMenuSection> createState() => _AgentModelMenuSectionState();
}

class _AgentModelMenuSectionState extends State<AgentModelMenuSection> {
  Future<_AgentModelSelectorData>? _settingsFuture;
  _AgentModelSelectorData? _cachedData;
  String? _expandedProviderId;
  String? _expandedFamilyKey;
  bool _modelSectionExpanded = false;
  bool _modelDropdownExpanded = false;

  /// The chat model's thinking as last set here, shown over the loaded data.
  core_proxy.ModelThinkingSettings? _thinking;

  GeneratedCoreProxyClients get _clients => widget.viewModel.clients;

  /// Loads the current model selector data when the menu section mounts.
  @override
  void initState() {
    super.initState();
    _cachedData = _cachedAgentModelSelectorData(_clients, widget.currentChatId);
    _settingsFuture = _loadSettings(forceRefresh: _cachedData != null);
  }

  /// Loads model selector state for the embedded input menu section.
  Future<_AgentModelSelectorData> _loadSettings({bool forceRefresh = true}) {
    return _fetchAndCacheAgentModelSelectorData(
      _clients,
      widget.currentChatId,
      forceRefresh: forceRefresh,
    );
  }

  /// Discards model-specific settings when the menu receives a different chat.
  @override
  void didUpdateWidget(covariant AgentModelMenuSection oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.currentChatId != widget.currentChatId ||
        oldWidget.viewModel != widget.viewModel) {
      _thinking = null;
      _cachedData = _cachedAgentModelSelectorData(
        _clients,
        widget.currentChatId,
      );
      _settingsFuture = _loadSettings(forceRefresh: true);
    }
  }

  /// Selects one configured model for chat from the embedded menu.
  Future<void> _selectModel(
    core_proxy.ProviderProfile provider,
    core_proxy.ModelProfile model,
  ) async {
    final viewModel = widget.viewModel;
    final chatId = widget.currentChatId;
    if (_isDisallowedChatModel(model.id)) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(context.l10n.uiAgentModelSelectorPopupContent)),
      );
      return;
    }
    final ChatModelSelection selection;
    try {
      selection = await ToolPkgChatUiCatalog(
        clients: viewModel.clients,
      ).loadModelSelection(chatId: chatId);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not select model: $error')),
        );
      }
      return;
    }
    if (!mounted ||
        widget.currentChatId != chatId ||
        widget.viewModel != viewModel) {
      return;
    }
    if (!selection.canSelectGlobal) {
      setState(() {
        _settingsFuture = _loadSettings();
      });
      return;
    }
    try {
      await _setChatModel(viewModel, chatId, provider, model);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not select model: $error')),
        );
      }
      return;
    }
    prewarmAgentModelSelectorData(
      viewModel.clients,
      chatId,
      forceRefresh: true,
    );
    if (!mounted) return;
    widget.onDismiss();
  }

  /// Sets the chat model's thinking level from the embedded menu.
  Future<void> _setThinkingLevel(
    _AgentModelSelectorData data,
    core_proxy.ThinkingLevel level,
  ) async {
    final settings = await _setChatThinkingLevel(
      context,
      _clients,
      data,
      level,
      widget.currentChatId,
    );
    if (!mounted) {
      return;
    }
    if (settings != null) {
      _cachedData = _updateCachedThinkingSettings(
        _clients,
        widget.currentChatId,
        settings,
      );
    }
    setState(() {
      _thinking = settings;
      if (settings == null) {
        _settingsFuture = _loadSettings();
      }
    });
  }

  /// Navigates to the model settings screen from the embedded menu.
  void _openModelSettings() {
    widget.onDismiss();
    final entry = ScreenRouteRegistry.toEntry(
      screen: const SettingsScreenRoute(category: SettingsCategory.model),
    );
    AppRouterGateway.navigate(
      routeId: entry.routeId,
      args: entry.args,
      source: entry.source,
    );
  }

  /// Builds the embedded model selector row and its inline list.
  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    return FutureBuilder<_AgentModelSelectorData>(
      future: _settingsFuture,
      initialData: _cachedData,
      builder: (context, snapshot) {
        if (snapshot.hasError && snapshot.data == null) {
          return Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(context.l10n.uiAgentModelSelectorPopupChild),
                TextButton(
                  onPressed: () => setState(() {
                    _settingsFuture = _loadSettings(forceRefresh: true);
                  }),
                  child: const Text('Retry'),
                ),
              ],
            ),
          );
        }
        final data = snapshot.data;
        if (data == null) {
          return _SettingsHeaderRow(
            icon: Icons.data_object_outlined,
            title: context.l10n.model,
            value: context.l10n.uiAgentChatInputSectionMessage,
            expanded: _modelSectionExpanded,
            onTap: () {
              setState(() {
                _modelSectionExpanded = !_modelSectionExpanded;
              });
            },
            onInfoClick: () {},
            showInfoButton: false,
          );
        }
        _cachedData = data;
        if (!data.selection.canSelectGlobal) {
          return Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              _BoundModelSelection(
                selection: data.selection,
                providers: data.providers,
              ),
              if (_thinking ?? data.thinkingSettings case final settings?)
                AgentThinkingLevelRow(
                  settings: settings,
                  onChanged: (level) => _setThinkingLevel(data, level),
                ),
              if (widget.currentChatId != null)
                _ChatModelParametersRow(
                  onTap: () => unawaited(
                    showChatModelParametersSheet(
                      context: context,
                      clients: _clients,
                      chatId: widget.currentChatId!,
                    ),
                  ),
                ),
            ],
          );
        }
        final embeddedPanelColor = colorScheme.surface.withValues(alpha: 0.42);
        return Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            _SettingsHeaderRow(
              icon: Icons.data_object_outlined,
              title: context.l10n.model,
              value: modelDisplayName(
                data.currentBinding.modelId,
                listedName: listedNameInSummaries(
                  data.summaries,
                  providerId: data.currentBinding.providerId,
                  modelId: data.currentBinding.modelId,
                ),
              ),
              expanded: _modelSectionExpanded,
              onTap: () {
                setState(() {
                  _modelSectionExpanded = !_modelSectionExpanded;
                  if (_modelSectionExpanded == false) {
                    _modelDropdownExpanded = false;
                    _expandedProviderId = null;
                  }
                });
              },
              onInfoClick: () {},
              showInfoButton: false,
            ),
            _SmoothExpandCollapse(
              expanded: _modelSectionExpanded,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 4, 8, 6),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(6),
                  child: ColoredBox(
                    color: embeddedPanelColor,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        _ModelSelectorItem(
                          clients: _clients,
                          popupContainerColor: embeddedPanelColor,
                          headerIcon: Icons.tune_outlined,
                          headerTitle:
                              context.l10n.uiAgentModelSelectorPopupHeaderTitle,
                          providers: data.providers,
                          summaries: data.summaries,
                          currentBinding: data.currentBinding,
                          expanded: _modelDropdownExpanded,
                          expandedProviderId: _expandedProviderId,
                          expandedFamilyKey: _expandedFamilyKey,
                          onExpandedChanged: (expanded) {
                            setState(() {
                              _modelDropdownExpanded = expanded;
                            });
                          },
                          onExpandedProviderChanged: (providerId) {
                            setState(() {
                              _expandedProviderId = providerId;
                              if (providerId == null) {
                                _expandedFamilyKey = null;
                              }
                            });
                          },
                          onFamilyExpandedChanged: (familyKey) {
                            setState(() {
                              _expandedFamilyKey = familyKey;
                            });
                          },
                          onSelectModel: _selectModel,
                          onManageClick: _openModelSettings,
                          onInfoClick: () {},
                          showInfoButton: false,
                        ),
                        const SizedBox(height: 2),
                        if (_thinking ?? data.thinkingSettings
                            case final settings?)
                          AgentThinkingLevelRow(
                            settings: settings,
                            onChanged: (level) =>
                                _setThinkingLevel(data, level),
                          ),
                        if (widget.currentChatId != null)
                          _ChatModelParametersRow(
                            onTap: () => unawaited(
                              showChatModelParametersSheet(
                                context: context,
                                clients: _clients,
                                chatId: widget.currentChatId!,
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

/// The thinking levels of one model on a slider, weakest first.
/// Exposed for widget tests; not meant to be reused elsewhere.
@visibleForTesting
class AgentThinkingSliderRow extends StatefulWidget {
  const AgentThinkingSliderRow({
    super.key,
    required this.stops,
    required this.stop,
    required this.offStop,
    required this.onChanged,
  });

  /// The level names, at least two; a single level is shown as a fixed note.
  final List<String> stops;
  final int stop;

  /// Whether the first stop turns thinking off.
  final bool offStop;
  final ValueChanged<int> onChanged;

  /// Test hooks for locating the track and thumb in widget tests.
  @visibleForTesting
  static const Key trackKey = ValueKey<String>('agent-thinking-track');
  @visibleForTesting
  static const Key thumbKey = ValueKey<String>('agent-thinking-thumb');

  /// Creates the mutable state for the merged thinking slider.
  @override
  State<AgentThinkingSliderRow> createState() => _AgentThinkingSliderRowState();
}

class _AgentThinkingSliderRowState extends State<AgentThinkingSliderRow>
    with TickerProviderStateMixin {
  static const Duration _morphDuration = Duration(milliseconds: 380);
  static const Duration _positionDuration = Duration(milliseconds: 160);
  static const Curve _morphCurve = Curves.easeOutCubic;
  static const Curve _switchSlideCurve = Interval(
    0,
    0.5,
    curve: Curves.easeInOutCubic,
  );
  static const Curve _switchFadeCurve = Interval(
    0.42,
    0.82,
    curve: Curves.easeInOutCubic,
  );
  static const Curve _fillRevealCurve = Interval(
    0.2,
    0.85,
    curve: Curves.easeOutCubic,
  );
  static const Curve _tickRevealCurve = Interval(
    0.45,
    0.9,
    curve: Curves.easeOutCubic,
  );
  static const Curve _thumbFadeCurve = Interval(
    0.52,
    0.8,
    curve: Curves.easeOutCubic,
  );
  static const Curve _thumbScaleCurve = Interval(
    0.5,
    1,
    curve: Curves.easeOutCubic,
  );

  late final AnimationController _morph;
  late final AnimationController _position;
  late final Listenable _animations;
  int _stop = 0;
  bool _dragging = false;

  bool get _on => !(widget.offStop && _stop == 0);

  /// Initializes the selected stop position.
  @override
  void initState() {
    super.initState();
    _stop = widget.stop;
    _morph = AnimationController(
      vsync: this,
      duration: _morphDuration,
      value: _on ? 1 : 0,
    );
    _position = AnimationController(
      vsync: this,
      value: _stop / (widget.stops.length - 1),
    );
    _animations = Listenable.merge(<Listenable>[_morph, _position]);
  }

  @override
  void dispose() {
    _morph.dispose();
    _position.dispose();
    super.dispose();
  }

  /// Syncs the stop when the resolved thinking selection changes.
  @override
  void didUpdateWidget(covariant AgentThinkingSliderRow oldWidget) {
    super.didUpdateWidget(oldWidget);
    final scaleChanged =
        oldWidget.stops.length != widget.stops.length ||
        oldWidget.offStop != widget.offStop;
    // An acknowledgement of the local selection must not restart its animation.
    final selectionChanged =
        !_dragging && oldWidget.stop != widget.stop && _stop != widget.stop;
    if (scaleChanged || selectionChanged) {
      _dragging = false;
      _stop = widget.stop;
      _syncAnimations();
    }
  }

  /// Keeps the closing knob in place and reverses the shared morph timeline.
  void _syncAnimations({bool updatePosition = true}) {
    if (updatePosition) {
      if (_on) {
        _animatePosition(_stop / (widget.stops.length - 1));
      } else {
        _position.stop();
      }
    }
    if (MediaQuery.disableAnimationsOf(context)) {
      _morph.value = _on ? 1 : 0;
    } else if (_on) {
      _morph.forward();
    } else {
      _morph.reverse();
    }
  }

  /// Moves the knob and fill together, starting from their current position.
  void _animatePosition(double fraction) {
    if (_morph.isDismissed || MediaQuery.disableAnimationsOf(context)) {
      _position.value = fraction;
      return;
    }
    _position.animateTo(
      fraction,
      duration: _positionDuration,
      curve: _morphCurve,
    );
  }

  /// Maps one track tap or drag position onto the nearest stop.
  void _applyPosition(double dx, double trackWidth) {
    final last = widget.stops.length - 1;
    // The 1.5px track border insets the positioned children, so the thumb
    // center travels between 12.5px (border + inset + half thumb) and the
    // mirrored right edge of the outer track width.
    final fraction = ((dx - 12.5) / (trackWidth - 25))
        .clamp(0.0, 1.0)
        .toDouble();
    final next = (fraction * last).round().clamp(0, last);
    if (_dragging) {
      _position.value = fraction;
    }
    if (next == _stop) {
      return;
    }
    HapticFeedback.selectionClick();
    setState(() {
      _stop = next;
    });
    _syncAnimations(updatePosition: !_dragging);
    widget.onChanged(next);
  }

  /// Settles a continuous drag onto its selected stop without another write.
  void _finishDrag() {
    if (!_dragging) {
      return;
    }
    setState(() {
      _dragging = false;
    });
    _animatePosition(_stop / (widget.stops.length - 1));
  }

  /// Builds the merged thinking toggle and quality slider row.
  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final l10n = context.l10n;
    final on = _on;
    final last = widget.stops.length - 1;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: SizedBox(
        height: 40,
        child: Row(
          children: <Widget>[
            Icon(
              Icons.psychology,
              size: 16,
              color: on
                  ? colorScheme.primary
                  : colorScheme.onSurfaceVariant.withValues(alpha: 0.7),
            ),
            const SizedBox(width: 4),
            Text('${l10n.thinkingLevelLabel}:', style: textTheme.bodySmall),
            const SizedBox(width: 6),
            AnimatedDefaultTextStyle(
              duration: _morphDuration,
              style: textTheme.bodySmall!.copyWith(
                color: on ? colorScheme.primary : colorScheme.onSurfaceVariant,
                fontWeight: on
                    ? OperitFontWeight.bold
                    : OperitFontWeight.regular,
              ),
              child: SizedBox(
                width: 64,
                child: Text(
                  widget.stops[_stop],
                  textAlign: TextAlign.end,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ),
            const SizedBox(width: 6),
            Expanded(
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final trackWidth = constraints.maxWidth;
                  final travel = trackWidth - 25;
                  return GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTapUp: (details) =>
                        _applyPosition(details.localPosition.dx, trackWidth),
                    onHorizontalDragStart: (details) {
                      setState(() {
                        _dragging = true;
                      });
                      _applyPosition(details.localPosition.dx, trackWidth);
                    },
                    onHorizontalDragUpdate: (details) {
                      if (_dragging) {
                        _applyPosition(details.localPosition.dx, trackWidth);
                      }
                    },
                    onHorizontalDragEnd: (_) => _finishDrag(),
                    onHorizontalDragCancel: _finishDrag,
                    child: Center(
                      child: AnimatedBuilder(
                        animation: _animations,
                        builder: (context, child) {
                          final progress = _morph.value;
                          final fraction = _position.value;
                          final fillReveal = _fillRevealCurve.transform(
                            progress,
                          );
                          final switchSlide = _switchSlideCurve.transform(
                            progress,
                          );
                          final switchOpacity =
                              1 - _switchFadeCurve.transform(progress);
                          final tickOpacity = _tickRevealCurve.transform(
                            progress,
                          );
                          final thumbOpacity = _thumbFadeCurve.transform(
                            progress,
                          );
                          final thumbScale = _thumbScaleCurve.transform(
                            progress,
                          );
                          final thumbLeft = 3 + fraction * travel;
                          // At the final stop the gradient reaches the inner end
                          // of the pill. Position changes share the knob's value.
                          final fillWidth =
                              (19 + fraction * (travel + 3)) * fillReveal;
                          return Container(
                            key: AgentThinkingSliderRow.trackKey,
                            height: 21,
                            width: double.infinity,
                            decoration: BoxDecoration(
                              color: colorScheme.surfaceContainerHighest,
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(
                                width: 1.5,
                                color: Color.lerp(
                                  colorScheme.outline,
                                  Colors.transparent,
                                  fillReveal,
                                )!,
                              ),
                            ),
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(999),
                              child: Stack(
                                clipBehavior: Clip.none,
                                children: <Widget>[
                                  Positioned(
                                    left: 0,
                                    top: 0,
                                    bottom: 0,
                                    child: Container(
                                      width: fillWidth,
                                      decoration: BoxDecoration(
                                        borderRadius: BorderRadius.circular(
                                          999,
                                        ),
                                        gradient: LinearGradient(
                                          begin: Alignment.centerLeft,
                                          end: Alignment.centerRight,
                                          colors: <Color>[
                                            colorScheme.primary.withValues(
                                              alpha: 0.30,
                                            ),
                                            colorScheme.primary.withValues(
                                              alpha: 0.92,
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                  // Preserve the half-width switch block. Its
                                  // slide leads the dissolve and knob reveal;
                                  // closing plays the same timeline in reverse.
                                  Positioned.fill(
                                    child: Padding(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 2,
                                        vertical: 3,
                                      ),
                                      child: Align(
                                        alignment: Alignment(
                                          -1 + switchSlide * 2,
                                          0,
                                        ),
                                        child: Opacity(
                                          opacity: switchOpacity,
                                          child: FractionallySizedBox(
                                            widthFactor: 0.5,
                                            child: Container(
                                              decoration: BoxDecoration(
                                                color: colorScheme.primary
                                                    .withValues(alpha: 0.55),
                                                borderRadius:
                                                    BorderRadius.circular(5),
                                              ),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                  for (var j = 0; j <= last; j++)
                                    Positioned(
                                      left: 11 + (j / last) * travel - 2,
                                      // Centered in the 18px border-inset track.
                                      top: 7,
                                      child: Opacity(
                                        opacity: tickOpacity,
                                        child: Container(
                                          width: 4,
                                          height: 4,
                                          decoration: BoxDecoration(
                                            color: j / last <= fraction
                                                ? colorScheme.onSurfaceVariant
                                                : colorScheme.outlineVariant,
                                            shape: BoxShape.circle,
                                          ),
                                        ),
                                      ),
                                    ),
                                  // The knob emerges after the switch starts
                                  // dissolving, and stays in place as it closes.
                                  Positioned(
                                    key: AgentThinkingSliderRow.thumbKey,
                                    left: thumbLeft,
                                    top: 1,
                                    child: AnimatedScale(
                                      scale: _dragging ? 1.14 : 1.0,
                                      duration: const Duration(
                                        milliseconds: 120,
                                      ),
                                      curve: Curves.easeOutCubic,
                                      child: Transform.scale(
                                        scale: thumbScale,
                                        child: Opacity(
                                          opacity: thumbOpacity,
                                          child: Container(
                                            width: 16,
                                            height: 16,
                                            decoration: BoxDecoration(
                                              color:
                                                  colorScheme.onSurfaceVariant,
                                              shape: BoxShape.circle,
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Displays all actual sender models and explains where fixed selections are edited.
class _BoundModelSelection extends StatelessWidget {
  /// Creates a read-only model projection for a bound conversation.
  const _BoundModelSelection({
    required this.selection,
    required this.providers,
  });

  final ChatModelSelection selection;
  final List<core_proxy.ProviderProfile> providers;

  /// Shows provider-scoped bindings without offering an ineffective global switch.
  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text(
            'Current conversation model',
            style: TextStyle(fontWeight: OperitFontWeight.bold),
          ),
          for (final participant in selection.participants) ...[
            const SizedBox(height: 8),
            Text(
              context.l10n.uiAgentModelSelectorPopupChildren(
                (participant.name).toString(),
                (participant.followsGlobal).toString(),
              ),
            ),
            Text(
              modelDisplayName(
                participant.binding.modelId,
                listedName: listedNameInProfiles(
                  providers,
                  providerId: participant.binding.providerId,
                  modelId: participant.binding.modelId,
                ),
              ),
            ),
            Text(
              providers
                      .where(
                        (provider) =>
                            provider.id == participant.binding.providerId,
                      )
                      .singleOrNull
                      ?.name ??
                  participant.binding.providerId,
            ),
          ],
          const SizedBox(height: 8),
          Text(context.l10n.uiAgentModelSelectorPopupChildren2),
        ],
      ),
    );
  }
}

class _AgentModelSelectorData {
  const _AgentModelSelectorData({
    required this.providers,
    required this.summaries,
    required this.thinkingSettings,
    required this.selection,
  });

  final ChatModelSelection selection;
  final List<core_proxy.ProviderProfile> providers;

  /// Settings each configured model runs with, catalog values included.
  final List<core_proxy.ProviderModelSummary> summaries;

  /// Requires an actual single model before exposing controls for that model.
  core_proxy.FunctionModelBinding get currentBinding =>
      selection.singleBinding ??
      (throw StateError('Conversation uses multiple models.'));

  /// The chat model's thinking levels and the level it uses.
  final core_proxy.ModelThinkingSettings? thinkingSettings;
}

/// Families larger than this are not expanded inline in the picker. A family
/// this big (OpenRouter's Other is 368) is opened as a flat virtualized list
/// instead, so the picker never builds hundreds of rows at once.
const int modelPickerFamilyCap = 50;

/// Whether a family of [count] models must open as a flat list, not inline.
bool modelFamilyNeedsFlatList(int count) => count > modelPickerFamilyCap;

/// A request to show one provider's models as a flat virtualized list:
/// one family, the saved list, or the whole provider.
class FlatModelRequest {
  const FlatModelRequest({
    required this.providerId,
    this.family,
    this.savedOnly = false,
  });

  final String providerId;
  final String? family;
  final bool savedOnly;
}

/// One flat picker result: a model with its provider and summary.
class PickerModelEntry {
  const PickerModelEntry({
    required this.provider,
    required this.model,
    required this.summary,
    this.saved = false,
  });

  final core_proxy.ProviderProfile provider;
  final core_proxy.ModelProfile model;
  final core_proxy.ProviderModelSummary? summary;

  /// Whether the model is covered by its provider's active saved filter.
  final bool saved;
}

/// A lazily built flat list of picker models. Only rows near the viewport
/// are built, so a 439-model provider scrolls smoothly. Used for search
/// results and for giant families (Other, 368) that are not expanded inline.
class ModelPickerFlatList extends StatelessWidget {
  const ModelPickerFlatList({
    super.key,
    required this.entries,
    required this.selectedProviderId,
    required this.selectedModelId,
    required this.onSelect,
  });

  final List<PickerModelEntry> entries;
  final String selectedProviderId;
  final String selectedModelId;
  final void Function(
    core_proxy.ProviderProfile provider,
    core_proxy.ModelProfile model,
  )
  onSelect;

  @override
  Widget build(BuildContext context) {
    final textTheme = Theme.of(context).textTheme;
    final colorScheme = Theme.of(context).colorScheme;
    return ListView.builder(
      padding: const EdgeInsets.symmetric(vertical: 2),
      itemCount: entries.length,
      cacheExtent: 250,
      itemBuilder: (context, index) {
        final entry = entries[index];
        return Row(
          children: <Widget>[
            SizedBox(
              width: 64,
              child: Text(
                entry.provider.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: textTheme.labelSmall?.copyWith(
                  color: colorScheme.onSurfaceVariant,
                  fontWeight: entry.saved ? OperitFontWeight.bold : null,
                ),
              ),
            ),
            if (entry.saved)
              Padding(
                padding: const EdgeInsets.only(right: 2),
                child: Icon(
                  Icons.bookmark_rounded,
                  size: 11,
                  color: colorScheme.primary,
                ),
              ),
            Expanded(
              child: _ModelNameRow(
                model: entry.model,
                summary: entry.summary,
                selected:
                    entry.provider.id == selectedProviderId &&
                    entry.model.id == selectedModelId,
                onTap: () => onSelect(entry.provider, entry.model),
              ),
            ),
          ],
        );
      },
    );
  }
}

/// The chat model's thinking control: its levels on a slider, a note when there is
/// nothing to move between, or nothing when requests cannot change how it thinks.
class AgentThinkingLevelRow extends StatelessWidget {
  const AgentThinkingLevelRow({
    super.key,
    required this.settings,
    required this.onChanged,
  });

  final core_proxy.ModelThinkingSettings settings;
  final ValueChanged<core_proxy.ThinkingLevel> onChanged;

  /// Builds the control that fits the levels the model offers.
  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final levels = settings.levels;
    if (levels.isEmpty) {
      return thinkingAlwaysOn(settings.spec)
          ? _ThinkingNoteRow(text: l10n.thinkingAlwaysOn)
          : const SizedBox.shrink();
    }
    if (levels.length == 1) {
      return _ThinkingNoteRow(text: _levelStopLabel(levels.single));
    }
    final index = levels.indexWhere(
      (option) => option.level == settings.current,
    );
    if (index < 0) {
      // Inconsistent data degrades to the first offered level, never a
      // build-time crash that takes the whole picker down.
      return AgentThinkingSliderRow(
        stops: <String>[for (final option in levels) _levelStopLabel(option)],
        stop: 0,
        offStop: levels.first.level == core_proxy.ThinkingLevel.off,
        onChanged: (stop) => onChanged(levels[stop].level),
      );
    }
    return AgentThinkingSliderRow(
      stops: <String>[for (final option in levels) _levelStopLabel(option)],
      stop: index,
      offStop: levels.first.level == core_proxy.ThinkingLevel.off,
      onChanged: (stop) => onChanged(levels[stop].level),
    );
  }
}

/// Names one level on the slider, with the tokens a budget level asks for.
String _levelStopLabel(core_proxy.ThinkingLevelOption option) {
  final name = thinkingLevelName(option.level);
  final budget = option.budgetTokens;
  return budget == null ? name : '$name ${thinkingBudgetText(budget)}';
}

/// Opens the per-chat model-parameter overrides for the current chat.
class _ChatModelParametersRow extends StatelessWidget {
  const _ChatModelParametersRow({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final l10n = context.l10n;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: SizedBox(
        height: 40,
        child: InkWell(
          onTap: onTap,
          child: Row(
            children: <Widget>[
              Icon(Icons.tune, size: 16, color: colorScheme.primary),
              const SizedBox(width: 4),
              Text(
                l10n.settingsModelChatParameters,
                style: textTheme.bodySmall,
              ),
              const Spacer(),
              Icon(
                Icons.chevron_right,
                size: 16,
                color: colorScheme.onSurfaceVariant,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// A thinking row with a fixed value instead of a slider.
class _ThinkingNoteRow extends StatelessWidget {
  const _ThinkingNoteRow({required this.text});

  final String text;

  /// Builds the row in the slider row's place and spacing.
  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final l10n = context.l10n;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: SizedBox(
        height: 40,
        child: Row(
          children: <Widget>[
            Icon(Icons.psychology, size: 16, color: colorScheme.primary),
            const SizedBox(width: 4),
            Text('${l10n.thinkingLevelLabel}:', style: textTheme.bodySmall),
            const SizedBox(width: 6),
            Text(
              text,
              style: textTheme.bodySmall!.copyWith(
                color: colorScheme.primary,
                fontWeight: OperitFontWeight.bold,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Sets the chat model's thinking level, `null` when it could not be set; the user
/// is told why.
Future<core_proxy.ModelThinkingSettings?> _setChatThinkingLevel(
  BuildContext context,
  GeneratedCoreProxyClients clients,
  _AgentModelSelectorData data,
  core_proxy.ThinkingLevel level,
  String? chatId,
) async {
  final messenger = ScaffoldMessenger.of(context);
  final failed = context.l10n.failed;
  try {
    final current = await ToolPkgChatUiCatalog(
      clients: clients,
    ).loadModelSelection(chatId: chatId);
    final binding = current.singleBinding;
    if (binding == null ||
        binding.providerId != data.currentBinding.providerId ||
        binding.modelId != data.currentBinding.modelId) {
      throw StateError(
        AppLocalizationContext.current.uiAgentModelSelectorPopupMessage,
      );
    }
    return await clients.preferencesModelConfigManager.setThinkingLevelForModel(
      providerId: data.currentBinding.providerId,
      modelId: data.currentBinding.modelId,
      level: level,
    );
  } catch (error) {
    messenger.showSnackBar(SnackBar(content: Text('$failed: $error')));
    return null;
  }
}

class _ModelSelectorItem extends StatefulWidget {
  const _ModelSelectorItem({
    required this.clients,
    required this.popupContainerColor,
    this.headerIcon = Icons.data_object_outlined,
    this.headerTitle,
    required this.providers,
    required this.summaries,
    required this.currentBinding,
    required this.expanded,
    required this.expandedProviderId,
    required this.expandedFamilyKey,
    required this.onExpandedChanged,
    required this.onExpandedProviderChanged,
    required this.onFamilyExpandedChanged,
    required this.onSelectModel,
    required this.onManageClick,
    required this.onInfoClick,
    this.showChevron = true,
    this.showInfoButton = true,
    this.manageInHeader = false,
    this.transitionAnimation,
  });

  final GeneratedCoreProxyClients clients;
  final Color popupContainerColor;
  final IconData headerIcon;
  final String? headerTitle;
  final List<core_proxy.ProviderProfile> providers;
  final List<core_proxy.ProviderModelSummary> summaries;
  final core_proxy.FunctionModelBinding currentBinding;
  final bool expanded;
  final String? expandedProviderId;
  final String? expandedFamilyKey;
  final ValueChanged<bool> onExpandedChanged;
  final ValueChanged<String?> onExpandedProviderChanged;
  final ValueChanged<String?> onFamilyExpandedChanged;
  final void Function(
    core_proxy.ProviderProfile provider,
    core_proxy.ModelProfile model,
  )
  onSelectModel;
  final VoidCallback onManageClick;
  final VoidCallback onInfoClick;
  final bool showChevron;
  final bool showInfoButton;
  final bool manageInHeader;
  final Animation<double>? transitionAnimation;


  @override
  State<_ModelSelectorItem> createState() => _ModelSelectorItemState();
}

/// Owns the picker's search, filter chips, saved-filter state, and the flat
/// list shown for search results and giant families.
class _ModelSelectorItemState extends State<_ModelSelectorItem> {
  final _searchController = TextEditingController();
  String _searchQuery = '';
  Timer? _searchTimer;

  /// Summaries grouped by provider, rebuilt only when the summaries list
  /// instance changes. Grouping once is O(summaries); calling
  /// providerModelSummaryMap per provider inside _flatEntries rescanned
  /// every summary for every provider on every keystroke rebuild.
  List<core_proxy.ProviderModelSummary>? _summaryCacheSource;
  Map<String, Map<String, core_proxy.ProviderModelSummary>>
  _summaryMapsByProvider =
      <String, Map<String, core_proxy.ProviderModelSummary>>{};
  final Set<ModelFilterCapability> _liveCapabilities =
      <ModelFilterCapability>{};
  bool _freeOnly = false;
  int? _minContextTokens;
  bool _savedOnly = false;

  /// A giant family (or saved list) opened as a flat list instead of inline.
  FlatModelRequest? _flatRequest;

  /// Each provider's saved filters, loaded from the Core preference store.
  Map<String, ProviderModelFilterSet> _filterSets =
      <String, ProviderModelFilterSet>{};

  @override
  void initState() {
    super.initState();
    unawaited(_loadFilterSets());
  }

  @override
  void didUpdateWidget(covariant _ModelSelectorItem oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_sameProviderIds(oldWidget.providers, widget.providers)) {
      unawaited(_loadFilterSets());
    }
  }

  @override
  void dispose() {
    _searchTimer?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  /// Applies the search text after a short pause, matching the Settings
  /// model search, so typing does not refilter every provider's models
  /// on every keystroke.
  void _onSearchChanged(String value) {
    _searchTimer?.cancel();
    _searchTimer = Timer(const Duration(milliseconds: 150), () {
      if (!mounted) {
        return;
      }
      setState(() {
        _searchQuery = value;
        if (value.trim().isNotEmpty) {
          _flatRequest = null;
        }
      });
    });
  }

  /// The summary map for [providerId], from the one-pass grouping cache.
  Map<String, core_proxy.ProviderModelSummary> _summaryMapFor(
    String providerId,
  ) {
    if (!identical(_summaryCacheSource, widget.summaries)) {
      _summaryCacheSource = widget.summaries;
      final grouped =
          <String, Map<String, core_proxy.ProviderModelSummary>>{};
      for (final summary in widget.summaries) {
        grouped.putIfAbsent(
          summary.providerId,
          () => <String, core_proxy.ProviderModelSummary>{},
        )[summary.modelId] = summary;
      }
      _summaryMapsByProvider = grouped;
    }
    return _summaryMapsByProvider[providerId] ??
        const <String, core_proxy.ProviderModelSummary>{};
  }

  static bool _sameProviderIds(
    List<core_proxy.ProviderProfile> left,
    List<core_proxy.ProviderProfile> right,
  ) {
    if (left.length != right.length) {
      return false;
    }
    for (var i = 0; i < left.length; i++) {
      if (left[i].id != right[i].id) {
        return false;
      }
    }
    return true;
  }

  /// Loads every provider's saved filters so the picker can show saved lists
  /// first and offer a Saved-only search.
  Future<void> _loadFilterSets() async {
    final store = ModelFilterStore.withClients(widget.clients);
    final sets = <String, ProviderModelFilterSet>{};
    for (final provider in widget.providers) {
      sets[provider.id] = await store.load(provider.id);
    }
    if (mounted) {
      setState(() => _filterSets = sets);
    }
  }

  bool get _searching =>
      _searchQuery.trim().isNotEmpty ||
      _liveCapabilities.isNotEmpty ||
      _freeOnly ||
      _minContextTokens != null ||
      _savedOnly;

  bool get _anySavedFilter =>
      _filterSets.values.any((set) => set.active != null);

  /// The live filter from the chips, for matching models.
  SavedModelFilter get _liveFilter => SavedModelFilter(
    id: '',
    name: '',
    capabilities: _liveCapabilities,
    freeOnly: _freeOnly,
    minContextTokens: _minContextTokens,
  );

  /// The flat results for the current search, chips, or flat request:
  /// matching models across all providers, saved models first.
  List<PickerModelEntry> _flatEntries() {
    const noCapabilities = core_proxy.ModelCapabilities(
      directImage: false,
      directAudio: false,
      directVideo: false,
      toolCall: false,
    );
    final entries = <PickerModelEntry>[];
    for (final provider in widget.providers) {
      final request = _flatRequest;
      if (request != null && request.providerId != provider.id) {
        continue;
      }
      final activeSaved = _filterSets[provider.id]?.active;
      final summaryByKey = _summaryMapFor(provider.id);
      for (final model in provider.models) {
        if (model.hiddenFromPicker &&
            !(provider.id == widget.currentBinding.providerId &&
                model.id == widget.currentBinding.modelId)) {
          continue;
        }
        final summary = summaryByKey[model.id];
        if (request != null) {
          if (request.savedOnly) {
            if (activeSaved == null ||
                !_modelCoveredBySavedFilter(
                  provider: provider,
                  model: model,
                  summary: summary,
                  filter: activeSaved,
                )) {
              continue;
            }
          } else if (request.family != null) {
            if ((_modelFamilyOf(model.id) ?? 'Other') != request.family) {
              continue;
            }
          }
        }
        final saved = activeSaved != null &&
            _modelCoveredBySavedFilter(
              provider: provider,
              model: model,
              summary: summary,
              filter: activeSaved,
            );
        if (_savedOnly && !saved) {
          continue;
        }
        if (!modelMatchesSavedFilter(
          modelId: model.id,
          displayName: modelDisplayName(
            model.id,
            listedName: model.listed?.name,
          ),
          providerName: provider.name,
          capabilities: summary?.capabilities ?? noCapabilities,
          thinkingSupported: summary?.thinking.supported ?? false,
          contextTokens: summary?.context.maxContextTokens,
          contextLabel: _formatContextChip(summary?.context.maxContextTokens),
          free: modelIsFree(model),
          custom: model.custom,
          unavailable: model.unavailable,
          hiddenFromPicker: model.hiddenFromPicker,
          query: _searchQuery,
          filter: _liveFilter,
        )) {
          continue;
        }
        entries.add(
          PickerModelEntry(
            provider: provider,
            model: model,
            summary: summary,
            saved: saved,
          ),
        );
      }
    }
    entries.sort((a, b) => (b.saved ? 1 : 0) - (a.saved ? 1 : 0));
    return entries;
  }

  /// Whether one model is covered by a provider's active saved filter.
  bool _modelCoveredBySavedFilter({
    required core_proxy.ProviderProfile provider,
    required core_proxy.ModelProfile model,
    required core_proxy.ProviderModelSummary? summary,
    required SavedModelFilter filter,
  }) {
    const noCapabilities = core_proxy.ModelCapabilities(
      directImage: false,
      directAudio: false,
      directVideo: false,
      toolCall: false,
    );
    return modelMatchesSavedFilter(
      modelId: model.id,
      displayName: modelDisplayName(model.id, listedName: model.listed?.name),
      providerName: provider.name,
      capabilities: summary?.capabilities ?? noCapabilities,
      thinkingSupported: summary?.thinking.supported ?? false,
      contextTokens: summary?.context.maxContextTokens,
      contextLabel: _formatContextChip(summary?.context.maxContextTokens),
      free: modelIsFree(model),
      custom: model.custom,
      unavailable: model.unavailable,
      hiddenFromPicker: model.hiddenFromPicker,
      query: '',
      filter: filter,
    );
  }

  void _toggleFilterCapability(ModelFilterCapability capability) {
    setState(() {
      if (!_liveCapabilities.remove(capability)) {
        _liveCapabilities.add(capability);
      }
    });
  }

  /// The flat virtualized results for the current search, chips, or flat
  /// request, with a no-results state. Saved models sort first.
  Widget _buildFlatResults() {
    final entries = _flatEntries();
    if (entries.isEmpty) {
      return Padding(
        key: const ValueKey<String>('picker-model-search-no-results'),
        padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(
              Icons.search_off_rounded,
              size: 28,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
            const SizedBox(height: 8),
            Text(
              'No matching models',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
          ],
        ),
      );
    }
    final screenHeight = MediaQuery.sizeOf(context).height;
    return SizedBox(
      height: (screenHeight * 0.52).clamp(300.0, 560.0).toDouble(),
      child: ModelPickerFlatList(
        entries: entries,
        selectedProviderId: widget.currentBinding.providerId,
        selectedModelId: widget.currentBinding.modelId,
        onSelect: widget.onSelectModel,
      ),
    );
  }

  /// The search box and filter chips shown above the provider list.
  Widget _buildSearchAndFilters() {
    final colorScheme = Theme.of(context).colorScheme;
    Widget chip(String label, bool selected, VoidCallback onSelected) {
      return FilterChip(
        label: Text(label),
        selected: selected,
        onSelected: (_) => onSelected(),
        visualDensity: VisualDensity.compact,
        materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        TextField(
          key: const ValueKey<String>('picker-model-search-field'),
          controller: _searchController,
          onChanged: _onSearchChanged,
          decoration: InputDecoration(
            hintText: 'Search models',
            prefixIcon: const Icon(Icons.search_rounded),
            suffixIcon: _searchQuery.isEmpty
                ? null
                : IconButton(
                    key: const ValueKey<String>('picker-model-search-clear'),
                    icon: const Icon(Icons.clear_rounded),
                    tooltip: 'Clear search',
                    onPressed: () {
                      _searchTimer?.cancel();
                      _searchController.clear();
                      setState(() => _searchQuery = '');
                    },
                  ),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(12),
              borderSide: BorderSide(
                color: colorScheme.outlineVariant.withValues(alpha: 0.18),
              ),
            ),
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 12,
              vertical: 8,
            ),
          ),
        ),
        const SizedBox(height: 6),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: <Widget>[
              chip(
                'Tools',
                _liveCapabilities.contains(ModelFilterCapability.tools),
                () => _toggleFilterCapability(ModelFilterCapability.tools),
              ),
              const SizedBox(width: 6),
              chip(
                'Vision',
                _liveCapabilities.contains(ModelFilterCapability.image),
                () => _toggleFilterCapability(ModelFilterCapability.image),
              ),
              const SizedBox(width: 6),
              chip(
                'Audio',
                _liveCapabilities.contains(ModelFilterCapability.audio),
                () => _toggleFilterCapability(ModelFilterCapability.audio),
              ),
              const SizedBox(width: 6),
              chip(
                'Video',
                _liveCapabilities.contains(ModelFilterCapability.video),
                () => _toggleFilterCapability(ModelFilterCapability.video),
              ),
              const SizedBox(width: 6),
              chip(
                'Thinking',
                _liveCapabilities.contains(ModelFilterCapability.thinking),
                () => _toggleFilterCapability(ModelFilterCapability.thinking),
              ),
              const SizedBox(width: 6),
              chip('Free', _freeOnly, () {
                setState(() => _freeOnly = !_freeOnly);
              }),
              const SizedBox(width: 6),
              chip('128K+', _minContextTokens == 131072, () {
                setState(
                  () => _minContextTokens = _minContextTokens == 131072
                      ? null
                      : 131072,
                );
              }),
              const SizedBox(width: 6),
              chip('1M+', _minContextTokens == 1000000, () {
                setState(
                  () => _minContextTokens = _minContextTokens == 1000000
                      ? null
                      : 1000000,
                );
              }),
              if (_anySavedFilter) ...<Widget>[
                const SizedBox(width: 6),
                chip('Saved only', _savedOnly, () {
                  setState(() => _savedOnly = !_savedOnly);
                }),
              ],
            ],
          ),
        ),
      ],
    );
  }

  /// Builds the model selector header and inline provider list.
  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final currentProvider = widget.providers
        .where((provider) => provider.id == widget.currentBinding.providerId)
        .firstOrNull;
    final currentModel = currentProvider?.models
        .where((model) => model.id == widget.currentBinding.modelId)
        .firstOrNull;
    return Column(
      children: <Widget>[
        if (widget.manageInHeader && currentProvider != null && currentModel != null)
          _StaggeredReveal(
            animation: widget.transitionAnimation,
            index: 1,
            child: _CurrentModelLine(
              provider: currentProvider,
              model: currentModel,
              onManageClick: widget.onManageClick,
            ),
          )
        else
          _SettingsHeaderRow(
            icon: widget.headerIcon,
            title: (widget.headerTitle ?? context.l10n.uiAgentModelSelectorPopupTitle),
            value: modelDisplayName(
              widget.currentBinding.modelId,
              listedName: listedNameInSummaries(
                widget.summaries,
                providerId: widget.currentBinding.providerId,
                modelId: widget.currentBinding.modelId,
              ),
            ),
            expanded: widget.expanded,
            onTap: () => widget.onExpandedChanged(!widget.expanded),
            onInfoClick: widget.onInfoClick,
            showChevron: widget.showChevron,
            showInfoButton: widget.showInfoButton,
            trailing: widget.manageInHeader
                ? _ManageIconButton(onPressed: widget.onManageClick)
                : null,
          ),
        _SmoothExpandCollapse(
          expanded: widget.expanded,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(8, 2, 8, 6),
            child: Column(
              children: <Widget>[
                if (widget.providers.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: Text(
                      context.l10n.uiAgentModelSelectorPopupChild2,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: colorScheme.onSurfaceVariant,
                      ),
                    ),
                  )
                else ...<Widget>[
                  _buildSearchAndFilters(),
                  const SizedBox(height: 4),
                  if (_flatRequest != null)
                    Align(
                      alignment: Alignment.centerLeft,
                      child: ActionChip(
                        key: const ValueKey<String>(
                          'picker-flat-back',
                        ),
                        avatar: const Icon(Icons.arrow_back_rounded, size: 16),
                        label: Text(
                          _flatRequest!.savedOnly
                              ? 'Saved list'
                              : _flatRequest!.family ?? 'All models',
                        ),
                        onPressed: () {
                          setState(() => _flatRequest = null);
                        },
                        visualDensity: VisualDensity.compact,
                        materialTapTargetSize:
                            MaterialTapTargetSize.shrinkWrap,
                      ),
                    ),
                  if (_searching || _flatRequest != null)
                    _buildFlatResults()
                  else
                    for (var i = 0; i < widget.providers.length; i++)
                      _StaggeredReveal(
                        animation: widget.transitionAnimation,
                        index: 2 + i,
                        child: AgentModelProviderRow(
                          provider: widget.providers[i],
                          clients: widget.clients,
                          pluginPackageName: ProviderLogo.pluginPackageOf(
                            widget.providers[i].providerTypeId,
                          ),
                          summaries: widget.summaries,
                          selected:
                              widget.providers[i].id ==
                                  widget.currentBinding.providerId &&
                              widget.providers[i].models.any(
                                (model) =>
                                    model.id == widget.currentBinding.modelId,
                              ),
                          selectedProviderId: widget.currentBinding.providerId,
                          selectedModelId: widget.currentBinding.modelId,
                          expanded:
                              widget.expandedProviderId ==
                              widget.providers[i].id,
                          expandedFamilyKey: widget.expandedFamilyKey,
                          onExpandedChanged: widget.onExpandedProviderChanged,
                          onFamilyExpandedChanged:
                              widget.onFamilyExpandedChanged,
                          onSelectModel: widget.onSelectModel,
                          savedFilter:
                              _filterSets[widget.providers[i].id]?.active,
                          onShowFlat: (request) {
                            setState(() => _flatRequest = request);
                          },
                        ),
                      ),
                ],
                if (!widget.manageInHeader) ...[
                  const SizedBox(height: 4),
                  Align(
                    alignment: Alignment.center,
                    child: ThemeComposerTactilePress(
                      pressScale: 0.95,
                      child: InkWell(
                        mouseCursor: SystemMouseCursors.click,
                        borderRadius: BorderRadius.circular(4),
                        hoverColor: colorScheme.primary.withValues(alpha: 0.08),
                        splashColor: colorScheme.primary.withValues(
                          alpha: 0.12,
                        ),
                        highlightColor: colorScheme.primary.withValues(
                          alpha: 0.06,
                        ),
                        onTap: () {
                          HapticFeedback.lightImpact();
                          widget.onManageClick();
                        },
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 8,
                            vertical: 4,
                          ),
                          child: Text(
                            context.l10n.uiAgentModelSelectorPopupChild3,
                            style: textTheme.bodySmall?.copyWith(
                              color: colorScheme.primary,
                              fontWeight: OperitFontWeight.bold,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// One flat provider row in the directory tree and its family/model children.
class AgentModelProviderRow extends StatelessWidget {
  const AgentModelProviderRow({
    super.key,
    required this.provider,
    required this.clients,
    required this.pluginPackageName,
    required this.summaries,
    required this.selected,
    required this.selectedProviderId,
    required this.selectedModelId,
    required this.expanded,
    required this.expandedFamilyKey,
    required this.onExpandedChanged,
    required this.onFamilyExpandedChanged,
    required this.onSelectModel,
    this.savedFilter,
    this.onShowFlat,
  });

  final core_proxy.ProviderProfile provider;

  /// The Core connection a plugin package's logo is read through, and the package
  /// behind this provider when a plugin registers it.
  final GeneratedCoreProxyClients clients;
  final String? pluginPackageName;

  /// Settings each configured model runs with, catalog values included.
  final List<core_proxy.ProviderModelSummary> summaries;
  final bool selected;
  final String selectedProviderId;
  final String selectedModelId;
  final bool expanded;
  final String? expandedFamilyKey;
  final ValueChanged<String?> onExpandedChanged;
  final ValueChanged<String?> onFamilyExpandedChanged;
  final void Function(
    core_proxy.ProviderProfile provider,
    core_proxy.ModelProfile model,
  )
  onSelectModel;

  /// This provider's active saved filter, if one is saved in Settings.
  final SavedModelFilter? savedFilter;

  /// Opens one family (or the saved list) as a flat virtualized list instead
  /// of expanding hundreds of rows inline.
  final ValueChanged<FlatModelRequest>? onShowFlat;

  /// Models shown in the picker: hidden models stay out, except the one
  /// currently selected, which must remain visible where it is in use.
  List<core_proxy.ModelProfile> get _visibleModels {
    return <core_proxy.ModelProfile>[
      for (final model in provider.models)
        if (!model.hiddenFromPicker ||
            (provider.id == selectedProviderId &&
                model.id == selectedModelId))
          model,
    ];
  }

  /// The models covered by this provider's active saved filter, in order.
  List<core_proxy.ModelProfile> get _savedModels {
    final filter = savedFilter;
    if (filter == null || filter.isEmpty) {
      return const <core_proxy.ModelProfile>[];
    }
    const noCapabilities = core_proxy.ModelCapabilities(
      directImage: false,
      directAudio: false,
      directVideo: false,
      toolCall: false,
    );
    final summaryByKey = providerModelSummaryMap(summaries, provider.id);
    return <core_proxy.ModelProfile>[
      for (final model in _visibleModels)
        if (modelMatchesSavedFilter(
          modelId: model.id,
          displayName: modelDisplayName(
            model.id,
            listedName: model.listed?.name,
          ),
          providerName: provider.name,
          capabilities: summaryByKey[model.id]?.capabilities ?? noCapabilities,
          thinkingSupported:
              summaryByKey[model.id]?.thinking.supported ?? false,
          contextTokens: summaryByKey[model.id]?.context.maxContextTokens,
          contextLabel: _formatContextChip(
            summaryByKey[model.id]?.context.maxContextTokens,
          ),
          free: modelIsFree(model),
          custom: model.custom,
          unavailable: model.unavailable,
          hiddenFromPicker: model.hiddenFromPicker,
          query: '',
          filter: filter,
        ))
          model,
    ];
  }

  /// Builds one flat provider row plus its expandable family sections.
  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    final models = _visibleModels;
    final hasMultipleModels = models.length > 1;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        ThemeComposerTactilePress(
          pressScale: 0.96,
          child: InkWell(
            borderRadius: BorderRadius.circular(6),
            hoverColor: colorScheme.onSurface.withValues(alpha: 0.08),
            splashColor: colorScheme.onSurface.withValues(alpha: 0.05),
            highlightColor: colorScheme.onSurface.withValues(alpha: 0.06),
            onTap: () {
              if (hasMultipleModels) {
                HapticFeedback.selectionClick();
                onExpandedChanged(expanded ? null : provider.id);
              } else if (models.isNotEmpty) {
                HapticFeedback.lightImpact();
                onSelectModel(provider, models.first);
              } else {
                HapticFeedback.selectionClick();
                onExpandedChanged(expanded ? null : provider.id);
              }
            },
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 200),
              curve: Curves.easeOutCubic,
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: selected
                    ? colorScheme.primary.withValues(alpha: 0.10)
                    : expanded
                    ? colorScheme.onSurface.withValues(alpha: 0.06)
                    : Colors.transparent,
                borderRadius: BorderRadius.circular(6),
                border: Border.all(
                  color: expanded && !selected
                      ? colorScheme.outlineVariant.withValues(alpha: 0.35)
                      : Colors.transparent,
                ),
              ),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 22),
                child: Row(
                  children: <Widget>[
                    ProviderLogo(
                      providerTypeId: provider.providerTypeId,
                      fallbackName: provider.name,
                      size: 16,
                      clients: clients,
                      pluginPackageName: pluginPackageName,
                    ),
                    const SizedBox(width: 7),
                    Expanded(
                      child: Text(
                        provider.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: textTheme.bodySmall!.copyWith(
                          color: selected
                              ? colorScheme.primary
                              : colorScheme.onSurface,
                          fontWeight: OperitFontWeight.bold,
                        ),
                      ),
                    ),
                    const SizedBox(width: 4),
                    if (savedFilter != null && _savedModels.isNotEmpty) ...<Widget>[
                      Icon(
                        Icons.bookmark_rounded,
                        size: 12,
                        color: colorScheme.primary,
                      ),
                      const SizedBox(width: 2),
                      Text(
                        '${_savedModels.length} saved',
                        style: textTheme.labelSmall!.copyWith(
                          color: colorScheme.primary,
                          fontWeight: OperitFontWeight.bold,
                        ),
                      ),
                      const SizedBox(width: 4),
                    ],
                    if (hasMultipleModels) ...<Widget>[
                      Text(
                        '${models.length}',
                        style: textTheme.labelSmall!.copyWith(
                          color: expanded
                              ? colorScheme.primary
                              : colorScheme.onSurfaceVariant,
                          fontWeight: expanded
                              ? OperitFontWeight.bold
                              : OperitFontWeight.regular,
                        ),
                      ),
                      const SizedBox(width: 2),
                      _AnimatedChevron(
                        expanded: expanded,
                        size: 14,
                        color: expanded
                            ? colorScheme.primary
                            : colorScheme.onSurfaceVariant,
                      ),
                    ] else ...<Widget>[
                      Flexible(
                        child: Text(
                          models.isEmpty
                              ? provider.providerTypeId
                              : models.first.id,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: textTheme.labelSmall!.copyWith(
                            color: colorScheme.onSurfaceVariant,
                          ),
                        ),
                      ),
                      if (selected) ...<Widget>[
                        const SizedBox(width: 4),
                        Icon(Icons.check, size: 12, color: colorScheme.primary),
                      ],
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
        if (hasMultipleModels)
          _SmoothExpandCollapse(
            expanded: expanded,
            builder: (context, anim) => Container(
              margin: const EdgeInsets.only(left: 10, top: 2, bottom: 2),
              decoration: BoxDecoration(
                border: Border(
                  left: BorderSide(
                    color: colorScheme.primary.withValues(alpha: 0.24),
                    width: 1.5,
                  ),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  ..._savedSection(context, anim),
                  ..._familySections(context, anim),
                ],
              ),
            ),
          ),
      ],
    );
  }

  /// Returns the settings one of this provider's models runs with.
  core_proxy.ProviderModelSummary? _summaryFor(core_proxy.ModelProfile model) {
    return summaries
        .where(
          (summary) =>
              summary.providerId == provider.id && summary.modelId == model.id,
        )
        .firstOrNull;
  }

  /// The saved-list section shown first when this provider has an active
  /// saved filter: the saved models, capped, with a Show all that opens them
  /// as a flat list.
  List<Widget> _savedSection(
    BuildContext context,
    Animation<double> expandAnimation,
  ) {
    final saved = _savedModels;
    if (saved.isEmpty) {
      return const <Widget>[];
    }
    final shown = saved.length > modelPickerFamilyCap
        ? saved.sublist(0, modelPickerFamilyCap)
        : saved;
    return <Widget>[
      Padding(
        padding: const EdgeInsets.only(left: 10, top: 2, bottom: 2),
        child: Text(
          'Saved list · ${saved.length}',
          style: Theme.of(context).textTheme.labelSmall?.copyWith(
            color: Theme.of(context).colorScheme.primary,
            fontWeight: OperitFontWeight.bold,
          ),
        ),
      ),
      Padding(
        padding: const EdgeInsets.only(left: 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            for (var i = 0; i < shown.length; i++)
              _StaggeredReveal(
                animation: expandAnimation,
                index: i,
                child: _ModelNameRow(
                  model: shown[i],
                  summary: _summaryFor(shown[i]),
                  selected:
                      provider.id == selectedProviderId &&
                      shown[i].id == selectedModelId,
                  onTap: () => onSelectModel(provider, shown[i]),
                ),
              ),
            if (saved.length > shown.length)
              _ShowAllRow(
                label: 'Show all ${saved.length} saved',
                onTap: () => onShowFlat?.call(
                  FlatModelRequest(providerId: provider.id, savedOnly: true),
                ),
              ),
          ],
        ),
      ),
    ];
  }

  /// Builds the family (or direct model) sections for the expanded provider.
  List<Widget> _familySections(
    BuildContext context,
    Animation<double> expandAnimation,
  ) {
    final colorScheme = Theme.of(context).colorScheme;
    final visibleModels = _visibleModels;
    final families = _modelFamilies(visibleModels);
    if (families.length <= 1) {
      // One giant ungrouped list is not expanded inline: it opens as a flat
      // virtualized list instead, so the picker stays smooth.
      if (modelFamilyNeedsFlatList(visibleModels.length)) {
        return <Widget>[
          _ShowAllRow(
            label:
                '${visibleModels.length} models - search or show all',
            onTap: () => onShowFlat?.call(
              FlatModelRequest(providerId: provider.id),
            ),
          ),
        ];
      }
      return <Widget>[
        Padding(
          padding: const EdgeInsets.only(left: 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              for (var i = 0; i < visibleModels.length; i++)
                _StaggeredReveal(
                  animation: expandAnimation,
                  index: i,
                  child: _ModelNameRow(
                    model: visibleModels[i],
                    summary: _summaryFor(visibleModels[i]),
                    selected:
                        provider.id == selectedProviderId &&
                        visibleModels[i].id == selectedModelId,
                    onTap: () => onSelectModel(provider, visibleModels[i]),
                  ),
                ),
            ],
          ),
        ),
      ];
    }
    return <Widget>[
      for (var i = 0; i < families.length; i++) ...<Widget>[
        _StaggeredReveal(
          animation: expandAnimation,
          index: i,
          child: Padding(
            padding: const EdgeInsets.only(left: 6),
            child: _ModelFamilyRow(
              label: families[i].$1,
              count: families[i].$2.length,
              open: expandedFamilyKey == '${provider.id}||${families[i].$1}',
              onToggle: () => onFamilyExpandedChanged(
                expandedFamilyKey == '${provider.id}||${families[i].$1}'
                    ? null
                    : '${provider.id}||${families[i].$1}',
              ),
            ),
          ),
        ),
        _SmoothExpandCollapse(
          expanded: expandedFamilyKey == '${provider.id}||${families[i].$1}',
          builder: (context, familyAnim) {
            // A giant family (Other, 368) is not expanded inline: a Show all
            // row opens it as a flat virtualized list instead.
            if (modelFamilyNeedsFlatList(families[i].$2.length)) {
              return _ShowAllRow(
                label:
                    '${families[i].$2.length} models - search or show all',
                onTap: () => onShowFlat?.call(
                  FlatModelRequest(
                    providerId: provider.id,
                    family: families[i].$1,
                  ),
                ),
              );
            }
            return Container(
              margin: const EdgeInsets.only(left: 8, top: 1, bottom: 2),
              padding: const EdgeInsets.only(left: 6),
              decoration: BoxDecoration(
                border: Border(
                  left: BorderSide(
                    color: colorScheme.primary.withValues(alpha: 0.22),
                    width: 1.2,
                  ),
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  for (var j = 0; j < families[i].$2.length; j++)
                    _StaggeredReveal(
                      animation: familyAnim,
                      index: j,
                      child: _ModelNameRow(
                        model: families[i].$2[j],
                        summary: _summaryFor(families[i].$2[j]),
                        selected:
                            provider.id == selectedProviderId &&
                            families[i].$2[j].id == selectedModelId,
                        onTap: () =>
                            onSelectModel(provider, families[i].$2[j]),
                      ),
                    ),
                ],
              ),
            );
          },
        ),
      ],
    ];
  }
}

/// A row that opens a too-big model group as a flat virtualized list.
class _ShowAllRow extends StatelessWidget {
  const _ShowAllRow({required this.label, required this.onTap});

  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(left: 10, top: 2, bottom: 2),
      child: InkWell(
        borderRadius: BorderRadius.circular(5),
        onTap: () {
          HapticFeedback.lightImpact();
          onTap();
        },
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          child: Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.labelSmall?.copyWith(
                    color: colorScheme.onSurfaceVariant,
                  ),
                ),
              ),
              const SizedBox(width: 6),
              Text(
                'Show all',
                style: Theme.of(context).textTheme.labelSmall?.copyWith(
                  color: colorScheme.primary,
                  fontWeight: OperitFontWeight.bold,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// One collapsible model-family row inside an expanded provider.
class _ModelFamilyRow extends StatelessWidget {
  const _ModelFamilyRow({
    required this.label,
    required this.count,
    required this.open,
    required this.onToggle,
  });

  final String label;
  final int count;
  final bool open;
  final VoidCallback onToggle;

  /// Builds one indented family row with its model count and chevron.
  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return ThemeComposerTactilePress(
      pressScale: 0.96,
      child: InkWell(
        borderRadius: BorderRadius.circular(5),
        hoverColor: colorScheme.onSurface.withValues(alpha: 0.08),
        splashColor: colorScheme.onSurface.withValues(alpha: 0.05),
        highlightColor: colorScheme.onSurface.withValues(alpha: 0.06),
        onTap: () {
          HapticFeedback.selectionClick();
          onToggle();
        },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOutCubic,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
          decoration: BoxDecoration(
            color: open
                ? colorScheme.primary.withValues(alpha: 0.08)
                : Colors.transparent,
            borderRadius: BorderRadius.circular(5),
          ),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 20),
            child: Row(
              children: <Widget>[
                Expanded(
                  child: Text(
                    label,
                    softWrap: true,
                    style: textTheme.labelSmall!.copyWith(
                      color: open ? colorScheme.primary : colorScheme.onSurface,
                      fontWeight: OperitFontWeight.bold,
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                Text(
                  '$count',
                  style: textTheme.labelSmall!.copyWith(
                    color: open
                        ? colorScheme.primary
                        : colorScheme.onSurfaceVariant,
                    fontWeight: open
                        ? OperitFontWeight.bold
                        : OperitFontWeight.regular,
                  ),
                ),
                const SizedBox(width: 2),
                _AnimatedChevron(
                  expanded: open,
                  size: 12,
                  color: open
                      ? colorScheme.primary
                      : colorScheme.onSurfaceVariant,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Derives a model family label from the model id prefix.
String? _modelFamilyOf(String modelId) {
  const rules = <(String, String)>[
    (r'^(gpt|o[134])', 'GPT'),
    (r'^claude', 'Claude'),
    (r'^gemini', 'Gemini'),
    (r'^deepseek', 'DeepSeek'),
    (r'^llama', 'Llama'),
    (r'^qwen', 'Qwen'),
    (r'^glm', 'GLM'),
    (r'^kimi', 'Kimi'),
    (r'^doubao', 'Doubao'),
    (r'^minimax', 'MiniMax'),
  ];
  final lower = modelId.toLowerCase();
  for (final (pattern, label) in rules) {
    if (RegExp(pattern).hasMatch(lower)) {
      return label;
    }
  }
  return null;
}

/// Groups models into insertion-ordered families derived from id prefixes.
List<(String, List<core_proxy.ModelProfile>)> _modelFamilies(
  List<core_proxy.ModelProfile> models,
) {
  final families = <String, List<core_proxy.ModelProfile>>{};
  for (final model in models) {
    final family =
        _modelFamilyOf(model.id) ??
        AppLocalizationContext.current.messageSenderOther;
    families.putIfAbsent(family, () => <core_proxy.ModelProfile>[]).add(model);
  }
  return families.entries.map((entry) => (entry.key, entry.value)).toList();
}

/// The flat single-line header showing the active chat model identity.
class _CurrentModelLine extends StatelessWidget {
  const _CurrentModelLine({
    required this.provider,
    required this.model,
    required this.onManageClick,
  });

  final core_proxy.ProviderProfile provider;
  final core_proxy.ModelProfile model;
  final VoidCallback onManageClick;

  /// Builds the flat current-model header line with the manage button.
  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 4, 12, 0),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 30),
        child: Row(
          children: <Widget>[
            Text(
              context.l10n.model,
              style: textTheme.labelSmall!.copyWith(
                color: colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(width: 6),
            Expanded(
              child: Row(
                children: <Widget>[
                  Flexible(
                    flex: 3,
                    child: Text(
                      modelDisplayName(
                        model.id,
                        listedName: model.listed?.name,
                      ),
                      softWrap: true,
                      style: textTheme.bodySmall!.copyWith(
                        color: colorScheme.primary,
                        fontWeight: OperitFontWeight.bold,
                      ),
                    ),
                  ),
                  const SizedBox(width: 4),
                  Text(
                    '·',
                    style: textTheme.labelSmall!.copyWith(
                      color: colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(width: 4),
                  Flexible(
                    flex: 1,
                    child: Text(
                      provider.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: textTheme.labelSmall!.copyWith(
                        color: colorScheme.onSurfaceVariant,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 6),
            ThemeComposerTactilePress(
              pressScale: 0.94,
              child: InkWell(
                borderRadius: BorderRadius.circular(999),
                hoverColor: colorScheme.primary.withValues(alpha: 0.18),
                splashColor: colorScheme.primary.withValues(alpha: 0.14),
                highlightColor: colorScheme.primary.withValues(alpha: 0.10),
                onTap: () {
                  HapticFeedback.lightImpact();
                  onManageClick();
                },
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 10,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: colorScheme.primary.withValues(alpha: 0.10),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    context.l10n.uiAgentModelSelectorPopupChild4,
                    style: textTheme.labelSmall!.copyWith(
                      color: colorScheme.primary,
                      fontWeight: OperitFontWeight.bold,
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ModelNameRow extends StatelessWidget {
  const _ModelNameRow({
    required this.model,
    required this.summary,
    required this.selected,
    required this.onTap,
  });

  final core_proxy.ModelProfile model;
  final core_proxy.ProviderModelSummary? summary;
  final bool selected;
  final VoidCallback onTap;

  /// Builds one flat selectable model row with metadata and hover only.
  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return ThemeComposerTactilePress(
      pressScale: 0.96,
      child: InkWell(
        borderRadius: BorderRadius.circular(5),
        hoverColor: colorScheme.onSurface.withValues(alpha: 0.08),
        splashColor: colorScheme.onSurface.withValues(alpha: 0.05),
        highlightColor: colorScheme.onSurface.withValues(alpha: 0.06),
        onTap: () {
          HapticFeedback.lightImpact();
          onTap();
        },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          curve: Curves.easeOutCubic,
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
          constraints: const BoxConstraints(minHeight: 20),
          decoration: BoxDecoration(
            color: selected
                ? colorScheme.primary.withValues(alpha: 0.12)
                : Colors.transparent,
            borderRadius: BorderRadius.circular(5),
          ),
          child: Row(
            children: <Widget>[
              Expanded(
                child: Text(
                  modelDisplayName(model.id, listedName: model.listed?.name),
                  softWrap: true,
                  style: textTheme.labelSmall!.copyWith(
                    color: selected
                        ? colorScheme.primary
                        : colorScheme.onSurface,
                    fontWeight: selected
                        ? OperitFontWeight.bold
                        : OperitFontWeight.regular,
                  ),
                ),
              ),
              if (model.unavailable)
                _ModelMetaChip(
                  label: context.l10n.settingsModelUnavailableBadge,
                  outlined: true,
                ),
              ..._modelMetaChips(context, summary),
              if (selected) ...<Widget>[
                const SizedBox(width: 4),
                Icon(Icons.check, size: 11, color: colorScheme.primary),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _ModelMetaChip extends StatelessWidget {
  const _ModelMetaChip({required this.label, this.outlined = false});

  final String label;
  final bool outlined;

  /// Builds one compact model metadata chip.
  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final decoration = outlined
        ? BoxDecoration(
            borderRadius: BorderRadius.circular(4),
            border: Border.all(color: colorScheme.outlineVariant),
          )
        : BoxDecoration(
            color: Colors.white.withValues(alpha: 0.045),
            borderRadius: BorderRadius.circular(4),
          );
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
      decoration: decoration,
      child: Text(
        label,
        style: Theme.of(context).textTheme.labelSmall!.copyWith(
          fontSize: 10,
          letterSpacing: 0.3,
          color: colorScheme.onSurfaceVariant,
        ),
      ),
    );
  }
}

/// Builds the metadata chips (capability tag and context length) for one model.
List<Widget> _modelMetaChips(
  BuildContext context,
  core_proxy.ProviderModelSummary? summary,
) {
  final contextLabel = _formatContextChip(summary?.context.maxContextTokens);
  final chips = <Widget>[
    if (summary?.capabilities.directImage == true)
      _ModelMetaChip(
        label: AppLocalizationContext.current.uiAgentModelSelectorPopupLabel,
        outlined: true,
      ),
    if (summary?.thinking.supported == true)
      _ModelMetaChip(label: context.l10n.thinkingChip, outlined: true),
    if (contextLabel != null) _ModelMetaChip(label: contextLabel),
  ];
  if (chips.isEmpty) {
    return chips;
  }
  return chips
      .expand((chip) => <Widget>[const SizedBox(width: 3), chip])
      .toList();
}

/// Formats a context length token count as a compact chip label.
String? _formatContextChip(int? maxContextTokens) {
  if (maxContextTokens == null || maxContextTokens <= 0) {
    return null;
  }
  if (maxContextTokens >= 950000) {
    final millions = maxContextTokens / 1000000.0;
    final millionsRounded = millions.round();
    if ((millions - millionsRounded).abs() < 0.08) {
      return '${millionsRounded}M';
    }
    return '${millions.toStringAsFixed(1)}M';
  }
  return '${(maxContextTokens / 1000).round()}K';
}

class _SettingsHeaderRow extends StatelessWidget {
  const _SettingsHeaderRow({
    required this.icon,
    required this.title,
    required this.value,
    required this.expanded,
    required this.onTap,
    required this.onInfoClick,
    this.showChevron = true,
    this.showInfoButton = true,
    this.trailing,
  });

  final IconData icon;
  final String title;
  final String value;
  final bool expanded;
  final VoidCallback onTap;
  final VoidCallback onInfoClick;
  final bool showChevron;
  final bool showInfoButton;
  final Widget? trailing;

  /// Builds a settings header row with a value and optional chevron.
  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final textTheme = Theme.of(context).textTheme;
    return ThemeComposerTactilePress(
      pressScale: 0.985,
      child: InkWell(
        onTap: () {
          HapticFeedback.selectionClick();
          onTap();
        },
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 36),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              children: <Widget>[
                Icon(
                  icon,
                  size: 16,
                  color: colorScheme.onSurfaceVariant.withValues(alpha: 0.7),
                ),
                if (showInfoButton)
                  _InfoIconButton(onPressed: onInfoClick, label: title),
                const SizedBox(width: 12),
                Text(title, style: textTheme.bodySmall),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    value,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.end,
                    style: textTheme.bodySmall!.copyWith(
                      color: colorScheme.primary,
                      fontWeight: OperitFontWeight.bold,
                    ),
                  ),
                ),
                if (showChevron)
                  _AnimatedChevron(
                    expanded: expanded,
                    size: 20,
                    color: colorScheme.onSurfaceVariant.withValues(alpha: 0.7),
                  ),
                ?trailing,
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _ManageIconButton extends StatelessWidget {
  const _ManageIconButton({required this.onPressed});

  final VoidCallback onPressed;

  /// Builds the compact manage-configurations header icon button.
  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 22,
      height: 22,
      child: IconButton(
        onPressed: onPressed,
        padding: EdgeInsets.zero,
        iconSize: 14,
        tooltip: context.l10n.uiAgentModelSelectorPopupChild3,
        visualDensity: VisualDensity.compact,
        icon: Icon(
          Icons.settings_outlined,
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
      ),
    );
  }
}

class _InfoIconButton extends StatelessWidget {
  const _InfoIconButton({required this.onPressed, required this.label});

  final VoidCallback onPressed;
  final String label;

  /// Builds the compact information icon button.
  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 24,
      height: 24,
      child: IconButton(
        tooltip: label,
        onPressed: onPressed,
        padding: EdgeInsets.zero,
        iconSize: 16,
        icon: Icon(
          Icons.info_outline,
          color: Theme.of(
            context,
          ).colorScheme.onSurfaceVariant.withValues(alpha: 0.7),
        ),
      ),
    );
  }
}

/// Creates the first real conversation when needed and changes only its model selection.
Future<void> _setChatModel(
  ChatViewModel viewModel,
  String? chatId,
  core_proxy.ProviderProfile provider,
  core_proxy.ModelProfile model,
) async {
  final chat = viewModel.chatCore;
  final target =
      chatId ??
      await chat.createNewChat(
        setAsCurrentChat: true,
        sourceChatId: null,
        parentChatId: null,
        workspaceId: null,
        input: null,
      );
  await chat.setChatModelBinding(
    chatId: target,
    binding: core_proxy.FunctionModelBinding(
      providerId: provider.id,
      modelId: model.id,
      followsChat: false,
    ),
  );
}

class _AgentModelSelectorCache {
  final Map<String?, _AgentModelSelectorData> entries =
      <String?, _AgentModelSelectorData>{};
  final Map<String?, Future<_AgentModelSelectorData>> inFlight =
      <String?, Future<_AgentModelSelectorData>>{};
  final Map<String?, int> generations = <String?, int>{};
}

final Expando<_AgentModelSelectorCache> _modelSelectorCacheByBridge =
    Expando<_AgentModelSelectorCache>('agentModelSelectorCache');

_AgentModelSelectorCache _cacheFor(GeneratedCoreProxyClients clients) =>
    _modelSelectorCacheByBridge[clients.bridge] ??= _AgentModelSelectorCache();

_AgentModelSelectorData? _cachedAgentModelSelectorData(
  GeneratedCoreProxyClients clients,
  String? chatId,
) => _cacheFor(clients).entries[chatId];

_AgentModelSelectorData? _updateCachedThinkingSettings(
  GeneratedCoreProxyClients clients,
  String? chatId,
  core_proxy.ModelThinkingSettings settings,
) {
  final cache = _cacheFor(clients);
  final existing = cache.entries[chatId];
  if (existing == null) return null;
  final updated = _AgentModelSelectorData(
    providers: existing.providers,
    summaries: existing.summaries,
    thinkingSettings: settings,
    selection: existing.selection,
  );
  cache.entries[chatId] = updated;
  return updated;
}

/// Preloads model selector data for [chatId] so opening the popup renders immediately.
void prewarmAgentModelSelectorData(
  GeneratedCoreProxyClients clients,
  String? chatId, {
  bool forceRefresh = false,
}) {
  unawaited(
    _fetchAndCacheAgentModelSelectorData(
      clients,
      chatId,
      forceRefresh: forceRefresh,
    ).then((_) {}, onError: (_) {}),
  );
}


/// Shares one load and keeps cleanup on the same Future observed by its caller.
Future<_AgentModelSelectorData> _fetchAndCacheAgentModelSelectorData(
  GeneratedCoreProxyClients clients,
  String? chatId, {
  bool forceRefresh = false,
}) {
  final cache = _cacheFor(clients);
  if (!forceRefresh) {
    final existing = cache.inFlight[chatId];
    if (existing != null) {
      return existing;
    }
  }
  final generation = (cache.generations[chatId] ?? 0) + 1;
  cache.generations[chatId] = generation;
  late final Future<_AgentModelSelectorData> future;
  // A failed load falls back to the last cached list instead of a
  // spinner, and a cold failure surfaces as error with Retry, logged.
  // No timeout timer or frame watchdog here: both broke widget tests
  // (timersPending, pumpAndSettle) when the mock load never completed.
  future = _loadAgentModelSelectorData(clients, chatId)
      .then((data) {
        // A slower older refresh must not overwrite a newer result.
        if (cache.generations[chatId] == generation) {
          cache.entries[chatId] = data;
        }
        return data;
      })
      .catchError((Object error) {
        if (ClientLogger.isInitialized) {
          ClientLogger.w('model selector load failed: $error',
              tag: 'ModelPicker');
        }
        final cached = cache.entries[chatId];
        if (cached != null) return cached;
        throw error;
      })
      .whenComplete(() {
        if (identical(cache.inFlight[chatId], future)) {
          cache.inFlight.remove(chatId);
        }
      });
  return cache.inFlight[chatId] = future;
}

/// Loads selectable models even when the current binding no longer exists.
Future<_AgentModelSelectorData> _loadAgentModelSelectorData(
  GeneratedCoreProxyClients clients,
  String? chatId,
) async {
  final results = await Future.wait<Object?>(<Future<Object?>>[
    ToolPkgChatUiCatalog(clients: clients).loadModelSelection(chatId: chatId),
    clients.preferencesModelConfigManager.getProviderProfiles(),
    clients.preferencesModelConfigManager.getAllModelSummaries(),
  ]);
  final selection = results[0]! as ChatModelSelection;
  final providers = results[1]! as List<core_proxy.ProviderProfile>;
  final summaries = results[2]! as List<core_proxy.ProviderModelSummary>;
  final binding = selection.singleBinding;
  final currentModelExists = providers.any(
    (provider) =>
        provider.id == binding?.providerId &&
        provider.models.any((model) => model.id == binding?.modelId),
  );
  final thinkingSettings = binding != null && currentModelExists
      ? await clients.preferencesModelConfigManager.getThinkingSettingsForModel(
          providerId: binding.providerId,
          modelId: binding.modelId,
        )
      : null;
  return _AgentModelSelectorData(
    providers: providers,
    summaries: summaries,
    thinkingSettings: thinkingSettings,
    selection: selection,
  );
}

/// Delays showing the cold-load spinner so fast loads never flash mid-morph.
class _DelayedLoadingSpinner extends StatefulWidget {
  const _DelayedLoadingSpinner({super.key});

  @override
  State<_DelayedLoadingSpinner> createState() => _DelayedLoadingSpinnerState();
}

class _DelayedLoadingSpinnerState extends State<_DelayedLoadingSpinner> {
  Timer? _timer;
  bool _visible = false;

  @override
  void initState() {
    super.initState();
    _timer = Timer(const Duration(milliseconds: 140), () {
      if (!mounted) return;
      setState(() => _visible = true);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: double.infinity,
      height: 96,
      child: Center(
        child: AnimatedOpacity(
          opacity: _visible ? 1.0 : 0.0,
          duration: const Duration(milliseconds: 140),
          child: const SizedBox.square(
            dimension: 20,
            child: CircularProgressIndicator(strokeWidth: 2.2),
          ),
        ),
      ),
    );
  }
}

/// Returns whether the model is reserved for UI control instead of chat.
bool _isDisallowedChatModel(String modelId) {
  return modelId.toLowerCase().contains('autoglm');
}

class _StaggeredReveal extends StatelessWidget {
  const _StaggeredReveal({
    required this.animation,
    required this.index,
    required this.child,
  });

  final Animation<double>? animation;
  final int index;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final anim = animation;
    if (anim == null) return child;
    final start = (index.clamp(0, 6) * 0.055).toDouble();
    return AnimatedBuilder(
      animation: anim,
      child: child,
      builder: (context, builtChild) {
        final p = Curves.easeOutCubic.transform(
          ((anim.value - start) / 0.52).clamp(0.0, 1.0),
        );
        return Opacity(
          opacity: p,
          child: Transform.translate(
            offset: Offset(0, (1.0 - p) * 10.0),
            child: builtChild,
          ),
        );
      },
    );
  }
}

class _SmoothExpandCollapse extends StatefulWidget {
  const _SmoothExpandCollapse({
    required this.expanded,
    this.child,
    this.builder,
  }) : assert(child != null || builder != null);

  final bool expanded;
  final Widget? child;
  final Widget Function(BuildContext context, Animation<double> animation)?
  builder;

  @override
  State<_SmoothExpandCollapse> createState() => _SmoothExpandCollapseState();
}

class _SmoothExpandCollapseState extends State<_SmoothExpandCollapse>
    with SingleTickerProviderStateMixin {
  static const SpringDescription _expandSpring = SpringDescription(
    mass: 1.0,
    stiffness: 460.0,
    damping: 26.0,
  );
  static const SpringDescription _collapseSpring = SpringDescription(
    mass: 1.0,
    stiffness: 640.0,
    damping: 50.0,
  );
  static const Tolerance _springTolerance = Tolerance(
    distance: 0.001,
    velocity: 0.01,
  );

  late final AnimationController _controller;
  bool _keepMounted = false;

  @override
  void initState() {
    super.initState();
    _keepMounted = widget.expanded;
    _controller = AnimationController.unbounded(
      vsync: this,
      value: widget.expanded ? 1.0 : 0.0,
    );
  }

  @override
  void didUpdateWidget(covariant _SmoothExpandCollapse oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.expanded == widget.expanded) return;
    if (widget.expanded) {
      _keepMounted = true;
      if (MediaQuery.disableAnimationsOf(context)) {
        _controller.value = 1.0;
      } else {
        unawaited(
          _controller.animateWith(
            SpringSimulation(
              _expandSpring,
              _controller.value,
              1.0,
              1.6,
              tolerance: _springTolerance,
            ),
          ),
        );
      }
    } else {
      if (MediaQuery.disableAnimationsOf(context)) {
        _controller.value = 0.0;
        _keepMounted = false;
      } else {
        unawaited(
          _controller
              .animateWith(
                SpringSimulation(
                  _collapseSpring,
                  _controller.value,
                  0.0,
                  -1.2,
                  tolerance: _springTolerance,
                ),
              )
              .whenComplete(() {
                if (mounted && !widget.expanded && _keepMounted) {
                  setState(() => _keepMounted = false);
                }
              }),
        );
      }
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_keepMounted && !widget.expanded) {
      return const SizedBox.shrink();
    }
    final content = widget.builder?.call(context, _controller) ?? widget.child!;
    return AnimatedBuilder(
      animation: _controller,
      child: content,
      builder: (context, builtChild) {
        final t = _controller.value;
        final heightFactor = t.clamp(0.0, 1.0);
        final opacity = (t / 0.55).clamp(0.0, 1.0);
        final slideY = (1.0 - t) * -10.0;
        return ClipRect(
          child: Align(
            alignment: Alignment.topCenter,
            heightFactor: heightFactor,
            child: Opacity(
              opacity: opacity,
              child: Transform.translate(
                offset: Offset(0, slideY),
                child: builtChild,
              ),
            ),
          ),
        );
      },
    );
  }
}

class _AnimatedChevron extends StatelessWidget {
  const _AnimatedChevron({
    required this.expanded,
    required this.size,
    required this.color,
  });

  final bool expanded;
  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return AnimatedRotation(
      turns: expanded ? 0.5 : 0.0,
      duration: const Duration(milliseconds: 260),
      curve: Curves.easeOutBack,
      child: Icon(Icons.keyboard_arrow_down, size: size, color: color),
    );
  }
}
