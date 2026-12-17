// Copyright 2013 The Flutter Authors
// Use of this source code is governed by a BSD-style license that can be
// found in the LICENSE file.

/// Lifecycle phase of one natively captured network request.
enum WebViewNetworkCaptureKind {
  /// The engine is about to load the resource (shouldInterceptRequest
  /// on Android). Document, subresource, fetch, and XHR loads all
  /// pass through this phase.
  request,

  /// The server answered with an HTTP error status (400 and above).
  httpError,

  /// The load failed before an HTTP response (DNS, TLS, timeout,
  /// connection reset, and similar engine errors).
  error,

  /// The engine finished loading the resource. Not every platform
  /// reports this phase, and it carries no status by itself.
  loadResource,
}

/// One native network capture event from the browser engine.
///
/// Headers are deliberately absent: capture must never surface
/// Cookie or Authorization values to logs or agent tools. The URL
/// keeps its query string because the agent asked for the request
/// record; callers that log must redact it themselves.
class WebViewNetworkCaptureEvent {
  /// Creates a capture event.
  const WebViewNetworkCaptureEvent({
    required this.kind,
    required this.url,
    this.requestId,
    this.method,
    this.isMainFrame,
    this.isStatic,
    this.isRedirect,
    this.statusCode,
    this.reasonPhrase,
    this.errorCode,
    this.description,
    this.timestampMillis,
  });

  /// Which lifecycle phase this event reports.
  final WebViewNetworkCaptureKind kind;

  /// Absolute request URL, query string included.
  final String url;

  /// Engine-assigned correlation id, stable across the phases of
  /// one request when the platform can correlate them.
  final int? requestId;

  /// HTTP method, when the platform reports it.
  final String? method;

  /// Whether the request targets the main frame document.
  final bool? isMainFrame;

  /// Whether the URL looks like a static asset (script, style,
  /// image, font, media, source map).
  final bool? isStatic;

  /// Whether the request follows a redirect.
  final bool? isRedirect;

  /// HTTP status for [WebViewNetworkCaptureKind.httpError] events.
  final int? statusCode;

  /// HTTP reason phrase for error responses, when reported.
  final String? reasonPhrase;

  /// Engine error code for [WebViewNetworkCaptureKind.error] events.
  final int? errorCode;

  /// Engine error description for failed loads.
  final String? description;

  /// Wall-clock time of the event in milliseconds since epoch, used
  /// to derive request duration across phases.
  final int? timestampMillis;
}
