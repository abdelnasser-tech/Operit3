// ignore_for_file: file_names

// Model parameters: the sampling and output settings sent with each request.
//
// The Rust side owns the definitions, defaults and ranges
// (`StandardModelParameters`); this file only renders them, clamps edits into
// range, and round-trips the same JSON shape through the generated proxy.
// Loads fall back to an empty list on bad entries instead of failing the
// whole settings screen.

import 'dart:convert';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../../../core/proxy/generated/CoreProxyClients.g.dart';
import '../../../../l10n/generated/app_localizations.dart';
import '../../../common/layout/SystemBottomInset.dart';

/// One model parameter, mirroring the Rust `ModelParameter<Value>` JSON shape.
class ModelParameterData {
  const ModelParameterData({
    required this.id,
    required this.name,
    required this.apiName,
    required this.description,
    required this.defaultValue,
    required this.currentValue,
    required this.isEnabled,
    required this.valueType,
    required this.minValue,
    required this.maxValue,
    required this.category,
    required this.isCustom,
  });

  /// Parses one raw JSON entry; returns null when the entry is unusable so
  /// the caller can skip it instead of failing the whole list.
  factory ModelParameterData.fromJson(Map<String, Object?> json) {
    final id = json['id'];
    final apiName = json['apiName'];
    if (id is! String || id.isEmpty || apiName is! String || apiName.isEmpty) {
      throw const FormatException('model parameter needs an id and apiName');
    }
    return ModelParameterData(
      id: id,
      name: json['name'] is String ? json['name'] as String : id,
      apiName: apiName,
      description: json['description'] is String
          ? json['description'] as String
          : '',
      defaultValue: json['defaultValue'],
      currentValue: json.containsKey('currentValue')
          ? json['currentValue']
          : json['defaultValue'],
      isEnabled: json['isEnabled'] is bool ? json['isEnabled'] as bool : false,
      valueType: json['valueType'] is String
          ? json['valueType'] as String
          : _inferValueType(json['currentValue'] ?? json['defaultValue']),
      minValue: json['minValue'],
      maxValue: json['maxValue'],
      category: json['category'] is String
          ? json['category'] as String
          : 'OTHER',
      isCustom: json['isCustom'] is bool ? json['isCustom'] as bool : false,
    );
  }

  final String id;
  final String name;
  final String apiName;
  final String description;
  final Object? defaultValue;
  final Object? currentValue;
  final bool isEnabled;
  final String valueType;
  final Object? minValue;
  final Object? maxValue;
  final String category;
  final bool isCustom;

  Map<String, Object?> toJson() => <String, Object?>{
    'id': id,
    'name': name,
    'apiName': apiName,
    'description': description,
    'defaultValue': defaultValue,
    'currentValue': currentValue,
    'isEnabled': isEnabled,
    'valueType': valueType,
    'minValue': minValue,
    'maxValue': maxValue,
    'category': category,
    'isCustom': isCustom,
  };

  ModelParameterData copyWith({Object? currentValue, bool? isEnabled}) =>
      ModelParameterData(
        id: id,
        name: name,
        apiName: apiName,
        description: description,
        defaultValue: defaultValue,
        currentValue: currentValue ?? this.currentValue,
        isEnabled: isEnabled ?? this.isEnabled,
        valueType: valueType,
        minValue: minValue,
        maxValue: maxValue,
        category: category,
        isCustom: isCustom,
      );

  /// Same parameter with the range of [definition].
  ModelParameterData withRangeOf(ModelParameterData definition) =>
      ModelParameterData(
        id: id,
        name: name,
        apiName: apiName,
        description: description,
        defaultValue: defaultValue,
        currentValue: currentValue,
        isEnabled: isEnabled,
        valueType: valueType,
        minValue: definition.minValue,
        maxValue: definition.maxValue,
        category: category,
        isCustom: isCustom,
      );

  bool get isFloat => valueType == 'FLOAT';
  bool get isInt => valueType == 'INT';
  bool get isStop => id == 'stop';

  double? get doubleValue {
    final value = currentValue;
    if (value is num) return value.toDouble();
    if (value is String) return double.tryParse(value);
    return null;
  }

  int? get intValue {
    final value = currentValue;
    if (value is int) return value;
    if (value is double && value == value.truncateToDouble()) {
      return value.toInt();
    }
    if (value is String) return int.tryParse(value);
    return null;
  }

  double? get minDouble => _asDouble(minValue);
  double? get maxDouble => _asDouble(maxValue);

  static double? _asDouble(Object? value) {
    if (value is num) return value.toDouble();
    if (value is String) return double.tryParse(value);
    return null;
  }

  /// Stop sequences as a list of non-empty strings, unlimited.
  /// Providers that cap the count reject the request with their
  /// own error instead of this editor silently dropping entries.
  List<String> get stopSequences {
    final value = currentValue;
    if (value is List) {
      return value
          .whereType<String>()
          .map((sequence) => sequence.trim())
          .where((sequence) => sequence.isNotEmpty)
          .toList(growable: false);
    }
    if (value is String && value.trim().isNotEmpty) {
      return <String>[value.trim()];
    }
    return const <String>[];
  }

