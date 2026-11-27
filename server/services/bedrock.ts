import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import Anthropic from '@anthropic-ai/sdk';
import { TranscriptionResult } from './deepgram';
import type { SceneSegment } from './sceneDetector';
import type { AudioHighlightPeak } from './audioAnalyzer';
import type { VisualFrameContext } from './minimaxVision';

export interface HybridAnalysisContext {
  sceneEngine?: string;
  scenes?: SceneSegment[];
  audioPeaks?: AudioHighlightPeak[];
  visualContexts?: VisualFrameContext[];
}

export interface ViralClip {
  id: string;
  title: string;
  hook: string;
  hook_summary?: string;
  start_time: number;
  end_time: number;
  duration: number;
  viral_score: number;
  virality_reason: string;
  hashtags: string[];
  summary: string;
}

export interface BedrockConfig {
  awsRegion?: string;
  awsAccessKeyId?: string;
  awsSecretAccessKey?: string;
  bedrockModelId?: string;
  bedrockApiUrl?: string;
  bedrockCloudApiKey?: string;
  bedrockModel?: string;
  anthropicApiKey?: string;
}

export interface AnalysisOptions {
  customPrompt?: string;
  targetDuration?: '30s' | '60s' | '120s' | 'custom' | 'auto';
  customDurationMin?: number;
  customDurationMax?: number;
  hybridContext?: HybridAnalysisContext;
}

export function parseViralClipsJson(raw: string, totalDuration?: number): ViralClip[] {
  let cleaned = raw.trim();

  // 1. Strip markdown code fences if present
  cleaned = cleaned.replace(/```(?:json)?\s*([\s\S]*?)\s*```/gi, '$1').trim();

  // Pre-sanitize raw string to fix unquoted hashtags and comments early
  const preSanitized = sanitizeJsonString(cleaned);

  // 2. Locate starting bracket '[' or '{'
  const firstArrayIdx = preSanitized.indexOf('[');
  const firstObjIdx = preSanitized.indexOf('{');

  let extractedStr: string | null = null;

  if (firstArrayIdx !== -1 && (firstObjIdx === -1 || firstArrayIdx < firstObjIdx)) {
    extractedStr = extractBalancedSubstr(preSanitized, firstArrayIdx, '[', ']');
  } else if (firstObjIdx !== -1) {
    extractedStr = extractBalancedSubstr(preSanitized, firstObjIdx, '{', '}');
  }

  if (extractedStr) {
    try {
      const sanitized = sanitizeJsonString(extractedStr);
      const parsed = JSON.parse(sanitized);
      let list: any[] = [];
      if (Array.isArray(parsed)) {
        list = parsed;
      } else if (parsed && typeof parsed === 'object') {
        list = parsed.clips || parsed.segments || parsed.data || parsed.viral_clips || [];
      }

      if (Array.isArray(list) && list.length > 0) {
        return normalizeClips(list, totalDuration);
      }
    } catch (e) {
      console.warn('Balanced bracket parse attempt failed, trying fallback regex:', e);
    }
  }

  // 3. Regex fallback for [ { ... } ]
  const arrayMatch = preSanitized.match(/\[\s*\{[\s\S]*\}\s*\]/);
  if (arrayMatch) {
    try {
      const sanitized = sanitizeJsonString(arrayMatch[0]);
      const parsed = JSON.parse(sanitized);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return normalizeClips(parsed, totalDuration);
      }
    } catch (e) {
      console.warn('Regex array parse attempt failed:', e);
    }
  }

  // 4. Ultra-resilient token/regex extractor: recovers clips from unparseable or partially broken LLM JSON
  const regexClips = extractClipsByRegex(cleaned);
  if (regexClips.length > 0) {
    console.log(`[parseViralClipsJson] Successfully recovered ${regexClips.length} clips using heuristic field extractor!`);
    return normalizeClips(regexClips, totalDuration);
  }

  throw new Error(`Unable to extract valid JSON clips array from model response.`);
}

function extractBalancedSubstr(str: string, startIdx: number, openChar: string, closeChar: string): string | null {
  let depth = 0;
  let inString = false;
  let escapeNext = false;

  for (let i = startIdx; i < str.length; i++) {
    const char = str[i];

    if (escapeNext) {
      escapeNext = false;
      continue;
    }

    if (char === '\\') {
      escapeNext = true;
      continue;
    }

    if (char === '"') {
      inString = !inString;
      continue;
    }

    if (!inString) {
      if (char === openChar) {
        depth++;
      } else if (char === closeChar) {
        depth--;
        if (depth === 0) {
          return str.slice(startIdx, i + 1);
        }
      }
    }
  }

  return null;
}

