// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:operit_ui/operit_ui.dart';

import '../../../../l10n/generated/app_localizations.dart';
import '../../../theme/OperitGlassSurface.dart';
import '../models/SettingsModels.dart';

class SettingsCategoryList extends StatefulWidget {
  const SettingsCategoryList({
    super.key,
    required this.selectedCategory,
    required this.onCategorySelected,
  });

  final SettingsCategory? selectedCategory;
  final ValueChanged<SettingsCategory> onCategorySelected;

  @override
  State<SettingsCategoryList> createState() => _SettingsCategoryListState();
}

class _SettingsCategoryListState extends State<SettingsCategoryList> {
  final TextEditingController _searchController = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _clearSearch() {
    _searchController.clear();
    setState(() {
      _query = '';
    });
  }

  /// Shares one control blur across the non-overlapping category tiles.
  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final theme = Theme.of(context);
    final searching = _query.trim().isNotEmpty;
    return ThemeGlassSurfaceGroup(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(10, 10, 10, 16),
        children: <Widget>[
          _buildSearchField(context),
          const SizedBox(height: 4),
          if (!searching) ..._buildGroupedList(context, l10n, theme),
          if (searching) ..._buildSearchResults(context, l10n, theme),
        ],
      ),
    );
  }

  Widget _buildSearchField(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: TextField(
        key: const ValueKey<String>('settings-search-field'),
        controller: _searchController,
        onChanged: (value) {
          setState(() {
            _query = value;
          });
        },
        decoration: InputDecoration(
          hintText: 'Search settings',
          prefixIcon: const Icon(Icons.search_rounded),
          suffixIcon: _query.isEmpty
              ? null
              : IconButton(
                  key: const ValueKey<String>('settings-search-clear'),
                  icon: const Icon(Icons.clear_rounded),
                  tooltip: 'Clear search',
                  onPressed: _clearSearch,
                ),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(12),
            borderSide: BorderSide(
              color: colorScheme.outlineVariant.withValues(alpha: 0.18),
            ),
          ),
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 12,
            vertical: 10,
          ),
        ),
      ),
    );
  }

  List<Widget> _buildGroupedList(
    BuildContext context,
    AppLocalizations l10n,
    ThemeData theme,
  ) {
    final groups = settingsListGroups(l10n);
    return <Widget>[
      for (final (groupIndex, (groupTitle, categories))
          in groups.indexed) ...<Widget>[
        if (groupTitle.isEmpty)
          for (final category in categories)
            SettingsCategoryTile(
              spec: SettingsCategorySpec.of(category, l10n),
              selected: widget.selectedCategory == category,
              onTap: () => widget.onCategorySelected(category),
              prominent: true,
            )
        else ...<Widget>[
          Padding(
            padding: EdgeInsets.fromLTRB(8, groupIndex == 1 ? 2 : 12, 8, 6),
            child: Text(
              groupTitle,
              style: theme.textTheme.labelSmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.6,
              ),
            ),
          ),
          for (final category in categories)
            SettingsCategoryTile(
              spec: SettingsCategorySpec.of(category, l10n),
              selected: widget.selectedCategory == category,
              onTap: () => widget.onCategorySelected(category),
            ),
        ],
      ],
    ];
  }

  List<Widget> _buildSearchResults(
    BuildContext context,
    AppLocalizations l10n,
    ThemeData theme,
  ) {
    final matches = searchSettingsCategories(_query, l10n);
    if (matches.isEmpty) {
      return <Widget>[
        Padding(
          key: const ValueKey<String>('settings-search-no-results'),
          padding: const EdgeInsets.symmetric(vertical: 32, horizontal: 16),
          child: Column(
            children: <Widget>[
              Icon(
                Icons.search_off_rounded,
                size: 32,
                color: theme.colorScheme.onSurfaceVariant,
              ),
              const SizedBox(height: 8),
              Text(
                'No matching settings',
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onSurfaceVariant,
                ),
              ),
            ],
          ),
        ),
      ];
    }
    // Grouped by section, in display order; a section header is shown only
    // when the section changes.
    final widgets = <Widget>[];
    var lastGroup = Object();
    // Categories whose own tile is in the results. Their control rows
    // sit under that tile, so repeating the category title as every
    // control subtitle only duplicates the tile text.
    final titledCategories = <SettingsCategory>{
      for (final match in matches)
        if (match.controlTitle == null) match.category,
    };
    for (final match in matches) {
      if (match.groupTitle.isNotEmpty && match.groupTitle != lastGroup) {
        widgets.add(
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 12, 8, 6),
            child: Text(
              match.groupTitle,
              style: theme.textTheme.labelSmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
                fontWeight: FontWeight.w800,
                letterSpacing: 0.6,
              ),
            ),
          ),
        );
        lastGroup = match.groupTitle;
      }
      if (match.controlTitle != null) {
        final categorySpec = SettingsCategorySpec.of(match.category, l10n);
        widgets.add(
          Padding(
            padding: const EdgeInsets.only(left: 16, bottom: 6),
            child: ListTile(
              dense: true,
              leading: const Icon(Icons.tune_outlined, size: 18),
              title: Text(match.controlTitle!),
              subtitle: titledCategories.contains(match.category)
                  ? null
                  : Text(categorySpec.title),
              onTap: () => widget.onCategorySelected(match.category),
            ),
          ),
        );
      } else {
        widgets.add(
          SettingsCategoryTile(
            spec: SettingsCategorySpec.of(match.category, l10n),
            selected: widget.selectedCategory == match.category,
            onTap: () => widget.onCategorySelected(match.category),
            prominent: match.category == SettingsCategory.accessLinks,
          ),
        );
      }
    }
    return widgets;
  }
}

class SettingsCategoryTile extends StatelessWidget {
  const SettingsCategoryTile({
    super.key,
    required this.spec,
    required this.selected,
    required this.onTap,
    this.prominent = false,
  });

  final SettingsCategorySpec spec;
  final bool selected;
  final VoidCallback onTap;
  final bool prominent;

  /// Builds a selectable tile for one settings category.
  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final background = selected
        ? colorScheme.secondaryContainer
        : colorScheme.surfaceContainerHighest.withValues(alpha: 0.34);
    final foreground = selected
        ? colorScheme.onSecondaryContainer
        : colorScheme.onSurface;
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: OperitGlassSurface(
        color: background,
        layer: OperitGlassSurfaceLayer.control,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(
          color: selected
              ? colorScheme.secondary.withValues(alpha: 0.24)
              : colorScheme.outlineVariant.withValues(alpha: 0.18),
        ),
        material: true,
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onTap,
          child: Padding(
            padding: EdgeInsets.fromLTRB(
              12,
              prominent ? 13 : 9,
              10,
              prominent ? 13 : 9,
            ),
            child: Row(
              children: <Widget>[
                CircleAvatar(
                  radius: prominent ? 20 : 16,
                  backgroundColor: selected
                      ? colorScheme.secondary.withValues(alpha: 0.16)
                      : colorScheme.surface,
                  child: Icon(
                    spec.icon,
                    size: prominent ? 22 : 18,
                    color: foreground,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        spec.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: foreground,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        spec.subtitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: selected
                              ? foreground
                              : foreground.withValues(alpha: 0.70),
                        ),
                      ),
                    ],
                  ),
                ),
                if (prominent)
                  Icon(
                    Icons.chevron_right_rounded,
                    size: 22,
                    color: foreground,
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
