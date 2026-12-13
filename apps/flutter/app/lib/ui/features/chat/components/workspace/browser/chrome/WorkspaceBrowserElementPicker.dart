// ignore_for_file: file_names

import 'dart:convert';

/// Scripts for Select element to fix, ported from Operit 1 and
/// AndroidHarness. The install script highlights the element under the
/// finger or pointer and, on tap, stores a description the chrome polls
/// for: selector, tag, text, attributes, bounds, and outer HTML. The
/// result is what gets copied or sent to chat so the agent can fix that
/// exact element.
abstract final class WorkspaceBrowserElementPicker {
  static const String installScript = r'''
(function(){
  if (window.__operitElementPicker) return JSON.stringify('already');
  window.__operitPickedElement = null;
  var banner = document.createElement('div');
  banner.textContent = 'Tap an element to select it';
  banner.setAttribute('style', 'position:fixed;left:12px;right:12px;top:12px;z-index:2147483647;background:#000;color:#fff;border:2px solid #f00;border-radius:12px;padding:10px 14px;font:600 14px sans-serif;text-align:center;pointer-events:none;');
  document.documentElement.appendChild(banner);
  var highlighted = null;
  var previousOutline = '';
  function selectorFor(el){
    if (el.id) return '#' + CSS.escape(el.id);
    var parts = [];
    var node = el;
    while (node && node.nodeType === 1 && parts.length < 6) {
      var part = node.tagName.toLowerCase();
      if (node.className && typeof node.className === 'string') {
        var classes = node.className.trim().split(/\s+/).filter(Boolean).slice(0, 3);
        if (classes.length) part += '.' + classes.map(function(c){ return CSS.escape(c); }).join('.');
      }
      var parent = node.parentElement;
      if (parent) {
        var siblings = Array.prototype.filter.call(parent.children, function(child){ return child.tagName === node.tagName; });
        if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')';
      }
      parts.unshift(part);
      node = parent;
    }
    return parts.join(' > ');
  }
  function describe(el){
    var rect = el.getBoundingClientRect();
    var attrs = {};
    Array.prototype.forEach.call(el.attributes || [], function(attr){ attrs[attr.name] = attr.value; });
    return {
      selector: selectorFor(el),
      tag: el.tagName.toLowerCase(),
      id: el.id || '',
      classes: typeof el.className === 'string' ? el.className : '',
      text: (el.innerText || el.textContent || '').trim().slice(0, 500),
      href: el.href || '',
      src: el.currentSrc || el.src || '',
      attributes: attrs,
      bounds: {x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height)},
      outerHTML: (el.outerHTML || '').slice(0, 4000),
      url: location.href,
      title: document.title
    };
  }
  function highlight(el){
    if (highlighted === el) return;
    if (highlighted) highlighted.style.outline = previousOutline;
    highlighted = el;
    if (el) {
      previousOutline = el.style.outline || '';
      el.style.outline = '3px solid #f00';
      el.style.outlineOffset = '1px';
    }
  }
  function onMove(event){ highlight(document.elementFromPoint(event.clientX, event.clientY)); }
  function onClick(event){
    event.preventDefault();
    event.stopPropagation();
    var el = document.elementFromPoint(event.clientX, event.clientY) || event.target;
    window.__operitPickedElement = describe(el);
    cleanup();
  }
  function cleanup(){
    document.removeEventListener('pointermove', onMove, true);
    document.removeEventListener('click', onClick, true);
    if (highlighted) highlighted.style.outline = previousOutline;
    if (banner.parentNode) banner.parentNode.removeChild(banner);
    window.__operitElementPicker = null;
  }
  window.__operitElementPicker = {cancel: cleanup};
  document.addEventListener('pointermove', onMove, true);
  document.addEventListener('click', onClick, true);
  return JSON.stringify('installed');
})()
''';

  static const String pollScript = r'''
(function(){
  return JSON.stringify(window.__operitPickedElement || null);
})()
''';

  static const String cancelScript = r'''
(function(){
  if (window.__operitElementPicker) window.__operitElementPicker.cancel();
  window.__operitPickedElement = null;
  return JSON.stringify('cancelled');
})()
''';

  /// Decodes one poll result. Returns null while nothing is picked.
  static Map<String, Object?>? decodePicked(Object? value) {
    Object? decoded = value;
    if (decoded is String) {
      if (decoded.trim().isEmpty || decoded.trim() == 'null') {
        return null;
      }
      decoded = jsonDecode(decoded);
    }
    if (decoded is Map) {
      return decoded.map(
        (key, entry) => MapEntry<String, Object?>('$key', entry),
      );
    }
    return null;
  }

  /// Chat and clipboard text for one picked element.
  static String describeForChat(Map<String, Object?> element) {
    final buffer = StringBuffer()
      ..writeln('Fix this element on ${element['url'] ?? ''}')
      ..writeln('Page: ${element['title'] ?? ''}')
      ..writeln('Selector: ${element['selector'] ?? ''}')
      ..writeln('Tag: ${element['tag'] ?? ''}');
    final text = '${element['text'] ?? ''}'.trim();
    if (text.isNotEmpty) {
      buffer.writeln('Text: $text');
    }
    final href = '${element['href'] ?? ''}'.trim();
    if (href.isNotEmpty) {
      buffer.writeln('Href: $href');
    }
    final src = '${element['src'] ?? ''}'.trim();
    if (src.isNotEmpty) {
      buffer.writeln('Src: $src');
    }
    buffer
      ..writeln('Bounds: ${jsonEncode(element['bounds'])}')
      ..writeln('Attributes: ${jsonEncode(element['attributes'])}')
      ..writeln('HTML:')
      ..write('${element['outerHTML'] ?? ''}');
    return buffer.toString().trim();
  }
}
