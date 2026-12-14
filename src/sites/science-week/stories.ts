// Science stories reported 7 to 11 December 2026, compiled on 14 December 2026.
// Every fact below comes from the linked sources. Headlines are our own summaries,
// not quotes of the outlets' headlines.

export type Desk = 'Space' | 'Climate' | 'Medicine' | 'Physics' | 'Archaeology' | 'Mind'

export type Source = { outlet: string; url: string }

export type Story = {
  id: string
  desk: Desk
  date: string // ISO date the news was announced or first reported
  headline: string
  summary: string[]
  caveat?: string
  journal?: string
  sources: Source[]
}

export const COMPILED = '2026-12-14'
export const WEEK_START = '2026-12-07'

export const STORIES: Story[] = [
  {
    id: 'roman',
    desk: 'Space',
    date: '2026-12-07',
    headline: 'NASA shows the first pictures from the Roman Space Telescope',
    summary: [
      'NASA released seven early images from the Nancy Grace Roman Space Telescope on Monday 7 December. One is a wide view of Fornax A (the galaxy NGC 1316) and its spiral neighbour NGC 1317, about 60 million light-years away.',
      'The picture combines more than 100 exposures taken in about nine hours of telescope time. It shows star streams and shells left by mergers, and a dwarf galaxy pulled out into a long loop.',
      'Roman is still being commissioned. NASA expects full science operations to start by 1 January 2027.',
    ],
    sources: [
      { outlet: 'NASA Science', url: 'https://science.nasa.gov/missions/roman-space-telescope/in-single-new-image-nasas-roman-captures-galaxy-in-flux/' },
      { outlet: 'Universe Today', url: 'https://www.universetoday.com/articles/the-romans-detailed-view-of-a-changing-galaxy' },
    ],
  },
  {
    id: 'arctic',
    desk: 'Climate',
    date: '2026-12-08',
    headline: 'The Arctic Report Card comes out without NOAA',
    summary: [
      'The 21st Arctic Report Card was released on 8 December at the AGU annual meeting in San Francisco. NOAA no longer funds it, so AGU took over, with 97 scientists from 12 countries contributing.',
      '2026 was the Arctic\'s sixth-warmest year on record, and the winter maximum of sea ice was the lowest since satellite records began in 1979. Waters in the Bering Strait region are now acidic enough to be classed as corrosive.',
      'The picture was uneven: winter was very mild in the eastern Asian Arctic, while parts of Alaska and the North American Arctic had their coldest winter in 50 years.',
    ],
    sources: [
      { outlet: 'Eos (AGU)', url: 'https://eos.org/articles/the-2026-arctic-report-card-shows-regional-contrasts-and-grim-milestones' },
      { outlet: 'NPR via GPB', url: 'https://www.gpb.org/news/2026/12/08/trump-cut-funding-for-arctic-climate-report-scientists-produced-it-anyway' },
      { outlet: 'Alaska Beacon', url: 'https://alaskabeacon.com/2026/12/09/newly-released-arctic-report-card-details-continued-effects-of-climate-change/' },
    ],
  },
  {
    id: 'hh70',
    desk: 'Physics',
    date: '2026-12-08',
    headline: 'A private Chinese tokamak holds plasma for over three hours',
    summary: [
      'Energy Singularity, a fusion company in Shanghai, said on 8 December that its HH70 tokamak kept a plasma going for 11,339 seconds, about 3 hours 9 minutes, in its 10,534th experiment.',
      'The company calls it the first time a device built by a commercial firm has reached steady operation on the 10,000-second scale. The roughly 10 million degree figure is the electron temperature, far below what a power plant would need, and the run says nothing about net energy.',
    ],
    caveat: 'This is the company\'s own claim. No peer-reviewed paper had appeared, and some reporters point out that Japan\'s TRIAM-1M held plasma for longer in the early 2000s.',
    sources: [
      { outlet: 'Gizmodo', url: 'https://gizmodo.com/it-took-10534-tries-but-a-chinese-fusion-reactor-just-kept-plasma-stable-for-3-hours-2000851001' },
      { outlet: 'Interesting Engineering', url: 'https://interestingengineering.com/energy/chinese-fusion-reactor-claims-plasma-record' },
    ],
  },
  {
    id: 'ochre',
    desk: 'Archaeology',
    date: '2026-12-10',
    headline: 'Neanderthals rubbed red ochre into hides with horse-rib tools',
    summary: [
      'A team led by Sabine Gaudzinski-Windheuser of the University of Mainz found ochre on three smoothing tools made from horse ribs, dug up at Salzgitter-Lebenstedt in Germany in the 1950s and dated to about 51,000 years ago.',
      'Wear on the tools fits rubbing soft hides, and scans suggest the mineral was worked into the bone through use. Reindeer dominate the animal remains at the site, so the authors suggest the autumn hunt was also about pelts.',
      'The study shows a practical use for ochre. It cannot say whether the colour also meant something to the people using it.',
    ],
    journal: 'Science Advances',
    sources: [
      { outlet: 'Archaeology magazine', url: 'https://archaeology.org/news/2026/12/10/neanderthals-processed-hides-with-red-ocher/' },
      { outlet: 'Sci.News', url: 'https://www.sci.news/archaeology/neanderthal-red-ochre-15252.html' },
    ],
  },
  {
    id: 'skin',
    desk: 'Medicine',
    date: '2026-12-10',
    headline: 'A skin atlas finds where eczema and psoriasis may hide between flares',
    summary: [
      'Researchers at the Wellcome Sanger Institute and the Cambridge Stem Cell Institute mapped close to 3.7 million cells from more than 100 skin sections, and sorted the skin into 26 distinct micro-environments.',
      'Six of these were linked to eczema or psoriasis, and two had not been seen before. Immune cells appear to shelter around tiny oil and sweat glands, which may explain why flares come back in the same spots after treatment stops.',
      'The atlas is open for other researchers to use.',
    ],
    journal: 'Nature Medicine',
    sources: [
      { outlet: 'EurekAlert', url: 'https://www.eurekalert.org/news-releases/1155010' },
      { outlet: 'News-Medical', url: 'https://www.news-medical.net/news/20261210/Scientists-discover-hidden-skin-structures-causing-recurring-eczema-flare-ups.aspx' },
    ],
  },
  {
    id: 'ecdna',
    desk: 'Medicine',
    date: '2026-12-10',
    headline: 'Tumour cells settle on a best number of extra cancer-gene copies',
    summary: [
      'Some cancers carry their growth genes on small circles of DNA outside the chromosomes, called ecDNA. A Stanford-led study found that cells hold these copies near an optimal number: more copies drive growth, but too many cause DNA damage and stress.',
      'In lab-grown colorectal cancer cells, those with a middling number of MYC copies on ecDNA divided faster than cells with fewer or more. Paul Mischel and Howard Chang are the senior authors.',
    ],
    journal: 'Nature Genetics',
    sources: [
      { outlet: 'Stanford Medicine via EurekAlert', url: 'https://www.eurekalert.org/news-releases/1155051' },
    ],
  },
  {
    id: 'attention',
    desk: 'Mind',
    date: '2026-12-10',
    headline: 'Attention flickers about five times a second, strongest along six directions',
    summary: [
      'Twenty adults each did 3,000 trials of a spatial attention task at Bonn University Hospital. Their attention rose and fell at an average of 4.6 cycles a second, and responses were slower between the peaks.',
      'The rhythm was strongest along directions 60 degrees apart, like the corners of a hexagon, with the orientation differing between people. The authors note the likeness to grid cells used in navigation, but say brain recordings are needed to test that link.',
    ],
    journal: 'The Journal of Neuroscience',
    sources: [
      { outlet: 'Universitätsklinikum Bonn via EurekAlert', url: 'https://www.eurekalert.org/news-releases/1154825' },
      { outlet: 'ScienceAlert', url: 'https://www.sciencealert.com/your-attention-flickers-5-times-per-second-in-a-weird-hexagon-pattern-study-finds' },
    ],
  },
  {
    id: 'shelves',
    desk: 'Climate',
    date: '2026-12-11',
    headline: 'Antarctica\'s two largest ice shelves have warming thresholds of about 4 and 5.5 degrees',
    summary: [
      'A modelling study estimates that warm ocean water would start melting the cavity under the Ross Ice Shelf at about 4.1 degrees C of global warming, and under the Filchner-Ronne at about 5.5 degrees, each with roughly 1.3 degrees of uncertainty.',
      'Ice shelves hold back the glaciers behind them, so thinning shelves let land ice flow faster into the sea. The study does not say when those warming levels might be reached; that depends on future emissions.',
    ],
    journal: 'Nature Climate Change',
    sources: [
      { outlet: 'Phys.org', url: 'https://phys.org/news/2026-12-reveal-antarctica-largest-ice-shelves.html' },
      { outlet: 'Nature World News', url: 'https://www.natureworldnews.com/articles/74388/20261211/holding-warming-below-about-4c-could-spare-antarcticas-two-largest-ice-shelves-study-finds.htm' },
    ],
  },
]
