// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../../l10n/generated/app_localizations.dart';

/// One settings entry that matched a search query, with its section label.
class SettingsSearchMatch {
  const SettingsSearchMatch({
    required this.groupTitle,
    required this.category,
    this.controlTitle,
  });

  final String groupTitle;
  final SettingsCategory category;

  /// Individual control inside the category that matched, for example
  /// Ball size inside Floating. Null for a whole-category match.
  /// Tapping opens the category where that control lives.
  final String? controlTitle;
}

/// Individual settings controls, searchable by their own names, mapped
/// to the category panel that contains them. Titles match the panel
/// control titles exactly.
const Map<SettingsCategory, List<String>> settingsControlIndex =
    <SettingsCategory, List<String>>{
      SettingsCategory.browser: <String>[
        'Homepage URL',
        'New tab URL',
        'Search engine',
        'Custom search URL',
        'JavaScript',
        'Cookies',
        'User agent',
        'Custom user agent',
        'Desktop mode for new tabs',
        'Pinch zoom',
        'Ask where to save downloads',
        'Download directory',
        'Clear cookies when a tab closes',
        'Clear cache when a tab closes',
        'Visit web wait',
      ],
      SettingsCategory.notifications: <String>[
        'Reply notification',
        'Notification sound',
        'Notification vibration',
        'Only when the app is in the background',
        'Run error notifications',
        'Run result notifications',
        'FPS counter',
        'Navigation animation',
        'Start with a new chat',
        'Keep screen on while outputting',
        'Background keep-alive',
        'Experimental virtual display',
        'Hide runtime task view',
        'Tool collapse mode',
        'Automation status indicator',
        'Screenshot format',
        'Screenshot quality',
        'Screenshot scale',
        'Virtual display bitrate',
      ],
      SettingsCategory.accessibility: <String>[
        'UI accessibility mode',
        'Readable operation steps first',
        'Cautious auto-click',
        'Large touch targets',
        'Accessibility service setup',
      ],
      SettingsCategory.floating: <String>[
        'Start floating',
        'Stop floating',
        'Default mode',
        'Ball size',
        'Snap ball to edge',
        'Save window state',
        'Startup timeout',
        'Keep existing floating service',
        'Widget title',
        'Widget subtitle',
        'Widget button mode',
      ],
      SettingsCategory.scheduler: <String>[
        'Tasker',
        'Trigger Tasker task',
        'Scheduled automations',
        'Add schedule',
        'Run now',
        'Snooze 10 minutes',
        'Mark done',
        'Execute in chat',
        'Reminder',
      ],
      SettingsCategory.device: <String>[
        'Access mode',
        'Automatic fallback',
        'Shizuku setup',
        'Accessibility setup',
        'Root execution mode',
        'Custom su command',
        'Root scope limit',
      ],
      SettingsCategory.prompt: <String>[
        'Custom system prompt template',
        'Chat instructions',
        'Personalization',
        'Active prompt name',
        'Summary by message count',
        'Message count threshold',
        'Custom summary rules',
        'Dialogue review',
        'Image history turns kept',
        'Media history turns kept',
      ],
      SettingsCategory.chatHistory: <String>[
        'Search chats',
        'Delete selected',
        'Move selected to group',
        'Select all unlocked',
        'Clean up empty chats',
      ],
      SettingsCategory.annualReport: <String>[
        'Annual report',
        'Year in review',
        'Include estimated cost',
        'Include chat activity',
        'Copy Markdown',
        'Save Markdown',
      ],
      SettingsCategory.data: <String>[
        'Automatic backup',
        'Backup schedule',
        'Repeat',
        'Earliest time of day',
        'Catch up on app open',
        'Copies to keep',
      ],
    };

