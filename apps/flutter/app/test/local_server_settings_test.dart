import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/settings/local_models/LocalServerSettings.dart';

void main() {
  group('LocalServerKind', () {
    test('kinds have known default ports and provider types', () {
      expect(LocalServerKind.ollama.defaultPort, 11434);
      expect(LocalServerKind.lmStudio.defaultPort, 1234);
      expect(LocalServerKind.llamaCpp.defaultPort, 8080);
      expect(LocalServerKind.localAi.defaultPort, 8080);
      expect(LocalServerKind.gpt4All.defaultPort, 4891);
      expect(LocalServerKind.koboldCpp.defaultPort, 5001);
      expect(LocalServerKind.jan.defaultPort, 1337);
      expect(LocalServerKind.textGen.defaultPort, 5000);
      expect(LocalServerKind.genericOpenAi.defaultPort, 8000);
      expect(LocalServerKind.ollama.defaultBaseUrl, 'http://localhost:11434');
      expect(LocalServerKind.lmStudio.displayName, 'LM Studio');
      expect(LocalServerKind.ollama.providerTypeId, 'OLLAMA');
      expect(LocalServerKind.lmStudio.providerTypeId, 'LMSTUDIO');
      expect(LocalServerKind.llamaCpp.providerTypeId, 'OPENAI_LOCAL');
      expect(LocalServerKind.textGen.providerTypeId, 'OPENAI_LOCAL');
      expect(LocalServerKind.fromId('lm-studio'), LocalServerKind.lmStudio);
      expect(LocalServerKind.fromId('oobabooga'), LocalServerKind.textGen);
      expect(LocalServerKind.fromId('nope'), isNull);
      expect(
        LocalServerKind.fromProviderTypeId('OLLAMA'),
        LocalServerKind.ollama,
      );
      expect(LocalServerKind.ollama.hasNativeOllamaApi, isTrue);
      expect(LocalServerKind.lmStudio.hasNativeOllamaApi, isFalse);
    });
  });

  group('normalizeLocalServerBaseUrl', () {
    test('strips API paths and adds a scheme', () {
      expect(
        normalizeLocalServerBaseUrl(
          'http://localhost:11434/v1/chat/completions',
        ),
        'http://localhost:11434',
      );
      expect(
        normalizeLocalServerBaseUrl('localhost:11434/v1'),
        'http://localhost:11434',
      );
      expect(
        normalizeLocalServerBaseUrl('192.168.1.10:1234/'),
        'http://192.168.1.10:1234',
      );
      expect(
        normalizeLocalServerBaseUrl('http://localhost:11434/api/chat'),
        'http://localhost:11434',
      );
      expect(
        normalizeLocalServerBaseUrl(
          'https://my-server.example.com:8080/v1/models',
        ),
        'https://my-server.example.com:8080',
      );
      expect(
        normalizeLocalServerBaseUrl('  http://localhost:11434/  '),
        'http://localhost:11434',
      );
      expect(normalizeLocalServerBaseUrl(''), '');
    });
  });

  group('LocalServerConfig', () {
    test('derives every endpoint from the base URL', () {
      const config = LocalServerConfig(
        kind: LocalServerKind.ollama,
        baseUrl: 'http://localhost:11434/v1/chat/completions',
        model: 'llama3.1:8b',
      );
      expect(config.normalizedBaseUrl, 'http://localhost:11434');
      expect(
        config.chatCompletionsUrl,
        'http://localhost:11434/v1/chat/completions',
      );
      expect(config.modelsUrl, 'http://localhost:11434/v1/models');
      expect(config.ollamaTagsUrl, 'http://localhost:11434/api/tags');
      expect(config.ollamaVersionUrl, 'http://localhost:11434/api/version');
      expect(config.ollamaChatUrl, 'http://localhost:11434/api/chat');
      expect(config.ollamaPullUrl, 'http://localhost:11434/api/pull');
      expect(config.ollamaDeleteUrl, 'http://localhost:11434/api/delete');
      expect(config.ollamaShowUrl, 'http://localhost:11434/api/show');
      expect(config.timeoutSecs, LocalServerConfig.defaultTimeoutSecs);
      expect(config.autoDiscover, isTrue);
    });
  });

  group('request bodies', () {
    test('OpenAI chat body is OpenAI-compatible', () {
      const config = LocalServerConfig(
        kind: LocalServerKind.ollama,
        baseUrl: 'http://localhost:11434',
        model: 'llama3.1:8b',
      );
      final messages = <Map<String, Object?>>[
        {'role': 'user', 'content': 'Hello'},
      ];
      final body = buildOpenAiChatBody(config, messages, stream: true);
      expect(body['model'], 'llama3.1:8b');
      expect(body['messages'], messages);
      expect(body['stream'], isTrue);
    });

    test('Ollama chat body carries server options only when set', () {
      const plain = LocalServerConfig(
        kind: LocalServerKind.ollama,
        baseUrl: 'http://localhost:11434',
        model: 'llama3.1:8b',
      );
      const messages = <Map<String, Object?>>[
        {'role': 'user', 'content': 'Hello'},
      ];
      final plainBody = buildOllamaChatBody(plain, messages, stream: false);
      expect(plainBody['model'], 'llama3.1:8b');
      expect(plainBody['stream'], isFalse);
      expect(plainBody['keep_alive'], '5m');
      expect(plainBody.containsKey('options'), isFalse);

      const configured = LocalServerConfig(
        kind: LocalServerKind.ollama,
        baseUrl: 'http://localhost:11434',
        model: 'llama3.1:8b',
        options: LocalServerOptions(
          contextSize: 8192,
          threads: 8,
          gpuLayers: -1,
        ),
      );
      final body = buildOllamaChatBody(configured, messages, stream: true);
      final options = body['options'] as Map<String, Object?>;
      expect(options['num_ctx'], 8192);
      expect(options['num_thread'], 8);
      expect(options['num_gpu'], -1);
      expect(body['stream'], isTrue);
    });

    test('pull, delete, and show bodies name the model', () {
      expect(buildLocalServerPullBody('llama3.1:8b')['name'], 'llama3.1:8b');
      expect(buildLocalServerPullBody('llama3.1:8b')['stream'], isFalse);
      expect(buildLocalServerDeleteBody('llama3.1:8b')['name'], 'llama3.1:8b');
      expect(buildLocalServerShowBody('llama3.1:8b')['name'], 'llama3.1:8b');
    });
  });

  group('response parsing', () {
    test('Ollama tags parse with details and without', () {
      final models = parseOllamaTags(<String, Object?>{
        'models': <Object?>[
          <String, Object?>{
            'name': 'llama3.1:8b',
            'modified_at': '2026-01-05T12:00:00Z',
            'size': 4700000000,
            'details': <String, Object?>{
              'family': 'llama',
              'parameter_size': '8.0B',
              'quantization_level': 'Q4_K_M',
            },
          },
          <String, Object?>{'name': 'tiny', 'size': 1000},
          <String, Object?>{'size': 5},
          <String, Object?>{'name': '  '},
        ],
      });
      expect(models.length, 2);
      expect(models[0].name, 'llama3.1:8b');
      expect(models[0].sizeBytes, 4700000000);
      expect(models[0].parameterSize, '8.0B');
      expect(models[0].quantization, 'Q4_K_M');
      expect(models[0].family, 'llama');
      expect(models[0].modifiedAt, '2026-01-05T12:00:00Z');
      expect(models[0].sizeGib, greaterThan(4.0));
      expect(models[1].name, 'tiny');
      expect(models[1].quantization, isNull);
      expect(parseOllamaTags(<String, Object?>{}), isEmpty);
    });

    test('OpenAI models parse preserves order and dedupes', () {
      final models = parseOpenAiModels(<String, Object?>{
        'object': 'list',
        'data': <Object?>[
          <String, Object?>{'id': 'llama-3.1-8b'},
          <String, Object?>{'id': ' qwen2.5-7b '},
          <String, Object?>{'id': 'llama-3.1-8b'},
          <String, Object?>{'id': ''},
          <String, Object?>{},
        ],
      });
      expect(models, <String>['llama-3.1-8b', 'qwen2.5-7b']);
      expect(parseOpenAiModels(<String, Object?>{'data': 'nope'}), isEmpty);
    });

    test('streamed lines yield text deltas only', () {
      expect(
        parseOllamaChatLine(
          '{"model":"llama3.1:8b","message":{"role":"assistant","content":"Hello"},"done":false}',
        ),
        'Hello',
      );
      expect(
        parseOllamaChatLine('{"model":"llama3.1:8b","done":true}'),
        isNull,
      );
      expect(parseOllamaChatLine(''), isNull);
      expect(parseOllamaChatLine('not json'), isNull);
      expect(
        parseOpenAiSseLine(
          'data: {"id":"x","choices":[{"delta":{"content":"Hi"}}]}',
        ),
        'Hi',
      );
      expect(parseOpenAiSseLine('data: [DONE]'), isNull);
      expect(parseOpenAiSseLine(': keep-alive'), isNull);
      expect(parseOpenAiSseLine(''), isNull);
      expect(
        parseOpenAiSseLine('data: {"choices":[{"delta":{"content":""}}]}'),
        isNull,
      );
    });

    test('Ollama version parses', () {
      expect(
        parseOllamaVersion(<String, Object?>{'version': '0.12.3'}),
        '0.12.3',
      );
      expect(parseOllamaVersion(<String, Object?>{}), isNull);
    });
  });

  group('VRAM estimate', () {
    test('model names yield size and quantization', () {
      expect(parseParameterCountBillions('llama3.1:8b'), 8.0);
      expect(
        parseParameterCountBillions('qwen2.5:0.5b-instruct-q4_k_m'),
        0.5,
      );
      expect(parseParameterCountBillions('mistral-7b'), 7.0);
      expect(parseParameterCountBillions('deepseek-r1:70b'), 70.0);
      expect(parseParameterCountBillions('gpt-oss:120b'), 120.0);
      expect(parseParameterCountBillions('some-model'), isNull);
      expect(parseParameterCountBillions('web-search'), isNull);
      expect(
        inferQuantization('llama3.1:8b-instruct-q4_k_m'),
        'Q4_K_M',
      );
      expect(inferQuantization('llama3.1:8b'), isNull);
      expect(bytesPerParameterForQuant('Q4_K_M'), 0.59);
      expect(bytesPerParameterForQuant('f16'), 2.0);
      expect(bytesPerParameterForQuant('Q8_0'), 1.05);
      expect(bytesPerParameterForQuant('unknown'), 0.59);
    });

    test('estimate matches weights plus KV cache plus overhead', () {
      // 8B Q4_K_M, 32 layers, 4096 hidden, 4096 context tokens:
      // weights 8e9 * 0.59 = 4.72 GB; KV 2*32*4096*2 bytes/token * 4096 = 2.0 GiB.
      final estimate = estimateVram(
        parameterBillions: 8.0,
        quantization: 'Q4_K_M',
        contextTokens: 4096,
        layers: 32,
        hiddenSize: 4096,
      );
      expect(
        estimate.weightsGib,
        closeTo(4.72 * 1000000000.0 / 1073741824.0, 0.01),
      );
      expect(estimate.kvCacheGib, closeTo(2.0, 0.01));
      expect(estimate.overheadBytes, vramOverheadBytes);
      expect(
        estimate.totalGib,
        closeTo(estimate.weightsGib + 2.0 + 0.5, 0.01),
      );
      expect(kvCacheBytesPerToken(32, 4096), 524288);

      final fromName = estimateVramForModel('llama3.1:8b-instruct-q4_k_m', 4096)!;
      expect(fromName.totalGib, closeTo(estimate.totalGib, 0.01));
      expect(estimateVramForModel('some-model', 4096), isNull);
    });

    test('can-run verdicts use VRAM first, then RAM', () {
      final estimate = estimateVram(
        parameterBillions: 8.0,
        quantization: 'Q4_K_M',
        contextTokens: 4096,
        layers: 32,
        hiddenSize: 4096,
      );
      final fits = checkCanRun(
        estimate,
        availableVramGib: 16.0,
        systemRamGib: 32.0,
      );
      expect(fits.verdict, CanRunVerdict.fitsVram);
      expect(fits.message, contains('Fits in VRAM'));

      final cpu = checkCanRun(
        estimate,
        availableVramGib: 4.0,
        systemRamGib: 32.0,
      );
      expect(cpu.verdict, CanRunVerdict.fitsSystemRam);
      expect(cpu.message, contains('system RAM'));

      final tooLarge = checkCanRun(
        estimate,
        availableVramGib: 4.0,
        systemRamGib: 8.0,
      );
      expect(tooLarge.verdict, CanRunVerdict.tooLarge);
      expect(tooLarge.message, contains('Too large'));

      final noGpu = checkCanRun(estimate, systemRamGib: 32.0);
      expect(noGpu.verdict, CanRunVerdict.fitsSystemRam);
      final unknown = checkCanRun(estimate);
      expect(unknown.verdict, CanRunVerdict.tooLarge);
    });
  });

  group('local errors', () {
    test('errors name the server and the missing model', () {
      final unreachable = localServerUnreachableMessage('http://localhost:11434');
      expect(unreachable, contains('http://localhost:11434'));
      expect(unreachable, contains('unreachable'));
      expect(unreachable, contains('Ollama'));

      final missing = localServerHttpErrorMessage(
        404,
        "model 'x' not found",
        model: 'x',
      );
      expect(missing, contains('not on the local server'));
      expect(missing, contains('Pull'));

      final denied = localServerHttpErrorMessage(403, '');
      expect(denied, contains('403'));

      final other = localServerHttpErrorMessage(500, 'boom');
      expect(other, contains('500'));
      expect(other, contains('boom'));
    });
  });
}
