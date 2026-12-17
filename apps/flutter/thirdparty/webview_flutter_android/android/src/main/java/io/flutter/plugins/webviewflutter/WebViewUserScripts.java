package io.flutter.plugins.webviewflutter;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.webkit.WebView;
import androidx.webkit.ScriptHandler;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import io.flutter.plugin.common.BinaryMessenger;
import io.flutter.plugin.common.MethodCall;
import io.flutter.plugin.common.MethodChannel;
import java.io.ByteArrayOutputStream;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.WeakHashMap;

/** Owns document-start scripts and lifecycle injection for older WebView providers. */
final class WebViewUserScripts implements MethodChannel.MethodCallHandler {
  private final MethodChannel channel;
  private final ProxyApiRegistrar registrar;
  private final Map<WebView, Map<String, UserScript>> scripts = new WeakHashMap<>();
  private long nextIdentifier = 0;

  /** Retains either a native registration or a guarded lifecycle script. */
  private static final class UserScript {
    final ScriptHandler handler;
    final String source;

    /** Creates one removable registration without retaining the owning WebView. */
    UserScript(ScriptHandler handler, String source) {
      this.handler = handler;
      this.source = source;
    }

    /** Releases the native registration when the provider supports it. */
    void remove() {
      if (handler != null) handler.remove();
    }
  }

  /** Registers the per-engine user-script API on Flutter's platform thread. */
  WebViewUserScripts(BinaryMessenger messenger, ProxyApiRegistrar registrar) {
    this.registrar = registrar;
    channel = new MethodChannel(messenger, "operit/webview_user_scripts");
    channel.setMethodCallHandler(this);
  }

