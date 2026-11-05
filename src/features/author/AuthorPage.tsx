import { useEffect, useMemo, useRef, useState } from "react";
import { workLabels } from "../../domain/novel";
import type { AuthorProfile, NovelSummary, WorkKind } from "../../domain/novel";
import { asError } from "../../platform/pixiv";
import type { NovelProvider } from "../../providers/novel-provider";
import { filterAndSort } from "../search/filter";
import { SortFields } from "../search/FilterPanel";
import { NovelCard } from "../search/NovelCard";
import { defaultRules } from "../search/types";
import type { LocalRules } from "../search/types";
import { useSearchSession } from "../search/useSearchSession";

export function AuthorPage({
  id,
  name,
  provider,
  hidden,
  onOpen,
  close,
}: {
  id: string;
  name: string;
  provider: NovelProvider;
  hidden: boolean;
  onOpen: (novel: NovelSummary) => void;
  close: () => void;
}) {
  const [profile, setProfile] = useState<AuthorProfile | null>(null);
  const [profileError, setProfileError] = useState("");
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [kind, setKind] = useState<WorkKind>("novel");
  // No exclusions here: this page shows everything the author published.
  const [rules, setRules] = useState<LocalRules>(() => ({
    ...defaultRules(),
    sort: [{ field: "publishedAt", direction: "desc" }],
  }));
  const session = useSearchSession(provider);
  const { items, listing, cursor, busy, error } = session;
  const results = useMemo(() => filterAndSort(items, rules), [items, rules]);
  const totals: Record<WorkKind, number | null | undefined> = {
    novel: profile?.totalNovels,
  };
  const total = totals[kind];

  useEffect(() => {
    const controller = new AbortController();
    setProfileError("");
    provider
      .author(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setProfile(value);
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          setProfileError(asError(reason).message);
      });
    return () => controller.abort();
  }, [id, provider]);
  useEffect(() => {
    session.works(id, kind);
  }, [id, kind]);

  // Loading follows scrolling, and an error stops it so a failure cannot loop.
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!cursor || busy || error || !more.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) session.loadMore();
      },
      { rootMargin: "600px" },
    );
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [cursor, busy, error, listing]);

  const title = profile?.name ?? name;
  return (
    <main className="results author-page" hidden={hidden} aria-label="作者主页">
      <button className="author-back" onClick={close}>
        ← 返回
      </button>
      <header className="author-profile">
        <div className="author-avatar" aria-hidden="true">
          {profile?.avatar && !avatarFailed ? (
            <img
              src={profile.avatar}
              alt=""
              onError={() => setAvatarFailed(true)}
            />
          ) : (
            title.slice(0, 1)
          )}
        </div>
        <div className="author-details">
          <h1>{title}</h1>
          {profile?.comment && <p>{profile.comment}</p>}
        </div>
      </header>
      {profileError && (
        <p className="error" role="alert">
          {profileError}
        </p>
      )}
      <nav className="feed-tabs" aria-label="作品类型">
        {(Object.keys(workLabels) as WorkKind[]).map((value) => (
          <button
            key={value}
            className={value === kind ? "active" : ""}
            aria-current={value === kind ? "page" : undefined}
            onClick={() => setKind(value)}
          >
            {workLabels[value]}
          </button>
        ))}
      </nav>
      <div className="results-toolbar">
        <p role="status">
          已获取 {items.length} 篇
          {total !== null && total !== undefined && ` / 作者共 ${total} 篇`}
        </p>
        <div className="toolbar-actions">
          <SortFields rules={rules} onChange={setRules} />
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!results.length && !error && (
        <div className="empty">
          <h3>{busy ? "正在获取…" : "这位作者没有可显示的作品"}</h3>
        </div>
      )}
      <div className="novel-list">
        {results.map((novel) => (
          <NovelCard
            key={novel.id}
            novel={novel}
            onOpen={() => onOpen(novel)}
          />
        ))}
      </div>
      {cursor && (
        <button
          ref={more}
          className="load-more"
          disabled={busy}
          onClick={session.loadMore}
        >
          {busy ? "正在获取…" : "继续获取"}
        </button>
      )}
      {listing && !cursor && !busy && !error && results.length > 0 && (
        <p className="end-note">
          当前没有更多可获取的结果，覆盖范围以 Pixiv 返回为准。
        </p>
      )}
    </main>
  );
}
