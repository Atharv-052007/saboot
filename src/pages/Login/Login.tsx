import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuthActions } from '@convex-dev/auth/react';
import { useQuery } from 'convex/react';
import { ArrowRight, Building2, ShieldHalf, UserRound } from 'lucide-react';
import { api } from '../../../convex/_generated/api';
import { DEMO_PASSWORD } from '../../data/seed';
import { currentUser, useStore } from '../../store';
import { errorMessage } from '../../lib/convex';
import { DemoTag, Logo, Spinner } from '../../components/common/ui';
import { cx } from '../../utils/format';
import type { Role } from '../../types';

const ICON: Record<Role, JSX.Element> = { community: <UserRound className="w-4 h-4" />, authority: <Building2 className="w-4 h-4" />, admin: <ShieldHalf className="w-4 h-4" /> };
const GROUP: Record<Role, string> = { community: 'Community members', authority: 'Authority', admin: 'Platform admin' };

export default function Login() {
  const { signIn } = useAuthActions();
  const demo = useQuery(api.demo.accounts) ?? [];
  const user = useStore((s) => currentUser(s));
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Navigate once the server profile has loaded, not when the sign-in call returns.
  useEffect(() => {
    if (user) nav(from && from.startsWith('/app') ? from : '/app', { replace: true });
  }, [user, from, nav]);

  async function run(key: string, params: Record<string, string>) {
    setBusy(key);
    setErr(null);
    try {
      await signIn('password', params);
    } catch (e) {
      setErr(errorMessage(e, 'Sign-in failed. Please try again.'));
      setBusy(null);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (mode === 'signUp' && name.trim().length < 2) return setErr('Enter your name.');
    if (pw.length < 8) return setErr('Use a password of at least 8 characters.');
    run('form', mode === 'signUp' ? { email: email.trim(), password: pw, name: name.trim(), flow: 'signUp' } : { email: email.trim(), password: pw, flow: 'signIn' });
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-[1fr_1.1fr]">
      <div className="hidden lg:flex flex-col justify-between bg-ink text-white p-10">
        <Link to="/"><Logo inverse /></Link>
        <div>
          <div className="text-[32px] font-semibold leading-tight max-w-md">Know the risks.<br />Report the problem.<br /><span className="text-[#8EA6FF]">Verify the fix.</span></div>
          <p className="text-white/60 mt-4 max-w-md">Each role sees a different workspace. Permissions are enforced by the server on every action, not just hidden in the menu.</p>
        </div>
        <div className="text-[12px] text-white/40">New accounts start as community members. Authority roles are assigned by an admin.</div>
      </div>
      <div className="flex items-center justify-center p-5 md:p-10">
        <div className="w-full max-w-[440px]">
          <div className="lg:hidden mb-8"><Logo /></div>
          <div className="flex gap-1 p-1 bg-paper-2 rounded-md w-fit mb-5">
            {(['signIn', 'signUp'] as const).map((m) => (
              <button key={m} type="button" onClick={() => { setMode(m); setErr(null); }} className={cx('h-8 px-3 rounded text-[13px]', mode === m ? 'bg-white shadow-sm font-medium' : 'text-ink-3 hover:text-ink')} data-testid={`mode-${m}`}>
                {m === 'signIn' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>
          <h1 className="text-[22px] font-semibold">{mode === 'signIn' ? 'Sign in' : 'Create a community account'}</h1>
          <p className="text-ink-3 mt-1">{mode === 'signIn' ? 'Use your SABOOT account.' : 'Report problems and independently verify repairs in your area.'}</p>
          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            {mode === 'signUp' && (
              <div>
                <label className="label" htmlFor="name">Full name</label>
                <input id="name" className="input" value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setErr(null); }} autoComplete="name" />
              </div>
            )}
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input id="email" type="email" className="input" value={email} onChange={(e) => { setEmail(e.target.value); setErr(null); }} placeholder="you@example.com" autoComplete="username" />
            </div>
            <div>
              <label className="label" htmlFor="pw">Password</label>
              <input id="pw" type="password" className="input" value={pw} onChange={(e) => { setPw(e.target.value); setErr(null); }} autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'} />
              {mode === 'signUp' && <div className="help">At least 8 characters.</div>}
            </div>
            {err && <div className="err" data-testid="auth-error">{err}</div>}
            <button className="btn-primary w-full h-10" disabled={!!busy}>{busy === 'form' ? <Spinner /> : null}{mode === 'signIn' ? 'Sign in' : 'Create account'}<ArrowRight className="w-4 h-4" /></button>
          </form>

          {demo.length > 0 && (
            <>
              <div className="flex items-center gap-3 my-7"><div className="divider flex-1" /><span className="text-[12px] text-ink-4">or try a demo identity</span><div className="divider flex-1" /></div>
              <div className="flex items-center gap-2 mb-3"><DemoTag /><span className="text-[12px] text-ink-3">Demo accounts only act on demo records. Password <span className="mono">{DEMO_PASSWORD}</span>.</span></div>
              <div className="space-y-4">
                {(['community', 'authority', 'admin'] as Role[]).map((role) => (
                  <div key={role}>
                    <div className="eyebrow mb-1.5">{GROUP[role]}</div>
                    <div className="card divide-y divide-line">
                      {demo.filter((u) => u.role === role).map((u) => (
                        <button key={u.email} disabled={!!busy} onClick={() => run(u.email, { email: u.email, password: DEMO_PASSWORD, flow: 'signIn' })} className="w-full flex items-center gap-3 px-3.5 py-2.5 text-left hover:bg-paper transition-colors" data-testid={`login-${u.email.split('@')[0]}`}>
                          <span className="w-8 h-8 grid place-items-center rounded bg-paper-2 text-ink-2">{busy === u.email ? <Spinner /> : ICON[role]}</span>
                          <span className="flex-1 min-w-0"><span className="block text-[13px] font-medium">{u.name}</span><span className="block text-[12px] text-ink-3 truncate">{u.affiliation} · {u.email}</span></span>
                          <ArrowRight className="w-4 h-4 text-ink-4" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
