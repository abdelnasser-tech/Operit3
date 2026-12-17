import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/chat/components/workspace/WorkspaceGrantsSheet.dart';

void main() {
  group('normalizeWorkspaceGrantSelections', () {
    test('keeps exactly one primary and makes it edit access', () {
      final normalized = normalizeWorkspaceGrantSelections(
        const <WorkspaceGrantSelection>[
          WorkspaceGrantSelection(workspaceId: 'a', readOnly: true),
          WorkspaceGrantSelection(
            workspaceId: 'b',
            readOnly: true,
            primary: true,
          ),
          WorkspaceGrantSelection(workspaceId: 'c', primary: true),
        ],
      );
      expect(normalized.where((entry) => entry.primary), hasLength(1));
      expect(normalized[1].primary, isTrue);
      expect(normalized[1].readOnly, isFalse);
      expect(normalized[0].readOnly, isTrue);
    });

    test('first selection becomes primary when none is marked', () {
      final normalized = normalizeWorkspaceGrantSelections(
        const <WorkspaceGrantSelection>[
          WorkspaceGrantSelection(workspaceId: 'a', readOnly: true),
          WorkspaceGrantSelection(workspaceId: 'b', readOnly: true),
        ],
      );
      expect(normalized.first.primary, isTrue);
      expect(normalized.first.readOnly, isFalse);
      expect(normalized.last.readOnly, isTrue);
    });

    test('empty stays empty, meaning no connected workspace', () {
      expect(
        normalizeWorkspaceGrantSelections(const <WorkspaceGrantSelection>[]),
        isEmpty,
      );
    });
  });
}
