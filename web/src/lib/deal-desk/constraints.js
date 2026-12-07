// The regulatory and market facts the model leans on, each with its source and how firmly it is established.
// status: 'official' (read on the issuing authority's own site), 'secondary' (law firm, press or vendor
// reporting of an official act), 'open' (sources disagree or the current rule could not be confirmed).
// Checked 2026-12-06. Re-check before any customer conversation; rules in this area change often.

export const CHECKED = '2026-12-06';

export const SOURCES = {
  'ksa-midday': { title: 'MHRSD: midday work ban, 15 June to 15 September 2026, 12:00 to 15:00', publisher: 'Ministry of Human Resources and Social Development', url: 'https://www.hrsd.gov.sa/en/media-center/news/تطبيق-قرار-حظر-العمل-تحت-أشعة-الشمس' },
  'uae-midday': { title: 'MoHRE: midday break, 15 June to 15 September, 12:30 to 15:00', publisher: 'Ministry of Human Resources and Emiratisation', url: 'https://mohre.gov.ae/en/media-center/news/3/6/2025/mohre-to-implement-midday-break-for-the-21st-consecutive-year-from-15-june-to-15-september-2025' },
  'uae-midday-2026': { title: 'Midday break for outdoor workers to begin on June 15 (2026)', publisher: 'The National', url: 'https://www.thenationalnews.com/news/uae/2026/06/04/midday-break-for-outdoor-workers-to-begin-on-june-15/' },
  'tga-phase1': { title: 'Saudi Arabia starts enforcing first phase of regulating the order delivery sector', publisher: 'Saudi Gazette', url: 'https://saudigazette.com.sa/article/641803' },
  'tga-rules': { title: 'Saudi Arabia: new rules for the delivery services sector take effect', publisher: 'Gulf News', url: 'https://gulfnews.com/world/gulf/saudi/saudi-arabia-new-rules-for-delivery-services-sector-take-effect-1.101979587' },
  'tga-unlicensed': { title: 'TGA warns delivery apps that ship through unlicensed carriers', publisher: 'Zawya', url: 'https://www.zawya.com/en/world/middle-east/saudi-tga-warns-of-penalizing-delivery-apps-that-ship-their-products-through-unlicensed-carriers-332227' },
  'pdpl-enforced': { title: 'Saudi PDPL: transition period ends 14 September 2024', publisher: 'Morgan Lewis', url: 'https://www.morganlewis.com/pubs/2024/09/saudi-arabia-personal-data-protection-law-transition-period-ends-september-14' },
  'pdpl-transfer': { title: 'Saudi Arabia updates the Data Transfer Regulations and issues Standard Contractual Clauses', publisher: 'Baker McKenzie', url: 'https://insightplus.bakermckenzie.com/bm/data-technology/saudi-arabia-updates-data-transfer-regulations-and-introduces-the-first-set-of-standard-contractual-clauses' },
  'national-address': { title: 'National Address: the short address of 4 letters and 4 numbers', publisher: 'Saudi Post (SPL)', url: 'https://splonline.com.sa/en/national-address-1/' },
  'nitaqat-wage': { title: 'Minimum monthly wage for a Saudi to count fully in Nitaqat: SAR 4,000', publisher: 'Saudi Gazette', url: 'https://saudigazette.com.sa/article/600456/SAUDI-ARABIA/Minimum-monthly-wage-of-Saudis-for-Nitaqat-program-raised-to-SR4000' },
  'nitaqat-2027': { title: 'Nitaqat salary thresholds rise to SAR 5,000 (2027) and SAR 6,000 (2028)', publisher: 'Deloitte Middle East', url: 'https://www.deloitte.com/middle-east/en/services/tax/perspectives/saudi-arabia-to-increase-nitaqat-salary-thresholds-for-saudi-private-sector-employees-in-2027-2028.html' },
  gosi: { title: 'GOSI coverages and contribution rates', publisher: 'General Organization for Social Insurance', url: 'https://gosi.gov.sa/GOSIOnline/Coverages&locale=en_US' },
  'sama-epay': { title: 'SAMA: e-payments were 85% of retail payments in 2025', publisher: 'Saudi Central Bank', url: 'https://www.sama.gov.sa/en-us/mediacenter/news/pages/news-1139.aspx' },
  'ramadan-orders': { title: 'UAE restaurant evening revenue up to 40% higher in Ramadan; orders rise from 175,506 at 7 pm to 208,468 at 9 pm', publisher: 'Zawya (Syrve MENA release)', url: 'https://www.zawya.com/en/press-release/companies-news/uae-restaurant-evening-revenue-surges-up-to-40-during-ramadan-gxin6eo4' },
  'ramadan-talabat': { title: 'talabat mart: 21% more orders on the first day of Ramadan 2026, peak 2–5 pm', publisher: 'Zawya (talabat release)', url: 'https://www.zawya.com/en/press-release/companies-news/talabat-mart-uae-hits-records-21-orders-surge-on-first-day-of-ramadan-llb3j3p0' },
  'ksa-vat': { title: 'VAT in Saudi Arabia: 15% standard rate', publisher: 'ZATCA', url: 'https://zatca.gov.sa/en/RulesRegulations/VAT/Pages/About-Vat.aspx' },
  'uae-vat': { title: 'VAT in the UAE: 5% standard rate', publisher: 'UAE Federal Tax Authority', url: 'https://tax.gov.ae/en/taxes/vat.aspx' },
  'ecom-registrations': { title: 'Saudi e-commerce registrations rise 25% to 52,259 in Q3 2026', publisher: 'Zawya (Ministry of Commerce data)', url: 'https://www.zawya.com/en/business/saudi-e-commerce-registrations-rise-25-to-52259-in-q3-2026-1656121' },
};

