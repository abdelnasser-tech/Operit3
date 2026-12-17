package io.flutter.plugins.webviewflutter;

import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import io.flutter.plugin.common.BinaryMessenger;
import io.flutter.plugin.common.MethodChannel;
import java.util.ArrayDeque;
import java.util.Collections;
import java.util.Deque;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.WeakHashMap;

/**
 * Native network capture for the agent browser tools.
 *
 * Records every engine load that passes shouldInterceptRequest:
 * document, subresource, fetch, and XHR. HTTP error status comes
 * from onReceivedHttpError, failure reason from onReceivedError,
 * and completion timing from onLoadResource. Events are correlated
 * by a per-view request id assigned at intercept time and matched
 * first in, first out on method plus URL for later phases.
 *
 * Headers are never read into an event, so Cookie and
 * Authorization values cannot reach Dart, logs, or tool results.
 * Capture only runs for views the Dart side enabled, and sending
 * an event never blocks the loading thread: intercept returns
 * immediately and the channel call is posted to the main thread.
 */
final class WebViewNetworkCapture {
  private static final int MAX_PENDING_PER_VIEW = 500;

  private final MethodChannel channel;
  private final ProxyApiRegistrar registrar;
  private final Map<WebView, Long> enabled =
      Collections.synchronizedMap(new WeakHashMap<>());
  private final Map<WebView, Deque<Pending>> pending =
      Collections.synchronizedMap(new WeakHashMap<>());
  private final Handler main = new Handler(Looper.getMainLooper());
  private long nextRequestId = 0;

  /** One in-flight request waiting for its terminal phase. */
  private static final class Pending {
    final long id;
    final String method;
    final String url;

    Pending(long id, String method, String url) {
      this.id = id;
      this.method = method;
      this.url = url;
    }
  }

  WebViewNetworkCapture(BinaryMessenger messenger, ProxyApiRegistrar registrar) {
    this.registrar = registrar;
    channel = new MethodChannel(messenger, "operit/webview_network_capture");
    channel.setMethodCallHandler(
        (call, result) -> {
          if (!call.method.equals("configure")) {
            result.notImplemented();
            return;
          }
          Number id = call.argument("identifier");
          Boolean active = call.argument("enabled");
          if (id == null || active == null) {
            result.error("invalid_arguments", "Missing view identifier", null);
            return;
          }
          WebView view = registrar.getInstanceManager().getInstance(id.longValue());
          if (view == null) {
            result.error("unknown_view", "WebView no longer exists", null);
            return;
          }
          if (active) {
            enabled.put(view, id.longValue());
          } else {
            enabled.remove(view);
            pending.remove(view);
          }
          result.success(null);
        });
  }

  /** Records a load starting. Called on the WebView IO thread. */
  void recordRequest(WebView view, WebResourceRequest request) {
    Long identifier = enabled.get(view);
    if (identifier == null || !isCapturable(request.getUrl().toString())) {
      return;
    }
    String method = request.getMethod() == null ? "GET" : request.getMethod();
    String url = request.getUrl().toString();
    long requestId;
    synchronized (this) {
      requestId = ++nextRequestId;
    }
    Deque<Pending> queue = queueFor(view);
    synchronized (queue) {
      queue.addLast(new Pending(requestId, method, url));
      while (queue.size() > MAX_PENDING_PER_VIEW) {
        queue.pollFirst();
      }
    }
    Map<String, Object> event = baseEvent("request", requestId, method, url, request);
    send(identifier, event);
  }

  /** Records an HTTP error status for a captured request. */
  void recordHttpError(
      WebView view, WebResourceRequest request, WebResourceResponse response) {
    Long identifier = enabled.get(view);
    if (identifier == null || !isCapturable(request.getUrl().toString())) {
      return;
    }
    Pending match = takePending(view, request.getMethod(), request.getUrl().toString());
    Map<String, Object> event =
        baseEvent(
            "httpError",
            match == null ? nextUnmatchedId() : match.id,
            request.getMethod(),
            request.getUrl().toString(),
            request);
    event.put("statusCode", response.getStatusCode());
    event.put("reasonPhrase", response.getReasonPhrase());
    send(identifier, event);
  }

