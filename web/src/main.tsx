import { render } from 'preact';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './styles.css';
import { ApiError, api } from './api';
import { hideTip } from './components/charts';
import * as data from './data';
import { FmError } from './fm';
import { type Joined, type Prefs, loadJoined, loadMyInvite, loadPrefs, possessive, saveJoined, saveMyInvite, savePrefs, shortName } from './prefs';
import { prepare, type S, type Settings } from './stats';
import { wipeDevice } from './vault';
import { Landing } from './pages/Landing';
import { FindYourself } from './pages/FindYourself';
import { BoardPage } from './pages/Board';
import { StatsPage } from './pages/Stats';
import { GoalPage } from './pages/Goal';
import { SettingsPage } from './pages/Settings';
import { GuestMePage } from './pages/GuestMe';
import { PrivacyPage, VerifyPage } from './pages/Privacy';
import { UsagePage } from './pages/Usage';
import { AwardsPage } from './pages/Awards';
import { ContactPage } from './pages/Contact';
import { timeAgo } from './util';

export interface MemberData {
  user: { id: string; name: string; photoUrl: string | null; tz: string; totalCount: number; goalEnabled: boolean };
  sessions: S[];
  names: Record<string, string>;
  partners: Record<string, number>;
  settings: Settings & { goalTarget: number; goalDate: string };
  favorites: string[];
  unsure: ({ id: string } & data.Tomb)[];
  lastSync: number;
}

export interface League {
  key: string; // 'fav' or an invite code
  title: string; // "Your favorites" / "Nick's league"
  ids: string[];
  meId: string | null;
}

export interface Ctx {
  member: MemberData | null;
  joined: Joined[];
  guest: Joined | null; // no key: the league you joined through an invite link
  leagues: League[];
  owner: { id: string | null; invite: boolean } | null;
  prefs: Prefs;
  setPrefs: (p: Prefs) => void;
  tz: string;
  tick: number;
  syncing: boolean;
  error: string | null;
  setJoined: (j: Joined[]) => Promise<void>;
  connect: (key: string) => Promise<void>;
  resolveUnsure: (id: string, state: 'missed' | 'cancelled') => Promise<void>;
  lookupNames: (ids: string[]) => void;
  forget: (force?: boolean) => Promise<void>;
  setOwner: (o: Ctx['owner']) => void;
}

const browserTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const readHash = () => location.hash.replace(/^#\/?/, '');

function useRoute(): string {
  const [route, setRoute] = useState(readHash());
  useEffect(() => {
    const on = () => {
      setRoute(readHash());
      hideTip();
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    window.addEventListener('scroll', hideTip, { passive: true });
    return () => {
      window.removeEventListener('hashchange', on);
      window.removeEventListener('scroll', hideTip);
    };
  }, []);
  return route.split('?')[0];
}

type Phase = 'loading' | 'landing' | 'importing' | 'ready';

const claimed = new Set<string>();

function App() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [version, setVersion] = useState(0); // bumps when the local store changes
  const [joined, setJoinedState] = useState<Joined[]>([]);
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs());
  const [owner, setOwner] = useState<Ctx['owner']>(null);
  const [tick, setTick] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const route = useRoute();
  const keyRef = useRef<string | null>(null);
  const storeRef = useRef<data.Store | null>(null);
  const busy = useRef(false);

  const bump = () => setVersion((v) => v + 1);

  const setJoined = useCallback(async (j: Joined[]) => {
    await saveJoined(j);
    setJoinedState(j);
  }, []);

  /** One refresh cycle for someone with a key: Focusmate first, then the owner's server-side watch. */
  const sync = useCallback(async (isOwner: boolean) => {
    const key = keyRef.current;
    const store = storeRef.current;
    if (!key || !store || busy.current) return;
    busy.current = true;
    setSyncing(true);
    try {
      await data.refreshRecent(key, store);
      if (isOwner) {
        const w = await api.ownerWatch().catch(() => null);
        if (w) {
          data.mergeWatch(store, w.rows);
          await data.saveStore(store);
        }
      }
      setError(null);
    } catch (e) {
      if (e instanceof FmError && (e.status === 401 || e.status === 403)) setError('invalid_key');
      else if (e instanceof FmError && e.status === 0) setError('offline');
    } finally {
      busy.current = false;
      setSyncing(false);
      bump();
      setTick((t) => t + 1);
    }
  }, []);

  const importAll = useCallback(async () => {
    const key = keyRef.current!;
    const store = storeRef.current!;
    setPhase('importing');
    setProgress(0);
    try {
      await data.fullLoad(key, store, setProgress);
      await data.refreshRecent(key, store);
    } catch (e) {
      if (e instanceof FmError && (e.status === 401 || e.status === 403)) setError('invalid_key');
    }
    bump();
    setPhase('ready');
  }, []);

  const start = useCallback(async () => {
    // Invite and owner links arrive in the URL fragment, which browsers never send to any server.
    const h = readHash();
    let j = await loadJoined();
    let o: Ctx['owner'] = null;
    try {
      if (h.startsWith('join/')) {
        const code = h.slice(5);
        try {
          const info = await api.league(code);
          // Added next to any league you already have; never replaces one (a link only proves you have the link).
          if (!j.some((x) => x.code === code)) j = [...j, { code, info, personId: null }];
          else j = j.map((x) => (x.code === code ? { ...x, info } : x));
          await saveJoined(j);
          localStorage.setItem('fl.league', code);
        } catch {
          setNotice('That invite link is not valid any more. Ask for a new one.');
        }
        history.replaceState(null, '', '/#/');
      } else if (h.startsWith('owner/')) {
        const [token, code] = h.slice(6).split('/');
        try {
          if (!claimed.has(token)) {
            claimed.add(token); // a one-time link: never send it twice
            await api.ownerClaim(token);
          }
          if (code) await saveMyInvite({ code, manage: null });
        } catch {
          // Only complain if this browser isn't signed in as owner anyway.
          const ok = await api.owner().then((r) => r.owner).catch(() => false);
          if (!ok) setNotice('That owner link has expired or was already used.');
          else if (code) await saveMyInvite({ code, manage: null });
        }
        history.replaceState(null, '', '/#/');
      }
    } catch {
      /* handled above */
    }
    o = await api
      .owner()
      .then((r) => (r.owner ? { id: r.id ?? null, invite: !!r.invite } : null))
      .catch(() => null);
    setOwner(o);
    // Refresh joined leagues' member lists (they change as favorites change).
    j = await Promise.all(
      j.map(async (x) => {
        try {
          return { ...x, info: await api.league(x.code) };
        } catch (e) {
          return e instanceof ApiError && e.status === 404 ? null : x;
        }
      }),
    ).then((list) => list.filter((x): x is Joined => !!x));

    keyRef.current = await data.loadKey();
    // Everyone with a key also gets the site's main league as a tab (guests choose it on the start page).
    if (keyRef.current && !j.some((x) => x.code === 'public')) {
      const info = await api.league('public').catch(() => null);
      if (info) j = [...j, { code: 'public', info, personId: null }];
    }
    await saveJoined(j);
    setJoinedState(j);

    storeRef.current = keyRef.current ? await data.loadStore() : null;
    api.ping('visit');
    if (keyRef.current && storeRef.current) {
      if (!storeRef.current.fullAt) return importAll();
      bump();
      setPhase('ready');
      sync(!!o);
      return;
    }
    if (j.some((x) => x.personId) || localStorage.getItem('fl.spectator') || h.startsWith('join/')) {
      if (h.startsWith('join/')) api.ping('guest');
      return setPhase('ready');
    }
    setPhase('landing');
  }, [importAll, sync]);

  useEffect(() => {
    start();
    // An invite or owner link opened in a tab that already shows the site only changes the fragment.
    const onHash = () => (readHash().startsWith('join/') || readHash().startsWith('owner/')) && start();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [start]);

  // Live: every minute while the tab is visible.
  useEffect(() => {
    if (phase !== 'ready') return;
    let last = Date.now();
    const go = () => {
      if (document.visibilityState !== 'visible') return;
      setTick((x) => x + 1);
      if (keyRef.current && Date.now() - last > 55 * 1000) {
        last = Date.now();
        sync(!!owner);
      }
    };
    const t = setInterval(go, 60 * 1000);
    const onVis = () => document.visibilityState === 'visible' && go();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [phase, owner, sync]);

  const connect = useCallback(
    async (key: string) => {
      const store = await data.connect(key); // throws FmError on a bad key
      keyRef.current = key;
      storeRef.current = store;
      api.ping('connect');
      setError(null);
      // With a key you race your own favorites, and keep the main league as a second tab.
      const cur = await loadJoined();
      if (!cur.some((x) => x.code === 'public')) {
        const info = await api.league('public').catch(() => null);
        if (info) await setJoined([...cur, { code: 'public', info, personId: null }]);
      }
      if (!store.fullAt) await importAll();
      else bump();
    },
    [importAll],
  );

  const member: MemberData | null = useMemo(() => {
    const st = storeRef.current;
    if (!st || !keyRef.current) return null;
    const { rows, gone } = data.sessionRows(st);
    const tz = st.profile.tz;
    return {
      user: { id: st.profile.id, name: st.profile.name, photoUrl: st.profile.photoUrl, tz, totalCount: st.profile.total, goalEnabled: prefs.goalEnabled },
      sessions: prepare(rows, tz, gone),
      names: st.names,
      partners: data.partnerCounts(st),
      settings: { tz, weekStart: prefs.weekStart, dailySessions: prefs.dailySessions, dailyMinutes: prefs.dailyMinutes, goalTarget: prefs.goalTarget, goalDate: prefs.goalDate },
      favorites: data.favorites(st),
      unsure: data.unsure(st),
      lastSync: st.seen?.at ?? 0,
    };
  }, [version, prefs]);

  // Keep your invite link's member list in step with your favorites (the owner's is kept by the server).
  const favKey = member?.favorites.join(',') ?? '';
  useEffect(() => {
    if (!member || !favKey) return;
    loadMyInvite().then((inv) => {
      if (!inv?.manage || localStorage.getItem('fl.invSync') === favKey) return;
      api
        .updateInvite(inv.manage, shortName(member.user.name), member.favorites)
        .then(() => localStorage.setItem('fl.invSync', favKey))
        .catch((e) => {
          if (e instanceof ApiError && e.status === 404) saveMyInvite(null);
        });
    });
  }, [favKey]);

  const guest = !member && joined.length ? joined.find((x) => x.code === localStorage.getItem('fl.league')) ?? joined[0] : null;

  const leagues: League[] = useMemo(() => {
    const out: League[] = [];
    if (member) out.push({ key: 'fav', title: 'Your favorites', ids: member.favorites, meId: member.user.id });
    for (const x of joined) {
      if (member && x.info.ownerId === member.user.id) continue; // your own link is the same league
      out.push({ key: x.code, title: `${possessive(x.info.ownerName)} league`, ids: x.info.ids, meId: member ? member.user.id : x.personId });
    }
    return out;
  }, [member, joined]);

  const ctx: Ctx = {
    member,
    joined,
    guest,
    leagues,
    owner,
    prefs,
    setPrefs: (p) => {
      savePrefs(p);
      setPrefsState(p);
    },
    tz: member?.user.tz ?? browserTz(),
    tick,
    syncing,
    error,
    setJoined,
    connect,
    resolveUnsure: async (id, state) => {
      if (!storeRef.current) return;
      await data.resolveTomb(storeRef.current, id, state);
      if (owner && storeRef.current.tombs[id]?.server) await api.ownerResolve(id, state).catch(() => {});
      bump();
    },
    lookupNames: (ids) => {
      const key = keyRef.current;
      const st = storeRef.current;
      if (key && st) data.lookupNames(key, st, ids).then((changed) => changed && bump());
    },
    forget: async (force = false) => {
      // Your invite link can only be managed from this device, so turn it off first (or stop and say so).
      const inv = await loadMyInvite().catch(() => null);
      if (inv?.manage && !force) await api.deleteInvite(inv.manage);
      await wipeDevice();
      keyRef.current = null;
      storeRef.current = null;
      location.replace('/#/');
      location.reload();
    },
    setOwner,
  };

  if (phase === 'loading')
    return (
      <div class="center">
        <div class="loader" />
      </div>
    );
  if (route === 'privacy') return <Frame ctx={null} route={route} page={<PrivacyPage />} />;
  if (route === 'verify') return <Frame ctx={null} route={route} page={<VerifyPage />} />;
  if (route === 'contact') return <Frame ctx={null} route={route} page={<ContactPage ctx={ctx} />} />;
  // The owner area works from anywhere, even before you pick yourself or add a key.
  if (route === 'usage' && owner && phase !== 'ready') return <Frame ctx={null} route={route} page={<UsagePage />} />;
  if (phase === 'landing') return <Landing notice={notice} ctx={ctx} onReady={() => setPhase('ready')} />;
  if (phase === 'importing')
    return (
      <div class="center">
        <div style={{ width: 'min(440px, 90vw)', textAlign: 'left' }}>
          <div class="label">Building your stats on this device</div>
          <h1 style={{ margin: '6px 0 6px' }}>Reading your Focusmate history</h1>
          <p class="muted" style={{ margin: '0 0 14px' }}>
            Straight from Focusmate into this browser. Nothing goes to our server.
          </p>
          <div class="meter">
            <div style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        </div>
      </div>
    );

  if (!member && guest && !guest.personId && !localStorage.getItem('fl.spectator') && route !== 'settings')
    return <FindYourself ctx={ctx} league={guest} />;

  const goalOn = !!member && prefs.goalEnabled;
  const page =
    route === 'stats' && member ? (
      <StatsPage ctx={ctx} />
    ) : route === 'goal' && goalOn ? (
      <GoalPage ctx={ctx} />
    ) : route === 'me' && !member ? (
      <GuestMePage ctx={ctx} />
    ) : route === 'settings' ? (
      <SettingsPage ctx={ctx} />
    ) : route === 'usage' && owner ? (
      <UsagePage />
    ) : route === 'awards' && (member || guest?.personId) ? (
      <AwardsPage ctx={ctx} />
    ) : (
      <BoardPage ctx={ctx} />
    );
  return <Frame ctx={ctx} route={route} page={page} />;
}

function Frame({ ctx, route, page }: { ctx: Ctx | null; route: string; page: preact.ComponentChildren }) {
  const r = ['stats', 'goal', 'me', 'settings', 'usage', 'privacy', 'verify', 'awards', 'contact'].includes(route) ? route : 'board';
  const link = (to: string, label: string) => (
    <a href={`#/${to === 'board' ? '' : to}`} class={r === to ? 'on' : ''}>
      {label}
    </a>
  );
  const member = ctx?.member;
  return (
    <div class="shell">
      <header class="masthead">
        <a class="mark" href="#/">
          <i />
          <span>Focus League</span>
        </a>
        {ctx && (
          <nav class="nav">
            {link('board', 'Table')}
            {member ? link('stats', 'Stats') : ctx.guest?.personId ? link('me', 'Me') : null}
            {(member || ctx.guest?.personId) && link('awards', 'Achievements')}
            {member && ctx.prefs.goalEnabled && link('goal', 'Goal')}
            {link('settings', 'Settings')}
            {ctx.owner && link('usage', 'Owner')}
          </nav>
        )}
        {member?.user.photoUrl ? <img class="avatar" src={member.user.photoUrl} alt="" referrerpolicy="no-referrer" /> : null}
      </header>
      {ctx?.error === 'invalid_key' && (
        <div class="err">
          Focusmate no longer accepts the key saved on this device, so your stats are not updating. <a href="#/settings">Paste a new key</a>.
        </div>
      )}
      {page}
      <footer class="footer">
        {ctx ? (
          <span class="live">
            <i class={ctx.syncing ? 'busy' : ''} />
            {ctx.syncing ? 'Checking Focusmate…' : member ? `Live · checked ${timeAgo(member.lastSync)}` : 'Live · updates every minute'}
          </span>
        ) : (
          <a href="#/">← Back</a>
        )}
        <span>
          Free volunteer project · <a href="#/contact">Contact</a> · <a href="#/privacy">Privacy</a> · <a href="#/verify">Verify</a> · Not affiliated with Focusmate
        </span>
      </footer>
    </div>
  );
}

render(<App />, document.getElementById('app')!);
