import { useEffect, useState } from 'react';
import {
  connectGoogleDrive,
  disconnectGoogleDrive,
  getGoogleClientId,
  setGoogleClientId,
  subscribeSyncStatus,
  syncNow,
  type SyncStatus,
} from '../lib/driveSync';
import { useStore } from '../store';
import { useUi } from '../ui';

function formatTime(value: number | null): string {
  if (!value) return '还没有';
  return new Date(value).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function DriveSyncPanel() {
  const { state, dispatch } = useStore();
  const ui = useUi();
  const [clientId, setClientId] = useState(getGoogleClientId);
  const [status, setStatus] = useState<SyncStatus | null>(null);

  useEffect(() => subscribeSyncStatus(setStatus), []);

  function saveClientId() {
    setGoogleClientId(clientId);
    ui.toast(clientId.trim() ? 'Client ID 已保存' : '已清空 Client ID');
  }

  async function connect() {
    setGoogleClientId(clientId);
    try {
      await connectGoogleDrive();
      const result = await syncNow(state);
      if (result.action === 'pulled' && result.state) {
        dispatch({ type: 'replace', state: result.state, now: Date.now() });
        ui.toast('已从 Google Drive 拉回进度');
      } else if (result.action === 'pushed') {
        ui.toast('已把本地进度上传到 Google Drive');
      } else {
        ui.toast('本地和云端进度一致');
      }
    } catch (error) {
      ui.toast(error instanceof Error ? error.message : '连接失败');
    }
  }

  async function sync() {
    try {
      const result = await syncNow(state);
      if (result.action === 'pulled' && result.state) {
        dispatch({ type: 'replace', state: result.state, now: Date.now() });
        ui.toast('已从云端更新到较新进度');
      } else if (result.action === 'pushed') {
        ui.toast('已上传到 Google Drive');
      } else {
        ui.toast('已经是最新');
      }
    } catch (error) {
      ui.toast(error instanceof Error ? error.message : '同步失败');
    }
  }

  async function disconnect() {
    await disconnectGoogleDrive();
    ui.toast('已断开 Google Drive');
  }

  return (
    <section className="panel drive-panel">
      <h2>Google Drive 同步</h2>
      <p className="drive-lead">
        进度会存进你账号的 Drive「应用数据」目录，换浏览器登录后可拉回来。需要先在 Google Cloud 建一个 Web 应用 OAuth Client ID，并启用 Drive API。
      </p>
      <label className="field">
        OAuth Client ID
        <input
          value={clientId}
          onChange={(event) => setClientId(event.target.value)}
          onBlur={saveClientId}
          placeholder="xxxx.apps.googleusercontent.com"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
      </label>
      <p className="drive-help">
        授权的 JavaScript 来源同时加上本地 <code>http://localhost:5173</code> 和线上网站地址。重定向 URI 可留空。
      </p>
      <div className="drive-actions">
        {status?.connected ? (
          <>
            <button className="primary" type="button" disabled={status.busy} onClick={() => void sync()}>
              {status.busy ? '同步中…' : '立即同步'}
            </button>
            <button className="text-btn" type="button" disabled={status.busy} onClick={() => void disconnect()}>
              断开
            </button>
          </>
        ) : (
          <button className="primary" type="button" disabled={status?.busy || !clientId.trim()} onClick={() => void connect()}>
            {status?.busy ? '连接中…' : '连接 Google Drive'}
          </button>
        )}
      </div>
      <p className="drive-meta">
        {status?.connected ? `已连接${status.email ? ` · ${status.email}` : ''}` : '未连接'}
        {' · '}
        上次同步 {formatTime(status?.lastSyncAt ?? null)}
      </p>
      {status?.lastError ? <p className="form-error">{status.lastError}</p> : null}
    </section>
  );
}
