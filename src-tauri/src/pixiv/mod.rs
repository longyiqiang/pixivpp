mod auth;
mod client;
pub mod image;
pub mod model;
mod novel;
use reqwest::Client;
use std::{sync::atomic::AtomicU64, time::Duration};
use tokio::sync::{Mutex, Semaphore};

const API: &str = "https://app-api.pixiv.net";
const USER_AGENT: &str = "PixivIOSApp/7.13.3 (iOS 14.6; iPhone13,2)";
const IMAGE_DOWNLOADS: usize = 3;

pub struct PixivService {
    http: Client,
    auth: Mutex<auth::Auth>,
    generation: AtomicU64,
    image_slots: Semaphore,
}

impl PixivService {
    pub fn new() -> Result<Self, reqwest::Error> {
        let http = Client::builder()
            .timeout(Duration::from_secs(30))
            .connect_timeout(Duration::from_secs(12))
            .redirect(reqwest::redirect::Policy::none())
            .user_agent(USER_AGENT)
            .build()?;
        Ok(Self {
            http,
            auth: Mutex::new(auth::Auth::default()),
            generation: AtomicU64::new(0),
            image_slots: Semaphore::new(IMAGE_DOWNLOADS),
        })
    }
}
