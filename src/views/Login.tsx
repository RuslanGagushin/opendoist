import { useRef, useState } from 'react';
import { ApiError, OpenDoistClient, normalizeServer, plainAddress } from '../api/client';
import { Icon } from '../components/Icon';
import { t } from '../lib/i18n';
import { useStore } from '../store/store';

export function Login() {
  const signIn = useStore((s) => s.signIn);
  const [server, setServer] = useState(() => {
    try {
      return localStorage.getItem('ot.lastServer') ?? '';
    } catch {
      return '';
    }
  });
  const [mode, setMode] = useState<'password' | 'token'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [shown, setShown] = useState(false);
  const secretRef = useRef<HTMLInputElement>(null);

  const run = async (fn: (c: OpenDoistClient, url: string) => Promise<void>) => {
    setErr('');
    setBusy(true);
    const url = normalizeServer(server);
    const c = new OpenDoistClient(url);
    try {
      try {
        await c.health();
      } catch {
        // Nothing secret goes unencrypted on its own: the address is filled in, and the user decides.
        const plain = plainAddress(server);
        if (plain && (await new OpenDoistClient(plain).health().then(() => true, () => false))) {
          setServer(plain);
          throw new Error(t('errPlainOnly', { url: plain }));
        }
        throw new Error(t('errServer', { url }));
      }
      try {
        localStorage.setItem('ot.lastServer', url);
      } catch {}
      await fn(c, url);
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.code === 'network') setErr(t('errNetwork'));
        else if (e.status === 429) setErr(t('errRateLimit'));
        else if (e.status >= 500) setErr(t('errServerFailed'));
        else if (challenge && (e.status === 400 || e.status === 401 || e.status === 403 || e.code.includes('code'))) setErr(t('errMfaCode'));
        else if (e.code === 'invalid_credentials' || (e.status === 401 && mode === 'password')) {
          setErr(t('errCredentials'));
          secretRef.current?.focus();
          secretRef.current?.select();
        }
        else if (e.code === 'no_session') setErr(t('errNoSession'));
        else if (e.status === 401) setErr(t('errToken'));
        else setErr(e.message);
      } else setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (challenge)
      return run(async (c, url) => {
        const r = await c.mfa(challenge, code.trim());
        await signIn(url, r.token);
      });
    if (mode === 'token') return run(async (_c, url) => signIn(url, token.trim()));
    return run(async (c, url) => {
      const r = await c.login(email.trim(), password);
      if ('mfaChallenge' in r) setChallenge(r.mfaChallenge);
      else await signIn(url, r.token);
    });
  };

  return (
    <main className="login">
      <form className="login-card" onSubmit={submit} aria-labelledby="login-title">
        <div className="logo">
          <img src="./icon.png" width={32} height={32} alt="" />
          {t('appName')}
        </div>
        <h1 id="login-title">{t('connectTitle')}</h1>
        <p className="login-note">{t('connectNote')}</p>
        <label className="field">
          <span>{t('serverUrl')}</span>
          <input
            required
            autoFocus={!server}
            placeholder="https://todo.example.com"
            value={server}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            onChange={(e) => setServer(e.target.value)}
          />
        </label>
        {challenge ? (
          <label className="field">
            <span>{t('mfaCode')}</span>
            <input autoFocus required inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
        ) : mode === 'password' ? (
          <>
            <label className="field">
              <span>{t('email')}</span>
              <input required type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="field">
              <span id="password-label">{t('password')}</span>
              <span className="secret">
                <input ref={secretRef} required type={shown ? 'text' : 'password'} autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-labelledby="password-label" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" className="icon-btn sm" aria-label={t('showPassword')} title={t(shown ? 'hidePassword' : 'showPassword')} aria-pressed={shown} onClick={() => setShown(!shown)}>
                  <Icon name={shown ? 'eyeOff' : 'eye'} size={18} />
                </button>
              </span>
            </label>
          </>
        ) : (
          <label className="field">
            <span id="token-label">{t('apiToken')}</span>
            <input
              required
              type="password"
              placeholder="ot_…"
              value={token}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-labelledby="token-label"
              aria-describedby="token-hint"
              onChange={(e) => setToken(e.target.value)}
            />
            <div className="hint" id="token-hint">
              {t('tokenHint')}
            </div>
          </label>
        )}
        {/* Always rendered, so screen readers announce a message that appears in it. */}
        <div className="err" role="alert" hidden={!err}>
          {err}
        </div>
        <button className="btn primary" disabled={busy}>
          {busy ? t('checking') : challenge ? t('verify') : t('signIn')}
        </button>
        {challenge && (
          <div className="alt">
            <button
              type="button"
              onClick={() => {
                setChallenge(null);
                setCode('');
                setErr('');
              }}
            >
              {t('back')}
            </button>
          </div>
        )}
        {!challenge && (
          <div className="alt">
            <button type="button" onClick={() => (setErr(''), setMode(mode === 'password' ? 'token' : 'password'))}>
              {mode === 'password' ? t('useToken') : t('usePassword')}
            </button>
          </div>
        )}
      </form>
    </main>
  );
}
