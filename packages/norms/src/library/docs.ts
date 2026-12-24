import type { CodeId, Subject } from '../types';

export type DocId =
  | 'sp20'
  | 'sp64'
  | 'sp15'
  | 'sp516'
  | 'sp71'
  | 'sp22'
  | 'sp24'
  | 'sp131'
  | 'sp16'
  | 'fz384'
  | 'en1990'
  | 'en1991-1-1'
  | 'en1991-1-3'
  | 'en1991-1-4'
  | 'en1995'
  | 'en1997'
  | 'en1993'
  | 'en338'
  | 'ibc2024'
  | 'asce7-22'
  | 'nds2018'
  | 'aisc360'
  | 'nbc2020'
  | 'o86'
  | 's16'
  | 'iso1496'
  | 'broms'
  | 'sdpws'
  | 'asnzs1170'
  | 'sp31'
  | 'nbc9'
  | 'irc'
  | 'dca6'
  | 'metalTile'
  | 'ircDeck'
  | 'nbcDeck'
  | 'decking'
  | 'sto012'
  | 'mcs022'
  | 'iso13370'
  | 'sp131new'
  | 'sp50'
  | 'sp50old'
  | 'gost30494'
  | 'sp55'
  | 'sp60'
  | 'sanpin'
  | 'iecc'
  | 'ircAir'
  | 'nbc936'
  | 'geg'
  | 'fi1010'
  | 'bfs'
  | 'wt'
  | 'lbn002'
  | 'en16798'
  | 'din1946'
  | 'fi1009'
  | 'en17037'
  | 'iso6946'
  | 'iso13788'
  | 'recuperator'
  | 'recs'
  | 'ceud'
  | 'need'
  | 'ember'
  | 'boilers'
  | 'ashrae'
  | 'power'
  | 'en335'
  | 'wpa'
  | 'awpa'
  | 'ircWood'
  | 'nbcWood'
  | 'sp28'
  | 'sp2'
  | 'ircNotch'
  | 'bsa'
  | 'bsi'
  | 'wbr'
  | 'lbs'
  | 'lus'
  | 'hTies'
  | 'postCaps'
  | 'sp54'
  | 'sp7'
  | 'en13779'
  | 'sp17'
  | 'sp522'
  | 'ircVents'
  | 'nbcVents'
  | 'crawlDe'
  | 'roofDe'
  | 'facadeDe'
  | 'airflow';

/** Whether its numbers are used here: in full, through published excerpts, or not at all. */
export type DocUse = 'read' | 'excerpts' | 'none';

/** A document of the library: what it is, where to read it, and what of it is used here. */
export interface NormDoc {
  readonly id: DocId;
  /** `any`: a standard for the whole world, or a method. */
  readonly code: CodeId | 'au' | 'any';
  readonly number: string;
  readonly title: { readonly en: string; readonly ru: string };
  /** Edition and amendments these numbers were taken from. */
  readonly edition: { readonly en: string; readonly ru: string };
  readonly url: string;
  /** Free to read at `url`. */
  readonly free: boolean;
  readonly use: DocUse;
  /** Clauses behind the numbers, by what they regulate. */
  /** `T`: a table, `F`: a figure, in brackets: a formula, bare: a clause. */
  readonly clauses: readonly {
    readonly about:
      | Subject
      | 'snow'
      | 'wind'
      | 'weight'
      | 'combination'
      | 'timber'
      | 'sag'
      | 'soil'
      | 'steel'
      | 'joints'
      | 'frost'
      | 'container'
      | 'law'
      | 'heat'
      | 'air'
      | 'sun'
      | 'damp'
      | 'decay'
      | 'fire'
      | 'climate';
    readonly clause: string;
  }[];
}

