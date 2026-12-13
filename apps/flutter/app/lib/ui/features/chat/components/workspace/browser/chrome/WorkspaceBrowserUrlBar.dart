// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:operit_ui/operit_ui.dart' show OperitFontWeight;

import 'package:operit2/l10n/AppLocalization.dart';
import '../tabs/WorkspaceBrowserTabModels.dart';

/// One address bar suggestion from history or bookmarks.
class WorkspaceBrowserAddressSuggestion {
  const WorkspaceBrowserAddressSuggestion({
    required this.title,
    required this.url,
    required this.isBookmark,
  });

  final String title;
  final String url;
  final bool isBookmark;
}

/// The top browser chrome: home, the address pill, and reload or stop.
///
/// The bar is opaque and painted from the app color scheme, never a
/// translucent glass layer over the page, so a white web page cannot wash
/// it out and the AMOLED Red theme stays pure black with red accents.
/// Back, forward, new tab, tabs, and menu live in the bottom toolbar, the
/// same split Operit 1 used, so the address pill keeps the full width and
/// the URL is not squeezed into a truncated field.
class WorkspaceBrowserUrlBar extends StatefulWidget {
  const WorkspaceBrowserUrlBar({
    super.key,
    required this.tab,
    required this.isBookmarked,
    required this.onSubmitted,
    required this.onToggleBookmark,
    required this.onRefreshOrStop,
    this.onHome,
    this.onCopyUrl,
    this.suggestions = const <WorkspaceBrowserAddressSuggestion>[],
    this.onSuggestionSelected,
  });

  final WorkspaceBrowserTabState tab;
  final bool isBookmarked;
  final ValueChanged<String> onSubmitted;
  final VoidCallback onToggleBookmark;
  final VoidCallback onRefreshOrStop;
  final VoidCallback? onHome;
  final VoidCallback? onCopyUrl;
  final List<WorkspaceBrowserAddressSuggestion> suggestions;
  final ValueChanged<String>? onSuggestionSelected;

  @override
  State<WorkspaceBrowserUrlBar> createState() => _WorkspaceBrowserUrlBarState();
}

class _WorkspaceBrowserUrlBarState extends State<WorkspaceBrowserUrlBar> {
  final FocusNode _focusNode = FocusNode();
  bool _isEditing = false;
  String _query = '';

  @override
  void initState() {
    super.initState();
    _focusNode.addListener(_onFocusChanged);
  }

  @override
  void dispose() {
    _focusNode.removeListener(_onFocusChanged);
    _focusNode.dispose();
    super.dispose();
  }

  void _onFocusChanged() {
    if (!_focusNode.hasFocus && _isEditing && mounted) {
      // Leaving the field without submitting restores the page URL, like
      // a real browser, instead of leaving half-typed text in the bar.
      widget.tab.addressController.text = widget.tab.url;
      setState(() {
        _isEditing = false;
        _query = '';
      });
    }
  }

  void _startEditing() {
    setState(() {
      _isEditing = true;
      _query = '';
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      _focusNode.requestFocus();
      final controller = widget.tab.addressController.controller;
      controller.selection = TextSelection(
        baseOffset: 0,
        extentOffset: controller.text.length,
      );
    });
  }

  void _submit() {
    final text = widget.tab.addressController.text;
    setState(() {
      _isEditing = false;
      _query = '';
    });
    _focusNode.unfocus();
    widget.onSubmitted(text);
  }

  void _pickSuggestion(WorkspaceBrowserAddressSuggestion suggestion) {
    setState(() {
      _isEditing = false;
      _query = '';
    });
    _focusNode.unfocus();
    if (widget.onSuggestionSelected != null) {
      widget.onSuggestionSelected!(suggestion.url);
    } else {
      widget.onSubmitted(suggestion.url);
    }
  }