  /// The current value clamped into the declared range, with the declared
  /// default when the value is missing or not a number.
  ModelParameterData clamped() {
    if (isFloat) {
      var number = doubleValue;
      if (number == null || !number.isFinite) {
        number = _asDouble(defaultValue) ?? 0;
      }
      final min = minDouble;
      final max = maxDouble;
      if (min != null) number = math.max(min, number);
      if (max != null) number = math.min(max, number);
      return copyWith(currentValue: number);
    }
    if (isInt) {
      var number = intValue ?? _asDouble(defaultValue)?.toInt() ?? 0;
      final min = minDouble?.toInt();
      final max = maxDouble?.toInt();
      if (min != null) number = math.max(min, number);
      if (max != null) number = math.min(max, number);
      return copyWith(currentValue: number);
    }
    if (isStop) {
      return copyWith(currentValue: stopSequences);
    }
    return this;
  }

  static String _inferValueType(Object? value) {
    if (value is int) return 'INT';
    if (value is double) return 'FLOAT';
    if (value is bool) return 'BOOLEAN';
    if (value is String) return 'STRING';
    return 'OBJECT';
  }

  /// The standard parameters with the Rust defaults, all disabled: a model
  /// that was never configured keeps the provider's own defaults.
  static List<ModelParameterData> defaults() => <ModelParameterData>[
    const ModelParameterData(
      id: 'max_tokens',
      name: 'Max tokens',
      apiName: 'max_tokens',
      description: '',
      defaultValue: 4096,
      currentValue: 4096,
      isEnabled: false,
      valueType: 'INT',
      minValue: 1,
      maxValue: null,
      category: 'GENERATION',
      isCustom: false,
    ),
    const ModelParameterData(
      id: 'temperature',
      name: 'Temperature',
      apiName: 'temperature',
      description: '',
      defaultValue: 1.0,
      currentValue: 1.0,
      isEnabled: false,
      valueType: 'FLOAT',
      minValue: 0.0,
      maxValue: null,
      category: 'CREATIVITY',
      isCustom: false,
    ),
    const ModelParameterData(
      id: 'top_p',
      name: 'Top-p',
      apiName: 'top_p',
      description: '',
      defaultValue: 1.0,
      currentValue: 1.0,
      isEnabled: false,
      valueType: 'FLOAT',
      minValue: 0.0,
      maxValue: 1.0,
      category: 'CREATIVITY',
      isCustom: false,
    ),
    const ModelParameterData(
      id: 'top_k',
      name: 'Top-k',
      apiName: 'top_k',
      description: '',
      defaultValue: 0,
      currentValue: 0,
      isEnabled: false,
      valueType: 'INT',
      minValue: 0,
      maxValue: null,
      category: 'CREATIVITY',
      isCustom: false,
    ),
    const ModelParameterData(
      id: 'presence_penalty',
      name: 'Presence penalty',
      apiName: 'presence_penalty',
      description: '',
      defaultValue: 0.0,
      currentValue: 0.0,
      isEnabled: false,
      valueType: 'FLOAT',
      minValue: null,
      maxValue: null,
      category: 'REPETITION',
      isCustom: false,
    ),
    const ModelParameterData(
      id: 'frequency_penalty',
      name: 'Frequency penalty',
      apiName: 'frequency_penalty',
      description: '',
      defaultValue: 0.0,
      currentValue: 0.0,
      isEnabled: false,
      valueType: 'FLOAT',
      minValue: null,
      maxValue: null,
      category: 'REPETITION',
      isCustom: false,
    ),
    const ModelParameterData(
      id: 'repetition_penalty',
      name: 'Repetition penalty',
      apiName: 'repetition_penalty',
      description: '',
      defaultValue: 1.0,
      currentValue: 1.0,
      isEnabled: false,
      valueType: 'FLOAT',
      minValue: 0.0,
      maxValue: null,
      category: 'REPETITION',
      isCustom: false,
    ),
    const ModelParameterData(
      id: 'stop',
      name: 'Stop sequences',
      apiName: 'stop',
      description: '',
      defaultValue: <Object?>[],
      currentValue: <Object?>[],
      isEnabled: false,
      valueType: 'OBJECT',
      minValue: null,
      maxValue: null,
      category: 'GENERATION',
      isCustom: false,
    ),
    const ModelParameterData(
      id: 'seed',
      name: 'Seed',
      apiName: 'seed',
      description: '',
      defaultValue: 0,
      currentValue: 0,
      isEnabled: false,
      valueType: 'INT',
      minValue: 0,
      maxValue: 2147483647,
      category: 'GENERATION',
      isCustom: false,
    ),
  ];

  /// Layers stored parameters over the defaults in definition order,
  /// keeping custom parameters after the standard ones.
  static List<ModelParameterData> mergeWithDefaults(
    List<ModelParameterData> stored,
  ) {
    final defaults = ModelParameterData.defaults();
    final merged = <ModelParameterData>[
      for (final definition in defaults)
        // Stored JSON carries the min/max from the build that wrote
        // it. Ranges come from the current definition, or an old
        // invented ceiling (top_k 100, temperature 2) would keep
        // clamping after upgrade.
        stored
                .where((parameter) => parameter.id == definition.id)
                .firstOrNull
                ?.withRangeOf(definition)
                .clamped() ??
            definition,
    ];
    for (final parameter in stored) {
      if (!defaults.any((definition) => definition.id == parameter.id)) {
        merged.add(parameter.clamped());
      }
    }
    return merged;
  }