export const DOCS: Readonly<Record<DocId, NormDoc>> = {
  sp20: {
    id: 'sp20',
    code: 'ru',
    number: 'СП 20.13330.2016',
    title: { en: 'Loads and actions (updated SNiP 2.01.07-85*)', ru: 'Нагрузки и воздействия (актуализированный СНиП 2.01.07-85*)' },
    edition: {
      en: 'with amendments 1–5; amendment 6 (in force since 25 September 2024) has not been checked',
      ru: 'с изменениями 1–5; изменение № 6 (действует с 25.09.2024) не сверено',
    },
    url: 'https://docs.cntd.ru/document/456044318',
    free: true,
    use: 'read',
    clauses: [
      { about: 'weight', clause: 'T 7.1, 7.3' },
      { about: 'floor', clause: 'T 8.3, 8.2.7' },
      { about: 'snow', clause: '10.1–10.12, T Б.1, T К.1' },
      { about: 'wind', clause: '11.1, 11.2, 11.4' },
      { about: 'roof', clause: 'T В.3а, T В.3б, T В.12' },
      { about: 'wall', clause: 'T В.2, T В.12' },
      { about: 'canopy', clause: 'T В.4' },
      { about: 'fence', clause: 'T В.1' },
      { about: 'combination', clause: '(6.1), 6.4' },
      { about: 'sag', clause: 'T Д.1' },
    ],
  },
  sp64: {
    id: 'sp64',
    code: 'ru',
    number: 'СП 64.13330.2017',
    title: { en: 'Timber structures (updated SNiP II-25-80)', ru: 'Деревянные конструкции (актуализированный СНиП II-25-80)' },
    edition: { en: 'with amendments 1–4, as of 28 December 2023', ru: 'с изменениями 1–4, редакция от 28.12.2023' },
    url: 'https://meganorm.ru/mega_doc/norm/grafik/0/sp_64_13330_2017_svod_pravil_derevyannye_konstruktsii.html',
    free: true,
    use: 'read',
    clauses: [
      { about: 'timber', clause: '6.1, T 3, T 4, T 9, T А.2, 6.10, 7.2, 7.3, 7.9, 7.10, 8.13, T 18' },
      { about: 'decay', clause: '9.50' },
    ],
  },
  sp15: {
    id: 'sp15',
    code: 'ru',
    number: 'СП 15.13330.2020',
    title: { en: 'Masonry structures', ru: 'Каменные и армокаменные конструкции' },
    edition: { en: 'with amendment 1, as of 21 December 2023', ru: 'с изменением 1, редакция от 21.12.2023' },
    url: 'https://meganorm.ru/mega_doc/norm/polozhenie_polozheniya/0/sp_15_13330_2020_svod_pravil_kamennye_i_armokamennye.html',
    free: true,
    use: 'read',
    clauses: [{ about: 'wall', clause: 'T 6.1–6.3, T 6.6, T 6.9, T 6.11, T 7.1' }],
  },
  sp516: {
    id: 'sp516',
    code: 'ru',
    number: 'СП 516.1325800.2022',
    title: { en: 'Buildings of logs and timbers', ru: 'Здания из деревянных срубных конструкций' },
    edition: { en: 'with amendment 1, as of 28 December 2023', ru: 'с изменением 1, редакция от 28.12.2023' },
    url: 'https://meganorm.ru/mega_doc/norm/pravila/0/sp_516_1325800_2022_svod_pravil_zdaniya_iz_derevyannykh.html',
    free: true,
    use: 'read',
    clauses: [{ about: 'wall', clause: '5.2.5, 5.2.6, 5.2.15, Д.5, Д.6' }],
  },
  sp71: {
    id: 'sp71',
    code: 'ru',
    number: 'СП 71.13330.2017',
    title: { en: 'Insulation and finishes', ru: 'Изоляционные и отделочные покрытия' },
    edition: { en: 'as of September 2025', ru: 'редакция на сентябрь 2025' },
    url: 'https://meganorm.ru/mega_doc/norm_update_30092025/akt_forma/0/sp_71_13330_2017_svod_pravil_izolyatsionnye_i_otdelochnye.html',
    free: true,
    use: 'read',
    clauses: [{ about: 'damp', clause: '5.2.4, 5.2.5' }],
  },
  sp22: {
    id: 'sp22',
    code: 'ru',
    number: 'СП 22.13330.2016',
    title: { en: 'Soil bases of buildings and structures', ru: 'Основания зданий и сооружений' },
    edition: { en: 'with amendments 1–5', ru: 'с изменениями 1–5' },
    url: 'https://docs.cntd.ru/document/456054206',
    free: true,
    use: 'read',
    clauses: [
      { about: 'soil', clause: '5.3.20, T А.1, T А.2, T Б.2, T Б.3' },
      { about: 'frost', clause: '5.5.3, 5.5.4, 6.8.6, T 6.12' },
    ],
  },
  sp24: {
    id: 'sp24',
    code: 'ru',
    number: 'СП 24.13330',
    title: { en: 'Pile foundations', ru: 'Свайные фундаменты' },
    edition: {
      en: 'read in the 2011 edition with amendments 1–3; of the 2021 edition in force, only part of table 7.10 has been compared, and it is the same',
      ru: 'читали редакцию 2011 года с изменениями 1–3; с действующей редакцией 2021 года сверена только часть таблицы 7.10, она совпадает',
    },
    url: 'https://docs.cntd.ru/document/1200084538',
    free: true,
    use: 'read',
    clauses: [{ about: 'soil', clause: '7.1.11, 7.2.10, 8.13, T 7.3, T 7.9, T 7.10, Ж.2, Ж.4' }],
  },
  sp131: {
    id: 'sp131',
    code: 'ru',
    number: 'СП 131.13330.2020',
    title: { en: 'Building climatology', ru: 'Строительная климатология' },
    edition: { en: 'with amendments 1 and 2', ru: 'с изменениями 1 и 2' },
    url: 'https://docs.cntd.ru/document/573659358',
    free: true,
    use: 'read',
    clauses: [{ about: 'frost', clause: 'T 5.1' }],
  },
  sp16: {
    id: 'sp16',
    code: 'ru',
    number: 'СП 16.13330.2017',
    title: { en: 'Steel structures', ru: 'Стальные конструкции' },
    edition: { en: 'with amendments', ru: 'с изменениями' },
    url: 'https://docs.cntd.ru/document/456069588',
    free: true,
    use: 'read',
    clauses: [{ about: 'steel', clause: '7.1.3, 8.2.1, T 7' }],
  },
  fz384: {
    id: 'fz384',
    code: 'ru',
    number: '384-ФЗ',
    title: {
      en: 'Technical regulation on the safety of buildings and structures',
      ru: 'Технический регламент о безопасности зданий и сооружений',
    },
    edition: { en: '30 December 2009; makes parts of SP 20 mandatory', ru: 'от 30.12.2009; делает часть СП 20 обязательной' },
    url: 'https://docs.cntd.ru/document/902192610',
    free: true,
    use: 'none',
    clauses: [{ about: 'law', clause: '7, 16' }],
  },
  en1990: {
    id: 'en1990',
    code: 'eu',
    number: 'EN 1990:2002+A1',
    title: { en: 'Eurocode: Basis of structural design', ru: 'Еврокод: основы проектирования конструкций' },
    edition: {
      en: 'recommended values; National Annexes may change them',
      ru: 'рекомендуемые значения; национальные приложения их меняют',
    },
    url: 'https://eurocodes.jrc.ec.europa.eu/EN-Eurocodes/eurocode-basis-structural-design',
    free: false,
    use: 'read',
    clauses: [{ about: 'combination', clause: '(6.10), T A1.1, T A1.2(A)' }],
  },
  'en1991-1-1': {
    id: 'en1991-1-1',
    code: 'eu',
    number: 'EN 1991-1-1:2002',
    title: { en: 'Densities, self-weight, imposed loads for buildings', ru: 'Плотности, собственный вес, полезные нагрузки зданий' },
    edition: {
      en: 'recommended values; National Annexes may change them',
      ru: 'рекомендуемые значения; национальные приложения их меняют',
    },
    url: 'https://eurocodes.jrc.ec.europa.eu/EN-Eurocodes/eurocode-1-actions-structures',
    free: false,
    use: 'read',
    clauses: [
      { about: 'floor', clause: 'T 6.2' },
      { about: 'roof', clause: 'T 6.10' },
    ],
  },
  'en1991-1-3': {
    id: 'en1991-1-3',
    code: 'eu',
    number: 'EN 1991-1-3:2003',
    title: { en: 'Snow loads', ru: 'Снеговые нагрузки' },
    edition: {
      en: 'first generation; the 2025 edition replaces it country by country',
      ru: 'первое поколение; издание 2025 года вводится по странам',
    },
    url: 'https://eurocodes.jrc.ec.europa.eu/EN-Eurocodes/eurocode-1-actions-structures',
    free: false,
    use: 'read',
    clauses: [{ about: 'snow', clause: '(5.1), T 5.2, 5.3.2, 5.3.3' }],
  },
  'en1991-1-4': {
    id: 'en1991-1-4',
    code: 'eu',
    number: 'EN 1991-1-4:2005+A1',
    title: { en: 'Wind actions', ru: 'Ветровые воздействия' },
    edition: {
      en: 'recommended values; National Annexes may change them',
      ru: 'рекомендуемые значения; национальные приложения их меняют',
    },
    url: 'https://eurocodes.jrc.ec.europa.eu/EN-Eurocodes/eurocode-1-actions-structures',
    free: false,
    use: 'read',
    clauses: [
      { about: 'wind', clause: 'T 4.1, (4.8)' },
      { about: 'wall', clause: 'T 7.1, 7.2.9' },
      { about: 'roof', clause: 'T 7.2, T 7.3a, T 7.3b, T 7.4a, T 7.4b' },
      { about: 'canopy', clause: 'T 7.6, T 7.7' },
      { about: 'fence', clause: 'T 7.9' },
    ],
  },
  en1995: {
    id: 'en1995',
    code: 'eu',
    number: 'EN 1995-1-1:2004+A1',
    title: { en: 'Eurocode 5: Design of timber structures', ru: 'Еврокод 5: проектирование деревянных конструкций' },
    edition: {
      en: 'recommended values; National Annexes may change them',
      ru: 'рекомендуемые значения; национальные приложения их меняют',
    },
    url: 'https://eurocodes.jrc.ec.europa.eu/EN-Eurocodes/eurocode-5-design-timber-structures',
    free: false,
    use: 'read',
    clauses: [
      { about: 'timber', clause: 'T 2.3, T 3.1, 3.2, 6.1, 6.3.2' },
      { about: 'sag', clause: 'T 3.2, T 7.2, 7.3.3' },
    ],
  },
  en1997: {
    id: 'en1997',
    code: 'eu',
    number: 'EN 1997-1',
    title: { en: 'Eurocode 7: geotechnical design', ru: 'Еврокод 7: геотехническое проектирование' },
    edition: {
      en: 'safety factors are left to each country; here half of the strength of the soil is used, as in the IBC, and 0.4 when a pile is pulled',
      ru: 'коэффициенты запаса назначает каждая страна; здесь берётся половина прочности грунта, как в IBC, а при выдёргивании 0,4',
    },
    url: 'https://eurocodes.jrc.ec.europa.eu/EN-Eurocodes/eurocode-7-geotechnical-design',
    free: false,
    use: 'none',
    clauses: [],
  },
  en1993: {
    id: 'en1993',
    code: 'eu',
    number: 'EN 1993-1-1',
    title: { en: 'Eurocode 3: steel structures', ru: 'Еврокод 3: стальные конструкции' },
    edition: { en: '2005, its general rules', ru: '2005, общие правила' },
    url: 'https://eurocodes.jrc.ec.europa.eu/EN-Eurocodes/eurocode-3-design-steel-structures',
    free: false,
    use: 'excerpts',
    clauses: [{ about: 'steel', clause: '6.2.5, 6.2.6, 6.3.1' }],
  },
  en338: {
    id: 'en338',
    code: 'eu',
    number: 'EN 338:2016',
    title: { en: 'Structural timber: Strength classes', ru: 'Конструкционная древесина: классы прочности' },
    edition: { en: '2016', ru: '2016' },
    url: 'https://standards.iteh.ai/catalog/standards/cen/492c108d-268a-4cbd-9b59-3f31792887c5/en-338-2016',
    free: false,
    use: 'read',
    clauses: [{ about: 'timber', clause: 'T 1' }],
  },
  ibc2024: {
    id: 'ibc2024',
    code: 'us',
    number: 'IBC 2024',
    title: { en: 'International Building Code, chapters 16 and 18', ru: 'Международный строительный кодекс, главы 16 и 18' },
    edition: { en: '2024; the state or the city may use another year', ru: '2024; в штате или городе может действовать другой год' },
    url: 'https://codes.iccsafe.org/content/IBC2024P1/chapter-16-structural-design',
    free: true,
    use: 'read',
    clauses: [
      { about: 'floor', clause: 'T 1607.1' },
      { about: 'roof', clause: 'T 1607.1' },
      { about: 'combination', clause: '1605' },
      { about: 'sag', clause: 'T 1604.3' },
      { about: 'soil', clause: 'T 1806.2, 1810.2.5, 1810.3.3.1.9' },
    ],
  },
  'asce7-22': {
    id: 'asce7-22',
    code: 'us',
    number: 'ASCE/SEI 7-22',
    title: { en: 'Minimum design loads for buildings and other structures', ru: 'Минимальные расчётные нагрузки зданий и сооружений' },
    edition: {
      en: 'the standard is sold: coefficients come from the 2002 edition, ICC course material and published calculation sheets',
      ru: 'стандарт платный: коэффициенты взяты из издания 2002 года, учебных материалов ICC и опубликованных расчётов',
    },
    url: 'https://ascehazardtool.org/',
    free: false,
    use: 'excerpts',
    clauses: [
      { about: 'snow', clause: '7.3, 7.4, 7.6.1' },
      { about: 'wind', clause: 'T 26.10-1' },
      { about: 'roof', clause: 'F 27.3-1' },
      { about: 'wall', clause: 'F 27.3-1' },
      { about: 'canopy', clause: 'F 27.3-4, F 27.3-5, F 27.3-7' },
      { about: 'fence', clause: 'F 29.3-1' },
      { about: 'combination', clause: '2.3.1' },
    ],
  },
  nds2018: {
    id: 'nds2018',
    code: 'us',
    number: 'ANSI/AWC NDS-2018',
    title: { en: 'National Design Specification for Wood Construction', ru: 'Национальные нормы проектирования деревянных конструкций' },
    edition: {
      en: '2018 with its Supplement; the 2024 edition has not been checked',
      ru: '2018 с приложением; издание 2024 года не сверено',
    },
    url: 'https://awc.org/resources/2018-nds-supplement/',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'timber', clause: 'T 4A, T 4B, T 4D, T 4.3.1, 3.7.1, 4.4.1.2' }],
  },
  aisc360: {
    id: 'aisc360',
    code: 'us',
    number: 'AISC 360-22',
    title: { en: 'Specification for structural steel buildings', ru: 'Нормы проектирования стальных зданий' },
    edition: { en: '2022', ru: '2022' },
    url: 'https://www.aisc.org/publications/steel-standards/aisc-360/',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'steel', clause: 'E3, F1, G1' }],
  },
  nbc2020: {
    id: 'nbc2020',
    code: 'ca',
    number: 'NBC 2020',
    title: { en: 'National Building Code of Canada, division B, part 4', ru: 'Национальный строительный кодекс Канады, раздел B, часть 4' },
    edition: {
      en: 'second printing; provinces adopt it with changes. Ss, Sr and q for 670 places are in its table C-2',
      ru: 'второй тираж; провинции принимают его с изменениями. Ss, Sr и q для 670 мест — в его таблице C-2',
    },
    url: 'https://nrc.canada.ca/en/certifications-evaluations-standards/codes-canada/codes-canada-publications/national-building-code-canada-2020',
    free: true,
    use: 'read',
    clauses: [
      { about: 'combination', clause: '4.1.3.2' },
      { about: 'sag', clause: 'T 9.4.3.1' },
      { about: 'soil', clause: '4.2.4.1, T 9.4.4.1' },
      { about: 'floor', clause: 'T 4.1.5.3' },
      { about: 'snow', clause: '4.1.6.2, 4.1.6.9' },
      { about: 'wind', clause: '4.1.7.3' },
      { about: 'roof', clause: 'T 4.1.7.6, T 4.1.7.7' },
      { about: 'wall', clause: 'T 4.1.7.6, T 4.1.7.7' },
    ],
  },
  o86: {
    id: 'o86',
    code: 'ca',
    number: 'CSA O86:19',
    title: { en: 'Engineering design in wood', ru: 'Проектирование деревянных конструкций' },
    edition: {
      en: 'the standard is sold: values come from worked examples of the Canadian Wood Council; compression of heavy posts and most factors for wood in the rain are not confirmed',
      ru: 'стандарт продаётся: значения из примеров Канадского совета по древесине; сжатие толстых столбов и большая часть коэффициентов для дерева под дождём не подтверждены',
    },
    url: 'https://www.csagroup.org/store/product/2426995/',
    free: false,
    use: 'excerpts',
    clauses: [{ about: 'timber', clause: '6.3, 6.4.5, 6.5' }],
  },
  s16: {
    id: 's16',
    code: 'ca',
    number: 'CSA S16',
    title: { en: 'Design of steel structures', ru: 'Проектирование стальных конструкций' },
    edition: { en: 'its general rules', ru: 'общие правила' },
    url: 'https://www.csagroup.org/store/product/CSA%20S16%3A19/',
    free: false,
    use: 'excerpts',
    clauses: [{ about: 'steel', clause: '13.3–13.5' }],
  },
  sdpws: {
    id: 'sdpws',
    code: 'us',
    number: 'SDPWS',
    title: { en: 'Special design provisions for wind and seismic', ru: 'Особые правила для ветра и землетрясений' },
    edition: { en: '2015, values for sheets nailed every 6" to 2"', ru: '2015, значения для листов с гвоздями через 150–50 мм' },
    url: 'https://awc.org/codes-and-standards/spdws/',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'wall', clause: '4.3, T 4.3A' }],
  },
  sp31: {
    id: 'sp31',
    code: 'ru',
    number: 'СП 31-105-2002',
    title: {
      en: 'Houses with a timber frame: design and construction',
      ru: 'Энергоэффективные одноквартирные жилые дома с деревянным каркасом',
    },
    edition: {
      en: '2002; the newer SP 352.1325800.2017 has not been read here',
      ru: '2002; более новый СП 352.1325800.2017 здесь не читали',
    },
    url: 'https://helpeng.ru/public/normdoc/sp/sp_31-105-2002.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: 'T 6-1, T 7-2, T 8-2, 8.5.5, 8.5.6' }],
  },
  nbc9: {
    id: 'nbc9',
    code: 'ca',
    number: 'NBC, 9.23',
    title: {
      en: 'National Building Code of Canada, part 9: frames of houses',
      ru: 'Национальный строительный кодекс Канады, часть 9: каркасы домов',
    },
    edition: {
      en: 'as printed in the British Columbia Building Code 2018',
      ru: 'по тексту Строительного кодекса Британской Колумбии 2018',
    },
    url: 'https://free.bcpublications.ca/civix/document/id/public/bcbc2018/bcbc_2018dbp9s923',
    free: true,
    use: 'excerpts',
    clauses: [
      { about: 'joints', clause: 'T 9.23.3.1, T 9.23.3.4, T 9.23.3.5.-A' },
      { about: 'sag', clause: 'A-9.23.4.2.(2)' },
    ],
  },
  irc: {
    id: 'irc',
    code: 'us',
    number: 'IRC',
    title: { en: 'International Residential Code: fastening schedule', ru: 'Международный жилищный кодекс: таблица крепления' },
    edition: {
      en: 'table as proposed by the ICC committee for the 2015 edition',
      ru: 'таблица в том виде, в каком её предложил комитет ICC для редакции 2015',
    },
    url: 'https://www.iccsafe.org/wp-content/uploads/bcac/IRC-TableR60231.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: 'T R602.3(1)' }],
  },
  ircNotch: {
    id: 'ircNotch',
    code: 'us',
    number: 'IRC R502.8, R802.7',
    title: { en: 'Cutting, drilling and notching: ICC CodeNotes', ru: 'Вырезы и отверстия в балках и стропилах: пояснения ICC' },
    edition: { en: 'for the 2024 IRC', ru: 'к редакции IRC 2024' },
    url: 'https://iccsafe.org/wp-content/uploads/24-23667_PMG_CodeNotes_IRC_Cutting_Drilling_and_Notching_FINAL.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: 'R502.8.1, R802.7.1' }],
  },
  dca6: {
    id: 'dca6',
    code: 'us',
    number: 'AWC DCA 6',
    title: { en: 'Prescriptive residential wood deck construction guide', ru: 'Руководство по строительству деревянных террас' },
    edition: { en: 'for the 2012 IRC', ru: 'к редакции IRC 2012' },
    url: 'https://geneseony.gov/site/assets/files/2068/deckconstruction.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: 'F 4, F 6, F 8A, F 10' }],
  },
  ircDeck: {
    id: 'ircDeck',
    code: 'us',
    number: 'IRC R301.5, R311, R312, R507',
    title: {
      en: 'International Residential Code: decks, guards and stairs',
      ru: 'Международный жилищный кодекс: террасы, ограждения, лестницы',
    },
    edition: {
      en: '2021: R507 as in the code of Washington; the rest and T R507.7 as told by towns',
      ru: '2021: R507 по кодексу штата Вашингтон; остальное и T R507.7 в изложении городов',
    },
    url: 'https://lawfilesext.leg.wa.gov/Law/WACArchive/2024/pdf/WAC%20%2051%20-%2051%20%20CHAPTER/WAC%20%2051%20-%2051%20-0507.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'floor', clause: 'T R301.5, R311.7, R312.1, R507.3, R507.5, T R507.7' }],
  },
  nbcDeck: {
    id: 'nbcDeck',
    code: 'ca',
    number: 'NBC, 9.4, 9.8, 9.12',
    title: {
      en: 'National Building Code of Canada, part 9: loads of decks, guards and stairs',
      ru: 'Национальный строительный кодекс Канады, часть 9: нагрузки террас, ограждения, лестницы',
    },
    edition: {
      en: 'as printed in the British Columbia Building Code 2018',
      ru: 'по тексту Строительного кодекса Британской Колумбии 2018',
    },
    url: 'https://free.bcpublications.ca/civix/document/id/public/bcbc2018/bcbc_2018dbp9s98',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'floor', clause: '9.4.2.2, 9.4.2.3, 9.8.2.1, 9.8.4, 9.8.8, 9.12.2.2' }],
  },
  decking: {
    id: 'decking',
    code: 'any',
    number: 'Terrapol',
    title: { en: 'Composite decking: a manual for laying it', ru: 'Террасная доска из ДПК: инструкция по монтажу' },
    edition: { en: 'a maker’s manual, not a code', ru: 'инструкция производителя, а не норматив' },
    url: 'https://static-sl.insales.ru/files/1/3208/3361928/original/%D0%A2%D0%B5%D1%80%D1%80%D0%B0%D1%81%D0%BD%D0%B0%D1%8F_%D0%B4%D0%BE%D1%81%D0%BA%D0%B0.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: 'joists 400 mm, gaps 5 and 20 mm' }],
  },
  metalTile: {
    id: 'metalTile',
    code: 'any',
    number: 'Monterrey',
    title: { en: 'Metal tile: a manual for putting it on', ru: 'Инструкция по монтажу металлочерепицы Монтеррей' },
    edition: { en: 'a shop’s manual, not a code', ru: 'инструкция магазина, а не норматив' },
    url: 'https://baucenter.ru/upload/iblock/627/Instruktsiya-po-montazhu-Metallocherepitsa-Monterrey-2_25kh1_19-m-grafit-0_45-mm_-RAL7024.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: '1, 3, 14' }],
  },
  iso1496: {
    id: 'iso1496',
    code: 'any',
    number: 'ISO 1496-1',
    title: { en: 'Freight containers: specification and testing', ru: 'Грузовые контейнеры: требования и испытания' },
    edition: { en: '1990', ru: '1990' },
    url: 'https://law.resource.org/pub/us/cfr/ibr/004/iso.1496-1.1990.pdf',
    free: true,
    use: 'read',
    clauses: [{ about: 'container', clause: '6.2, 6.10, 6.11' }],
  },
  broms: {
    id: 'broms',
    code: 'any',
    number: 'Broms, 1964',
    title: { en: 'Lateral resistance of piles', ru: 'Сопротивление свай боковой силе' },
    edition: { en: 'as textbooks give it', ru: 'по учебникам' },
    url: 'https://eng.libretexts.org/Bookshelves/Civil_Engineering/Fundamentals_of_Foundation_Engineering_and_their_Applications_2e/06%3A_PILE_FOUNDATIONS',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'soil', clause: 'long piles, free head' }],
  },
  asnzs1170: {
    id: 'asnzs1170',
    code: 'au',
    number: 'AS/NZS 1170',
    title: { en: 'Structural design actions', ru: 'Воздействия на конструкции' },
    edition: { en: 'sold only: none of it is used here', ru: 'только платно: здесь не используется' },
    url: 'https://store.standards.org.au/product/as-nzs-1170-0-2002',
    free: false,
    use: 'none',
    clauses: [],
  },
  sp131new: {
    id: 'sp131new',
    code: 'ru',
    number: 'СП 131.13330.2025',
    title: { en: 'Building climatology, the edition for heating', ru: 'Строительная климатология, редакция для отопления' },
    edition: { en: 'in force since 9 September 2025', ru: 'действует с 09.09.2025' },
    url: 'https://meganorm.ru/mega_doc/norm_update_01112025/pravila/0/sp_131_13330_2025_svod_pravil_stroitelnaya_klimatologiya.html',
    free: true,
    use: 'read',
    clauses: [{ about: 'climate', clause: 'T 3.1, T 5.1, T 7.1, T 11.1, T 12.1' }],
  },
  sp50: {
    id: 'sp50',
    code: 'ru',
    number: 'СП 50.13330.2024',
    title: { en: 'Thermal protection of buildings', ru: 'Тепловая защита зданий' },
    edition: { en: 'in force since 16 June 2024', ru: 'действует с 16.06.2024' },
    url: 'https://meganorm.ru/mega_doc/norm/pasport_forma/0/sp_50_13330_2024_svod_pravil_teplovaya_zashchita_zdaniy.html',
    free: true,
    use: 'read',
    clauses: [
      { about: 'heat', clause: 'T 3, T 4, T 5, T 6, T М.1, T 14, Б.1–Б.7' },
      { about: 'damp', clause: '5.7, T Ж.1' },
    ],
  },
  sp50old: {
    id: 'sp50old',
    code: 'ru',
    number: 'СП 50.13330.2012',
    title: { en: 'Thermal protection of buildings, the edition before', ru: 'Тепловая защита зданий, прежняя редакция' },
    edition: {
      en: 'only for the letters of energy classes, which the edition of 2024 has no more',
      ru: 'только ради букв классов энергосбережения: в редакции 2024 года их нет',
    },
    url: 'https://mpkm.org/attachments/get/835/sp50.13330.2012-teplovaya-zaschita-zdaniy.pdf',
    free: true,
    use: 'read',
    clauses: [{ about: 'heat', clause: 'T 15' }],
  },
  gost30494: {
    id: 'gost30494',
    code: 'ru',
    number: 'ГОСТ 30494-2011',
    title: { en: 'Air in dwellings and public buildings', ru: 'Параметры микроклимата в помещениях жилых и общественных зданий' },
    edition: { en: 'as published', ru: 'первоначальная редакция' },
    url: 'https://meganorm.ru/mega_doc/norm/gost_gosudarstvennyj-standart/0/gost_30494-2011_mezhgosudarstvennyy_standart_zdaniya_zhilye.html',
    free: true,
    use: 'read',
    clauses: [{ about: 'air', clause: 'T 1' }],
  },
  sp55: {
    id: 'sp55',
    code: 'ru',
    number: 'СП 55.13330.2016',
    title: { en: 'Houses for one family', ru: 'Дома жилые одноквартирные' },
    edition: { en: 'amendment 1; amendment 2 has not been checked', ru: 'с изменением 1; изменение 2 не сверено' },
    url: 'https://meganorm.ru/Data2/1/4293748/4293748498.htm',
    free: true,
    use: 'read',
    clauses: [{ about: 'air', clause: '9.7' }],
  },
  sp60: {
    id: 'sp60',
    code: 'ru',
    number: 'СП 60.13330.2020',
    title: { en: 'Heating, ventilation and air conditioning', ru: 'Отопление, вентиляция и кондиционирование воздуха' },
    edition: { en: 'with amendment 3', ru: 'с изменением 3' },
    url: 'https://meganorm.ru/mega_doc/norm/metodika/0/sp_60_13330_2020_svod_pravil_otoplenie_ventilyatsiya_i.html',
    free: true,
    use: 'read',
    clauses: [{ about: 'air', clause: 'T В.1, T Л.1' }],
  },
  sanpin: {
    id: 'sanpin',
    code: 'ru',
    number: 'СанПиН 1.2.3685-21',
    title: { en: 'Hygienic norms: sun in dwellings', ru: 'Гигиенические нормативы: инсоляция жилья' },
    edition: {
      en: 'edition of 30 December 2022; the method is that of GOST R 57795-2017',
      ru: 'редакция от 30.12.2022; расчёт по ГОСТ Р 57795-2017',
    },
    url: 'https://faolex.fao.org/docs/pdf/rus215586.pdf',
    free: true,
    use: 'read',
    clauses: [{ about: 'sun', clause: 'T 5.58, п. 166' }],
  },
  iecc: {
    id: 'iecc',
    code: 'us',
    number: 'IECC 2024',
    title: { en: 'International Energy Conservation Code, houses', ru: 'Международный кодекс энергосбережения, жилые дома' },
    edition: { en: 'values shared by the states that adopted it', ru: 'значения, общие для принявших его штатов' },
    url: 'https://up.codes/viewer/colorado/iecc-2024/chapter/RE_4/re-residential-energy-efficiency',
    free: true,
    use: 'read',
    clauses: [
      { about: 'heat', clause: 'T R402.1.2, T R402.1.3' },
      { about: 'air', clause: 'R403.6.1' },
    ],
  },
  ircAir: {
    id: 'ircAir',
    code: 'us',
    number: 'IRC 2021, R702.7, M1505',
    title: {
      en: 'International Residential Code: vapour retarders and exhaust',
      ru: 'Международный жилищный кодекс: пароизоляция и вытяжка',
    },
    edition: { en: 'as adopted by Montana', ru: 'в редакции штата Монтана' },
    url: 'https://up.codes/viewer/montana/irc-2021/chapter/15/exhaust-systems',
    free: true,
    use: 'read',
    clauses: [
      { about: 'air', clause: 'M1505.4.3, T M1505.4.4' },
      { about: 'damp', clause: 'R702.7' },
    ],
  },
  nbc936: {
    id: 'nbc936',
    code: 'ca',
    number: 'NBC 2020, 9.32, 9.36',
    title: {
      en: 'National Building Code of Canada, part 9: energy and air of houses',
      ru: 'Национальный строительный кодекс Канады, часть 9: тепло и воздух домов',
    },
    edition: { en: 'first printing', ru: 'первое издание' },
    url: 'https://nrc-publications.canada.ca/eng/view/ft/?id=515340b5-f4e0-4798-be69-692e4ec423e8',
    free: true,
    use: 'read',
    clauses: [
      { about: 'heat', clause: 'T 9.36.2.6.-A, T 9.36.2.7.-A, T 9.36.2.8.-A' },
      { about: 'air', clause: '9.32.3.3, 9.32.3.7, 9.36.3.9' },
      { about: 'climate', clause: 'T C-2' },
    ],
  },
  geg: {
    id: 'geg',
    code: 'eu',
    number: 'GEG (GModG)',
    title: { en: 'Germany: energy of buildings', ru: 'Германия: закон об энергии зданий' },
    edition: { en: 'in force since 29 July 2026', ru: 'действует с 29.07.2026' },
    url: 'https://www.gesetze-im-internet.de/geg/BJNR172810020.html',
    free: true,
    use: 'read',
    clauses: [{ about: 'heat', clause: '§ 82, Anlage 1, Anlage 9, Anlage 10' }],
  },
  fi1010: {
    id: 'fi1010',
    code: 'eu',
    number: '1010/2017',
    title: { en: 'Finland: energy performance of new buildings', ru: 'Финляндия: энергоэффективность новых зданий' },
    edition: { en: 'decree 868/2026 may be used instead from 2027', ru: 'с 2027 года можно применять 868/2026' },
    url: 'https://www.finlex.fi/fi/laki/alkup/2017/20171010',
    free: true,
    use: 'read',
    clauses: [{ about: 'heat', clause: 'reference values' }],
  },
  bfs: {
    id: 'bfs',
    code: 'eu',
    number: 'BFS 2026:9',
    title: { en: 'Sweden: energy of buildings', ru: 'Швеция: энергосбережение зданий' },
    edition: { en: 'in force since 1 October 2026', ru: 'действует с 01.10.2026' },
    url: 'https://rinfo.boverket.se/BFS2026-9/pdf/BFS2026-9.pdf',
    free: true,
    use: 'read',
    clauses: [{ about: 'heat', clause: 'bilaga 2, T 6' }],
  },
  wt: {
    id: 'wt',
    code: 'eu',
    number: 'Warunki techniczne',
    title: { en: 'Poland: technical conditions for buildings', ru: 'Польша: технические условия для зданий' },
    edition: { en: 'Dz.U. 2022 poz. 1225', ru: 'Dz.U. 2022 poz. 1225' },
    url: 'https://cdn.architekturaibiznes.pl/upload/filemanager/AiB/PRAWO/2_WARUNKI_TECHNICZNE/ZALACZNIKI/ZALACZNIK_2/ZALACZNIK_2_WYMAGANIA-IZOLACYJNOSCI-CIEPLNEJ-I-INNE_D20221225-2.pdf',
    free: true,
    use: 'read',
    clauses: [{ about: 'heat', clause: 'zał. 2' }],
  },
  lbn002: {
    id: 'lbn002',
    code: 'eu',
    number: 'LBN 002-19',
    title: { en: 'Latvia: thermal engineering of buildings', ru: 'Латвия: теплотехника зданий' },
    edition: { en: 'Cabinet rules 280 of 25 June 2019', ru: 'правила кабинета министров № 280 от 25.06.2019' },
    url: 'https://likumi.lv/ta/id/307966',
    free: true,
    use: 'read',
    clauses: [{ about: 'heat', clause: 'T 3' }],
  },
  en16798: {
    id: 'en16798',
    code: 'eu',
    number: 'EN 16798-1:2019',
    title: { en: 'Indoor air of buildings', ru: 'Микроклимат зданий' },
    edition: { en: 'as quoted by Eurovent and REHVA', ru: 'по выдержкам Eurovent и REHVA' },
    url: 'https://www.eurovent.eu/wp-content/uploads/publications-files/indoor-environmental-quality-guidance-2025.pdf',
    free: false,
    use: 'excerpts',
    clauses: [{ about: 'air', clause: 'category II' }],
  },
  din1946: {
    id: 'din1946',
    code: 'eu',
    number: 'DIN 1946-6:2019-12',
    title: { en: 'Germany: ventilation of homes', ru: 'Германия: вентиляция жилья' },
    edition: { en: 'as quoted by FGK', ru: 'по выдержкам FGK' },
    url: 'https://downloads.fgk.de/359_SR50_Waermedaemmung_Luftleitungsnetz_V1_200206.pdf',
    free: false,
    use: 'excerpts',
    clauses: [{ about: 'air', clause: '(8)' }],
  },
  fi1009: {
    id: 'fi1009',
    code: 'eu',
    number: '1009/2017',
    title: { en: 'Finland: indoor climate and ventilation', ru: 'Финляндия: микроклимат и вентиляция' },
    edition: { en: 'the draft sent to the WTO', ru: 'проект, направленный в ВТО' },
    url: 'https://members.wto.org/crnattachments/2017/TBT/FIN/17_1258_00_x.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'air', clause: '9 §' }],
  },
  en17037: {
    id: 'en17037',
    code: 'eu',
    number: 'EN 17037:2018',
    title: { en: 'Daylight in buildings: sun in rooms', ru: 'Естественное освещение зданий: солнце в комнатах' },
    edition: { en: 'from a preview and published examples', ru: 'по фрагментам и опубликованным примерам' },
    url: 'https://help.iesve.com/ve2026/10_4_exposure_to_sunlight_hours.htm',
    free: false,
    use: 'excerpts',
    clauses: [{ about: 'sun', clause: 'T A.6, T D.1' }],
  },
  iso6946: {
    id: 'iso6946',
    code: 'any',
    number: 'ISO 6946',
    title: { en: 'Resistance of layers to heat', ru: 'Сопротивление слоёв теплопередаче' },
    edition: { en: 'table 1 of 2007, unchanged in 2017', ru: 'таблица 1 редакции 2007, та же в 2017' },
    url: 'https://cdn.standards.iteh.ai/samples/40968/eef030b005bd4146b90cddaf78c64f06/ISO-6946-2007.pdf',
    free: false,
    use: 'excerpts',
    clauses: [{ about: 'heat', clause: 'T 1, 6.9' }],
  },
  iso13788: {
    id: 'iso13788',
    code: 'any',
    number: 'ISO 13788',
    title: { en: 'Damp in and on layers of buildings', ru: 'Влага в слоях и на поверхности конструкций' },
    edition: { en: '2001 by a preview, humidity classes from memory', ru: 'редакция 2001 по фрагменту, классы влажности по памяти' },
    url: 'https://cdn.standards.iteh.ai/samples/22203/9af8a82659944443b0873c17f99960e7/ISO-13788-2001.pdf',
    free: false,
    use: 'excerpts',
    clauses: [{ about: 'damp', clause: 'T 2, 4.2' }],
  },
  recs: {
    id: 'recs',
    code: 'us',
    number: 'EIA RECS 2020',
    title: { en: 'What homes in the USA use', ru: 'Сколько тратят дома в США' },
    edition: { en: 'tables CE1.1 and CE3.1, homes of 2020', ru: 'таблицы CE1.1 и CE3.1, дома 2020 года' },
    url: 'https://www.eia.gov/consumption/residential/data/2020/index.php?view=consumption',
    free: true,
    use: 'read',
    clauses: [{ about: 'heat', clause: 'T CE1.1, CE3.1' }],
  },
  ceud: {
    id: 'ceud',
    code: 'ca',
    number: 'NRCan CEUD',
    title: { en: 'What homes in Canada use', ru: 'Сколько тратят дома в Канаде' },
    edition: { en: 'table 40, 2023', ru: 'таблица 40, 2023 год' },
    url: 'https://oee.nrcan.gc.ca/corporate/statistics/neud/dpa/showTable.cfm?type=CP&sector=res&juris=ca&year=2023&rn=40&page=0',
    free: true,
    use: 'read',
    clauses: [{ about: 'heat', clause: 'T 40' }],
  },
  need: {
    id: 'need',
    code: 'eu',
    number: 'NEED 2019',
    title: { en: 'What homes in England and Wales use', ru: 'Сколько тратят дома в Англии и Уэльсе' },
    edition: { en: 'annex D, June 2019', ru: 'приложение D, июнь 2019' },
    url: 'https://assets.publishing.service.gov.uk/media/5d13839740f0b635c76dfc88/Annex_D_Determinants_of_household_gas_use.pdf',
    free: true,
    use: 'read',
    clauses: [{ about: 'heat', clause: 'annex D' }],
  },
  ember: {
    id: 'ember',
    code: 'any',
    number: 'Ember, Our World in Data',
    title: { en: 'CO₂ of electricity by country', ru: 'CO₂ электричества по странам' },
    edition: { en: '2025', ru: '2025 год' },
    url: 'https://ourworldindata.org/grapher/carbon-intensity-electricity',
    free: true,
    use: 'read',
    clauses: [{ about: 'heat', clause: '2025' }],
  },
  boilers: {
    id: 'boilers',
    code: 'any',
    number: 'EU 813/2013, EU 2015/1189',
    title: { en: 'What boilers make of their fuel', ru: 'КПД котлов' },
    edition: { en: 'least efficiency of new boilers', ru: 'наименьший КПД новых котлов' },
    url: 'https://eur-lex.europa.eu/eli/reg/2013/813/oj',
    free: true,
    use: 'read',
    clauses: [{ about: 'heat', clause: 'annex II' }],
  },
  recuperator: {
    id: 'recuperator',
    code: 'any',
    number: 'PHI, ASHRAE HVAC S 26',
    title: {
      en: 'Heat recovery units: Passive House criteria, ASHRAE on frost',
      ru: 'Рекуператоры: критерии Passive House, ASHRAE об обмерзании',
    },
    edition: { en: 'version 0.95 of 16 July 2025; ASHRAE Handbook 2020', ru: 'версия 0.95 от 16.07.2025; ASHRAE Handbook 2020' },
    url: 'https://passiv.de/downloads/03_certification_criteria_ventilation_small_en.pdf',
    free: true,
    use: 'read',
    clauses: [{ about: 'air', clause: '2.2–2.6' }],
  },
  ashrae: {
    id: 'ashrae',
    code: 'any',
    number: 'ASHRAE Handbook 2021, ch. 14',
    title: { en: 'Climatic design information', ru: 'Климатические данные для проектирования' },
    edition: {
      en: '99 % values and monthly means, as published by ashrae-meteo.info',
      ru: 'значения 99 % и средние за месяц, по ashrae-meteo.info',
    },
    url: 'https://ashrae-meteo.info/',
    free: false,
    use: 'excerpts',
    clauses: [{ about: 'climate', clause: '99 %, mean wind by month' }],
  },
  power: {
    id: 'power',
    code: 'any',
    number: 'NASA POWER',
    title: { en: 'Sun and humidity by satellite, 2001–2025', ru: 'Солнце и влажность по спутникам, 2001–2025' },
    edition: { en: 'means of 25 years for a cell of the grid', ru: 'средние за 25 лет по ячейке сетки' },
    url: 'https://power.larc.nasa.gov/',
    free: true,
    use: 'read',
    clauses: [
      { about: 'sun', clause: 'ALLSKY_SFC_SW_DWN' },
      { about: 'climate', clause: 'RH2M' },
    ],
  },
  sto012: {
    id: 'sto012',
    code: 'ru',
    number: 'СТО 36554501-012-2008',
    title: {
      en: 'Insulation that keeps frost from shallow foundations',
      ru: 'Применение теплоизоляции из плит полистирольных в малозаглублённых фундаментах',
    },
    edition: { en: 'as published', ru: 'первоначальная редакция' },
    url: 'https://files.stroyinf.ru/Data1/53/53217/index.htm',
    free: true,
    use: 'read',
    clauses: [{ about: 'frost', clause: 'T 1' }],
  },
  mcs022: {
    id: 'mcs022',
    code: 'any',
    number: 'MCS 022',
    title: { en: 'Ground heat exchangers for heat pumps: look-up tables', ru: 'Грунтовые теплообменники тепловых насосов: таблицы' },
    edition: { en: 'issue 1.0 of 2011; the model here is checked against it', ru: 'выпуск 1.0 2011 года; здешняя модель сверена с ним' },
    url: 'https://web.archive.org/web/2015/http://www.gshp.org.uk/pdf/MIS_3005_Ground_loop_sizing_tables.pdf',
    free: true,
    use: 'read',
    clauses: [{ about: 'heat', clause: 'pp. 11–25' }],
  },
  iso13370: {
    id: 'iso13370',
    code: 'any',
    number: 'ISO 13370',
    title: { en: 'Heat transfer into the ground', ru: 'Теплопередача через грунт' },
    edition: { en: '2007; its formulas are the same in 2017', ru: '2007; в редакции 2017 года формулы те же' },
    url: 'https://cdn.standards.iteh.ai/samples/40965/c4b43cc46f1240ee95264990c9a3df14/ISO-13370-2007.pdf',
    free: false,
    use: 'excerpts',
    clauses: [{ about: 'heat', clause: 'T 1, 8.1, 9.1' }],
  },
  en335: {
    id: 'en335',
    code: 'eu',
    number: 'EN 335:2013',
    title: { en: 'Durability of wood: use classes', ru: 'Долговечность древесины: классы использования' },
    edition: { en: '2013, as told by the Wood Protection Association', ru: '2013, в изложении Wood Protection Association' },
    url: 'https://standards.iteh.ai/catalog/standards/cen/e5d368b1-2232-47e2-8349-ee85cb6c895b/en-335-2013',
    free: false,
    use: 'excerpts',
    clauses: [{ about: 'decay', clause: 'T 1' }],
  },
  wpa: {
    id: 'wpa',
    code: 'eu',
    number: 'WPA TW 8–10',
    title: { en: 'Treated wood: classes, penetration and service life', ru: 'Пропитанная древесина: классы, глубина и срок службы' },
    edition: { en: 'guidance notes of the Wood Protection Association', ru: 'памятки Wood Protection Association' },
    url: 'https://www.metsagroup.com/globalassets/metsa-wood/attachments/uk-docs/understanding-use-class-4.pdf',
    free: true,
    use: 'read',
    clauses: [{ about: 'decay', clause: 'TW 8, TW 9, TW 10' }],
  },
  awpa: {
    id: 'awpa',
    code: 'us',
    number: 'AWPA U1',
    title: { en: 'Use categories of treated wood', ru: 'Категории применения пропитанной древесины' },
    edition: { en: 'U1-25, excerpt', ru: 'U1-25, выдержки' },
    url: 'https://awpa.com/images/2025/U1-25_excerpt.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'decay', clause: '2, UC1–UC4A' }],
  },
  ircWood: {
    id: 'ircWood',
    code: 'us',
    number: 'IRC R317',
    title: {
      en: 'International Residential Code: protection against decay',
      ru: 'Международный жилищный кодекс: защита дерева от гниения',
    },
    edition: { en: '2018–2021, as told by JLC; R317.3 as printed by ICC', ru: '2018–2021, в изложении JLC; R317.3 в публикации ICC' },
    url: 'https://www.iccsafe.org/wp-content/uploads/2018SC-IRC_R317.3.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'decay', clause: 'R317.1, R317.3' }],
  },
  nbcWood: {
    id: 'nbcWood',
    code: 'ca',
    number: 'NBC 9.3.2.9',
    title: { en: 'National Building Code of Canada: wood near the ground', ru: 'Национальный строительный кодекс Канады: дерево у земли' },
    edition: {
      en: 'intents of the 2005 code; 9.23.2.3 by the code of Ontario',
      ru: 'пояснения к кодексу 2005 года; 9.23.2.3 по кодексу Онтарио',
    },
    url: 'https://codes-guides.nrc.ca/IA/05NBC/nbc05ei005091.html',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'decay', clause: '9.3.2.9, 9.23.2.3' }],
  },
  sp28: {
    id: 'sp28',
    code: 'ru',
    number: 'СП 28.13330.2017',
    title: { en: 'Protection of structures against corrosion', ru: 'Защита строительных конструкций от коррозии' },
    edition: { en: 'with amendments, as of May 2022', ru: 'с изменениями, на май 2022' },
    url: 'https://polus-user-doc.readthedocs.io/ru/latest/_downloads/98794e915492ec41fec1586edace5dfe/8.%20%D0%A1%D0%9F%2028.13330.2017.%20%D0%A1%D0%B2%D0%BE%D0%B4%20%D0%BF%D1%80%D0%B0%D0%B2%D0%B8%D0%BB.%20%D0%97%D0%B0%D1%89%D0%B8%D1%82%D0%B0%20%D1%81%D1%82%D1%80%D0%BE%D0%B8%D1%82%D0%B5%D0%BB%D1%8C%D0%BD%D1%8B%D1%85%20%D0%BA%D0%BE%D0%BD%D1%81%D1%82%D1%80%D1%83%D0%BA%D1%86.rtf',
    free: true,
    use: 'read',
    clauses: [{ about: 'decay', clause: '6.5–6.14, T Р.1, T С.1, T Т.1' }],
  },
  sp2: {
    id: 'sp2',
    code: 'ru',
    number: 'СП 2.13130.2020',
    title: { en: 'Fire protection: fire resistance of buildings', ru: 'Системы противопожарной защиты: огнестойкость' },
    edition: { en: 'with changes to November 2025', ru: 'с изменениями на ноябрь 2025' },
    url: 'https://legalacts.ru/doc/prikaz-mchs-rossii-ot-12032020-n-151-ob-utverzhdenii/',
    free: true,
    use: 'read',
    clauses: [{ about: 'fire', clause: '5.4.5, 6.5.6' }],
  },
  bsa: {
    id: 'bsa',
    code: 'any',
    number: 'Rothoblaas BSA',
    title: { en: 'Metal hangers with outer flanges', ru: 'Опоры бруса с внешними полками' },
    edition: { en: 'a maker’s data sheet, by EN 1995 and its ETA', ru: 'лист данных производителя, по EN 1995 и ETA' },
    url: 'https://www.rothoblaas.com/attachments/297781-product-322/1783674779-bsa-en-technical-data-sheet.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: 'p. 128' }],
  },
  bsi: {
    id: 'bsi',
    code: 'any',
    number: 'Rothoblaas BSI',
    title: { en: 'Metal hangers with inner flanges', ru: 'Опоры бруса с внутренними полками' },
    edition: { en: 'a maker’s data sheet, by EN 1995 and its ETA', ru: 'лист данных производителя, по EN 1995 и ETA' },
    url: 'https://www.rothoblaas.com/attachments/1787/BSI-ru.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: 'structural values' }],
  },
  wbr: {
    id: 'wbr',
    code: 'any',
    number: 'Rothoblaas WBR',
    title: { en: 'Angle brackets for houses', ru: 'Монтажные уголки' },
    edition: { en: 'a maker’s data sheet, by EN 1995 and its ETA', ru: 'лист данных производителя, по EN 1995 и ETA' },
    url: 'https://www.rothoblaas.com/attachments/260306/01_WBR_EN.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: 'R1' }],
  },
  lbs: {
    id: 'lbs',
    code: 'any',
    number: 'Rothoblaas LBS',
    title: { en: 'Round-head screws for plates', ru: 'Саморезы для перфорированного крепежа' },
    edition: { en: 'a maker’s data sheet, by EN 1995 and its ETA', ru: 'лист данных производителя, по EN 1995 и ETA' },
    url: 'https://www.rothoblaas.com/attachments/726/LBS-en.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: 'structural values' }],
  },
  lus: {
    id: 'lus',
    code: 'any',
    number: 'Simpson Strong-Tie LUS',
    title: { en: 'Double-shear joist hangers', ru: 'Опоры балок' },
    edition: { en: 'a maker’s catalogue, by the NDS, C-C-2021', ru: 'каталог производителя, по NDS, C-C-2021' },
    url: 'https://cdn.shopify.com/s/files/1/0398/5188/4705/files/Face-Mount_Hangers_Solid_Sawn_Lumber_SPF_HF_Tables.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: 'LUS' }],
  },
  hTies: {
    id: 'hTies',
    code: 'any',
    number: 'Simpson Strong-Tie H',
    title: { en: 'Hurricane ties', ru: 'Ветровые крепления стропил' },
    edition: { en: 'a maker’s catalogue, by the NDS, C-C-2024', ru: 'каталог производителя, по NDS, C-C-2024' },
    url: 'https://cdn.shopify.com/s/files/1/0398/5188/4705/files/H_-_TSP.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: 'H2.5A' }],
  },
  postCaps: {
    id: 'postCaps',
    code: 'any',
    number: 'Simpson Strong-Tie AC',
    title: { en: 'Post caps', ru: 'Крепления балки на столбе' },
    edition: { en: 'a maker’s catalogue, by the NDS, C-C-2024', ru: 'каталог производителя, по NDS, C-C-2024' },
    url: 'https://cdn.shopify.com/s/files/1/0398/5188/4705/files/AC-ACHZ-LPCZ-LCE-RTC_Post_Caps.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'joints', clause: 'AC6' }],
  },
  sp54: {
    id: 'sp54',
    code: 'ru',
    number: 'СП 54.13330.2022',
    title: { en: 'Blocks of flats: openings of the space under them', ru: 'Здания жилые многоквартирные: продухи подполья' },
    edition: {
      en: '2022; written for flats, taken here for houses, for which SP 55 has no number',
      ru: '2022; написан для многоквартирных домов, здесь взят и для частных: в СП 55 числа нет',
    },
    url: 'https://meganorm.ru/mega_doc/norm/nomenklatura/0/sp_54_13330_2022_svod_pravil_zdaniya_zhilye_mnogokvartirnye.html',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'air', clause: '7.8' }],
  },
  sp17: {
    id: 'sp17',
    code: 'ru',
    number: 'СП 17.13330.2017',
    title: { en: 'Roofs', ru: 'Кровли' },
    edition: { en: '2017; later amendments have not been checked', ru: '2017; поздние изменения не сверены' },
    url: 'https://meganorm.ru/Data2/1/4293744/4293744728.htm',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'air', clause: '4.4, 4.5' }],
  },
  sp522: {
    id: 'sp522',
    code: 'ru',
    number: 'СП 522.1325800.2023',
    title: { en: 'Vented facades', ru: 'Навесные фасадные системы с воздушным зазором' },
    edition: {
      en: 'as quoted by Grand Line, 7 July 2026; its own text has not been read',
      ru: 'по инструкции Grand Line от 07.07.2026; сам текст не читали',
    },
    url: 'https://grandline.ru/uploads/files/instrukcii/fasadnye-materialy/navesnaya-fasadnaya-sistema/instrukciya-po-montazhu-nfs-dlya-izhs.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'air', clause: 'воздушный зазор' }],
  },
  ircVents: {
    id: 'ircVents',
    code: 'us',
    number: 'IRC 2021, R408, R806',
    title: {
      en: 'International Residential Code: air under floors and in attics',
      ru: 'Международный жилищный кодекс: вентиляция подполья и чердака',
    },
    edition: { en: 'as adopted by Colorado', ru: 'в редакции штата Колорадо' },
    url: 'https://up.codes/viewer/colorado/irc-2021/chapter/4/foundations',
    free: true,
    use: 'read',
    clauses: [{ about: 'air', clause: 'R408.2, R806.2, R806.3, R502.8.1, R602.6, M1504.3' }],
  },
  nbcVents: {
    id: 'nbcVents',
    code: 'ca',
    number: 'NBC 2020, 9.18, 9.19',
    title: {
      en: 'National Building Code of Canada: crawl spaces and roof spaces',
      ru: 'Национальный строительный кодекс Канады: подполья и чердаки',
    },
    edition: { en: 'first printing', ru: 'первое издание' },
    url: 'https://nrc-publications.canada.ca/eng/view/ft/?id=515340b5-f4e0-4798-be69-692e4ec423e8',
    free: true,
    use: 'read',
    clauses: [{ about: 'air', clause: '9.18.3.1, 9.19.1, 9.32.3.13' }],
  },
  crawlDe: {
    id: 'crawlDe',
    code: 'eu',
    number: 'DIN 68800-2',
    title: { en: 'Crawl spaces under timber floors', ru: 'Подполья под деревянными перекрытиями' },
    edition: {
      en: 'as a report of TU Munich has it, 2008; the standard itself has not been read',
      ru: 'по отчёту ТУ Мюнхена 2008 года; сам стандарт не читали',
    },
    url: 'https://www.cee.ed.tum.de/fileadmin/w00cbe/hbb/04_Forschung/02_Abgeschlossene_Forschungsprojekte/2008/KurzBerichtKriechkeller.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'air', clause: 'Kriechkeller' }],
  },
  roofDe: {
    id: 'roofDe',
    code: 'eu',
    number: 'DDH, LF 8',
    title: { en: 'Vented roofs, for apprentice roofers in Germany', ru: 'Вентилируемые крыши: учебный лист для кровельщиков Германии' },
    edition: { en: 'teaching sheet; DIN 4108-3 itself has not been read', ru: 'учебный лист; сам DIN 4108-3 не читали' },
    url: 'https://www.ddh.de/api/media/4612958/master/Download+LF+8.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'air', clause: 'LF 8' }],
  },
  facadeDe: {
    id: 'facadeDe',
    code: 'eu',
    number: 'DIN 18516-1',
    title: { en: 'Vented cladding', ru: 'Вентилируемые фасады' },
    edition: {
      en: 'as the guideline of the IFD of 2018 has it; the standard itself has not been read',
      ru: 'по руководству IFD 2018 года; сам стандарт не читали',
    },
    url: 'https://www.fvhf.de/Fassade-bilder/docs/ifd-fassadenrichtlinie-2017-de.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'air', clause: 'Hinterlüftung' }],
  },
  airflow: {
    id: 'airflow',
    code: 'any',
    number: 'NISTIR 89-4072, EN 16798-7',
    title: {
      en: 'How air goes through a house: AIRNET of the NIST; leaks, windows and wind',
      ru: 'Как воздух идёт через дом: AIRNET, NIST; щели, окна и ветер',
    },
    edition: {
      en: '1989; EN 16798-7 through a talk of Cerema, wind on walls after Swami and Chandra, 1986',
      ru: '1989; EN 16798-7 по докладу Cerema, ветер на стенах по Swami и Chandra, 1986',
    },
    url: 'https://nvlpubs.nist.gov/nistpubs/Legacy/IR/nistir89-4072.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'air', clause: 'AIRNET' }],
  },
  sp7: {
    id: 'sp7',
    code: 'ru',
    number: 'СП 7.13130.2013',
    title: { en: 'Flues and ducts: fire safety', ru: 'Отопление, вентиляция: требования пожарной безопасности' },
    edition: {
      en: 'its heights over a roof are for flues; taken here for ducts too',
      ru: 'высота над крышей дана для дымоходов; здесь взята и для вентканалов',
    },
    url: 'https://meganorm.ru/Data2/1/4293785/4293785054.htm',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'air', clause: '5.10' }],
  },
  en13779: {
    id: 'en13779',
    code: 'eu',
    number: 'EN 13779',
    title: { en: 'Where air is taken in and blown out', ru: 'Места забора и выброса воздуха' },
    edition: {
      en: 'as tab.de has it; written for other buildings than homes, and replaced since',
      ru: 'по статье tab.de; написан не для жилья и уже заменён',
    },
    url: 'https://tab.de/download/80334/Zur_Aussenluftansaugung_und_Fortluftfuehrung_nach_DIN_EN_13_779.pdf',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'air', clause: 'A.2' }],
  },
};
