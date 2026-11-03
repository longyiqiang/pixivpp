import { useId, useState } from "react";
import { asError } from "../../platform/pixiv";
import { sortRules } from "../settings/preferences";
import type { LocalRules, SortField } from "./types";

const splitWords = (text: string) =>
  text
    .split(/[,，\n]/)
    .map((value) => value.trim())
    .filter(Boolean);
const lists = [
  {
    key: "excludedTags",
    label: "排除标签",
    hint: "与标签完全一致，回车或逗号添加",
    placeholder: "输入要排除的标签",
  },
  {
    key: "excludedKeywords",
    label: "排除关键词",
    hint: "匹配标题与简介，回车或逗号添加",
    placeholder: "输入要排除的关键词",
  },
] as const;
const ranges = [
  { key: "bookmarks", label: "收藏数" },
  { key: "views", label: "浏览数" },
  { key: "textLength", label: "字数" },
] as const;

export const activeFilters = (rules: LocalRules) =>
  lists.filter((field) => rules[field.key].some((word) => word.trim())).length +
  ranges.filter(
    (field) =>
      rules[field.key].min !== undefined || rules[field.key].max !== undefined,
  ).length;

// Chips wrap onto new lines, so long lists stay fully visible and editable.
function WordList({
  label,
  hint,
  placeholder,
  words,
  onChange,
}: {
  label: string;
  hint: string;
  placeholder: string;
  words: string[];
  onChange: (value: string[]) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  function commit(text: string) {
    const added = splitWords(text).filter((word) => !words.includes(word));
    if (added.length) onChange([...words, ...added]);
    setDraft("");
  }
  return (
    <div className="word-field">
      <label htmlFor={id}>{label}</label>
      <small>{hint}</small>
      <div className="word-list">
        {words.map((word) => (
          <span className="chip" key={word}>
            {word}
            <button
              type="button"
              aria-label={`移除 ${word}`}
              onClick={() => onChange(words.filter((w) => w !== word))}
            >
              ×
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          placeholder={words.length ? "" : placeholder}
          onChange={(e) => {
            const value = e.target.value;
            if (/[,，\n]/.test(value)) commit(value);
            else setDraft(value);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              commit(draft);
            } else if (e.key === "Backspace" && !draft && words.length) {
              onChange(words.slice(0, -1));
            }
          }}
          onBlur={() => commit(draft)}
        />
      </div>
    </div>
  );
}

export function FilterFields({
  rules,
  onChange,
}: {
  rules: LocalRules;
  onChange: (value: LocalRules) => void;
}) {
  return (
    <div className="filter-fields">
      {lists.map((field) => (
        <WordList
          key={field.key}
          label={field.label}
          hint={field.hint}
          placeholder={field.placeholder}
          words={rules[field.key]}
          onChange={(words) => onChange({ ...rules, [field.key]: words })}
        />
      ))}
      {ranges.map((field) => (
        <div className="range-fields" key={field.key}>
          <span>{field.label}</span>
          {(["min", "max"] as const).map((bound) => (
            <label key={bound}>
              {bound === "min" ? "下限" : "上限"}
              <input
                type="number"
                min="0"
                step="1"
                placeholder="不限"
                value={rules[field.key][bound] ?? ""}
                onChange={(e) =>
                  onChange({
                    ...rules,
                    [field.key]: {
                      ...rules[field.key],
                      [bound]:
                        e.target.value === ""
                          ? undefined
                          : Math.max(0, Number(e.target.value)),
                    },
                  })
                }
              />
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}

export function SortFields({
  rules,
  onChange,
}: {
  rules: LocalRules;
  onChange: (value: LocalRules) => void;
}) {
  const [{ field, direction }] = rules.sort;
  return (
    <>
      <select
        aria-label="排序"
        value={field}
        onChange={(e) =>
          onChange({
            ...rules,
            sort: sortRules(e.target.value as SortField, direction),
          })
        }
      >
        <option value="bookmarks">收藏数</option>
        <option value="views">浏览数</option>
        <option value="publishedAt">发布日期</option>
      </select>
      <select
        aria-label="排序方向"
        value={direction}
        onChange={(e) =>
          onChange({
            ...rules,
            sort: sortRules(field, e.target.value as "asc" | "desc"),
          })
        }
      >
        <option value="desc">降序</option>
        <option value="asc">升序</option>
      </select>
    </>
  );
}

export function FilterPanel({
  rules,
  onChange,
  onRestore,
  onSaveDefault,
}: {
  rules: LocalRules;
  onChange: (value: LocalRules) => void;
  onRestore: () => void;
  // Throws when the current conditions are invalid.
  onSaveDefault: () => void;
}) {
  const [notice, setNotice] = useState("");
  function saveDefault() {
    try {
      onSaveDefault();
      setNotice("已设为默认，下次启动或点击“恢复默认”时使用。");
    } catch (reason) {
      setNotice(asError(reason).message);
    }
  }
  return (
    <div className="filters" id="advanced-filters">
      <FilterFields rules={rules} onChange={onChange} />
      <div className="filter-actions">
        <span className="filter-note">
          仅作用于已获取结果，调整无需重新获取。默认条件可在设置中修改。
        </span>
        <button className="text-button" onClick={onRestore}>
          恢复默认
        </button>
        <button className="text-button" onClick={saveDefault}>
          设为默认
        </button>
      </div>
      {notice && (
        <p className="filter-note" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
