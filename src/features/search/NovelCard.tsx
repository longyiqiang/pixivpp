import type { NovelSummary } from "../../domain/novel";

const number = (value: number | null) =>
  value === null ? "未知" : value.toLocaleString("zh-CN");

export function NovelCard({
  novel,
  onOpen,
  onAuthor,
}: {
  novel: NovelSummary;
  onOpen: () => void;
  // Omitted on the author's own page, where the link would lead back to itself.
  onAuthor?: (id: string, name: string) => void;
}) {
  const authorId = novel.authorId;
  return (
    <article className="novel-card">
      <div className="novel-info">
        {novel.series && <div className="series">{novel.series.title}</div>}
        <h3>
          <button onClick={onOpen}>{novel.title}</button>
        </h3>
        <div className="novel-meta">
          {onAuthor && authorId ? (
            <button
              className="author author-link"
              onClick={() => onAuthor(authorId, novel.author)}
            >
              {novel.author}
            </button>
          ) : (
            <span className="author">{novel.author}</span>
          )}
          <span>{novel.publishedAt.slice(0, 10)}</span>
        </div>
        <p>{novel.caption}</p>
        <div className="tags">
          {novel.tags.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </div>
        <div className="statistics">
          <span>{number(novel.textLength)} 字</span>
          <span className="bookmarks">
            <span
              className={novel.isBookmarked ? "heart saved" : "heart"}
              role="img"
              aria-label={novel.isBookmarked ? "已收藏" : "未收藏"}
            >
              {novel.isBookmarked ? "♥" : "♡"}
            </span>{" "}
            收藏 {number(novel.bookmarks)}
          </span>
          <span>浏览 {number(novel.views)}</span>
        </div>
      </div>
    </article>
  );
}
