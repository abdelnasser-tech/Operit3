// ignore_for_file: file_names

import 'dart:io';

import 'package:path_provider/path_provider.dart';

/// Token budget for one browser tool result returned to the model.
///
/// Modern browser agents keep the full payload in a file and return a
/// head and tail summary with the file reference, so a huge snapshot,
/// DOM dump, or evaluate result cannot flood the context. The summary
/// keeps the start, where titles and first elements live, and the end,
/// where dialogs, modals, and errors usually render.
const int browserResultCharBudget = 24000;

bool browserResultIsLarge(String result) =>
    result.length > browserResultCharBudget;

/// Head and tail summary of a large result. [savedPath] is included
/// when the full text was written to a file the agent can read back
/// in slices instead of re-running the tool.
String summarizeLargeBrowserResult(String result, {String? savedPath}) {
  if (!browserResultIsLarge(result)) {
    return result;
  }
  const headChars = 16000;
  const tailChars = 6000;
  final omitted = result.length - headChars - tailChars;
  final buffer = StringBuffer()
    ..writeln(
      '[Large browser result: ${result.length} chars. '
      'Showing first $headChars and last $tailChars chars, '
      '$omitted omitted from the middle.',
    );
  if (savedPath != null && savedPath.isNotEmpty) {
    buffer.writeln('Full result saved to: $savedPath');
    buffer.writeln(
      'Read that file in slices, or narrow the snapshot or evaluate '
      'query, instead of repeating this call.]',
    );
  } else {
    buffer.writeln('Narrow the snapshot or evaluate query to get the middle.]');
  }
  buffer
    ..writeln(result.substring(0, headChars))
    ..writeln('[... $omitted chars omitted ...]')
    ..write(result.substring(result.length - tailChars));
  return buffer.toString();
}

/// Saves a large result under app documents and returns the summary
/// with the file reference. Saving is best effort: a storage failure
/// still returns the summary, never the raw flood.
Future<String> budgetBrowserResult(
  String result, {
  required String toolName,
}) async {
  if (!browserResultIsLarge(result)) {
    return result;
  }
  String? savedPath;
  try {
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory('${docs.path}/BrowserToolResults');
    await dir.create(recursive: true);
    final stamp = DateTime.now().millisecondsSinceEpoch;
    final safeTool = toolName.replaceAll(RegExp(r'[^A-Za-z0-9_-]'), '_');
    final file = File('${dir.path}/$safeTool-$stamp.txt');
    await file.writeAsString(result);
    savedPath = file.path;
  } catch (_) {
    savedPath = null;
  }
  return summarizeLargeBrowserResult(result, savedPath: savedPath);
}
