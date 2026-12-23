import i18n from './index';

type Rule = readonly [pattern: RegExp, text: string];

/**
 * What importing / exporting a CAD file dropped or changed. The converters say it in English (they
 * are framework-free, and their messages carry details such as ids); here the known messages are
 * put into the app's language. A unit test checks that every message in the package has its rule.
 */
const RU: readonly Rule[] = [
  [
    /^(\d+) line\(s\) and (\d+) constraint\(s\) dropped — a point list has points only$/,
    'Не сохранены линии ($1) и ограничения ($2): в списке точек есть только точки',
  ],
  [/^row (\d+) has no coordinates — skipped$/, 'Строка $1 пропущена: в ней нет координат'],
  [/^binary DXF is not supported — save as ASCII DXF$/, 'Двоичный DXF не поддерживается — сохраните файл как текстовый (ASCII) DXF'],
  [
    /^unsupported \$INSUNITS (.+) — coordinates read as millimetres$/,
    'Неизвестные единицы чертежа ($1) — координаты прочитаны как миллиметры',
  ],
  [/^drawing units are (.+) — converted to millimetres$/, 'Единицы чертежа ($1) переведены в миллиметры'],
  [/^(\d+) polyline arc segment\(s\) \(bulge\) read as straight lines$/, 'Дуги в полилиниях прочитаны как прямые: $1'],
  [/^(\d+) damaged polyline point\(s\) skipped$/, 'Повреждённые точки полилиний пропущены: $1'],
  [/^(\d+) (\S+) entit(?:y|ies) not supported — dropped( \(blocks are not expanded\))?$/, 'Объекты $2 не поддерживаются и пропущены: $1'],
  [/^(\d+) circle\(s\) dropped — this format has no place for them$/, 'Окружности не сохранены: в этом формате их нет ($1)'],
  [/^(\d+) text\(s\) dropped — this format has no place for them$/, 'Надписи не сохранены: в этом формате их нет ($1)'],
  [/^constraint "(.+?)" \((.+?)\) has no (.+) equivalent — dropped$/, 'Ограничение $2 («$1») не сохранено: в $3 такого нет'],
  [/^(\d+) label\(s\) dropped — Sketcher points have no names$/, 'Обозначения не сохранены: у точек в Sketcher нет имён ($1)'],
  [
    /^(\d+) pile\(s\) exported as plain points \(head, diameter and depth dropped\)$/,
    'Сваи сохранены как обычные точки, без оголовка, диаметра и глубины: $1',
  ],
  [
    /^constraint "(.+?)" \(ratio (.+?)\) exported as point-on-line \+ fixed distance (.+?) mm — no ratio constraint in Sketcher$/,
    'Отношение $2 («$1») сохранено как точка на линии и расстояние $3 мм: в Sketcher нет такого ограничения',
  ],
  [/^(\d+) constraint\(s\) dropped — DXF stores geometry only$/, 'Ограничения не сохранены ($1): в DXF есть только геометрия'],
  [/^(\d+) pile\(s\) without head or diameter are written as plain points$/, 'Сваи без оголовка и диаметра записаны как обычные точки: $1'],
  [
    /^(\d+) pile label\(s\) differ from their point's label — the point label is kept$/,
    'Обозначения свай отличаются от обозначений точек ($1) — сохранены обозначения точек',
  ],
  [/^(\d+) constraint\(s\) not drawn$/, 'Ограничения не показаны на чертеже: $1'],
  [/^3D groups ignored \((.+)\) — only sketch geometry is read$/, 'Объёмные группы пропущены ($1): читается только эскиз'],
  [/^(\d+) (.+) request\(s\) not supported — dropped$/, 'Элементы «$2» не поддерживаются и пропущены: $1'],
  [/^(\d+) point\(s\) not in the XY plane — projected onto it$/, 'Точки вне плоскости XY спроецированы на неё: $1'],
  [/^(\d+) zero-length segment\(s\) dropped$/, 'Пропущены отрезки нулевой длины: $1'],
  [/^constraint (\S+) \((.+?)\) .+ — dropped$/, 'Ограничение $1 ($2) перенести нельзя — пропущено'],
  [/^not a SolveSpace file \(missing "SolveSpaceREVa" header\)$/, 'это не файл SolveSpace'],
];

const RULES: Record<string, readonly Rule[]> = { ru: RU };

export function translateWarning(text: string, language: string): string {
  const rule = RULES[language]?.find(([pattern]) => pattern.test(text));
  return rule ? text.replace(rule[0], rule[1]) : text;
}

export const warningText = (text: string): string => translateWarning(text, i18n.language);
