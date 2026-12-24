import { afterEach, describe, expect, it, vi } from 'vitest';
import { shop as en } from '../../../apps/web/src/i18n/locales/en/shop';
import { shop as ru } from '../../../apps/web/src/i18n/locales/ru/shop';
import { handle, requestLanguage, type BotEnv } from './bot';

const env: BotEnv = { token: '1:secret-token', webhookSecret: 's3cret', owner: '@Owner', shopUrl: 'https://example.com/#/shop' };
const RU = ru.request.message.replace('{{name}}', 'Крепление');

interface Sent {
  method: string;
  body: Record<string, unknown>;
}

/** Stubs Telegram; `connection` overrides what getBusinessConnection returns. */
function telegram(connection: object = {}, sendOk = true): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const method = url.split('/').pop()!;
    sent.push({ method, body: JSON.parse(init.body as string) as Record<string, unknown> });
    if (method === 'getBusinessConnection') {
      const result = { user: { id: 1, username: 'owner' }, is_enabled: true, rights: { can_reply: true }, ...connection };
      return Promise.resolve(Response.json({ ok: true, result }));
    }
    return Promise.resolve(Response.json(sendOk ? { ok: true, result: {} } : { ok: false, description: `bad ${url}` }));
  });
  return sent;
}

const post = (update: unknown, secret = env.webhookSecret) =>
  handle(
    new Request('https://bot.test', {
      method: 'POST',
      headers: { 'x-telegram-bot-api-secret-token': secret },
      body: typeof update === 'string' ? update : JSON.stringify(update),
    }),
    env,
  );

const business = (text: string | undefined, from: object = { id: 7 }) => ({
  business_message: { message_id: 1, from, chat: { id: 7, type: 'private' }, text, business_connection_id: 'bc' },
});

const replies = (sent: Sent[]) => sent.filter((s) => s.method === 'sendMessage');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('shop bot', () => {
  it('recognises the messages the shop writes, in every language', () => {
    expect(requestLanguage(en.request.message)).toBe('en');
    expect(requestLanguage(ru.request.message)).toBe('ru');
    expect(requestLanguage('Привет, как дела?')).toBeNull();
    expect(requestLanguage(undefined)).toBeNull();
  });

  it('confirms a request on the owner’s behalf, in the language of the request', async () => {
    const sent = telegram();
    expect((await post(business(RU))).status).toBe(200);
    expect(replies(sent)).toHaveLength(1);
    expect(replies(sent)[0]!.body).toMatchObject({ business_connection_id: 'bc', chat_id: 7 });
    expect(replies(sent)[0]!.body.text).toContain('заявка получена');
  });

  it('stays out of the owner’s other conversations', async () => {
    const sent = telegram();
    await post(business('Привет!'));
    await post(business(undefined));
    expect(sent).toEqual([]);
    await post(business(RU, { id: 1 })); // the owner wrote it
    await post(business(RU, { id: 9, is_bot: true }));
    expect(replies(sent)).toEqual([]);
  });

  it.each([
    ['someone else’s account', { user: { id: 2, username: 'stranger' } }],
    ['an account without a username', { user: { id: 2 } }],
    ['a disabled connection', { is_enabled: false }],
    ['a connection without the right to reply', { rights: {} }],
  ])('ignores %s', async (_, connection) => {
    const sent = telegram(connection);
    await post(business(RU));
    expect(replies(sent)).toEqual([]);
  });

  it('rejects calls that are not from Telegram', async () => {
    const sent = telegram();
    expect((await post(business(RU), 'wrong')).status).toBe(403);
    expect((await handle(new Request('https://bot.test'), env)).status).toBe(404);
    expect(sent).toEqual([]);
  });

  it('answers /start with links to the shop and the owner', async () => {
    const sent = telegram();
    await post({ message: { message_id: 1, from: { id: 7, language_code: 'ru' }, chat: { id: 7, type: 'private' }, text: '/start' } });
    const json = JSON.stringify(sent[0]!.body);
    expect(json).toContain(env.shopUrl);
    expect(json).toContain('https://t.me/Owner');
    expect(json).toContain('Открыть магазин');
  });

  it('accepts the update when Telegram fails, without logging the token or the message', async () => {
    telegram({}, false);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await post(business(RU))).status).toBe(200);
    expect((await post('not json')).status).toBe(200);
    const out = JSON.stringify(log.mock.calls);
    expect(log).toHaveBeenCalledTimes(2);
    expect(out).not.toContain(env.token);
    expect(out).not.toContain('Крепление');
  });
});
