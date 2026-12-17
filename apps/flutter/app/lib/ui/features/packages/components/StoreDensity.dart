// ignore_for_file: file_names

import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/bridge/ProxyCoreRuntimeBridge.dart';
import '../../../../core/proxy/generated/CoreProxyClients.g.dart';

/// How tightly Market and Extensions lists pack their rows.
///
/// One choice drives both surfaces so density never differs between the
/// Market tabs and the installed Extensions list. Comfortable is the
/// default: tighter than the old fixed 88dp market row, with room for a
/// two-line title.
enum StoreListDensity {
  compact('Compact'),
  comfortable('Comfortable'),
  spacious('Spacious');

  const StoreListDensity(this.label);

  final String label;

  static StoreListDensity fromName(String? name) => switch (name) {
    'compact' => StoreListDensity.compact,
    'spacious' => StoreListDensity.spacious,
    _ => StoreListDensity.comfortable,
  };
}

/// Spacing scale for one [StoreListDensity]. Every Market and Extensions
/// list surface reads its padding, gaps and row extent from here instead
/// of carrying its own numbers.
class StoreDensityMetrics {
  const StoreDensityMetrics({
    required this.rowExtent,
    required this.rowPadding,
    required this.avatarSize,
    required this.iconGap,
    required this.actionGap,
    required this.chipHeight,
    required this.chipPaddingH,
    required this.filterBarPaddingV,
    required this.sectionTop,
    required this.sectionHeaderBottom,
    required this.gridMainSpacing,
    required this.gridCrossSpacing,
    required this.cardHeight,
    required this.cardPadding,
    required this.cardAvatarGap,
    required this.bannerPadding,
    required this.shelfPadding,
    required this.extensionAvatarSize,
    required this.extensionRowPadding,
    required this.extensionGridExtent,
    required this.detailGap,
  });

  /// Fixed height of one market row in grids and shelves, before text scale.
  final double rowExtent;
  final EdgeInsets rowPadding;
  final double avatarSize;
  final double iconGap;
  final double actionGap;
  final double chipHeight;
  final double chipPaddingH;
  final double filterBarPaddingV;
  final double sectionTop;
  final double sectionHeaderBottom;
  final double gridMainSpacing;
  final double gridCrossSpacing;
  final double cardHeight;
  final double cardPadding;
  final double cardAvatarGap;
  final EdgeInsets bannerPadding;
  final EdgeInsets shelfPadding;
  final double extensionAvatarSize;
  final EdgeInsets extensionRowPadding;
  final double extensionGridExtent;

  /// Gap between detail header blocks and above the stats strip.
  final double detailGap;

  static const StoreDensityMetrics compact = StoreDensityMetrics(
    rowExtent: 66,
    rowPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 6),
    avatarSize: 40,
    iconGap: 10,
    actionGap: 8,
    chipHeight: 28,
    chipPaddingH: 10,
    filterBarPaddingV: 4,
    sectionTop: 16,
    sectionHeaderBottom: 6,
    gridMainSpacing: 2,
    gridCrossSpacing: 12,
    cardHeight: 204,
    cardPadding: 12,
    cardAvatarGap: 8,
    bannerPadding: EdgeInsets.fromLTRB(16, 14, 16, 12),
    shelfPadding: EdgeInsets.only(top: 2, bottom: 8),
    extensionAvatarSize: 36,
    extensionRowPadding: EdgeInsets.fromLTRB(12, 7, 8, 7),
    extensionGridExtent: 132,
    detailGap: 12,
  );

  static const StoreDensityMetrics comfortable = StoreDensityMetrics(
    rowExtent: 74,
    rowPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 8),
    avatarSize: 44,
    iconGap: 12,
    actionGap: 10,
    chipHeight: 32,
    chipPaddingH: 12,
    filterBarPaddingV: 6,
    sectionTop: 20,
    sectionHeaderBottom: 8,
    gridMainSpacing: 4,
    gridCrossSpacing: 16,
    cardHeight: 216,
    cardPadding: 14,
    cardAvatarGap: 10,
    bannerPadding: EdgeInsets.fromLTRB(18, 16, 18, 14),
    shelfPadding: EdgeInsets.only(top: 4, bottom: 12),
    extensionAvatarSize: 40,
    extensionRowPadding: EdgeInsets.fromLTRB(14, 8, 10, 8),
    extensionGridExtent: 140,
    detailGap: 14,
  );

  static const StoreDensityMetrics spacious = StoreDensityMetrics(
    rowExtent: 86,
    rowPadding: EdgeInsets.symmetric(horizontal: 14, vertical: 10),
    avatarSize: 48,
    iconGap: 14,
    actionGap: 12,
    chipHeight: 36,
    chipPaddingH: 14,
    filterBarPaddingV: 8,
    sectionTop: 24,
    sectionHeaderBottom: 10,
    gridMainSpacing: 6,
    gridCrossSpacing: 20,
    cardHeight: 224,
    cardPadding: 16,
    cardAvatarGap: 12,
    bannerPadding: EdgeInsets.fromLTRB(22, 20, 22, 18),
    shelfPadding: EdgeInsets.only(top: 4, bottom: 12),
    extensionAvatarSize: 44,
    extensionRowPadding: EdgeInsets.fromLTRB(16, 10, 12, 10),
    extensionGridExtent: 152,
    detailGap: 16,
  );

  static StoreDensityMetrics of(StoreListDensity density) => switch (density) {
    StoreListDensity.compact => compact,
    StoreListDensity.comfortable => comfortable,
    StoreListDensity.spacious => spacious,
  };
}