// The numbers inside the rules below, as data for the KPI tiles and charts. Each names its source.
export const FIGURES = {
  midday: { from: '06-15', to: '09-15', days: 93, ksa: [12, 15], uae: [12.5, 15], sources: ['ksa-midday', 'uae-midday'] },
  nitaqatFloor: { steps: [{ from: 'Today', sar: 4000 }, { from: 'Apr 2027', sar: 5000 }, { from: 'Apr 2028', sar: 6000 }], half: 3000, sources: ['nitaqat-wage', 'nitaqat-2027'] },
  onCost: { saudi: 0.1175, expat: 0.02, sources: ['gosi'] },
  ePayments: { years: [{ year: '2024', share: 0.79 }, { year: '2025', share: 0.85 }], sources: ['sama-epay'] },
  ramadan: { hours: [{ at: '19:00', orders: 175506 }, { at: '21:00', orders: 208468 }], firstDayUplift: 0.21, eveningRevenue: [0.3, 0.4], sources: ['ramadan-orders', 'ramadan-talabat'] },
  vat: { ksa: 0.15, uae: 0.05, sources: ['ksa-vat', 'uae-vat'] },
};

// What each fact means for how a delivery solution is designed and priced. 'model' names the input it sets.
export const CONSTRAINTS = [
  {
    id: 'midday-ban', market: 'KSA · UAE', area: 'Capacity',
    rule: 'Outdoor work in direct sun is banned 12:00–15:00 in Saudi Arabia and 12:30–15:00 in the UAE, every day from 15 June to 15 September.',
    design: 'Riders on motorbikes lose up to three hours of the day for three months. Plan third-party cover or air-conditioned vehicles for those hours, and move promised windows away from midday.',
    model: 'Summer days, ban hours and rider share', status: 'official', sources: ['ksa-midday', 'uae-midday', 'uae-midday-2026'],
    note: 'Whether a driver inside an air-conditioned vehicle counts as working "under direct sun" is an interpretation; the model grounds only the rider share you set.',
  },
  {
    id: 'tga-licensed', market: 'KSA', area: 'Workforce',
    rule: 'Non-Saudi delivery drivers must work through licensed light-transport companies, with face verification linked to the Transport General Authority and set uniforms. Freelance delivery was first limited to Saudis in four regions from 2 April 2024.',
    design: 'A captive fleet of expatriate drivers must be employed by the operator or a licensed company, not freelancers. Driver identity checks and uniforms belong in onboarding, and carrier selection must exclude unlicensed providers.',
    model: 'Expatriate cost includes employment, not gig rates', status: 'secondary', sources: ['tga-phase1', 'tga-rules', 'tga-unlicensed'],
    note: 'The later phases (which regions, which dates) could not be confirmed on tga.gov.sa. Confirm the current phase before quoting a rollout plan.',
  },
  {
    id: 'nitaqat', market: 'KSA', area: 'Workforce cost',
    rule: 'A Saudi employee counts fully towards Nitaqat at a monthly wage of SAR 4,000 or more (half between SAR 3,000 and 4,000). The threshold is reported to rise to SAR 5,000 from 25 April 2027 and SAR 6,000 from 25 April 2028.',
    design: 'Price Saudi drivers at or above the next threshold, not today’s, for any contract running past April 2027. The Saudi share of drivers is both a cost and a compliance lever.',
    model: 'Saudi share and Saudi monthly pay', status: 'secondary', sources: ['nitaqat-wage', 'nitaqat-2027'],
  },
  {
    id: 'gosi', market: 'KSA', area: 'Workforce cost',
    rule: 'Employer social insurance for Saudis: 9% annuities plus 0.75% unemployment insurance and occupational hazards; for non-Saudis, occupational hazards only.',
    design: 'On-costs differ sharply by nationality, so the Saudi share changes the cost per driver, not only the Nitaqat band.',
    model: 'On-costs: 11.75% Saudi, 2% expatriate', status: 'open', sources: ['gosi'],
    note: 'Sources disagree on the occupational hazards rate (2% or 1.5%) and on when the annuities step-up (0.5 points a year to 11%) applies. Confirm on gosi.gov.sa.',
  },
  {
    id: 'pdpl', market: 'KSA', area: 'Data',
    rule: 'The Personal Data Protection Law, enforced by SDAIA, became fully enforceable on 14 September 2024. Transfers of personal data outside the Kingdom need an adequacy decision or safeguards such as SDAIA’s standard contractual clauses, and a risk assessment in some cases.',
    design: 'Customer names, phones, addresses and proof-of-delivery photos are personal data. Decide early whether they are processed in-Kingdom or transferred under contractual clauses; it changes hosting, vendor contracts and price.',
    model: 'Not priced; a design constraint', status: 'secondary', sources: ['pdpl-enforced', 'pdpl-transfer'],
  },
  {
    id: 'national-address', market: 'KSA', area: 'Addressing',
    rule: 'Saudi Post’s National Address gives every building a short address of 4 letters and 4 numbers.',
    design: 'Capture and validate the short address at checkout and geocode it, instead of free-text addresses, to cut failed deliveries and calls to the customer.',
    model: 'Failure rate and contacts per failure', status: 'official', sources: ['national-address'],
    note: 'Carrier and vendor notices say carriers must require a valid National Address from 1 January 2026; no official text confirming that date was found.',
  },
  {
    id: 'cod', market: 'KSA', area: 'Payments',
    rule: 'Electronic payments were 85% of Saudi retail payments in 2025, up from 79% in 2024. No official figure for cash on delivery’s share of e-commerce was found.',
    design: 'Cash on delivery is shrinking but still present. Model its extra refusals and cash handling per segment rather than assume zero.',
    model: 'COD share and COD refusal rate', status: 'open', sources: ['sama-epay'],
  },
  {
    id: 'ramadan', market: 'GCC', area: 'Demand',
    rule: 'Ramadan moves demand: UAE restaurant data shows evening revenue 30–40% above normal and orders climbing from 7 pm to a 9 pm peak; talabat mart reported 21% more orders on the first day of Ramadan 2026, peaking 2–5 pm.',
    design: 'A fleet sized for a normal day is short in the evening and idle in the morning. Shift rosters into the night, add suhoor cover, and plan more third-party overflow for the month.',
    model: 'Ramadan profile and Ramadan volume uplift', status: 'secondary', sources: ['ramadan-orders', 'ramadan-talabat'],
    note: 'Published figures come from UAE platforms and a POS provider; no Saudi platform data was found. The hourly shape in the model is illustrative.',
  },
  {
    id: 'vat', market: 'KSA · UAE', area: 'Pricing',
    rule: 'VAT is 15% in Saudi Arabia and 5% in the UAE.',
    design: 'Quote fees in riyals or dirhams, state whether VAT is included, and keep the two markets’ price books separate.',
    model: 'All figures are before VAT', status: 'official', sources: ['ksa-vat', 'uae-vat'],
  },
];

export const STATUS_LABEL = { official: 'Official source', secondary: 'Reported', open: 'To confirm' };
