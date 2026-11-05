use super::PixivService;
use percent_encoding::percent_decode_str;
use sha2::{Digest, Sha256};
use std::{
    fs, io,
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
    time::SystemTime,
};
use tauri::{
    AppHandle, Manager, Runtime, UriSchemeContext, UriSchemeResponder,
    http::{Method, Request, Response, StatusCode, header},
};
use url::Url;

pub const SCHEME: &str = "pximg";
const HOST: &str = "i.pximg.net";
// i.pximg.net answers 403 without a pixiv referer, which a webview <img> cannot send.
const REFERER: &str = "https://app-api.pixiv.net/";
const MAX_PATH: usize = 512;
const MAX_IMAGE: usize = 32 * 1024 * 1024;
const MAX_CACHE: u64 = 512 * 1024 * 1024;

// Paths reach us from the webview, so only a plain relative path may become an upstream URL.
fn upstream(path: &str) -> Option<Url> {
    let safe = path.len() <= MAX_PATH
        && path.split('/').all(|segment| {
            !segment.is_empty()
                && segment != "."
                && segment != ".."
                && segment
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
        });
    if !safe {
        return None;
    }
    Url::parse(&format!("https://{HOST}/{path}")).ok()
}

/// Reduces a URL from a Pixiv response to the relative path the protocol accepts.
pub fn image_path(url: &str) -> Option<String> {
    let url = Url::parse(url).ok()?;
    let trusted = url.scheme() == "https"
        && url.host_str() == Some(HOST)
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none();
    if !trusted {
        return None;
    }
    let path = url.path().strip_prefix('/')?;
    upstream(path)?;
    Some(path.to_owned())
}

fn request_path(raw: &str) -> Option<String> {
    let decoded = percent_decode_str(raw).decode_utf8().ok()?;
    decoded.strip_prefix('/').map(str::to_owned)
}

// The served type comes from the bytes, so an upstream error page can never be cached or rendered.
fn image_type(bytes: &[u8]) -> Option<&'static str> {
    match bytes {
        [0xFF, 0xD8, 0xFF, ..] => Some("image/jpeg"),
        [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, ..] => Some("image/png"),
        [b'G', b'I', b'F', b'8', ..] => Some("image/gif"),
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => Some("image/webp"),
        _ => None,
    }
}

fn cache_name(path: &str) -> String {
    Sha256::digest(path.as_bytes())
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

fn evictions(mut entries: Vec<(PathBuf, u64, SystemTime)>, limit: u64) -> Vec<PathBuf> {
    let mut total: u64 = entries.iter().map(|entry| entry.1).sum();
    entries.sort_by_key(|entry| entry.2);
    let mut evicted = Vec::new();
    for (path, size, _) in entries {
        if total <= limit {
            break;
        }
        total -= size;
        evicted.push(path);
    }
    evicted
}

fn trim_cache(dir: &Path) -> io::Result<()> {
    let mut entries = Vec::new();
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let meta = entry.metadata()?;
        entries.push((entry.path(), meta.len(), meta.modified()?));
    }
    for path in evictions(entries, MAX_CACHE) {
        let _ = fs::remove_file(path);
    }
    Ok(())
}

fn store(dir: &Path, file: &Path, body: &[u8]) -> io::Result<()> {
    static NEXT: AtomicU64 = AtomicU64::new(0);
    fs::create_dir_all(dir)?;
    // Renaming keeps a concurrent reader from seeing a partial image.
    let temp = dir.join(format!("{}.tmp", NEXT.fetch_add(1, Ordering::Relaxed)));
    fs::write(&temp, body)?;
    if let Err(error) = fs::rename(&temp, file) {
        let _ = fs::remove_file(&temp);
        return Err(error);
    }
    trim_cache(dir)
}

fn read_cached(file: &Path) -> Option<Vec<u8>> {
    let body = fs::read(file).ok()?;
    image_type(&body)?;
    // Eviction goes by modification time, so a hit counts as recent use.
    let _ = fs::File::options()
        .write(true)
        .open(file)
        .and_then(|handle| handle.set_modified(SystemTime::now()));
    Some(body)
}

async fn cached(file: &Path) -> Option<Vec<u8>> {
    let file = file.to_owned();
    tauri::async_runtime::spawn_blocking(move || read_cached(&file))
        .await
        .ok()
        .flatten()
}

fn cache_dir<R: Runtime>(app: &AppHandle<R>) -> Option<PathBuf> {
    Some(app.path().app_cache_dir().ok()?.join("images"))
}

pub async fn clear_cache<R: Runtime>(app: &AppHandle<R>) {
    if let Some(dir) = cache_dir(app) {
        let _ = tauri::async_runtime::spawn_blocking(move || fs::remove_dir_all(dir)).await;
    }
}

