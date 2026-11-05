use super::image::image_path;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{collections::HashMap, sync::LazyLock};

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub name: String,
}

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountStatus {
    pub account: Option<Account>,
    pub error: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchQuery {
    pub keyword: String,
    pub target: SearchTarget,
    pub order: SearchOrder,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SearchTarget {
    PartialMatchForTags,
    ExactMatchForTags,
    Keyword,
}
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SearchOrder {
    DateDesc,
    DateAsc,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FeedKind {
    Recommended,
    Follow,
    New,
}

// Adding manga: new variant here, plus its branch in `work_path` in novel.rs.
#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WorkKind {
    Novel,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthorProfile {
    pub id: String,
    pub name: String,
    pub comment: String,
    pub avatar: Option<String>,
    pub total_novels: Option<u64>,
    pub total_manga: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Series {
    pub id: String,
    pub title: String,
    pub order: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NovelSummary {
    pub id: String,
    pub title: String,
    pub author: String,
    pub author_id: Option<String>,
    pub caption: String,
    pub tags: Vec<String>,
    pub published_at: String,
    pub bookmarks: Option<u64>,
    pub views: Option<u64>,
    pub text_length: Option<u64>,
    pub is_bookmarked: bool,
    pub series: Option<Series>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchPage {
    pub items: Vec<NovelSummary>,
    pub next_cursor: Option<String>,
}

#[derive(Serialize)]
pub struct NovelContent {
    pub id: String,
    pub title: String,
    pub author: String,
    pub text: String,
    pub images: HashMap<String, String>,
}

pub fn string_id(value: &Value) -> Option<String> {
    value
        .as_str()
        .map(str::to_owned)
        .or_else(|| value.as_u64().map(|v| v.to_string()))
}

pub fn plain_caption(value: &str) -> String {
    static BREAKS: LazyLock<regex::Regex> =
        LazyLock::new(|| regex::Regex::new(r"(?i)<br\s*/?>").unwrap());
    static TAGS: LazyLock<regex::Regex> = LazyLock::new(|| regex::Regex::new(r"<[^>]*>").unwrap());
    let with_breaks = BREAKS.replace_all(value, "\n");
    html_escape::decode_html_entities(&TAGS.replace_all(&with_breaks, "")).into_owned()
}

pub fn map_novel(value: &Value) -> Result<NovelSummary, String> {
    let id = string_id(&value["id"]).ok_or("Pixiv 返回了缺少 ID 的作品。")?;
    let series = string_id(&value["series"]["id"]).map(|id| Series {
        id,
        title: value["series"]["title"].as_str().unwrap_or("").to_owned(),
        order: value["series"]["content_order"].as_u64(),
    });
    Ok(NovelSummary {
        id,
        title: value["title"].as_str().unwrap_or("无标题").to_owned(),
        author: value["user"]["name"]
            .as_str()
            .unwrap_or("未知作者")
            .to_owned(),
        author_id: string_id(&value["user"]["id"]),
        caption: plain_caption(value["caption"].as_str().unwrap_or("")),
        tags: value["tags"]
            .as_array()
            .map(|tags| {
                tags.iter()
                    .filter_map(|tag| tag["name"].as_str().map(str::to_owned))
                    .collect()
            })
            .unwrap_or_default(),
        published_at: value["create_date"].as_str().unwrap_or("").to_owned(),
        bookmarks: value["total_bookmarks"].as_u64(),
        views: value["total_view"].as_u64(),
        text_length: value["text_length"].as_u64(),
        is_bookmarked: value["is_bookmarked"].as_bool().unwrap_or(false),
        series,
    })
}

pub fn map_author(value: &Value) -> Result<AuthorProfile, String> {
    let user = &value["user"];
    Ok(AuthorProfile {
        id: string_id(&user["id"]).ok_or("Pixiv 返回了缺少 ID 的作者。")?,
        name: user["name"].as_str().unwrap_or("未知作者").to_owned(),
        comment: user["comment"].as_str().unwrap_or("").to_owned(),
        avatar: user["profile_image_urls"]["medium"]
            .as_str()
            .and_then(image_path),
        total_novels: value["profile"]["total_novels"].as_u64(),
        total_manga: value["profile"]["total_manga"].as_u64(),
    })
}

fn collect_images(
    images: &mut HashMap<String, String>,
    marker: &str,
    entries: &Value,
    urls: fn(&Value) -> &Value,
    sizes: &[&str],
) {
    // Pixiv sends `[]` instead of an object when a novel has no entries.
    let Some(entries) = entries.as_object() else {
        return;
    };
    for (id, entry) in entries {
        let path = sizes
            .iter()
            .find_map(|size| urls(entry)[*size].as_str())
            .and_then(image_path);
        if let Some(path) = path {
            images.insert(format!("{marker}:{id}"), path);
        }
    }
}

/// Maps markers such as `uploadedimage:123` to paths servable by the image protocol.
pub fn novel_images(novel: &Value) -> HashMap<String, String> {
    let mut images = HashMap::new();
    collect_images(
        &mut images,
        "uploadedimage",
        &novel["images"],
        |entry| &entry["urls"],
        &["1200x1200", "original"],
    );
    collect_images(
        &mut images,
        "pixivimage",
        &novel["illusts"],
        |entry| &entry["illust"]["images"],
        &["medium", "original"],
    );
    images
}

pub fn extract_novel(html: &str) -> Result<Value, String> {
    static MARKER: LazyLock<regex::Regex> =
        LazyLock::new(|| regex::Regex::new(r"\bnovel\s*:\s*\{").unwrap());
    let marker = MARKER
        .find(html)
        .ok_or("小说正文格式已变化，暂时无法解析。")?;
    // Stream decoding consumes one JSON object, correctly handling braces inside strings.
    serde_json::Deserializer::from_str(&html[marker.end() - 1..])
        .into_iter::<Value>()
        .next()
        .ok_or("小说正文为空。")?
        .map_err(|_| "小说正文格式无法解析。".to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn maps_statistics_without_inventing_missing_values() {
        let value = serde_json::json!({"id":123,"title":"标题","caption":"a<br />b &amp; c", "tags":[{"name":"原创"}],"total_bookmarks":0});
        let novel = map_novel(&value).unwrap();
        assert_eq!(novel.id, "123");
        assert_eq!(novel.bookmarks, Some(0));
        assert_eq!(novel.views, None);
        assert_eq!(novel.caption, "a\nb & c");
        assert_eq!(novel.author_id, None);
        assert!(!novel.is_bookmarked);
    }
    #[test]
    fn maps_bookmark_state_and_author_id() {
        let value = serde_json::json!({"id":1,"is_bookmarked":true,"user":{"id":42,"name":"作者"}});
        let novel = map_novel(&value).unwrap();
        assert!(novel.is_bookmarked);
        assert_eq!(novel.author_id.as_deref(), Some("42"));
    }
    #[test]
    fn maps_author_profile_keeping_unknown_totals_null() {
        let value = serde_json::json!({
            "user": {"id":42,"name":"作者","comment":"简介","profile_image_urls":{"medium":"https://i.pximg.net/user-profile/img/a_170.jpg"}},
            "profile": {"total_novels":0}
        });
        let author = map_author(&value).unwrap();
        assert_eq!(author.id, "42");
        assert_eq!(author.comment, "简介");
        assert_eq!(author.avatar.as_deref(), Some("user-profile/img/a_170.jpg"));
        assert_eq!(author.total_novels, Some(0));
        assert_eq!(author.total_manga, None);
        // The default avatar lives on another host, which the protocol does not serve.
        let other = serde_json::json!({"user":{"id":1,"profile_image_urls":{"medium":"https://s.pximg.net/common/images/no_profile.png"}}});
        assert_eq!(map_author(&other).unwrap().avatar, None);
        assert!(map_author(&serde_json::json!({})).is_err());
    }
    #[test]
    fn maps_illustration_markers_to_trusted_paths() {
        let value = serde_json::json!({
            "images": {
                "1": {"urls": {"1200x1200": "https://i.pximg.net/c/1200x1200/a.jpg", "original": "https://i.pximg.net/b.png"}},
                "2": {"urls": {"original": "https://i.pximg.net/c.png"}},
                "3": {"urls": {"1200x1200": "https://evil.test/d.jpg"}},
                "4": {"urls": {}}
            },
            "illusts": {
                "5-2": {"illust": {"images": {"small": "https://i.pximg.net/s.jpg", "medium": "https://i.pximg.net/m.jpg"}}},
                "6": null
            }
        });
        let images = novel_images(&value);
        assert_eq!(images.len(), 3);
        assert_eq!(images["uploadedimage:1"], "c/1200x1200/a.jpg");
        assert_eq!(images["uploadedimage:2"], "c.png");
        assert_eq!(images["pixivimage:5-2"], "m.jpg");
    }
    #[test]
    fn treats_empty_illustration_arrays_as_no_images() {
        let value = serde_json::json!({"images": [], "illusts": []});
        assert!(novel_images(&value).is_empty());
        assert!(novel_images(&serde_json::json!({})).is_empty());
    }
    #[test]
    fn parses_embedded_json_without_executing_scripts() {
        let value = extract_novel(r#"<script>var x={ novel: {"text":"a } { b","title":"标题"}, isOwnWork: false };</script>"#).unwrap();
        assert_eq!(value["text"], "a } { b");
        assert!(extract_novel("<html>login required</html>").is_err());
    }
}
