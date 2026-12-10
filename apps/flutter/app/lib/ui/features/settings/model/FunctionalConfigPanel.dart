// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import '../../../../l10n/generated/app_localizations.dart';
import '../../../common/components/M3LoadingIndicator.dart';
import 'ModelConnectionTestCapabilities.dart';

/// Functional Config: one model binding per runtime function.
///
/// Every one of the eleven [core_proxy.FunctionType] roles gets a
/// provider and model picker, a "Follow chat" fallback to the chat
/// model, and a live Test button. The test calls
/// `application.testFunctionModelConnection`, which resolves the stored
/// binding (following chat when set) and runs the bound model through
/// the same connection tester as the model settings test, so a passing
/// test proves the bound model actually answers.
class FunctionalConfigPanel extends StatefulWidget {
  const FunctionalConfigPanel({super.key, GeneratedCoreProxyClients? clients})
    : clients =
          clients ?? const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());

  final GeneratedCoreProxyClients clients;

  @override
  State<FunctionalConfigPanel> createState() => _FunctionalConfigPanelState();
}

class _FunctionalConfigPanelState extends State<FunctionalConfigPanel> {
  Future<_FunctionalConfigData>? _future;
  final Map<core_proxy.FunctionType, _FunctionTestState> _tests = {};
  final Set<core_proxy.FunctionType> _busy = {};
  bool _resettingAll = false;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  Future<_FunctionalConfigData> _load() async {
    final functionManager = widget.clients.preferencesFunctionalConfigManager;
    final modelManager = widget.clients.preferencesModelConfigManager;
    Map<core_proxy.FunctionType, core_proxy.FunctionModelBinding> bindings;
    try {
      // The flow carries the raw followsChat flags the one-shot call
      // resolves away.
      bindings = await functionManager.functionModelBindingFlow().first;
    } catch (_) {
      // A failed flow falls back to the one-shot bindings call instead
      // of failing the whole screen; follow-chat flags read as explicit
      // bindings in that degraded path.
      bindings = await functionManager.getFunctionModelBindings();
    }
    final providers = await modelManager.getProviderProfiles();
    return _FunctionalConfigData(providers: providers, bindings: bindings);
  }

