import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/data/preferences/UserPreferencesManager.dart';
import 'package:operit2/l10n/generated/app_localizations.dart';
import 'package:operit2/ui/features/settings/model/ModelParameters.dart';
import 'package:operit2/ui/theme/OperitTheme.dart';

Widget _themed(Widget child) => OperitTheme(
  initialThemePreferenceSnapshot:
      UserPreferencesManager.defaultThemePreferenceSnapshot,
  initialThemeIsReady: false,
  unconfiguredChildEnabled: true,
  hostInteractionHostsEnabled: false,
  child: Scaffold(body: SingleChildScrollView(child: child)),
);

ModelParameterData _stored(
  String id,
  Object? value, {
  bool enabled = true,
}) {
  final definition = ModelParameterData.defaults().firstWhere(
    (parameter) => parameter.id == id,
  );
  return ModelParameterData(
    id: definition.id,
    name: definition.name,
    apiName: definition.apiName,
    description: definition.description,
    defaultValue: definition.defaultValue,
    currentValue: value,
    isEnabled: enabled,
    valueType: definition.valueType,
    minValue: definition.minValue,
    maxValue: definition.maxValue,
    category: definition.category,
    isCustom: false,
  );
}

void main() {
  group('ModelParameterData', () {
    test('defaults cover every standard parameter, all disabled', () {
      final defaults = ModelParameterData.defaults();
      expect(
        defaults.map((parameter) => parameter.id).toList(),
        [
          'max_tokens',
          'temperature',
          'top_p',
          'top_k',
          'presence_penalty',
          'frequency_penalty',
          'repetition_penalty',
          'stop',
          'seed',
        ],
      );
      expect(defaults.every((parameter) => !parameter.isEnabled), isTrue);
      expect(defaults[0].currentValue, 4096);
      expect(defaults[1].currentValue, 1.0);
      expect(defaults[6].currentValue, 1.0);
      expect(defaults[7].currentValue, <Object?>[]);
      expect(defaults[8].currentValue, 0);
    });

    test('mergeWithDefaults overlays stored values and keeps customs last', () {
      final custom = ModelParameterData(
        id: 'logit_bias',
        name: 'Logit bias',
        apiName: 'logit_bias',
        description: '',
        defaultValue: <String, Object?>{},
        currentValue: <String, Object?>{'123': -5},
        isEnabled: true,
        valueType: 'OBJECT',
        minValue: null,
        maxValue: null,
        category: 'OTHER',
        isCustom: true,
      );
      final merged = ModelParameterData.mergeWithDefaults([
        _stored('temperature', 0.2),
        custom,
      ]);
      expect(merged.length, 10);
      expect(merged[1].currentValue, 0.2);
      expect(merged[1].isEnabled, isTrue);
      expect(merged[9].id, 'logit_bias');
      expect(merged[0].isEnabled, isFalse);
    });

    test('clamped keeps numbers inside their definition ranges', () {
      expect(_stored('temperature', 5.0).clamped().currentValue, 5.0);
      expect(_stored('top_p', -0.5).clamped().currentValue, 0.0);
      expect(_stored('max_tokens', 0).clamped().currentValue, 1);
      expect(_stored('top_k', 250).clamped().currentValue, 250);
      expect(_stored('seed', -1).clamped().currentValue, 0);
      expect(_stored('temperature', '0.7').clamped().currentValue, 0.7);
    });

    test('clamped normalizes stop sequences without dropping any', () {
      final parameter = _stored('stop', [
        'a',
        '',
        'b',
        7,
        'c',
        'd',
        'e',
      ]);
      expect(parameter.clamped().currentValue, ['a', 'b', 'c', 'd', 'e']);
      expect(_stored('stop', 'END').clamped().currentValue, ['END']);
    });

    test('mergeWithOverrides replaces by id and appends new entries', () {
      final base = ModelParameterData.mergeWithDefaults([]);
      final merged = ModelParameterData.mergeWithOverrides(base, [
        _stored('temperature', 0.2),
      ]);
      expect(merged[1].currentValue, 0.2);
      expect(merged[1].isEnabled, isTrue);
      final disabled = _stored('temperature', 0.2, enabled: false);
      final mergedOff = ModelParameterData.mergeWithOverrides(
        merged,
        [disabled],
      );
      expect(mergedOff[1].isEnabled, isFalse);
    });

    test('parseModelParameterList skips bad entries instead of failing', () {
      final parsed = parseModelParameterList([
        {
          'id': 'temperature',
          'apiName': 'temperature',
          'currentValue': 0.3,
          'isEnabled': true,
          'valueType': 'FLOAT',
        },
        {'id': '', 'apiName': 'temperature'},
        'not a map',
        {'apiName': 'temperature'},
      ]);
      expect(parsed.length, 1);
      expect(parsed.single.id, 'temperature');
      expect(parsed.single.currentValue, 0.3);
    });

    test('toJson round-trips through fromJson', () {
      final parameter = _stored('temperature', 0.4);
      final restored = ModelParameterData.fromJson(parameter.toJson());
      expect(restored.id, 'temperature');
      expect(restored.currentValue, 0.4);
      expect(restored.isEnabled, isTrue);
      expect(restored.valueType, 'FLOAT');
    });
  });

  group('droppedModelParameterApiNames', () {
    test('DeepSeek drops top_k and repetition_penalty, keeps the rest', () {
      expect(
        droppedModelParameterApiNames('DEEPSEEK'),
        {'top_k', 'repetition_penalty'},
      );
      expect(
        droppedModelParameterApiNames('deepseek'),
        {'top_k', 'repetition_penalty'},
      );
    });

    test('OpenAI drops top_k and repetition_penalty, keeps penalties', () {
      expect(
        droppedModelParameterApiNames('OPENAI'),
        {'top_k', 'repetition_penalty'},
      );
      expect(
        droppedModelParameterApiNames('XAI'),
        {'top_k', 'repetition_penalty'},
      );
    });

    test('Claude drops penalties and seed, keeps top_k and stop', () {
      expect(
        droppedModelParameterApiNames('ANTHROPIC'),
        {
          'frequency_penalty',
          'presence_penalty',
          'repetition_penalty',
          'seed',
        },
      );
      expect(
        droppedModelParameterApiNames('ANTHROPIC_GENERIC'),
        {
          'frequency_penalty',
          'presence_penalty',
          'repetition_penalty',
          'seed',
        },
      );
    });

    test('Gemini drops penalties, keeps top_k, stop and seed', () {
      expect(
        droppedModelParameterApiNames('GOOGLE'),
        {'frequency_penalty', 'presence_penalty', 'repetition_penalty'},
      );
      expect(
        droppedModelParameterApiNames('GEMINI_GENERIC'),
        {'frequency_penalty', 'presence_penalty', 'repetition_penalty'},
      );
    });

    test('OpenRouter and Nous Portal drop nothing', () {
      expect(droppedModelParameterApiNames('OPENROUTER'), isEmpty);
      expect(droppedModelParameterApiNames('NOUS_PORTAL'), isEmpty);
    });

    test('unknown, empty and null providers warn about nothing', () {
      expect(droppedModelParameterApiNames('OPENCODE'), isEmpty);
      expect(droppedModelParameterApiNames('LOCAL_GATEWAY'), isEmpty);
      expect(droppedModelParameterApiNames('SOMETHING_NEW'), isEmpty);
      expect(droppedModelParameterApiNames(''), isEmpty);
      expect(droppedModelParameterApiNames(null), isEmpty);
    });
  });

  group('parseCustomParametersJson', () {
    test('parses a valid list and infers types', () {
      var error = '';
      final parsed = parseCustomParametersJson(
        '[{"apiName": "logit_bias", "currentValue": {"123": -5}}, '
        '{"apiName": "seed", "currentValue": 7}]',
        onError: (message) => error = message,
      );
      expect(error, isEmpty);
      expect(parsed, isNotNull);
      expect(parsed!.length, 2);
      expect(parsed[0].isCustom, isTrue);
      expect(parsed[0].valueType, 'OBJECT');
      expect(parsed[1].valueType, 'INT');
    });

    test('empty text means no custom parameters', () {
      expect(
        parseCustomParametersJson('  ', onError: (_) => fail('no error')),
        isEmpty,
      );
    });

    test('invalid JSON and missing apiName report an error', () {
      var errors = 0;
      expect(
        parseCustomParametersJson(
          'not json',
          onError: (_) => errors++,
        ),
        isNull,
      );
      expect(
        parseCustomParametersJson(
          '[{"currentValue": 1}]',
          onError: (_) => errors++,
        ),
        isNull,
      );
      expect(
        parseCustomParametersJson(
          '{"apiName": "x"}',
          onError: (_) => errors++,
        ),
        isNull,
      );
      expect(errors, 3);
    });
  });

  group('ModelParametersEditor', () {
    testWidgets('shows every standard parameter with its range', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([]),
            onChanged: (_) {},
          ),
        ),
      );
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(ModelParametersEditor));
      final l10n = AppLocalizations.of(context)!;
      for (final label in [
        l10n.settingsModelMaxTokens,
        l10n.settingsModelTemperature,
        l10n.settingsModelTopP,
        l10n.settingsModelTopK,
        l10n.settingsModelPresencePenalty,
        l10n.settingsModelFrequencyPenalty,
        l10n.settingsModelRepetitionPenalty,
        l10n.settingsModelStopSequences,
        l10n.settingsModelSeed,
        l10n.settingsModelCustomParameters,
      ]) {
        expect(find.text(label), findsOneWidget, reason: label);
      }
      expect(
        find.textContaining(
          '${l10n.settingsModelTemperatureDescription} (0 – …)',
        ),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('toggling a parameter reports the full updated list', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      List<ModelParameterData>? changed;
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('max_tokens', 4096),
            ]),
            onChanged: (updated) => changed = updated,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final row = find.byKey(const ValueKey<String>('model-parameter-temperature'));
      await tester.tap(
        find.descendant(of: row, matching: find.byType(Switch)),
      );
      await tester.pumpAndSettle();
      expect(changed, isNotNull);
      final temperature = changed!.firstWhere(
        (parameter) => parameter.id == 'temperature',
      );
      expect(temperature.isEnabled, isTrue);
      expect(temperature.currentValue, 1.0);
      expect(changed!.length, 9);
      expect(tester.takeException(), isNull);
    });

    testWidgets('dragging a slider reports a clamped in-range value', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      List<ModelParameterData>? changed;
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('temperature', 1.0),
            ]),
            onChanged: (updated) => changed = updated,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final row = find.byKey(const ValueKey<String>('model-parameter-temperature'));
      final slider = find.descendant(of: row, matching: find.byType(Slider));
      expect(slider, findsOneWidget);
      await tester.drag(slider, const Offset(200, 0));
      await tester.pumpAndSettle();
      expect(changed, isNotNull);
      final value = changed!
          .firstWhere((parameter) => parameter.id == 'temperature')
          .currentValue as double;
      expect(value, greaterThan(1.0));
      expect(value, lessThanOrEqualTo(2.0));
      expect(tester.takeException(), isNull);
    });

    testWidgets('entering max tokens saves the number', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      List<ModelParameterData>? changed;
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('stop', <Object?>[]),
            ]),
            onChanged: (updated) => changed = updated,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final row = find.byKey(const ValueKey<String>('model-parameter-max_tokens'));
      final field = find.descendant(of: row, matching: find.byType(TextField));
      await tester.enterText(field, '2000');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(changed, isNotNull);
      expect(
        changed!
            .firstWhere((parameter) => parameter.id == 'max_tokens')
            .currentValue,
        2000,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('typing a float value the slider cannot reach saves it', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      List<ModelParameterData>? changed;
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('presence_penalty', 0.0),
            ]),
            onChanged: (updated) => changed = updated,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final row = find.byKey(
        const ValueKey<String>('model-parameter-presence_penalty'),
      );
      final field = find.descendant(of: row, matching: find.byType(TextField));
      // 0.15 sits between the slider steps of 0.1, so only typing reaches it.
      await tester.enterText(field, '0.15');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(changed, isNotNull);
      expect(
        changed!
            .firstWhere((parameter) => parameter.id == 'presence_penalty')
            .currentValue,
        0.15,
      );
      final slider = find.descendant(of: row, matching: find.byType(Slider));
      expect(tester.widget<Slider>(slider).value, 0.15);
      // 1.25 is likewise unreachable from the 0.1-step slider.
      await tester.enterText(field, '1.25');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(
        changed!
            .firstWhere((parameter) => parameter.id == 'presence_penalty')
            .currentValue,
        1.25,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('an invalid float is rejected without saving', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      var calls = 0;
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('temperature', 1.0),
            ]),
            onChanged: (_) => calls++,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(ModelParametersEditor));
      final l10n = AppLocalizations.of(context)!;
      final row = find.byKey(const ValueKey<String>('model-parameter-temperature'));
      final field = find.descendant(of: row, matching: find.byType(TextField));
      await tester.enterText(field, 'abc');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(calls, 0);
      expect(
        find.text(l10n.settingsModelParametersInvalidNumber),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('a whole-number decimal is accepted for max tokens', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      List<ModelParameterData>? changed;
      var calls = 0;
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('max_tokens', 1024),
              _stored('stop', <Object?>[]),
            ]),
            onChanged: (updated) {
              calls++;
              changed = updated;
            },
          ),
        ),
      );
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(ModelParametersEditor));
      final l10n = AppLocalizations.of(context)!;
      final row = find.byKey(const ValueKey<String>('model-parameter-max_tokens'));
      final field = find.descendant(of: row, matching: find.byType(TextField));
      await tester.enterText(field, '4096.0');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(calls, 1);
      expect(
        changed!
            .firstWhere((parameter) => parameter.id == 'max_tokens')
            .currentValue,
        4096,
      );
      // A real fraction is still not a whole number of tokens.
      await tester.enterText(field, '4096.5');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(calls, 1);
      expect(
        find.text(l10n.settingsModelParametersInvalidNumber),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('an invalid number is rejected without saving', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      var calls = 0;
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('top_k', 0),
            ]),
            onChanged: (_) => calls++,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(ModelParametersEditor));
      final l10n = AppLocalizations.of(context)!;
      final row = find.byKey(const ValueKey<String>('model-parameter-top_k'));
      final field = find.descendant(of: row, matching: find.byType(TextField));
      await tester.enterText(field, 'abc');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(calls, 0);
      expect(
        find.text(l10n.settingsModelParametersInvalidNumber),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('stop sequences save as a list of up to four strings', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      List<ModelParameterData>? changed;
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([]),
            onChanged: (updated) => changed = updated,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final row = find.byKey(const ValueKey<String>('model-parameter-stop'));
      final field = find.descendant(of: row, matching: find.byType(TextField));
      await tester.enterText(field, 'END, ###');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(changed, isNotNull);
      expect(
        changed!
            .firstWhere((parameter) => parameter.id == 'stop')
            .currentValue,
        ['END', '###'],
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('invalid custom JSON shows an error and does not save', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      var calls = 0;
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([]),
            onChanged: (_) => calls++,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(ModelParametersEditor));
      final l10n = AppLocalizations.of(context)!;
      final field = find.byWidgetPredicate(
        (widget) => widget is TextField && widget.maxLines == 5,
      );
      expect(field, findsOneWidget);
      await tester.enterText(field, 'not json');
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(calls, 0);
      expect(
        find.text(l10n.settingsModelParametersInvalidJson),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('reset calls the reset callback', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      var resets = 0;
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('temperature', 0.2),
            ]),
            onChanged: (_) {},
            onReset: () => resets++,
          ),
        ),
      );
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(ModelParametersEditor));
      final l10n = AppLocalizations.of(context)!;
      await tester.tap(find.text(l10n.settingsModelParametersReset));
      await tester.pumpAndSettle();
      expect(resets, 1);
      expect(tester.takeException(), isNull);
    });

    testWidgets('warns when DeepSeek drops an enabled top_k', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('top_k', 40),
            ]),
            onChanged: (_) {},
            providerTypeId: 'DEEPSEEK',
            providerName: 'DeepSeek',
          ),
        ),
      );
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(ModelParametersEditor));
      final l10n = AppLocalizations.of(context)!;
      expect(
        find.text(
          l10n.settingsModelParameterDroppedByProvider('DeepSeek'),
        ),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('warns when Claude drops an enabled frequency penalty', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('frequency_penalty', 0.5),
            ]),
            onChanged: (_) {},
            providerTypeId: 'ANTHROPIC',
            providerName: 'Claude',
          ),
        ),
      );
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(ModelParametersEditor));
      final l10n = AppLocalizations.of(context)!;
      expect(
        find.text(
          l10n.settingsModelParameterDroppedByProvider('Claude'),
        ),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('does not warn for a kept parameter on DeepSeek', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('temperature', 0.7),
            ]),
            onChanged: (_) {},
            providerTypeId: 'DEEPSEEK',
            providerName: 'DeepSeek',
          ),
        ),
      );
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(ModelParametersEditor));
      final l10n = AppLocalizations.of(context)!;
      expect(
        find.text(
          l10n.settingsModelParameterDroppedByProvider('DeepSeek'),
        ),
        findsNothing,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('does not warn for a disabled dropped parameter', (
      tester,
    ) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('top_k', 40, enabled: false),
            ]),
            onChanged: (_) {},
            providerTypeId: 'DEEPSEEK',
            providerName: 'DeepSeek',
          ),
        ),
      );
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(ModelParametersEditor));
      final l10n = AppLocalizations.of(context)!;
      expect(
        find.text(
          l10n.settingsModelParameterDroppedByProvider('DeepSeek'),
        ),
        findsNothing,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('does not warn when OpenRouter keeps top_k', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('top_k', 40),
            ]),
            onChanged: (_) {},
            providerTypeId: 'OPENROUTER',
            providerName: 'OpenRouter',
          ),
        ),
      );
      await tester.pumpAndSettle();
      final context = tester.element(find.byType(ModelParametersEditor));
      final l10n = AppLocalizations.of(context)!;
      expect(
        find.text(
          l10n.settingsModelParameterDroppedByProvider('OpenRouter'),
        ),
        findsNothing,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('does not warn when the provider is unknown', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(800, 1600);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.pumpWidget(
        _themed(
          ModelParametersEditor(
            parameters: ModelParameterData.mergeWithDefaults([
              _stored('top_k', 40),
            ]),
            onChanged: (_) {},
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byIcon(Icons.warning_rounded), findsNothing);
      expect(tester.takeException(), isNull);
    });
  });
}
