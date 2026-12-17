// ignore_for_file: file_names

import 'package:flutter/material.dart';

import 'package:operit2/l10n/AppLocalization.dart';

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
      // Canonical home for function model assignment and speech providers:
      // both live inside Models and AI, so search points there once and
      // there is no standalone Settings entry for either.
      SettingsCategory.model: <String>[
        'Function model assignment',
        'Follow chat',
        'Speech and recognition',
        'TTS providers',
        'STT providers',
        'Automatic model sync',
        'Auto sync providers',
        'Sync on app start',
        'Sync when models open',
        'Show new models automatically',
      ],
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
      SettingsCategory.backgroundTriggers: <String>[
        'Background Triggers',
        'Webhook server',
        'Webhook routes',
        'Exact alarms',
        'Battery optimization',
        'Foreground service',
        'Expedited work',
        'Acknowledgements',
        'Pending deliveries',
        'Delivery log',
        'Next fire',
        'Schedules armed',
        'Disable schedule',
        'Enable schedule',
        'Delete schedule',
        'Polling fallback',
        'ntfy push',
        'UnifiedPush',
        'FCM wake',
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
        'Prompt ordering',
        'Tool prompt order',
        'Plugin prompt order',
        'Skill prompt order',
        'Planning and execution models',
        'Planning and execution split',
        'Planning provider id',
        'Planning model id',
        'Execution provider id',
        'Execution model id',
        'Planning rounds',
        'Apply to subtasks',
        'SAF bookmarks',
        'Add SAF bookmark',
        'Pick folder',
        'Bookmark name',
        'Bookmark URI',
      ],
      SettingsCategory.appearance: <String>[
        'Bars, drawer and per-character theme',
        'Character card theme',
        'Character group theme',
        'Custom app bar color',
        'App bar color',
        'App bar transparent',
        'Toolbar transparent',
        'Chat header transparent',
        'Chat header mode',
        'Force app bar content color',
        'App bar content color',
        'Header history icon color',
        'Header picture-in-picture icon color',
        'Status bar transparent',
        'Custom status bar color',
        'Status bar color',
        'Hide status bar',
        'Navigation bar transparent',
        'Custom navigation bar color',
        'Navigation bar color',
        'Custom drawer background',
        'Drawer background color',
        'Custom drawer accent',
        'Drawer accent color',
        'Show message token speed',
      ],
      SettingsCategory.chatHistory: <String>[
        'Search chats',
        'Delete selected',
        'Move selected to group',
        'Select all unlocked',
        'Clean up empty chats',
      ],
      SettingsCategory.annualReport: <String>[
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
      // Titles shared by two panels are indexed once, under the
      // canonical panel: GitHub account under GitHub Account (not
      // Profile), Pick folder under Prompt and summary (not
      // Workspace), and generic labels such as Refresh, Save, and
      // Port are left out rather than pointing at the wrong panel.
      SettingsCategory.profile: <String>[
        'Local identities',
        'New identity',
        'Current identity',
        'Rename identity',
        'Choose avatar',
        'Clear avatar',
        'Delete identity',
        'Memory spaces',
        'New library',
        'Rename library',
        'Library name',
        'Search selected library',
        'Edit USER.md',
        'USER.md content',
        'Save USER.md',
        'Export JSON',
        'Copy JSON',
      ],
      SettingsCategory.localModels: <String>[
        'Local servers',
        'Search models, tags or engines',
        'All models',
        'Installed only',
        'All types',
        'Installed engines',
        'Import from device',
        'Browse online',
        'Model catalog',
        'Download source',
        'Explore / Import Models',
        'Run and configure',
        'Model details',
        'Verify model and engine',
        'Remove from catalog',
        'Delete engine',
        'Pause download',
        'Speech-to-text models',
        'Text-to-speech models',
        'LLM models',
        'Embedding models',
        'On-device CPU inference',
        'CPU threads',
        'Context size (tokens)',
        'Batch size',
        'Unload model',
        'Use for chat',
        'Server host',
        'Context size',
        'Threads',
        'GPU layers',
        'Timeout (seconds)',
        'Auto-discover models',
        'Available VRAM (GiB)',
        'System RAM (GiB)',
        'Test connection',
        'Models on this server',
        'Delete local model',
      ],
      SettingsCategory.usage: <String>[
        'Token Usage & Speed',
        'Balances & Quotas',
        'Reset statistics',
        'Reset usage statistics',
        'Copy JSON report',
        'Copy CSV table',
        'Last 24 hours',
        'Select statistics date range',
        'All Space devices',
        'This device',
        'Total tokens',
        'Cached input',
        'Total requests',
        'Active days',
        'Conversations',
        'Est. Cost',
        'Usage heatmap',
        'Model Distribution & Token Mix',
        'Function & Source',
        'Space Devices',
        'Request Logs',
        'Peak Tokens',
        'Failed / Cancelled',
        'Request Telemetry',
        'Check in all',
        'Refresh all',
        'Balances',
        'Budgets & Console',
        'Budget Cap',
        'Monthly spending cap',
        'Cycle reset day (1-28)',
        'Alert threshold (%)',
        'Balance query protocol',
        'Query via Space node',
        'Custom URL / relative path',
        'Amount JSON dot path',
        'Currency JSON dot path (optional)',
        'Tracked Balance',
      ],
      SettingsCategory.tagMarket: <String>[
        'Search tags',
        'Add tag',
        'Edit tag',
        'My tags',
        'Tag name',
        'Kind',
        'Prompt content',
        'Prompts',
        'Prompt name',
        'Add prompt',
        'Character cards',
        'Character card name',
        'Add character card',
      ],
      SettingsCategory.githubAccount: <String>[
        'GitHub account',
        'Sign in',
        'Sign out',
      ],
      SettingsCategory.tools: <String>[
        'AI capability mode',
        'Read only',
        'Read and write',
        'Full access',
        'System permissions',
        'Advanced settings',
        'MCP startup timeout',
        'ToolPkg pre-hook timeout',
        'Application isolation',
        'AI capability restrictions',
        'Tool call confirmation',
        'Current runtime environment',
        'Platform',
        'Host isolation',
        'File capability',
        'Terminal capability',
        'Authorizations',
        'Structured capabilities',
        'Grant permission',
        'Open settings',
      ],
      SettingsCategory.toolPermissions: <String>[
        'Search tools',
        'Choose one option for all',
        'Category',
        'Package',
        'Allow all',
        'Ask all',
        'Forbid all',
        'Clear overrides (use global mode)',
        'Allow',
        'Ask',
        'Forbid',
      ],
      SettingsCategory.workspace: <String>[
        'Terminal profiles',
        'Add terminal profile',
        'Download Linux distributions',
        'Installed Linux distributions',
        'Download cache',
        'Clear cache',
        'Uninstall and free space',
        'Delete terminal profile',
        'Profile name',
        'Terminal implementation and interpreter',
        'WSL distribution',
        'Starting directory',
        'Directory mounts',
        'Host directory',
        'Guest directory',
        'Add mount',
        'Workspace config editor',
        'Workspace path',
        'Save config',
        'App workspace',
        'Use app workspace',
        'Pick a writable folder',
        'Project type',
        'Server enabled',
        'Server port',
        'Server auto-start',
        'Preview type',
        'Preview URL',
        'Show preview button',
        'Preview button label',
        'Commands JSON',
        'Export enabled',
        'Watch enabled',
        'Watch max depth',
        'Watch max changed files',
        'Watch excludes',
        'Workspace binding overview',
        'Bound chats',
        'Internal workspace root',
        'Unbound workspaces',
        'Select all',
      ],
      SettingsCategory.globalBehavior: <String>[
        'App language',
        'Follow system',
        'Chat layout',
        'Show message navigator on the left',
        'Chat input',
        'Press Enter to send',
        'Convert long pasted text to a file',
        'Conversion threshold',
      ],
      SettingsCategory.accessLinks: <String>[
        'Current device space',
        'Devices',
        'Identities & permissions',
        'Identity permissions',
        'Pair with this device',
        'Update pairing address',
        'Pairing address',
        'Manage device',
        'Set device identity',
        'Rename device space',
        'Leave device space',
        'Device space name',
        'Connection settings',
        'Allow nearby devices to discover this device space',
        'Advanced options',
        'Edit role',
        'Delete role',
        'Space actions',
        'web.operit.app',
        'Open in browser',
        'External HTTP Chat and A2A server',
        'Enable server',
        'A2A agent',
        'External HTTP Chat API',
        'Web chat page',
        'Bind address',
        'Public base URL (optional)',
        'Generate new token',
        'Public agent card',
        'Enable CORS',
        'Allowed origins',
        'Agent name',
        'Agent description',
        'Agent version',
        'Provider organization',
        'Provider URL',
        'Documentation URL',
        'Skill id',
        'Skill name',
        'Skill description',
        'Skill tags',
        'System prompt (optional)',
        'Allow model thinking',
        'Record token usage',
        'History turns per conversation',
        'A2A waits by default',
        'Allow tasks/cancel',
        'Max retained tasks',
        'Task retention (minutes)',
        'Max request size (bytes)',
        'Model reply timeout (seconds)',
        'Save and apply',
        'Restart server',
        'Web chat URL',
        'Agent card URL',
        'A2A JSON-RPC URL',
        'Chat API URL',
        'OpenAI-compatible URL',
      ],
      SettingsCategory.about: <String>[
        'Long screenshot',
        'Updates',
        'Check for updates',
        'Project',
        'Project source code',
        'Documentation',
        'Open source licenses',
        'Contact',
        'Developer AAswordman',
      ],
    };

