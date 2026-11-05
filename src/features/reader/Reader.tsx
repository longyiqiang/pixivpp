import { useEffect, useMemo, useState } from "react";
import type { NovelContent } from "../../domain/novel";
import type { NovelProvider } from "../../providers/novel-provider";
import type { ReadingSettings } from "../settings/preferences";
import { asError } from "../../platform/pixiv";
import { readerDocument } from "./document";
import { ReadingPanel } from "./ReadingPanel";

export function Reader({
  id,
  author,
  provider,
  reading,
  onReadingChange,
  onAuthor,
  close,
}: {
  id: string;
  author: string;
  provider: NovelProvider;
  reading: ReadingSettings;
  onReadingChange: (value: ReadingSettings) => void;
  onAuthor?: () => void;
  close: () => void;
}) {
  const [content, setContent] = useState<NovelContent | null>(null);
  const [error, setError] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setContent(null);
    setError("");
    window.scrollTo(0, 0);
    provider
      .read(id, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setContent(value);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setError(asError(reason).message);
      });
    return () => controller.abort();
  }, [id, provider]);
  const document = useMemo(
    () =>
      content
        ? readerDocument(
            content.title,
            content.author || author,
            content.text,
            reading,
            content.images,
          )
        : "",
    [content, reading, author],
  );
  return (
    <section
      className={`reader theme-${reading.theme}`}
      aria-label="小说阅读器"
    >
      <div className="reader-toolbar">
        <div className="reader-nav">
          <button onClick={close}>← 返回</button>
          {onAuthor && (
            <button className="reader-author" onClick={onAuthor}>
              {author || "作者主页"}
            </button>
          )}
        </div>
        <button
          aria-expanded={panelOpen}
          onClick={() => setPanelOpen((open) => !open)}
        >
          排版
        </button>
      </div>
      {panelOpen && (
        <ReadingPanel reading={reading} onChange={onReadingChange} />
      )}
      {error && (
        <p className="error reader-status" role="alert">
          {error}
        </p>
      )}
      {!content && !error && (
        <p className="reader-status" role="status">
          正在加载正文…
        </p>
      )}
      {content && (
        <iframe
          className="reader-frame"
          title="小说正文"
          sandbox=""
          srcDoc={document}
        />
      )}
    </section>
  );
}
