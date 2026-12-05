//! The public market: browsing approved shares, likes, the author nickname
//! and update checks for imported shares (`docs/MARKET_PROTOCOL.md`).
//! Reading never registers a token; only liking and naming yourself do.

use std::collections::BTreeMap;

use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::json;
use specta::Type;

use super::client::{MarketService, read_json};
use super::error::{MarketError, code};
use super::tokens::Tokens;

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarketInfo {
    /// The server lets authors make shares public and players browse them.
    pub public: bool,
    /// Prefix of a blob's address (`{blobBase}{sha}`): the window shows
    /// screenshots and plays single clips from it, through the web view's
    /// own cache (nothing is written by the app).
    pub blob_base: String,
}

#[derive(Debug, Deserialize)]
struct ServerInfo {
    public: bool,
}

/// A screenshot of a public share: the picture and its card thumbnail
/// (blob shas) and the picture's size.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarketImage {
    pub full: String,
    pub thumb: String,
    pub width: i64,
    pub height: i64,
}

/// An uploaded screenshot, as a share names it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarketImageRef {
    pub full: String,
    pub thumb: String,
}

/// The language a share's own text (title, description, custom voice text)
/// is written in; spelled like the app's interface languages.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum MarketLanguage {
    #[serde(rename = "zh-CN")]
    ZhCn,
    #[serde(rename = "en-US")]
    EnUs,
    #[serde(rename = "ja-JP")]
    JaJp,
}

impl MarketLanguage {
    /// The wire spelling.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::ZhCn => "zh-CN",
            Self::EnUs => "en-US",
            Self::JaJp => "ja-JP",
        }
    }
}

#[derive(Debug, Clone, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BrowseQuery {
    /// Words that must all match (title, description, tags, item names, nickname).
    pub q: String,
    /// Shares for this spec plus shares for every spec; `None`: any.
    pub spec_cfg_id: Option<i64>,
    /// `skill`, `monster`, `live` or `damage`; `None`: any.
    pub domain: Option<String>,
    /// `None`: any language.
    pub language: Option<MarketLanguage>,
    /// `hot`, `new`, `imports` or `likes`.
    pub sort: String,
    pub offset: i64,
}

impl BrowseQuery {
    fn pairs(&self) -> Vec<(&'static str, String)> {
        let mut pairs = vec![
            ("sort", self.sort.clone()),
            ("offset", self.offset.to_string()),
        ];
        if !self.q.trim().is_empty() {
            pairs.push(("q", self.q.trim().to_string()));
        }
        if let Some(spec) = self.spec_cfg_id {
            pairs.push(("spec", spec.to_string()));
        }
        if let Some(domain) = self.domain.as_deref().filter(|d| !d.is_empty()) {
            pairs.push(("domain", domain.to_string()));
        }
        if let Some(language) = self.language {
            pairs.push(("lang", language.as_str().to_string()));
        }
        pairs
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarketCard {
    pub id: String,
    pub code: String,
    pub display_code: String,
    pub title: String,
    pub summary: String,
    pub author: String,
    pub nickname: Option<String>,
    pub tags: Vec<String>,
    pub spec_cfg_id: Option<i64>,
    pub language: MarketLanguage,
    pub domains: Vec<String>,
    /// Items per kind id.
    pub kinds: BTreeMap<String, i64>,
    pub rev: i64,
    pub item_count: i64,
    pub voice_bindings: i64,
    pub clip_count: i64,
    pub whole: bool,
    pub min_app: String,
    pub imports: i64,
    pub likes: i64,
    /// `None` when this install has no token yet.
    pub liked: Option<bool>,
    /// The first screenshot.
    pub cover: Option<MarketImage>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Deserialize)]
struct ServerCard {
    id: String,
    code: String,
    display_code: String,
    title: String,
    summary: String,
    author: String,
    #[serde(default)]
    nickname: Option<String>,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    spec_cfg_id: Option<i64>,
    language: MarketLanguage,
    #[serde(default)]
    domains: Vec<String>,
    #[serde(default)]
    kinds: BTreeMap<String, i64>,
    rev: i64,
    #[serde(default)]
    item_count: i64,
    #[serde(default)]
    voice_bindings: i64,
    #[serde(default)]
    clip_count: i64,
    #[serde(default)]
    whole: bool,
    min_app: String,
    imports: i64,
    likes: i64,
    #[serde(default)]
    liked: Option<bool>,
    #[serde(default)]
    cover: Option<MarketImage>,
    created_at: i64,
    updated_at: i64,
}

impl From<ServerCard> for MarketCard {
    fn from(c: ServerCard) -> Self {
        Self {
            id: c.id,
            code: c.code,
            display_code: c.display_code,
            title: c.title,
            summary: c.summary,
            author: c.author,
            nickname: c.nickname,
            tags: c.tags,
            spec_cfg_id: c.spec_cfg_id,
            language: c.language,
            domains: c.domains,
            kinds: c.kinds,
            rev: c.rev,
            item_count: c.item_count,
            voice_bindings: c.voice_bindings,
            clip_count: c.clip_count,
            whole: c.whole,
            min_app: c.min_app,
            imports: c.imports,
            likes: c.likes,
            liked: c.liked,
            cover: c.cover,
            created_at: c.created_at,
            updated_at: c.updated_at,
        }
    }
}

#[derive(Debug, Clone, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BrowsePage {
    pub items: Vec<MarketCard>,
    /// Offset of the next page; `None` on the last one.
    pub next_offset: Option<i64>,
}