  List<WorkspaceBrowserAddressSuggestion> get _visibleSuggestions {
    if (!_isEditing) {
      return const <WorkspaceBrowserAddressSuggestion>[];
    }
    final query = _query.trim().toLowerCase();
    final matches = widget.suggestions.where((suggestion) {
      if (query.isEmpty) {
        return true;
      }
      return suggestion.title.toLowerCase().contains(query) ||
          suggestion.url.toLowerCase().contains(query);
    });
    return matches.take(6).toList(growable: false);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final l10n = context.l10n;
    final tab = widget.tab;
    final suggestions = _visibleSuggestions;
    return Material(
      color: colorScheme.surface,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          SafeArea(
            top: false,
            bottom: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(4, 6, 4, 6),
              child: Row(
                children: <Widget>[
                  if (widget.onHome != null && !_isEditing)
                    _ChromeIconButton(
                      tooltip: l10n.home,
                      icon: Icons.home_outlined,
                      onPressed: widget.onHome,
                    ),
                  Expanded(child: _buildAddressPill(context, l10n)),
                  if (!_isEditing)
                    _ChromeIconButton(
                      tooltip: tab.isLoading ? l10n.stop : l10n.refresh,
                      icon: tab.isLoading ? Icons.close : Icons.refresh,
                      onPressed: widget.onRefreshOrStop,
                    ),
                ],
              ),
            ),
          ),
          if (suggestions.isNotEmpty)
            ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 288),
              child: ListView.builder(
                shrinkWrap: true,
                padding: EdgeInsets.zero,
                itemCount: suggestions.length,
                itemBuilder: (context, index) {
                  final suggestion = suggestions[index];
                  return ListTile(
                    dense: true,
                    leading: Icon(
                      suggestion.isBookmark ? Icons.star : Icons.history,
                      size: 18,
                      color: suggestion.isBookmark
                          ? colorScheme.primary
                          : colorScheme.onSurfaceVariant,
                    ),
                    title: Text(
                      suggestion.title.trim().isEmpty
                          ? suggestion.url
                          : suggestion.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyMedium,
                    ),
                    subtitle: Text(
                      suggestion.url,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: colorScheme.onSurfaceVariant,
                      ),
                    ),
                    onTap: () => _pickSuggestion(suggestion),
                  );
                },
              ),
            ),
          // Determinate load progress on the bottom edge of the bar, full
          // width, in the theme accent. It is always in the tree at a
          // fixed height so the page does not jump when loading starts.
          SizedBox(
            height: 2.5,
            child: tab.isLoading
                ? LinearProgressIndicator(
                    value: tab.progress > 0 && tab.progress < 100
                        ? tab.progress / 100
                        : null,
                    backgroundColor: colorScheme.surfaceContainerHighest,
                    valueColor: AlwaysStoppedAnimation<Color>(
                      colorScheme.primary,
                    ),
                  )
                : ColoredBox(color: colorScheme.outlineVariant),
          ),
        ],
      ),
    );
  }

  Widget _buildAddressPill(BuildContext context, AppLocalizations l10n) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final tab = widget.tab;
    final isSecure = tab.url.startsWith('https://');
    final title = tab.title.trim();
    final showTitle = title.isNotEmpty && title != tab.url && !tab.isBlankPage;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: colorScheme.surfaceContainerHigh,
        borderRadius: BorderRadius.circular(24),
        border: Border.all(
          color: _isEditing ? colorScheme.primary : colorScheme.outlineVariant,
          width: _isEditing ? 1.6 : 1,
        ),
      ),
      child: _isEditing
          ? Row(
              children: <Widget>[
                const SizedBox(width: 12),
                Icon(
                  isSecure ? Icons.lock : Icons.language,
                  size: 17,
                  color: colorScheme.onSurfaceVariant,
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: tab.addressController.controller,
                    focusNode: _focusNode,
                    minLines: 1,
                    maxLines: 1,
                    keyboardType: TextInputType.url,
                    textInputAction: TextInputAction.go,
                    autocorrect: false,
                    enableSuggestions: false,
                    onChanged: (value) => setState(() => _query = value),
                    onSubmitted: (_) => _submit(),
                    decoration: InputDecoration(
                      isDense: true,
                      border: InputBorder.none,
                      hintText: l10n.browserSearchOrTypeUrl,
                      contentPadding: const EdgeInsets.symmetric(vertical: 13),
                    ),
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: colorScheme.onSurface,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: l10n.browserClearAddress,
                  onPressed: () {
                    tab.addressController.controller.clear();
                    setState(() => _query = '');
                    _focusNode.requestFocus();
                  },
                  icon: const Icon(Icons.close, size: 18),
                  visualDensity: VisualDensity.compact,
                  constraints: const BoxConstraints.tightFor(
                    width: 34,
                    height: 34,
                  ),
                  padding: EdgeInsets.zero,
                ),
                Padding(
                  padding: const EdgeInsets.only(right: 4),
                  child: IconButton.filled(
                    tooltip: l10n.browserGo,
                    onPressed: _submit,
                    icon: const Icon(Icons.arrow_forward, size: 18),
                    visualDensity: VisualDensity.compact,
                    constraints: const BoxConstraints.tightFor(
                      width: 34,
                      height: 34,
                    ),
                    padding: EdgeInsets.zero,
                  ),
                ),
              ],
            )
          : InkWell(
              borderRadius: BorderRadius.circular(24),
              onTap: _startEditing,
              onLongPress: widget.onCopyUrl,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 5, 2, 5),
                child: Row(
                  children: <Widget>[
                    WorkspaceBrowserFavicon(tab: tab, size: 20),
                    const SizedBox(width: 8),
                    Tooltip(
                      message: isSecure
                          ? l10n.browserSecureConnection
                          : l10n.browserNotSecure,
                      child: Icon(
                        tab.isBlankPage
                            ? Icons.search
                            : isSecure
                            ? Icons.lock
                            : Icons.lock_open_outlined,
                        size: 15,
                        color: isSecure
                            ? colorScheme.onSurfaceVariant
                            : colorScheme.error,
                      ),
                    ),
                    const SizedBox(width: 7),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: <Widget>[
                          Text(
                            tab.isBlankPage
                                ? l10n.browserSearchOrTypeUrl
                                : showTitle
                                ? title
                                : tab.url,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              color: tab.isBlankPage
                                  ? colorScheme.onSurfaceVariant
                                  : colorScheme.onSurface,
                              fontWeight: OperitFontWeight.bold,
                              height: 1.15,
                            ),
                          ),
                          if (!tab.isBlankPage)
                            Text(
                              tab.isPrivate
                                  ? '${l10n.browserPrivateTab} · ${tab.url}'
                                  : tab.url,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: colorScheme.onSurfaceVariant,
                                height: 1.15,
                              ),
                            ),
                        ],
                      ),
                    ),
                    // Private tabs save no bookmarks, so the star is
                    // hidden instead of offering a toggle that does
                    // nothing.
                    if (!tab.isPrivate && !tab.isBlankPage)
                      IconButton(
                        tooltip: widget.isBookmarked
                            ? l10n.removeBookmark
                            : l10n.addBookmark,
                        onPressed: widget.onToggleBookmark,
                        icon: Icon(
                          widget.isBookmarked ? Icons.star : Icons.star_border,
                          size: 20,
                        ),
                        color: widget.isBookmarked
                            ? colorScheme.primary
                            : colorScheme.onSurfaceVariant,
                        visualDensity: VisualDensity.compact,
                        constraints: const BoxConstraints.tightFor(
                          width: 36,
                          height: 36,
                        ),
                        padding: EdgeInsets.zero,
                      ),
                  ],
                ),
              ),
            ),
    );
  }
}

