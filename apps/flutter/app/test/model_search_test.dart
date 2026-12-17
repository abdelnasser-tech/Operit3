import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart' as core;
import 'package:operit2/ui/features/settings/model/ModelSettingsPanel.dart';

/// Verifies the Models & AI search filter and that the model list is
/// virtualized: a 439-model provider must not build all 439 rows up front.
void main() {
  const capabilitiesWithImage = core.ModelCapabilities(
    directImage: true,
    directAudio: false,
    directVideo: false,
    toolCall: true,
  );
  const capabilitiesVideoOnly = core.ModelCapabilities(
    directImage: false,
    directAudio: false,
    directVideo: true,
    toolCall: false,
  );
  const capabilitiesPlain = core.ModelCapabilities(
    directImage: false,
    directAudio: false,
    directVideo: false,
    toolCall: true,
  );
  const contextSpec = core.ModelContextSpec(maxContextTokens: 1000000, contextLengthTokens: 0, enableMaxContextMode: false);
  const smallContextSpec = core.ModelContextSpec(maxContextTokens: 131000, contextLengthTokens: 0, enableMaxContextMode: false);
  const summarySettings = core.ModelSummarySettings(
    enableSummary: true,
    summaryTokenThreshold: 0.7,
  );
  const localRuntime = core.LocalModelRuntimeSettings(
    inferenceBindingKey: '',
    mnnForwardType: 0,
    mnnThreadCount: 4,
    llamaThreadCount: 4,
    llamaContextSize: 2048,
    llamaBatchSize: 512,
    llamaUBatchSize: 512,
    llamaGpuLayers: 0,
    llamaUseMmap: true,
    llamaFlashAttention: false,
    llamaKvUnified: false,
    llamaOffloadKqv: false,
  );

  core.ModelProfile model(
    String id, {
    bool custom = false,
    String? listedName,
  }) {
    return core.ModelProfile(
      id: id,
      custom: custom,
      unavailable: false,
      hiddenFromPicker: false,
      pricingOverride: null,
      contextOverride: contextSpec,
      capabilitiesOverride: const core.ModelCapabilityOverrides(
        directImage: null,
        directAudio: null,
        directVideo: null,
        toolCall: null,
      ),
      builtinToolsOverride: const [],
      requestOverride: const core.ModelRequestOverrides(
        supportsStructuredTools: null,
        enableClaude1HPromptCache: null,
      ),
      listed: listedName == null
          ? null
          : core.ModelListedSpec(
              pricing: null,
              context: null,
              capabilities: null,
              supportsStructuredTools: null,
              maxOutputTokens: null,
              thinking: null,
              creditRate: null,
              name: listedName,
            ),
      thinkingOverride: null,
      thinkingLevel: null,
      parameters: const [],
      summary: summarySettings,
      localRuntime: localRuntime,
    );
  }

  core.ProviderModelSummary summary(
    String modelId, {
    core.ModelCapabilities capabilities = capabilitiesPlain,
    core.ModelContextSpec context = contextSpec,
    String providerId = 'openrouter',
  }) {
    return core.ProviderModelSummary(
      providerId: providerId,
      providerName: 'OpenRouter',
      providerTypeId: 'OPENROUTER',
      endpoint: 'https://openrouter.ai/api/v1',
      modelId: modelId,
      capabilities: capabilities,
      context: context,
      pricing: null,
      thinking: const core.ModelThinkingSpec(
        supported: false,
        toggle: false,
        efforts: [],
        budget: null,
      ),
      listedName: null,
    );
  }

  group('modelMatchesSearchQuery', () {
    test('empty query matches everything', () {
      expect(
        modelMatchesSearchQuery(
          modelId: 'qwen/qwen4-35b-a3b',
          displayName: 'Qwen4 35b A3b',
          providerName: 'OpenRouter',
          capabilities: capabilitiesPlain,
          contextLabel: '1M',
          custom: false,
          unavailable: false,
          hiddenFromPicker: false,
          query: '  ',
        ),
        isTrue,
      );
    });

    test('matches the display name case-insensitively', () {
      expect(
        modelMatchesSearchQuery(
          modelId: 'google/gemini-nano-banana-3',
          displayName: 'Gemini Nano Banana 3',
          providerName: 'OpenRouter',
          capabilities: capabilitiesWithImage,
          contextLabel: '131K',
          custom: false,
          unavailable: false,
          hiddenFromPicker: false,
          query: 'BANANA',
        ),
        isTrue,
      );
    });

    test('matches the model id', () {
      expect(
        modelMatchesSearchQuery(
          modelId: 'qwen/qwen4-35b-a3b',
          displayName: 'Qwen4 35b A3b',
          providerName: 'OpenRouter',
          capabilities: capabilitiesPlain,
          contextLabel: '1M',
          custom: false,
          unavailable: false,
          hiddenFromPicker: false,
          query: 'qwen4',
        ),
        isTrue,
      );
    });

    test('matches capability tags', () {
      expect(
        modelMatchesSearchQuery(
          modelId: 'minimax/minimax-m4',
          displayName: 'Minimax M4',
          providerName: 'OpenRouter',
          capabilities: capabilitiesVideoOnly,
          contextLabel: '1M',
          custom: false,
          unavailable: false,
          hiddenFromPicker: false,
          query: 'video',
        ),
        isTrue,
      );
      expect(
        modelMatchesSearchQuery(
          modelId: 'minimax/minimax-m4',
          displayName: 'Minimax M4',
          providerName: 'OpenRouter',
          capabilities: capabilitiesVideoOnly,
          contextLabel: '1M',
          custom: false,
          unavailable: false,
          hiddenFromPicker: false,
          query: 'image',
        ),
        isFalse,
      );
    });

    test('matches text-only, vision, thinking, and free tags', () {
      bool matches(
        core.ModelCapabilities capabilities,
        String query, {
        bool thinkingSupported = false,
        bool free = false,
      }) => modelMatchesSearchQuery(
        modelId: 'example/model',
        displayName: 'Example',
        providerName: 'OpenRouter',
        capabilities: capabilities,
        contextLabel: '1M',
        custom: false,
        unavailable: false,
        hiddenFromPicker: false,
        query: query,
        thinkingSupported: thinkingSupported,
        free: free,
      );
      expect(matches(capabilitiesPlain, 'text-only'), isTrue);
      expect(matches(capabilitiesWithImage, 'text-only'), isFalse);
      expect(matches(capabilitiesVideoOnly, 'text-only'), isFalse);
      expect(matches(capabilitiesWithImage, 'vision'), isTrue);
      expect(matches(capabilitiesPlain, 'vision'), isFalse);
      expect(
        matches(capabilitiesPlain, 'thinking', thinkingSupported: true),
        isTrue,
      );
      expect(matches(capabilitiesPlain, 'thinking'), isFalse);
      expect(matches(capabilitiesPlain, 'free', free: true), isTrue);
      expect(matches(capabilitiesPlain, 'free'), isFalse);
    });

    test('every word must match somewhere', () {
      expect(
        modelMatchesSearchQuery(
          modelId: 'qwen/qwen4-35b-a3b',
          displayName: 'Qwen4 35b A3b',
          providerName: 'OpenRouter',
          capabilities: capabilitiesWithImage,
          contextLabel: '1M',
          custom: false,
          unavailable: false,
          hiddenFromPicker: false,
          query: 'qwen image',
        ),
        isTrue,
      );
      expect(
        modelMatchesSearchQuery(
          modelId: 'qwen/qwen4-35b-a3b',
          displayName: 'Qwen4 35b A3b',
          providerName: 'OpenRouter',
          capabilities: capabilitiesWithImage,
          contextLabel: '1M',
          custom: false,
          unavailable: false,
          hiddenFromPicker: false,
          query: 'qwen audio',
        ),
        isFalse,
      );
    });

    test('unavailable and hidden state is searchable, not excluded', () {
      bool matches(String query) => modelMatchesSearchQuery(
        modelId: 'example/retired-model',
        displayName: 'Retired Model',
        providerName: 'OpenRouter',
        capabilities: capabilitiesPlain,
        contextLabel: '1M',
        custom: false,
        unavailable: true,
        hiddenFromPicker: true,
        query: query,
      );
      expect(matches(''), isTrue);
      expect(matches('retired unavailable'), isTrue);
      expect(matches('hidden-from-picker'), isTrue);
    });

    test('a nonsense query matches nothing', () {
      expect(
        modelMatchesSearchQuery(
          modelId: 'qwen/qwen4-35b-a3b',
          displayName: 'Qwen4 35b A3b',
          providerName: 'OpenRouter',
          capabilities: capabilitiesPlain,
          contextLabel: '1M',
          custom: false,
          unavailable: false,
          hiddenFromPicker: false,
          query: 'zzzzqqq',
        ),
        isFalse,
      );
    });
  });

  group('providerModelSummaryMap and filterProviderModelEntries', () {
    test('summary map only holds this provider, filter keeps order', () {
      final models = <core.ModelProfile>[
        model('google/gemini-nano-banana-3'),
        model('qwen/qwen4-35b-a3b'),
        model('minimax/minimax-m4'),
        model('other/no-summary-model'),
      ];
      final summaries = <core.ProviderModelSummary>[
        summary(
          'google/gemini-nano-banana-3',
          capabilities: capabilitiesWithImage,
          context: smallContextSpec,
        ),
        summary('qwen/qwen4-35b-a3b'),
        summary('minimax/minimax-m4', capabilities: capabilitiesVideoOnly),
        summary('unrelated/model', providerId: 'another-provider'),
      ];
      final map = providerModelSummaryMap(summaries, 'openrouter');
      expect(
        map.keys,
        unorderedEquals(<String>[
          'google/gemini-nano-banana-3',
          'qwen/qwen4-35b-a3b',
          'minimax/minimax-m4',
        ]),
      );

      final entries = filterProviderModelEntries(
        models: models,
        summaryByKey: map,
        providerId: 'openrouter',
        providerName: 'OpenRouter',
        query: '',
      );
      // The model without a summary is skipped, the rest keep provider order.
      expect(entries.map((entry) => entry.model.id).toList(), <String>[
        'google/gemini-nano-banana-3',
        'qwen/qwen4-35b-a3b',
        'minimax/minimax-m4',
      ]);
    });

    test('filter matches tags and returns nothing for a nonsense query', () {
      final models = <core.ModelProfile>[
        model('google/gemini-nano-banana-3'),
        model('qwen/qwen4-35b-a3b'),
        model('minimax/minimax-m4'),
      ];
      final map = providerModelSummaryMap(<core.ProviderModelSummary>[
        summary(
          'google/gemini-nano-banana-3',
          capabilities: capabilitiesWithImage,
          context: smallContextSpec,
        ),
        summary('qwen/qwen4-35b-a3b'),
        summary('minimax/minimax-m4', capabilities: capabilitiesVideoOnly),
      ], 'openrouter');

      final imageEntries = filterProviderModelEntries(
        models: models,
        summaryByKey: map,
        providerId: 'openrouter',
        providerName: 'OpenRouter',
        query: 'IMAGE',
      );
      expect(imageEntries.map((entry) => entry.model.id).toList(), <String>[
        'google/gemini-nano-banana-3',
      ]);

      final noneEntries = filterProviderModelEntries(
        models: models,
        summaryByKey: map,
        providerId: 'openrouter',
        providerName: 'OpenRouter',
        query: 'zzzzqqq',
      );
      expect(noneEntries, isEmpty);
    });
  });

  group('ProviderModelListView virtualization', () {
    testWidgets('439 models build only the rows near the viewport', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final entries = <ProviderModelListEntry>[
        for (var index = 0; index < 439; index++)
          ProviderModelListEntry(
            model: model('openrouter/model-$index'),
            summary: summary('openrouter/model-$index'),
          ),
      ];
      final builtIds = <String>{};
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ProviderModelListView(
              entries: entries,
              itemBuilder: (context, entry) {
                builtIds.add(entry.model.id);
                return SizedBox(height: 56, child: Text(entry.model.id));
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Viewport plus cacheExtent holds about 20 rows, not 439.
      expect(builtIds.length, lessThan(60));
      expect(builtIds.length, greaterThan(5));
      expect(find.text('openrouter/model-0'), findsOneWidget);
      expect(find.text('openrouter/model-438'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('scrolling builds only newly visible rows', (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final entries = <ProviderModelListEntry>[
        for (var index = 0; index < 439; index++)
          ProviderModelListEntry(
            model: model('openrouter/model-$index'),
            summary: summary('openrouter/model-$index'),
          ),
      ];
      final builtIds = <String>{};
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: ProviderModelListView(
              entries: entries,
              itemBuilder: (context, entry) {
                builtIds.add(entry.model.id);
                return SizedBox(height: 56, child: Text(entry.model.id));
              },
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final initialBuilt = builtIds.length;
      expect(initialBuilt, lessThan(60));

      await tester.drag(find.byType(ListView), const Offset(0, -3000));
      await tester.pumpAndSettle();
      // About 3000px of scrolling plus the viewport: well under 439 rows.
      expect(builtIds.length, lessThan(200));
      expect(find.text('openrouter/model-0'), findsNothing);

      // Scrolling back must not rebuild rows that were already built.
      final afterScrollDown = builtIds.length;
      await tester.drag(find.byType(ListView), const Offset(0, 3000));
      await tester.pumpAndSettle();
      expect(builtIds.length, afterScrollDown);
      expect(find.text('openrouter/model-0'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}