#[derive(Debug, Deserialize)]
struct ServerPage {
    items: Vec<ServerCard>,
    #[serde(default)]
    next_offset: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LikeState {
    pub likes: i64,
    pub liked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct MarketProfile {
    /// Public author id; `None` until this install first publishes or sets a nickname.
    pub author: Option<String>,
    pub nickname: Option<String>,
}

/// The newest version of a share an install imported from. Ids the server
/// no longer knows are left out.
#[derive(Debug, Clone, Serialize, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct LatestRev {
    pub id: String,
    pub rev: i64,
    /// `active`, `hidden`, `deleted` or `purged` (removed by a moderator).
    pub state: String,
    pub visibility: String,
}

impl MarketService {
    pub async fn info(&self) -> Result<MarketInfo, MarketError> {
        let url = self.endpoints().market_info();
        let response = self.send(true, |http| http.get(&url)).await?;
        let info: ServerInfo = read_json(response).await?;
        Ok(MarketInfo {
            public: info.public,
            blob_base: self.endpoints().market_blob(""),
        })
    }

    /// One page of approved public shares; with a stored token each card says
    /// whether this install liked it.
    pub async fn browse(
        &self,
        tokens: &impl Tokens,
        query: &BrowseQuery,
    ) -> Result<BrowsePage, MarketError> {
        let url = reqwest::Url::parse_with_params(&self.endpoints().market_browse(), query.pairs())
            .map_err(|e| MarketError::local(code::INTERNAL, e.to_string()))?;
        let response = match tokens.stored().await {
            Some(token) => {
                self.send_authed(tokens, &token, true, |http| http.get(url.clone()))
                    .await?
            }
            None => self.send(true, |http| http.get(url.clone())).await?,
        };
        let page: ServerPage = read_json(response).await?;
        Ok(BrowsePage {
            items: page.items.into_iter().map(MarketCard::from).collect(),
            next_offset: page.next_offset,
        })
    }

    pub async fn like(
        &self,
        tokens: &impl Tokens,
        id: &str,
        on: bool,
    ) -> Result<LikeState, MarketError> {
        let token = self.token(tokens).await?;
        let url = self.endpoints().market_listing(id, Some("like"));
        let method = if on { Method::POST } else { Method::DELETE };
        let response = self
            .send_authed(tokens, &token, true, |http| {
                http.request(method.clone(), &url)
            })
            .await?;
        read_json(response).await
    }

    pub async fn profile(&self, tokens: &impl Tokens) -> Result<MarketProfile, MarketError> {
        let Some(token) = tokens.stored().await else {
            return Ok(MarketProfile {
                author: None,
                nickname: None,
            });
        };
        let url = self.endpoints().market_profile();
        let response = self
            .send_authed(tokens, &token, true, |http| http.get(&url))
            .await?;
        read_json(response).await
    }

    /// Sets the nickname shown instead of `玩家#xxxxxx`; empty clears it.
    pub async fn set_nickname(
        &self,
        tokens: &impl Tokens,
        nickname: &str,
    ) -> Result<MarketProfile, MarketError> {
        let token = self.token(tokens).await?;
        let url = self.endpoints().market_profile();
        let body = json!({ "nickname": nickname });
        let response = self
            .send_authed(tokens, &token, true, |http| http.post(&url).json(&body))
            .await?;
        read_json(response).await
    }

    pub async fn latest(&self, ids: &[String]) -> Result<Vec<LatestRev>, MarketError> {
        if ids.is_empty() {
            return Ok(Vec::new());
        }
        let url = self.endpoints().market_latest();
        let body = json!({ "ids": ids });
        let response = self.send(true, |http| http.post(&url).json(&body)).await?;
        read_json(response).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn browse_query_sends_only_set_filters() {
        let query = BrowseQuery {
            q: "  老二 ".into(),
            spec_cfg_id: None,
            domain: Some(String::new()),
            language: None,
            sort: "hot".into(),
            offset: 20,
        };
        assert_eq!(
            query.pairs(),
            [
                ("sort", "hot".to_string()),
                ("offset", "20".into()),
                ("q", "老二".into())
            ]
        );
        let query = BrowseQuery {
            q: String::new(),
            spec_cfg_id: Some(5),
            domain: Some("skill".into()),
            language: Some(MarketLanguage::JaJp),
            sort: "new".into(),
            offset: 0,
        };
        assert_eq!(query.pairs().len(), 5);
        assert!(query.pairs().contains(&("lang", "ja-JP".into())));
    }

    #[test]
    fn cards_read_the_server_shape() {
        let page: ServerPage = serde_json::from_value(json!({
            "items": [{
                "id": "abc", "code": "AB12CD34", "display_code": "RL-AB12-CD34", "title": "t",
                "summary": "", "author": "7QK2M0", "nickname": null, "tags": ["S4"],
                "spec_cfg_id": 5, "language": "en-US", "domains": ["skill"], "kinds": { "skill.cd": 3 }, "rev": 2,
                "item_count": 3, "voice_bindings": 1, "clip_count": 0, "whole": false,
                "min_app": "0.0.0", "imports": 4, "likes": 1, "liked": true,
                "cover": { "full": "f", "thumb": "t", "width": 1920, "height": 1080 },
                "created_at": 1, "updated_at": 2
            }],
            "next_offset": null
        }))
        .unwrap();
        let card = MarketCard::from(page.items.into_iter().next().unwrap());
        assert_eq!((card.kinds["skill.cd"], card.liked), (3, Some(true)));
        assert_eq!(card.language, MarketLanguage::EnUs);
        assert_eq!(card.cover.map(|c| c.thumb).as_deref(), Some("t"));
        assert!(page.next_offset.is_none());
    }
}
