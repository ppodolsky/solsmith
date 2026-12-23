/** Where the depths of frost come from. */
export const FROST_SOURCES = {
  afi: {
    title: 'Air Freezing Index - USA Method (Base 32 F): Return Periods & Associated Probabilities',
    url: 'https://www.ncei.noaa.gov/sites/default/files/2021-09/Air-Freezing-Index-Return-Periods-and-Associated-Probabilities.pdf',
  },
  cbd26: {
    title: 'CBD-26 Ground Freezing and Frost Heaving, E. Penner, figure 1',
    url: 'https://web.mit.edu/parmstr/Public/NRCan/CanBldgDigests/cbd026_e.html',
  },
  apex: { title: 'United States Frost Depths for Residential Structures', url: 'https://www.apexpergola.com/frost-depth' },
  mn1303: { title: 'Minnesota Rules 1303.1600, Footing depth for frost protection', url: 'https://www.revisor.mn.gov/rules/1303.1600/' },
  wi321: {
    title: 'SPS 321.16, Frost protection',
    url: 'https://docs.legis.wisconsin.gov/code/admin_code/sps/safety_and_buildings_and_environment/320_325/321/IV/16',
  },
  mi408: { title: 'Mich. Admin. Code R 408.30449', url: 'https://www.law.cornell.edu/regulations/michigan/Mich-Admin-Code-R-408-30449' },
  nyithaca: {
    title: 'Table R301.2, 2025 NYS Residential Code',
    url: 'https://townithacany.gov/wp-content/uploads/2026/02/R301.2-Table-2025-NYS-Res.Code_.pdf',
  },
  nypeek: {
    title: 'Climate & Geographic Design Criteria',
    url: 'https://www.cityofpeekskillny.gov/225/Climate-Geographic-Design-Criteria-2025-',
  },
  nywash: { title: 'Table R301.2', url: 'https://washingtonny.org/wp-content/uploads/2023/06/Table-R301.2.pdf' },
  innoble: {
    title: 'Climatic and Geographic Design Criteria',
    url: 'https://in.gov/counties/noble/files/printable-forms/Climatic-and-Geographic-Design-Criteria.pdf',
  },
  boyd1973: {
    title: 'Normal Freezing and Thawing Degree-Days for Canada 1931-1960 (CLI 4-73), D.W. Boyd',
    url: 'https://publications.gc.ca/collections/collection_2019/eccc/en57-23/En57-23-4-73-eng.pdf',
  },
  horne: {
    title:
      'Design freezing index: 100 + 1.29 x mean index, degC-days (Horne 1987, as in the Canadian Foundation Engineering Manual); in a GeoNiagara 2021 paper',
    url: 'https://edge.sitecorecloud.io/hatchltd1-hatchcorpsi44ab-prod-552d/media/Hatch-Corporate/PDF/GeoNiagara-2021-Paper.pdf',
  },
  mbdecks: {
    title: 'Building code guide 06, Part 9 attached or detached decks',
    url: 'https://www.manitoba.ca/labour/its/pubs/its_bc_guide_06_part_9_attached_or_detached_decks.pdf',
  },
  lbn003: { title: 'LBN 003-19 Buvklimatologija, table 15', url: 'https://likumi.lv/ta/id/309453' },
  godlewski: {
    title: 'Godlewski 2018, Acta Sci. Pol. Architectura 17(3), table 1',
    url: 'https://www.architectura.actapol.net/tom17/zeszyt3/17_3_121.pdf',
  },
  fitie: {
    title: 'Tierakenteen suunnittelu, figure 13',
    url: 'https://kaupunkisuunnittelu.turku.fi/kaavoitus/5597-2018TiehallinnonohjeID7003-Valmisteluehdotus.pdf',
  },
  n200: { title: 'Handbok N200 Vegbygging, annex 1', url: 'https://kudos.dfo.no/documents/2058/files/2021.pdf' },
  rsto: {
    title: 'P. Heldrung, Berucksichtigung der Frosteinwirkung ... (thesis)',
    url: 'https://repositum.tuwien.at/bitstream/20.500.12708/1929/2/Heldrung%20Peter%20-%202019%20-%20Beruecksichtigung%20der%20Frosteinwirkung%20in%20der...pdf',
  },
  br18: {
    title: 'Generel vejledning, Building Regulations BR18',
    url: 'https://bygningsreglementet.dk/media/epfof5m4/generel_vejledning.pdf',
  },
  nlreport: {
    title: 'Ontwerpadvies fundering, a house in Echt (GA231933)',
    url: 'https://www.ruimtelijkeplannen.nl/documents/NL.IMRO.1711.OV20240063-OW01/b_NL.IMRO.1711.OV20240063-OW01_tb3.pdf',
  },
  ukpbc: { title: 'Foundations article', url: 'https://www.pbctoday.co.uk/news/building-control-news/foundations-construction/72186/' },
  aqc: {
    title: 'Memo Chantier: Fondations de maisons individuelles',
    url: 'https://qualiteconstruction.com/wp-content/uploads/2024/05/Memo-Chantier-Fondations-Maisons-Individuelles-AQC.pdf',
  },
  estav: {
    title: 'Zaklady pro rodinny dum: hloubka, vyska a sirka',
    url: 'https://www.estav.cz/cz/8688.zaklady-pro-rodinny-dum-hloubka-vyska-a-sirka-zakladoveho-pasu-1',
  },
  sp131: {
    title: 'SP 131.13330.2020 Stroitelnaya klimatologiya, table 5.1',
    url: 'https://meganorm.ru/mega_doc/norm/pravila/0/sp_131_13330_2020_svod_pravil_stroitelnaya_klimatologiya.html',
  },
} as const;
export type FrostSource = keyof typeof FROST_SOURCES;
