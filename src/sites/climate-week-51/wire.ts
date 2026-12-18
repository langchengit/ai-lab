// Compiled 18 December 2026 from the sources linked on each item. Nothing here is estimated or filled in.
export type Desk = 'Policy' | 'Power' | 'Oceans' | 'Markets'
export type Region = 'UK' | 'EU' | 'Germany' | 'US' | 'Global'

export interface Source { name: string; title: string; url: string; date?: string }
export interface Item {
  id: string
  slug: string // wire-style slug line
  date: string // YYYY-MM-DD, the date of the reports
  desk: Desk
  region: Region
  head: string
  body: string[]
  figure?: { value: string; label: string }
  sources: Source[]
}

export const COMPILED = '2026-12-18'
export const WEEK = { start: '2026-12-13', end: '2026-12-18', iso: 51 }

export const ITEMS: Item[] = [
  {
    id: 'uk-plan',
    slug: 'UK-PLAN/ENERGY',
    date: '2026-12-17',
    desk: 'Policy',
    region: 'UK',
    head: 'UK 10-year plan puts energy prices near the top of the list',
    body: [
      'Prime Minister Andy Burnham published the government\'s 10-year plan on Thursday. Carbon Brief reports that it names "cheap, clean, homegrown power" as a national priority and sets a goal of bringing energy costs in line with European countries by the end of 2036.',
      'According to Carbon Brief, money earlier set aside for carbon capture and storage will go to energy-efficient council homes instead, and the planning system will be changed to cut the role of independent bodies, environmental regulators among them. Energy Voice puts the sum moved away from carbon capture at £20 billion and notes that the government had played down hopes of quick cuts to bills.',
    ],
    figure: { value: '2036', label: 'target year to bring UK energy costs in line with European peers' },
    sources: [
      { name: 'Carbon Brief', title: 'Q&A: What Andy Burnham\'s UK \'10-year plan\' means for climate, energy and nature', url: 'https://www.carbonbrief.org/qa-what-andy-burnhams-uk-10-year-plan-means-for-climate-energy-and-nature', date: '17 Dec' },
      { name: 'Energy Voice', title: '10-year plan: Three energy tests for Burnham', url: 'https://www.energyvoice.com/renewables-energy-transition/608657/what-to-watch-in-burnhams-10-year-plan-today/', date: '17 Dec' },
    ],
  },
  {
    id: 'coral',
    slug: 'CORAL-FORECAST',
    date: '2026-12-16',
    desk: 'Oceans',
    region: 'Global',
    head: 'Forecast warns of mass coral bleaching through May',
    body: [
      'A report from the Climate Risk Lab and the Barcelona Supercomputing Center uses sea surface temperature forecasts to estimate bleaching risk between December 2026 and May 2027. Carbon Brief reports that it puts 77% of reefs across the Indian Ocean, the Great Barrier Reef and the coral triangle at "severe" risk and links that risk to the ongoing El Niño.',
      'For the Great Barrier Reef it finds nine times more reefs at risk by February 2027 than in a world without climate change. The work has not been published in a journal. Australia\'s Bureau of Meteorology said on 1 December that marine heatwave risk is raised across the reef this summer.',
    ],
    figure: { value: '77%', label: 'of reefs in the study regions at severe bleaching risk, per the forecast' },
    sources: [
      { name: 'Carbon Brief', title: 'Climate change will drive \'catastrophic\' mass coral bleaching over next six months', url: 'https://www.carbonbrief.org/climate-change-will-drive-catastrophic-mass-coral-bleaching-over-next-six-months', date: '16 Dec' },
      { name: 'Bureau of Meteorology', title: 'Providing early warning for marine heatwaves', url: 'https://www.bom.gov.au/news-and-media/providing-early-warning-for-marine-heatwaves', date: '1 Dec' },
    ],
  },
  {
    id: 'gas-ai',
    slug: 'US-GAS/DATACENTRES',
    date: '2026-12-16',
    desk: 'Power',
    region: 'US',
    head: 'Count of US gas plants planned for data centres reaches 130',
    body: [
      'The Environmental Integrity Project now counts at least 130 gas-fired power plants planned specifically to serve US data centres, up from 74 in its April tally. Together they could add up to 191 gigawatts and, run at full capacity, emit 864 million tons of greenhouse gases a year, which AFP coverage compares with all of Germany.',
      'Texas has the most planned plants at 53, ahead of Utah with 13 and Ohio with 12. These are proposals, not plants in service: Axios cites a separate tracker, Occam Edge, which finds 74% of large data centre projects with planned on-site gas are stuck.',
    ],
    figure: { value: '191 GW', label: 'possible capacity of gas plants planned for US data centres' },
    sources: [
      { name: 'Axios', title: 'The AI gas buildout is very large and very speculative', url: 'https://axios.com/2026/12/16/ai-gas-buildout-large-speculative', date: '16 Dec' },
      { name: 'Daily Tribune (AFP)', title: 'Planned 130 new US gas plants could outpollute Germany', url: 'https://tribune.net.ph/2026/12/16/planned-130-new-us-gas-plants-could-outpollute-germany', date: '16 Dec' },
    ],
  },
  {
    id: 'germany',
    slug: 'GERMANY-ENERGY/2026',
    date: '2026-12-16',
    desk: 'Markets',
    region: 'Germany',
    head: 'German energy use falls to its lowest level since 1990',
    body: [
      'Preliminary figures from AGEB, the working group that keeps Germany\'s energy balances, show primary energy use down about 3% in 2026, to 10,403 petajoules. Clean Energy Wire ties the drop to higher oil and gas prices after the Strait of Hormuz was closed, with oil use falling while other fossil fuels held steady or rose.',
      'AGEB estimates energy-related greenhouse gas emissions fell about 3.5%, roughly 21 million tonnes. Börsen-Zeitung reports that the renewable share is expected to rise to 22.4%, from 20.6% in 2025, and that Germany became a net electricity exporter again for the first time since 2022.',
    ],
    figure: { value: '3.5%', label: 'estimated fall in German energy-related emissions in 2026' },
    sources: [
      { name: 'Clean Energy Wire', title: 'Higher oil prices cut Germany\'s 2026 energy emissions 3.5 percent', url: 'https://www.cleanenergywire.org/news/higher-oil-prices-cut-germanys-2026-energy-emissions-35-percent-preliminary-data' },
      { name: 'Börsen-Zeitung', title: 'Deutschlands Energieverbrauch fällt auf Rekordtief', url: 'https://www.boersen-zeitung.de/esg-pro/deutschlands-energieverbrauch-faellt-auf-rekordtief' },
      { name: 'Carbon Pulse', title: 'CP Daily Newsletter: Wednesday December 16, 2026', url: 'https://carbon-pulse.com/582186/', date: '16 Dec' },
    ],
  },
  {
    id: 'eu-cars',
    slug: 'EU-CARS/2035',
    date: '2026-12-15',
    desk: 'Policy',
    region: 'EU',
    head: 'European Parliament votes to loosen the 2035 end date for combustion cars',
    body: [
      'MEPs backed a position that drops the effective 2035 sales restriction on new petrol and diesel cars, by 363 votes to 189 with 102 abstentions. Euronews reports that the Parliament went further than the European Commission\'s own proposal.',
      'Electrive says the text leaves room for combustion engines after 2035 and adds credits for carmakers that use low-carbon European steel. Green MEP Michael Bloss criticised the vote. The Council votes next, and the final law can still change.',
    ],
    figure: { value: '363', label: 'MEPs who voted for the looser car rules, against 189' },
    sources: [
      { name: 'Euronews', title: 'MEPs vote to scrap EU\'s 2035 combustion engine ban', url: 'https://euronews.com/2026/12/15/meps-vote-to-scrap-eus-2035-combustion-engine-ban', date: '15 Dec' },
      { name: 'electrive', title: 'EU Parliament to permit new combustion engine vehicles post-2035', url: 'https://electrive.com/2026/12/15/eu-parliament-to-permit-new-combustion-engine-vehicles-post-2035', date: '15 Dec' },
    ],
  },
  {
    id: 'eu-solar',
    slug: 'EU-SOLAR/OUTLOOK',
    date: '2026-12-15',
    desk: 'Power',
    region: 'EU',
    head: 'EU solar sets a record in 2026, then shrinks next year',
    body: [
      'SolarPower Europe\'s market outlook expects the EU to install 69.2 GW of solar in 2026, about 0.1% above the 2025 record, taking the total to around 480 GW. It expects solar to supply a record 15.4% of EU electricity this year, up from 13.8% in 2025.',
      'The association expects installations to fall in 2027 and then level off. Its medium scenario reaches 716 GW by the end of 2030, short of the EU\'s 750 GW target.',
    ],
    figure: { value: '15.4%', label: 'expected solar share of EU electricity in 2026' },
    sources: [
      { name: 'pv magazine', title: 'EU\'s solar market to contract in 2027', url: 'https://www.pv-magazine.com/2026/12/15/eus-solar-market-to-contract-in-2027/', date: '15 Dec' },
      { name: 'SolarQuarter', title: 'EU solar capacity set to reach 480 GW in 2026 as market growth slows despite record generation', url: 'https://solarquarter.com/2026/12/16/eu-solar-capacity-set-to-reach-480-gw-in-2026-as-market-growth-slows-despite-record-generation/', date: '16 Dec' },
    ],
  },
  {
    id: 'wa-superfund',
    slug: 'US-WASHINGTON/SUPERFUND',
    date: '2026-12-14',
    desk: 'Policy',
    region: 'US',
    head: 'Washington State drafts a bill to charge oil companies for past emissions',
    body: [
      'Campaigners and state Representative Shaun Scott are drafting a climate superfund bill for Washington\'s 2027 legislative session. DeSmog reports that it is closely modelled on Vermont\'s Climate Superfund Act.',
      'As described so far, it would apply to fossil fuel companies responsible for more than 1 billion metric tons of emissions that have a business tie to the state. Backers describe it as a fee for past damage, separate from the state\'s cap-and-invest system. Scott has said he is concerned about the cost of the legal fight with oil companies that would likely follow.',
    ],
    sources: [
      { name: 'DeSmog', title: 'Washington State Latest to Seek \'Polluter Pays\' Bill for Climate Harms', url: 'https://www.desmog.com/2026/12/14/washington-state-climate-superfund-bills-lawsuits-suncor/', date: '14 Dec' },
      { name: 'Carbon Pulse', title: 'CP Daily Newsletter: Wednesday December 16, 2026', url: 'https://carbon-pulse.com/582186/', date: '16 Dec' },
    ],
  },
]
