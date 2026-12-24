import { handle } from './bot.ts';

declare const Deno: {
  env: { get: (name: string) => string | undefined };
  serve: (handler: (req: Request) => Promise<Response>) => void;
};

const need = (name: string): string => {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`${name} is not set`);
  return v;
};

const env = {
  token: need('SHOP_BOT_TOKEN'),
  webhookSecret: need('SHOP_BOT_WEBHOOK_SECRET'),
  owner: need('SHOP_BOT_OWNER'),
  shopUrl: need('SHOP_BOT_SHOP_URL'),
};

Deno.serve((req) => handle(req, env));
