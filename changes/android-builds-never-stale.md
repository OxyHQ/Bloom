---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `bloom build android` never hands back the previous APK: the generated project asks Gradle to hash its inputs as each build starts (`org.gradle.vfs.watch=false`), since Bloom writes the sources just before it runs Gradle and the watcher of a daemon kept from the build before missed those writes (a changed program built "up to date"). A test builds twice with the program changed in between and holds the two APKs to differ.
- Each shrunk Android build keeps its R8 mapping beside its APK (`<Name>.mapping.txt`) and under its map id (`.bloom/dist/android/mappings/<id>.txt`, the id a crash's frames carry), so a crash of any installed build can be retraced.
