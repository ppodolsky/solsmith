/** Where requests go. Set at build time; public by design (it is shown to visitors). */
export interface ShopContact {
  /** Telegram username, with or without @. */
  readonly telegram?: string;
  readonly email?: string;
}

export const shopContact: ShopContact = {
  telegram: import.meta.env.VITE_SHOP_TELEGRAM as string | undefined,
  email: import.meta.env.VITE_SHOP_EMAIL as string | undefined,
};

export interface ContactLinks {
  readonly telegram: string | null;
  readonly email: string | null;
}

/**
 * Links that open the visitor's own Telegram or mail app with the request already written. The
 * visitor sends it, so the site never receives or stores personal data. Invalid contacts give null.
 */
export function contactLinks(contact: ShopContact, subject: string, message: string): ContactLinks {
  const user = contact.telegram?.trim().replace(/^@/, '') ?? '';
  const email = contact.email?.trim() ?? '';
  return {
    telegram: /^\w{4,32}$/.test(user) ? `https://t.me/${user}?text=${encodeURIComponent(message)}` : null,
    email: /^[^\s@?&]+@[^\s@?&]+\.[^\s@?&]+$/.test(email)
      ? `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`
      : null,
  };
}
