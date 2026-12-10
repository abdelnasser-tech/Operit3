import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/core/proxy/generated/CoreProxyModels.g.dart'
    as core_proxy;
import 'package:operit2/ui/features/packages/components/ExtensionEntryTiles.dart';
import 'package:operit2/ui/features/packages/screens/SubpackagesOverviewScreen.dart';

core_proxy.ExtensionCatalogEntry entry({
  String id = 'chat_export',
  String kind = 'toolpkg',
  int subpackageCount = 0,
  int subpackageDisabledCount = 0,
}) {
  return core_proxy.ExtensionCatalogEntry(
    id: id,
    kind: kind,
    source: 'manual',
    displayName: 'Chat Export Toolkit',
    description: '',
    version: '1.0.0',
    authors: const <String>[],
    category: 'ToolPkg',
    scope: 'device',
    activationState: 'enabled',
    runtimeState: 'ready',
    updateState: 'none',
    isCustomized: false,
    marketEntryId: null,
    installedMarketVersionId: null,
    logoResourceKey: null,
    logoMimeType: null,
    toolCount: 0,
    subpackageCount: subpackageCount,
    subpackageDisabledCount: subpackageDisabledCount,
    uiModuleCount: 0,
    hasUi: false,
    chatSidebarEntryIds: const <String>[],
    dependencyIssueCount: 0,
  );
}

core_proxy.ToolPkgSubpackageInfo subpackage({
  required String packageName,
  required String displayName,
  bool enabled = true,
}) {
  return core_proxy.ToolPkgSubpackageInfo(
    packageName: packageName,
    subpackageId: packageName,
    displayName: displayName,
    description: '',
    enabledByDefault: true,
    toolCount: 3,
    enabled: enabled,
  );
}

void main() {
  group('subpackageStatusText', () {
    test('names the count and the off count', () {
      expect(
        subpackageStatusText(
          entry(subpackageCount: 2, subpackageDisabledCount: 1),
        ),
        'Subpackages 2, 1 off',
      );
    });

    test('omits the off count when all subpackages are on', () {
      expect(
        subpackageStatusText(
          entry(subpackageCount: 1, subpackageDisabledCount: 0),
        ),
        'Subpackages 1',
      );
    });

    test('returns null without subpackages', () {
      expect(subpackageStatusText(entry()), isNull);
    });

    test('returns null for non-toolpkg kinds', () {
      expect(
        subpackageStatusText(
          entry(
            kind: 'script',
            subpackageCount: 2,
            subpackageDisabledCount: 1,
          ),
        ),
        isNull,
      );
    });
  });

  group('filterSubpackageGroups', () {
    final groups = <SubpackageParentGroup>[
      SubpackageParentGroup(
        entry: entry(),
        containerEnabled: true,
        subpackages: <core_proxy.ToolPkgSubpackageInfo>[
          subpackage(
            packageName: 'chat_export_engine',
            displayName: 'Chat Export Engine',
          ),
          subpackage(
            packageName: 'chat_export_preview',
            displayName: 'Export Preview',
            enabled: false,
          ),
        ],
      ),
      SubpackageParentGroup(
        entry: entry(id: 'worldbook', subpackageCount: 1),
        containerEnabled: true,
        subpackages: <core_proxy.ToolPkgSubpackageInfo>[
          subpackage(
            packageName: 'worldbook_tools',
            displayName: 'World Book Tools',
          ),
        ],
      ),
    ];

    test('returns everything with an empty query', () {
      final filtered = filterSubpackageGroups(
        groups,
        query: '',
        offOnly: false,
      );
      expect(filtered.length, 2);
      expect(filtered.first.subpackages.length, 2);
    });

    test('matches a subpackage by name', () {
      final filtered = filterSubpackageGroups(
        groups,
        query: 'preview',
        offOnly: false,
      );
      expect(filtered.length, 1);
      expect(filtered.first.subpackages.single.displayName, 'Export Preview');
    });

    test('matches by parent package name', () {
      final filtered = filterSubpackageGroups(
        groups,
        query: 'worldbook',
        offOnly: false,
      );
      expect(filtered.length, 1);
      expect(filtered.first.subpackages.single.displayName, 'World Book Tools');
    });

    test('off only keeps only disabled subpackages', () {
      final filtered = filterSubpackageGroups(
        groups,
        query: '',
        offOnly: true,
      );
      expect(filtered.length, 1);
      expect(filtered.first.subpackages.single.displayName, 'Export Preview');
    });

    test('off only with a query that matches only enabled rows is empty', () {
      expect(
        filterSubpackageGroups(groups, query: 'engine', offOnly: true),
        isEmpty,
      );
    });

    test('drops groups with no matching subpackage', () {
      expect(
        filterSubpackageGroups(groups, query: 'nothing', offOnly: false),
        isEmpty,
      );
    });
  });
}
