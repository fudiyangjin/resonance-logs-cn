//! Market end to end, client side: the real market client against a real
//! bptimer server. Driven by `scripts/e2e/market.mjs`, between the window's
//! export and import phases (`src/lib/share/market.e2e.test.ts`): it reads the
//! exported bundles from `MARKET_E2E_DIR`, publishes them as a public share
//! (two versions, with a screenshot), has a moderator approve it, plays a
//! second player who browses, likes and imports: it opens each version the
//! way the wizard does (no audio), fetches every clip by hash and checks it is
//! the published one, and writes the opened bundles back for the window to
//! import. At the end a moderator purges the share.

//!
//! Ignored unless run by the script (it needs the server):
//! `MARKET_E2E_ORIGIN`, `MARKET_E2E_ADMIN`, `MARKET_E2E_ADMIN_TOKEN`, `MARKET_E2E_DIR`.

use std::path::{Path, PathBuf};

use base64::Engine as _;
use serde_json::{Value, json};

use super::client::{MarketEditPatch, MarketService, PublishRequest};
use super::public::{BrowseQuery, MarketImageRef, MarketLanguage};
use super::tokens::{MemoryTokens, Tokens};

struct Env {
    origin: String,
    admin: String,
    admin_token: String,
    dir: PathBuf,
}

fn env() -> Env {
    let var = |name: &str| std::env::var(name).unwrap_or_else(|_| panic!("{name} is not set"));
    Env {
        origin: var("MARKET_E2E_ORIGIN"),
        admin: var("MARKET_E2E_ADMIN"),
        admin_token: var("MARKET_E2E_ADMIN_TOKEN"),
        dir: PathBuf::from(var("MARKET_E2E_DIR")),
    }
}

fn read(dir: &Path, name: &str) -> String {
    std::fs::read_to_string(dir.join(name)).unwrap_or_else(|e| panic!("{name}: {e}"))
}

fn write(dir: &Path, name: &str, text: &str) {
    std::fs::write(dir.join(name), text).unwrap_or_else(|e| panic!("{name}: {e}"));
}

/// Opens a version like the details page and the import wizard (clips with a
/// hash but no bytes), checks every clip downloads as exported in
/// `bundle-{rev}.json`, and writes the opened bundle to `opened-{rev}.json`.
async fn open_version(market: &MarketService, dir: &Path, rev: &str, bundle_sha: &str) {
    let text = market.open(bundle_sha).await.unwrap();
    let opened: Value = serde_json::from_str(&text).unwrap();
    let sent: Value = serde_json::from_str(&read(dir, &format!("bundle-{rev}.json"))).unwrap();
    let assets = opened["assets"].as_array().unwrap();
    assert_eq!(assets.len(), sent["assets"].as_array().unwrap().len());
    for (asset, exported) in assets.iter().zip(sent["assets"].as_array().unwrap()) {
        assert_eq!(asset["data"], "");
        let bytes = market
            .blob(asset["sha256"].as_str().unwrap())
            .await
            .unwrap();
        assert_eq!(
            base64::engine::general_purpose::STANDARD.encode(bytes),
            exported["data"].as_str().unwrap()
        );
    }
    write(dir, &format!("opened-{rev}.json"), &text);
}

/// A still lossy WebP of `width` × `height`: header only, the server never
/// decodes pictures (the window's canvas makes real ones).
fn webp(width: u16, height: u16, seed: u8) -> Vec<u8> {
    let mut body = vec![0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a];
    body.extend_from_slice(&width.to_le_bytes());
    body.extend_from_slice(&height.to_le_bytes());
    body.extend(std::iter::repeat_n(seed, 22));
    let mut out = b"RIFF".to_vec();
    out.extend_from_slice(&u32::try_from(12 + body.len()).unwrap().to_le_bytes());
    out.extend_from_slice(b"WEBPVP8 ");
    out.extend_from_slice(&u32::try_from(body.len()).unwrap().to_le_bytes());
    out.extend_from_slice(&body);
    out
}

