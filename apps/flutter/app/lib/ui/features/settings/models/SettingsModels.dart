// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../../l10n/generated/app_localizations.dart';

/// One settings entry that matched a search query, with its section label.
class SettingsSearchMatch {
  const SettingsSearchMatch({required this.groupTitle, required this.category});

  final String groupTitle;
  final SettingsCategory category;
}

/// The settings entries shown in the Settings list, in display order, grouped
/// by section. Profile and Speech are not top-level list entries, so they are
/// not searchable from the list.
List<(String, List<SettingsCategory>)> settingsListGroups(
  AppLocalizations l10n,
) {
  return <(String, List<SettingsCategory>)>[
    (
      '',
      const <SettingsCategory>[SettingsCategory.accessLinks],
    ),
    (
      l10n.settingsCategoryGroupAssistant,
      const <SettingsCategory>[
        SettingsCategory.model,
        SettingsCategory.functionalConfig,
        SettingsCategory.localModels,
        SettingsCategory.usage,
        SettingsCategory.tagMarket,
        SettingsCategory.githubAccount,
      ],
    ),
    (
      l10n.settingsCategoryGroupWorkspace,
      const <SettingsCategory>[
        SettingsCategory.tools,
        SettingsCategory.toolPermissions,
        SettingsCategory.workspace,
      ],
    ),
    (
      l10n.settingsCategoryGroupExperience,
      const <SettingsCategory>[
        SettingsCategory.globalBehavior,
        SettingsCategory.appearance,
      ],
    ),
    (
      l10n.settingsCategoryGroupSystem,
      const <SettingsCategory>[
        SettingsCategory.data,
        SettingsCategory.about,
      ],
    ),
  ];
}

/// Filters the settings list by title, subtitle, or description,
/// case-insensitive. An empty query returns every entry, in display order.
/// Matching is against the English titles and subtitles.
List<SettingsSearchMatch> searchSettingsCategories(
  String query,
  AppLocalizations l10n,
) {
  final needle = query.trim().toLowerCase();
  final matches = <SettingsSearchMatch>[];
  for (final (groupTitle, categories) in settingsListGroups(l10n)) {
    for (final category in categories) {
      final spec = SettingsCategorySpec.of(category, l10n);
      final haystack =
          '${spec.title} ${spec.subtitle} ${spec.description}'.toLowerCase();
      if (needle.isEmpty || haystack.contains(needle)) {
        matches.add(
          SettingsSearchMatch(groupTitle: groupTitle, category: category),
        );
      }
    }
  }
  return matches;
}

enum SettingsCategory {
  profile,
  model,
  functionalConfig,
  localModels,
  usage,
  tagMarket,
  githubAccount,
  tts,
  tools,
  toolPermissions,
  workspace,
  globalBehavior,
  appearance,
  data,
  accessLinks,
  about,
}

class SettingsCategorySpec {
  const SettingsCategorySpec({
    required this.title,
    required this.subtitle,
    required this.description,
    required this.icon,
  });

  final String title;
  final String subtitle;
  final String description;
  final IconData icon;