  void _reload() {
    setState(() {
      _future = _load();
    });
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

  Future<void> _setBinding(
    core_proxy.FunctionType function,
    String providerId,
    String modelId,
  ) async {
    setState(() => _busy.add(function));
    try {
      await widget.clients.preferencesFunctionalConfigManager.setModelForFunction(
        functionType: function,
        providerId: providerId,
        modelId: modelId,
      );
      _reload();
    } catch (error) {
      _notify('Could not save ${_functionLabel(function)}: $error', error: true);
    } finally {
      if (mounted) {
        setState(() => _busy.remove(function));
      }
    }
  }

  Future<void> _setFollowChat(core_proxy.FunctionType function, bool follow) async {
    final data = await _future;
    if (data == null) return;
    setState(() => _busy.add(function));
    try {
      if (follow) {
        await widget.clients.preferencesFunctionalConfigManager
            .setFunctionFollowChat(functionType: function);
      } else {
        // Leaving follow-chat keeps the chat model as an explicit binding.
        final chat = data.bindings[core_proxy.FunctionType.chat];
        if (chat == null) return;
        await widget.clients.preferencesFunctionalConfigManager.setModelForFunction(
          functionType: function,
          providerId: chat.providerId,
          modelId: chat.modelId,
        );
      }
      _reload();
    } catch (error) {
      _notify('Could not save ${_functionLabel(function)}: $error', error: true);
    } finally {
      if (mounted) {
        setState(() => _busy.remove(function));
      }
    }
  }

  Future<void> _testFunction(core_proxy.FunctionType function) async {
    setState(() => _tests[function] = const _FunctionTestState.testing());
    try {
      final l10n = AppLocalizations.of(context)!;
      final report = await widget.clients.application
          .testFunctionModelConnection(functionType: function);
      final failed = report.items
          .where(
            (item) =>
                !item.success &&
                item.outcome !=
                    core_proxy.ModelConnectionTestOutcome.unverified,
          )
          .toList();
      final unverified = connectionTestHasUnverified(report);
      setState(
        () => _tests[function] = _FunctionTestState.finished(
          unverified
              ? l10n.settingsModelFunctionTestUnverified
              : report.success
              ? 'Test passed: ${report.providerId}:${report.modelId}'
              : 'Test failed: ${failed.isEmpty ? 'connection failed' : failed.first.error ?? 'connection failed'}',
          passed: report.success && !unverified,
          unverified: unverified,
        ),
      );
    } catch (error) {
      setState(
        () => _tests[function] =
            _FunctionTestState.finished('Test error: $error', passed: false),
      );
    }
  }

  Future<void> _resetFunction(core_proxy.FunctionType function) async {
    try {
      await widget.clients.preferencesFunctionalConfigManager
          .resetFunctionConfig(functionType: function);
      _reload();
    } catch (error) {
      _notify('Could not reset ${_functionLabel(function)}: $error', error: true);
    }
  }

  Future<void> _resetAll() async {
    if (_resettingAll) return;
    setState(() => _resettingAll = true);
    try {
      await widget.clients.preferencesFunctionalConfigManager
          .resetAllFunctionConfigs();
      _reload();
    } catch (error) {
      _notify('Could not reset function bindings: $error', error: true);
    } finally {
      if (mounted) {
        setState(() => _resettingAll = false);
      }
    }
  }

  String _functionLabel(core_proxy.FunctionType function) {
    return switch (function) {
      core_proxy.FunctionType.chat => 'Chat',
      core_proxy.FunctionType.summary => 'Summary',
      core_proxy.FunctionType.titleGeneration => 'Title generation',
      core_proxy.FunctionType.memory => 'Memory',
      core_proxy.FunctionType.uiController => 'UI controller',
      core_proxy.FunctionType.translation => 'Translation',
      core_proxy.FunctionType.grep => 'Grep',
      core_proxy.FunctionType.roleResponsePlanner => 'Role response planner',
      core_proxy.FunctionType.imageRecognition => 'Image recognition',
      core_proxy.FunctionType.audioRecognition => 'Audio recognition',
      core_proxy.FunctionType.videoRecognition => 'Video recognition',
    };
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return FutureBuilder<_FunctionalConfigData>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.hasError) {
          // A failed load falls back to an error card with retry instead
          // of crashing the settings screen.
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
            children: <Widget>[
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      const Text(
                        'Could not load function model bindings',
                        style: TextStyle(fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 8),
                      Text('${snapshot.error}'),
                      const SizedBox(height: 12),
                      FilledButton(
                        onPressed: _reload,
                        child: const Text('Retry'),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          );
        }
        final data = snapshot.data;
        if (data == null) {
          return const M3LoadingPane();
        }
        final chatBinding = data.bindings[core_proxy.FunctionType.chat];
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
          children: <Widget>[
            Text(
              l10n.settingsModelFunctionMappingsDescription,
              style: TextStyle(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: <Widget>[
                FilledButton.tonal(
                  onPressed: _resettingAll ? null : _resetAll,
                  child: Text(l10n.settingsModelFunctionMappingsReset),
                ),
                const SizedBox(width: 8),
                TextButton(
                  onPressed: () async {
                    try {
                      await widget.clients.preferencesFunctionalConfigManager
                          .setAllFunctionsFollowChat();
                      _reload();
                    } catch (error) {
                      _notify('Could not follow chat: $error', error: true);
                    }
                  },
                  child: Text(l10n.settingsModelFunctionFollowChatAll),
                ),
              ],
            ),
            const SizedBox(height: 8),
            for (final function in core_proxy.FunctionType.values)
              _FunctionCard(
                key: ValueKey('functional-config-${function.value}'),
                function: function,
                title: _functionTitle(l10n, function),
                description: _functionDescription(l10n, function),
                binding: data.bindings[function],
                chatBinding: chatBinding,
                providers: data.providers,
                busy: _busy.contains(function),
                test: _tests[function],
                onProviderChanged: (providerId, modelId) =>
                    _setBinding(function, providerId, modelId),
                onModelChanged: (modelId) {
                  final binding = data.bindings[function];
                  if (binding != null) {
                    _setBinding(function, binding.providerId, modelId);
                  }
                },
                onFollowChatChanged: function == core_proxy.FunctionType.chat
                    ? null
                    : (follow) => _setFollowChat(function, follow),
                onTest: () => _testFunction(function),
                onReset: () => _resetFunction(function),
              ),
          ],
        );
      },
    );
  }
}

