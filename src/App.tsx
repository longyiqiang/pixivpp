import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useAccount } from "./features/account/useAccount";
import { filterAndSort } from "./features/search/filter";
import { FilterPanel } from "./features/search/FilterPanel";
import { createSearchPlan, validateRules } from "./features/search/plan";
import type {
  LocalRules,
  RemoteQuery,
  SortField,
} from "./features/search/types";
import { useSearchSession } from "./features/search/useSearchSession";
import { Reader } from "./features/reader/Reader";
import { demoProvider } from "./providers/demo";
import { Settings } from "./features/settings/Settings";
import {
  defaultPreferences,
  loadPreferences,
  savePreferences,
  sortRules,
} from "./features/settings/preferences";
import type { Preferences } from "./features/settings/preferences";
import { nativeAvailable, pixivProvider } from "./platform/pixiv";
import "./App.css";

// Fictional samples keep the browser-only preview usable; the app always uses Pixiv.
const provider = nativeAvailable ? pixivProvider : demoProvider;
const number = (value: number | null) =>
  value === null ? "未知" : value.toLocaleString("zh-CN");

export default function App() {
  const [preferences, setPreferences] = useState(loadPreferences);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [keyword, setKeyword] = useState(preferences.search.keyword);
  const [target, setTarget] = useState<RemoteQuery["target"]>(
    preferences.search.target,
  );
  const [rules, setRules] = useState<LocalRules>(() =>
    structuredClone(preferences.search.local),
  );
  const [reading, setReading] = useState<string | null>(null);
  const session = useSearchSession(provider);
  const { items, query, cursor, busy, error } = session;
  const {
    account,
    error: accountError,
    update: onAccount,
  } = useAccount(() => {
    session.reset();
    setReading(null);
  });
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [settingsOpen, reading]);
  const results = useMemo(() => filterAndSort(items, rules), [items, rules]);

  function updatePreferences(next: Preferences) {
    savePreferences(next);
    setPreferences(next);
  }
  function restoreDefaults() {
    session.reset();
    setKeyword(preferences.search.keyword);
    setTarget(preferences.search.target);
    setRules(structuredClone(preferences.search.local));
  }
  function saveDefaults() {
    validateRules(rules);
    updatePreferences({
      ...preferences,
      search: { keyword, target, local: structuredClone(rules) },
    });
  }
  function search(event: FormEvent) {
    event.preventDefault();
    try {
      session.search(
        createSearchPlan({ keyword, target, local: rules }).remote,
      );
    } catch (reason) {
      session.setError(
        reason instanceof Error ? reason.message : "搜索条件无效。",
      );
    }
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <button
          className="brand brand-button"
          onClick={() => {
            setSettingsOpen(false);
            setReading(null);
          }}
        >
          pixiv<span>pp</span>
          <small>小说</small>
        </button>
        <div className="header-actions">
          <span className="stage">
            {!nativeAvailable ? "演示样例" : account ? account.name : "未登录"}
          </span>
          <button onClick={() => setSettingsOpen(true)}>设置</button>
        </div>
      </header>
      {settingsOpen ? (
        <Settings
          account={account}
          accountError={accountError}
          onAccount={onAccount}
          onResetReading={() =>
            updatePreferences({
              ...preferences,
              reading: defaultPreferences().reading,
            })
          }
          close={() => setSettingsOpen(false)}
        />
      ) : reading ? (
        <Reader
          id={reading}
          provider={provider}
          author={items.find((item) => item.id === reading)?.author ?? ""}
          reading={preferences.reading}
          onReadingChange={(value) => {
            try {
              updatePreferences({ ...preferences, reading: value });
            } catch {
              session.setError("阅读设置保存失败。");
            }
          }}
          close={() => setReading(null)}
        />
      ) : (
        <>
          <div className="demo-notice">
            {!nativeAvailable ? (
              "当前使用虚构样例，可搜索「原创」「日常」或「科幻」。"
            ) : account ? (
              "从 Pixiv 获取候选，在本地自由筛选和排序。"
            ) : (
              <span>
                请先在
                <button
                  className="text-button"
                  onClick={() => setSettingsOpen(true)}
                >
                  设置
                </button>
                中登录 Pixiv，再开始搜索。
              </span>
            )}
          </div>
          <form className="search-bar" onSubmit={search}>
            <label className="sr-only" htmlFor="keyword">
              搜索标签
            </label>
            <span aria-hidden="true">⌕</span>
            <input
              id="keyword"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索小说标签"
            />
            <select
              aria-label="搜索范围"
              value={target}
              onChange={(e) =>
                setTarget(e.target.value as RemoteQuery["target"])
              }
            >
              <option value="partial_match_for_tags">标签部分匹配</option>
              <option value="exact_match_for_tags">标签完全匹配</option>
              <option value="keyword">关键词</option>
            </select>
            <button
              className="primary"
              disabled={busy || (nativeAvailable && !account)}
            >
              搜索小说
            </button>
          </form>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <main className="workspace">
            <FilterPanel
              rules={rules}
              onChange={setRules}
              onRestore={restoreDefaults}
              onSaveDefault={saveDefaults}
            />
            <section className="results" aria-label="搜索结果">
              <div className="results-toolbar">
                <div>
                  <h2>
                    {query
                      ? `「${query.keyword}」的搜索结果`
                      : "从一个关键词开始"}
                  </h2>
                  <p role="status">
                    已获取 {items.length} 篇 · 筛选后 {results.length} 篇
                  </p>
                </div>
                <label className="sort-label">
                  排序
                  <select
                    aria-label="排序"
                    value={rules.sort[0].field}
                    onChange={(e) =>
                      setRules({
                        ...rules,
                        sort: sortRules(
                          e.target.value as SortField,
                          rules.sort[0].direction,
                        ),
                      })
                    }
                  >
                    <option value="bookmarks">收藏数</option>
                    <option value="views">浏览数</option>
                    <option value="publishedAt">发布日期</option>
                  </select>
                  <select
                    aria-label="排序方向"
                    value={rules.sort[0].direction}
                    onChange={(e) =>
                      setRules({
                        ...rules,
                        sort: sortRules(
                          rules.sort[0].field,
                          e.target.value as "asc" | "desc",
                        ),
                      })
                    }
                  >
                    <option value="desc">降序</option>
                    <option value="asc">升序</option>
                  </select>
                </label>
              </div>
              {!results.length && (
                <div className="empty">
                  <span aria-hidden="true">文</span>
                  <h3>
                    {query
                      ? "当前没有符合条件的作品"
                      : "你的下一篇故事，在这里"}
                  </h3>
                  <p>
                    {query
                      ? "调整筛选条件，或继续获取更多候选。"
                      : "输入标签或关键词，寻找想读的小说。"}
                  </p>
                </div>
              )}
              <div className="novel-list">
                {results.map((novel) => (
                  <article className="novel-card" key={novel.id}>
                    <div className="novel-mark" aria-hidden="true">
                      {novel.title.slice(0, 1)}
                    </div>
                    <div className="novel-info">
                      <div className="novel-meta">
                        {novel.author} <span>·</span>{" "}
                        {novel.publishedAt.slice(0, 10)}
                      </div>
                      <h3>
                        <button onClick={() => setReading(novel.id)}>
                          {novel.title}
                        </button>
                      </h3>
                      <p>{novel.caption}</p>
                      <div className="tags">
                        {novel.tags.map((tag) => (
                          <span key={tag}>#{tag}</span>
                        ))}
                      </div>
                      <div className="statistics">
                        <span>{number(novel.textLength)} 字</span>
                        <span>收藏 {number(novel.bookmarks)}</span>
                        <span>浏览 {number(novel.views)}</span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
              {cursor && (
                <button
                  className="load-more"
                  disabled={busy}
                  onClick={session.loadMore}
                >
                  {busy ? "正在获取…" : "继续获取 · 更新排序"}
                </button>
              )}
              {query && !cursor && !busy && (
                <p className="end-note">
                  当前没有更多可获取的结果，覆盖范围以 Pixiv 返回为准。
                </p>
              )}
            </section>
          </main>
        </>
      )}
    </div>
  );
}
