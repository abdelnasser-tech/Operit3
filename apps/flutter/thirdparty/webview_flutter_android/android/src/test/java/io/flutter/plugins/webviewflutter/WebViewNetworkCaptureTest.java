package io.flutter.plugins.webviewflutter;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Native network capture filtering: schemes, VFS origin, static assets. */
public class WebViewNetworkCaptureTest {
  @Test
  public void capturableOnlyRealNetworkLoads() {
    assertTrue(WebViewNetworkCapture.isCapturable("https://example.com/page"));
    assertTrue(WebViewNetworkCapture.isCapturable("http://example.com/api?x=1"));
    assertFalse(WebViewNetworkCapture.isCapturable("about:blank"));
    assertFalse(WebViewNetworkCapture.isCapturable("data:text/html,hi"));
    assertFalse(WebViewNetworkCapture.isCapturable("blob:https://example.com/id"));
    assertFalse(WebViewNetworkCapture.isCapturable("javascript:void(0)"));
    assertFalse(WebViewNetworkCapture.isCapturable(null));
  }

  @Test
  public void virtualVfsOriginIsNotPageTraffic() {
    assertFalse(
        WebViewNetworkCapture.isCapturable("https://files.operit.invalid/index.html"));
  }

  @Test
  public void staticAssetsDetectedByExtension() {
    assertTrue(WebViewNetworkCapture.isStaticUrl("https://example.com/app.css"));
    assertTrue(WebViewNetworkCapture.isStaticUrl("https://example.com/logo.PNG?v=2"));
    assertTrue(WebViewNetworkCapture.isStaticUrl("https://example.com/font.woff2#x"));
    assertFalse(WebViewNetworkCapture.isStaticUrl("https://example.com/api/items"));
    assertFalse(WebViewNetworkCapture.isStaticUrl("https://example.com/page?file=a.png"));
    assertFalse(WebViewNetworkCapture.isStaticUrl(null));
  }
}