fn publish_request(
    dir: &Path,
    rev: &str,
    listing_id: Option<String>,
    key: &str,
    images: Vec<MarketImageRef>,
) -> PublishRequest {
    let facets: Value = serde_json::from_str(&read(dir, "facets.json")).unwrap();
    let domains = facets["domains"]
        .as_array()
        .unwrap()
        .iter()
        .map(|d| d.as_str().unwrap().to_string())
        .collect();
    PublishRequest {
        listing_id,
        bundle_json: read(dir, &format!("bundle-{rev}.json")),
        manifest_json: read(dir, &format!("manifest-{rev}.json")),
        title: "E2E 方案".into(),
        summary: "端到端测试".into(),
        changelog: if rev == "v1" {
            String::new()
        } else {
            "改了撞球，加了新机制".into()
        },
        idempotency_key: key.into(),
        visibility: Some("public".into()),
        tags: vec!["E2E".into(), "S4".into()],
        spec_cfg_id: None,
        language: MarketLanguage::JaJp,
        class_key: None,
        domains,
        images,
    }
}

async fn admin_post(env: &Env, path: &str, note: &str) -> Value {
    let response = reqwest::Client::new()
        .post(format!("{}{path}", env.admin))
        .bearer_auth(&env.admin_token)
        .json(&json!({ "note": note }))
        .send()
        .await
        .expect("admin listener");
    assert!(
        response.status().is_success(),
        "{path}: {}",
        response.status()
    );
    response.json().await.unwrap()
}

fn search(q: &str) -> BrowseQuery {
    BrowseQuery {
        q: q.into(),
        spec_cfg_id: None,
        domain: Some("monster".into()),
        language: None,
        sort: "hot".into(),
        offset: 0,
    }
}

