// ignore_for_file: file_names

import 'dart:convert';

/// The reserved identity of the built-in content blocker userscript.
/// The id is derived from its metadata namespace and name, so it must
/// stay in sync with [buildContentBlockerSource].
const String contentBlockerScriptId = 'operit:Content Blocker';

/// Host suffixes blocked by default: advertising, tracking, and
/// analytics domains. A pattern matches the host itself and every
/// subdomain of it. The list lives in the blocker script source, so
/// editing the script in the userscript sheet edits the list.
const List<String> defaultContentBlocklist = <String>[
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'googletagmanager.com',
  'google-analytics.com',
  'ads.yahoo.com',
  'adnxs.com',
  'amazon-adsystem.com',
  'criteo.com',
  'taboola.com',
  'outbrain.com',
  'moatads.com',
  'scorecardresearch.com',
  'quantserve.com',
  'hotjar.com',
  'mixpanel.com',
  'segment.com',
  'connect.facebook.net',
  'ads-twitter.com',
  'analytics.twitter.com',
  'bat.bing.com',
  'clarity.ms',
];

/// Builds the full userscript source of the built-in content blocker.
/// The script runs at document-start, so it can intercept fetch and
/// XMLHttpRequest before the page issues them, and it removes matching
/// subresource elements as they appear. It cannot stop requests the
/// WebView already started, and it cannot block top-level navigations;
/// native request interception is still needed for that.
String buildContentBlockerSource([
  List<String> hosts = defaultContentBlocklist,
]) {
  final encodedHosts = jsonEncode(hosts);
  return '''
// ==UserScript==
// @name Content Blocker
// @namespace operit
// @version 1
// @description Blocks known advertising and tracking requests.
// @match *://*/*
// @run-at document-start
// @grant none
// ==/UserScript==
(function() {
  if (window.__operitContentBlockerInstalled) return;
  window.__operitContentBlockerInstalled = true;
  const blockedHosts = $encodedHosts;
  function hostOf(rawUrl) {
    try {
      return new URL(rawUrl, location.href).hostname.toLowerCase();
    } catch (error) {
      return '';
    }
  }
  function isBlocked(rawUrl) {
    const host = hostOf(rawUrl);
    if (!host) return false;
    for (const pattern of blockedHosts) {
      if (host === pattern || host.endsWith('.' + pattern)) return true;
    }
    return false;
  }
  const originalFetch = window.fetch;
  window.fetch = function(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (isBlocked(url)) {
      return Promise.reject(new Error('Blocked by Operit content blocker'));
    }
    return originalFetch.call(this, input, init);
  };
  const originalXhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) {
    this.__operitBlocked = isBlocked(String(url));
    return originalXhrOpen.apply(this, arguments);
  };
  const originalXhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function(body) {
    if (this.__operitBlocked) {
      const request = this;
      setTimeout(function() {
        request.dispatchEvent(new Event('error'));
      }, 0);
      return;
    }
    return originalXhrSend.call(this, body);
  };
  const originalSendBeacon = navigator.sendBeacon;
  if (originalSendBeacon) {
    navigator.sendBeacon = function(url, data) {
      if (isBlocked(String(url))) return false;
      return originalSendBeacon.call(this, url, data);
    };
  }
  function scrub(root) {
    if (!root || !root.querySelectorAll) return;
    const elements = root.querySelectorAll(
      'img[src], script[src], iframe[src], link[href], source[src], embed[src], object[data]',
    );
    elements.forEach(function(element) {
      const url = element.getAttribute('src') ||
        element.getAttribute('href') ||
        element.getAttribute('data') || '';
      if (isBlocked(url)) element.remove();
    });
  }
  scrub(document);
  if (document.documentElement) {
    new MutationObserver(function(mutations) {
      mutations.forEach(function(mutation) {
        mutation.addedNodes.forEach(function(node) {
          if (node.nodeType === 1) scrub(node);
        });
      });
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
})();
''';
}
