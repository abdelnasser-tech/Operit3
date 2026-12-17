import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart' as core;
import 'package:operit2/ui/features/settings/model/FlagshipQuickSetup.dart';

core.ProviderCatalogEntry catalogEntry(
  String typeId,
  String name,
  String category, {
  List<String> models = const <String>[],
}) {
  return core.ProviderCatalogEntry(
    providerTypeId: typeId,
    displayName: name,
    category: category,
    displayNames: const <String, String>{},
    logoAsset: null,
    logoColored: false,
    defaultEndpoint: 'https://example.test/v1/chat/completions',
    endpointOptions: const <core.ProviderEndpointOption>[],
    operations: const <core.ProviderOperationSpec>[],
    models: <core.ModelCatalogEntry>[
      for (final model in models)
        core.ModelCatalogEntry(
          providerTypeId: typeId,
          modelId: model,
          aliases: const <String>[],
          pricing: null,
          context: null,
          capabilities: null,
          builtinTools: const <core.ModelBuiltinTool>[],
          request: null,
        ),
    ],
  );
}

core.ProviderProfile provider(String id, String typeId, {String key = ''}) {
  return core.ProviderProfile(
    id: id,
    name: 'Provider $id',
    providerTypeId: typeId,
    providerType: core.ApiProviderType.fromJson(typeId),
    endpoint: 'https://example.test/v1/chat/completions',
    apiKey: key,
    useMultipleApiKeys: false,
    apiKeyPool: const <core.ApiKeyInfo>[],
    currentKeyIndex: 0,
    keyRotationMode: 'STICKY_FAILOVER',
    customHeaders: '{}',
    requestLimitPerMinute: 0,
    maxConcurrentRequests: 1,
    models: const <core.ModelProfile>[],
  );
}

core.ProviderModelSummary summary(
  String providerId,
  String typeId,
  String modelId,
) {
  return core.ProviderModelSummary(
    providerId: providerId,
    providerName: 'Provider $providerId',
    providerTypeId: typeId,
    endpoint: 'https://example.test/v1/chat/completions',
    modelId: modelId,
    capabilities: const core.ModelCapabilities(
      directImage: false,
      directAudio: false,
      directVideo: false,
      toolCall: true,
    ),
    context: const core.ModelContextSpec(
      maxContextTokens: 128000,
      contextLengthTokens: 0,
      enableMaxContextMode: false,
    ),
    pricing: null,
    thinking: const core.ModelThinkingSpec(
      supported: false,
      toggle: false,
      efforts: <core.ThinkingLevel>[],
      budget: null,
    ),
  );
}

void main() {
  group('flagshipModelScore', () {
    test('ranks flagship ids above lite and utility ids', () {
      expect(
        flagshipModelScore('vendor-2-opus'),
        greaterThan(flagshipModelScore('vendor-2-mini')),
      );
      expect(
        flagshipModelScore('vendor-3-pro'),
        greaterThan(flagshipModelScore('vendor-2-pro')),
      );
      expect(
        flagshipModelScore('vendor-2'),
        greaterThan(flagshipModelScore('vendor-2-embedding')),
      );
    });
  });

  group('buildFlagshipGroups', () {
    test('groups by category and prefers configured flagship models', () {
      final groups = buildFlagshipGroups(
        catalog: <core.ProviderCatalogEntry>[
          catalogEntry('OPENAI', 'OpenAI', 'vendor'),
          catalogEntry('OPENROUTER', 'OpenRouter', 'relay'),
          catalogEntry('OLLAMA', 'Ollama', 'local'),
        ],
        providers: <core.ProviderProfile>[
          provider('p1', 'OPENAI', key: 'saved-key'),
        ],
        summaries: <core.ProviderModelSummary>[
          summary('p1', 'OPENAI', 'vendor-2-mini'),
          summary('p1', 'OPENAI', 'vendor-2-pro'),
          summary('p1', 'OPENAI', 'vendor-1'),
        ],
      );
      expect(
        groups.map((group) => group.title),
        <String>['Model vendors', 'Relays and aggregators', 'Local providers'],
      );
      final openAi = groups.first.presets.first;
      expect(openAi.modelId, 'vendor-2-pro');
      expect(openAi.source, FlagshipModelSource.configured);
      expect(openAi.readyToApply, isTrue);
    });

    test('catalog fixed models are used when nothing is configured', () {
      final groups = buildFlagshipGroups(
        catalog: <core.ProviderCatalogEntry>[
          catalogEntry(
            'OPENAI_CODEX',
            'OpenAI Codex',
            'subscription',
            models: const <String>['codex-1', 'codex-2-pro'],
          ),
        ],
        providers: const <core.ProviderProfile>[],
        summaries: const <core.ProviderModelSummary>[],
      );
      final preset = groups.single.presets.first;
      expect(preset.modelId, 'codex-2-pro');
      expect(preset.source, FlagshipModelSource.catalog);
      expect(preset.readyToApply, isFalse);
    });

    test('providers without known models stay reachable as editable', () {
      final groups = buildFlagshipGroups(
        catalog: <core.ProviderCatalogEntry>[
          catalogEntry('DEEPSEEK', 'DeepSeek', 'vendor'),
        ],
        providers: const <core.ProviderProfile>[],
        summaries: const <core.ProviderModelSummary>[],
      );
      final preset = groups.single.presets.single;
      expect(preset.source, FlagshipModelSource.editable);
      expect(preset.modelId, isEmpty);
      expect(preset.readyToApply, isFalse);
    });

    test('configured provider without a key is not one-tap ready', () {
      final groups = buildFlagshipGroups(
        catalog: <core.ProviderCatalogEntry>[
          catalogEntry('OPENAI', 'OpenAI', 'vendor'),
        ],
        providers: <core.ProviderProfile>[provider('p1', 'OPENAI')],
        summaries: <core.ProviderModelSummary>[
          summary('p1', 'OPENAI', 'vendor-2-pro'),
        ],
      );
      expect(groups.single.presets.single.readyToApply, isFalse);
    });
  });

  group('validateFlagshipDraft', () {
    FlagshipApplyDraft draft({
      String modelId = 'vendor-2-pro',
      String endpoint = 'https://example.test/v1',
      Set<core.FunctionType> functions = const <core.FunctionType>{
        core.FunctionType.chat,
      },
      bool followChat = false,
    }) {
      return FlagshipApplyDraft(
        providerName: 'Vendor',
        endpoint: endpoint,
        apiKey: '',
        modelId: modelId,
        functions: functions,
        allFunctionsFollowChat: followChat,
      );
    }

    test('clean draft passes, empty model and bad endpoint fail plainly', () {
      expect(validateFlagshipDraft(draft()), isEmpty);
      expect(validateFlagshipDraft(draft(modelId: ' ')), hasLength(1));
      expect(
        validateFlagshipDraft(draft(endpoint: 'example.test')),
        hasLength(1),
      );
      expect(
        validateFlagshipDraft(draft(functions: const <core.FunctionType>{})),
        hasLength(1),
      );
      expect(
        validateFlagshipDraft(
          draft(functions: const <core.FunctionType>{}, followChat: true),
        ),
        isEmpty,
      );
    });
  });
}