#[tokio::test]
#[ignore = "needs a running bptimer server; run scripts/e2e/market.mjs"]
async fn market_round_trip_through_the_server() {
    let env = env();
    let market = MarketService::for_origin(&env.origin);
    let author = MemoryTokens::default();
    let reader = MemoryTokens::default();
    assert!(
        market.info().await.unwrap().public,
        "the server must run with MARKET_PUBLIC=on"
    );

    // The author adds a screenshot and publishes; a retry after a lost answer
    // reuses the key and publishes nothing new.
    let image = market
        .upload_image(&author, &webp(1920, 1080, 7), &webp(480, 270, 7))
        .await
        .unwrap();
    let request = |key: &str| publish_request(&env.dir, "v1", None, key, vec![image.clone()]);
    let first = market.publish(&author, request("e2e-v1")).await.unwrap();
    assert_eq!(first.review, "pending");
    let again = market.publish(&author, request("e2e-v1")).await.unwrap();
    assert_eq!((again.id.as_str(), again.rev), (first.id.as_str(), 1));
    assert_eq!(market.mine(&author).await.unwrap().len(), 1);

    // Waiting for review: the code works, the market does not list it.
    assert_eq!(market.lookup(&first.code).await.unwrap().title, "E2E 方案");
    assert!(
        market
            .browse(&reader, &search("e2e"))
            .await
            .unwrap()
            .items
            .is_empty()
    );
    let approved = admin_post(
        &env,
        &format!("/v1/admin/market/listings/{}/approve", first.id),
        "",
    )
    .await;
    assert_eq!(approved["review"], "approved");

    // Another player finds it by tag, likes it, opens it and imports it.
    let reader_token = reader
        .token(&reqwest::Client::new(), market.endpoints())
        .await
        .unwrap();
    assert!(!reader_token.is_empty());
    let page = market.browse(&reader, &search("s4 e2e")).await.unwrap();
    assert_eq!(page.items.len(), 1);
    let card = &page.items[0];
    assert_eq!(
        (card.id.as_str(), card.liked),
        (first.id.as_str(), Some(false))
    );
    assert_eq!((card.item_count > 0, card.clip_count), (true, 1));
    assert_eq!(card.language, MarketLanguage::JaJp);
    for (language, found) in [(MarketLanguage::JaJp, 1), (MarketLanguage::ZhCn, 0)] {
        let query = BrowseQuery {
            language: Some(language),
            ..search("s4 e2e")
        };
        let page = market.browse(&reader, &query).await.unwrap();
        assert_eq!(page.items.len(), found, "{language:?}");
    }
    assert_eq!(
        card.cover.as_ref().map(|c| c.thumb.as_str()),
        Some(image.thumb.as_str())
    );
    let liked = market.like(&reader, &card.id, true).await.unwrap();
    assert_eq!((liked.likes, liked.liked), (1, true));
    let listing = market.lookup(&card.code).await.unwrap();
    assert_eq!(
        listing
            .images
            .iter()
            .map(|i| (i.width, i.height))
            .collect::<Vec<_>>(),
        [(1920, 1080)]
    );
    write(
        &env.dir,
        "listing-v1.json",
        &serde_json::to_string(&listing).unwrap(),
    );
    open_version(&market, &env.dir, "v1", &listing.bundle_sha).await;
    market
        .record_import(&reader, &listing.id, listing.rev)
        .await
        .unwrap();

    // The author names themself and publishes version 2 under the same code.
    let profile = market.set_nickname(&author, "E2E作者").await.unwrap();
    assert_eq!(profile.nickname.as_deref(), Some("E2E作者"));
    let second = market
        .publish(
            &author,
            publish_request(&env.dir, "v2", Some(first.id.clone()), "e2e-v2", Vec::new()),
        )
        .await
        .unwrap();
    assert_eq!((second.code.as_str(), second.rev), (first.code.as_str(), 2));
    // Only the latest version keeps its files.
    let old = market.open(&listing.bundle_sha).await.unwrap_err();
    assert_eq!(old.status, Some(404), "{old:?}");

    // The reader's update check sees it; the new version opens.
    let latest = market
        .latest(std::slice::from_ref(&first.id))
        .await
        .unwrap();
    assert_eq!(latest[0].rev, 2);
    let listing = market.lookup(&first.code).await.unwrap();
    assert_eq!(
        (listing.rev, listing.nickname.as_deref(), listing.language),
        (2, Some("E2E作者"), MarketLanguage::JaJp)
    );
    write(
        &env.dir,
        "listing-v2.json",
        &serde_json::to_string(&listing).unwrap(),
    );
    open_version(&market, &env.dir, "v2", &listing.bundle_sha).await;

    // What the author sees, and an edit that stays public without a new review.
    let mine = market.mine(&author).await.unwrap();
    assert_eq!(mine.len(), 1);
    let own = &mine[0];
    assert_eq!(
        (own.review.as_deref(), own.imports, own.likes),
        (Some("approved"), 1, 1)
    );
    let patch = MarketEditPatch {
        title: "E2E 方案（改名）".into(),
        summary: own.summary.clone(),
        tags: own.tags.clone(),
        spec_cfg_id: None,
        language: MarketLanguage::EnUs,
        visibility: None,
        images: None,
    };
    let edited = market.edit(&author, &own.id, patch).await.unwrap();
    assert_eq!(
        (
            edited.title.as_str(),
            edited.review.as_deref(),
            edited.language
        ),
        ("E2E 方案（改名）", Some("approved"), MarketLanguage::EnUs)
    );
    let page = market.browse(&reader, &search("改名")).await.unwrap();
    assert_eq!(page.items.len(), 1);
    assert_eq!(page.items[0].liked, Some(true));
    assert_eq!(edited.images.len(), 1, "a text edit keeps the screenshots");

    // A moderator purges it: gone for everyone, files included.
    let purged = admin_post(
        &env,
        &format!("/v1/admin/market/listings/{}/purge", first.id),
        "E2E 清理",
    )
    .await;
    assert_eq!(purged["state"], "purged");
    assert_eq!(
        market.lookup(&first.code).await.unwrap_err().status,
        Some(410)
    );
    let latest = market
        .latest(std::slice::from_ref(&first.id))
        .await
        .unwrap();
    assert_eq!(latest[0].state, "purged");
    assert!(market.mine(&author).await.unwrap().is_empty());
}
