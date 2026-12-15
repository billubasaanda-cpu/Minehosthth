import type { GeneratedRepoFile } from './minecraftGenerator';

export const APK_WORKFLOW_FILENAME = 'build-minehost-apk.yml';
export const APK_ARTIFACT_NAME = 'minehost-android-apk';
export const APK_RELEASE_TAG = 'minehost-apk-latest';

export function validateApkAppUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return 'https://appassets.androidplatform.net/index.html';
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Please enter a valid HTTPS URL for the MineHost app.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('App URL must start with https://');
  }
  return parsed.toString().replace(/\/+$/, '');
}

export function sanitizeApkAppName(rawName: string): string {
  const cleaned = rawName
    .replace(/[<>&"'\\\r\n\t]/g, '')
    .trim()
    .slice(0, 28);
  return cleaned || 'MineHost';
}

export function generateAndroidApkFiles(params: {
  appUrl?: string;
  appName?: string;
}): GeneratedRepoFile[] {
  const appName = sanitizeApkAppName(params.appName || 'MineHost');

  const settingsGradle = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "MineHostApp"
include ':app'
`;

  const gradleProperties = `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.nonTransitiveRClass=true
`;

  const rootBuildGradle = `plugins {
    id 'com.android.application' version '8.4.2' apply false
}
`;

  const appBuildGradle = `plugins {
    id 'com.android.application'
}

android {
    namespace 'com.minehost.app'
    compileSdk 34

    defaultConfig {
        applicationId "com.minehost.app"
        minSdk 26
        targetSdk 34
        versionCode 3
        versionName "3.0.0"
    }

    buildFeatures {
        buildConfig true
    }

    buildTypes {
        debug {
            minifyEnabled false
        }
    }

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}

dependencies {
    implementation 'androidx.webkit:webkit:1.11.0'
    implementation 'androidx.browser:browser:1.8.0'
}
`;

  const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />

    <queries>
        <intent>
            <action android:name="android.support.customtabs.action.CustomTabsService" />
        </intent>
    </queries>

    <application
        android:allowBackup="true"
        android:hardwareAccelerated="true"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:usesCleartextTraffic="false"
        android:theme="@style/Theme.MineHost">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden|smallestScreenSize"
            android:launchMode="singleTask"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;

  const mainActivityJava = `package com.minehost.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;
import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.webkit.WebViewAssetLoader;

public class MainActivity extends Activity {
    private static final String BUNDLED_APP_HOST = "appassets.androidplatform.net";
    private static final String BUNDLED_APP_URL = "https://" + BUNDLED_APP_HOST + "/index.html";

    private WebView webView;
    private ProgressBar loadingBar;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.parseColor("#090D16"));

        // Serve the exact bundled React/Tailwind MineHost web app directly from APK assets
        // (zero external server required, zero browser redirect, instant offline-ready launch)
        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#090D16"));
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setAllowFileAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        loadingBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        loadingBar.setIndeterminate(true);
        if (loadingBar.getIndeterminateDrawable() != null) {
            loadingBar.getIndeterminateDrawable().setTint(Color.parseColor("#10B981"));
        }
        FrameLayout.LayoutParams barParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(3)
        );
        barParams.gravity = Gravity.TOP;
        loadingBar.setLayoutParams(barParams);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && BUNDLED_APP_HOST.equalsIgnoreCase(uri.getHost())) {
                    String path = uri.getPath();
                    if (path == null || path.isEmpty() || "/".equals(path)) {
                        return assetLoader.shouldInterceptRequest(Uri.parse(BUNDLED_APP_URL));
                    }
                    WebResourceResponse response = assetLoader.shouldInterceptRequest(uri);
                    if (response == null && !path.contains(".")) {
                        return assetLoader.shouldInterceptRequest(Uri.parse(BUNDLED_APP_URL));
                    }
                    return response;
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                loadingBar.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                loadingBar.setVisibility(View.GONE);
                CookieManager.getInstance().flush();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase() : "";
                String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";

                // Keep all bundled MineHost app screens inside the native WebView
                if (BUNDLED_APP_HOST.equals(host)) {
                    return false;
                }

                if ("http".equals(scheme) || "https".equals(scheme)) {
                    // Open external GitHub token / Actions pages in a sleek dark overlay tab
                    openInCustomTab(uri);
                    return true;
                }

                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
                WebView.HitTestResult hit = view.getHitTestResult();
                String extra = hit != null ? hit.getExtra() : null;
                if (extra != null && (extra.startsWith("http://") || extra.startsWith("https://"))) {
                    openInCustomTab(Uri.parse(extra));
                    return false;
                }
                if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                    return false;
                }
                // Fallback temporary WebView to capture target="_blank" URL and open in Custom Tab
                final WebView tempView = new WebView(MainActivity.this);
                tempView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                        if (req != null && req.getUrl() != null) {
                            openInCustomTab(req.getUrl());
                        }
                        tempView.destroy();
                        return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(tempView);
                resultMsg.sendToTarget();
                return true;
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                try {
                    DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                    req.setMimeType(mimetype);
                    String fileName = URLUtil.guessFileName(url, contentDisposition, mimetype);
                    req.setTitle(fileName);
                    req.setDescription("Downloading from MineHost");
                    req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
                    DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    if (dm != null) {
                        dm.enqueue(req);
                        Toast.makeText(MainActivity.this, "Downloading " + fileName, Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    openInCustomTab(Uri.parse(url));
                }
            }
        });

        rootLayout.addView(webView);
        rootLayout.addView(loadingBar);
        setContentView(rootLayout);

        webView.loadUrl(BUNDLED_APP_URL);
    }

    private void openInCustomTab(Uri uri) {
        try {
            CustomTabColorSchemeParams darkColors = new CustomTabColorSchemeParams.Builder()
                    .setToolbarColor(Color.parseColor("#0B0F17"))
                    .setNavigationBarColor(Color.parseColor("#0B0F17"))
                    .build();

            CustomTabsIntent customTabsIntent = new CustomTabsIntent.Builder()
                    .setDefaultColorSchemeParams(darkColors)
                    .setShowTitle(true)
                    .build();

            customTabsIntent.launchUrl(this, uri);
        } catch (Exception e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception ignored) {
            }
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
        ));
    }
}
`;

  const stringsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${appName}</string>
</resources>
`;

  const stylesXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.MineHost" parent="android:Theme.DeviceDefault.NoActionBar">
        <item name="android:windowBackground">#090D16</item>
        <item name="android:statusBarColor">#090D16</item>
        <item name="android:navigationBarColor">#090D16</item>
    </style>
