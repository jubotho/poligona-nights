/**
 * Where the news go (`main.ts`): each place by its secret, one message at a time.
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

/** A picture as a place takes it: the file itself, or its address on our server. */
export interface Picture {
  file: Buffer;
  url: string;
}

/** Discord, by the channel's webhook, the picture under the first message. It can call nobody (`@everyone` in a commit's words is only words). */
export async function toDiscord(hook: string, messages: string[], picture?: Picture): Promise<void> {
  for (const [i, content] of messages.entries()) {
    const said = { content, allowed_mentions: { parse: [] } };
    await tried(async () => {
      let res: Response;
      if (picture && i === 0) {
        const form = new FormData();
        form.set('payload_json', JSON.stringify(said));
        form.set('files[0]', new Blob([new Uint8Array(picture.file)], { type: 'image/jpeg' }), 'news.jpeg');
        res = await fetch(`${hook}?wait=true`, { method: 'POST', body: form, signal: AbortSignal.timeout(60_000) });
      } else res = await post(`${hook}?wait=true`, said);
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
 * (`server/viberHook.ts`): it is set the first time it is missed. A picture has the message
 * under it where that is short enough (`caption`), else it goes first, alone.
 */
export async function toViber(token: string, webhook: string, messages: string[], picture?: Picture, caption = 0): Promise<void> {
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
  const under = messages.length === 1 && messages[0]!.length <= caption;
  const posts: Record<string, string>[] = messages.map((text) => ({ type: 'text', text }));
  if (picture) posts.splice(0, under ? 1 : 0, { type: 'picture', text: under ? messages[0]! : '', media: picture.url });
  for (const said of posts) {
    let set = false;
    await tried(async () => {
      let a = await ask('post', { from, ...said });
      if (a.status === VIBER_SAID.noWebhook && !set) {
        set = true;
        const w = await ask('set_webhook', { url: webhook });
        if (w.status !== VIBER_SAID.ok) return { ok: false, why: `Viber took no webhook: ${w.status_message}`, again: false };
        a = await ask('post', { from, ...said });
      }
      return a.status === VIBER_SAID.ok ? { ok: true } : { ok: false, why: `Viber answered ${a.status} ${a.status_message}`, again: a.status === VIBER_SAID.busy };
    });
  }
}
