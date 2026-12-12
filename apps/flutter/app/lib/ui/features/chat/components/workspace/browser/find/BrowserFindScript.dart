// ignore_for_file: file_names

import 'dart:convert';

/// Builds page scripts for find in page. The scripts highlight matches with
/// a marker span, keep one match active, and return a JSON object with the
/// match count and the active index. They run through the existing evaluate
/// path, so no native find API is needed.
String browserFindScript(String query) {
  final encodedQuery = jsonEncode(query);
  return '''
(function(){
var query = $encodedQuery;
var doc = document;
var old = doc.querySelectorAll('span.__operit-find');
for (var i = old.length - 1; i >= 0; i--) {
var span = old[i];
var parent = span.parentNode;
while (span.firstChild) { parent.insertBefore(span.firstChild, span); }
parent.removeChild(span);
parent.normalize();
}
if (!query) { return JSON.stringify({count: 0, index: -1}); }
var lower = query.toLowerCase();
var walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, { acceptNode: function(node) {
if (!node.nodeValue || node.nodeValue.toLowerCase().indexOf(lower) === -1) { return NodeFilter.FILTER_REJECT; }
var parent = node.parentElement;
if (parent) {
var tag = parent.tagName;
if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') { return NodeFilter.FILTER_REJECT; }
}
return NodeFilter.FILTER_ACCEPT;
}});
var nodes = [];
var node;
while ((node = walker.nextNode())) { nodes.push(node); }
var count = 0;
for (var n = 0; n < nodes.length; n++) {
var textNode = nodes[n];
var text = textNode.nodeValue;
var lowerText = text.toLowerCase();
var parent = textNode.parentNode;
var frag = doc.createDocumentFragment();
var start = 0;
var idx;
while ((idx = lowerText.indexOf(lower, start)) !== -1) {
if (idx > start) { frag.appendChild(doc.createTextNode(text.slice(start, idx))); }
var mark = doc.createElement('span');
mark.className = '__operit-find';
mark.textContent = text.slice(idx, idx + query.length);
mark.style.backgroundColor = '#ffeb3b';
mark.style.color = '#000000';
frag.appendChild(mark);
count += 1;
start = idx + query.length;
}
if (start < text.length) { frag.appendChild(doc.createTextNode(text.slice(start))); }
parent.replaceChild(frag, textNode);
}
var marks = doc.querySelectorAll('span.__operit-find');
if (marks.length > 0) {
marks[0].classList.add('__operit-find-active');
marks[0].style.backgroundColor = '#ff9800';
marks[0].scrollIntoView({block: 'center'});
}
return JSON.stringify({count: count, index: count > 0 ? 0 : -1});
})()
''';
}

/// Moves the active find highlight to [index] and scrolls it into view.
String browserFindStepScript(int index) {
  return '''
(function(){
var marks = document.querySelectorAll('span.__operit-find');
if (marks.length === 0) { return JSON.stringify({count: 0, index: -1}); }
var index = $index % marks.length;
for (var i = 0; i < marks.length; i++) {
marks[i].classList.remove('__operit-find-active');
marks[i].style.backgroundColor = '#ffeb3b';
}
var mark = marks[index];
mark.classList.add('__operit-find-active');
mark.style.backgroundColor = '#ff9800';
mark.scrollIntoView({block: 'center'});
return JSON.stringify({count: marks.length, index: index});
})()
''';
}

/// Removes every find highlight from the page.
String browserFindClearScript() {
  return '''
(function(){
var old = document.querySelectorAll('span.__operit-find');
for (var i = old.length - 1; i >= 0; i--) {
var span = old[i];
var parent = span.parentNode;
while (span.firstChild) { parent.insertBefore(span.firstChild, span); }
parent.removeChild(span);
parent.normalize();
}
return JSON.stringify({count: 0, index: -1});
})()
''';
}