/// Shared, persisted density choice for Market and Extensions lists.
class StoreDensity {
  StoreDensity._();

  static const String _file = 'user_preferences.preferences.json';
  static const String _key = 'store_list_density_v1';

  static final ValueNotifier<StoreListDensity> current =
      ValueNotifier<StoreListDensity>(StoreListDensity.comfortable);

  static bool _loadStarted = false;

  static StoreDensityMetrics get metrics =>
      StoreDensityMetrics.of(current.value);

  /// Loads the saved choice once; the comfortable default shows until then.
  static void ensureLoaded([GeneratedCoreProxyClients? clients]) {
    if (_loadStarted) return;
    _loadStarted = true;
    final resolved =
        clients ??
        const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());
    unawaited(() async {
      try {
        final values = await resolved.preferencesPreferenceStorageManager
            .getPreferences(fileName: _file, keys: const <String>[_key]);
        final saved = values[_key];
        if (saved is String) {
          current.value = StoreListDensity.fromName(saved);
        }
      } catch (error, stackTrace) {
        debugPrint('Failed to load store list density: $error\n$stackTrace');
      }
    }());
  }

  /// Applies the choice everywhere at once, then persists it.
  static void set(
    StoreListDensity density, [
    GeneratedCoreProxyClients? clients,
  ]) {
    current.value = density;
    final resolved =
        clients ??
        const GeneratedCoreProxyClients(ProxyCoreRuntimeBridge());
    unawaited(() async {
      try {
        await resolved.preferencesPreferenceStorageManager.setPreferences(
          fileName: _file,
          values: <String, Object?>{_key: density.name},
        );
      } catch (error, stackTrace) {
        debugPrint('Failed to save store list density: $error\n$stackTrace');
      }
    }());
  }
}

/// Compact, Comfortable, Spacious choice for Market and Extensions lists.
class StoreDensitySelector extends StatelessWidget {
  const StoreDensitySelector({super.key, this.clients});

  final GeneratedCoreProxyClients? clients;

  @override
  Widget build(BuildContext context) {
    StoreDensity.ensureLoaded(clients);
    return ValueListenableBuilder<StoreListDensity>(
      valueListenable: StoreDensity.current,
      builder: (context, density, _) => Wrap(
        spacing: 8,
        runSpacing: 8,
        children: <Widget>[
          for (final option in StoreListDensity.values)
            ChoiceChip(
              label: Text(option.label),
              avatar: Icon(
                switch (option) {
                  StoreListDensity.compact => Icons.density_small_outlined,
                  StoreListDensity.comfortable =>
                    Icons.density_medium_outlined,
                  StoreListDensity.spacious => Icons.density_large_outlined,
                },
                size: 16,
              ),
              selected: option == density,
              showCheckmark: false,
              visualDensity: VisualDensity.compact,
              onSelected: (_) => StoreDensity.set(option, clients),
            ),
        ],
      ),
    );
  }
}