/// The site favicon with a themed initial fallback. Private tabs show a
/// private marker instead of fetching anything.
class WorkspaceBrowserFavicon extends StatelessWidget {
  const WorkspaceBrowserFavicon({super.key, required this.tab, this.size = 20});

  final WorkspaceBrowserTabState tab;
  final double size;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    if (tab.isPrivate) {
      return Icon(
        Icons.visibility_off_outlined,
        size: size,
        color: colorScheme.primary,
      );
    }
    final faviconUrl = tab.faviconUrl;
    final fallback = Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: colorScheme.primaryContainer,
        borderRadius: BorderRadius.circular(size * 0.28),
      ),
      child: Text(
        tab.isBlankPage ? '' : tab.siteInitial,
        style: TextStyle(
          color: colorScheme.onPrimaryContainer,
          fontSize: size * 0.58,
          fontWeight: OperitFontWeight.bold,
          height: 1,
        ),
      ),
    );
    if (faviconUrl == null) {
      return tab.isBlankPage
          ? Icon(Icons.public, size: size, color: colorScheme.onSurfaceVariant)
          : fallback;
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(size * 0.22),
      child: Image.network(
        faviconUrl,
        width: size,
        height: size,
        fit: BoxFit.contain,
        errorBuilder: (context, error, stackTrace) => fallback,
        loadingBuilder: (context, child, progress) =>
            progress == null ? child : fallback,
      ),
    );
  }
}

class _ChromeIconButton extends StatelessWidget {
  const _ChromeIconButton({
    required this.tooltip,
    required this.icon,
    required this.onPressed,
  });

  final String tooltip;
  final IconData icon;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: tooltip,
      onPressed: onPressed,
      icon: Icon(icon, size: 22),
      visualDensity: VisualDensity.compact,
      constraints: const BoxConstraints.tightFor(width: 42, height: 42),
      padding: EdgeInsets.zero,
    );
  }
}
