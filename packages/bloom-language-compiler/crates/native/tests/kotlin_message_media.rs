//! Photos in a bubble on the Kotlin backend: `ImageMessage(…)` (a photo, or the album of a list) and `.mediaFit(…)` on a `MessageBubble`.

use std::path::PathBuf;

fn emit(tag: &str, source: &str) -> String {
    let root = std::env::temp_dir().join(format!("bloom-native-media-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Media");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Media\",\n  platforms: [.android(26)],\n  targets: [.module(\"Media\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Media.bloom"), source).expect("source");
    let app = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

/// A photo, its aspect ratio when it is known, an album of a list, and what each is in the bubble.
#[test]
fn a_message_takes_photos_and_a_media_fit() {
    let text = emit(
        "bubble",
        "public struct Thread: View {\n  let photos: [String]\n  public var body: some View {\n    VStack {\n      \
         MessageBubble(\"outgoing\", ImageMessage(\"file:///photo.jpg\"), \"Look\").mediaFit(.bleed)\n      \
         MessageBubble(\"incoming\", ImageMessage(\"content://media/1\", 0.5)).mediaFit(.inset)\n      \
         MessageBubble(\"incoming\", ImageMessage(photos)).mediaFit(.bare)\n    }\n  }\n}\n",
    );
    assert!(text.contains("ImageMessage(sources = listOf(\"file:///photo.jpg\"))"), "{text}");
    assert!(
        text.contains("ImageMessage(sources = listOf(\"content://media/1\"), aspectRatio = (0.5).toFloat())"),
        "{text}"
    );
    assert!(text.contains("ImageMessage(sources = photos)"), "{text}");
    for fit in ["bleed", "inset", "bare"] {
        assert!(text.contains(&format!("mediaFit = MessageMediaFit.{fit}")), "{fit}: {text}");
    }
}

fn read(path: PathBuf) -> String {
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

/// The geometry is React Native's (`src/message-media/shared.ts`): the same numbers in the same words, so a change to one is seen in the other.
#[test]
fn the_albums_geometry_is_react_natives() {
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let shared = read(manifest.join("../../../../src/message-media/shared.ts"));
    let kotlin = read(manifest.join("runtime/android/so/oxy/bloom/ui/MessageMedia.kt"));
    let number = |source: &str, name: &str| -> String {
        let at = source.find(name).unwrap_or_else(|| panic!("{name} is not in the source"));
        source[at + name.len()..]
            .trim_start_matches([' ', '=', ':'])
            .chars()
            .take_while(|c| c.is_ascii_digit() || *c == '.')
            .collect()
    };
    for (rn, ours) in [
        ("export const MESSAGE_MEDIA_WIDTH", "const val WIDTH"),
        ("export const MESSAGE_MEDIA_RADIUS", "const val RADIUS"),
        ("export const ALBUM_GAP", "const val GAP"),
        ("export const MAX_ALBUM_TILES", "const val MAX_TILES"),
    ] {
        assert_eq!(number(&shared, rn), number(&kotlin, ours), "{rn}");
    }
    // The frame's height as a fraction of its width, per row count.
    assert!(shared.contains("{ 1: 0.5, 2: 0.75, 3: 0.94 }"), "the frame ratios of shared.ts changed");
    assert!(kotlin.contains("mapOf(1 to 0.5, 2 to 0.75, 3 to 0.94)"), "{kotlin}");
    // The photo's own aspect ratio and ceiling (`ImageMessage`'s defaults).
    let image = read(manifest.join("../../../../src/message-media/ImageMessage.tsx"));
    assert_eq!(number(&image, "aspectRatio ="), number(&kotlin, "const val SINGLE_ASPECT"));
    assert_eq!(number(&image, "maxHeight ="), number(&kotlin, "const val SINGLE_MAX_HEIGHT"));
    // The rows of an album: one row to 2 tiles, two to 6, three beyond.
    assert!(shared.contains("count <= 2 ? 1 : count <= 6 ? 2 : 3"));
    assert!(kotlin.contains("if (count <= 2) 1 else if (count <= 6) 2 else 3"));
}

/// A `content:` URL is a source (a picked photo), as `file:` is.
#[test]
fn an_image_source_may_be_a_content_url() {
    let sources = read(
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("runtime/android/so/oxy/bloom/ui/ImageSources.kt"),
    );
    assert!(sources.contains("value.startsWith(\"content:\")"), "{sources}");
}
