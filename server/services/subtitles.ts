import fs from 'fs';
import path from 'path';
import { DeepgramWord } from './deepgram';

export type SubtitleStylePreset =
  | 'hormozi'
  | 'beast'
  | 'tiktok_bounce'
  | 'retro_fire'
  | 'neon_glow'
  | 'lime'
  | 'cyan'
  | 'minimal';

export interface SubtitleOptions {
  style?: SubtitleStylePreset;
  aspectRatio: '16:9' | '9:16';
  uppercase?: boolean;
  wordsPerPhrase?: number;
  timeOffset?: number;
}

// ASS Colors are stored in &HAABBGGRR format (Alpha-Blue-Green-Red)
const STYLE_PALETTES: Record<
  SubtitleStylePreset,
  {
    fontName: string;
    fontSize: { '9:16': number; '16:9': number };
    primaryColor: string;
    activeWordColor: string;
    outlineColor: string;
    outlineWidth: number;
    shadowWidth: number;
  }
> = {
  hormozi: {
    fontName: 'Arial',
    fontSize: { '9:16': 66, '16:9': 52 },
    primaryColor: '&H00FFFFFF&', // White
    activeWordColor: '&H0000FFFF&', // Vibrant Yellow/Gold in BGR (00 FF FF 00)
    outlineColor: '&H00000000&', // Deep Black
    outlineWidth: 5,
    shadowWidth: 3,
  },
  beast: {
    fontName: 'Arial',
    fontSize: { '9:16': 72, '16:9': 56 },
    primaryColor: '&H00FFFFFF&', // Pure White
    activeWordColor: '&H0000E5FF&', // Glowing Gold/Yellow (BGR)
    outlineColor: '&H00000000&', // Thick Bold Black
    outlineWidth: 7,
    shadowWidth: 4,
  },
  tiktok_bounce: {
    fontName: 'Arial',
    fontSize: { '9:16': 68, '16:9': 54 },
    primaryColor: '&H00FFFFFF&', // White
    activeWordColor: '&H00CC00FF&', // Neon Hot Pink (BGR: CC=B, 00=G, FF=R)
    outlineColor: '&H00200020&', // Deep Wine Dark
    outlineWidth: 5,
    shadowWidth: 3,
  },
  retro_fire: {
    fontName: 'Arial',
    fontSize: { '9:16': 68, '16:9': 54 },
    primaryColor: '&H00F0FFFF&', // Ivory Cream
    activeWordColor: '&H000066FF&', // Flame Orange-Red (BGR: 00=B, 66=G, FF=R)
    outlineColor: '&H00080808&', // Charcoal
    outlineWidth: 6,
    shadowWidth: 4,
  },
  neon_glow: {
    fontName: 'Arial',
    fontSize: { '9:16': 66, '16:9': 52 },
    primaryColor: '&H00FFFFFF&', // White
    activeWordColor: '&H00FFFF00&', // Electric Cyan
    outlineColor: '&H00501000&', // Dark Blue Glow
    outlineWidth: 5,
    shadowWidth: 4,
  },
  lime: {
    fontName: 'Arial',
    fontSize: { '9:16': 66, '16:9': 52 },
    primaryColor: '&H00FFFFFF&',
    activeWordColor: '&H0055FF00&', // Neon Green in BGR
    outlineColor: '&H00000000&',
    outlineWidth: 5,
    shadowWidth: 3,
  },
  cyan: {
    fontName: 'Arial',
    fontSize: { '9:16': 66, '16:9': 52 },
    primaryColor: '&H00FFFFFF&',
    activeWordColor: '&H00FFFF00&', // Electric Cyan in BGR
    outlineColor: '&H00000000&',
    outlineWidth: 5,
    shadowWidth: 3,
  },
  minimal: {
    fontName: 'Arial',
    fontSize: { '9:16': 58, '16:9': 44 },
    primaryColor: '&H00FFFFFF&',
    activeWordColor: '&H00EEEEEE&',
    outlineColor: '&H00111111&',
    outlineWidth: 4,
    shadowWidth: 2,
  },
};

