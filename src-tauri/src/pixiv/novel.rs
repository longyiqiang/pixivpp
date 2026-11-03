use super::{API, PixivService, model::*};
use serde_json::Value;
use url::Url;

fn validate_cursor(cursor: &str) -> Result<Url, String> {
    let url = Url::parse(cursor).map_err(|_| "无效的分页位置。")?;
    if url.scheme() != "https"
        || url.host_str() != Some("app-api.pixiv.net")
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/v1/search/novel"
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
            validate_cursor(&cursor)?
        } else {
            let mut url = Url::parse(&format!("{API}/v1/search/novel")).unwrap();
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
        let value = self
            .get(url)
            .await?
            .json::<Value>()
            .await
            .map_err(|_| "Pixiv 搜索响应格式无法解析。".to_owned())?;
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
            validate_cursor(cursor)?;
        }
        Ok(SearchPage { items, next_cursor })
    }
    pub async fn read(&self, id: String) -> Result<NovelContent, String> {
        if id.is_empty() || id.len() > 20 || !id.bytes().all(|b| b.is_ascii_digit()) {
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
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_accepts_pixiv_search_pagination() {
        assert!(validate_cursor("https://app-api.pixiv.net/v1/search/novel?offset=30").is_ok());
        for value in [
            "https://evil.test/v1/search/novel",
            "http://app-api.pixiv.net/v1/search/novel",
            "https://app-api.pixiv.net/v1/user/detail",
            "https://u@app-api.pixiv.net/v1/search/novel",
        ] {
            assert!(validate_cursor(value).is_err());
        }
    }
}