  /// Layers per-chat overrides over model-level parameters by id.
  static List<ModelParameterData> mergeWithOverrides(
    List<ModelParameterData> base,
    List<ModelParameterData> overrides,
  ) {
    final merged = List<ModelParameterData>.from(base);
    for (final override in overrides) {
      final index = merged.indexWhere(
        (parameter) => parameter.id == override.id,
      );
      if (index >= 0) {
        merged[index] = override;
      } else {
        merged.add(override);
      }
    }
    return merged;
  }
}

/// Parses a raw proxy parameter list, skipping entries that do not parse so
/// one bad entry never fails the whole settings screen.
List<ModelParameterData> parseModelParameterList(List<Object?> raw) {
  final parsed = <ModelParameterData>[];
  for (final entry in raw) {
    if (entry is! Map<String, Object?>) continue;
    try {
      parsed.add(ModelParameterData.fromJson(entry));
    } on FormatException {
      continue;
    }
  }
  return parsed;
}

/// Validates the custom-parameters JSON field: a list of objects, each with
/// a non-empty `apiName` and a `currentValue`. Returns the parsed entries,
/// or null with [error] set when the text is invalid.
List<ModelParameterData>? parseCustomParametersJson(
  String text, {
  required void Function(String error) onError,
}) {
  final trimmed = text.trim();
  if (trimmed.isEmpty) return <ModelParameterData>[];
  Object? decoded;
  try {
    decoded = jsonDecode(trimmed);
  } on FormatException {
    onError('invalid_json');
    return null;
  }
  if (decoded is! List) {
    onError('invalid_json');
    return null;
  }
  final parsed = <ModelParameterData>[];
  for (final entry in decoded) {
    if (entry is! Map<String, Object?>) {
      onError('invalid_json');
      return null;
    }
    final apiName = entry['apiName'];
    if (apiName is! String || apiName.isEmpty) {
      onError('invalid_json');
      return null;
    }
    if (!entry.containsKey('currentValue') && !entry.containsKey('value')) {
      onError('invalid_json');
      return null;
    }
    final value = entry.containsKey('currentValue')
        ? entry['currentValue']
        : entry['value'];
    final id = entry['id'] is String && (entry['id'] as String).isNotEmpty
        ? entry['id'] as String
        : apiName;
    parsed.add(
      ModelParameterData(
        id: id,
        name: entry['name'] is String ? entry['name'] as String : apiName,
        apiName: apiName,
        description: entry['description'] is String
            ? entry['description'] as String
            : '',
        defaultValue: entry['defaultValue'] ?? value,
        currentValue: value,
        isEnabled: entry['isEnabled'] is bool
            ? entry['isEnabled'] as bool
            : true,
        valueType: entry['valueType'] is String
            ? entry['valueType'] as String
            : ModelParameterData._inferValueType(value),
        minValue: entry['minValue'],
        maxValue: entry['maxValue'],
        category: entry['category'] is String
            ? entry['category'] as String
            : 'OTHER',
        isCustom: true,
      ),
    );
  }
  return parsed;
}

/// Standard model parameters a provider silently drops, by provider type id.
///
/// The single source of truth for the dropped-parameter warning in
/// [ModelParametersEditor]. It mirrors the filtering the Rust providers
/// already do when they build a request, it does not change what any
/// provider sends:
/// - OpenAIProvider.rs `apply_model_parameters` drops non-custom `top_k`
///   and `repetition_penalty` for every provider type except
///   `OPENROUTER_PARENT`. OpenRouterProvider.rs wraps it with that type,
///   and NousPortalProvider.rs wraps OpenRouter, so both keep them.
///   Every other OpenAI-compatible type routes through OpenAIProvider
///   (AIServiceFactory.rs), including Mistral, Kimi, Qwen, FourRouter,
///   Doubao, Nvidia, Ollama and LocalModel.
/// - DeepseekProvider.rs `apply_model_parameters` drops non-custom
///   `top_k` and `repetition_penalty`.
/// - ClaudeProvider.rs `add_parameters` drops non-custom
///   `frequency_penalty`, `presence_penalty`, `repetition_penalty` and
///   `seed`; `stop` is renamed to `stop_sequences`, not dropped.
/// - GeminiProvider.rs `apply_model_parameters` drops non-custom
///   `frequency_penalty`, `presence_penalty` and `repetition_penalty`;
///   `stop` is renamed to `stopSequences`, not dropped.
/// Custom parameters pass through untouched in all four providers, so
/// they are never in the returned set. A provider type id with no
/// verified drop rule (OPENCODE, whose protocol varies, LOCAL_GATEWAY,
/// or an unknown type) returns an empty set rather than guessing.
Set<String> droppedModelParameterApiNames(String? providerTypeId) {
  final typeId = providerTypeId?.trim().toUpperCase();
  if (typeId == null || typeId.isEmpty) return const <String>{};
  if (typeId == 'ANTHROPIC' || typeId == 'ANTHROPIC_GENERIC') {
    return const <String>{
      'frequency_penalty',
      'presence_penalty',
      'repetition_penalty',
      'seed',
    };
  }
  if (typeId == 'GOOGLE' || typeId == 'GEMINI_GENERIC') {
    return const <String>{
      'frequency_penalty',
      'presence_penalty',
      'repetition_penalty',
    };
  }
  if (typeId == 'DEEPSEEK') {
    return const <String>{'top_k', 'repetition_penalty'};
  }
  if (typeId == 'OPENROUTER' ||
      typeId == 'NOUS_PORTAL' ||
      typeId == 'OPENCODE' ||
      typeId == 'LOCAL_GATEWAY') {
    return const <String>{};
  }
  if (_openAiFamilyProviderTypeIds.contains(typeId)) {
    return const <String>{'top_k', 'repetition_penalty'};
  }
  return const <String>{};
}