  /** Records a load failure with the engine error code and reason. */
  void recordError(WebView view, WebResourceRequest request, WebResourceError error) {
    Long identifier = enabled.get(view);
    if (identifier == null || !isCapturable(request.getUrl().toString())) {
      return;
    }
    Pending match = takePending(view, request.getMethod(), request.getUrl().toString());
    Map<String, Object> event =
        baseEvent(
            "error",
            match == null ? nextUnmatchedId() : match.id,
            request.getMethod(),
            request.getUrl().toString(),
            request);
    event.put("errorCode", error.getErrorCode());
    CharSequence description = error.getDescription();
    event.put("description", description == null ? null : description.toString());
    send(identifier, event);
  }

  /** Records resource completion so Dart can derive duration. */
  void recordLoadResource(WebView view, String url) {
    Long identifier = enabled.get(view);
    if (identifier == null || url == null || !isCapturable(url)) {
      return;
    }
    Pending match = takePending(view, null, url);
    if (match == null) {
      // Completion for a request capture never saw, for example a
      // cached resource. Nothing to correlate, nothing to report.
      return;
    }
    Map<String, Object> event = new HashMap<>();
    event.put("kind", "loadResource");
    event.put("requestId", match.id);
    event.put("method", match.method);
    event.put("url", url);
    event.put("timestampMillis", System.currentTimeMillis());
    send(identifier, event);
  }

  private Map<String, Object> baseEvent(
      String kind, long requestId, String method, String url, WebResourceRequest request) {
    Map<String, Object> event = new HashMap<>();
    event.put("kind", kind);
    event.put("requestId", requestId);
    event.put("method", method == null ? "GET" : method);
    event.put("url", url);
    event.put("isMainFrame", request.isForMainFrame());
    event.put("isStatic", isStaticUrl(url));
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      event.put("isRedirect", request.isRedirect());
    }
    event.put("timestampMillis", System.currentTimeMillis());
    return event;
  }

  private long nextUnmatchedId() {
    synchronized (this) {
      return ++nextRequestId;
    }
  }

  private Deque<Pending> queueFor(WebView view) {
    synchronized (pending) {
      Deque<Pending> queue = pending.get(view);
      if (queue == null) {
        queue = new ArrayDeque<>();
        pending.put(view, queue);
      }
      return queue;
    }
  }

  /** Removes and returns the oldest pending request matching method and URL. */
  private Pending takePending(WebView view, String method, String url) {
    Deque<Pending> queue = pending.get(view);
    if (queue == null) {
      return null;
    }
    synchronized (queue) {
      for (Pending candidate : queue) {
        if (candidate.url.equals(url)
            && (method == null || candidate.method.equalsIgnoreCase(method))) {
          queue.remove(candidate);
          return candidate;
        }
      }
    }
    return null;
  }

  private void send(long identifier, Map<String, Object> event) {
    Map<String, Object> args = new HashMap<>();
    args.put("identifier", identifier);
    args.put("event", event);
    main.post(() -> channel.invokeMethod("event", args));
  }

  /** Only real network loads are captured, never internal schemes. */
  static boolean isCapturable(String url) {
    if (url == null) {
      return false;
    }
    String lower = url.toLowerCase(Locale.ROOT);
    if (!lower.startsWith("http://") && !lower.startsWith("https://")) {
      return false;
    }
    // The virtual VFS origin is app plumbing, not page traffic.
    return !lower.contains(".operit.invalid/");
  }

  /** Static asset guess by extension, matching the Dart side. */
  static boolean isStaticUrl(String url) {
    if (url == null) {
      return false;
    }
    String path = url.toLowerCase(Locale.ROOT);
    int query = path.indexOf('?');
    if (query >= 0) {
      path = path.substring(0, query);
    }
    int fragment = path.indexOf('#');
    if (fragment >= 0) {
      path = path.substring(0, fragment);
    }
    String[] extensions = {
      ".css", ".js", ".mjs", ".png", ".jpg", ".jpeg", ".gif", ".svg",
      ".webp", ".avif", ".ico", ".woff", ".woff2", ".ttf", ".otf",
      ".eot", ".map", ".mp4", ".webm", ".mp3", ".wav", ".wasm"
    };
    for (String extension : extensions) {
      if (path.endsWith(extension)) {
        return true;
      }
    }
    return false;
  }

  void dispose() {
    channel.setMethodCallHandler(null);
    enabled.clear();
    pending.clear();
  }
}
