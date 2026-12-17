// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'package:operit2/l10n/AppLocalization.dart';
import '../external_http/ExternalHttpChatSettingsPanel.dart';
import 'McpRelaySettingsPanel.dart';
import '../runtime/RuntimeSettingsPanel.dart';

class AccessLinksSettingsPanel extends StatelessWidget {
  const AccessLinksSettingsPanel({super.key, required this.onOpenProfile});

  final VoidCallback onOpenProfile;

  /// Builds the combined device-space and browser-access settings page.
  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
      children: <Widget>[
        RuntimeSettingsPanel(embedded: true, onOpenProfile: onOpenProfile),
        const SizedBox(height: 2),
        _buildWebEntry(context),
        const Divider(),
        const ExternalHttpChatSettingsPanel(),
        const Divider(),
        const McpRelaySettingsPanel(),
      ],
    );
  }

  /// Opens the online web app without starting a local Web Access server and without carrying a token.
  Widget _buildWebEntry(BuildContext context) {
    final l10n = context.l10n;
    return ListTile(
      leading: const Icon(Icons.open_in_browser_outlined),
      title: const Text('web.operit.app'),
      subtitle: Text(l10n.openInBrowser),
      onTap: () async {
        final uri = Uri.https('web.operit.app', '/');
        try {
          if (await launchUrl(uri, mode: LaunchMode.externalApplication)) {
            return;
          }
        } catch (_) {
          // Keeps a copyable web address when no browser is available; does not start a local replacement service.
        }
        if (!context.mounted) return;
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: SelectableText(uri.toString())));
      },
    );
  }
}
