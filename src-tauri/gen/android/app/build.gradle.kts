import groovy.json.JsonSlurper
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("rust")
}

// The app version lives in package.json: 0.2.0 → versionName "0.2.0".
// versionCode: CI sets OPENDOIST_BUILD_NUMBER (the build's run number), so every build of main
// installs over the one before, even when package.json was not bumped for a release.
// Local builds use the version itself: 0.2.0 → 200.
val appVersion = (JsonSlurper().parse(file("../../../../package.json")) as Map<*, *>)["version"] as String
val (vMajor, vMinor, vPatch) = appVersion.split(".").map { it.takeWhile(Char::isDigit).ifEmpty { "0" }.toInt() }
val buildNumber = System.getenv("OPENDOIST_BUILD_NUMBER")?.ifEmpty { null }
val keystore: String? = System.getenv("ANDROID_KEYSTORE_FILE")?.ifEmpty { null }

android {
    compileSdk = 36
    namespace = "app.opendoist.client"
    defaultConfig {
        applicationId = "app.opendoist.client"
        minSdk = 23
        // From 37 on Android asks the user before an app may reach servers on the home network.
        targetSdk = 35
        versionCode = buildNumber?.let { 10000 + it.toInt() } ?: (vMajor * 10000 + vMinor * 100 + vPatch)
        versionName = appVersion
    }
    // The permanent release key comes from the environment (GitHub secrets in CI; see
    // README). Without it a release build falls back to the debug key.
    signingConfigs {
        if (keystore != null) {
            create("release") {
                storeFile = file(keystore)
                storeType = "pkcs12"
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: "opendoist"
                keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD") // PKCS#12: one password
            }
        }
    }
    buildTypes {
        getByName("debug") {
            isJniDebuggable = true
            packaging {
                jniLibs.keepDebugSymbols.add("*/*/*.so")
            }
        }
        getByName("release") {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName(if (keystore != null) "release" else "debug")
        }
    }
    testOptions {
        unitTests.isIncludeAndroidResources = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        buildConfig = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget = JvmTarget.JVM_17
    }
}

rust {
    rootDirRel = "../../../"
}

dependencies {
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.appcompat:appcompat:1.7.1")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.lifecycle:lifecycle-process:2.10.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.14.1")
    testImplementation("androidx.test.ext:junit:1.2.1")
}

apply(from = file("tauri.build.gradle.kts"))
