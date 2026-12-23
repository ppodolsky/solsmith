import type { CodeId, Subject } from '../types';

export type DocId =
  | 'sp20'
  | 'sp64'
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
  | 'metalTile';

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
      Subject | 'snow' | 'wind' | 'weight' | 'combination' | 'timber' | 'sag' | 'soil' | 'steel' | 'joints' | 'frost' | 'container' | 'law';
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
    clauses: [{ about: 'timber', clause: '6.1, T 3, T 4, 6.10, 7.2, 7.3, 7.9, 7.10' }],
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
    clauses: [{ about: 'soil', clause: '7.1.11, 7.2.10, T 7.3, T 7.9, T 7.10' }],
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
      { about: 'sag', clause: 'T 3.2, T 7.2' },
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
      { about: 'soil', clause: 'T 1806.2, 1810.3.3.1.9' },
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
    clauses: [{ about: 'timber', clause: 'T 4A, T 4B, T 4D, T 4.3.1, 3.7.1' }],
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
      en: 'the standard is sold: values come from worked examples of the Canadian Wood Council; compression of heavy posts is not confirmed',
      ru: 'стандарт продаётся: значения из примеров Канадского совета по древесине; сжатие толстых столбов не подтверждено',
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
    edition: { en: 'the value for 7/16" sheets nailed every 6"', ru: 'значение для плит 11 мм с гвоздями через 150 мм' },
    url: 'https://awc.org/codes-and-standards/spdws/',
    free: true,
    use: 'excerpts',
    clauses: [{ about: 'wall', clause: 'T 4.3A' }],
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
    clauses: [{ about: 'joints', clause: 'T 9.23.3.1, T 9.23.3.4, T 9.23.3.5.-A' }],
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
};