/// The settings entries shown in the Settings list, in display order, grouped
/// by section. Profile and Speech are not top-level list entries, so they are
/// not searchable from the list.
List<(String, List<SettingsCategory>)> settingsListGroups(
  AppLocalizations l10n,
) {
  return <(String, List<SettingsCategory>)>[
    ('', const <SettingsCategory>[SettingsCategory.accessLinks]),
    (
      l10n.settingsCategoryGroupAssistant,
      const <SettingsCategory>[
        SettingsCategory.model,
        SettingsCategory.functionalConfig,
        SettingsCategory.localModels,
        SettingsCategory.usage,
        SettingsCategory.annualReport,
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
        SettingsCategory.browser,
        SettingsCategory.scheduler,
      ],
    ),
    (
      l10n.settingsCategoryGroupExperience,
      const <SettingsCategory>[
        SettingsCategory.globalBehavior,
        SettingsCategory.appearance,
        SettingsCategory.notifications,
        SettingsCategory.accessibility,
        SettingsCategory.floating,
        SettingsCategory.prompt,
        SettingsCategory.chatHistory,
      ],
    ),
    (
      l10n.settingsCategoryGroupSystem,
      const <SettingsCategory>[
        SettingsCategory.data,
        SettingsCategory.device,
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
      final haystack = '${spec.title} ${spec.subtitle} ${spec.description}'
          .toLowerCase();
      if (needle.isEmpty || haystack.contains(needle)) {
        matches.add(
          SettingsSearchMatch(groupTitle: groupTitle, category: category),
        );
      }
      if (needle.isNotEmpty) {
        for (final control
            in settingsControlIndex[category] ?? const <String>[]) {
          if (control.toLowerCase().contains(needle)) {
            matches.add(
              SettingsSearchMatch(
                groupTitle: groupTitle,
                category: category,
                controlTitle: control,
              ),
            );
          }
        }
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
  annualReport,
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
  browser,
  notifications,
  accessibility,
  floating,
  scheduler,
  device,
  prompt,
  chatHistory,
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
      SettingsCategory.annualReport => const SettingsCategorySpec(
        title: 'Annual report',
        subtitle: 'Your year in review, tokens, models, chats, streaks',
        description:
            'Annual report: requests and tokens by year and month, top models, providers and function types, active days and streaks, busiest day and peak hour, estimated cost, and chat activity, with Markdown copy and save.',
        icon: Icons.celebration_outlined,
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
      SettingsCategory.browser => const SettingsCategorySpec(
        title: 'Browser',
        subtitle:
            'Homepage, search engine, JavaScript, cookies, user agent, downloads',
        description:
            'Browser preferences: homepage and new tab URL, address bar search engine, JavaScript, cookie policy, user agent, desktop mode, pinch zoom, download location, clear on tab close, and visit-web wait time.',
        icon: Icons.public_outlined,
      ),
      SettingsCategory.notifications => const SettingsCategorySpec(
        title: 'Notifications',
        subtitle: 'Reply notification, sound, vibration, display, screenshots',
        description:
            'Reply notification with sound and vibration, run error and result notifications, FPS counter, navigation animation, start with new chat, keep screen on, background keep-alive, virtual display, tool collapse mode, status indicator, and screenshot format, quality, and scale.',
        icon: Icons.notifications_outlined,
      ),
      SettingsCategory.accessibility => const SettingsCategorySpec(
        title: 'Accessibility',
        subtitle:
            'UI accessibility mode, TalkBack automation, cautious auto-click',
        description:
            'UI accessibility mode for TalkBack users, readable operation steps, cautious auto-click, large touch targets, and accessibility service setup.',
        icon: Icons.accessibility_new_outlined,
      ),
      SettingsCategory.floating => const SettingsCategorySpec(
        title: 'Floating',
        subtitle:
            'Floating ball, voice ball, window, fullscreen, screen OCR, widget',
        description:
            'Floating modes: default mode, ball size, snap to edge, save window state, startup timeout, keep existing service, and home screen widget title, subtitle, and mode.',
        icon: Icons.picture_in_picture_alt_outlined,
      ),
      SettingsCategory.scheduler => const SettingsCategorySpec(
        title: 'Scheduler',
        subtitle:
            'Scheduled automations, once, daily, hourly, manual, reminders',
        description:
            'Scheduled automations and reminders: once, daily, hourly, and manual schedules with pause, resume, and cancel, and no double-send for a slot.',
        icon: Icons.schedule_outlined,
      ),
      SettingsCategory.device => const SettingsCategorySpec(
        title: 'Device',
        subtitle: 'Root, Shizuku, access mode, su command, wireless debugging',
        description:
            'Device access: Auto, Normal, Shizuku, Root, or Both with automatic fallback, root execution mode, custom su command, root scope limit, and Shizuku and accessibility setup.',
        icon: Icons.phone_android_outlined,
      ),
      SettingsCategory.prompt => const SettingsCategorySpec(
        title: 'Prompt and summary',
        subtitle:
            'Custom system prompt, chat instructions, context summary rules',
        description:
            'Custom system prompt template, active prompt, personalization, chat instructions, summary by message count and threshold, custom summary rules, dialogue review, and image and media history retention.',
        icon: Icons.psychology_outlined,
      ),
      SettingsCategory.chatHistory => const SettingsCategorySpec(
        title: 'Chat history',
        subtitle: 'Per-group stats, batch delete, empty chat cleanup',
        description:
            'Chat history settings: total and per-group chat and message counts, search, batch select and delete, and cleanup of empty unlocked chats. Locked chats are never deleted.',
        icon: Icons.history_outlined,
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
