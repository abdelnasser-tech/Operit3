import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/packages/utils/SkillMarkdownImport.dart';

const _deepResearchFrontmatter =
    '---\nname: deep-research\ndescription: Deep research. Collaborative research plan, autonomous parallel browsing, reasoning loop, self-critique passes, and a cited multi-section report.\nmetadata:\n  author: Kyrope\n  version: "2.0"\n---\n';

void main() {
  group('parseSkillMarkdownFile', () {
    test('a full SKILL.md keeps its name and description, body only', () {
      final draft = parseSkillMarkdownFile(
        fileName: 'Deep Research.md',
        content:
            '$_deepResearchFrontmatter\n# Deep Research Protocol\n\nThis replicates Google Gemini\'s Deep Research feature.',
      );

      expect(draft.skillId, 'deep-research');
      expect(
        draft.description,
        'Deep research. Collaborative research plan, autonomous parallel browsing, reasoning loop, self-critique passes, and a cited multi-section report.',
      );
      expect(draft.content, startsWith('# Deep Research Protocol'));
      expect(draft.content, isNot(contains('name: deep-research')));
      expect(draft.content, isNot(contains('author: Kyrope')));
    });

    test('a plain .md file uses its file name as the skill name', () {
      final draft = parseSkillMarkdownFile(
        fileName: 'My Notes.md',
        content: '# My Notes\n\nDo the thing, then check the result.',
      );

      expect(draft.skillId, 'my-notes');
      expect(draft.description, 'My Notes');
      expect(draft.content, '# My Notes\n\nDo the thing, then check the result.');
    });

    test('a SKILL.md with no name leaves the id empty for the user', () {
      final draft = parseSkillMarkdownFile(
        fileName: 'SKILL.md',
        content: '---\ndescription: Nameless skill\n---\n\n# Instructions',
      );

      expect(draft.skillId, isEmpty);
      expect(draft.description, 'Nameless skill');
      expect(draft.content, '# Instructions');
    });

    test('an empty file is a clear error, not a crash', () {
      expect(
        () => parseSkillMarkdownFile(fileName: 'empty.md', content: '  \n'),
        throwsA(
          isA<SkillMarkdownImportError>().having(
            (error) => error.message,
            'message',
            'The .md file is empty.',
          ),
        ),
      );
    });

    test('unclosed frontmatter is a clear error', () {
      expect(
        () => parseSkillMarkdownFile(
          fileName: 'broken.md',
          content: '---\nname: broken\n\n# No closing fence',
        ),
        throwsA(isA<SkillMarkdownImportError>()),
      );
    });

    test('frontmatter with no body is a clear error', () {
      expect(
        () => parseSkillMarkdownFile(
          fileName: 'empty-body.md',
          content: '---\nname: empty-body\n---\n',
        ),
        throwsA(isA<SkillMarkdownImportError>()),
      );
    });
  });

  group('sanitizeSkillId', () {
    test('a valid id is returned unchanged', () {
      expect(sanitizeSkillId('deep-research'), 'deep-research');
    });

    test('spaces and punctuation become hyphens', () {
      expect(sanitizeSkillId('Deep Research!'), 'deep-research');
      expect(sanitizeSkillId('My_Skill'), 'My_Skill');
    });
  });
}
