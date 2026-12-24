import type { Preset } from '@buildkit/framing';
import i18n from './index';

/**
 * Texts of the presets that come with the app. They are English where they are written, names and
 * questions right inside the scripts; here the quoted words of a script are put into the app's
 * language, so that a script somebody copies to change it is in theirs. A unit test finds gaps.
 */
const RU: Readonly<Record<string, string>> = {
  Roof: 'Крыша',
  House: 'Дом',
  Container: 'Контейнер',
  Piles: 'Сваи',
  'Heat from the ground': 'Тепло из грунта',
  'Container on piles, with a roof': 'Контейнер на сваях под крышей',
  Workbench: 'Верстак',
  Car: 'Автомобиль',
  Terrace: 'Терраса',
  // questions
  Beside: 'Рядом с чем',
  Sides: 'С каких сторон',
  Front: 'Спереди',
  'Front and right': 'Спереди и справа',
  'All but the back': 'Со всех, кроме задней',
  'All round': 'Со всех сторон',
  On: 'На чём',
  Shape: 'Форма крыши',
  'Two slopes': 'Два ската',
  'One slope': 'Один скат',
  'Over the yard too': 'С навесом рядом',
  'Pitch, °': 'Уклон, °',
  Length: 'Длина',
  Width: 'Ширина',
  Height: 'Высота',
  Walls: 'Стены',
  Frame: 'Каркас',
  Timber: 'Брус',
  Masonry: 'Кладка',
  'With insulation': 'С утеплением',
  'With a roof': 'С крышей',
  'Margin of safety': 'Запас прочности',
  'How many in a row': 'Сколько в ряд',
  'Container ': 'Контейнер ',
  'On piles': 'На сваях',
  'Pile head': 'Оголовок сваи',
  'From the edge to the head': 'От края до оголовка',
  Columns: 'Свай в ряду',
  Rows: 'Рядов',
  'Step along': 'Шаг вдоль ряда',
  'Step across': 'Между рядами',
  Pipes: 'Трубы',
  'In deep holes': 'В глубоких скважинах',
  'Under the frost': 'Ниже промерзания',
  'Above the ground': 'Над землёй',
  Wood: 'Доска',
  Top: 'Столешница',
  Posts: 'Стоек',
};
const WORDS: Readonly<Record<string, Readonly<Record<string, string>>>> = { ru: RU };

/** Every text in double quotes that has a translation, in it. */
export const translateQuoted = (text: string, language: string): string =>
  text.replace(/"([^"\\]+)"/g, (all, said: string) => {
    const word = WORDS[language]?.[said];
    return word === undefined ? all : `"${word}"`;
  });

export function translatePreset(p: Preset, language = i18n.language): Preset {
  const name = WORDS[language]?.[p.name] ?? p.name;
  const { makes } = p;
  if (makes.kind === 'script') return { ...p, name, makes: { ...makes, source: translateQuoted(makes.source, language) } };
  const objects = JSON.parse(translateQuoted(JSON.stringify(makes.objects), language)) as typeof makes.objects;
  return { ...p, name, makes: { ...makes, objects } };
}

/** What can be wrong with an answer, as `Questions` and the verbs of the app's own generators say it. */
const MISFITS: Readonly<Record<string, readonly (readonly [pattern: RegExp, text: string])[]>> = {
  ru: [
    [/^"(.+)" is at least (\S+) mm$/, '«$1» — не меньше $2 мм'],
    [/^"(.+)" is at most (\S+) mm$/, '«$1» — не больше $2 мм'],
    [/^"(.+)" is at least (\S+)$/, '«$1» — не меньше $2'],
    [/^"(.+)" is at most (\S+)$/, '«$1» — не больше $2'],
    [/^"(.+)" is a whole number$/, '«$1» — целое число'],
    [/^"(.+)" has to be a number$/, '«$1» — число'],
    [/^"(.+)" is one of nothing: there is none yet$/, '«$1»: такого в проекте пока нет'],
    [/^"(.+)" is one of (.+)$/, '«$1» — одно из: $2'],
    [/^at most (\d+) columns and (\d+) rows, and (\d+) piles in all$/, 'Не больше $1 свай в ряду, $2 рядов и $3 свай всего'],
  ],
};
/** A message about an answer in the app's language; other messages of scripts stay as they are. */
export function misfit(message: string, language = i18n.language): string {
  const rule = MISFITS[language]?.find(([pattern]) => pattern.test(message));
  return rule ? message.replace(rule[0], rule[1]) : message;
}