export function generateAssSubtitles(
  allWords: DeepgramWord[],
  clipStart: number,
  clipEnd: number,
  outputPath: string,
  options: SubtitleOptions = { style: 'hormozi', aspectRatio: '9:16', uppercase: true, wordsPerPhrase: 3 }
): string {
  const styleKey = options.style || 'hormozi';
  const palette = STYLE_PALETTES[styleKey] || STYLE_PALETTES.hormozi;
  const isVertical = options.aspectRatio === '9:16';
  const playResX = isVertical ? 1080 : 1920;
  const playResY = isVertical ? 1920 : 1080;
  const fontSize = palette.fontSize[options.aspectRatio];
  // Safe zone margins to avoid TikTok/Shorts UI buttons on bottom and sides
  const marginV = isVertical ? 460 : 120;
  const marginSide = isVertical ? 80 : 140;

  // Filter words that fall inside clip start and end
  const offset = Math.max(0, options.timeOffset || 0);
  const filteredWords = allWords
    .filter((w) => w.end >= clipStart && w.start <= clipEnd)
    .map((w) => ({
      word: options.uppercase !== false ? (w.punctuated_word || w.word).toUpperCase() : (w.punctuated_word || w.word),
      start: Math.max(0, w.start - clipStart) + offset,
      end: Math.max(0, w.end - clipStart) + offset,
    }));

  // Build ASS Header
  let ass = `[Script Info]
Title: KlipStudio Viral Subtitles
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
PlayResX: ${playResX}
PlayResY: ${playResY}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${palette.fontName},${fontSize},${palette.primaryColor},${palette.activeWordColor},${palette.outlineColor},&H80000000,-1,0,0,0,100,100,0,0,1,${palette.outlineWidth},${palette.shadowWidth},2,${marginSide},${marginSide},${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  // Group into short rhythmic phrases (default 2 to 4 words per line for high retention)
  const maxWords = options.wordsPerPhrase || 3;
  const phrases: Array<typeof filteredWords> = [];
  let currentPhrase: typeof filteredWords = [];

  for (let i = 0; i < filteredWords.length; i++) {
    const w = filteredWords[i];
    currentPhrase.push(w);

    const isPunctuationBreak = /[.?!]$/.test(w.word);
    const isDurationLong = currentPhrase.length >= 2 && (w.end - currentPhrase[0].start) > 2.0;

    if (currentPhrase.length >= maxWords || isPunctuationBreak || isDurationLong) {
      phrases.push([...currentPhrase]);
      currentPhrase = [];
    }
  }
  if (currentPhrase.length > 0) {
    phrases.push(currentPhrase);
  }

  // Generate dialogue lines with active word karaoke highlights
  for (const phrase of phrases) {
    if (phrase.length === 0) continue;
    const phraseStart = phrase[0].start;
    const phraseEnd = phrase[phrase.length - 1].end;

    // For each word in the phrase, create an event where that word is highlighted
    for (let i = 0; i < phrase.length; i++) {
      const activeWord = phrase[i];
      const wordStart = activeWord.start;
      const wordEnd = i === phrase.length - 1 ? phraseEnd : phrase[i + 1].start;

      // Build highlighted line: active word gets activeWordColor
      const textParts = phrase.map((item, idx) => {
        if (idx === i) {
          return `{\\c${palette.activeWordColor}\\b1}${item.word}{\\c${palette.primaryColor}\\b0}`;
        }
        return item.word;
      });

      const formattedLine = textParts.join(' ');
      ass += `Dialogue: 0,${formatAssTime(wordStart)},${formatAssTime(wordEnd)},Default,,0,0,0,,${formattedLine}\n`;
    }
  }

  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(outputPath, ass, 'utf-8');
  return ass;
}

export function generateSrtSubtitles(
  allWords: DeepgramWord[],
  clipStart: number,
  clipEnd: number,
  outputPath: string,
  timeOffset: number = 0
): string {
  const offset = Math.max(0, timeOffset);
  const filteredWords = allWords
    .filter((w) => w.end >= clipStart && w.start <= clipEnd)
    .map((w) => ({
      word: w.punctuated_word || w.word,
      start: Math.max(0, w.start - clipStart) + offset,
      end: Math.max(0, w.end - clipStart) + offset,
    }));

  let srt = '';
  let count = 1;
  const maxWords = 5;

  for (let i = 0; i < filteredWords.length; i += maxWords) {
    const chunk = filteredWords.slice(i, i + maxWords);
    if (chunk.length === 0) continue;
    const sTime = chunk[0].start;
    const eTime = chunk[chunk.length - 1].end;
    const text = chunk.map((c) => c.word).join(' ');

    srt += `${count}\n${formatSrtTime(sTime)} --> ${formatSrtTime(eTime)}\n${text}\n\n`;
    count++;
  }

  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(outputPath, srt, 'utf-8');
  return srt;
}

function formatAssTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const cs = Math.floor((seconds % 1) * 100);
  return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${cs.toString().padStart(2, '0')}`;
}

function formatSrtTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')},${ms.toString().padStart(3, '0')}`;
}
