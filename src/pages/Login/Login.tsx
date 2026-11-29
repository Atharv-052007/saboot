import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, ShieldHalf, UserRound } from 'lucide-react';
import { DEMO_PASSWORD } from '../../data/seed';
import { login, loginAs, useStore } from '../../store';
import { DemoTag, Logo } from '../../components/common/ui';
import type { Role } from '../../types';

const ICON: Record<Role, JSX.Element> = { community: <UserRound className="w-4 h-4" />, authority: <Building2 className="w-4 h-4" />, admin: <ShieldHalf className="w-4 h-4" /> };
const GROUP: Record<Role, string> = { community: 'Community members', authority: 'Authority', admin: 'Platform admin' };

export default function Login() {
  const users = useStore((s) => s.data?.users ?? []);
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const go = () => nav(from && from.startsWith('/app') ? from : '/app', { replace: true });
  function submit(e: FormEvent) {
    e.preventDefault();
    const r = login(email, pw, DEMO_PASSWORD);
    if (r.ok) go();
    else setErr(r.error);
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-[1fr_1.1fr]">
      <div className="hidden lg:flex flex-col justify-between bg-ink text-white p-10">
        <Link to="/"><Logo inverse /></Link>
        <div>
          <div className="text-[32px] font-semibold leading-tight max-w-md">Know the risks.<br />Report the problem.<br /><span className="text-[#8EA6FF]">Verify the fix.</span></div>
          <p className="text-white/60 mt-4 max-w-md">Each role sees a different workspace. Permissions are enforced on every action, not just hidden in the menu.</p>
        </div>
        <div className="text-[12px] text-white/40">Prototype · All accounts below are demo identities</div>
      </div>
      <div className="flex items-center justify-center p-5 md:p-10">
        <div className="w-full max-w-[440px]">
          <div className="lg:hidden mb-8"><Logo /></div>
          <h1 className="text-[22px] font-semibold">Sign in</h1>
          <p className="text-ink-3 mt-1">Use a demo account. The password for every account is <span className="mono bg-paper-2 px-1 py-0.5 rounded">{DEMO_PASSWORD}</span>.</p>
          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input id="email" className="input" value={email} onChange={(e) => { setEmail(e.target.value); setErr(null); }} placeholder="asha@demo.saboot" autoComplete="username" />
            </div>
            <div>
              <label className="label" htmlFor="pw">Password</label>
              <input id="pw" type="password" className="input" value={pw} onChange={(e) => { setPw(e.target.value); setErr(null); }} autoComplete="current-password" />
            </div>
            {err && <div className="err">{err}</div>}
            <button className="btn-primary w-full h-10">Sign in<ArrowRight className="w-4 h-4" /></button>
          </form>
          <div className="flex items-center gap-3 my-7"><div className="divider flex-1" /><span className="text-[12px] text-ink-4">or continue as</span><div className="divider flex-1" /></div>
          <div className="flex items-center gap-2 mb-3"><DemoTag /><span className="text-[12px] text-ink-3">Quick role switch for judges</span></div>
          <div className="space-y-4">
            {(['community', 'authority', 'admin'] as Role[]).map((role) => (
              <div key={role}>
                <div className="eyebrow mb-1.5">{GROUP[role]}</div>
                <div className="card divide-y divide-line">
                  {users.filter((u) => u.role === role).map((u) => (
                    <button key={u.id} onClick={() => { if (loginAs(u.id).ok) go(); }} className="w-full flex items-center gap-3 px-3.5 py-2.5 text-left hover:bg-paper transition-colors" data-testid={`login-${u.id}`}>
                      <span className="w-8 h-8 grid place-items-center rounded bg-paper-2 text-ink-2">{ICON[role]}</span>
                      <span className="flex-1 min-w-0"><span className="block text-[13px] font-medium">{u.name}</span><span className="block text-[12px] text-ink-3 truncate">{u.affiliation} · {u.email}</span></span>
                      <ArrowRight className="w-4 h-4 text-ink-4" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
