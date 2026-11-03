import { useState } from "react";
import {
  asError,
  importToken,
  login,
  logout,
  nativeAvailable,
} from "../../platform/pixiv";
import type { Account, AccountStatus } from "../../platform/pixiv";
import { FilterFields, SortFields } from "../search/FilterPanel";
import { validateRules } from "../search/plan";
import { defaultRules } from "../search/types";
import type { LocalRules } from "../search/types";

export function Settings({
  account,
  accountError,
  onAccount,
  onResetReading,
  filterDefaults,
  onFilterDefaults,
  close,
}: {
  account: Account | null;
  accountError: string;
  onAccount: (value: AccountStatus) => void;
  onResetReading: () => void;
  filterDefaults: LocalRules;
  onFilterDefaults: (value: LocalRules) => void;
  close: () => void;
}) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState("");
  const [filters, setFilters] = useState(() => structuredClone(filterDefaults));
  const [filterError, setFilterError] = useState("");
  // Saves on every valid change, so new searches always start from these rules.
  function changeFilters(value: LocalRules) {
    setFilters(value);
    try {
      validateRules(value);
      onFilterDefaults(structuredClone(value));
      setFilterError("");
    } catch (reason) {
      setFilterError(asError(reason).message);
    }
  }
  async function accountAction(action: () => Promise<void | AccountStatus>) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await action();
      if (result) {
        onAccount(result);
        setToken("");
      }
    } catch (reason) {
      setError(asError(reason).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="settings-page">
      <div className="settings-heading">
        <h1>设置</h1>
        <button onClick={close}>← 返回</button>
      </div>
      <section className="settings-card">
        <h2>Pixiv 账号</h2>
        <p>
          {account
            ? `已登录：${account.name}（${account.id}）`
            : "登录后即可搜索并阅读真实 Pixiv 小说。"}
        </p>
        {accountError && (
          <p className="error" role="alert">
            {accountError}
          </p>
        )}
        {!nativeAvailable && (
          <p className="error">在线功能需要在独立 App 中使用。</p>
        )}
        <div className="button-row">
          <button
            className="primary"
            disabled={busy || !nativeAvailable}
            onClick={() => void accountAction(login)}
          >
            {account ? "切换账号" : "登录 Pixiv"}
          </button>
          {account && (
            <button
              disabled={busy}
              onClick={() =>
                void accountAction(async () => {
                  await logout();
                  onAccount({ account: null, error: null });
                })
              }
            >
              退出登录
            </button>
          )}
        </div>
        <small className="help-text">
          在弹出的 Pixiv 页面完成登录。登录凭据由系统安全存储保管。
        </small>
        <details>
          <summary>高级：使用 Refresh Token 登录</summary>
          <p className="help-text">
            已有第三方客户端令牌时可使用此方式。令牌只发送给
            Pixiv，并保存到本机系统安全存储。
          </p>
          <label>
            Refresh Token
            <input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="粘贴令牌"
            />
          </label>
          <button
            disabled={busy || !token.trim() || !nativeAvailable}
            onClick={() => void accountAction(() => importToken(token))}
          >
            验证并登录
          </button>
        </details>
      </section>
      <section className="settings-card">
        <h2>默认筛选</h2>
        <p>
          修改即时保存，并立即应用到搜索页；每次启动也从这里开始。在搜索页“高级筛选”中的临时调整不会改动这里。
        </p>
        <FilterFields rules={filters} onChange={changeFilters} />
        <div className="default-sort">
          <span>默认排序</span>
          <SortFields rules={filters} onChange={changeFilters} />
        </div>
        {filterError && (
          <p className="error" role="alert">
            {filterError}
          </p>
        )}
        <div className="button-row">
          <button onClick={() => changeFilters(defaultRules())}>
            清空默认筛选
          </button>
        </div>
      </section>
      <section className="settings-card">
        <h2>阅读偏好</h2>
        <p>阅读样式在阅读页的“排版”面板中调整，修改即时保存。</p>
        <div className="button-row">
          <button
            onClick={() => {
              onResetReading();
              setMessage("已恢复默认阅读样式。");
            }}
          >
            恢复默认阅读样式
          </button>
        </div>
      </section>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="save-message">
          {message}
        </p>
      )}
    </main>
  );
}
