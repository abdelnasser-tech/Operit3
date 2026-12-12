// ignore_for_file: file_names

import 'package:flutter/material.dart';

import '../../../../../../../l10n/generated/app_localizations.dart';
import '../bookmarks/WorkspaceBrowserBookmarkStore.dart';
import '../history/WorkspaceBrowserHistoryStore.dart';
import '../tabs/WorkspaceBrowserTabModels.dart';
import 'WorkspaceBrowserUrlBar.dart';

/// The new tab start page shown over a blank tab instead of a white
/// about:blank page: a search field, bookmarks, and recent pages, all
/// painted from the app theme. Private tabs show the private notice and
/// no history or bookmarks.
class WorkspaceBrowserStartPage extends StatefulWidget {
  const WorkspaceBrowserStartPage({
    super.key,
    required this.tab,
    required this.bookmarks,
    required this.history,
    required this.onOpen,
  });

  final WorkspaceBrowserTabState tab;
  final List<WorkspaceBrowserBookmarkItem> bookmarks;
  final List<WorkspaceBrowserHistoryItem> history;
  final ValueChanged<String> onOpen;

  @override
  State<WorkspaceBrowserStartPage> createState() =>
      _WorkspaceBrowserStartPageState();
}

class _WorkspaceBrowserStartPageState extends State<WorkspaceBrowserStartPage> {
  final TextEditingController _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _submit() {
    final text = _controller.text.trim();
    if (text.isEmpty) {
      return;
    }
    widget.onOpen(text);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final l10n = AppLocalizations.of(context)!;
    final isPrivate = widget.tab.isPrivate;
    final recent = widget.history
        .where((item) => item.url.trim() != 'about:blank')
        .take(8)
        .toList(growable: false);
    return ColoredBox(
      color: colorScheme.surface,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 36, 20, 24),
        children: <Widget>[
          Icon(
            isPrivate ? Icons.visibility_off_outlined : Icons.public,
            size: 44,
            color: colorScheme.primary,
          ),
          const SizedBox(height: 12),
          Text(
            isPrivate ? l10n.browserPrivateTab : l10n.browser,
            textAlign: TextAlign.center,
            style: theme.textTheme.headlineSmall?.copyWith(
              color: colorScheme.onSurface,
              fontWeight: FontWeight.w700,
            ),
          ),
          if (isPrivate) ...<Widget>[
            const SizedBox(height: 8),
            Text(
              l10n.browserPrivateTabDescription,
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: colorScheme.onSurfaceVariant,
              ),
            ),
          ],
          const SizedBox(height: 24),
          TextField(
            controller: _controller,
            keyboardType: TextInputType.url,
            textInputAction: TextInputAction.go,
            autocorrect: false,
            enableSuggestions: false,
            onSubmitted: (_) => _submit(),
            decoration: InputDecoration(
              hintText: l10n.browserSearchOrTypeUrl,
              prefixIcon: const Icon(Icons.search),
              suffixIcon: IconButton(
                tooltip: l10n.browserGo,
                onPressed: _submit,
                icon: const Icon(Icons.arrow_forward),
              ),
              filled: true,
              fillColor: colorScheme.surfaceContainerHigh,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(28),
                borderSide: BorderSide(color: colorScheme.outlineVariant),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(28),
                borderSide: BorderSide(color: colorScheme.outlineVariant),
              ),
              focusedBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(28),
                borderSide: BorderSide(color: colorScheme.primary, width: 1.6),
              ),
            ),
          ),
          if (!isPrivate && widget.bookmarks.isNotEmpty) ...<Widget>[
            const SizedBox(height: 28),
            _SectionTitle(title: l10n.bookmarks),
            for (final bookmark in widget.bookmarks.take(8))
              _StartPageRow(
                icon: Icons.star,
                iconColor: colorScheme.primary,
                title: bookmark.title,
                url: bookmark.url,
                onTap: () => widget.onOpen(bookmark.url),
              ),
          ],
          if (!isPrivate && recent.isNotEmpty) ...<Widget>[
            const SizedBox(height: 20),
            _SectionTitle(title: l10n.browserRecentPages),
            for (final item in recent)
              _StartPageRow(
                icon: Icons.history,
                iconColor: colorScheme.onSurfaceVariant,
                title: item.title,
                url: item.url,
                onTap: () => widget.onOpen(item.url),
              ),
          ],
        ],
      ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({required this.title});

  final String title;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Text(
        title,
        style: theme.textTheme.titleSmall?.copyWith(
          color: theme.colorScheme.onSurfaceVariant,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _StartPageRow extends StatelessWidget {
  const _StartPageRow({
    required this.icon,
    required this.iconColor,
    required this.title,
    required this.url,
    required this.onTap,
  });

  final IconData icon;
  final Color iconColor;
  final String title;
  final String url;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: Icon(icon, size: 20, color: iconColor),
      title: Text(
        title.trim().isEmpty ? url : title,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: theme.textTheme.bodyMedium,
      ),
      subtitle: Text(
        url,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: theme.textTheme.bodySmall?.copyWith(
          color: theme.colorScheme.onSurfaceVariant,
        ),
      ),
      onTap: onTap,
    );
  }
}

/// The themed page load error surface with retry, shown over the WebView
/// when the main frame fails instead of leaving a blank or half page.
class WorkspaceBrowserErrorPage extends StatelessWidget {
  const WorkspaceBrowserErrorPage({
    super.key,
    required this.tab,
    required this.onRetry,
    required this.onOpenExternal,
    required this.onCopyLink,
    required this.onHome,
  });

  final WorkspaceBrowserTabState tab;
  final VoidCallback onRetry;
  final VoidCallback onOpenExternal;
  final VoidCallback onCopyLink;
  final VoidCallback onHome;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final l10n = AppLocalizations.of(context)!;
    return ColoredBox(
      color: colorScheme.surface,
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(28),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              WorkspaceBrowserFavicon(tab: tab, size: 40),
              const SizedBox(height: 16),
              Icon(
                Icons.cloud_off_outlined,
                size: 40,
                color: colorScheme.error,
              ),
              const SizedBox(height: 12),
              Text(
                l10n.pageLoadFailed,
                textAlign: TextAlign.center,
                style: theme.textTheme.titleLarge?.copyWith(
                  color: colorScheme.onSurface,
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: 8),
              Text(
                tab.url,
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: colorScheme.onSurfaceVariant,
                ),
              ),
              if (tab.errorText != null &&
                  tab.errorText!.trim().isNotEmpty) ...<Widget>[
                const SizedBox(height: 6),
                Text(
                  tab.errorText!,
                  textAlign: TextAlign.center,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: colorScheme.error,
                  ),
                ),
              ],
              const SizedBox(height: 24),
              FilledButton.icon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh),
                label: Text(l10n.retry),
              ),
              const SizedBox(height: 8),
              Wrap(
                alignment: WrapAlignment.center,
                spacing: 8,
                children: <Widget>[
                  OutlinedButton.icon(
                    onPressed: onOpenExternal,
                    icon: const Icon(Icons.open_in_new, size: 18),
                    label: Text(l10n.openExternalApplication),
                  ),
                  OutlinedButton.icon(
                    onPressed: onCopyLink,
                    icon: const Icon(Icons.link, size: 18),
                    label: Text(l10n.browserCopyLink),
                  ),
                  OutlinedButton.icon(
                    onPressed: onHome,
                    icon: const Icon(Icons.home_outlined, size: 18),
                    label: Text(l10n.home),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
