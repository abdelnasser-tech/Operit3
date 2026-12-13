// ignore_for_file: file_names

/// Agent page snapshot, Playwright MCP style: a compact semantic list
/// with stable element refs instead of a DOM dump or a screenshot.
///
/// Refs are assigned once per element and kept in a page-side WeakMap,
/// so the same element keeps the same ref across snapshots while the
/// page lives, and a ref whose element left the DOM resolves to null
/// so the caller fails loudly and re-snapshots instead of clicking
/// whatever now sits at an old index. The old snapshot used the
/// element index as the ref, which silently retargeted after any DOM
/// change, and it included hidden elements with no href, type, state,
/// or challenge signal.
///
/// Password values are never included. Login, captcha, and bot-check
/// signals are reported as `challenge` so the agent asks the user to
/// take over as a last resort instead of looping on the page.
const String browserSnapshotScript = r'''
JSON.stringify((function() {
  const store = window.__operitSnapshotRefs ||
    (window.__operitSnapshotRefs = { map: new WeakMap(), next: 1, byRef: {} });
  function refFor(el) {
    let ref = store.map.get(el);
    if (!ref) {
      ref = 'e' + store.next++;
      store.map.set(el, ref);
      store.byRef[ref] = el;
    }
    return ref;
  }
  const selector = 'a,button,input,textarea,select,[role],h1,h2,h3,[contenteditable="true"]';
  const rootSelector = window.__operitSnapshotRootSelector || '';
  const maxDepth = window.__operitSnapshotDepth || 0;
  function depthOf(el) {
    let depth = 0;
    let node = el;
    while (node && node.parentElement) { depth++; node = node.parentElement; }
    return depth;
  }
  function sensitive(el, type) {
    if (type === 'password') return true;
    const auto = (el.getAttribute('autocomplete') || '').toLowerCase();
    return auto.includes('password') || auto === 'one-time-code' ||
      auto.startsWith('cc-');
  }
  const elements = [];
  let truncated = false;
  function visible(el, rect) {
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = el.ownerDocument.defaultView.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' &&
      Number(style.opacity || 1) > 0;
  }
  function collect(doc, framePath, originX, originY) {
    let scope = doc;
    if (framePath === '' && rootSelector) {
      scope = doc.querySelector(rootSelector);
      if (!scope) return;
    }
    const nodes = Array.from(scope.querySelectorAll(selector));
    for (const el of nodes) {
      if (elements.length >= 300) { truncated = true; break; }
      const rect = el.getBoundingClientRect();
      if (!visible(el, rect)) continue;
      if (maxDepth > 0 && depthOf(el) > maxDepth) continue;
      const type = (el.getAttribute('type') || '').toLowerCase();
      const label = el.getAttribute('aria-label') ||
        el.getAttribute('placeholder') || el.title || '';
      const entry = {
        ref: refFor(el),
        frame: framePath,
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role') || '',
        label: String(label).trim().slice(0, 120),
        text: String(el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 160),
        x: Math.round(originX + rect.x),
        y: Math.round(originY + rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      };
      if (el.href) entry.href = String(el.href).slice(0, 300);
      if (type) entry.type = type;
      if (!sensitive(el, type) && 'value' in el && el.value) {
        entry.value = String(el.value).slice(0, 120);
      }
      if (el.disabled) entry.disabled = true;
      if (el.checked) entry.checked = true;
      if (el.getAttribute('aria-expanded')) {
        entry.expanded = el.getAttribute('aria-expanded');
      }
      elements.push(entry);
    }
    Array.from(scope.querySelectorAll('*')).forEach(function(host) {
      if (host.shadowRoot) {
        const rect = host.getBoundingClientRect();
        collectShadow(host.shadowRoot, framePath, originX + rect.x, originY + rect.y);
      }
    });
    Array.from(doc.querySelectorAll('iframe')).forEach(function(frame, i) {
      try {
        const rect = frame.getBoundingClientRect();
        if (frame.contentDocument) {
          collect(frame.contentDocument, framePath + 'f' + i + ':',
            originX + rect.x, originY + rect.y);
        }
      } catch (error) {}
    });
  }
  function collectShadow(root, framePath, originX, originY) {
    const nodes = Array.from(root.querySelectorAll(selector));
    for (const el of nodes) {
      if (elements.length >= 300) { truncated = true; break; }
      const rect = el.getBoundingClientRect();
      if (!visible(el, rect)) continue;
      const type = (el.getAttribute('type') || '').toLowerCase();
      const entry = {
        ref: refFor(el), frame: framePath + 'shadow:',
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role') || '',
        label: String(el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').trim().slice(0, 120),
        text: String(el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 160),
        x: Math.round(originX + rect.x), y: Math.round(originY + rect.y),
        width: Math.round(rect.width), height: Math.round(rect.height)
      };
      if (el.href) entry.href = String(el.href).slice(0, 300);
      if (type) entry.type = type;
      if (!sensitive(el, type) && 'value' in el && el.value) {
        entry.value = String(el.value).slice(0, 120);
      }
      elements.push(entry);
    }
  }
  collect(document, '', 0, 0);
  const bodyText = (document.body ? document.body.innerText : '') || '';
  const lower = bodyText.toLowerCase();
  const hasPassword = !!document.querySelector('input[type="password"]');
  const captcha = !!document.querySelector(
    'iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="turnstile"],' +
    '.g-recaptcha,.h-captcha,[data-sitekey]') ||
    lower.includes('verify you are human') ||
    lower.includes('are you a robot') ||
    lower.includes('unusual traffic');
  const loginWall = hasPassword ||
    (lower.includes('sign in') && lower.includes('password'));
  return {
    url: location.href,
    title: document.title,
    revision: store.next,
    truncated: truncated,
    challenge: captcha ? 'captcha_or_bot_check'
      : (loginWall ? 'login_required' : ''),
    challengeHint: captcha || loginWall
      ? 'Ask the user to take over the visible browser for this step, ' +
        'then snapshot again. Do not retry clicks on the challenge.'
      : '',
    textPreview: bodyText.trim().replace(/\s+/g, ' ').slice(0, 1200),
    elements: elements
  };
})())
''';

