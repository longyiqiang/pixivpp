import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { NovelSummary } from "./domain/novel";
import { useAccount } from "./features/account/useAccount";
import { AuthorPage } from "./features/author/AuthorPage";
import { filterAndSort } from "./features/search/filter";
import {
  activeFilters,
  FilterPanel,
  SortFields,
} from "./features/search/FilterPanel";
import { NovelCard } from "./features/search/NovelCard";
import { createSearchPlan, validateRules } from "./features/search/plan";
import { feedLabels } from "./features/search/types";
import type {
  FeedKind,
  LocalRules,
  RemoteQuery,
} from "./features/search/types";
import { useSearchSession } from "./features/search/useSearchSession";
import { Reader } from "./features/reader/Reader";
import { Settings } from "./features/settings/Settings";
import {
  defaultPreferences,
  loadPreferences,
  savePreferences,
} from "./features/settings/preferences";
import type { Preferences } from "./features/settings/preferences";
import { pixivProvider as provider } from "./platform/pixiv";
import "./App.css";

// Pages opened on top of the home list; the last one is visible.
type View =
  | { type: "reader"; id: string; author: string; authorId: string | null }
  | { type: "author"; id: string; name: string };

export default function App() {
  const [preferences, setPreferences] = useState(loadPreferences);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [target, setTarget] = useState<RemoteQuery["target"]>(
    preferences.search.target,
  );
  const [rules, setRules] = useState<LocalRules>(() =>
    structuredClone(preferences.search.local),
  );
  const [views, setViews] = useState<View[]>([]);
  const current = views[views.length - 1] ?? null;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const session = useSearchSession(provider);
  const { items, listing, cursor, busy, error } = session;
  const {
    account,
    error: accountError,
    update: onAccount,
  } = useAccount(() => {
    session.reset();
    setViews([]);
  });
  const ready = account !== null;
  // Every account status creates a new object, so the home feed reloads after each reset.
  useEffect(() => {
    if (ready) session.feed("recommended");
  }, [account]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [settingsOpen, views]);
  const results = useMemo(() => filterAndSort(items, rules), [items, rules]);

  function openNovel(novel: NovelSummary) {
    setViews((previous) => [
      ...previous,
      {
        type: "reader",
        id: novel.id,
        author: novel.author,
        authorId: novel.authorId,
      },
    ]);
  }
  // Returns to an author already in the stack so that back never loops between pages.
  function openAuthor(id: string, name: string) {
    setViews((previous) => {
      const opened = previous.findIndex(
        (view) => view.type === "author" && view.id === id,
      );
      return opened >= 0
        ? previous.slice(0, opened + 1)
        : [...previous, { type: "author", id, name }];
    });
  }
  const closeView = () => setViews((previous) => previous.slice(0, -1));

  function updatePreferences(next: Preferences) {
    savePreferences(next);
    setPreferences(next);
  }
  function restoreDefaults() {
    setTarget(preferences.search.target);
    setRules(structuredClone(preferences.search.local));
  }
  function saveDefaults() {
    validateRules(rules);
    updatePreferences({
      ...preferences,
      search: { target, local: structuredClone(rules) },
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
    <div
      className={
        !settingsOpen && current?.type === "reader"
          ? "app-shell reading"
          : "app-shell"
      }
    >
      <header className="app-header">
        <button
          className="brand brand-button"
          onClick={() => {
            setSettingsOpen(false);
            setViews([]);
          }}
        >
          pixiv<span>pp</span>
          <small>小说</small>
        </button>
        {!settingsOpen && !current && ready && (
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
            <button className="primary" disabled={busy}>
              搜索
            </button>
          </form>
        )}
        <div className="header-actions">
          <span className="stage">{account ? account.name : "未登录"}</span>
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
          filterDefaults={preferences.search.local}
          onFilterDefaults={(local) => {
            updatePreferences({
              ...preferences,
              search: { ...preferences.search, local },
            });
            setRules(structuredClone(local));
          }}
          close={() => setSettingsOpen(false)}
        />
      ) : current?.type === "reader" ? (
        <Reader
          id={current.id}
          provider={provider}
          author={current.author}
          reading={preferences.reading}
          onReadingChange={(value) => {
            try {
              updatePreferences({ ...preferences, reading: value });
            } catch {
              session.setError("阅读设置保存失败。");
            }
          }}
          onAuthor={
            current.authorId
              ? () => openAuthor(current.authorId!, current.author)
              : undefined
          }
          close={closeView}
        />
      ) : !ready ? (
        <main className="results">
          <div className="empty">
            <h3>需要登录</h3>
            <p>登录 Pixiv 后才能查看推荐、搜索和阅读小说。</p>
            <button className="primary" onClick={() => setSettingsOpen(true)}>
              前往登录
            </button>
          </div>
        </main>
      ) : current ? null : (
        <>
          <div className="notice">
            从 Pixiv 获取候选，在本地自由筛选和排序。
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <main className="results" aria-label="小说列表">
            <nav className="feed-tabs" aria-label="首页列表">
              {(Object.keys(feedLabels) as FeedKind[]).map((kind) => (
                <button
                  key={kind}
                  className={
                    listing?.type === "feed" && listing.kind === kind
                      ? "active"
                      : ""
                  }
                  aria-current={
                    listing?.type === "feed" && listing.kind === kind
                      ? "page"
                      : undefined
                  }
                  onClick={() => session.feed(kind)}
                >
                  {feedLabels[kind]}
                </button>
              ))}
            </nav>
            <div className="results-toolbar">
              <div>
                <h2>
                  {listing?.type === "search"
                    ? `「${listing.query.keyword}」的搜索结果`
                    : listing?.type === "feed"
                      ? feedLabels[listing.kind]
                      : "小说"}
                </h2>
                <p role="status">
                  已获取 {items.length} 篇 · 筛选后 {results.length} 篇
                </p>
              </div>
              <div className="toolbar-actions">
                <button
                  className={
                    filtersOpen ? "filter-toggle open" : "filter-toggle"
                  }
                  aria-expanded={filtersOpen}
                  aria-controls="advanced-filters"
                  onClick={() => setFiltersOpen((open) => !open)}
                >
                  高级筛选
                  {activeFilters(rules) > 0 && (
                    <span className="badge">{activeFilters(rules)}</span>
                  )}
                </button>
                <SortFields rules={rules} onChange={setRules} />
              </div>
            </div>
            {filtersOpen && (
              <FilterPanel
                rules={rules}
                onChange={setRules}
                onRestore={restoreDefaults}
                onSaveDefault={saveDefaults}
              />
            )}
            {!results.length && (
              <div className="empty">
                <h3>
                  {busy
                    ? "正在获取…"
                    : listing
                      ? "当前没有符合条件的作品"
                      : "输入标签开始搜索"}
                </h3>
                {!busy && (
                  <p>
                    {listing
                      ? "调整筛选条件，或继续获取更多候选。"
                      : "获取后可按收藏、浏览、字数和标签筛选。"}
                  </p>
                )}
              </div>
            )}
            <div className="novel-list">
              {results.map((novel) => (
                <NovelCard
                  key={novel.id}
                  novel={novel}
                  onOpen={() => openNovel(novel)}
                  onAuthor={openAuthor}
                />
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
            {listing && !cursor && !busy && (
              <p className="end-note">
                当前没有更多可获取的结果，覆盖范围以 Pixiv 返回为准。
              </p>
            )}
          </main>
        </>
      )}
      {/* Stays mounted beneath an opened novel so the fetched pages survive going back. */}
      {ready &&
        views.map(
          (view) =>
            view.type === "author" && (
              <AuthorPage
                key={view.id}
                id={view.id}
                name={view.name}
                provider={provider}
                hidden={settingsOpen || view !== current}
                onOpen={openNovel}
                close={closeView}
              />
            ),
        )}
    </div>
  );
}