function sanitizeJsonString(str: string): string {
  let inString = false;
  let escapeNext = false;
  let out = '';
  let i = 0;

  while (i < str.length) {
    const char = str[i];

    if (escapeNext) {
      out += char;
      escapeNext = false;
      i++;
      continue;
    }

    if (char === '\\') {
      out += char;
      escapeNext = true;
      i++;
      continue;
    }

    if (char === '"') {
      inString = !inString;
      out += char;
      i++;
      continue;
    }

    if (!inString) {
      // 1. Skip single-line comments // ...
      if (char === '/' && str[i + 1] === '/') {
        while (i < str.length && str[i] !== '\n' && str[i] !== '\r') {
          i++;
        }
        continue;
      }

      // 2. Skip hash comments with space: e.g. "# comment..."
      if (char === '#' && (i + 1 < str.length && /\s/.test(str[i + 1]))) {
        while (i < str.length && str[i] !== '\n' && str[i] !== '\r') {
          i++;
        }
        continue;
      }

      // 3. Convert unquoted hashtag token: #Word or #123 (without space after #) to valid string "#Word"
      if (char === '#') {
        let tag = '';
        let j = i;
        while (j < str.length && /[#a-zA-Z0-9_\-\u00C0-\u024F]/.test(str[j])) {
          tag += str[j];
          j++;
        }
        out += `"${tag}"`;
        i = j;
        continue;
      }
    } else {
      // Inside string literal: escape unescaped raw newlines so JSON.parse won't crash
      if (char === '\n') {
        out += '\\n';
        i++;
        continue;
      }
      if (char === '\r') {
        i++;
        continue;
      }
    }

    out += char;
    i++;
  }

  // Remove trailing commas before } or ]
  return out.replace(/,\s*([}\]])/g, '$1');
}

function extractClipsByRegex(text: string): any[] {
  const clips: any[] = [];
  // Match individual { ... } blocks
  const objectRegex = /\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g;
  let match: RegExpExecArray | null;

  while ((match = objectRegex.exec(text)) !== null) {
    const block = match[0];
    if (!block.includes('start_time') && !block.includes('title')) continue;

    const titleMatch = block.match(/"title"\s*:\s*"([^"]+)"/);
    const startMatch = block.match(/"start_time"\s*:\s*([0-9.]+)/);
    const endMatch = block.match(/"end_time"\s*:\s*([0-9.]+)/);
    const hookMatch = block.match(/"hook"\s*:\s*"([^"]+)"/);
    const scoreMatch = block.match(/"viral_score"\s*:\s*([0-9]+)/);
    const reasonMatch = block.match(/"virality_reason"\s*:\s*"([^"]+)"/);
    const summaryMatch = block.match(/"summary"\s*:\s*"([^"]+)"/);

    // Extract hashtags e.g. "hashtags": [...] or #tags
    let hashtags: string[] = [];
    const hashArrMatch = block.match(/"hashtags"\s*:\s*\[([^\]]*)\]/);
    if (hashArrMatch) {
      const tagTokens = hashArrMatch[1].match(/#?[a-zA-Z0-9_\-\u00C0-\u024F]+/g) || [];
      hashtags = tagTokens.map((t) => (t.startsWith('#') ? t : `#${t}`));
    }

    if (startMatch || titleMatch) {
      const s = startMatch ? parseFloat(startMatch[1]) : 0;
      const e = endMatch ? parseFloat(endMatch[1]) : s + 30;
      clips.push({
        id: `clip-${clips.length + 1}`,
        title: titleMatch ? titleMatch[1] : `Viral Clip #${clips.length + 1}`,
        hook: hookMatch ? hookMatch[1] : titleMatch ? titleMatch[1] : 'Must-watch segment',
        start_time: s,
        end_time: e,
        duration: parseFloat((e - s).toFixed(1)),
        viral_score: scoreMatch ? parseInt(scoreMatch[1], 10) : 90,
        virality_reason: reasonMatch ? reasonMatch[1] : 'High engagement segment',
        hashtags: hashtags.length > 0 ? hashtags : ['#viral', '#shorts'],
        summary: summaryMatch ? summaryMatch[1] : '',
      });
    }
  }

  return clips;
}