/// Resolver for a snapshot ref (`e12`) or a CSS selector. A stale ref
/// resolves to null on purpose: acting on the wrong element is worse
/// than failing and re-snapshotting. Legacy index refs (`el:3`,
/// `el:f0:3`) still resolve for one transition, by index, as before.
String browserElementResolverScript(String selectorOrRef) {
  final encoded = _jsonString(selectorOrRef);
  return '''
(function() {
  const target = $encoded;
  if (/^e\\d+\$/.test(target)) {
    const store = window.__operitSnapshotRefs;
    const el = store && store.byRef[target];
    return el && el.isConnected ? el : null;
  }
  const selector = 'a,button,input,textarea,select,[role]';
  const refParts = target.split(':');
  if (refParts[0] === 'el') {
    let doc = document;
    for (let index = 1; index < refParts.length - 1; index++) {
      const frameMatch = /^f(\\d+)\$/.exec(refParts[index]);
      if (!frameMatch) return null;
      const frame = Array.from(doc.querySelectorAll('iframe'))[Number(frameMatch[1])];
      if (!frame || !frame.contentDocument) return null;
      doc = frame.contentDocument;
    }
    return Array.from(doc.querySelectorAll(selector))[Number(refParts[refParts.length - 1])] || null;
  }
  return document.querySelector(target);
})()
''';
}

String _jsonString(String value) {
  final buffer = StringBuffer('"');
  for (final unit in value.codeUnits) {
    switch (unit) {
      case 0x22:
        buffer.write(r'\"');
      case 0x5C:
        buffer.write(r'\\');
      case 0x0A:
        buffer.write(r'\n');
      case 0x0D:
        buffer.write(r'\r');
      case 0x09:
        buffer.write(r'\t');
      default:
        if (unit < 0x20) {
          buffer.write('\\u${unit.toRadixString(16).padLeft(4, '0')}');
        } else {
          buffer.writeCharCode(unit);
        }
    }
  }
  buffer.write('"');
  return buffer.toString();
}

/// Snapshot script rooted at [selector] with an optional DOM depth
/// limit, so the advertised snapshot parameters actually apply.
String browserSnapshotScriptFor({String? selector, int? depth}) {
  final root = selector?.trim() ?? '';
  final limit = depth ?? 0;
  return 'window.__operitSnapshotRootSelector = ${_jsonString(root)};'
      'window.__operitSnapshotDepth = $limit;'
      '$browserSnapshotScript';
}