  /// Resolves the localized presentation specification for a category.
  static SettingsCategorySpec of(
    SettingsCategory category,
    AppLocalizations l10n,
  ) {
    return switch (category) {
      SettingsCategory.profile => SettingsCategorySpec(
        title: l10n.settingsUserProfileTitle,
        subtitle: l10n.settingsUserProfileSubtitle,
        description: l10n.settingsUserProfileDescription,
        icon: Icons.account_circle_outlined,
      ),
      SettingsCategory.model => SettingsCategorySpec(
        title: l10n.settingsCategoryModelTitle,
        subtitle: l10n.settingsCategoryModelSubtitle,
        description: l10n.settingsCategoryModelDescription,
        icon: Icons.smart_toy_outlined,
      ),
      SettingsCategory.functionalConfig => SettingsCategorySpec(
        title: l10n.settingsModelFunctionMappingsSection,
        subtitle: l10n.settingsModelFunctionMappingsDescription,
        description: l10n.settingsModelFunctionMappingsDescription,
        icon: Icons.functions_outlined,
      ),
      SettingsCategory.localModels => SettingsCategorySpec(
        title: l10n.settingsCategoryLocalModelsTitle,
        subtitle: l10n.settingsCategoryLocalModelsSubtitle,
        description: l10n.settingsCategoryLocalModelsDescription,
        icon: Icons.memory_outlined,
      ),
      SettingsCategory.usage => SettingsCategorySpec(
        title: l10n.settingsUsageReportTitle,
        subtitle: l10n.settingsUsageReportSubtitle,
        description: l10n.settingsDataDetailedStatsDescription,
        icon: Icons.query_stats_outlined,
      ),
      SettingsCategory.tagMarket => SettingsCategorySpec(
        title: l10n.settingsCategoryTagMarketTitle,
        subtitle: l10n.settingsCategoryTagMarketSubtitle,
        description: l10n.settingsCategoryTagMarketDescription,
        icon: Icons.sell_outlined,
      ),
      SettingsCategory.githubAccount => SettingsCategorySpec(
        title: l10n.settingsCategoryGitHubAccountTitle,
        subtitle: l10n.settingsCategoryGitHubAccountSubtitle,
        description: l10n.settingsCategoryGitHubAccountDescription,
        icon: Icons.code_rounded,
      ),
      SettingsCategory.tts => SettingsCategorySpec(
        title: l10n.settingsCategorySpeechTitle,
        subtitle: l10n.settingsCategorySpeechSubtitle,
        description: l10n.settingsCategorySpeechDescription,
        icon: Icons.record_voice_over_outlined,
      ),
      SettingsCategory.tools => SettingsCategorySpec(
        title: l10n.settingsCategoryToolsTitle,
        subtitle: l10n.settingsCategoryToolsSubtitle,
        description: l10n.settingsCategoryToolsDescription,
        icon: Icons.admin_panel_settings_outlined,
      ),
      SettingsCategory.toolPermissions => const SettingsCategorySpec(
        title: 'Tool permissions',
        subtitle: 'Per-tool Allow, Ask, or Forbid',
        description:
            'Control each tool individually. Forbid blocks it, Ask always asks first, Allow skips the global approval prompt.',
        icon: Icons.rule_outlined,
      ),
      SettingsCategory.workspace => SettingsCategorySpec(
        title: l10n.settingsCategoryWorkspaceTitle,
        subtitle: l10n.settingsCategoryWorkspaceSubtitle,
        description: l10n.settingsCategoryWorkspaceDescription,
        icon: Icons.folder_outlined,
      ),
      SettingsCategory.globalBehavior => SettingsCategorySpec(
        title: l10n.settingsCategoryGlobalBehaviorTitle,
        subtitle: l10n.settingsCategoryGlobalBehaviorSubtitle,
        description: l10n.settingsCategoryGlobalBehaviorDescription,
        icon: Icons.tune_outlined,
      ),
      SettingsCategory.appearance => SettingsCategorySpec(
        title: l10n.settingsCategoryAppearanceTitle,
        subtitle: l10n.settingsCategoryAppearanceSubtitle,
        description: l10n.settingsCategoryAppearanceDescription,
        icon: Icons.palette_outlined,
      ),
      SettingsCategory.data => SettingsCategorySpec(
        title: l10n.settingsCategoryDataTitle,
        subtitle: l10n.settingsCategoryDataSubtitle,
        description: l10n.settingsCategoryDataDescription,
        icon: Icons.backup_outlined,
      ),
      SettingsCategory.accessLinks => SettingsCategorySpec(
        title: l10n.settingsCategoryAccessLinksTitle,
        subtitle: l10n.settingsCategoryAccessLinksSubtitle,
        description: l10n.settingsCategoryAccessLinksDescription,
        icon: Icons.devices_outlined,
      ),
      SettingsCategory.about => SettingsCategorySpec(
        title: l10n.settingsCategoryAboutTitle,
        subtitle: l10n.settingsCategoryAboutSubtitle,
        description: l10n.settingsCategoryAboutDescription,
        icon: Icons.info_outline,
      ),
    };
  }
}
