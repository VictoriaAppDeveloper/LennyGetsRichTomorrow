import type { CharId, Character, Frame, IdeaOption } from './story.types'

/** All of the comic's text lives here; another language means a copy of this file as `story.<lang>.ts`. */

export const characters: Record<CharId, Character> = {
  lyokha: { name: 'Lenny', hair: '#9CCFA8' },
  gosha: { name: 'Gus', hair: '#FFB400' },
  dima: { name: 'Dan', hair: '#3E8F7E' },
  sanya: { name: 'Sam', hair: '#A9622F' },
}

export const ui = {
  kicker: 'An interactive manga',
  title: 'Lenny Gets Rich Tomorrow',
  subtitle: '7 panels · 3 minutes · $0',
  restart: 'Start over',
  frameOf: (n: number, total: number) => `Panel ${n} of ${total}`,
  hint: 'Scroll down',
  loading: 'Printing the pages…',
  pending: 'Printing…',
  noWebgl: 'WebGL is unavailable — read it without the animation.',
  currency: 'USD',
  diveClose: 'Close',
  prev: 'Previous panel',
  next: 'Next panel',
  diveHint: 'Tap to take a closer look',
  tilt: 'Tilt',
  tiltWait: 'Tilt: no signal',
  motionOn: 'Turn motion on',
  tiltLabel: 'Turn on tilt parallax',
}

export const frames: Frame[] = [
  {
    id: 'cover',
    mobile: { focus: 0.55, crop: 0.5, top: 0.34 },
    title: ui.title,
    tint: 'ink',
    actors: [{ id: 'lyokha', mood: 'sleepy', from: 0.5, to: 0.4 }],
  },
  {
    id: 'alarm',
    mobile: { focus: 0.58, crop: 0.5 },
    time: '07:00',
    title: 'Wake-Up',
    tint: 'sky',
    sfx: 'BRRRING!',
    inset: { who: 'lyokha', mood: 'sleepy' },
    caption: 'The alarm is ringing for the eleventh time.',
    hotspots: [{ obj: 'obj_alarm', dive: 'dive_alarm', label: 'Alarm clock', cta: 'Check the time', face: '07:00', caption: 'Ring number eleven. The "five more minutes" button is worn to a nub.' }],
    actors: [{ id: 'lyokha', mood: 'sleepy', from: 1.2, to: 0.3 }],
    lines: [
      { who: 'lyokha', text: 'Work? No. I\'ll just lie here and think about passive income.' },
      { who: 'lyokha', tone: 'think', text: 'Money drips in while I sleep… not that I ever actually sleep.' },
    ],
  },
  {
    id: 'idea',
    mobile: { focus: 0.63, crop: 0.66 },
    time: '09:30',
    title: 'Balance',
    tint: 'yellow',
    sfx: '!!!',
    inset: { who: 'lyokha', mood: 'panic' },
    caption: 'Balance: $12. Time to find a job.',
    hotspots: [{ obj: 'obj_phone', dive: 'dive_phone', label: 'Phone', cta: 'Peek at the ideas', widget: 'idea', caption: 'Balance: $12. The banking app asks you not to take it personally.' }],
    widget: 'idea',
    actors: [{ id: 'lyokha', mood: 'panic', from: -1.3, to: -0.5 }],
    lines: [
      { who: 'lyokha', tone: 'think', text: 'Twelve dollars. Time to find a job…' },
      { who: 'lyokha', tone: 'think', text: 'Although… my ideas would earn way more. If I really pushed.' },
      { who: 'lyokha', tone: 'shout', text: 'But pushing is not my thing. IDEA! A startup! Right now!' },
    ],
  },
  {
    id: 'friends',
    mobile: { focus: 0.5, crop: 0.62 },
    time: '12:00',
    title: 'Friends',
    tint: 'mint',
    pov: true,
    caption: 'Lenny pitches his idea to the gang. We see it through his eyes.',
    inset: { who: 'dima', mood: 'stern' },
    actors: [
      { id: 'gosha', mood: 'grin', from: -1.4, to: -0.7 },
      { id: 'dima', mood: 'stern', from: 1.4, to: 0 },
      { id: 'sanya', mood: 'chill', from: 1.5, to: 0.7 },
    ],
    lines: [
      { who: 'gosha', text: 'Len, I\'m in! I\'ll do anything! What are we building?' },
      { who: 'dima', text: 'Len, get a job. Save up for the launch, then launch.' },
      { who: 'sanya', text: 'I just came by to hang out. Any tea?' },
    ],
  },
  {
    id: 'strategy',
    mobile: { focus: 0.5, crop: 0.62 },
    time: '15:00',
    title: 'Strategy',
    tint: 'sky',
    inset: { who: 'lyokha', mood: 'dreamy' },
    caption: 'Gus believes. Dan sent a single "uh-huh".',
    hotspots: [{ obj: 'obj_napkin', dive: 'dive_napkin', label: 'Napkin', cta: 'Read the plan', widget: 'strategy', caption: 'A business plan on a napkin. The official seal is a coffee ring.' }],
    widget: 'strategy',
    actors: [
      { id: 'gosha', mood: 'grin', from: -1.4, to: -0.7 },
      { id: 'lyokha', mood: 'dreamy', from: 1.3, to: -0.15 },
    ],
    lines: [
      { who: 'gosha', text: 'Great! So what\'s the marketing strategy?' },
      { who: 'lyokha', text: 'Well… viral. It will all go viral.' },
    ],
  },
  {
    id: 'crypto',
    mobile: { focus: 0.33, crop: 0.5 },
    time: '04:47',
    title: 'The Exchange',
    tint: 'ink',
    night: true,
    inset: { who: 'lyokha', mood: 'sleepy' },
    caption: 'Night. The one place Lenny is willing to work hard.',
    hotspots: [{ obj: 'obj_monitor', dive: 'dive_monitor', label: 'Monitor', cta: 'Tap to gamble', emphasis: true, widget: 'crypto', caption: 'The charts are going up. Just not those charts, and not that way.' }],
    widget: 'crypto',
    actors: [
      { id: 'lyokha', mood: 'sleepy', from: -1.3, to: 0.3 },
    ],
    lines: [
      { who: 'lyokha', tone: 'think', text: 'A startup takes forever. Here I can win it all back overnight. This isn\'t gambling. It\'s analysis.' },
      { who: 'sanya', text: 'Len, did you even sleep? I\'ve been texting you for an hour.' },
      { who: 'lyokha', text: 'Definitely. Somewhere.' },
    ],
  },
  {
    id: 'finale',
    mobile: { focus: 0.5, crop: 0.62 },
    time: '07:00',
    title: 'A New Day',
    tint: 'yellow',
    sfx: 'BRRRING!',
    sfxAt: { x: 36, y: 18 },
    sfxAtPortrait: { x: 66, y: 38 },
    inset: { who: 'lyokha', mood: 'grin' },
    caption: 'Win or lose, Lenny goes to borrow. Full circle.',
    actors: [
      { id: 'gosha', mood: 'smirk', from: -1.4, to: -0.7, variantWhenBorrowed: 'broke' },
      { id: 'lyokha', mood: 'grin', from: 1.4, to: 0 },
      { id: 'dima', mood: 'stern', from: 1.6, to: 0.7 },
    ],
    lines: [
      { who: 'lyokha', text: 'Guys, here\'s the thing… lend me some till Monday.' },
      { who: 'gosha', text: 'Again?! How much?' },
      { who: 'lyokha', tone: 'shout', text: 'It\'s an investment in my next idea: an app that wakes people up for work!' },
      { who: 'dima', text: '…' },
    ],
    linesBorrowed: [
      { who: 'lyokha', text: 'Gus, thanks for the loan. I was about to win it all back… okay, not yet.' },
      { who: 'gosha', text: 'I gave you everything. Even my jacket. Even my sneakers.' },
      { who: 'lyokha', tone: 'shout', text: 'On the bright side, I have a new idea: an app that wakes people up for work!' },
      { who: 'dima', text: '…' },
    ],
    linesByResult: {
      win: [
        { who: 'lyokha', text: 'I won! But to turn it into a million I need a little more. Lend me some.' },
        { who: 'gosha', text: 'You won — and you\'re borrowing?!' },
        { who: 'lyokha', tone: 'shout', text: 'It\'s not debt, it\'s leverage! Then an app that wakes people up for work!' },
        { who: 'dima', text: '…' },
      ],
      lose: [
        { who: 'lyokha', text: 'Guys, I lost a little. But I have a new idea! Lend me some.' },
        { who: 'gosha', text: 'Well. A disaster. As usual. How much?' },
        { who: 'lyokha', tone: 'shout', text: 'An app that wakes people up for work!' },
        { who: 'dima', text: '…' },
      ],
    },
  },
]

