export type Example = { name: string; pattern: string; flags: string; text: string; replace: string; yes: string; no: string }

export const EXAMPLES: Example[] = [
  {
    name: 'ISO dates with named groups',
    pattern: '(?<year>\\d{4})-(?<month>0[1-9]|1[0-2])-(?<day>0[1-9]|[12]\\d|3[01])',
    flags: 'g',
    text: 'Invoice 2041 issued 2026-12-14, due 2027-01-13.\nShipped 2026-12-02. Bad date: 2026-13-40.\nReference: 1999-12-31 and 2000-01-01.',
    replace: '$<day>/$<month>/$<year>',
    yes: '2026-12-14\nborn 1984-02-29',
    no: '2026-13-01\n26-12-14\n2026/12/14',
  },
  {
    name: 'Repeated words',
    pattern: '\\b(\\w+)\\s+\\1\\b',
    flags: 'gi',
    text: 'Paris in the the spring.\nThis is is a test of the bench.\nThat that is, is.',
    replace: '$1',
    yes: 'the the\nIt it rains',
    no: 'the then\nthe, the',
  },
  {
    name: 'Log lines by level',
    pattern: '^(?<level>ERROR|WARN)\\s+\\[(?<service>[\\w-]+)\\]\\s+(?<message>.*)$',
    flags: 'gm',
    text: 'INFO  [api] started on port 8080\nWARN  [db-pool] 9 of 10 connections in use\nERROR [api] timeout after 30000 ms\nDEBUG [cache] hit ratio 0.93\nERROR [auth-svc] token expired',
    replace: '$<service>: $<message>',
    yes: 'ERROR [api] down\nWARN [x] slow',
    no: 'INFO [api] up\nERROR api down',
  },
  {
    name: 'Prices after a dollar sign (lookbehind)',
    pattern: '(?<=\\$)\\d+(?:\\.\\d{2})?',
    flags: 'g',
    text: 'Coffee $3.50, bagel $2, total $5.50.\n12 items at 4.99 each, shipping $0.99.',
    replace: '[$&]',
    yes: 'cost $12\n$0.99',
    no: '12.00\nUSD 5',
  },
  {
    name: 'Hex colours',
    pattern: '#(?:[0-9a-f]{3}){1,2}\\b',
    flags: 'gi',
    text: 'body { color: #161616; background: #ECE8DF; }\na { color: #c24; border-color: #12345; }',
    replace: '<$&>',
    yes: '#fff\n#1b2a4a',
    no: '#ffff\n#12g',
  },
  {
    name: 'Lazy versus greedy',
    pattern: '<(.+?)>',
    flags: 'g',
    text: '<p>Short <em>and</em> sweet.</p>',
    replace: '[$1]',
    yes: '<a>\n<br/>',
    no: '<>\nplain',
  },
  {
    name: 'Catastrophic backtracking (stops)',
    pattern: '^(a+)+$',
    flags: '',
    text: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab',
    replace: '',
    yes: 'aaaa',
    no: 'aab',
  },
]

export const FLAGS = [
  { c: 'g', name: 'global', long: 'g: find every match, not only the first.' },
  { c: 'i', name: 'ignore case', long: 'i: letters match in either case.' },
  { c: 'm', name: 'multiline', long: 'm: ^ and $ match at the start and end of each line.' },
  { c: 's', name: 'dot all', long: 's: the dot also matches newlines.' },
  { c: 'u', name: 'unicode', long: 'u: read the pattern as Unicode code points and allow \\p{...}.' },
  { c: 'y', name: 'sticky', long: 'y: each match must start exactly where the last one ended.' },
]

export type CheatSection = { title: string; replace?: boolean; items: [string, string][] }

export const CHEATS: CheatSection[] = [
  {
    title: 'Characters',
    items: [
      ['.', 'any character but newline'],
      ['\\d', 'digit 0-9'],
      ['\\w', 'letter, digit or _'],
      ['\\s', 'whitespace'],
      ['\\S', 'not whitespace (also \\D, \\W)'],
      ['\\t', 'tab'],
      ['\\n', 'newline'],
      ['\\u00e9', 'code unit by hex'],
      ['\\p{L}', 'any letter (u flag)'],
    ],
  },
  {
    title: 'Classes',
    items: [
      ['[abc]', 'one of a, b or c'],
      ['[^abc]', 'anything but a, b, c'],
      ['[a-z]', 'a range'],
      ['[\\s\\S]', 'any character at all'],
    ],
  },
  {
    title: 'Anchors',
    items: [
      ['^', 'start (of line with m)'],
      ['$', 'end (of line with m)'],
      ['\\b', 'word boundary'],
      ['\\B', 'not a word boundary'],
    ],
  },
  {
    title: 'Quantifiers',
    items: [
      ['*', '0 or more'],
      ['+', '1 or more'],
      ['?', '0 or 1'],
      ['{3}', 'exactly 3'],
      ['{2,}', '2 or more'],
      ['{2,5}', '2 to 5'],
      ['*?', 'lazy: as few as possible'],
    ],
  },
  {
    title: 'Groups',
    items: [
      ['(...)', 'capture group'],
      ['(?:...)', 'group, no capture'],
      ['(?<name>...)', 'named group'],
      ['\\1', 'text of group 1 again'],
      ['\\k<name>', 'text of a named group'],
      ['a|b', 'a or b'],
    ],
  },
  {
    title: 'Lookaround',
    items: [
      ['(?=...)', 'followed by'],
      ['(?!...)', 'not followed by'],
      ['(?<=...)', 'preceded by'],
      ['(?<!...)', 'not preceded by'],
    ],
  },
  {
    title: 'Replacement',
    replace: true,
    items: [
      ['$&', 'the whole match'],
      ['$1', 'group 1'],
      ['$<name>', 'a named group'],
      ['$`', 'text before the match'],
      ["$'", 'text after the match'],
      ['$$', 'a dollar sign'],
    ],
  },
]
