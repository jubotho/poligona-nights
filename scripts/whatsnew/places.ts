/**
 * Where the day's news go (`main.ts`): each place by its secret, one message at a time.
 */

/** A place busy or down: so many tries, so long between them unless it says how long (ms). */
const TRIES = 3,
  WAIT = 20_000;

/** One answer: done, or why not, and whether to try again (after so long, ms). */
type Answer = { ok: true } | { ok: false; why: string; again: boolean; after?: number };

async function tried(ask: () => Promise<Answer>): Promise<void> {
  for (let n = 1; ; n++) {
    const a = await ask();
    if (a.ok) return;
    if (!a.again || n === TRIES) throw new Error(a.why);
    await new Promise((go) => setTimeout(go, Math.min(a.after || WAIT, 5 * 60_000)));
  }
}

const post = (url: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });

/** Discord, by the channel's webhook. It can call nobody (`@everyone` in a commit's words is only words). */
export async function toDiscord(hook: string, messages: string[]): Promise<void> {
  for (const content of messages) {
    await tried(async () => {
      const res = await post(`${hook}?wait=true`, { content, allowed_mentions: { parse: [] } });
      if (res.ok) return { ok: true };
      return { ok: false, why: `Discord answered ${res.status}`, again: res.status === 429 || res.status >= 500, after: Number(res.headers.get('retry-after')) * 1000 };
    });
  }
}

const VIBER = 'https://chatapi.viber.com/pa';
/** What Viber answers (`status`; it says 200 to everything): done, no webhook set yet, too many at once. */
const VIBER_SAID = { ok: 0, noWebhook: 10, busy: 12 };

/**
 * Viber, by the channel's token, in its owner's name (the readers see the channel's). Viber
 * lets nobody post before the channel has a webhook, an address of ours that answers it
 * (`server/viberHook.ts`): it is set the first time it is missed.
 */
export async function toViber(token: string, webhook: string, messages: string[]): Promise<void> {
  const ask = async (what: string, body: Record<string, unknown>): Promise<{ status: number; status_message?: string; members?: { id: string; role: string }[] }> => {
    const res = await post(`${VIBER}/${what}`, body, { 'X-Viber-Auth-Token': token });
    if (!res.ok) return { status: res.status >= 500 ? VIBER_SAID.busy : -1, status_message: `HTTP ${res.status}` };
    return (await res.json()) as { status: number };
  };
  let from = '';
  await tried(async () => {
    const a = await ask('get_account_info', {});
    from = a.members?.find((m) => m.role === 'superadmin')?.id ?? '';
    return from ? { ok: true } : { ok: false, why: `Viber told no owner of the channel: ${a.status_message}`, again: a.status === VIBER_SAID.busy };
  });
  for (const text of messages) {
    let set = false;
    await tried(async () => {
      let a = await ask('post', { from, type: 'text', text });
      if (a.status === VIBER_SAID.noWebhook && !set) {
        set = true;
        const w = await ask('set_webhook', { url: webhook });
        if (w.status !== VIBER_SAID.ok) return { ok: false, why: `Viber took no webhook: ${w.status_message}`, again: false };
        a = await ask('post', { from, type: 'text', text });
      }
      return a.status === VIBER_SAID.ok ? { ok: true } : { ok: false, why: `Viber answered ${a.status} ${a.status_message}`, again: a.status === VIBER_SAID.busy };
    });
  }
}
