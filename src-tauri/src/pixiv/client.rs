use super::PixivService;
use reqwest::StatusCode;
use url::Url;

pub(super) fn status_error(status: StatusCode, login: bool) -> String {
    match status.as_u16() {
        400 | 401 if login => "登录凭据无效或授权已过期，请重新登录。".into(),
        401 => "登录已过期，请重新登录。".into(),
        403 => "Pixiv 拒绝访问，请检查账号权限或稍后重试。".into(),
        404 => "作品不存在或已被删除。".into(),
        429 => "请求过于频繁，请稍后重试。".into(),
        code => format!("Pixiv 请求失败（HTTP {code}），请稍后重试。"),
    }
}
pub(super) fn network_error(error: reqwest::Error) -> String {
    if error.is_timeout() {
        "连接 Pixiv 超时，请检查网络后重试。".into()
    } else {
        "无法连接 Pixiv，请检查网络连接。".into()
    }
}
impl PixivService {
    pub(super) async fn get(&self, url: Url) -> Result<reqwest::Response, String> {
        let access = self.access().await?;
        let response = self
            .http
            .get(url)
            .bearer_auth(access)
            .header("App-OS", "ios")
            .header("App-OS-Version", "14.6")
            .header("Accept-Language", "zh-cn")
            .send()
            .await
            .map_err(network_error)?;
        if !response.status().is_success() {
            return Err(status_error(response.status(), false));
        }
        Ok(response)
    }
}