/// The settings entries shown in the Settings list, in display order, grouped
/// by section. Every category is listed exactly once, Profile included, so
/// search over this list can find every category and its indexed controls.
/// Speech has no category of its own; it lives inside Models and AI.
List<(String, List<SettingsCategory>)> settingsListGroups(
  AppLocalizations l10n,
) {
  return <(String, List<SettingsCategory>)>[
    (
      '',
      const <SettingsCategory>[
        SettingsCategory.profile,
        SettingsCategory.accessLinks,
      ],
    ),
    (
      l10n.settingsCategoryGroupAssistant,
      const <SettingsCategory>[
        SettingsCategory.model,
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
        SettingsCategory.backgroundTriggers,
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
          // A control named exactly like its category is the category
          // match above, not a second result for the same screen.
          if (control.toLowerCase() == spec.title.toLowerCase()) {
            continue;
          }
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
  localModels,
  usage,
  annualReport,
  tagMarket,
  githubAccount,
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
  backgroundTriggers,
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
      SettingsCategory.annualReport => SettingsCategorySpec(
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
      SettingsCategory.tools => SettingsCategorySpec(
        title: 'Tools and authorization',
        subtitle: 'Global AI access mode, system authorization, timeouts',
        description:
            'Global tool settings: AI read-only, read-write, or full access mode, device system authorization, and MCP and ToolPkg timeouts. Per-tool Allow, Ask, or Forbid lives under Tool permissions.',
        icon: Icons.admin_panel_settings_outlined,
      ),
      SettingsCategory.toolPermissions => SettingsCategorySpec(
        title: 'Tool permissions',
        subtitle: 'Per-tool Allow, Ask, or Forbid',
        description:
            'Control each tool individually. Forbid blocks it, Ask always asks first, Allow skips the global approval prompt.',
        icon: Icons.rule_outlined,
      ),
      SettingsCategory.workspace => SettingsCategorySpec(
        title: 'Workspace and terminal',
        subtitle: 'Files, terminal profiles, bound and unbound workspaces',
        description:
            'Workspace files and terminal profiles, bound and unbound workspaces. Browser preferences live under Browser.',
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
      SettingsCategory.browser => SettingsCategorySpec(
        title: 'Browser',
        subtitle:
            'Homepage, search engine, JavaScript, cookies, user agent, downloads',
        description:
            'Browser preferences: homepage and new tab URL, address bar search engine, JavaScript, cookie policy, user agent, desktop mode, pinch zoom, download location, clear on tab close, and visit-web wait time.',
        icon: Icons.public_outlined,
      ),
      SettingsCategory.notifications => SettingsCategorySpec(
        title: 'Notifications',
        subtitle: 'Reply notification, sound, vibration, display, screenshots',
        description:
            'Reply notification with sound and vibration, run error and result notifications, FPS counter, navigation animation, start with new chat, keep screen on, background keep-alive, virtual display, tool collapse mode, status indicator, and screenshot format, quality, and scale.',
        icon: Icons.notifications_outlined,
      ),
      SettingsCategory.accessibility => SettingsCategorySpec(
        title: 'Accessibility',
        subtitle:
            'UI accessibility mode, TalkBack automation, cautious auto-click',
        description:
            'UI accessibility mode for TalkBack users, readable operation steps, cautious auto-click, large touch targets, and accessibility service setup.',
        icon: Icons.accessibility_new_outlined,
      ),
      SettingsCategory.floating => SettingsCategorySpec(
        title: 'Floating',
        subtitle:
            'Floating ball, voice ball, window, fullscreen, screen OCR, widget',
        description:
            'Floating modes: default mode, ball size, snap to edge, save window state, startup timeout, keep existing service, and home screen widget title, subtitle, and mode.',
        icon: Icons.picture_in_picture_alt_outlined,
      ),
      SettingsCategory.scheduler => SettingsCategorySpec(
        title: 'Scheduler',
        subtitle:
            'Scheduled automations, once, daily, hourly, manual, reminders',
        description:
            'Scheduled automations and reminders: once, daily, hourly, and manual schedules with pause, resume, and cancel, and no double-send for a slot.',
        icon: Icons.schedule_outlined,
      ),
      SettingsCategory.backgroundTriggers => SettingsCategorySpec(
        title: 'Background Triggers',
        subtitle:
            'Webhook, schedules, exact alarms, battery, pending deliveries',
        description:
            'Background Triggers: webhook server and routes, schedules armed and next fire, exact alarms, battery optimization, foreground service, expedited work, acknowledgements, pending deliveries, delivery log, polling fallback, ntfy, UnifiedPush, and FCM wake.',
        icon: Icons.bolt_outlined,
      ),
      SettingsCategory.device => SettingsCategorySpec(
        title: 'Device',
        subtitle: 'Root, Shizuku, access mode, su command, wireless debugging',
        description:
            'Device access: Auto, Normal, Shizuku, Root, or Both with automatic fallback, root execution mode, custom su command, root scope limit, and Shizuku and accessibility setup.',
        icon: Icons.phone_android_outlined,
      ),
      SettingsCategory.prompt => SettingsCategorySpec(
        title: 'Prompt and summary',
        subtitle:
            'Custom system prompt, chat instructions, context summary rules',
        description:
            'Custom system prompt template, active prompt, personalization, chat instructions, summary by message count and threshold, custom summary rules, dialogue review, and image and media history retention.',
        icon: Icons.psychology_outlined,
      ),
      SettingsCategory.chatHistory => SettingsCategorySpec(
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
