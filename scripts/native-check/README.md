# Android compilation gates

This fixture compiles the production Bloom Android source and runs its real
AndroidX dispatcher tests. The default variant resolves the unmodified published
React Native 0.88.1 AAR. The predictive variant builds React Native itself from
its official 0.88.1 npm source with the exact public-coordinator backport below;
there are no substitute API classes or mocked React Native compilation inputs.
Activity 1.11.0 matches the integrating Expo application's resolved runtime.

The source patch derives from [React Native PR #59712](https://github.com/react/react-native/pull/59712),
commit `937d913770a85ffd05edc6e73ded9129188edd31`; it also includes the separate upstream
[Hermes archive-layout fix](https://github.com/facebook/react-native/pull/59589)
required to build the released 0.88.0 and 0.88.1 sources. Written against 0.88.0, it
applies to 0.88.1 unchanged (0.88.1 touches none of its files). Its SHA-256 is
`16b6577b14184ca971fb19692930ab85936103880bf42ccbaafce8e93ccf0a51`.
This is a test fixture, excluded from the published Bloom package. Consumers need
the supported source backport and a native rebuild; shipping a JS patch alongside
a precompiled React Native AAR cannot provide these APIs.

With JDK 17+, Android SDKs 36/37, Build Tools 37.0.0 and Gradle 9.4.1 (plus NDK 27.1.12297006 and CMake 3.30.5 for the predictive variant, which builds React Native from source):

```sh
# Default compatibility; never apply the fixture patch first.
gradle -p scripts/native-check :bloom:testDebugUnitTest :stdlibNative:testDebugUnitTest --max-workers=2

# In a separate clean installation:
patch --batch --forward --fuzz=0 -p1 -d node_modules/react-native < scripts/native-check/patches/react-native-0.88.0.patch
patch --batch --forward --fuzz=0 -p1 -d node_modules/react-native-screens < scripts/native-check/patches/react-native-screens-4.30.0.patch
gradle -p scripts/native-check -Pbloom.predictiveBackEnabled=true -Prnscreens.nativeBackOwnershipEnabled=true :bloom:testDebugUnitTest :screensWithCustomAutolinkName:compileDebugKotlin :screensWithCustomAutolinkName:compileDebugJavaWithJavac --max-workers=2
```

`:stdlibNative` compiles the language stdlib's native modules
(`packages/bloom-language-compiler/stdlib/Bloom/Native/`, without their React Native
module classes) and runs their Robolectric tests. BloomStorage's: an app moving from a
`--with-expo` build to Bloom's own modules keeps its `@Model` records, `KeyValueStore` and
`SecureStore` secrets. Robolectric has no Android Keystore, so the test installs an in-memory one.
BloomVideo's: a release build's bundled video (a `res/raw` name) opens as the APK's resource.

Callback tests cover cancellation, completion acknowledgement, invalidation and
rapid overlapping gestures. They do not replace device validation of retained
page drawing, platform IME priority or system-home preview.

## Declared minimum React Native compatibility

The `legacy` fixture uses the official React Native 0.73.0 template's versions:
JDK 17, Gradle 8.3, AGP 8.1.1, Kotlin 1.8.0, compile SDK 34 and host min SDK 21.
It resolves the actual published React Native 0.73.0 AAR, compiles the production
default sources, and checks the merged library manifest retains the host's API 21
floor. No native predictive source or RN API substitution is used in this gate.
The new host remains opt-in and requires the newer patched source build above.

```sh
gradle -p scripts/native-check/legacy :bloom:compileDebugKotlin :bloom:processDebugManifest
python3 scripts/native-check/legacy/verify-manifest.py
```

Use Gradle 8.3 and JDK 17 for this fixture; Kotlin 1.8.0 does not support JDK 21's
default JVM target. Install platform 34 and Build Tools 33.0.1 (AGP default) / 34.0.0.

## Screens capability and actual source compilation

The predictive fixture also compiles official React Native Screens 4.30.1 with
the ownership adapter from [Screens PR #5118](https://github.com/software-mansion/react-native-screens/pull/5118),
commit `76cfa7b`.
The exact fixture backport SHA-256 is
`5b4e3d2eb483c5c4fca1b96abf17f11eabef45aa572b08b38bdd9df80670daf0`.
It excludes Mention's unrelated root-replacement changes. The real Screens
project deliberately has a custom Gradle name; its actual public marker satisfies
Bloom's build contract. A minimal host application initializes the official React
Gradle plugin, which generates Screens' native specifications from its real sources.
The public settings plugin consumes an empty autolinking dependency list because
this fixture explicitly includes both libraries in settings; it does not generate
or compile an application package list. No substitute Screens or React Native
classes are compiled.

`python3 scripts/native-check/test-capability-contract.py` separately exercises
the production Gradle validator with small metadata fixtures: default absence,
opted absence, renamed publisher, disabled support, unsupported versions, wrong
types and duplicate publishers. These are contract tests, not runtime substitutes.

The opted gate also mounts the actual production host in a resumed AndroidX
activity, with real React contexts and the public coordinator. After the normal
gate passes, `verify-host-regression.py` restores the original tag-zero exclusion
temporarily and requires the named host assertion to fail. It restores production
source in `finally` and reruns the same test successfully. Compiler failures,
missing reports and other exception types do not count as a killed regression.