  /** Registers scripts according to provider capability and owns their removal. */
  @Override
  public void onMethodCall(MethodCall call, MethodChannel.Result result) {
    if (!call.method.equals("add") && !call.method.equals("remove") && !call.method.equals("removeAll") && !call.method.equals("captureScreenshot") && !call.method.equals("setUserAgentMetadata")) {
      result.notImplemented();
      return;
    }
    try {
      Number viewIdentifier = call.argument("viewIdentifier");
      if (viewIdentifier == null) throw new IllegalArgumentException("Missing viewIdentifier");
      WebView view = registrar.getInstanceManager().getInstance(viewIdentifier.longValue());
      if (view == null) throw new IllegalArgumentException("Unknown WebView");
      switch (call.method) {
        case "add": {
          String source = call.argument("source");
          if (source == null) throw new IllegalArgumentException("Missing source");
          ScriptHandler handler = null;
          if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            handler = WebViewCompat.addDocumentStartJavaScript(view, source, Collections.singleton("*"));
          }
          String identifier = "operit-user-script-" + (++nextIdentifier);
          scripts.computeIfAbsent(view, ignored -> new LinkedHashMap<>())
              .put(identifier, new UserScript(handler, guardScript(identifier, source)));
          result.success(identifier);
          return;
        }
        case "remove": {
          String identifier = call.argument("identifier");
          Map<String, UserScript> owned = scripts.get(view);
          if (owned == null || identifier == null) throw new IllegalArgumentException("Unknown script handle");
          UserScript script = owned.remove(identifier);
          if (script == null) throw new IllegalArgumentException("Unknown script handle");
          script.remove();
          if (owned.isEmpty()) scripts.remove(view);
          result.success(null);
          return;
        }
        case "removeAll": {
          removeAll(view);
          result.success(null);
          return;
        }
        case "setUserAgentMetadata": {
          // Client hints metadata matching the UA string Dart just
          // set, so navigator.userAgentData agrees with the header.
          // False means the WebView lacks USER_AGENT_METADATA.
          Map<String, Object> metadata = call.argument("metadata");
          result.success(
              UserAgentMetadataSupport.apply(view.getSettings(), metadata));
          return;
        }
        case "captureScreenshot": {
          // Viewport capture for the agent screenshot tool. Draw the
          // live WebView into a bitmap at its laid-out size, crop to
          // the optional clip rect in device pixels, then encode the
          // requested format for real. A jpeg request returns JPEG
          // bytes at the requested quality, never PNG bytes under a
          // jpeg label, and a failed compress is an error.
          int width = view.getWidth();
          int height = view.getHeight();
          if (width <= 0 || height <= 0) {
            result.error(
                "screenshot_unavailable",
                "WebView has no laid-out size yet; open the browser and wait for the page to load",
                null);
            return;
          }
          String format = call.argument("format");
          if (format == null) format = "png";
          format = format.toLowerCase();
          if (format.equals("jpg")) format = "jpeg";
          if (!format.equals("png") && !format.equals("jpeg")) {
            result.error(
                "screenshot_format_unsupported",
                "WebView screenshot format must be png or jpeg: " + format,
                null);
            return;
          }
          Number qualityArg = call.argument("quality");
          int quality = qualityArg == null ? 92 : qualityArg.intValue();
          if (quality < 1 || quality > 100) {
            result.error(
                "screenshot_quality_invalid",
                "WebView screenshot quality must be 1 to 100: " + quality,
                null);
            return;
          }
          Number clipXArg = call.argument("clipX");
          Number clipYArg = call.argument("clipY");
          Number clipWidthArg = call.argument("clipWidth");
          Number clipHeightArg = call.argument("clipHeight");
          boolean hasClip = clipXArg != null || clipYArg != null
              || clipWidthArg != null || clipHeightArg != null;
          int clipX = 0;
          int clipY = 0;
          int clipWidth = width;
          int clipHeight = height;
          if (hasClip) {
            if (clipXArg == null || clipYArg == null
                || clipWidthArg == null || clipHeightArg == null) {
              result.error(
                  "screenshot_clip_invalid",
                  "WebView screenshot clip needs clipX, clipY, clipWidth, and clipHeight together",
                  null);
              return;
            }
            clipX = clipXArg.intValue();
            clipY = clipYArg.intValue();
            clipWidth = clipWidthArg.intValue();
            clipHeight = clipHeightArg.intValue();
            // Intersect with the laid-out view; an empty result is a
            // loud error, not a blank or full-viewport substitute.
            int right = Math.min(width, clipX + clipWidth);
            int bottom = Math.min(height, clipY + clipHeight);
            clipX = Math.max(0, clipX);
            clipY = Math.max(0, clipY);
            clipWidth = right - clipX;
            clipHeight = bottom - clipY;
            if (clipWidth <= 0 || clipHeight <= 0) {
              result.error(
                  "screenshot_clip_outside",
                  "WebView screenshot clip is outside the " + width + "x" + height + " viewport",
                  null);
              return;
            }
          }
          Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
          Canvas canvas = new Canvas(bitmap);
          view.draw(canvas);
          Bitmap output = bitmap;
          if (hasClip) {
            output = Bitmap.createBitmap(bitmap, clipX, clipY, clipWidth, clipHeight);
          }
          ByteArrayOutputStream out = new ByteArrayOutputStream();
          boolean encoded = format.equals("jpeg")
              ? output.compress(Bitmap.CompressFormat.JPEG, quality, out)
              : output.compress(Bitmap.CompressFormat.PNG, 100, out);
          if (output != bitmap) output.recycle();
          bitmap.recycle();
          if (!encoded || out.size() == 0) {
            result.error(
                "screenshot_encode_failed",
                "WebView screenshot " + format + " encoding failed",
                null);
            return;
          }
          result.success(out.toByteArray());
          return;
        }
      }
    } catch (RuntimeException error) {
      result.error("user_script_operation_failed", error.getMessage(), null);
    }
  }

  /** Guards each lifecycle script once per document, including reloads of the same URL. */
  private static String guardScript(String identifier, String source) {
    return "(function(){var key='" + identifier + "';"
        + "var scripts=document.__operitLifecycleUserScripts;"
        + "if(!scripts){scripts=Object.create(null);"
        + "Object.defineProperty(document,'__operitLifecycleUserScripts',{value:scripts});}"
        + "if(scripts[key])return;scripts[key]=true;\n"
        + source + "\n})();";
  }

  /** Injects legacy scripts in registration order without repeating native registrations. */
  void injectLegacyScripts(WebView view) {
    Map<String, UserScript> owned = scripts.get(view);
    if (owned == null) return;
    for (UserScript script : owned.values()) {
      if (script.handler == null) view.evaluateJavascript(script.source, null);
    }
  }

  /** Releases all scripts when their view is destroyed or explicitly cleared. */
  void removeAll(WebView view) {
    Map<String, UserScript> owned = scripts.remove(view);
    if (owned != null) owned.values().forEach(UserScript::remove);
  }

  /** Removes all native handlers before detaching the Flutter engine. */
  void dispose() {
    channel.setMethodCallHandler(null);
    scripts.values().forEach(owned -> owned.values().forEach(UserScript::remove));
    scripts.clear();
  }
}
