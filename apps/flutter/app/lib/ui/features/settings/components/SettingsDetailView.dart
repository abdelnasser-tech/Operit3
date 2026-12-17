// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:operit_ui/operit_ui.dart';

import '../appearance/AppearanceSettingsPanel.dart';
import '../access_links/AccessLinksSettingsPanel.dart';
import '../about/AboutOperitScreen.dart';
import '../data/AnnualReportPanel.dart';
import '../data/DataSettingsPanel.dart';
import '../data/UsageStatisticsDetailScreen.dart';
import '../extra/GitHubAccountSettingsPanel.dart';
import '../extra/TagMarketSettingsPanel.dart';
import '../global_behavior/GlobalBehaviorSettingsPanel.dart';
import '../model/ModelSettingsPanel.dart';
import '../local_models/LocalModelSettingsPanel.dart';
import '../models/SettingsModels.dart';
import '../profile/UserProfileSettingsPanel.dart';
import '../tools/ToolPermissionSettingsPanel.dart';
import '../tools/ToolSettingsPanel.dart';
import '../workspace/WorkspaceSettingsPanel.dart';
import '../system/BackgroundTriggersSettingsPanel.dart';
import '../system/SelfImprovementSettingsPanel.dart';
import '../system/LoopGuardSettingsPanel.dart';
import '../system/ShowerControlSettingsPanel.dart';
import '../system/SteeringQueueSettingsPanel.dart';
import '../system/ChatAgentBehaviorSettingsPanel.dart';
import '../system/AgentSettingsAccessSettingsPanel.dart';
import '../system/CodingSuiteSettingsPanel.dart';
import '../system/ChatSyncSettingsPanel.dart';
import '../system/GoalModeSettingsPanel.dart';
import '../system/ChatHistorySettingsPanel.dart';
import '../system/SystemSettingsPanels.dart';

class SettingsDetailView extends StatelessWidget {
  const SettingsDetailView({
    super.key,
    required this.category,
    required this.onOpenProfile,
    this.showHeader = true,
    this.onProfileChanged,
  });

  final SettingsCategory category;
  final VoidCallback onOpenProfile;
  final bool showHeader;
  final VoidCallback? onProfileChanged;

  /// Shares matching panel blurs within this page, including during transitions.
  @override
  Widget build(BuildContext context) {
    return ThemeGlassSurfaceGroup(
      child: switch (category) {
        SettingsCategory.profile => UserProfileSettingsPanel(
          onProfileChanged: onProfileChanged,
        ),
        SettingsCategory.model => const ModelSettingsPanel(),
        SettingsCategory.localModels => const LocalModelSettingsPanel(),
        SettingsCategory.usage => const UsageStatisticsDetailScreen(),
        SettingsCategory.annualReport => const AnnualReportPanel(),
        SettingsCategory.tagMarket => const TagMarketSettingsPanel(),
        SettingsCategory.githubAccount => const GitHubAccountSettingsPanel(),
        SettingsCategory.tools => const ToolSettingsPanel(),
        SettingsCategory.toolPermissions => const ToolPermissionSettingsPanel(),
        SettingsCategory.workspace => const WorkspaceSettingsPanel(),
        SettingsCategory.globalBehavior => const GlobalBehaviorSettingsPanel(),
        SettingsCategory.appearance => const AppearanceSettingsPanel(),
        SettingsCategory.data => const DataSettingsPanel(),
        SettingsCategory.accessLinks => AccessLinksSettingsPanel(
          onOpenProfile: onOpenProfile,
        ),
        SettingsCategory.browser => const BrowserSettingsPanel(),
        SettingsCategory.notifications => const NotificationsSettingsPanel(),
        SettingsCategory.accessibility => const AccessibilitySettingsPanel(),
        SettingsCategory.floating => const FloatingSettingsPanel(),
        SettingsCategory.scheduler => const SchedulerSettingsPanel(),
        SettingsCategory.backgroundTriggers =>
          const BackgroundTriggersSettingsPanel(),
        SettingsCategory.selfImprovement =>
          const SelfImprovementSettingsPanel(),
        SettingsCategory.loopGuard => const LoopGuardSettingsPanel(),
        SettingsCategory.showerControl =>
          const ShowerControlSettingsPanel(),
        SettingsCategory.steeringQueue =>
          const SteeringQueueSettingsPanel(),
        SettingsCategory.chatAgentBehavior =>
          const ChatAgentBehaviorSettingsPanel(),
        SettingsCategory.codingSuite => const CodingSuiteSettingsPanel(),
        SettingsCategory.agentSettingsAccess =>
          const AgentSettingsAccessSettingsPanel(),
        SettingsCategory.chatSync => const ChatSyncSettingsPanel(),
        SettingsCategory.goalMode => const GoalModeSettingsPanel(),
        SettingsCategory.device => const DeviceSettingsPanel(),
        SettingsCategory.prompt => const PromptSettingsPanel(),
        SettingsCategory.chatHistory => const ChatHistorySettingsPanel(),
        SettingsCategory.about => const AboutOperitScreen(),
      },
    );
  }
}
