/**
 * Shop assistant for a Telegram Business account. Requests from the shop arrive in the owner's own
 * chats; the bot, connected to that account, confirms each one on the owner's behalf. It keeps
 * nothing: no database, and message texts are never logged.
 */
export interface BotEnv {
  /** Bot token from @BotFather. */
  readonly token: string;
  /** Sent by Telegram with every update (setWebhook secret_token). */
  readonly webhookSecret: string;
  /** Username of the only account the bot works for: anyone can connect a bot to their account. */
  readonly owner: string;
  readonly shopUrl: string;
}

interface User {
  readonly id: number;
  readonly is_bot?: boolean;
  readonly username?: string;
  readonly language_code?: string;
}

interface Message {
  readonly message_id: number;
  readonly from?: User;
  readonly chat: { readonly id: number; readonly type: string };
  readonly text?: string;
  readonly business_connection_id?: string;
}

interface Update {
  readonly message?: Message;
  readonly business_message?: Message;
}

interface BusinessConnection {
  readonly user: User;
  readonly is_enabled: boolean;
  readonly rights?: { readonly can_reply?: boolean };
}

type Lang = 'en' | 'ru';

const TEXT = {
  en: {
    confirm:
      'Thank you, your request has been received! No prepayment is needed. I’ll write to you when testing is done and the first batch is ready to order. If you’d like to add anything, just reply here.\n\nThis is an automatic reply.',
    start: 'Hello! You can choose a product and send a request from the shop page.',
    shop: 'Open the shop',
    write: 'Ask a question',
  },
  ru: {
    confirm:
      'Спасибо, заявка получена! Предоплата не нужна. Напишу, когда пройдут испытания и первую партию можно будет заказать. Если хотите что-то добавить, просто ответьте здесь.\n\nЭто автоматический ответ.',
    start: 'Здравствуйте! Выбрать товар и отправить заявку можно на странице магазина.',
    shop: 'Открыть магазин',
    write: 'Задать вопрос',
  },
} as const;

/** How the shop's request message starts (`request.message` in the app's `shop` translations). */
const REQUEST: Readonly<Record<Lang, string>> = {
  en: 'Hello! I’d like to request: ',
  ru: 'Здравствуйте! Хочу оставить заявку: ',
};

/** The language of a request written by the shop, or null for any other message. */
export function requestLanguage(text: string | undefined): Lang | null {
  if (!text) return null;
  return (Object.keys(REQUEST) as Lang[]).find((l) => text.startsWith(REQUEST[l])) ?? null;
}

async function call<T>(env: BotEnv, method: string, body: unknown): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${env.token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!data.ok) throw new Error(`${method}: ${data.description ?? res.status}`);
  return data.result;
}

/** A message in the owner's own chats: confirm it if it is a request from the shop. */
async function onBusinessMessage(env: BotEnv, m: Message): Promise<void> {
  const lang = requestLanguage(m.text);
  if (!lang || !m.business_connection_id || m.chat.type !== 'private' || m.from?.is_bot) return;
  const connection = await call<BusinessConnection>(env, 'getBusinessConnection', {
    business_connection_id: m.business_connection_id,
  });
  const isOwner = connection.user.username?.toLowerCase() === env.owner.replace(/^@/, '').toLowerCase();
  if (!isOwner || !connection.is_enabled || !connection.rights?.can_reply) return;
  if (m.from?.id === connection.user.id) return; // written by the owner
  await call(env, 'sendMessage', {
    business_connection_id: m.business_connection_id,
    chat_id: m.chat.id,
    text: TEXT[lang].confirm,
  });
}

/** Someone opened the bot itself: point them to the shop and to the owner. */
async function onDirectMessage(env: BotEnv, m: Message): Promise<void> {
  if (m.chat.type !== 'private') return;
  const t = TEXT[m.from?.language_code?.startsWith('ru') ? 'ru' : 'en'];
  await call(env, 'sendMessage', {
    chat_id: m.chat.id,
    text: t.start,
    reply_markup: {
      inline_keyboard: [[{ text: t.shop, url: env.shopUrl }], [{ text: t.write, url: `https://t.me/${env.owner.replace(/^@/, '')}` }]],
    },
  });
}

/** Webhook handler (standard Request / Response, so it runs on any serverless host). */
export async function handle(req: Request, env: BotEnv): Promise<Response> {
  if (req.method !== 'POST') return new Response('Not found', { status: 404 });
  if (!env.webhookSecret || req.headers.get('x-telegram-bot-api-secret-token') !== env.webhookSecret) {
    return new Response('Forbidden', { status: 403 });
  }
  try {
    const update = (await req.json()) as Update;
    if (update.business_message) await onBusinessMessage(env, update.business_message);
    else if (update.message) await onDirectMessage(env, update.message);
  } catch (e) {
    // The request itself is already in the owner's chat, so only the automatic reply is lost.
    // Answer 200 anyway: an error would make Telegram send the same update again and again.
    console.error('shop-bot:', e instanceof Error ? e.message.replaceAll(env.token, '***') : 'failed');
  }
  return new Response('ok');
}