/// Provider type ids whose requests go through OpenAIProvider with a
/// provider type other than `OPENROUTER_PARENT`, so the OpenAI drop rule
/// for `top_k` and `repetition_penalty` applies to them. See
/// [droppedModelParameterApiNames].
const Set<String> _openAiFamilyProviderTypeIds = <String>{
  'OPENAI',
  'XAI',
  'OPENAI_GENERIC',
  'OPENAI_LOCAL',
  'OPENAI_RESPONSES',
  'OPENAI_RESPONSES_GENERIC',
  'OPENAI_CODEX',
  'LMSTUDIO',
  'OLLAMA',
  'BAIDU',
  'ALIYUN',
  'XUNFEI',
  'ZHIPU',
  'BAICHUAN',
  'INFINIAI',
  'ALIPAY_BAILING',
  'PPINFRA',
  'NOVITA',
  'MINIMAX',
  'STEPFUN',
  'LONGCAT',
  'TENCENT_CLOUD',
  'HUAWEICLOUD',
  'QWEN_TOKEN_PLAN',
  'BAILIAN_TOKEN_PLAN',
  'ALIBABA_TOKEN_PLAN',
  'QWEN_CLOUD',
  'GROQ',
  'OLLAMA_CLOUD',
  'OTHER',
  'MOONSHOT',
  'MIMO',
  'MISTRAL',
  'SILICONFLOW',
  'FOUR_ROUTER',
  'DOUBAO',
  'NVIDIA',
  'LOCAL_MODEL',
};

/// Edits model parameters: every standard option with its range and help
/// text, plus custom parameters as JSON. Reports the full updated list on
/// every committed change; the parent owns persistence.
class ModelParametersEditor extends StatefulWidget {
  const ModelParametersEditor({
    super.key,
    required this.parameters,
    required this.onChanged,
    this.onReset,
    this.providerTypeId,
    this.providerName,
  });

  /// Parameters already merged with defaults, in definition order.
  final List<ModelParameterData> parameters;

  /// Called with the full updated list whenever a change is committed.
  final ValueChanged<List<ModelParameterData>> onChanged;

  /// Called by the reset button; null hides the button.
  final VoidCallback? onReset;

  /// Provider type id the parameters are edited for, such as `DEEPSEEK`.
  /// When null, no dropped-parameter warning is shown. The per-chat
  /// overrides sheet does not resolve the provider, so it leaves this
  /// null; the model settings form passes its provider.
  final String? providerTypeId;

  /// Display name of the provider, shown in the dropped-parameter
  /// warning. Falls back to [providerTypeId] when null.
  final String? providerName;

  @override
  State<ModelParametersEditor> createState() => _ModelParametersEditorState();
}

class _ModelParametersEditorState extends State<ModelParametersEditor> {
  late List<ModelParameterData> _parameters;
  late TextEditingController _customController;
  late TextEditingController _stopController;
  final FocusNode _stopFocus = FocusNode();
  final FocusNode _customFocus = FocusNode();
  String? _customError;
  String? _numberErrorId;

  @override
  void initState() {
    super.initState();
    _parameters = List<ModelParameterData>.from(widget.parameters);
    _customController = TextEditingController(text: _customJson(_parameters));
    _stopController = TextEditingController(
      text: _stopParameter?.stopSequences.join(', ') ?? '',
    );
    _stopFocus.addListener(_commitStopOnBlur);
    _customFocus.addListener(_commitCustomOnBlur);
  }