String _functionTitle(AppLocalizations l10n, core_proxy.FunctionType function) {
  return switch (function) {
    core_proxy.FunctionType.chat => l10n.settingsModelFunctionChat,
    core_proxy.FunctionType.summary => l10n.settingsModelFunctionSummary,
    core_proxy.FunctionType.titleGeneration =>
      l10n.settingsModelFunctionTitleGeneration,
    core_proxy.FunctionType.memory => l10n.settingsModelFunctionMemory,
    core_proxy.FunctionType.uiController => l10n.settingsModelFunctionUiController,
    core_proxy.FunctionType.translation => l10n.settingsModelFunctionTranslation,
    core_proxy.FunctionType.grep => l10n.settingsModelFunctionGrep,
    core_proxy.FunctionType.roleResponsePlanner =>
      l10n.settingsModelFunctionRoleResponsePlanner,
    core_proxy.FunctionType.imageRecognition =>
      l10n.settingsModelFunctionImageRecognition,
    core_proxy.FunctionType.audioRecognition =>
      l10n.settingsModelFunctionAudioRecognition,
    core_proxy.FunctionType.videoRecognition =>
      l10n.settingsModelFunctionVideoRecognition,
  };
}

String _functionDescription(
  AppLocalizations l10n,
  core_proxy.FunctionType function,
) {
  return switch (function) {
    core_proxy.FunctionType.chat => l10n.settingsModelFunctionChatDescription,
    core_proxy.FunctionType.summary =>
      l10n.settingsModelFunctionSummaryDescription,
    core_proxy.FunctionType.titleGeneration =>
      l10n.settingsModelFunctionTitleGenerationDescription,
    core_proxy.FunctionType.memory => l10n.settingsModelFunctionMemoryDescription,
    core_proxy.FunctionType.uiController =>
      l10n.settingsModelFunctionUiControllerDescription,
    core_proxy.FunctionType.translation =>
      l10n.settingsModelFunctionTranslationDescription,
    core_proxy.FunctionType.grep => l10n.settingsModelFunctionGrepDescription,
    core_proxy.FunctionType.roleResponsePlanner =>
      l10n.settingsModelFunctionRoleResponsePlannerDescription,
    core_proxy.FunctionType.imageRecognition =>
      l10n.settingsModelFunctionImageRecognitionDescription,
    core_proxy.FunctionType.audioRecognition =>
      l10n.settingsModelFunctionAudioRecognitionDescription,
    core_proxy.FunctionType.videoRecognition =>
      l10n.settingsModelFunctionVideoRecognitionDescription,
  };
}

class _FunctionalConfigData {
  const _FunctionalConfigData({
    required this.providers,
    required this.bindings,
  });

  final List<core_proxy.ProviderProfile> providers;
  final Map<core_proxy.FunctionType, core_proxy.FunctionModelBinding> bindings;
}

class _FunctionTestState {
  const _FunctionTestState.testing()
    : message = null,
      passed = null,
      unverified = false;

  const _FunctionTestState.finished(
    this.message, {
    required this.passed,
    this.unverified = false,
  });

  final String? message;
  final bool? passed;

  /// The model answered, but the closed-form media probe code did not
  /// match, so the capability could not be confirmed.
  final bool unverified;

  bool get testing => message == null;
}

