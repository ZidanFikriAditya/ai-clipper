import { execFile } from 'child_process';
import path from 'path';
import fs from 'fs';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface HookCardOptions {
  text: string;
  handle?: string;
  width?: number;
  height?: number;
  outputPath: string;
}

export async function generateHookCardPng(options: HookCardOptions): Promise<string> {
  const { text, handle = '', width = 1080, height = 1920, outputPath } = options;

  const candidateScriptPaths = [
    path.resolve(process.cwd(), 'server', 'services', 'hook_card_generator.py'),
    path.resolve('/app/server/services/hook_card_generator.py'),
  ];
  const scriptPath = candidateScriptPaths.find(p => fs.existsSync(p));
  if (!scriptPath) {
    throw new Error(`hook_card_generator.py not found in [${candidateScriptPaths.join(', ')}]`);
  }

  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const pyArgs = [
    scriptPath,
    '--text', text,
    '--handle', handle,
    '--width', width.toString(),
    '--height', height.toString(),
    '--output', outputPath,
  ];

  await execFileAsync('python3', pyArgs);
  return outputPath;
}

export async function ensureDefaultWatermarkLogo(destPath: string, label: string = 'KLIPSTUDIO AI'): Promise<string> {
  if (fs.existsSync(destPath)) return destPath;

  const dir = path.dirname(destPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const pyCode = `
from PIL import Image, ImageDraw, ImageFont
import os
im = Image.new("RGBA", (260, 74), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
# Sleek translucent pill with amber border
d.rounded_rectangle([2, 2, 258, 72], radius=16, fill=(15, 23, 42, 215), outline=(245, 158, 11, 240), width=2)
# Load font
font = ImageFont.load_default()
search_fonts = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSansBold.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
]
for p in search_fonts:
    if os.path.exists(p):
        try:
            font = ImageFont.truetype(p, 22)
            break
        except Exception:
            pass
bbox = d.textbbox((0, 0), "${label}", font=font)
tw = bbox[2] - bbox[0]
th = bbox[3] - bbox[1]
tx = (260 - tw) // 2
ty = (74 - th) // 2 - 2
d.text((tx, ty), "${label}", font=font, fill=(255, 255, 255, 255))
im.save("${destPath.replace(/\\/g, '/')}", "PNG")
`;

  await execFileAsync('python3', ['-c', pyCode]);
  return destPath;
}
