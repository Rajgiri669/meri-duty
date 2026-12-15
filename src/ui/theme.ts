// Meri Duty ka look: "Obsidian aur Champagne". Kaala kaanch jaisa gehra oopar ka hissa, uspar
// champagne (halka sona) ki ek patli lakeer, aur neeche porcelain jaisa halka saaf page.
//
// Chaar niyam:
//  - Gehrai chamak se banti hai, mote kinaron se nahi: halki chhaya, 1px roshni ki lakeer, kaanch.
//  - Champagne sirf do kaam ke liye: jahan ungli rakhni hai, aur jahan paisa likha hai.
//  - Rang ka matlab fix hai: hara = aaye / mila, laal = nahi aaye / kata.
//  - Page bilkul saaf safed nahi: uspar bareek bunayi (grain) hai, isliye aankh nahi chubhti.

export const C = {
  /** Text: kaali syahi, halki si neeli. */
  ink: '#101320',
  /** Obsidian: upar ka hissa aur neeche ka tab bar. */
  kadak: '#161A28',
  kadakDeep: '#0A0C14',
  kadakLift: '#2A3047',
  kadakLine: '#333A52',
  /** Champagne: app ka main button. */
  chai: '#D9AC62',
  chaiDark: '#A87B32',
  chaiBg: '#F7EEDF',
  /** Page, aur uspar rakhe card. */
  milk: '#F0F1F6',
  card: '#FFFFFF',
  white: '#FFFFFF',
  line: '#E6E8F0',
  muted: '#646B80',
  faint: '#9DA4B8',
  /** Gehre hisse par likha text. */
  cream: '#F4F5FA',
  creamMuted: '#A7AEC4',
  /** Champagne ki chamakti shakl: dhyan kheenchne wali cheezon ke liye. */
  kesar: '#D7A95C',
  gold: '#EBCB92',
  goldDeep: '#8A6420',
  good: '#0F7E62',
  goodBg: '#DFF3EC',
  warn: '#8A6420',
  warnBg: '#F8EDD8',
  bad: '#C0392E',
  badBg: '#FBE4E1',
  mutedBg: '#EDEFF5',
  shadow: '#0A0C14',
};

/**
 * Mukta carries both Latin and Devanagari, so Hinglish and Hindi sit on the same lines.
 * Each weight is its own font file; pick one of these and never add fontWeight on top.
 */
export const F = {
  reg: 'Mukta_400Regular',
  med: 'Mukta_500Medium',
  semi: 'Mukta_600SemiBold',
  bold: 'Mukta_700Bold',
  /** Yatra One: the name, screen titles and the words on the dial. */
  brand: 'YatraOne_400Regular',
};

/**
 * Kinare: ek patli lakeer jo cheez ko page se alag karti hai. Mote bevel nahi - sirf itna ki
 * roshni upar se padti dikhe.
 */
export const E = {
  primary: '#9E7129',
  good: '#0A5C47',
  bad: '#8E241B',
  gold: '#9E7129',
  soft: '#EADCC2',
  outline: '#DCE0EA',
  outlineDeep: '#C7CCDA',
  line: '#E6E8F0',
};

/**
 * Surfaces lit from above, written the way CSS writes a gradient (React Native paints these
 * itself). Always give the same view a plain backgroundColor too: it is what shows if a phone
 * cannot paint the gradient.
 */
export const G = {
  /** The obsidian stage: the header band and the screens that open the app. */
  stage: 'linear-gradient(170deg, #0B0D15 0%, #161A28 48%, #242A3E 100%)',
  band: 'linear-gradient(175deg, #0D1018 0%, #1C2132 100%)',
  bar: 'linear-gradient(180deg, #232839 0%, #0E1119 100%)',
  page: 'linear-gradient(180deg, #FAFBFD 0%, #EEF0F6 100%)',
  card: 'linear-gradient(180deg, #FFFFFF 0%, #F7F8FC 100%)',
  well: 'linear-gradient(180deg, #EDEFF6 0%, #F7F8FC 100%)',
  /** Champagne: ungli rakhne ki jagah. */
  gold: 'linear-gradient(135deg, #F6E3BC 0%, #E0BC80 45%, #C79A4E 100%)',
  chai: 'linear-gradient(135deg, #F0D7A8 0%, #CFA054 100%)',
  good: 'linear-gradient(180deg, #19A381 0%, #0B6A52 100%)',
  bad: 'linear-gradient(180deg, #DE5A4D 0%, #AF2A1F 100%)',
  soft: 'linear-gradient(180deg, #FDF6E9 0%, #F5E6CA 100%)',
  white: 'linear-gradient(180deg, #FFFFFF 0%, #F4F6FB 100%)',
  kadak: 'linear-gradient(180deg, #232839 0%, #10131D 100%)',
  /** Kaanch: gehre hisse par rakha halka parda. */
  glass: 'linear-gradient(180deg, rgba(255,255,255,0.11) 0%, rgba(255,255,255,0.04) 100%)',
};

/** Shadows, as CSS writes them. Phones older than Android 9 simply draw none. */
export const SH = {
  /** A card resting on the page. */
  card: '0px 12px 28px rgba(16,19,32,0.07), 0px 2px 6px rgba(16,19,32,0.05)',
  /** Something held a little above the page: the tray of numbers, the thumb of a switch. */
  raised: '0px 14px 30px rgba(16,19,32,0.14), 0px 3px 8px rgba(16,19,32,0.08)',
  small: '0px 3px 8px rgba(16,19,32,0.10)',
  /** Something floating over everything else: the tab bar, a sheet. */
  float: '0px 20px 44px rgba(6,8,16,0.42), 0px 6px 14px rgba(6,8,16,0.24)',
  band: '0px 12px 28px rgba(8,10,18,0.30)',
  /** Champagne ki narm roshni. */
  glowGold: '0px 0px 34px rgba(224,188,128,0.42)',
  /** Button par champagne ki apni chhaya. */
  press: '0px 10px 24px rgba(166,122,52,0.32)',
};

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'muted' | 'kesar';

export const TONE: Record<Tone, { fg: string; bg: string; edge: string }> = {
  good: { fg: C.good, bg: C.goodBg, edge: '#5FBCA0' },
  warn: { fg: C.warn, bg: C.warnBg, edge: '#D9B46A' },
  bad: { fg: C.bad, bg: C.badBg, edge: '#D98279' },
  info: { fg: '#2C3450', bg: '#E8EBF4', edge: '#9AA3BC' },
  muted: { fg: C.muted, bg: C.mutedBg, edge: '#BFC5D4' },
  kesar: { fg: C.goldDeep, bg: '#F7EBD5', edge: '#D9B46A' },
};