</resources>
`;

  const icLauncherBgXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#0B0F17"
        android:pathData="M0,0h108v108h-108z" />
</vector>
`;

  const icLauncherFgXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#34D399"
        android:pathData="M54,24 L80,39 L54,54 L28,39 Z" />
    <path
        android:fillColor="#059669"
        android:pathData="M28,39 L54,54 L54,84 L28,69 Z" />
    <path
        android:fillColor="#10B981"
        android:pathData="M80,39 L54,54 L54,84 L80,69 Z" />
</vector>
`;

  const adaptiveIconXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`;

  const workflowYaml = `name: Build MineHost Android APK

on:
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build-apk:
    name: Build Standalone MineHost-App.apk & Upload to GitHub Releases
    runs-on: ubuntu-latest
    timeout-minutes: 25
    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4

      - name: Set up Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: "20"

      - name: Build Exact MineHost UI Bundle for Android Assets
        env:
          VITE_STANDALONE_APK: "true"
        run: |
          npm install --no-audit --no-fund --legacy-peer-deps
          npm run build
          rm -rf android-app/app/src/main/assets
          mkdir -p android-app/app/src/main/assets
          cp -r dist/. android-app/app/src/main/assets/
          ls -lh android-app/app/src/main/assets

      - name: Set up Java 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "17"

      - name: Set up Gradle 8.7
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: "8.7"

      - name: Accept Android SDK Licenses
        run: |
          yes | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses >/dev/null 2>&1 || true

      - name: Compile Self-Contained Android APK
        working-directory: android-app
        run: |
          gradle :app:assembleDebug --no-daemon
          mkdir -p ../dist-apk
          cp app/build/outputs/apk/debug/app-debug.apk ../dist-apk/MineHost-App.apk
          ls -lh ../dist-apk/MineHost-App.apk

      - name: Upload MineHost-App.apk Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${APK_ARTIFACT_NAME}
          path: dist-apk/MineHost-App.apk
          retention-days: 30

      - name: Upload MineHost-App.apk to GitHub Releases
        continue-on-error: true
        env:
          GH_TOKEN: \${{ secrets.GITHUB_TOKEN }}
        run: |
          if gh release view "${APK_RELEASE_TAG}" >/dev/null 2>&1; then
            gh release upload "${APK_RELEASE_TAG}" dist-apk/MineHost-App.apk --clobber
          else
            gh release create "${APK_RELEASE_TAG}" dist-apk/MineHost-App.apk \\
              --title "MineHost Android App (v3.0 Standalone APK)" \\
              --notes "Self-contained MineHost Android APK with the exact web app UI bundled natively inside the APK and direct GitHub Actions control. Download MineHost-App.apk below and install on Android."
          fi
`;

  return [
    {
      path: `.github/workflows/${APK_WORKFLOW_FILENAME}`,
      content: workflowYaml,
      description: 'GitHub Actions workflow that bundles the exact MineHost React UI into MineHost-App.apk and uploads it to GitHub Releases',
    },
    {
      path: 'android-app/settings.gradle',
      content: settingsGradle,
      description: 'Gradle settings for MineHost Standalone Android APK',
    },
    {
      path: 'android-app/gradle.properties',
      content: gradleProperties,
      description: 'Gradle AndroidX properties',
    },
    {
      path: 'android-app/build.gradle',
      content: rootBuildGradle,
      description: 'Root Android Gradle Plugin 8.4.2 configuration',
    },
    {
      path: 'android-app/app/build.gradle',
      content: appBuildGradle,
      description: 'Android application module configuration (SDK 34 + WebViewAssetLoader)',
    },
    {
      path: 'android-app/app/src/main/AndroidManifest.xml',
      content: manifestXml,
      description: 'Android manifest with INTERNET permission and WebView settings',
    },
    {
      path: 'android-app/app/src/main/java/com/minehost/app/MainActivity.java',
      content: mainActivityJava,
      description: 'Standalone native Android Activity serving bundled MineHost React UI via WebViewAssetLoader',
    },
    {
      path: 'android-app/app/src/main/res/values/strings.xml',
      content: stringsXml,
      description: 'App display name resource',
    },
    {
      path: 'android-app/app/src/main/res/values/styles.xml',
      content: stylesXml,
      description: 'Dark launch screen theme',
    },
    {
      path: 'android-app/app/src/main/res/drawable/ic_launcher_background.xml',
      content: icLauncherBgXml,
      description: 'Adaptive launcher icon dark background',
    },
    {
      path: 'android-app/app/src/main/res/drawable/ic_launcher_foreground.xml',
      content: icLauncherFgXml,
      description: 'Adaptive launcher icon emerald cube foreground',
    },
    {
      path: 'android-app/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml',
      content: adaptiveIconXml,
      description: 'Adaptive Android app icon',
    },
    {
      path: 'android-app/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml',
      content: adaptiveIconXml,
      description: 'Adaptive round Android app icon',
    },
  ];
}
