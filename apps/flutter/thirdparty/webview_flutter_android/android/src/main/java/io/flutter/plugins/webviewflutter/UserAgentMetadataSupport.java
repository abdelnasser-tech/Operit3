package io.flutter.plugins.webviewflutter;

import android.webkit.WebSettings;
import androidx.webkit.UserAgentMetadata;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Client hints metadata that agrees with the User-Agent string.
 *
 * <p>Operit 1 set a desktop UA with matching metadata through
 * WebSettingsCompat.setUserAgentMetadata, but with stale Chrome
 * versions and fingerprints that disagreed between surfaces. Here
 * the metadata is always derived from the exact UA string being
 * sent, by BrowserUserAgentPolicy on the Dart side for browser
 * tabs and the visible browser, and by {@link #applyForUserAgent}
 * below for the visit-web host, which only receives a UA string.
 * Keep the derivation rules in step with BrowserUserAgentPolicy.
 */
final class UserAgentMetadataSupport {
  private UserAgentMetadataSupport() {}

  private static final Pattern CHROME =
      Pattern.compile("Chrome/(\\d+)(?:\\.(\\d+)\\.(\\d+)\\.(\\d+))?");
  private static final Pattern ANDROID =
      Pattern.compile("Android (\\d+(?:\\.\\d+)?)(?:; ([^;)]+))?");
  private static final Pattern WINDOWS = Pattern.compile("Windows NT (\\d+\\.\\d+)");
  private static final Pattern MAC = Pattern.compile("Mac OS X (\\d+)[_.](\\d+)(?:[_.](\\d+))?");
  private static final Pattern IOS = Pattern.compile("(?:iPhone|iPad|iPod).*?OS (\\d+)[_.](\\d+)");

  /**
   * Applies metadata sent from Dart. A null map resets to the
   * engine default. Returns false when the installed WebView does
   * not support USER_AGENT_METADATA, so callers report hints as
   * unsupported instead of claiming agreement.
   */
  static boolean apply(WebSettings settings, Map<String, Object> metadata) {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
      return false;
    }
    if (metadata == null) {
      WebSettingsCompat.setUserAgentMetadata(settings, null);
      return true;
    }
    UserAgentMetadata.Builder builder = new UserAgentMetadata.Builder();
    builder.setPlatform(stringValue(metadata.get("platform"), "Unknown"));
    builder.setPlatformVersion(stringValue(metadata.get("platformVersion"), ""));
    builder.setArchitecture(stringValue(metadata.get("architecture"), ""));
    builder.setModel(stringValue(metadata.get("model"), ""));
    builder.setMobile(Boolean.TRUE.equals(metadata.get("mobile")));
    builder.setBitness(stringValue(metadata.get("bitness"), ""));
    builder.setWow64(Boolean.TRUE.equals(metadata.get("wow64")));
    List<UserAgentMetadata.BrandVersion> brands = new ArrayList<>();
    Object rawBrands = metadata.get("brands");
    if (rawBrands instanceof List) {
      for (Object raw : (List<?>) rawBrands) {
        if (raw instanceof Map) {
          Map<?, ?> brand = (Map<?, ?>) raw;
          String name = stringValue(brand.get("brand"), "");
          String version = stringValue(brand.get("version"), "");
          String fullVersion = stringValue(brand.get("fullVersion"), "");
          if (!name.isEmpty() && !version.isEmpty()) {
            brands.add(
                new UserAgentMetadata.BrandVersion.Builder()
                    .setBrand(name)
                    .setMajorVersion(version)
                    .setFullVersion(fullVersion.isEmpty() ? version + ".0.0.0" : fullVersion)
                    .build());
          }
        }
      }
    }
    builder.setBrandVersionList(brands);
    WebSettingsCompat.setUserAgentMetadata(settings, builder.build());
    return true;
  }

  /**
   * Derives metadata from a UA string and applies it. Used by the
   * visit-web host, which receives only the UA string. Mirrors
   * BrowserUserAgentPolicy.clientHintsMetadata.
   */
  static boolean applyForUserAgent(WebSettings settings, String userAgent) {
    if (userAgent == null || userAgent.isEmpty()) return false;
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
      return false;
    }
    UserAgentMetadata.Builder builder = new UserAgentMetadata.Builder();
    Matcher android = ANDROID.matcher(userAgent);
    Matcher windows = WINDOWS.matcher(userAgent);
    Matcher mac = MAC.matcher(userAgent);
    Matcher ios = IOS.matcher(userAgent);
    String platform;
    String platformVersion = "";
    String model = "";
    if (android.find()) {
      platform = "Android";
      String version = android.group(1);
      platformVersion = version.contains(".") ? version + ".0" : version + ".0.0";
      model = android.group(2) == null ? "" : android.group(2).trim();
      if (model.equals("wv")) model = "";
    } else if (windows.find()) {
      platform = "Windows";
      platformVersion = windows.group(1) + ".0";
    } else if (userAgent.contains("CrOS")) {
      platform = "Chrome OS";
    } else if (mac.find()) {
      platform = "macOS";
      platformVersion =
          mac.group(1) + "." + mac.group(2) + "." + (mac.group(3) == null ? "0" : mac.group(3));
    } else if (ios.find()) {
      platform = "iOS";
      platformVersion = ios.group(1) + "." + ios.group(2) + ".0";
    } else if (userAgent.contains("Linux")) {
      platform = "Linux";
    } else {
      platform = "Unknown";
    }
    String architecture = "";
    String bitness = "";
    if (userAgent.contains("x86_64") || userAgent.contains("Win64") || userAgent.contains("WOW64")) {
      architecture = "x86";
      bitness = "64";
    } else if (userAgent.contains("aarch64") || userAgent.contains("arm64")) {
      architecture = "arm";
      bitness = "64";
    } else if (userAgent.contains("i686") || userAgent.contains("i386")) {
      architecture = "x86";
      bitness = "32";
    }
    if (platform.equals("Android") || platform.equals("iOS")) {
      architecture = "";
      bitness = "";
    }
    builder.setPlatform(platform);
    builder.setPlatformVersion(platformVersion);
    builder.setArchitecture(architecture);
    builder.setModel(model);
    builder.setMobile(
        userAgent.contains(" Mobile")
            || userAgent.contains("iPhone")
            || userAgent.contains("iPod"));
    builder.setBitness(bitness);
    builder.setWow64(userAgent.contains("WOW64"));
    List<UserAgentMetadata.BrandVersion> brands = new ArrayList<>();
    Matcher chrome = CHROME.matcher(userAgent);
    if (chrome.find()) {
      String major = chrome.group(1);
      String full =
          chrome.group(2) == null
              ? major + ".0.0.0"
              : major + "." + chrome.group(2) + "." + chrome.group(3) + "." + chrome.group(4);
      brands.add(brand("Chromium", major, full));
      brands.add(brand("Google Chrome", major, full));
    }
    builder.setBrandVersionList(brands);
    WebSettingsCompat.setUserAgentMetadata(settings, builder.build());
    return true;
  }

  private static UserAgentMetadata.BrandVersion brand(String name, String major, String full) {
    return new UserAgentMetadata.BrandVersion.Builder()
        .setBrand(name)
        .setMajorVersion(major)
        .setFullVersion(full)
        .build();
  }

  private static String stringValue(Object value, String fallback) {
    return value instanceof String ? (String) value : fallback;
  }
}