class _FunctionCard extends StatelessWidget {
  const _FunctionCard({
    super.key,
    required this.function,
    required this.title,
    required this.description,
    required this.binding,
    required this.chatBinding,
    required this.providers,
    required this.busy,
    required this.test,
    required this.onProviderChanged,
    required this.onModelChanged,
    required this.onFollowChatChanged,
    required this.onTest,
    required this.onReset,
  });

  final core_proxy.FunctionType function;
  final String title;
  final String description;
  final core_proxy.FunctionModelBinding? binding;
  final core_proxy.FunctionModelBinding? chatBinding;
  final List<core_proxy.ProviderProfile> providers;
  final bool busy;
  final _FunctionTestState? test;
  final void Function(String providerId, String modelId) onProviderChanged;
  final ValueChanged<String> onModelChanged;
  final ValueChanged<bool>? onFollowChatChanged;
  final VoidCallback onTest;
  final VoidCallback onReset;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final binding = this.binding;
    final testState = test;
    final selectedProvider = binding == null
        ? null
        : providers.where((p) => p.id == binding.providerId).firstOrNull;
    final models = selectedProvider?.models ?? const <core_proxy.ModelProfile>[];
    final modelKnown = models.any((m) => m.id == binding?.modelId);
    final effective = binding?.followsChat == true ? chatBinding : binding;
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 2),
            Text(
              description,
              style: TextStyle(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
            if (binding != null && selectedProvider == null) ...<Widget>[
              const SizedBox(height: 8),
              Text(
                'Bound model does not exist: ${binding.providerId} · ${binding.modelId}',
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ],
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              key: ValueKey('provider-${function.value}'),
              initialValue: selectedProvider?.id,
              isExpanded: true,
              decoration: const InputDecoration(
                labelText: 'Provider',
                border: OutlineInputBorder(),
              ),
              items: <DropdownMenuItem<String>>[
                for (final provider in providers)
                  DropdownMenuItem<String>(
                    value: provider.id,
                    child: Text(provider.name),
                  ),
              ],
              onChanged: busy || binding?.followsChat == true
                  ? null
                  : (providerId) {
                      if (providerId == null) return;
                      final provider = providers.firstWhere(
                        (p) => p.id == providerId,
                      );
                      if (provider.models.isEmpty) return;
                      onProviderChanged(providerId, provider.models.first.id);
                    },
            ),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              key: ValueKey('model-${function.value}'),
              initialValue: modelKnown ? binding!.modelId : null,
              isExpanded: true,
              decoration: const InputDecoration(
                labelText: 'Model',
                border: OutlineInputBorder(),
              ),
              items: <DropdownMenuItem<String>>[
                for (final model in models)
                  DropdownMenuItem<String>(
                    value: model.id,
                    child: Text(model.id),
                  ),
              ],
              onChanged: busy || binding?.followsChat == true
                  ? null
                  : (modelId) {
                      if (modelId != null) onModelChanged(modelId);
                    },
            ),
            if (onFollowChatChanged != null)
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(l10n.settingsModelFunctionFollowChat),
                subtitle: Text(l10n.settingsModelFunctionFollowChatHint),
                value: binding?.followsChat ?? false,
                onChanged: busy ? null : onFollowChatChanged,
              ),
            if (effective != null)
              Text(
                'Using ${effective.providerId}:${effective.modelId}',
                style: TextStyle(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
            const SizedBox(height: 8),
            Row(
              children: <Widget>[
                FilledButton.tonal(
                  onPressed: testState?.testing == true ? null : onTest,
                  child: Text(
                    testState?.testing == true ? 'Testing...' : 'Test',
                  ),
                ),
                const SizedBox(width: 8),
                TextButton(onPressed: busy ? null : onReset, child: const Text('Reset')),
              ],
            ),
            if (testState != null && !testState.testing) ...<Widget>[
              const SizedBox(height: 4),
              Text(
                testState.message ?? '',
                style: TextStyle(
                  color: testState.passed == true
                      ? Theme.of(context).colorScheme.primary
                      : testState.unverified
                      ? Theme.of(context).colorScheme.tertiary
                      : Theme.of(context).colorScheme.error,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