  @override
  void didUpdateWidget(covariant ModelParametersEditor oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!_sameParameters(oldWidget.parameters, widget.parameters) &&
        !_sameParameters(_parameters, widget.parameters)) {
      _parameters = List<ModelParameterData>.from(widget.parameters);
      _customController.text = _customJson(_parameters);
      _stopController.text = _stopParameter?.stopSequences.join(', ') ?? '';
    }
  }

  @override
  void dispose() {
    _stopFocus.removeListener(_commitStopOnBlur);
    _customFocus.removeListener(_commitCustomOnBlur);
    _stopController.dispose();
    _stopFocus.dispose();
    _customController.dispose();
    _customFocus.dispose();
    super.dispose();
  }

  static bool _sameParameters(
    List<ModelParameterData> a,
    List<ModelParameterData> b,
  ) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i].id != b[i].id ||
          a[i].isEnabled != b[i].isEnabled ||
          a[i].currentValue != b[i].currentValue) {
        return false;
      }
    }
    return true;
  }

  ModelParameterData? get _stopParameter =>
      _parameters.where((parameter) => parameter.isStop).firstOrNull;

  List<ModelParameterData> get _standardParameters =>
      _parameters.where((parameter) => !parameter.isCustom).toList();

  static String _customJson(List<ModelParameterData> parameters) {
    final custom = parameters.where((parameter) => parameter.isCustom);
    if (custom.isEmpty) return '';
    return const JsonEncoder.withIndent(
      '  ',
    ).convert(custom.map((parameter) => parameter.toJson()).toList());
  }

  void _commit(List<ModelParameterData> updated) {
    _parameters = List<ModelParameterData>.from(updated);
    widget.onChanged(_parameters);
  }

  void _updateAt(int index, ModelParameterData updated) {
    final next = List<ModelParameterData>.from(_parameters);
    next[index] = updated;
    _commit(next);
  }

  int _indexOf(ModelParameterData parameter) =>
      _parameters.indexWhere((entry) => entry.id == parameter.id);

  void _toggle(ModelParameterData parameter, bool enabled) {
    final index = _indexOf(parameter);
    if (index < 0) return;
    setState(() {
      _updateAt(index, parameter.copyWith(isEnabled: enabled));
    });
  }

  void _commitStopOnBlur() {
    if (!_stopFocus.hasFocus) _commitStop();
  }

  void _commitStop() {
    final parameter = _stopParameter;
    if (parameter == null) return;
    final sequences = _stopController.text
        .split(',')
        .map((sequence) => sequence.trim())
        .where((sequence) => sequence.isNotEmpty)
        .toList(growable: false);
    final index = _indexOf(parameter);
    setState(() {
      _stopController.text = sequences.join(', ');
      _updateAt(index, parameter.copyWith(currentValue: sequences));
    });
  }

  void _commitCustomOnBlur() {
    if (!_customFocus.hasFocus) _commitCustom();
  }

  void _commitCustom() {
    final parsed = parseCustomParametersJson(
      _customController.text,
      onError: (_) {
        setState(() {
          _customError = 'invalid_json';
        });
      },
    );
    if (parsed == null) return;
    final next = <ModelParameterData>[
      ..._standardParameters,
      ...parsed.map((parameter) => parameter.clamped()),
    ];
    setState(() {
      _customError = null;
      _commit(next);
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final dropped = droppedModelParameterApiNames(widget.providerTypeId);
    final providerName = widget.providerName ?? widget.providerTypeId ?? '';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(
          l10n.settingsModelParametersDescription,
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 8),
        for (final parameter in _standardParameters)
          _StandardParameterRow(
            key: ValueKey<String>('model-parameter-${parameter.id}'),
            parameter: parameter,
            title: _titleFor(l10n, parameter),
            description: _descriptionFor(l10n, parameter),
            droppedWarning:
                parameter.isEnabled &&
                    !parameter.isCustom &&
                    dropped.contains(parameter.apiName)
                ? l10n.settingsModelParameterDroppedByProvider(providerName)
                : null,
            numberError: _numberErrorId == parameter.id
                ? l10n.settingsModelParametersInvalidNumber
                : null,
            onToggle: (enabled) => _toggle(parameter, enabled),
            onFloatChanged: (value) {
              final index = _indexOf(parameter);
              if (index < 0) return;
              setState(() {
                _parameters[index] = parameter.copyWith(currentValue: value);
              });
            },
            onFloatCommitted: (value) {
              final index = _indexOf(parameter);
              if (index < 0) return;
              setState(() {
                _numberErrorId = null;
                _updateAt(
                  index,
                  parameter.copyWith(currentValue: value).clamped(),
                );
              });
            },
            onIntCommitted: (value) {
              final index = _indexOf(parameter);
              if (index < 0) return;
              final clamped = parameter.copyWith(currentValue: value).clamped();
              setState(() {
                _numberErrorId = null;
                _updateAt(index, clamped);
              });
            },
            onNumberInvalid: () {
              setState(() {
                _numberErrorId = parameter.id;
              });
            },
            stopController: parameter.isStop ? _stopController : null,
            stopFocus: parameter.isStop ? _stopFocus : null,
            onStopSubmitted: _commitStop,
          ),
        const SizedBox(height: 12),
        _SettingsRowLabel(l10n.settingsModelCustomParameters),
        const SizedBox(height: 6),
        Text(
          l10n.settingsModelCustomParametersDescription,
          style: theme.textTheme.bodySmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 6),
        TextField(
          controller: _customController,
          focusNode: _customFocus,
          maxLines: 5,
          minLines: 3,
          decoration: InputDecoration(
            border: const OutlineInputBorder(),
            hintText: '[{"apiName": "logit_bias", "currentValue": {}}]',
            errorText: _customError == null
                ? null
                : l10n.settingsModelParametersInvalidJson,
          ),
          onSubmitted: (_) => _commitCustom(),
        ),
        if (widget.onReset != null) ...<Widget>[
          const SizedBox(height: 12),
          Align(
            alignment: AlignmentDirectional.centerEnd,
            child: TextButton(
              onPressed: widget.onReset,
              child: Text(l10n.settingsModelParametersReset),
            ),
          ),
        ],
      ],
    );
  }

  String _titleFor(AppLocalizations l10n, ModelParameterData parameter) {
    return switch (parameter.id) {
      'max_tokens' => l10n.settingsModelMaxTokens,
      'temperature' => l10n.settingsModelTemperature,
      'top_p' => l10n.settingsModelTopP,
      'top_k' => l10n.settingsModelTopK,
      'presence_penalty' => l10n.settingsModelPresencePenalty,
      'frequency_penalty' => l10n.settingsModelFrequencyPenalty,
      'repetition_penalty' => l10n.settingsModelRepetitionPenalty,
      'stop' => l10n.settingsModelStopSequences,
      'seed' => l10n.settingsModelSeed,
      _ => parameter.name,
    };
  }

  String _descriptionFor(AppLocalizations l10n, ModelParameterData parameter) {
    final description = switch (parameter.id) {
      'max_tokens' => l10n.settingsModelMaxTokensDescription,
      'temperature' => l10n.settingsModelTemperatureDescription,
      'top_p' => l10n.settingsModelTopPDescription,
      'top_k' => l10n.settingsModelTopKDescription,
      'presence_penalty' => l10n.settingsModelPresencePenaltyDescription,
      'frequency_penalty' => l10n.settingsModelFrequencyPenaltyDescription,
      'repetition_penalty' => l10n.settingsModelRepetitionPenaltyDescription,
      'stop' => l10n.settingsModelStopSequencesDescription,
      'seed' => l10n.settingsModelSeedDescription,
      _ => parameter.description,
    };
    final min = parameter.minDouble;
    final max = parameter.maxDouble;
    if (min == null && max == null) return description;
    final range = '(${_formatNumber(min)} – ${_formatNumber(max)})';
    return '$description $range';
  }

  static String _formatNumber(double? value) {
    if (value == null) return '…';
    if (value == value.truncateToDouble()) return value.toInt().toString();
    return value.toStringAsFixed(2);
  }
}

