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
        'Provider fallback',
        'Fallback mode',
        'Retries per target',
        'Same provider only',
        'Per-chat fallback override',
        'Key rotation mode',
        'Weight',
        'Context length',
        'Maximum context length',
        'Max context mode',
        'Summarize at',
        'Summary token threshold',
        'Model supports vision',
        'Model supports audio',
        'Model supports video',
        'Model supports ToolCall',
        'DeepSeek web search',
        'Google Search grounding',
        'Codex web search',
        'Claude web search',
        'Thinking configuration',
        'Custom parameters JSON',
        'Stop sequences',
        'Seed',
        '.env import',
        'import api key',
        'base URL import',
        'flagship quick setup',
        'quick setup',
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
        'Reload on user agent change',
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
      SettingsCategory.selfImprovement: <String>[
        'Self-Improvement',
        'Reclusive',
        'Recursive self-improvement',
        'RSI',
        'Lesson ledger',
        'Pre-action gate',
        'Verified applications',
        'Reflection',
        'Meta-lessons',
        'Effectiveness metrics',
        'Refinement proposals',
        'Bounded self-tuning',
        'Eval pass rate',
        'Capability growth timeline',
        'Import lessons',
        'Export lessons',
      ],
      SettingsCategory.steeringQueue: <String>[
        'Steering and Queue',
        'Steering',
        'Message queue',
        'Queued messages',
        'Send after task',
        'Steer after step',
        'Hold in queue',
        'Default send mode',
        'Question cards',
        'Auto-continue questions',
        'Question notification',
      ],
      SettingsCategory.chatSync: <String>[
        'Chat Sync',
        'Sync chats',
        'Link device',
        'One-time code',
        'Pairing code',
        'Device space',
        'Unpair device',
        'Remove member',
        'Leave space',
        'What syncs',
        'Per-chat workspace',
        'Private workspace',
        'Delete private workspace with chat',
        'Connect workspace',
      ],
      SettingsCategory.goalMode: <String>[
        'Goal Mode',
        'Task goal',
        'Goal judge',
        'Judge model',
        'Completion criteria',
        'Require tool-result evidence',
        'Evidence rule',
        'Max judged rounds',
        'Goal token budget',
        'Goal cost budget',
        'Goal time budget',
        'Persistent goal file',
        'Goal file',
        'Heartbeat advancement',
        'Heartbeat interval',
        'Judge verdicts',
      ],
      SettingsCategory.agentSettingsAccess: <String>[
        'Agent settings access',
        'Let the agent change settings',
        'Settings Undo card',
        'Undo settings change',
        'Sensitive settings',
        'Ask first',
        'Allowed with Undo',
        'Agent settings changes',
      ],
      SettingsCategory.chatAgentBehavior: <String>[
        'Chat and agent behavior',
        'Keep thinking collapsed',
        'Tips while the agent works',
        'Image frequency',
        'No image',
        'Start screen',
        'Last used',
        'Per-chat instruction overrides',
        'Global chat instructions',
        'Code conversation and commands',
        'Show live code',
        'Live code preview',
        'Show to-do list',
        'Agent to-do list',
        'Slash commands',
        'Add custom command',
        'Custom slash commands',
      ],
      SettingsCategory.codingSuite: <String>[
        'Coding Suite',
        'Project instructions',
        'AGENTS.md',
        'Load project instructions',
        'Instructions file path',
        'View or edit the rules for a workspace',
        'Create instructions file',
        'Coding prompt',
        'Verification requirements',
        'Check command',
        'File scope allowlist',
        'File scope denylist',
        'Project memory',
        'Workspace code index',
        'Repo map',
        'Symbol index',
        'Symbol search',
        'Code index token budget',
        'Rebuild repo map',
        'Clear repo map',
        'Git attribution',
        'Attribution trailer',
        'Co-Authored-By',
        'Git agent name',
        'Trailer on merge commits',
        'Trailer on amend',
        'Required commit checks',
        'Delivery checks',
        'Check timeout',
        'git_commit',
        'git_merge',
        'run_delivery_checks',
      ],
      SettingsCategory.loopGuard: <String>[
        'Loop Guard',
        'Loop detection',
        'Identical call threshold',
        'Identical failure threshold',
        'Cycle detection',
        'Nudge',
        'Reflect gate',
        'Hard cap',
        'Pause and ask',
        'Auto-escalate',
        'Strictness profiles',
        'No-progress threshold',
        'Reset counters',
      ],
      SettingsCategory.showerControl: <String>[
        'Shower control',
        'Virtual display agents',
        'Agent token',
        'One-time onboarding code',
        'Permission tiers',
        'Look only',
        'Steady',
        'Easy',
        'Full',
        'Blocked apps',
        'Read-only apps',
        'Exclusive lease',
        'Lease idle seconds',
        'Observation receipt',
        'Stale input',
        'High-risk confirmation',
        'Confirmation PIN',
        'Take over',
        'Handoff for passwords',
        'Read-only preview',
        'Shower audit log',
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
        'Auto-compact threshold',
        'Auto-compact percent',
        'Auto-compact absolute threshold',
        'Overflow learning',
        'Learned context limits',
        'Reset learned limits',
        'Review summary before applying',
        'Pinned instructions',
        'Task budgets',
        'Token budget per task',
        'Cost budget per task',
        'Time budget per task',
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
        'Market list density',
        'Extensions list density',
        'List density',
        'Compact list',
        'Comfortable list',
        'Spacious list',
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
        'Workspaces',
        'Switch workspace',
        'Primary workspace',
        'Read-only workspace',
        'Remembered permissions',
        'Always for this workspace',
        'Revoke remembered permission',
        'Add workspace',
        'Device folder',
        'Shared folder',
        'System picker',
        'Import from GitHub',
        'Connect through SSH',
        'Build and Test',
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
        'Default workspace for new chats',
        'Private chat workspace',
        'Last used workspace',
        'A specific workspace',
        'Project tools trust',
        'Ask about new and changed tools',
        'Ask about new tools only',
        'Trust everything',
        'Never run them',
        'Per-workspace override',
        'Use global',
        'Trust workspace tools',
        'MCP project tools',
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
        'External MCP relay',
        'MCP relay',
        'Tunnel mode',
        'Loopback only',
        'LAN',
        'Tailscale only',
        'Relay outbound',
        'Relay URL',
        'Allow private relay address',
        'Device secret',
        'Client tokens',
        'Create token',
        'Rotate token',
        'Revoke token',
        'run_shell',
        'list_devices',
        'Allow root shell',
        'Audit log',
        'Command timeout seconds',
      ],
      SettingsCategory.about: <String>[
        'Long screenshot',
        'Updates',
        'Check for updates',
        'Silent update install',
        'Auto-install updates',
        'Shizuku update',
        'Root update',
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
        SettingsCategory.selfImprovement,
        SettingsCategory.loopGuard,
        SettingsCategory.showerControl,
        SettingsCategory.steeringQueue,
        SettingsCategory.chatAgentBehavior,
        SettingsCategory.codingSuite,
        SettingsCategory.agentSettingsAccess,
        SettingsCategory.chatSync,
        SettingsCategory.goalMode,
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
  selfImprovement,
  loopGuard,
  showerControl,
  steeringQueue,
  chatAgentBehavior,
  codingSuite,
  agentSettingsAccess,
  chatSync,
  goalMode,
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
      SettingsCategory.selfImprovement => SettingsCategorySpec(
        title: 'Self-Improvement',
        subtitle:
            'Reclusive RSI, lesson ledger, gate, verification, reflection, evals',
        description:
            'Self-Improvement: Reclusive recursive self-improvement, structured lesson ledger, capture, pre-action gate, verified applications, violations, stale lessons, reflection, meta-lessons, effectiveness metrics, refinement proposals, bounded self-tuning, eval pass rate, capability growth timeline, import, and export.',
        icon: Icons.psychology_outlined,
      ),
      SettingsCategory.loopGuard => SettingsCategorySpec(
        title: 'Loop Guard',
        subtitle:
            'Loop detection, nudge, reflect gate, hard cap, pause and ask',
        description:
            'Loop Guard: identical call and failure thresholds, window size, cycle detection, no-progress detection, nudge, reflect gate, hard cap, pause and ask, auto-escalate offer, per-model strictness profiles, counters, and reset.',
        icon: Icons.loop_outlined,
      ),
      SettingsCategory.showerControl => SettingsCategorySpec(
        title: 'Shower control',
        subtitle:
            'Virtual display agents, tokens, tiers, leases, take-over',
        description:
            'Shower control: per-agent tokens and one-time onboarding '
            'codes, permission tiers look only, steady, easy, and full, '
            'blocked and read-only apps, exclusive lease idle deadline, '
            'observation receipts rejecting stale input, PIN '
            'confirmation for payments and high-risk actions, take-over, '
            'handoff to the main screen for passwords and codes, '
            'read-only preview, and audit log.',
        icon: Icons.screen_share_outlined,
      ),
      SettingsCategory.steeringQueue => SettingsCategorySpec(
        title: 'Steering and Queue',
        subtitle:
            'Send after task, steer after step, hold, question cards',
        description:
            'Steering and Queue: default send mode while the model works, send after task, steer after step, hold in queue, persistent queued messages, reorder, question cards, auto-continue questions, and question notification.',
        icon: Icons.alt_route_outlined,
      ),
      SettingsCategory.chatAgentBehavior => SettingsCategorySpec(
        title: 'Chat and agent behavior',
        subtitle:
            'Thinking display, tips, image frequency, start screen, '
            'per-chat instructions',
        description:
            'Chat and agent behavior: keep thinking collapsed, tips '
            'while the agent works, image frequency levels, start '
            'screen choice, per-chat keep, replace, or off overrides of '
            'the global chat instructions, code conversation and '
            'commands, show live code preview with line changes and '
            'estimated tokens, show to-do list above the message box, '
            'and custom slash commands with prompt templates.',
        icon: Icons.forum_outlined,
      ),
      SettingsCategory.codingSuite => SettingsCategorySpec(
        title: 'Coding Suite',
        subtitle:
            'Project instructions AGENTS.md, verification, file scope',
        description:
            'Coding Suite: coding prompt, project instructions file '
            'AGENTS.md view and edit per workspace with source path, '
            'character count, truncation limit, and conflict-checked '
            'save, verification requirements, check command, diff '
            'review, file scope allowlist and denylist, and project '
            'memory timeline.',
        icon: Icons.code_outlined,
      ),
      SettingsCategory.agentSettingsAccess => SettingsCategorySpec(
        title: 'Agent settings access',
        subtitle: 'Ask first, Allowed with Undo, sensitive settings',
        description:
            'Agent settings access: off, ask first, or allowed with Undo '
            'for agent settings changes from chat, before and after '
            'values, Undo card, sensitive settings that always ask, and '
            'recent agent changes.',
        icon: Icons.admin_panel_settings_outlined,
      ),
      SettingsCategory.chatSync => SettingsCategorySpec(
        title: 'Chat Sync',
        subtitle:
            'Link devices, one-time code, what syncs, per-chat workspace',
        description:
            'Chat Sync: link devices with a six-digit one-time pairing '
            'code, device space approval, unpair, remove member, leave '
            'space, what syncs between paired devices, per-chat private '
            'workspace, connect an existing workspace, and delete '
            'private workspace with chat.',
        icon: Icons.sync_outlined,
      ),
      SettingsCategory.goalMode => SettingsCategorySpec(
        title: 'Goal Mode',
        subtitle:
            'Goal judge, completion criteria, budgets, heartbeat',
        description:
            'Goal Mode: task goal with completion criteria, separate '
            'judge model by Functional Config, require tool-result '
            'evidence so a model assertion cannot complete a goal, '
            'max judged rounds, goal token, cost, and time budgets, '
            'persistent goal file re-read every round, heartbeat '
            'advancement default off, and judge verdict history.',
        icon: Icons.flag_outlined,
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