export const ideas: IdeaOption[] = [
  {
    id: 'slipper',
    title: 'Neuro-Slipper',
    pitch: 'AI picks slippers to match your mood',
    reaction: [{ who: 'lyokha', text: 'Genius. I\'ll tell the gang at lunch.' }],
    verdict: 'Forgotten after 2 hours',
  },
  {
    id: 'socks',
    title: 'Crypto Socks',
    pitch: 'Tokenize the left sock. Stake the right one',
    reaction: [{ who: 'lyokha', text: 'The left one is already up. Probably.' }],
    verdict: 'Forgotten after 40 minutes (the exchange opened)',
  },
  {
    id: 'grey',
    title: 'The, uh… Gray Scheme',
    pitch: 'Nobody will notice. Probably',
    reaction: [{ who: 'lyokha', tone: 'think', text: 'No. Even I don\'t like this one.' }],
    verdict: 'Withdrawn. Lenny isn\'t evil, just tired',
  },
]

export const strategySteps = ['Virality', 'A billionaire retweets', '???', 'IPO']
export const strategyUi = { reveal: 'Reveal the strategy', done: 'Strategy complete (no)' }

export const cryptoUi = {
  title: 'The Exchange',
  balance: 'Balance',
  action: 'Place a bet',
  refill: 'Borrow from Gus',
  hint: 'Tap — maybe it works',
  win: ['It worked!', 'The analysis paid off!', 'I\'m a genius!'],
  lose: ['The market just didn\'t get it.', 'It\'s a correction.', 'Working as intended.'],
  broke: 'Balance $0. A new startup idea is loading…',
}