/// One standard parameter: an enable switch, help text, and its control.
class _StandardParameterRow extends StatefulWidget {
  const _StandardParameterRow({
    super.key,
    required this.parameter,
    required this.title,
    required this.description,
    required this.droppedWarning,
    required this.numberError,
    required this.onToggle,
    required this.onFloatChanged,
    required this.onFloatCommitted,
    required this.onIntCommitted,
    required this.onNumberInvalid,
    required this.stopController,
    required this.stopFocus,
    required this.onStopSubmitted,
  });

  final ModelParameterData parameter;
  final String title;
  final String description;

  /// Warning that this enabled parameter is dropped by the provider,
  /// null when the provider sends it or the provider is unknown.
  final String? droppedWarning;
  final String? numberError;
  final ValueChanged<bool> onToggle;
  final ValueChanged<double> onFloatChanged;
  final ValueChanged<double> onFloatCommitted;
  final ValueChanged<int> onIntCommitted;
  final VoidCallback onNumberInvalid;
  final TextEditingController? stopController;
  final FocusNode? stopFocus;
  final VoidCallback onStopSubmitted;

  @override
  State<_StandardParameterRow> createState() => _StandardParameterRowState();
}

class _StandardParameterRowState extends State<_StandardParameterRow> {
  late TextEditingController _numberController;
  final FocusNode _numberFocus = FocusNode();
  late TextEditingController _floatController;
  final FocusNode _floatFocus = FocusNode();
  // A numeric field commits on submit and again on blur with the same
  // text; remember the last committed text so one edit saves once.
  String? _lastCommittedNumberText;
  String? _lastCommittedFloatText;

  @override
  void initState() {
    super.initState();
    _numberController = TextEditingController(text: _numberText);
    _numberFocus.addListener(_commitNumberOnBlur);
    _floatController = TextEditingController(text: _floatText);
    _floatFocus.addListener(_commitFloatOnBlur);
  }

