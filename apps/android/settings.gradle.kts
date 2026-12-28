pluginManagement {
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

rootProject.name = "KilderAndroid"
include(":app")

// exFAT volumes create AppleDouble `._*` sidecars in build output directories,
// which breaks Android's resource parser. Keep Gradle build outputs on APFS
// when the project lives under /Volumes, or use KILDER_ANDROID_BUILD_ROOT.
val externalBuildRoot = System.getenv("KILDER_ANDROID_BUILD_ROOT")
  ?.takeIf { it.isNotBlank() }
  ?.let { file(it) }
  ?: if (rootDir.invariantSeparatorsPath.startsWith("/Volumes/")) {
    file(System.getProperty("java.io.tmpdir")).resolve("kilder-android-build")
  } else {
    null
  }
if (externalBuildRoot != null) {
  gradle.beforeProject {
    layout.buildDirectory.set(externalBuildRoot.resolve(name))
  }
}
