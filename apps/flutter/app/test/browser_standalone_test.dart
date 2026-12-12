// ignore_for_file: file_names

import 'package:flutter_test/flutter_test.dart';
import 'package:operit2/ui/features/browser/BrowserMinimizeState.dart';
import 'package:operit2/ui/features/browser/BrowserNavigation.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/find/BrowserFindScript.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/tabs/WorkspaceBrowserPrivateSessions.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/userscripts/WorkspaceBrowserContentBlockerSource.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/userscripts/WorkspaceUserscriptMatcher.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/userscripts/WorkspaceUserscriptMetadataParser.dart';
import 'package:operit2/ui/features/chat/components/workspace/browser/userscripts/WorkspaceUserscriptModels.dart';

void main() {
  group('browserFindScript', () {
    test('embeds the query JSON-encoded and highlights matches', () {
      final script = browserFindScript('hello');
      expect(script, contains('"hello"'));
      expect(script, contains('__operit-find'));
      expect(script, contains('scrollIntoView'));
      expect(script, contains('JSON.stringify({count: count'));
    });

    test('escapes quotes in the query instead of breaking the script', () {
      final script = browserFindScript('a"b');
      expect(script, contains(r'"a\"b"'));
      expect(script, isNot(contains('"a"b"')));
    });

    test('returns zero matches for an empty query', () {
      final script = browserFindScript('');
      expect(script, contains('if (!query)'));
      expect(script, contains('JSON.stringify({count: 0, index: -1})'));
    });

    test('skips script, style, and form fields', () {
      final script = browserFindScript('hello');
      expect(script, contains("tag === 'SCRIPT'"));
      expect(script, contains("tag === 'STYLE'"));
      expect(script, contains("tag === 'TEXTAREA'"));
    });
  });

  group('browserFindStepScript', () {
    test('moves the active highlight to the given index', () {
      final script = browserFindStepScript(2);
      expect(script, contains('var index = 2 % marks.length'));
      expect(script, contains('__operit-find-active'));
      expect(script, contains('scrollIntoView'));
    });
  });

  group('browserFindClearScript', () {
    test('unwraps every highlight and returns zero matches', () {
      final script = browserFindClearScript();
      expect(script, contains('__operit-find'));
      expect(script, contains('JSON.stringify({count: 0, index: -1})'));
    });
  });

  group('PendingBrowserUrlHandler', () {
    test('holds one URL until it is taken', () {
      expect(PendingBrowserUrlHandler.hasPendingUrl, isFalse);
      PendingBrowserUrlHandler.requestUrl('https://example.com');
      expect(PendingBrowserUrlHandler.hasPendingUrl, isTrue);
      expect(
        PendingBrowserUrlHandler.takePendingUrl(),
        'https://example.com',
      );
      expect(PendingBrowserUrlHandler.hasPendingUrl, isFalse);
      expect(PendingBrowserUrlHandler.takePendingUrl(), isNull);
    });

    test('a newer request replaces the pending URL', () {
      PendingBrowserUrlHandler.requestUrl('https://first.example');
      PendingBrowserUrlHandler.requestUrl('https://second.example');
      expect(
        PendingBrowserUrlHandler.takePendingUrl(),
        'https://second.example',
      );
    });
  });

  group('BrowserMinimizeState', () {
    test('minimize and restore toggle the bar', () {
      BrowserMinimizeState.restore();
      expect(BrowserMinimizeState.minimized.value, isFalse);
      BrowserMinimizeState.minimize();
      expect(BrowserMinimizeState.minimized.value, isTrue);
      BrowserMinimizeState.restore();
      expect(BrowserMinimizeState.minimized.value, isFalse);
    });
  });

  group('buildContentBlockerSource', () {
    test('carries userscript metadata the runtime understands', () {
      final source = buildContentBlockerSource();
      expect(source, contains('// ==UserScript=='));
      expect(source, contains('// @name Content Blocker'));
      expect(source, contains('// @namespace operit'));
      expect(source, contains('// @match *://*/*'));
      expect(source, contains('// @run-at document-start'));
      expect(source, contains('// @grant none'));
      expect(source, contains('// ==/UserScript=='));
    });

    test('embeds every default blocklist host JSON-encoded', () {
      final source = buildContentBlockerSource();
      for (final host in defaultContentBlocklist) {
        expect(source, contains('"$host"'));
      }
      expect(defaultContentBlocklist, isNotEmpty);
    });

    test('intercepts fetch, XHR, and sendBeacon and scrubs elements', () {
      final source = buildContentBlockerSource();
      expect(source, contains('window.fetch = function'));
      expect(source, contains('XMLHttpRequest.prototype.open'));
      expect(source, contains('XMLHttpRequest.prototype.send'));
      expect(source, contains('navigator.sendBeacon = function'));
      expect(source, contains('MutationObserver'));
      expect(source, contains('__operitContentBlockerInstalled'));
    });

    test('uses a custom list when one is supplied', () {
      final source = buildContentBlockerSource(<String>['ads.example']);
      expect(source, contains('"ads.example"'));
      expect(source, isNot(contains('"doubleclick.net"')));
    });
  });

  group('content blocker metadata', () {
    test('parses to the reserved id and matches every web page', () {
      final source = buildContentBlockerSource();
      final metadata = parseWorkspaceUserscriptMetadata(source);
      expect(metadata.name, 'Content Blocker');
      expect(metadata.namespace, 'operit');
      expect(metadata.matches, contains('*://*/*'));
      expect(metadata.runAt, WorkspaceUserscriptRunAt.documentStart);
      expect(
        '${metadata.namespace}:${metadata.name}',
        contentBlockerScriptId,
      );
      expect(
        WorkspaceUserscriptMatcher.matches(metadata, 'https://example.com'),
        isTrue,
      );
      expect(
        WorkspaceUserscriptMatcher.matches(metadata, 'about:blank'),
        isFalse,
      );
    });
  });

  group('WorkspaceBrowserPrivateSessions', () {
    test('mark, check, and unmark round trip per session', () {
      const first = 'private-session-1';
      const second = 'private-session-2';
      WorkspaceBrowserPrivateSessions.unmark(first);
      WorkspaceBrowserPrivateSessions.unmark(second);
      expect(WorkspaceBrowserPrivateSessions.isPrivate(first), isFalse);
      WorkspaceBrowserPrivateSessions.markPrivate(first);
      expect(WorkspaceBrowserPrivateSessions.isPrivate(first), isTrue);
      expect(WorkspaceBrowserPrivateSessions.isPrivate(second), isFalse);
      WorkspaceBrowserPrivateSessions.unmark(first);
      expect(WorkspaceBrowserPrivateSessions.isPrivate(first), isFalse);
      WorkspaceBrowserPrivateSessions.unmark('never-marked');
    });
  });
}
