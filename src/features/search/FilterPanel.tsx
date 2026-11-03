import { useState } from "react";
import { asError } from "../../platform/pixiv";
import type { LocalRules } from "./types";

const splitWords = (text: string) =>
  text
    .split(/[,，\n]/)
    .map((value) => value.trim())
    .filter(Boolean);
const lists = [
  {
    key: "excludedTags",
    label: "排除标签",
    hint: "完全匹配，多个用逗号分隔",
    placeholder: "恐怖, 悲剧",
  },
  {
    key: "excludedKeywords",
    label: "排除关键词",
    hint: "匹配标题与简介，多个用逗号分隔",
    placeholder: "不想看到的内容",
  },
] as const;
const ranges = [
  { key: "bookmarks", label: "收藏数" },
  { key: "views", label: "浏览数" },
  { key: "textLength", label: "字数" },
] as const;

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
    <aside className="filters">
      <div className="section-top">
        <h2>精细筛选</h2>
        <button className="text-button" onClick={onRestore}>
          恢复默认
        </button>
      </div>
      {lists.map((field) => (
        <label key={field.key}>
          {field.label}
          <small>{field.hint}</small>
          <input
            value={rules[field.key].join(",")}
            placeholder={field.placeholder}
            onChange={(e) =>
              onChange({ ...rules, [field.key]: e.target.value.split(/[,，]/) })
            }
            onBlur={() =>
              onChange({
                ...rules,
                [field.key]: splitWords(rules[field.key].join(",")),
              })
            }
          />
        </label>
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
      <button className="text-button" onClick={saveDefault}>
        将当前关键词与条件设为默认
      </button>
      {notice && (
        <p className="filter-note" role="status">
          {notice}
        </p>
      )}
      <p className="filter-note">
        筛选仅作用于已获取结果。更换条件无需重新获取。
      </p>
    </aside>
  );
}
