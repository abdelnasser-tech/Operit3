// ignore_for_file: file_names

import 'WorkspaceBrowserContentBlockerSource.dart';
import 'WorkspaceUserscriptStore.dart';

/// Installs the built-in content blocker script when it is missing.
/// Returns true when a new script was installed. An existing script is
/// never overwritten, so a user-edited blocklist is preserved.
bool ensureContentBlockerInstalled(WorkspaceUserscriptStore store) {
  if (store.items.any((item) => item.id == contentBlockerScriptId)) {
    return false;
  }
  store.installFromSource(buildContentBlockerSource());
  return true;
}

/// Reports whether the built-in content blocker is currently enabled.
/// A deleted blocker counts as disabled.
bool isContentBlockerEnabled(WorkspaceUserscriptStore store) {
  for (final item in store.items) {
    if (item.id == contentBlockerScriptId) {
      return item.enabled;
    }
  }
  return false;
}

/// Enables or disables the built-in content blocker. A deleted blocker
/// is reinstalled first, so the toggle always has something to flip.
void setContentBlockerEnabled(WorkspaceUserscriptStore store, bool enabled) {
  if (!store.items.any((item) => item.id == contentBlockerScriptId)) {
    store.installFromSource(buildContentBlockerSource());
  }
  store.setEnabled(contentBlockerScriptId, enabled);
}
