import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart' as core;
import 'package:operit2/ui/features/chat/components/style/input/agent/AgentModelSelectorPopup.dart';
import 'package:operit2/ui/features/settings/model/ModelFilter.dart';

/// Verifies saved model filters: matching, JSON round-trip, per-provider
/// persistence through the store, and the picker's flat virtualized list.
void main() {
  const capabilitiesImage = core.ModelCapabilities(
    directImage: true,
    directAudio: false,
    directVideo: false,
    toolCall: true,
  );
  const capabilitiesPlain = core.ModelCapabilities(
    directImage: false,
    directAudio: false,
    directVideo: false,
    toolCall: false,
  );
  const context1M = core.ModelContextSpec(maxContextTokens: 1000000, contextLengthTokens: 0, enableMaxContextMode: false);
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

  core.ModelProfile model(String id, {double? creditRate}) {
    return core.ModelProfile(
      id: id,
      custom: false,
      unavailable: false,
      hiddenFromPicker: false,
      pricingOverride: null,
      contextOverride: context1M,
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
      listed: creditRate == null
          ? null
          : core.ModelListedSpec(
              pricing: null,
              context: null,
              capabilities: null,
              supportsStructuredTools: null,
              maxOutputTokens: null,
              thinking: null,
              creditRate: creditRate,
              name: null,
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
    core.ModelContextSpec context = context1M,
    bool thinking = false,
  }) {
    return core.ProviderModelSummary(
      providerId: 'openrouter',
      providerName: 'OpenRouter',
      providerTypeId: 'OPENROUTER',
      endpoint: 'https://openrouter.ai/api/v1',
      modelId: modelId,
      capabilities: capabilities,
      context: context,
      pricing: null,
      thinking: core.ModelThinkingSpec(
        supported: thinking,
        toggle: false,
        efforts: [],
        budget: null,
      ),
      listedName: null,
    );
  }

  bool matches({
    required String modelId,
    core.ModelCapabilities capabilities = capabilitiesPlain,
    bool thinking = false,
    int? contextTokens = 1000000,
    bool free = false,
    bool unavailable = false,
    bool hiddenFromPicker = false,
    String query = '',
    SavedModelFilter? filter,
  }) {
    return modelMatchesSavedFilter(
      modelId: modelId,
      displayName: modelId,
      providerName: 'OpenRouter',
      capabilities: capabilities,
      thinkingSupported: thinking,
      contextTokens: contextTokens,
      contextLabel: contextTokens == null ? null : '1M',
      free: free,
      custom: false,
      unavailable: unavailable,
      hiddenFromPicker: hiddenFromPicker,
      query: query,
      filter: filter,
    );
  }

  group('SavedModelFilter JSON', () {
    test('round-trips capabilities, context, and pinned model ids', () {
      const filter = SavedModelFilter(
        id: 'f1',
        name: 'Free image list',
        query: 'gemini',
        capabilities: {
          ModelFilterCapability.image,
          ModelFilterCapability.thinking,
        },
        freeOnly: true,
        minContextTokens: 131072,
        modelIds: {'google/gemini-nano-banana-3', 'qwen/qwen4-35b-a3b'},
      );
      final decoded = SavedModelFilter.fromJson(filter.toJson());
      expect(decoded.id, 'f1');
      expect(decoded.name, 'Free image list');
      expect(decoded.query, 'gemini');
      expect(decoded.capabilities, <ModelFilterCapability>{
        ModelFilterCapability.image,
        ModelFilterCapability.thinking,
      });
      expect(decoded.freeOnly, isTrue);
      expect(decoded.minContextTokens, 131072);
      expect(decoded.modelIds, <String>{
        'google/gemini-nano-banana-3',
        'qwen/qwen4-35b-a3b',
      });
      expect(decoded.pinsModels, isTrue);
      expect(decoded.isEmpty, isFalse);
    });

    test('unknown capability names are ignored, not crashed on', () {
      final decoded = SavedModelFilter.fromJson(<String, Object?>{
        'id': 'f2',
        'name': 'Old',
        'capabilities': <Object?>['image', 'teleport'],
        'modelIds': <Object?>[],
      });
      expect(decoded.capabilities, <ModelFilterCapability>{
        ModelFilterCapability.image,
      });
    });

    test('an empty filter matches everything and is empty', () {
      const filter = SavedModelFilter(id: 'f3', name: 'Empty');
      expect(filter.isEmpty, isTrue);
      expect(filter.pinsModels, isFalse);
      expect(matches(modelId: 'anything/model'), isTrue);
    });
  });

  group('modelMatchesSavedFilter', () {
    test('capability, thinking, free, and context all combine', () {
      const filter = SavedModelFilter(
        id: 'f1',
        name: 'Strict',
        capabilities: {
          ModelFilterCapability.image,
          ModelFilterCapability.thinking,
        },
        freeOnly: true,
        minContextTokens: 1000000,
      );
      expect(
        matches(
          modelId: 'a/model',
          capabilities: capabilitiesImage,
          thinking: true,
          free: true,
          filter: filter,
        ),
        isTrue,
      );
      expect(
        matches(
          modelId: 'a/model',
          capabilities: capabilitiesImage,
          thinking: false,
          free: true,
          filter: filter,
        ),
        isFalse,
        reason: 'thinking required',
      );
      expect(
        matches(
          modelId: 'a/model',
          capabilities: capabilitiesImage,
          thinking: true,
          free: false,
          filter: filter,
        ),
        isFalse,
        reason: 'free required',
      );
      expect(
        matches(
          modelId: 'a/model',
          capabilities: capabilitiesImage,
          thinking: true,
          free: true,
          contextTokens: 131000,
          filter: filter,
        ),
        isFalse,
        reason: '1M context required',
      );
    });

    test('pinned model ids only match those models', () {
      const filter = SavedModelFilter(
        id: 'f1',
        name: 'My list',
        modelIds: {'qwen/qwen4-35b-a3b'},
      );
      expect(matches(modelId: 'qwen/qwen4-35b-a3b', filter: filter), isTrue);
      expect(
        matches(modelId: 'google/gemini-nano-banana-3', filter: filter),
        isFalse,
      );
    });

    test('a live query narrows the saved filter further', () {
      const filter = SavedModelFilter(
        id: 'f1',
        name: 'Image models',
        capabilities: {ModelFilterCapability.image},
      );
      expect(
        matches(
          modelId: 'google/gemini-nano-banana-3',
          capabilities: capabilitiesImage,
          query: 'banana',
          filter: filter,
        ),
        isTrue,
      );
      expect(
        matches(
          modelId: 'google/gemini-nano-banana-3',
          capabilities: capabilitiesImage,
          query: 'qwen',
          filter: filter,
        ),
        isFalse,
      );
    });

    test('unavailable and hidden models still pass saved filters', () {
      const filter = SavedModelFilter(
        id: 'f1',
        name: 'Retired',
        query: 'unavailable hidden',
      );
      expect(
        matches(
          modelId: 'example/retired-model',
          unavailable: true,
          hiddenFromPicker: true,
          filter: filter,
        ),
        isTrue,
      );
    });

    test('the stored query applies when the live query is empty', () {
      const filter = SavedModelFilter(
        id: 'f1',
        name: 'Qwen only',
        query: 'qwen',
      );
      expect(matches(modelId: 'qwen/qwen4-35b-a3b', filter: filter), isTrue);
      expect(
        matches(modelId: 'google/gemini-nano-banana-3', filter: filter),
        isFalse,
      );
    });
  });

  group('ProviderModelFilterSet', () {
    test('round-trips saved filters and the active id', () {
      const set = ProviderModelFilterSet(
        saved: [
          SavedModelFilter(id: 'a', name: 'A'),
          SavedModelFilter(
            id: 'b',
            name: 'B',
            capabilities: {ModelFilterCapability.video},
          ),
        ],
        activeId: 'b',
      );
      final decoded = ProviderModelFilterSet.fromJson(set.toJson());
      expect(decoded.saved.map((f) => f.id).toList(), ['a', 'b']);
      expect(decoded.active?.id, 'b');
      expect(decoded.active?.capabilities, <ModelFilterCapability>{
        ModelFilterCapability.video,
      });
    });

    test('an active id with no matching filter is not active', () {
      const set = ProviderModelFilterSet(
        saved: [SavedModelFilter(id: 'a', name: 'A')],
        activeId: 'gone',
      );
      expect(set.active, isNull);
    });

    test('garbage JSON decodes to an empty set', () {
      expect(ProviderModelFilterSet.fromJson(null).saved, isEmpty);
      expect(ProviderModelFilterSet.fromJson('nope').active, isNull);
    });

    test('decodes plain maps as returned by the Core preference store', () {
      // Core decodes stored JSON as Map<dynamic, dynamic>, not
      // Map<String, Object?>, so the decode must not require the latter.
      final stored = <dynamic, dynamic>{
        'saved': <dynamic>[
          <dynamic, dynamic>{
            'id': 'b',
            'name': 'B',
            'capabilities': <dynamic>['video'],
            'modelIds': <dynamic>[],
          },
        ],
        'activeId': 'b',
      };
      final decoded = ProviderModelFilterSet.fromJson(stored);
      expect(decoded.saved.map((f) => f.id).toList(), ['b']);
      expect(decoded.active?.capabilities, <ModelFilterCapability>{
        ModelFilterCapability.video,
      });
    });
  });

  group('ModelFilterStore with in-memory storage', () {
    test(
      'saves and loads per provider, isolated from other providers',
      () async {
        final store = ModelFilterStore(_InMemoryModelFilterStorage());
        final openRouterFilter = SavedModelFilter.create(
          name: 'Free image',
          capabilities: {ModelFilterCapability.image},
          freeOnly: true,
        );
        await store.saveFilter('openrouter', openRouterFilter);
        await store.setActive('openrouter', openRouterFilter.id);

        final loaded = await store.load('openrouter');
        expect(loaded.saved.map((f) => f.name).toList(), ['Free image']);
        expect(loaded.active?.id, openRouterFilter.id);

        // Another provider is untouched.
        final other = await store.load('nvidia');
        expect(other.saved, isEmpty);
        expect(other.active, isNull);
      },
    );

    test('deleting the active filter restores the full list', () async {
      final store = ModelFilterStore(_InMemoryModelFilterStorage());
      final filter = SavedModelFilter.create(name: 'Mine');
      await store.saveFilter('openrouter', filter);
      await store.setActive('openrouter', filter.id);
      expect((await store.load('openrouter')).active?.id, filter.id);

      final after = await store.deleteFilter('openrouter', filter.id);
      expect(after.saved, isEmpty);
      expect(after.active, isNull);
    });

    test('clearing the active filter keeps the saved list', () async {
      final store = ModelFilterStore(_InMemoryModelFilterStorage());
      final filter = SavedModelFilter.create(name: 'Mine');
      await store.saveFilter('openrouter', filter);
      await store.setActive('openrouter', filter.id);

      final after = await store.setActive('openrouter', null);
      expect(after.saved, hasLength(1));
      expect(after.active, isNull);
    });

    test('saving a filter twice replaces it, not duplicates it', () async {
      final store = ModelFilterStore(_InMemoryModelFilterStorage());
      const filter = SavedModelFilter(id: 'same', name: 'First');
      await store.saveFilter('openrouter', filter);
      await store.saveFilter('openrouter', filter.copyWith(name: 'Renamed'));
      final loaded = await store.load('openrouter');
      expect(loaded.saved, hasLength(1));
      expect(loaded.saved.first.name, 'Renamed');
    });
  });

  group('picker family cap', () {
    test('50 fits inline, 51 opens a flat list', () {
      expect(modelFamilyNeedsFlatList(50), isFalse);
      expect(modelFamilyNeedsFlatList(51), isTrue);
      expect(modelFamilyNeedsFlatList(368), isTrue);
      expect(modelPickerFamilyCap, 50);
    });
  });

  group('ModelPickerFlatList virtualization', () {
    testWidgets('439 picker models build only the rows near the viewport', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(300, 420);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final provider = core.ProviderProfile(
        id: 'openrouter',
        name: 'OpenRouter',
        providerTypeId: 'OPENROUTER',
        providerType: core.ApiProviderType.openrouter,
        authMethodId: null,
        endpoint: 'https://openrouter.ai/api/v1',
        apiKey: '',
        useMultipleApiKeys: false,
        apiKeyPool: const [],
        currentKeyIndex: 0,
        keyRotationMode: 'ROUND_ROBIN',
        customHeaders: '{}',
        requestLimitPerMinute: 0,
        maxConcurrentRequests: 1,
        models: const [],
        modelListCustomized: false,
        lastModelSyncAtMillis: 0,
        lastModelSyncError: null,
      );
      final entries = <PickerModelEntry>[
        for (var index = 0; index < 439; index++)
          PickerModelEntry(
            provider: provider,
            model: model('openrouter/model-$index'),
            summary: summary('openrouter/model-$index'),
            saved: index < 3,
          ),
      ];
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SizedBox(
              height: 260,
              child: ModelPickerFlatList(
                entries: entries,
                selectedProviderId: 'openrouter',
                selectedModelId: 'openrouter/model-0',
                onSelect: (_, _) {},
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Display names are formatted ids: openrouter/model-0 shows as Model 0.
      // Only rows near the viewport exist in the tree; the last row is not
      // built at all, which is what makes the 439-model picker scroll.
      expect(find.text('Model 0'), findsOneWidget);
      expect(find.text('Model 438'), findsNothing);
      expect(tester.takeException(), isNull);

      // Scrolling down builds newly visible rows and drops the first ones.
      await tester.drag(find.byType(ListView), const Offset(0, -2000));
      await tester.pumpAndSettle();
      expect(find.text('Model 0'), findsNothing);
      expect(find.text('Model 438'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('long model names wrap instead of truncating', (
      tester,
    ) async {
      // The picker is capped well past phone width, so placement margins
      // and safe areas set the real width on a phone.
      expect(modelPickerMaxWidth, 640);
      expect(modelPickerMaxHeight, 760);
      tester.view.physicalSize = const Size(400, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final provider = core.ProviderProfile(
        id: 'opencode',
        name: 'OpenCode Go',
        providerTypeId: 'OPENCODE',
        providerType: core.ApiProviderType.openrouter,
        authMethodId: null,
        endpoint: 'https://example.invalid/v1',
        apiKey: '',
        useMultipleApiKeys: false,
        apiKeyPool: const [],
        currentKeyIndex: 0,
        keyRotationMode: 'ROUND_ROBIN',
        customHeaders: '{}',
        requestLimitPerMinute: 0,
        maxConcurrentRequests: 1,
        models: const [],
        modelListCustomized: false,
        lastModelSyncAtMillis: 0,
        lastModelSyncError: null,
      );
      const modelId = 'opencode/crouton-alpine-preview-long-name';
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SizedBox(
              width: 376,
              height: 200,
              child: ModelPickerFlatList(
                entries: <PickerModelEntry>[
                  PickerModelEntry(
                    provider: provider,
                    model: model(modelId),
                    summary: summary(
                      modelId,
                      capabilities: capabilitiesImage,
                      thinking: true,
                    ),
                  ),
                ],
                selectedProviderId: 'opencode',
                selectedModelId: modelId,
                onSelect: (_, _) {},
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      final name = find.text('Crouton Alpine Preview Long Name');
      expect(name, findsOneWidget);
      final text = tester.widget<Text>(name);
      expect(text.overflow, isNot(TextOverflow.ellipsis));
      expect(text.maxLines, isNull);
      expect(text.softWrap, isTrue);
      final paragraph = tester.renderObject<RenderParagraph>(name);
      expect(paragraph.didExceedMaxLines, isFalse);
      expect(tester.takeException(), isNull);
    });
  });
}

/// In-memory stand-in for the Core preference store.
class _InMemoryModelFilterStorage implements ModelFilterStorage {
  final _values = <String, Object?>{};

  @override
  Future<Object?> read(String fileName, String key) async {
    return _values['$fileName:$key'];
  }

  @override
  Future<void> write(String fileName, String key, Object? value) async {
    _values['$fileName:$key'] = value;
  }

  @override
  Future<void> remove(String fileName, String key) async {
    _values.remove('$fileName:$key');
  }
}
