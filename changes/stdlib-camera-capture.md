---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `PhotoPicker.pick(source: .camera)` (`.videoCamera`, `Media.bloom`'s `MediaSource`): a photo (a video) the system's camera takes now, given as a pick. Android starts the camera app with `TakePicture` (`CaptureVideo`) into a file of the app's cache, shared through a `FileProvider` the build declares only for an app that picks media (`<applicationId>.bloom-files`, `res/xml/bloom_files.xml`), and asks for CAMERA first when the app declares it; the web asks its file input for the camera (`capture="environment"`), which a phone's browser opens its camera for and a desktop's answers with the file dialog. None when the person backs out.
