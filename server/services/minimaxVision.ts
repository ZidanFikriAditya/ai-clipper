import fs from 'fs';
import { KeyframeInfo } from './sceneDetector';

export interface VisualFrameContext {
  timestamp: number;
  visual_summary: string;
  visual_excitement: number; // 1-10
  emotion_or_action: string;
}

export interface MiniMaxVisionConfig {
  minimaxApiKey?: string;
  minimaxApiUrl?: string;
  minimaxModel?: string;
}

/**
 * Sends extracted video keyframes to MiniMax Vision API to obtain
 * visual context (facial expressions, on-screen action, visual hooks).
 */
export async function analyzeFramesWithMiniMaxVision(
  keyframes: KeyframeInfo[],
  config: MiniMaxVisionConfig
): Promise<VisualFrameContext[]> {
  if (!config.minimaxApiKey || !config.minimaxApiKey.trim()) {
    console.log('[MiniMaxVision] No MINIMAX_API_KEY configured — skipping visual frame analysis.');
    return [];
  }

  const validFrames = keyframes.filter((kf) => kf.imagePath && fs.existsSync(kf.imagePath)).slice(0, 10);
  if (validFrames.length === 0) {
    return [];
  }

  const apiUrl = config.minimaxApiUrl?.trim() || 'https://api.minimax.io/v1/chat/completions';
  const model = config.minimaxModel?.trim() || 'MiniMax-Text-01';

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const contentParts: any[] = [
    {
      type: 'text',
      text:
        `You are a viral short-form video visual analyst. Analyze these ${validFrames.length} video keyframes (each labeled with its timestamp in seconds).\n` +
        `For EACH frame, describe what is visually happening, the speaker/subject's facial expression or on-screen action, and rate its visual hook/excitement from 1 to 10.\n\n` +
        `Respond ONLY with a valid JSON array (no markdown fences) matching this schema:\n` +
        `[{"timestamp": 12.5, "visual_summary": "Close-up shocked expression while pointing at screen", "visual_excitement": 9, "emotion_or_action": "Shocked reaction"}]`,
    },
  ];

  for (const kf of validFrames) {
    const b64 = fs.readFileSync(kf.imagePath).toString('base64');
    contentParts.push({
      type: 'text',
      text: `Frame at timestamp ${kf.timestamp}s (${formatTime(kf.timestamp)}):`,
    });
    contentParts.push({
      type: 'image_url',
      image_url: {
        url: `data:image/jpeg;base64,${b64}`,
      },
    });
  }

  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.minimaxApiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 2048,
        messages: [
          {
            role: 'user',
            content: contentParts,
          },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.warn(`[MiniMaxVision] API error (${res.status}): ${errText.slice(0, 300)}`);
      return [];
    }

    const data: any = await res.json();
    const rawText: string = data?.choices?.[0]?.message?.content || '';
    const cleaned = rawText.replace(/```(?:json)?\s*([\s\S]*?)\s*```/gi, '$1').trim();
    const firstIdx = cleaned.indexOf('[');
    const lastIdx = cleaned.lastIndexOf(']');
    if (firstIdx !== -1 && lastIdx > firstIdx) {
      const parsed = JSON.parse(cleaned.slice(firstIdx, lastIdx + 1));
      if (Array.isArray(parsed)) {
        return parsed.map((item: any, idx: number) => ({
          timestamp: Number(item.timestamp ?? validFrames[idx]?.timestamp ?? 0),
          visual_summary: String(item.visual_summary || ''),
          visual_excitement: Number(item.visual_excitement || 5),
          emotion_or_action: String(item.emotion_or_action || 'Visual scene'),
        }));
      }
    }
  } catch (err: any) {
    console.warn(`[MiniMaxVision] Vision analysis failed cleanly: ${err.message}`);
  }

  return [];
}
