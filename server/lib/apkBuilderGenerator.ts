import type { GeneratedRepoFile } from './minecraftGenerator';

export const APK_WORKFLOW_FILENAME = 'build-minehost-apk.yml';
export const APK_ARTIFACT_NAME = 'minehost-android-apk';

export function validateApkAppUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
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
  appUrl: string;
  appName?: string;
}): GeneratedRepoFile[] {
  const appUrl = validateApkAppUrl(params.appUrl);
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

def targetAppUrl = project.hasProperty("MINEHOST_APP_URL") ? project.property("MINEHOST_APP_URL").toString() : ${JSON.stringify(appUrl)}

android {
    namespace 'com.minehost.app'
    compileSdk 34

    defaultConfig {
        applicationId "com.minehost.app"
        minSdk 26
        targetSdk 34
        versionCode 1
        versionName "1.0.0"
        buildConfigField "String", "MINEHOST_APP_URL", "\\"\${targetAppUrl}\\""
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
    implementation 'androidx.browser:browser:1.8.0'
}
`;

  const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />

    <queries>
        <intent>
            <action android:name="android.support.customtabs.action.CustomTabsService" />
        </intent>
    </queries>

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.MineHost">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTask">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;

  const mainActivityJava = `package com.minehost.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.browser.customtabs.CustomTabColorSchemeParams;
import androidx.browser.customtabs.CustomTabsIntent;

public class MainActivity extends Activity {
    private boolean launchedOnce = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#0B0F17"));
        int pad = dp(28);
        root.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText(getString(R.string.app_name));
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);

        TextView subtitle = new TextView(this);
        subtitle.setText("Minecraft Java & Bedrock Control App\\nGoogle Sign-In & Friends Access Enabled");
        subtitle.setTextColor(Color.parseColor("#94A3B8"));
        subtitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        subtitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        subParams.topMargin = dp(10);
        subParams.bottomMargin = dp(28);
        subtitle.setLayoutParams(subParams);

        Button openBtn = new Button(this);
        openBtn.setText("Open MineHost App");
        openBtn.setTextColor(Color.WHITE);
        openBtn.setAllCaps(false);
        openBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        openBtn.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#059669"));
        bg.setCornerRadius(dp(14));
        openBtn.setBackground(bg);
        openBtn.setPadding(dp(28), dp(14), dp(28), dp(14));
        openBtn.setOnClickListener(v -> openMineHost());

        root.addView(title);
        root.addView(subtitle);
        root.addView(openBtn);
        setContentView(root);

        if (!launchedOnce) {
            launchedOnce = true;
            openMineHost();
        }
    }

    private void openMineHost() {
        Uri uri = Uri.parse(BuildConfig.MINEHOST_APP_URL);
        try {
            CustomTabColorSchemeParams darkColors = new CustomTabColorSchemeParams.Builder()
                    .setToolbarColor(Color.parseColor("#0B0F17"))
                    .setNavigationBarColor(Color.parseColor("#0B0F17"))
                    .build();

            CustomTabsIntent customTabsIntent = new CustomTabsIntent.Builder()
                    .setDefaultColorSchemeParams(darkColors)
                    .setUrlBarHidingEnabled(true)
                    .setShowTitle(false)
                    .setShareState(CustomTabsIntent.SHARE_STATE_ON)
                    .build();

            customTabsIntent.launchUrl(this, uri);
        } catch (Exception e) {
            Intent fallback = new Intent(Intent.ACTION_VIEW, uri);
            startActivity(fallback);
        }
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
        <item name="android:windowBackground">#0B0F17</item>
        <item name="android:statusBarColor">#0B0F17</item>
        <item name="android:navigationBarColor">#0B0F17</item>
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
    inputs:
      app_url:
        description: "Live MineHost App HTTPS URL"
        required: false
        default: ${JSON.stringify(appUrl)}

permissions:
  contents: read

jobs:
  build-apk:
    name: Compile Android APK (MineHost-App.apk)
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4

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

      - name: Build Debug-Signed Android APK
        working-directory: android-app
        env:
          TARGET_APP_URL: \${{ inputs.app_url || '${appUrl.replace(/'/g, "''")}' }}
        run: |
          gradle :app:assembleDebug -PMINEHOST_APP_URL="$TARGET_APP_URL" --no-daemon
          mkdir -p ../dist-apk
          cp app/build/outputs/apk/debug/app-debug.apk ../dist-apk/MineHost-App.apk
          ls -lh ../dist-apk/MineHost-App.apk

      - name: Upload MineHost-App.apk Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${APK_ARTIFACT_NAME}
          path: dist-apk/MineHost-App.apk
          retention-days: 30
`;

  return [
    {
      path: `.github/workflows/${APK_WORKFLOW_FILENAME}`,
      content: workflowYaml,
      description: 'GitHub Actions workflow that compiles an installable MineHost-App.apk',
    },
    {
      path: 'android-app/settings.gradle',
      content: settingsGradle,
      description: 'Gradle settings for MineHost Android APK',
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
      description: 'Android application module configuration (SDK 34 + Chrome Custom Tabs)',
    },
    {
      path: 'android-app/app/src/main/AndroidManifest.xml',
      content: manifestXml,
      description: 'Android manifest with INTERNET permission and Custom Tabs query',
    },
    {
      path: 'android-app/app/src/main/java/com/minehost/app/MainActivity.java',
      content: mainActivityJava,
      description: 'Native launcher Activity opening MineHost with full Google Sign-In & GitHub OAuth support',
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
