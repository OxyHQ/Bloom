//! BloomUI's listing cards and shelves (`ui/Sources/Listing`) drawn on the DOM with no B0960. They are composed of Bloom's nodes and
//! BloomUI's page dots (`ui/Sources/Carousel`): the card's photos a `Pager` under a layer of its controls laid over it from outside its
//! link, its grid Bloom's `Grid`, a shelf's row a sideways `ScrollArea`, every skeleton Bloom's `Skeleton`. All in flow: no offset,
//! margin, absolute box or stacking order.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const UI: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ui/Sources");

/// The two modules as BloomUI declares them, copied into a package of their own (one for each file: the tests run side by side).
fn package(file: &str) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom-listing").join(file);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.web],\n  targets: [\n    .module(\"Carousel\"),\n    .module(\"Listing\", dependencies: [\"Carousel\"]),\n  ]\n)\n",
    )
    .unwrap();
    for module in ["Carousel", "Listing"] {
        let to = root.join("Sources").join(module);
        std::fs::create_dir_all(&to).unwrap();
        for file in std::fs::read_dir(Path::new(UI).join(module)).unwrap() {
            let file = file.unwrap().path();
            std::fs::copy(&file, to.join(file.file_name().unwrap())).unwrap();
        }
    }
    root
}

/// One file of the module compiled for the web, on a thread with a main thread's stack (the checker recurses deep on a long file).
fn compiled(file: &str) -> bloom_lang::Output {
    let path = package(file).join("Sources").join("Listing").join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    let options = Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() };
    std::thread::Builder::new()
        .stack_size(16 * 1024 * 1024)
        .spawn(move || compile(&source, &path.to_string_lossy(), &options))
        .unwrap()
        .join()
        .unwrap()
}

fn in_flow(file: &str, out: &bloom_lang::Output) {
    assert!(out.diagnostics.is_empty(), "{file}: {:#?}", out.diagnostics);
    for out_of_flow in ["m$offset", "m$position", "m$zIndex", "m$margin", "m$shadow"] {
        assert!(!out.code.contains(out_of_flow), "{file} {out_of_flow}: {}", out.code);
    }
}

#[test]
fn the_listing_card_pages_its_photos_under_a_layer_of_controls_beside_its_link() {
    let out = compiled("ListingCard.bloom");
    in_flow("ListingCard.bloom", &out);
    assert!(out.code.contains("export function ListingCard("), "{}", out.code);
    assert!(out.code.contains("export function ListingFavoriteButton("), "{}", out.code);
    assert!(out.code.contains("export function ListingCardSkeleton("), "{}", out.code);
    // The photos are a pager, the dots BloomUI's, the card one link with its long press, the controls an overlay over it.
    // `Pager($page, count) { … }` is the pager that draws only the pages near the one in front.
    assert!(out.code.contains("PagerPages("), "{}", out.code);
    assert!(out.code.contains("PageDots("), "{}", out.code);
    assert!(out.code.contains("m$link("), "{}", out.code);
    assert!(out.code.contains("m$onLongPress("), "{}", out.code);
    assert!(out.code.contains("m$overlay("), "{}", out.code);
    assert!(out.code.contains("m$allowsHitTesting("), "{}", out.code);
    assert!(out.code.contains("Skeleton("), "{}", out.code);
}

#[test]
fn the_grid_and_the_shelf_are_blooms_grid_and_a_sideways_scroll() {
    let grid = compiled("ListingCardGrid.bloom");
    in_flow("ListingCardGrid.bloom", &grid);
    assert!(grid.code.contains("export function ListingCardGrid("), "{}", grid.code);
    assert!(grid.code.contains("Grid("), "{}", grid.code);
    assert!(grid.code.contains("m$minCellWidth("), "{}", grid.code);
    let shelf = compiled("Shelf.bloom");
    in_flow("Shelf.bloom", &shelf);
    assert!(shelf.code.contains("export function Shelf("), "{}", shelf.code);
    assert!(shelf.code.contains("export function ShelfSkeleton("), "{}", shelf.code);
    assert!(shelf.code.contains("ScrollArea("), "{}", shelf.code);
    let wishlist = compiled("WishlistCard.bloom");
    in_flow("WishlistCard.bloom", &wishlist);
    assert!(wishlist.code.contains("export function WishlistCard("), "{}", wishlist.code);
    assert!(wishlist.code.contains("m$link("), "{}", wishlist.code);
    let parts = compiled("ListingParts.bloom");
    in_flow("ListingParts.bloom", &parts);
}