function normalizeClips(rawList: any[], totalDuration?: number): ViralClip[] {
  return rawList.map((c: any, i: number) => {
    let startTime = typeof c.start_time === 'number' ? c.start_time : parseFloat(c.start_time) || 0;
    let endTime = typeof c.end_time === 'number' ? c.end_time : parseFloat(c.end_time) || (startTime + 30);

    if (totalDuration && totalDuration > 0) {
      if (startTime >= totalDuration - 2) {
        startTime = Math.max(0, totalDuration - 30);
      }
      if (endTime > totalDuration) {
        endTime = totalDuration;
      }
      if (endTime <= startTime) {
        endTime = Math.min(totalDuration, startTime + 20);
      }
    }
    const duration = parseFloat((endTime - startTime).toFixed(1));

    const hookText = c.hook || c.title || 'Must-watch segment';
    const hookSummary = c.hook_summary || (hookText.length > 55 ? hookText.slice(0, 50) + '...' : hookText);

    return {
      id: `clip-${i + 1}`,
      title: c.title || `Viral Highlight #${i + 1}`,
      hook: hookText,
      hook_summary: hookSummary,
      start_time: parseFloat(startTime.toFixed(1)),
      end_time: parseFloat(endTime.toFixed(1)),
      duration: duration > 0 ? duration : 30,
      viral_score: typeof c.viral_score === 'number' ? c.viral_score : parseInt(c.viral_score, 10) || 90,
      virality_reason: c.virality_reason || 'High retention moment with immediate intrigue.',
      hashtags: Array.isArray(c.hashtags) && c.hashtags.length > 0 ? c.hashtags : ['#viral', '#shorts', '#trending'],
      summary: c.summary || c.hook || '',
    };
  });
}

export async function verifyBedrockConnection(config: BedrockConfig): Promise<{ success: boolean; message: string }> {
  // 1. Check custom Bedrock Cloud API (https://api.bedrock.com.de/v1/messages)
  if (config.bedrockCloudApiKey && config.bedrockCloudApiKey.trim() !== '') {
    try {
      const url = config.bedrockApiUrl?.trim() || 'https://api.bedrock.com.de/v1/messages';
      const model = config.bedrockModel?.trim() || 'claude-sonnet-5-5';
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'x-api-key': config.bedrockCloudApiKey.trim(),
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model,
          max_tokens: 50,
          messages: [{ role: 'user', content: 'Hello, reply with: API CONNECTION OK' }],
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        return { success: false, message: `Bedrock Cloud API error (${res.status}): ${errText}` };
      }
      return { success: true, message: `Bedrock Cloud API (${model} @ ${new URL(url).hostname}) verified and active!` };
    } catch (err: any) {
      return { success: false, message: `Bedrock Cloud connection error: ${err.message}` };
    }
  }

  // 2. Check direct Anthropic key if provided
  if (config.anthropicApiKey && config.anthropicApiKey.trim() !== '') {
    try {
      const anthropic = new Anthropic({ apiKey: config.anthropicApiKey.trim() });
      await anthropic.messages.create({
        model: 'claude-3-5-sonnet-latest',
        max_tokens: 10,
        messages: [{ role: 'user', content: 'ping' }],
      });
      return { success: true, message: 'Anthropic Claude API connected successfully!' };
    } catch (err: any) {
      return { success: false, message: `Anthropic API error: ${err.message}` };
    }
  }

  // 3. Check official AWS Bedrock SDK
  if (!config.awsAccessKeyId || !config.awsSecretAccessKey) {
    return { success: false, message: 'Bedrock API Key or AWS IAM credentials are required.' };
  }

  try {
    const region = config.awsRegion?.trim() || 'us-east-1';
    const modelId = config.bedrockModelId?.trim() || 'anthropic.claude-3-5-sonnet-20241022-v2:0';

    const client = new BedrockRuntimeClient({
      region,
      credentials: {
        accessKeyId: config.awsAccessKeyId.trim(),
        secretAccessKey: config.awsSecretAccessKey.trim(),
      },
    });

    const payload = {
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 20,
      messages: [{ role: 'user', content: 'Hello, respond with OK.' }],
    };

    const command = new InvokeModelCommand({
      modelId,
      contentType: 'application/json',
      accept: 'application/json',
      body: Buffer.from(JSON.stringify(payload)),
    });

    const response = await client.send(command);
    if (response.body) {
      return { success: true, message: `AWS Bedrock ${modelId} in ${region} is verified and active!` };
    }
    return { success: false, message: 'Bedrock returned empty response.' };
  } catch (err: any) {
    return { success: false, message: `Bedrock connection error: ${err.message}` };
  }
}