impl PixivService {
    // Deliberately not `self.get`: the access token must never reach the image host.
    async fn download(&self, url: Url) -> Result<Vec<u8>, StatusCode> {
        let mut response = self
            .http
            .get(url)
            .header(header::REFERER, REFERER)
            .send()
            .await
            .map_err(|_| StatusCode::BAD_GATEWAY)?;
        match response.status().as_u16() {
            200 => {}
            404 => return Err(StatusCode::NOT_FOUND),
            _ => return Err(StatusCode::BAD_GATEWAY),
        }
        let mut body = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| StatusCode::BAD_GATEWAY)?
        {
            if body.len() + chunk.len() > MAX_IMAGE {
                return Err(StatusCode::BAD_GATEWAY);
            }
            body.extend_from_slice(&chunk);
        }
        image_type(&body).ok_or(StatusCode::BAD_GATEWAY)?;
        Ok(body)
    }

    async fn image(&self, dir: PathBuf, path: &str) -> Result<Vec<u8>, StatusCode> {
        let url = upstream(path).ok_or(StatusCode::FORBIDDEN)?;
        let file = dir.join(cache_name(path));
        if let Some(body) = cached(&file).await {
            return Ok(body);
        }
        // A novel can request every illustration at once, so downloads queue here.
        let _slot = self
            .image_slots
            .acquire()
            .await
            .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
        // The request ahead in the queue may have fetched this same image.
        if let Some(body) = cached(&file).await {
            return Ok(body);
        }
        let body = self.download(url).await?;
        let copy = body.clone();
        // Illustrations stay viewable even if the cache cannot be written.
        let _ = tauri::async_runtime::spawn_blocking(move || store(&dir, &file, &copy)).await;
        Ok(body)
    }
}

fn response(result: Result<Vec<u8>, StatusCode>) -> Response<Vec<u8>> {
    match result {
        Ok(body) => Response::builder()
            .header(
                header::CONTENT_TYPE,
                image_type(&body).unwrap_or("application/octet-stream"),
            )
            .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
            .body(body),
        Err(status) => Response::builder().status(status).body(Vec::new()),
    }
    .unwrap()
}

pub fn handle<R: Runtime>(
    ctx: UriSchemeContext<'_, R>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    // The remote login window shares this scheme but must not reach app-owned resources.
    let allowed = ctx.webview_label() == "main" && request.method() == Method::GET;
    let app = ctx.app_handle().clone();
    let path = request_path(request.uri().path());
    tauri::async_runtime::spawn(async move {
        let result = async {
            if !allowed {
                return Err(StatusCode::FORBIDDEN);
            }
            let path = path.ok_or(StatusCode::FORBIDDEN)?;
            let dir = cache_dir(&app).ok_or(StatusCode::INTERNAL_SERVER_ERROR)?;
            let service = app.state::<Arc<PixivService>>().inner().clone();
            service.image(dir, &path).await
        }
        .await;
        responder.respond(response(result));
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn only_accepts_plain_paths_on_the_image_host() {
        assert_eq!(
            image_path("https://i.pximg.net/c/1200x1200/novel-cover-master/img/sample_1200.jpg")
                .as_deref(),
            Some("c/1200x1200/novel-cover-master/img/sample_1200.jpg")
        );
        for value in [
            "http://i.pximg.net/a.jpg",
            "https://evil.test/a.jpg",
            "https://i.pximg.net.evil.test/a.jpg",
            "https://i.pximg.net:8443/a.jpg",
            "https://u@i.pximg.net/a.jpg",
            "https://i.pximg.net/a.jpg?x=1",
            "https://i.pximg.net/a.jpg#x",
            "https://i.pximg.net//a.jpg",
            "not a url",
        ] {
            assert!(image_path(value).is_none(), "{value}");
        }
    }
    #[test]
    fn rejects_paths_that_could_leave_the_image_host_root() {
        assert!(upstream("c/600x600/a-b_c.jpg").is_some());
        for path in [
            "",
            "/a.jpg",
            "a//b.jpg",
            "../a.jpg",
            "a/./b.jpg",
            "a/../b.jpg",
            "a%2Fb.jpg",
            "a\\b.jpg",
            "a.jpg?x=1",
            "@evil.test/a.jpg",
        ] {
            assert!(upstream(path).is_none(), "{path}");
        }
        assert!(upstream(&"a".repeat(MAX_PATH + 1)).is_none());
    }
    #[test]
    fn decodes_the_webview_path_exactly_once() {
        assert_eq!(
            request_path("/c%2F1200x1200%2Fa.jpg").as_deref(),
            Some("c/1200x1200/a.jpg")
        );
        assert!(upstream(&request_path("/%2E%2E%2Fa.jpg").unwrap()).is_none());
        assert!(upstream(&request_path("/%252E%252E%252Fa.jpg").unwrap()).is_none());
        assert!(upstream(&request_path("//a.jpg").unwrap()).is_none());
        assert!(request_path("/%FF").is_none());
    }
    #[test]
    fn recognises_only_image_bytes() {
        assert_eq!(image_type(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("image/jpeg"));
        assert_eq!(image_type(b"\x89PNG\r\n\x1a\nrest"), Some("image/png"));
        assert_eq!(image_type(b"GIF89a"), Some("image/gif"));
        assert_eq!(image_type(b"RIFF0000WEBPVP8 "), Some("image/webp"));
        assert_eq!(image_type(b"<!doctype html>"), None);
        assert_eq!(image_type(b"<svg></svg>"), None);
        assert_eq!(image_type(b""), None);
    }
    #[test]
    fn evicts_least_recently_used_files_down_to_the_limit() {
        let at = |seconds| SystemTime::UNIX_EPOCH + Duration::from_secs(seconds);
        let entries = vec![
            (PathBuf::from("new"), 40, at(30)),
            (PathBuf::from("old"), 40, at(10)),
            (PathBuf::from("mid"), 40, at(20)),
        ];
        assert!(evictions(entries.clone(), 120).is_empty());
        assert_eq!(evictions(entries.clone(), 100), [PathBuf::from("old")]);
        assert_eq!(
            evictions(entries, 40),
            [PathBuf::from("old"), PathBuf::from("mid")]
        );
    }
}
