import 'package:operit2/l10n/AppLocalization.dart';
// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:operit_ui/operit_ui.dart' show OperitFontWeight;

import '../../../../core/proxy/generated/CoreProxyModels.g.dart' as core_proxy;
import '../market/MarketEntryTranslator.dart';
import '../model/ExtensionCatalogController.dart';
import 'ExtensionAvatar.dart';
import 'ExtensionNavigation.dart';
import 'StoreCards.dart';
import 'StoreVisuals.dart';

/// Shared official extension row for the market shelf and complete local list.
class StoreOfficialExtensionRow extends StatelessWidget {
  const StoreOfficialExtensionRow({
    super.key,
    required this.candidate,
    required this.controller,
  });

  final core_proxy.ExtensionCatalogCandidate candidate;
  final ExtensionCatalogController controller;

  Future<void> _install(BuildContext context) async {
    try {
      await controller.installCandidate(
        candidate,
        candidate.requiredScope ?? defaultExtensionInstallScope,
      );
    } catch (error, stackTrace) {
      debugPrint('Failed to install official extension: $error\n$stackTrace');
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('$error'), behavior: SnackBarBehavior.floating),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final kind = StoreKind.of(candidate.kind);
    final installed =
        controller.findCandidate(candidate.kind, candidate.id) == null &&
        controller.findEntry(candidate.kind, candidate.id) != null;
    void open() => openExtensionDetail(kind: candidate.kind, id: candidate.id);
    return StoreAppRow(
      icon: ExtensionAvatar(
        seed: '${candidate.kind}:${candidate.id}',
        label: candidate.displayName,
        kind: kind,
        size: StoreDensity.metrics.avatarSize,
      ),
      title: candidate.displayName,
      titleWidget: TranslatedMarketText(
        clients: controller.clients,
        original: candidate.displayName,
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
        style: Theme.of(context).textTheme.titleSmall?.copyWith(
          fontWeight: OperitFontWeight.bold,
          height: 1.15,
        ),
      ),
      subtitleWidget: Row(
        children: <Widget>[
          Text(
            kind.label,
            maxLines: 1,
            style: Theme.of(context).textTheme.bodySmall?.copyWith(
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ),
          if (candidate.description.trim().isNotEmpty) ...<Widget>[
            Text(
              ' · ',
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
            Expanded(
              child: TranslatedMarketText(
                clients: controller.clients,
                original: candidate.description.trim(),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
            ),
          ],
        ],
      ),
      action: StoreGetButton(
        label: context.l10n.uiStoreCardsLabel,
        busy: controller.isBusy(
          ExtensionCatalogController.candidateKey(candidate),
        ),
        compact: true,
        done: installed,
        onPressed: installed ? open : () => _install(context),
      ),
      onTap: open,
    );
  }
}
