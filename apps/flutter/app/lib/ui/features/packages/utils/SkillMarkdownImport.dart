// ignore_for_file: file_names

/// Pure parsing for importing a single `.md` file as a skill.
///
/// A `.md` file can be either of these:
/// * a full `SKILL.md` with YAML frontmatter (`name:` / `description:`),
///   in which case the frontmatter is stripped and only the body is kept
///   as the skill content (the core wraps it in its own frontmatter on
///   import, so keeping the original frontmatter would duplicate it);
/// * a plain Markdown file, in which case the whole file is the content
///   and the file name is used as the skill name fallback.
///
/// The parsed draft is fed into the existing direct-input import path,
/// so no new core method is needed.
class SkillMarkdownDraft {
  const SkillMarkdownDraft({
    required this.skillId,
    required this.description,
    required this.content,
  });

  /// May be empty when no name could be derived (for example a file
  /// named `SKILL.md` with no `name:` in its frontmatter). The dialog
  /// leaves the Skill ID field editable so the user can type one.
  final String skillId;
  final String description;

  /// Body only, frontmatter stripped.
  final String content;
}

class SkillMarkdownImportError implements Exception {
  const SkillMarkdownImportError(this.message);

  final String message;

  @override
  String toString() => message;
}

/// Parses one `.md` file into a skill draft.
///
/// Throws [SkillMarkdownImportError] with a user-facing message when the
/// file is empty, its frontmatter is never closed, or it has no content
/// after its frontmatter.
SkillMarkdownDraft parseSkillMarkdownFile({
  required String fileName,
  required String content,
}) {
  final text = content.replaceAll('\uFEFF', '');
  if (text.trim().isEmpty) {
    throw const SkillMarkdownImportError('The .md file is empty.');
  }
  final lines = text.split('\n');

  String name = '';
  String description = '';
  String body = text.trim();

  if (lines.isNotEmpty && lines.first.trim() == '---') {
    final closeIndex = lines.indexWhere(
      (line) => line.trim() == '---',
      1,
    );
    if (closeIndex < 0) {
      throw const SkillMarkdownImportError(
        'The .md file starts with frontmatter (---) but the frontmatter is never closed.',
      );
    }
    for (final line in lines.sublist(1, closeIndex)) {
      final parsed = _parseMetadataLine(line);
      if (parsed == null) continue;
      if (parsed.$1 == 'name' && name.isEmpty) name = parsed.$2;
      if (parsed.$1 == 'description' && description.isEmpty) {
        description = parsed.$2;
      }
    }
    body = lines.sublist(closeIndex + 1).join('\n').trim();
    if (body.isEmpty) {
      throw const SkillMarkdownImportError(
        'The .md file has no content after its frontmatter.',
      );
    }
  }

  final skillId = name.isEmpty
      ? _skillIdFromFileName(fileName)
      : sanitizeSkillId(name);
  if (description.isEmpty) {
    description = _descriptionFromBody(body);
  }
  return SkillMarkdownDraft(
    skillId: skillId,
    description: description,
    content: body,
  );
}

/// Returns the file-name fallback skill id, or an empty string when the
/// file name carries no usable name (for example `SKILL.md`).
String _skillIdFromFileName(String fileName) {
  final base = fileName.split(RegExp(r'[\\/]')).last;
  final stem = base.toLowerCase().endsWith('.md')
      ? base.substring(0, base.length - 3)
      : base;
  if (stem.toLowerCase() == 'skill') return '';
  return sanitizeSkillId(stem);
}

String _descriptionFromBody(String body) {
  for (final line in body.split('\n')) {
    final trimmed = line.trim();
    if (trimmed.isEmpty) continue;
    final withoutHeading = trimmed.replaceFirst(RegExp(r'^#+\s*'), '');
    if (withoutHeading.isEmpty) continue;
    const maxLength = 120;
    if (withoutHeading.length <= maxLength) return withoutHeading;
    return '${withoutHeading.substring(0, maxLength).trimRight()}...';
  }
  return '';
}

(String, String)? _parseMetadataLine(String lineRaw) {
  final line = lineRaw.trim();
  final index = line.indexOf(':');
  if (index <= 0) return null;
  final key = line.substring(0, index).trim().toLowerCase();
  if (key != 'name' && key != 'description') return null;
  return (key, _unquote(line.substring(index + 1).trim()));
}

String _unquote(String value) {
  if (value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'")))) {
    return value
        .substring(1, value.length - 1)
        .replaceAll(r'\"', '"')
        .replaceAll(r'\\', r'\');
  }
  return value;
}

/// Sanitizes a skill id the same way the core accepts it: letters,
/// numbers, dot, underscore, and hyphen only. Anything else becomes a
/// hyphen, runs of hyphens collapse, and leading/trailing hyphens and
/// dots are trimmed. An already valid id is returned unchanged.
String sanitizeSkillId(String raw) {
  final trimmed = raw.trim();
  if (trimmed.isNotEmpty &&
      trimmed != '.' &&
      trimmed != '..' &&
      RegExp(r'^[A-Za-z0-9._-]+$').hasMatch(trimmed)) {
    return trimmed;
  }
  final lowered = trimmed.toLowerCase();
  final replaced = lowered.replaceAll(RegExp(r'[^a-z0-9._-]+'), '-');
  final collapsed = replaced.replaceAll(RegExp(r'-{2,}'), '-');
  final cleaned = collapsed.replaceAll(RegExp(r'^[-.]+|[-.]+$'), '');
  return cleaned;
}
