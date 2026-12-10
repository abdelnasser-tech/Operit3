// ignore_for_file: file_names

/// Tracks which browser session ids are private tabs. The view store
/// registers a session here when it opens a private tab and removes it
/// when the tab closes. The host-side browser owner consults this set
/// before writing history, because the private flag cannot travel
/// through the Core session command without a Rust schema change.
/// Kept in its own file with no imports so tests can use it without
/// pulling in generated proxy code.
class WorkspaceBrowserPrivateSessions {
  WorkspaceBrowserPrivateSessions._();

  static final Set<String> _ids = <String>{};

  static bool isPrivate(String sessionId) => _ids.contains(sessionId);

  static void markPrivate(String sessionId) => _ids.add(sessionId);

  static void unmark(String sessionId) => _ids.remove(sessionId);
}