  @override
  void didUpdateWidget(covariant _StandardParameterRow oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.parameter.currentValue != widget.parameter.currentValue &&
        !_numberFocus.hasFocus) {
      _numberController.text = _numberText;
    }
    if (oldWidget.parameter.currentValue != widget.parameter.currentValue &&
        !_floatFocus.hasFocus) {
      _floatController.text = _floatText;
    }
  }

  @override
  void dispose() {
    _numberFocus.removeListener(_commitNumberOnBlur);
    _numberController.dispose();
    _numberFocus.dispose();
    _floatFocus.removeListener(_commitFloatOnBlur);
    _floatController.dispose();
    _floatFocus.dispose();
    super.dispose();
  }

  String get _numberText {
    final value = widget.parameter.intValue;
    return value?.toString() ?? widget.parameter.doubleValue?.toString() ?? '';
  }

  /// The float value as typed text, up to four decimals with trailing zeros
  /// trimmed, so 0.15 and 1.25 show exactly and slider float noise such as
  /// 0.15000000000000002 does not. Values typed with more than four decimals
  /// are stored exactly as parsed; only this display rounds them.
  String get _floatText {
    final value = widget.parameter.doubleValue;
    if (value == null) return '';
    return _formatFloat(value);
  }

  static String _formatFloat(double value) {
    final fixed = value.toStringAsFixed(4);
    if (!fixed.contains('.')) return fixed;
    var trimmed = fixed.replaceAll(RegExp(r'0+$'), '');
    if (trimmed.endsWith('.')) {
      trimmed = trimmed.substring(0, trimmed.length - 1);
    }
    return trimmed;
  }

  void _commitNumberOnBlur() {
    if (!_numberFocus.hasFocus) _commitNumber();
  }

  void _commitNumber() {
    final text = _numberController.text.trim();
    if (text == _lastCommittedNumberText) return;
    _lastCommittedNumberText = text;
    final intValue = int.tryParse(text);
    if (intValue != null) {
      widget.onIntCommitted(intValue);
      return;
    }
    // Accept a whole-number decimal such as "4096.0": the value is an int,
    // the user only typed it with a decimal point. Anything with a real
    // fractional part, such as "4096.5", is still invalid for an int field.
    final doubleValue = double.tryParse(text);
    if (doubleValue != null &&
        doubleValue.isFinite &&
        doubleValue == doubleValue.truncateToDouble() &&
        doubleValue.abs() < 9223372036854775808.0) {
      widget.onIntCommitted(doubleValue.toInt());
      return;
    }
    widget.onNumberInvalid();
  }

  void _commitFloatOnBlur() {
    if (!_floatFocus.hasFocus) _commitFloat();
  }

  void _commitFloat() {
    final text = _floatController.text.trim();
    if (text == _lastCommittedFloatText) return;
    _lastCommittedFloatText = text;
    final value = double.tryParse(text);
    if (value == null || !value.isFinite) {
      widget.onNumberInvalid();
      return;
    }
    widget.onFloatCommitted(value);
  }

  @override
  Widget build(BuildContext context) {
    final parameter = widget.parameter;
    final theme = Theme.of(context);
    final enabled = parameter.isEnabled;
    final control = _control(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(widget.title, style: theme.textTheme.titleSmall),
                    const SizedBox(height: 2),
                    Text(
                      widget.description,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                    if (widget.droppedWarning != null) ...<Widget>[
                      const SizedBox(height: 2),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Icon(
                            Icons.warning_rounded,
                            size: 14,
                            color: theme.colorScheme.error,
                          ),
                          const SizedBox(width: 4),
                          Expanded(
                            child: Text(
                              widget.droppedWarning!,
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: theme.colorScheme.error,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
              Switch(value: enabled, onChanged: widget.onToggle),
            ],
          ),
          if (control != null) ...<Widget>[
            const SizedBox(height: 4),
            Opacity(
              opacity: enabled ? 1 : 0.45,
              child: IgnorePointer(ignoring: !enabled, child: control),
            ),
          ],
        ],
      ),
    );
  }

  Widget? _control(BuildContext context) {
    final parameter = widget.parameter;
    if (parameter.isStop) {
      return TextField(
        controller: widget.stopController,
        focusNode: widget.stopFocus,
        decoration: InputDecoration(
          border: const OutlineInputBorder(),
          hintText: AppLocalizations.of(
            context,
          )!.settingsModelStopSequencesHint,
        ),
        onSubmitted: (_) => widget.onStopSubmitted(),
      );
    }
    if (parameter.isFloat) {
      // Slider range is a convenience only. Typed and stored values
      // outside it are kept as entered, because providers differ:
      // temperature past 2, penalties past 2, and repetition past 2
      // are valid on some APIs, and clamping silently changed the
      // request. Only top_p keeps a hard 0 to 1 definition.
      final (sliderMin, sliderMax) = switch (parameter.id) {
        'temperature' => (0.0, 2.0),
        'presence_penalty' || 'frequency_penalty' => (-2.0, 2.0),
        'repetition_penalty' => (0.0, 2.0),
        _ => (parameter.minDouble, parameter.maxDouble),
      };
      final min = sliderMin;
      final max = sliderMax;
      final value = parameter.doubleValue;
      if (min == null || max == null || value == null) return null;
      final divisions = _divisionsFor(parameter.id, min, max);
      return Row(
        children: <Widget>[
          Expanded(
            child: Slider(
              value: value.clamp(min, max),
              min: min,
              max: max,
              divisions: divisions,
              // No value-indicator label: the numeric readout beside the
              // slider already shows the value, and the label's overlay
              // portal breaks when the editor sits inside a popup or a
              // form that is rebuilt while an overlay entry is alive.
              onChanged: widget.onFloatChanged,
              onChangeEnd: widget.onFloatCommitted,
            ),
          ),
          // Numeric entry next to the slider: the slider steps are coarse
          // (presence and frequency penalty step 0.1), so values such as
          // 0.15 or 1.25 can only be typed. The field stays in sync with
          // the slider while it is not being edited.
          SizedBox(
            width: 76,
            child: TextField(
              controller: _floatController,
              focusNode: _floatFocus,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
                signed: true,
              ),
              textAlign: TextAlign.end,
              decoration: InputDecoration(
                border: const OutlineInputBorder(),
                errorText: widget.numberError,
                isDense: true,
              ),
              onSubmitted: (_) => _commitFloat(),
            ),
          ),
        ],
      );
    }
    if (parameter.isInt) {
      return SizedBox(
        width: 160,
        child: TextField(
          controller: _numberController,
          focusNode: _numberFocus,
          keyboardType: TextInputType.number,
          decoration: InputDecoration(
            border: const OutlineInputBorder(),
            errorText: widget.numberError,
            isDense: true,
          ),
          onSubmitted: (_) => _commitNumber(),
        ),
      );
    }
    return null;
  }

  static int? _divisionsFor(String id, double min, double max) {
    final step = switch (id) {
      'temperature' => 0.05,
      'top_p' => 0.01,
      'presence_penalty' || 'frequency_penalty' => 0.1,
      'repetition_penalty' => 0.05,
      _ => null,
    };
    if (step == null) return null;
    return ((max - min) / step).round();
  }
}

/// A small label above a settings control, matching the model settings style.
class _SettingsRowLabel extends StatelessWidget {
  const _SettingsRowLabel(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    return Text(text, style: Theme.of(context).textTheme.titleSmall);
  }
}

