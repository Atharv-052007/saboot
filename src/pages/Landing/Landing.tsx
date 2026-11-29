import { Link } from 'react-router-dom';
import { ArrowRight, Camera, Hammer, ShieldCheck, Stamp, Users } from 'lucide-react';
import { Logo } from '../../components/common/ui';
import { currentUser, useStore } from '../../store';

const STEPS = [
  { icon: <Camera className="w-4 h-4" />, t: 'Community report', d: 'A resident reports a broken light or footpath with a photo.' },
  { icon: <Hammer className="w-4 h-4" />, t: 'Authority action', d: 'The department accepts it and works on the repair.' },
  { icon: <Stamp className="w-4 h-4" />, t: 'Repair evidence', d: 'An after photo is hashed and checked for reuse and dates.' },
  { icon: <Users className="w-4 h-4" />, t: 'Independent verification', d: 'Two community members, not the reporter, inspect the fix.' },
  { icon: <ShieldCheck className="w-4 h-4" />, t: 'Accountable verdict', d: 'Verified, not verified, or disputed — with the reason shown.' },
];

export default function Landing() {
  const user = useStore((s) => currentUser(s));
  return (
    <div className="min-h-screen bg-paper">
      <header className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between">
        <Logo />
        <Link to={user ? '/app' : '/login'} className="btn-primary">{user ? 'Open workspace' : 'Sign in'}<ArrowRight className="w-4 h-4" /></Link>
      </header>
      <section className="max-w-6xl mx-auto px-5 pt-14 pb-16 grid lg:grid-cols-[1.15fr_1fr] gap-12 items-center">
        <div>
          <div className="eyebrow">PS01 · SafeRoute · Women, safety & public spaces</div>
          <h1 className="text-[40px] md:text-[52px] font-semibold leading-[1.05] mt-4">A complaint isn't fixed<br />until someone can <span className="text-accent">prove it.</span></h1>
          <p className="text-[16px] text-ink-3 mt-5 max-w-xl">
            SABOOT — "proof" — sits between a department's "closed" and the public record. Repairs to streetlights, footpaths and underpasses
            are accepted only after the evidence is checked and two independent residents confirm the fix.
          </p>
          <div className="flex flex-wrap gap-3 mt-8">
            <Link to="/login" className="btn-primary h-10 px-4">Try the demo<ArrowRight className="w-4 h-4" /></Link>
            <a href="#how" className="btn-secondary h-10 px-4">How verification works</a>
          </div>
          <p className="text-[12px] text-ink-4 mt-6">Includes clearly labelled demonstration records. Not connected to any municipal system. No live location tracking.</p>
        </div>
        <div className="card p-6 relative">
          <div className="flex items-center justify-between">
            <span className="mono text-ink-3">SB-1006 · Hadapsar</span>
            <span className="text-[11px] text-ink-4">DEMO</span>
          </div>
          <div className="font-semibold text-[16px] mt-3">Open drain beside walking path</div>
          <div className="mt-5 space-y-2 text-[13px]">
            <div className="flex justify-between"><span className="text-ink-3">Authority claim</span><span>Repaired, covers installed</span></div>
            <div className="flex justify-between"><span className="text-ink-3">Photo checks</span><span className="text-ok">Unique · No reuse found</span></div>
            <div className="flex justify-between"><span className="text-ink-3">Verifier 1</span><span className="text-ok">Fixed</span></div>
            <div className="flex justify-between"><span className="text-ink-3">Verifier 2</span><span className="text-bad">Not fixed — 20 m still open</span></div>
          </div>
          <div className="mt-6 inline-flex flex-col px-3.5 py-2 border-2 border-warn text-warn rounded-sm -rotate-2">
            <span className="text-[10px] font-bold tracking-[0.2em] opacity-80">SABOOT VERDICT</span>
            <span className="text-[17px] font-bold uppercase">Disputed</span>
          </div>
        </div>
      </section>
      <section id="how" className="border-t border-line bg-white">
        <div className="max-w-6xl mx-auto px-5 py-14">
          <div className="eyebrow">The verified closure workflow</div>
          <div className="grid md:grid-cols-5 gap-px bg-line border border-line rounded-md overflow-hidden mt-5">
            {STEPS.map((s, i) => (
              <div key={s.t} className="bg-white p-5">
                <div className="flex items-center gap-2 text-ink-3"><span className="mono">0{i + 1}</span>{s.icon}</div>
                <div className="font-semibold mt-3">{s.t}</div>
                <p className="text-[13px] text-ink-3 mt-1">{s.d}</p>
              </div>
            ))}
          </div>
          <div className="grid md:grid-cols-3 gap-6 mt-10 text-[13px]">
            <div><div className="font-semibold">Authorities cannot self-certify</div><p className="text-ink-3 mt-1">The department submits evidence. Only two independent community verifications can produce "Verified Fixed".</p></div>
            <div><div className="font-semibold">Evidence checks are shown, not hidden</div><p className="text-ink-3 mt-1">SHA-256, visual similarity and camera-date checks flag reused photos. They are supportive signals, never proof on their own.</p></div>
            <div><div className="font-semibold">Privacy by design</div><p className="text-ink-3 mt-1">No live tracking. Areas are picked manually, precise coordinates are attached only when a reporter chooses to share them, and photo metadata is stripped before storage.</p></div>
          </div>
        </div>
      </section>
      <footer className="max-w-6xl mx-auto px-5 py-8 text-[12px] text-ink-4 flex justify-between"><span>SABOOT · Pune Hacks by Nerds Room</span><span>Know the risks. Report the problem. Verify the fix.</span></footer>
    </div>
  );
}