export async function analyzeViralMoments(
  transcription: TranscriptionResult,
  config: BedrockConfig,
  videoTitle: string,
  totalDuration: number,
  onProgress?: (progress: number, stage: string) => void,
  options?: AnalysisOptions
): Promise<ViralClip[]> {
  const hasBedrockCloud = Boolean(config.bedrockCloudApiKey && config.bedrockCloudApiKey.trim() !== '');
  const hasBedrockAws = Boolean(config.awsAccessKeyId && config.awsSecretAccessKey);
  const hasAnthropic = Boolean(config.anthropicApiKey && config.anthropicApiKey.trim() !== '');

  if (!hasBedrockCloud && !hasBedrockAws && !hasAnthropic) {
    onProgress?.(50, 'No Bedrock credentials configured - running Heuristic AI Viral Analyzer...');
    await new Promise((r) => setTimeout(r, 1000));
    return generateHeuristicViralClips(transcription, videoTitle, totalDuration, options);
  }

  onProgress?.(30, 'Formatting transcript & feeding into Claude Sonnet...');

  // Build timestamped transcript string
  const transcriptLines = transcription.utterances.map(
    (u) => `[${formatTime(u.start)} - ${formatTime(u.end)}] ${u.transcript}`
  );

  let durationRule = 'Between 20 to 60 seconds (never under 15 seconds, never over 75 seconds)';
  if (options?.targetDuration === '30s') {
    durationRule = 'Target duration ~30 seconds (strictly between 20 to 35 seconds, optimized for quick TikTok/Shorts hooks)';
  } else if (options?.targetDuration === '60s') {
    durationRule = 'Target duration ~60 seconds / 1 minute (strictly between 45 to 65 seconds, standard viral Reel/TikTok format)';
  } else if (options?.targetDuration === '120s') {
    durationRule = 'Target duration ~120 seconds / 2 minutes (strictly between 90 to 130 seconds, comprehensive in-depth explanation)';
  } else if (options?.targetDuration === 'custom') {
    const minD = Math.max(10, options.customDurationMin || 30);
    const maxD = Math.max(minD + 5, options.customDurationMax || 90);
    durationRule = `Custom Target Duration (strictly between ${minD} to ${maxD} seconds as explicitly configured by the user)`;
  }

  const userDirectiveBlock = options?.customPrompt?.trim()
    ? `\n🎯 USER'S SPECIAL DIRECTIVE (HIGH PRIORITY):\n"${options.customPrompt.trim()}"\n\nCRITICAL INSTRUCTION FOR USER DIRECTIVE:\nThe user provided the specific directive above. You MUST prioritize and select video segments that specifically match and fulfill this user request (e.g. topic focus, specific joke, advice, story, or reaction). Ensure the selected clips adhere to this focus while maintaining a strong opening hook.\n`
    : '';

  // Build Hybrid Multimodal Context Block (PySceneDetect + Audio Analysis + MiniMax Vision)
  const hc = options?.hybridContext;
  let hybridBlock = '';
  if (hc) {
    const parts: string[] = [];

    if (hc.audioPeaks && hc.audioPeaks.length > 0) {
      const peakLines = hc.audioPeaks.map(
        (p) =>
          `• [${formatTime(p.start)} - ${formatTime(p.end)}] Energy Score: ${p.energyScore}/100 | +${p.deltaDb}dB | ${p.speechRateWps} words/s | Tag: ${p.emotionTag}`
      );
      parts.push(
        `🔊 AUDIO ENERGY, LAUGHTER & EMOTION PEAKS (FFmpeg + Speech Rate Analysis):\n${peakLines.join('\n')}`
      );
    }

    if (hc.visualContexts && hc.visualContexts.length > 0) {
      const visionLines = hc.visualContexts.map(
        (v) =>
          `• [${formatTime(v.timestamp)}] (${v.emotion_or_action}, Visual Excitement: ${v.visual_excitement}/10): ${v.visual_summary}`
      );
      parts.push(
        `👁️ VISUAL FRAME CONTEXT (MiniMax Vision Analysis):\n${visionLines.join('\n')}`
      );
    }

    if (hc.scenes && hc.scenes.length > 0) {
      const sceneLines = hc.scenes
        .slice(0, 40)
        .map((s, i) => `Scene ${i + 1}: [${formatTime(s.start)} - ${formatTime(s.end)}] (${s.duration}s)`);
      parts.push(
        `🎬 VISUAL SCENE BOUNDARIES (${hc.sceneEngine || 'PySceneDetect'}):\n${sceneLines.join(' | ')}`
      );
    }

    if (parts.length > 0) {
      hybridBlock =
        `\n=== HYBRID MULTIMODAL SIGNALS (FUSE WITH TRANSCRIPT) ===\n` +
        `${parts.join('\n\n')}\n` +
        `=======================================================\n` +
        `MULTIMODAL FUSION INSTRUCTIONS:\n` +
        `- Prioritize moments where HIGH AUDIO ENERGY/EMOTION PEAKS or HIGH VISUAL EXCITEMENT align with compelling spoken hooks.\n` +
        `- Align clip start_time/end_time cleanly with Scene Boundaries and natural sentence breaks so clips never cut awkwardly mid-action.\n` +
        `- Reference both what is SAID and what HAPPENS VISUALLY/EMOTIONALLY in your "virality_reason" and "hook_summary".\n`;
    }
  }

  const systemPrompt =
    'You are an automated video intelligence API. You MUST output ONLY a valid raw JSON array starting with [ and ending with ]. Never output markdown codeblocks, text explanations, or trailing commentary. CRITICAL: Every single string value, including all hashtags in the hashtags array, MUST be enclosed in valid double quotes (e.g. ["#viral", "#streamer", "#gaming"]). Never output unquoted words or raw hashtags like #tag, and never write comments.';

  // Dynamically scale clip count based on video duration to ensure comprehensive discovery
  let targetCountPrompt = 'between 5 to 10 of the MOST VIRAL, compelling, and high-retention segments';
  if (totalDuration > 600) {
    targetCountPrompt = 'between 7 to 12 of the MOST VIRAL, high-impact segments across the entire video';
  } else if (totalDuration < 120) {
    targetCountPrompt = 'between 4 to 6 of the most impactful segments';
  }

  const prompt = `You are an elite short-form video strategist, viral clip researcher, and editor for YouTube Shorts, TikTok, and Instagram Reels.
Video Title: "${videoTitle}"
Total Video Duration: ${Math.floor(totalDuration)} seconds.
${userDirectiveBlock}${hybridBlock}
Here is the timestamped transcription:
${transcriptLines.join('\n')}

Analyze the transcript thoroughly to identify ${targetCountPrompt}.
CRITICAL: Do NOT limit yourself to only 2 or 3 clips! The creator needs a comprehensive selection of viral moments across the whole video. Scour the entire timeline to find ALL moments of humor, intense debate, dramatic statements, counter-intuitive advice, emotional climaxes, and unexpected revelations so multiple clips can be rendered.
Criteria for a viral clip:
1. Strong Opening Hook: Starts at a moment of high intrigue, surprising statement, bold opinion, or dramatic question.
2. High Retention Value: Engaging storytelling, clear punchy insight, or emotional payoff.
3. Natural Boundaries: Each clip should start and end at natural sentence breaks.
4. Duration Constraint: ${durationRule}.
5. Virality Score (1-100): Be realistic and provide the exact psychological reason why this will hook viewers.
6. Tone & Language (Gen-Z & Viral Creator Style):
   - For Indonesian content, use lively Gen-Z / social media slang that hooks viewers immediately (e.g., "Gokil!", "Auto panik", "Spill rahasia", "Bikin melongo", "Ngakak brutal", "Parah sih ini!").
   - NEVER use formal news anchor or stiff academic Indonesian! It must feel like an authentic, high-converting TikTok / Shorts creator.
   - Provide a special "hook_summary": a punchy 5 to 9 word sentence designed for an audio voiceover and retro popup card at the start of the clip (e.g. "Momen Windah menyentuh 390k viewers!" or "Detik-detik momen kocak bikin panik!").
7. Strict JSON Syntax: Every string in the JSON must be strictly enclosed in double quotes. In the hashtags array, every tag MUST be a quoted string like ["#viral", "#shorts"]. Never write raw unquoted hashtags or comments.

Respond ONLY with a valid JSON array in this exact schema, without markdown code fences or conversational text:
[
  {
    "id": "clip-1",
    "title": "Judul Gokil yang Bikin Melongo",
    "hook": "Kalimat pembuka dramatis yang langsung memicu rasa penasaran di detik 0-3",
    "hook_summary": "Rangkuman hook 5-8 kata untuk voiceover & papan",
    "start_time": 10.5,
    "end_time": 42.0,
    "duration": 31.5,
    "viral_score": 95,
    "virality_reason": "Curiosity gap hook + counter-intuitive insight that challenges common belief.",
    "hashtags": ["#viral", "#shorts", "#trending", "#fyp"],
    "summary": "Key insight from this segment."
  }
]`;

  let responseText = '';

  if (hasBedrockCloud) {
    const url = config.bedrockApiUrl?.trim() || 'https://api.bedrock.com.de/v1/messages';
    const model = config.bedrockModel?.trim() || 'claude-sonnet-5-5';
    onProgress?.(50, `Invoking ${model} via Bedrock Cloud API...`);

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'x-api-key': config.bedrockCloudApiKey!.trim(),
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: 6500,
        system: systemPrompt,
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Bedrock Cloud API error (${res.status}): ${err}`);
    }

    const raw = await res.text();
    responseText = extractTextFromAnthropicResponse(raw);

  } else if (hasBedrockAws) {
    onProgress?.(50, 'Invoking Claude 3.5 Sonnet on AWS Bedrock...');
    const region = config.awsRegion?.trim() || 'us-east-1';
    const modelId = config.bedrockModelId?.trim() || 'anthropic.claude-3-5-sonnet-20241022-v2:0';

    const client = new BedrockRuntimeClient({
      region,
      credentials: {
        accessKeyId: config.awsAccessKeyId!.trim(),
        secretAccessKey: config.awsSecretAccessKey!.trim(),
      },
    });

    const payload = {
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 6500,
      temperature: 0.2,
      system: systemPrompt,
      messages: [{ role: 'user', content: prompt }],
    };

    const command = new InvokeModelCommand({
      modelId,
      contentType: 'application/json',
      accept: 'application/json',
      body: Buffer.from(JSON.stringify(payload)),
    });

    const res = await client.send(command);
    const rawBody = new TextDecoder().decode(res.body);
    const parsed = JSON.parse(rawBody);
    responseText = parsed.content?.[0]?.text || '';

  } else if (hasAnthropic) {
    onProgress?.(50, 'Invoking Claude 3.5 Sonnet via Anthropic API...');
    const anthropic = new Anthropic({ apiKey: config.anthropicApiKey!.trim() });
    const msg = await anthropic.messages.create({
      model: 'claude-3-5-sonnet-latest',
      max_tokens: 6500,
      temperature: 0.2,
      system: systemPrompt,
      messages: [{ role: 'user', content: prompt }],
    });
    responseText = (msg.content[0] as any)?.text || '';
  }

  onProgress?.(85, 'Parsing viral segments and retention scores...');

  try {
    return parseViralClipsJson(responseText, totalDuration);
  } catch (err) {
    console.warn('Failed to parse AI response with JSON parser, falling back to heuristic parser:', err);
    return generateHeuristicViralClips(transcription, videoTitle, totalDuration, options);
  }
}

function extractTextFromAnthropicResponse(rawText: string): string {
  // If standard non-stream JSON
  try {
    const parsed = JSON.parse(rawText);
    if (parsed.content && Array.isArray(parsed.content)) {
      return parsed.content.map((c: any) => c.text || '').join('');
    }
  } catch (e) {}

  // If SSE stream format (data: {...})
  let accumulated = '';
  const lines = rawText.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('data:')) {
      const dataStr = trimmed.replace(/^data:\s*/, '').trim();
      if (dataStr === '[DONE]') continue;
      try {
        const item = JSON.parse(dataStr);
        if (item.delta && item.delta.text) {
          accumulated += item.delta.text;
        } else if (item.content_block && item.content_block.text) {
          accumulated += item.content_block.text;
        } else if (item.content && Array.isArray(item.content)) {
          accumulated += item.content.map((c: any) => c.text || '').join('');
        }
      } catch (err) {}
    }
  }
  return accumulated.trim() || rawText.trim();
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function generateHeuristicViralClips(
  transcription: TranscriptionResult,
  videoTitle: string,
  totalDuration: number,
  options?: AnalysisOptions
): ViralClip[] {
  let minClipDuration = 25;
  let maxClipDuration = 55;

  if (options?.targetDuration === '30s') {
    minClipDuration = 20;
    maxClipDuration = 35;
  } else if (options?.targetDuration === '60s') {
    minClipDuration = 45;
    maxClipDuration = 65;
  } else if (options?.targetDuration === '120s') {
    minClipDuration = 90;
    maxClipDuration = 130;
  } else if (options?.targetDuration === 'custom') {
    minClipDuration = Math.max(10, options.customDurationMin || 30);
    maxClipDuration = Math.max(minClipDuration + 5, options.customDurationMax || 90);
  }

  const utterances = transcription.utterances;
  if (!utterances || utterances.length === 0) {
    const defaultEnd = Math.min(maxClipDuration, totalDuration || maxClipDuration);
    return [
      {
        id: 'clip-1',
        title: 'Momen Penting yang Wajib Kamu Tahu!',
        hook: 'Lihat apa yang terjadi saat ini dibahas dari sudut pandang berbeda.',
        hook_summary: 'Momen penting yang wajib kamu tahu!',
        start_time: 0,
        end_time: defaultEnd,
        duration: defaultEnd,
        viral_score: 93,
        virality_reason: 'Intriguing opening hook with immediate pacing, ideal for short-form retention.',
        hashtags: ['#viral', '#shorts', '#trending', '#mustwatch'],
        summary: 'Opening segment highlighting the main premise of the video.'
      }
    ];
  }

  const clips: ViralClip[] = [];

  // Dynamically target between 5 to 10 clips based on duration
  const targetClipCount = Math.max(5, Math.min(10, Math.floor(totalDuration / 40)));

  let currentStartIdx = 0;
  while (currentStartIdx < utterances.length && clips.length < targetClipCount) {
    const startUtterance = utterances[currentStartIdx];
    const startTime = startUtterance.start;
    let endIdx = currentStartIdx;
    let endTime = startTime;

    while (endIdx < utterances.length && (endTime - startTime) < maxClipDuration) {
      endTime = utterances[endIdx].end;
      if ((endTime - startTime) >= minClipDuration) {
        break;
      }
      endIdx++;
    }

    if ((endTime - startTime) >= 15) {
      const sliceText = utterances.slice(currentStartIdx, endIdx + 1).map(u => u.transcript).join(' ');
      const hook = startUtterance.transcript.slice(0, 100);
      const hookSummary = startUtterance.transcript.split(/\s+/).slice(0, 7).join(' ') || (videoTitle ? videoTitle.slice(0, 35) : 'Momen Viral!');
      const overlappingPeak = options?.hybridContext?.audioPeaks?.find(
        (p) => p.start >= startTime && p.start <= endTime
      );
      const baseScore = Math.max(82, 95 - clips.length * 2);
      const score = overlappingPeak ? Math.min(99, baseScore + 4) : baseScore;

      clips.push({
        id: `clip-${clips.length + 1}`,
        title: `${videoTitle ? videoTitle.slice(0, 32) : 'Momen Viral'} - Part ${clips.length + 1}`,
        hook: hook,
        hook_summary: hookSummary,
        start_time: parseFloat(startTime.toFixed(1)),
        end_time: parseFloat(endTime.toFixed(1)),
        duration: parseFloat((endTime - startTime).toFixed(1)),
        viral_score: score,
        virality_reason: 'High psychological retention with a strong opening curiosity gap and conversational rhythm.',
        hashtags: ['#viral', '#shorts', '#reels', '#insights', '#curiosity'],
        summary: sliceText.slice(0, 140) + '...',
      });
    }

    // Step forward by 2-3 utterances or move to endIdx + 1 to find rich overlapping & non-overlapping segments
    currentStartIdx = Math.max(currentStartIdx + 2, Math.floor((currentStartIdx + endIdx) / 2) + 1);
  }

  return clips;
}