/// Opens the per-chat model-parameter overrides for one chat.
///
/// Loads the chat's effective model, that model's parameters, and the chat's
/// saved overrides, then saves edits back as the chat's override list; the
/// Rust side keeps only the entries that differ from the model, and saving
/// an empty list clears the override.
Future<void> showChatModelParametersSheet({
  required BuildContext context,
  required GeneratedCoreProxyClients clients,
  required String chatId,
}) async {
  await showModalBottomSheet<_ChatParametersLoad>(
    // Cap sheet width in landscape and on tablets.
    constraints: const BoxConstraints(maxWidth: 640),
    context: context,
    isScrollControlled: true,
    // Without this the sheet runs under the system navigation bar and
    // its bottom row (reset, use defaults, save) is clipped by it.
    useSafeArea: true,
    builder: (sheetContext) =>
        _ChatParametersSheetLoader(clients: clients, chatId: chatId),
  );
  if (!context.mounted) return;
}

class _ChatParametersLoad {
  const _ChatParametersLoad({required this.cleared});

  final bool cleared;
}

class _ChatParametersSheetLoader extends StatefulWidget {
  const _ChatParametersSheetLoader({
    required this.clients,
    required this.chatId,
  });

  final GeneratedCoreProxyClients clients;
  final String chatId;

  @override
  State<_ChatParametersSheetLoader> createState() =>
      _ChatParametersSheetLoaderState();
}

class _ChatParametersSheetLoaderState
    extends State<_ChatParametersSheetLoader> {
  late final Future<_ChatParametersData> _future;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  Future<_ChatParametersData> _load() async {
    final binding = await widget.clients.chatRuntimeHolderMain.chatModelBinding(
      chatId: widget.chatId,
    );
    final modelRaw = await widget.clients.preferencesModelConfigManager
        .getModelParametersForModel(
          providerId: binding.providerId,
          modelId: binding.modelId,
        );
    final overrideRaw = await widget.clients.chatRuntimeHolderMain
        .chatModelParameters(chatId: widget.chatId);
    final model = ModelParameterData.mergeWithDefaults(
      parseModelParameterList(modelRaw),
    );
    final override = parseModelParameterList(overrideRaw);
    return _ChatParametersData(
      model: model,
      effective: ModelParameterData.mergeWithOverrides(model, override),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.85,
      maxChildSize: 0.95,
      builder: (context, scrollController) {
        return FutureBuilder<_ChatParametersData>(
          future: _future,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snapshot.hasError || snapshot.data == null) {
              return Padding(
                padding: const EdgeInsets.all(16),
                child: Text('${l10n.failed}: ${snapshot.error}'),
              );
            }
            final data = snapshot.data!;
            return _ChatParametersSheet(
              scrollController: scrollController,
              data: data,
              onSave: (parameters) async {
                await widget.clients.chatRuntimeHolderMain
                    .setChatModelParameters(
                      chatId: widget.chatId,
                      parameters: parameters
                          .map((parameter) => parameter.toJson())
                          .toList(),
                    );
              },
              onClear: () async {
                await widget.clients.chatRuntimeHolderMain
                    .setChatModelParameters(
                      chatId: widget.chatId,
                      parameters: const <Object?>[],
                    );
              },
            );
          },
        );
      },
    );
  }
}

class _ChatParametersData {
  const _ChatParametersData({required this.model, required this.effective});

  final List<ModelParameterData> model;
  final List<ModelParameterData> effective;
}

class _ChatParametersSheet extends StatefulWidget {
  const _ChatParametersSheet({
    required this.scrollController,
    required this.data,
    required this.onSave,
    required this.onClear,
  });

  final ScrollController scrollController;
  final _ChatParametersData data;
  final Future<void> Function(List<ModelParameterData> parameters) onSave;
  final Future<void> Function() onClear;

  @override
  State<_ChatParametersSheet> createState() => _ChatParametersSheetState();
}

class _ChatParametersSheetState extends State<_ChatParametersSheet> {
  late List<ModelParameterData> _parameters;
  bool _saving = false;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _parameters = List<ModelParameterData>.from(widget.data.effective);
  }

  Future<void> _save({required bool clear}) async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      if (clear) {
        await widget.onClear();
      } else {
        await widget.onSave(_parameters);
      }
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = error;
      });
      return;
    }
    if (!mounted) return;
    Navigator.of(context).pop(_ChatParametersLoad(cleared: clear));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    // useSafeArea on the sheet route already cleared the navigation
    // bar. NavBarSafePadding adds the keyboard inset on top of that
    // (padding bottom is zero while the keyboard is up), so editing a
    // parameter never hides the reset and save row behind the keyboard.
    return NavBarSafePadding(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(
              l10n.settingsModelChatParameters,
              style: theme.textTheme.titleLarge,
            ),
            const SizedBox(height: 4),
            Text(
              l10n.settingsModelChatParametersDescription,
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            const SizedBox(height: 12),
            Expanded(
              child: SingleChildScrollView(
                controller: widget.scrollController,
                child: ModelParametersEditor(
                  parameters: _parameters,
                  onChanged: (updated) {
                    setState(() {
                      _parameters = updated;
                    });
                  },
                  onReset: () => _save(clear: true),
                ),
              ),
            ),
            if (_error != null) ...<Widget>[
              const SizedBox(height: 8),
              Text(
                '${l10n.failed}: $_error',
                style: TextStyle(color: theme.colorScheme.error),
              ),
            ],
            const SizedBox(height: 12),
            Row(
              children: <Widget>[
                TextButton(
                  onPressed: _saving ? null : () => _save(clear: true),
                  child: Text(l10n.settingsModelChatParametersUseDefaults),
                ),
                const Spacer(),
                FilledButton(
                  onPressed: _saving ? null : () => _save(clear: false),
                  child: Text(l10n.save),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
