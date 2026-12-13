pluginManagement {
    val flutterSdkPath =
        run {
            val properties = java.util.Properties()
            file("local.properties").inputStream().use { properties.load(it) }
            val flutterSdkPath = properties.getProperty("flutter.sdk")
            require(flutterSdkPath != null) { "flutter.sdk not set in local.properties" }
            flutterSdkPath
        }

    includeBuild("$flutterSdkPath/packages/flutter_tools/gradle")

    repositories {
        // Official repos first: the Aliyun mirrors below are flaky (intermittent
        // HTTP 502s, e.g. Dec 9 2026 run 48209451838) and Gradle treats a repo
        // server error as fatal for that artifact instead of falling through
        // to the next repo, so a flapping mirror fails the whole build.
        // Aliyun stays as a fallback after the official repos.
        google()
        mavenCentral()
        gradlePluginPortal()
        maven { url = uri("https://maven.aliyun.com/repository/google") }
        maven { url = uri("https://maven.aliyun.com/repository/gradle-plugin") }
        maven { url = uri("https://maven.aliyun.com/repository/public") }
    }
}

plugins {
    id("dev.flutter.flutter-plugin-loader") version "1.0.0"
    id("com.android.application") version "8.11.1" apply false
    id("com.android.library") version "8.11.1" apply false
    id("org.jetbrains.kotlin.android") version "2.2.20" apply false
    id("dev.rikka.tools.refine") version "4.4.0" apply false
    id("dev.rikka.tools.materialthemebuilder") version "1.5.1" apply false
}

include(":app")
include(":accessibilityCompanion")
project(":accessibilityCompanion").projectDir = file("../../../../tools/apps/builtin/android-accessibility")
include(":windowServer")
project(":windowServer").projectDir = file("../../../../tools/apps/builtin/android-ui-server")
include(":embeddedShizuku")
project(":embeddedShizuku").projectDir = file("../../../../tools/apps/builtin/android-shizuku")
