import { useState } from 'react';
import { useAccount } from '../store';

export function AccountPanel() {
  const account = useAccount();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(kind: 'login' | 'register') {
    setError(null);
    try {
      if (kind === 'login') await account.login(username.trim(), password);
      else await account.register(username.trim(), password);
      setPassword('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '没能完成');
    }
  }

  return (
    <section className="panel drive-panel">
      <h2>账号</h2>
      {account.username ? (
        <>
          <p className="drive-lead">已登录 {account.username}。背词记录保存在这台服务器上，换设备登录同一账号就能接着背。</p>
          <div className="drive-actions">
            <button className="text-btn" type="button" disabled={account.busy} onClick={() => void account.logout()}>
              退出登录
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="drive-lead">注册一个账号。之后学习进度跟账号走，不跟这一台浏览器走。</p>
          <label className="field">
            用户名
            <input
              value={username}
              maxLength={24}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              onChange={(event) => setUsername(event.target.value)}
            />
          </label>
          <label className="field">
            密码
            <input
              type="password"
              value={password}
              maxLength={72}
              onChange={(event) => setPassword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void submit('login');
              }}
            />
          </label>
          <div className="drive-actions">
            <button className="primary" type="button" disabled={account.busy} onClick={() => void submit('login')}>
              登录
            </button>
            <button className="text-btn" type="button" disabled={account.busy} onClick={() => void submit('register')}>
              注册
            </button>
          </div>
          {error ? <p className="form-error">{error}</p> : null}
        </>
      )}
    </section>
  );
}
