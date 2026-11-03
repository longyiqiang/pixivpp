import { useState } from "react";
import { defaultPreferences } from "../settings/preferences";
import type { ReadingSettings } from "../settings/preferences";

const ranges = [
  { key: "fontSize", label: "字号", min: 12, max: 40, step: 1 },
  { key: "lineHeight", label: "行距", min: 1.2, max: 3, step: 0.05 },
  { key: "paragraphSpacing", label: "段间距", min: 0, max: 3, step: 0.1 },
  { key: "width", label: "阅读宽度", min: 320, max: 1200, step: 20 },
] as const;

// Changes apply and persist immediately; custom CSS applies on demand.
export function ReadingPanel({
  reading,
  onChange,
}: {
  reading: ReadingSettings;
  onChange: (value: ReadingSettings) => void;
}) {
  const [css, setCss] = useState(reading.customCss);
  const set = (changes: Partial<ReadingSettings>) =>
    onChange({ ...reading, ...changes });
  function applyCss(value: string) {
    setCss(value);
    set({ customCss: value });
  }
  return (
    <div className="settings-card reading-panel">
      {reading.customCss && (
        <button onClick={() => applyCss("")}>关闭自定义样式</button>
      )}
      <div className="settings-grid">
        <label>
          主题
          <select
            value={reading.theme}
            onChange={(e) =>
              set({
                theme: e.target.value as ReadingSettings["theme"],
                customColors: false,
              })
            }
          >
            <option value="paper">暖纸</option>
            <option value="day">日间</option>
            <option value="night">夜间</option>
          </select>
        </label>
        <label>
          字体
          <select
            value={reading.font}
            onChange={(e) =>
              set({ font: e.target.value as ReadingSettings["font"] })
            }
          >
            <option value="serif">衬线字体</option>
            <option value="sans">无衬线字体</option>
            <option value="system">系统字体</option>
          </select>
        </label>
        {ranges.map((field) => (
          <label key={field.key}>
            {field.label} · {reading[field.key]}
            <input
              type="range"
              min={field.min}
              max={field.max}
              step={field.step}
              value={reading[field.key]}
              onChange={(e) => set({ [field.key]: Number(e.target.value) })}
            />
          </label>
        ))}
        <label className="checkbox-label">
          <input
            type="checkbox"
            checked={reading.customColors}
            onChange={(e) => set({ customColors: e.target.checked })}
          />
          使用自定义颜色
        </label>
        <label>
          背景颜色
          <input
            type="color"
            value={reading.background}
            onChange={(e) => set({ background: e.target.value })}
          />
        </label>
        <label>
          文字颜色
          <input
            type="color"
            value={reading.foreground}
            onChange={(e) => set({ foreground: e.target.value })}
          />
        </label>
      </div>
      <details>
        <summary>高级：自定义阅读 CSS</summary>
        <p className="help-text">
          可使用 .reader、.reader p、.reader h2、ruby
          等选择器。样式仅作用于正文，外部资源加载被禁用。
        </p>
        <textarea
          aria-label="自定义阅读 CSS"
          className="css-editor"
          spellCheck={false}
          value={css}
          onChange={(e) => setCss(e.target.value.slice(0, 20000))}
          placeholder={".reader p { text-indent: 2em; }"}
        />
        <div className="button-row">
          <button
            disabled={css === reading.customCss}
            onClick={() => applyCss(css)}
          >
            应用样式
          </button>
          <button
            onClick={() => {
              setCss("");
              onChange(defaultPreferences().reading);
            }}
          >
            恢复默认阅读样式
          </button>
        </div>
      </details>
    </div>
  );
}
