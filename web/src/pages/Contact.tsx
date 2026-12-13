import { useState } from 'preact/hooks';
import { api } from '../api';
import type { Ctx } from '../main';

/** Suggestions and "remove me" requests. Messages go to a private inbox only the site owner can read. */
export function ContactPage({ ctx }: { ctx: Ctx }) {
  const me = ctx.member?.user.id ?? ctx.guest?.personId ?? null;
  const [kind, setKind] = useState<'idea' | 'remove' | 'other'>('idea');
  const [text, setText] = useState('');
  const [reply, setReply] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'error'>('idle');
  const [err, setErr] = useState('');

  const send = async (e: Event) => {
    e.preventDefault();
    setState('busy');
    try {
      await api.contact(kind, text, reply, kind === 'remove' ? me : null);
      setState('sent');
    } catch (x) {
      setErr(x instanceof Error && x.message.length > 12 ? x.message : 'Could not send. Please try again in a minute.');
      setState('error');
    }
  };

  if (state === 'sent')
    return (
      <div class="prose">
        <div class="label">Contact</div>
        <h1>Thank you!</h1>
        <p>Your message reached the inbox. {kind === 'remove' ? 'Removal requests are handled by hand, usually within a few days.' : ''}</p>
        <a class="btn quiet" href="#/">
          Back to the table
        </a>
      </div>
    );

  return (
    <div class="prose">
      <div class="label">Contact</div>
      <h1>Say hi, suggest something, or ask to be removed.</h1>
      <p>
        Focus League is a free volunteer project. Ideas and bug reports are very welcome. If you'd rather not appear on the tables, ask here and
        you'll be removed from every board.
      </p>
      <form onSubmit={send}>
        <div class="field">
          <label for="k">What's it about?</label>
          <select id="k" class="input" value={kind} onChange={(e) => setKind((e.target as HTMLSelectElement).value as typeof kind)}>
            <option value="idea">A suggestion or a bug</option>
            <option value="remove">Remove me from the boards</option>
            <option value="other">Something else</option>
          </select>
        </div>
        {kind === 'remove' && (
          <p class="note">
            {me
              ? 'We will remove the person you picked on the table (or connected with your key), plus their recorded results.'
              : 'Tell us your Focusmate name below so we can find you. Or pick yourself on the table first, then come back here.'}
          </p>
        )}
        <div class="field">
          <label for="m">Message {kind === 'remove' && me ? '(optional)' : ''}</label>
          <textarea id="m" class="input" rows={5} maxLength={2000} value={text} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
        </div>
        <div class="field">
          <label for="r">How can we reply? (optional)</label>
          <input id="r" class="input" maxLength={200} placeholder="Email or Focusmate name" value={reply} onInput={(e) => setReply((e.target as HTMLInputElement).value)} />
          <div class="hint">Only the site owner reads messages. They're deleted after 90 days.</div>
        </div>
        <button class="btn solid" type="submit" disabled={state === 'busy' || (!text.trim() && !(kind === 'remove' && me))}>
          {state === 'busy' ? 'Sending…' : 'Send'}
        </button>
        {state === 'error' && <div class="err" style={{ marginTop: 12 }}>{err}</div>}
      </form>
    </div>
  );
}
