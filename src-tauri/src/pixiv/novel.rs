use super::{API, PixivService, model::*};
use serde_json::Value;
use url::Url;

const SEARCH_PATH: &str = "/v1/search/novel";

fn feed_path(kind: FeedKind) -> &'static str {
    match kind {
        FeedKind::Recommended => "/v1/novel/recommended",
        FeedKind::Follow => "/v1/novel/follow",
        FeedKind::New => "/v1/novel/new",
    }
}

fn work_path(kind: WorkKind) -> &'static str {
    match kind {
        WorkKind::Novel => "/v1/user/novels",
    }
}

fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 20 && id.bytes().all(|b| b.is_ascii_digit())
}

// A cursor must point back at the same endpoint that produced it.
fn validate_cursor(cursor: &str, path: &str) -> Result<Url, String> {
    let url = Url::parse(cursor).map_err(|_| "无效的分页位置。")?;
    if url.scheme() != "https"
        || url.host_str() != Some("app-api.pixiv.net")
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() != path
    {
        return Err("无效的分页地址。".into());
    }
    Ok(url)
}

impl PixivService {
    pub async fn search(
        &self,
        query: SearchQuery,
        cursor: Option<String>,
    ) -> Result<SearchPage, String> {
        if query.keyword.trim().is_empty() {
            return Err("请输入搜索关键词。".into());
        }
        let url = if let Some(cursor) = cursor {
            validate_cursor(&cursor, SEARCH_PATH)?
        } else {
            let mut url = Url::parse(&format!("{API}{SEARCH_PATH}")).unwrap();
            let target = serde_json::to_value(query.target).unwrap();
            let order = serde_json::to_value(query.order).unwrap();
            url.query_pairs_mut()
                .append_pair("word", query.keyword.trim())
                .append_pair("search_target", target.as_str().unwrap())
                .append_pair("sort", order.as_str().unwrap())
                .append_pair("filter", "for_ios")
                .append_pair("merge_plain_keyword_results", "true")
                .append_pair("include_translated_tag_results", "true");
            if let Some(start) = query.start_date {
                url.query_pairs_mut().append_pair("start_date", &start);
            }
            if let Some(end) = query.end_date {
                url.query_pairs_mut().append_pair("end_date", &end);
            }
            url
        };
        self.page(url, SEARCH_PATH).await
    }
    pub async fn feed(&self, kind: FeedKind, cursor: Option<String>) -> Result<SearchPage, String> {
        let path = feed_path(kind);
        let url = if let Some(cursor) = cursor {
            validate_cursor(&cursor, path)?
        } else {
            let mut url = Url::parse(&format!("{API}{path}")).unwrap();
            match kind {
                FeedKind::Recommended => url
                    .query_pairs_mut()
                    .append_pair("include_ranking_label", "true")
                    .append_pair("filter", "for_ios"),
                FeedKind::Follow => url.query_pairs_mut().append_pair("restrict", "public"),
                FeedKind::New => url.query_pairs_mut().append_pair("filter", "for_ios"),
            };
            url
        };
        self.page(url, path).await
    }
    pub async fn author(&self, id: String) -> Result<AuthorProfile, String> {
        if !valid_id(&id) {
            return Err("无效的作者 ID。".into());
        }
        let mut url = Url::parse(&format!("{API}/v1/user/detail")).unwrap();
        url.query_pairs_mut()
            .append_pair("user_id", &id)
            .append_pair("filter", "for_ios");
        let value = self
            .get(url)
            .await?
            .json::<Value>()
            .await
            .map_err(|_| "Pixiv 响应格式无法解析。".to_owned())?;
        map_author(&value)
    }
    pub async fn author_works(
        &self,
        id: String,
        kind: WorkKind,
        cursor: Option<String>,
    ) -> Result<SearchPage, String> {
        if !valid_id(&id) {
            return Err("无效的作者 ID。".into());
        }
        let path = work_path(kind);
        let url = if let Some(cursor) = cursor {
            validate_cursor(&cursor, path)?
        } else {
            let mut url = Url::parse(&format!("{API}{path}")).unwrap();
            url.query_pairs_mut()
                .append_pair("user_id", &id)
                .append_pair("filter", "for_ios");
            url
        };
        self.page(url, path).await
    }
    async fn page(&self, url: Url, path: &str) -> Result<SearchPage, String> {
        let value = self
            .get(url)
            .await?
            .json::<Value>()
            .await
            .map_err(|_| "Pixiv 响应格式无法解析。".to_owned())?;
        let novels = value["novels"].as_array().ok_or("Pixiv 未返回小说列表。")?;
        let items = novels
            .iter()
            .map(map_novel)
            .collect::<Result<Vec<_>, _>>()?;
        let next_cursor = value["next_url"]
            .as_str()
            .filter(|url| !url.is_empty())
            .map(str::to_owned);
        if let Some(cursor) = &next_cursor {
            validate_cursor(cursor, path)?;
        }
        Ok(SearchPage { items, next_cursor })
    }
    pub async fn read(&self, id: String) -> Result<NovelContent, String> {
        if !valid_id(&id) {
            return Err("无效的小说 ID。".into());
        }
        let mut url = Url::parse(&format!("{API}/webview/v2/novel")).unwrap();
        url.query_pairs_mut()
            .append_pair("id", &id)
            .append_pair("viewer_version", "20221031_ai");
        let html = self
            .get(url)
            .await?
            .text()
            .await
            .map_err(|_| "小说正文读取失败。".to_owned())?;
        let novel = extract_novel(&html)?;
        let text = novel["text"]
            .as_str()
            .ok_or("此小说没有可读取的正文，或当前账号没有访问权限。")?
            .to_owned();
        let title = novel["title"].as_str().unwrap_or("无标题").to_owned();
        let author = novel["userName"]
            .as_str()
            .or_else(|| novel["user"]["name"].as_str())
            .unwrap_or("")
            .to_owned();
        Ok(NovelContent {
            id,
            title,
            author,
            text,
            images: novel_images(&novel),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_accepts_pixiv_search_pagination() {
        assert!(
            validate_cursor(
                "https://app-api.pixiv.net/v1/search/novel?offset=30",
                SEARCH_PATH
            )
            .is_ok()
        );
        for value in [
            "https://evil.test/v1/search/novel",
            "http://app-api.pixiv.net/v1/search/novel",
            "https://app-api.pixiv.net/v1/user/detail",
            "https://u@app-api.pixiv.net/v1/search/novel",
        ] {
            assert!(validate_cursor(value, SEARCH_PATH).is_err());
        }
    }
    #[test]
    fn feed_cursor_must_match_its_own_endpoint() {
        let follow = "https://app-api.pixiv.net/v1/novel/follow?restrict=public&offset=30";
        assert!(validate_cursor(follow, feed_path(FeedKind::Follow)).is_ok());
        assert!(validate_cursor(follow, feed_path(FeedKind::Recommended)).is_err());
        assert!(validate_cursor(follow, SEARCH_PATH).is_err());
    }
    #[test]
    fn author_works_cursor_must_match_its_own_endpoint() {
        let works = "https://app-api.pixiv.net/v1/user/novels?user_id=1&offset=30";
        assert!(validate_cursor(works, work_path(WorkKind::Novel)).is_ok());
        assert!(validate_cursor(works, SEARCH_PATH).is_err());
        assert!(
            validate_cursor(
                "https://evil.test/v1/user/novels?user_id=1",
                work_path(WorkKind::Novel)
            )
            .is_err()
        );
    }
    #[test]
    fn only_accepts_numeric_ids() {
        assert!(valid_id("12345"));
        for id in ["", "12a", "../1", "1&filter=x", &"1".repeat(21)] {
            assert!(!valid_id(id), "{id}");
        }
    }
}
