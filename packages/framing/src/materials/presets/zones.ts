import type { BuiltInId } from './types';

/** Time zones of the countries that share a continent with others, by their names in the IANA database. */
const ZONES: Readonly<Partial<Record<BuiltInId, string>>> = {
  ru: `Europe/Kaliningrad Europe/Moscow Europe/Kirov Europe/Volgograd Europe/Astrakhan Europe/Saratov Europe/Ulyanovsk
    Europe/Samara Asia/Yekaterinburg Asia/Omsk Asia/Novosibirsk Asia/Barnaul Asia/Tomsk Asia/Novokuznetsk Asia/Krasnoyarsk
    Asia/Irkutsk Asia/Chita Asia/Yakutsk Asia/Khandyga Asia/Vladivostok Asia/Ust-Nera Asia/Magadan Asia/Sakhalin
    Asia/Srednekolymsk Asia/Kamchatka Asia/Anadyr W-SU`,
  uk: 'Europe/London Europe/Belfast Europe/Jersey Europe/Guernsey Europe/Isle_of_Man GB',
  ca: `America/Toronto America/Montreal America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/St_Johns
    America/Regina America/Whitehorse America/Yellowknife America/Iqaluit America/Moncton America/Thunder_Bay America/Nipigon
    America/Rainy_River America/Dawson America/Dawson_Creek America/Fort_Nelson America/Creston America/Atikokan
    America/Glace_Bay America/Goose_Bay America/Blanc-Sablon America/Inuvik America/Cambridge_Bay America/Rankin_Inlet
    America/Resolute America/Swift_Current America/Pangnirtung America/Coral_Harbour`,
  us: `America/New_York America/Detroit America/Chicago America/Denver America/Phoenix America/Los_Angeles America/Anchorage
    America/Boise America/Juneau America/Sitka America/Nome America/Adak America/Yakutat America/Metlakatla America/Menominee
    America/Indianapolis America/Fort_Wayne America/Louisville America/Shiprock Pacific/Honolulu`,
  eu: 'Atlantic/Reykjavik Atlantic/Canary Atlantic/Madeira Atlantic/Azores Atlantic/Faroe Arctic/Longyearbyen',
};
const BY_ZONE = new Map(Object.entries(ZONES).flatMap(([id, zones]) => zones.split(/\s+/).map((z) => [z, id as BuiltInId] as const)));

/** What all the zones that start like this have in common. */
const BY_START: readonly (readonly [start: string, id: BuiltInId])[] = [
  ['US/', 'us'],
  ['America/Indiana/', 'us'],
  ['America/Kentucky/', 'us'],
  ['America/North_Dakota/', 'us'],
  ['Canada/', 'ca'],
  ['Australia/', 'au'],
  ['Europe/', 'eu'],
];

/** In Europe, but what is sold there is not what is sold in the rest of it: the language says more. */
const UNSURE: readonly string[] = ['Europe/Minsk', 'Europe/Simferopol', 'Europe/Istanbul'];

/** The standard sizes of the country a time zone is in; null where there are none for it. */
export function presetAt(timeZone: string): BuiltInId | null {
  if (UNSURE.includes(timeZone)) return null;
  return BY_ZONE.get(timeZone) ?? BY_START.find(([start]) => timeZone.startsWith(start))?.[1] ?? null;
}
