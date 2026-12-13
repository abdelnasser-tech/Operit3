import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/chat/components/part/CustomXmlRenderer.dart';

/// The AI Error Reason dialog shows the warning body verbatim, so legacy
/// Chinese bodies persisted in old chats must render in English.
void main() {
  test('legacy empty response warning renders in English', () {
    final detail = englishWarningDetailForDisplay(
      '警告：本轮返回内容全部为空。请继续完成当前任务，并输出正文内容或调用所需工具。',
    );
    expect(detail, contains('this round returned empty content'));
    expect(detail, contains('call the required tools'));
    expect(RegExp(r'[\u3400-\u9fff]').hasMatch(detail), isFalse);
  });

  test('legacy thinking only and truncated warnings render in English', () {
    for (final legacy in <String>[
      '警告：请输出正文内容，禁止仅输出思考内容。',
      '警告：检测到工具调用输出被截断。本轮所有工具调用均已作废且不会执行。请尝试减少单次输出、拆分任务，或更换更合适的模型/供应商后重试。',
    ]) {
      final detail = englishWarningDetailForDisplay(legacy);
      expect(detail, startsWith('Warning: '));
      expect(RegExp(r'[\u3400-\u9fff]').hasMatch(detail), isFalse);
    }
  });

  test('provider supplied detail text is left untouched', () {
    expect(
      englishWarningDetailForDisplay('HTTP 503: no healthy account'),
      'HTTP 503: no healthy account',
    );
  });
}
