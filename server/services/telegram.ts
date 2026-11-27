import { Telegraf, Markup } from 'telegraf';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { getConfig } from './config';
import { jobManager, ProjectJob } from './jobs';
import { SubtitleStylePreset } from './subtitles';
import { ViralClip } from './bedrock';

let botInstance: Telegraf | null = null;

// User session storage for pending links, uploaded files, and active configs
interface UserSession {
  url: string;
  sourceType?: 'youtube' | 'upload';
  localFilePath?: string;
  originalFileName?: string;
  mode?: 'clipper' | 'subtitle_only';
  sourceChannelName?: string;
  language: string;
  aspectRatio: '16:9' | '9:16';
  cropMode: 'blur' | 'center';
  style: SubtitleStylePreset;
  splitMode: boolean;
  gameplayCropMode: 'blur' | 'center';
  framingLayout?: 'standard' | 'streamer_split' | 'podcast_dynamic' | 'podcast_speaker';
  targetDuration: 'auto' | '30s' | '60s' | '120s' | 'custom';
  enableWatermark?: boolean;
  enableHookCard?: boolean;
  enableHookVoiceover?: boolean;
  clippingAccountName?: string;
  customPrompt?: string;
  directRender?: boolean;
  isWaitingPrompt?: boolean;
  isWaitingChannelName?: boolean;
  isWaitingWatermarkPhoto?: boolean;
  isWaitingCustomRange?: boolean;
  waitingCustomRangeJobId?: string;
  selectorMsgId?: number;
}

const userSessions = new Map<number, UserSession>();

function escapeHtml(str: string): string {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function parseTimeToSeconds(timeStr: string): number | null {
  timeStr = timeStr.trim().replace(/^\[|\]$/g, '');
  if (/^\d+(\.\d+)?$/.test(timeStr)) {
    return parseFloat(timeStr);
  }
  const parts = timeStr.split(':').map((p) => parseFloat(p));
  if (parts.some(isNaN)) return null;
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  } else if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}

function renderProgressBar(pct: number): string {
  const filled = Math.min(10, Math.max(0, Math.round(pct / 10)));
  const empty = 10 - filled;
  return '█'.repeat(filled) + '░'.repeat(empty);
}

async function downloadTelegramFile(fileUrl: string, destPath: string): Promise<void> {
  const res = await fetch(fileUrl);
  if (!res.ok || !res.body) {
    throw new Error(`Gagal mengunduh file dari Telegram (${res.status} ${res.statusText})`);
  }
  const fileStream = fs.createWriteStream(destPath);
  await new Promise((resolve, reject) => {
    const nodeStream = Readable.fromWeb(res.body as any);
    nodeStream.pipe(fileStream);
    nodeStream.on('error', reject);
    fileStream.on('finish', resolve);
    fileStream.on('error', reject);
  });
}

export function initTelegramBot(): Telegraf | null {
  const config = getConfig();
  const token = config.telegramBotToken?.trim() || process.env.TELEGRAM_BOT_TOKEN?.trim();

  if (!token) {
    console.log('ℹ️ Telegram Bot Token not configured. Telegram bot is currently inactive.');
    return null;
  }

  try {
    if (botInstance) {
      botInstance.stop();
    }

    const bot = new Telegraf(token, {
      handlerTimeout: Infinity, // Prevent Telegraf p-timeout from aborting long video processing / downloads
    });
    botInstance = bot;

    // Global error handler to catch and log any middleware or network errors safely
    bot.catch((err: any, ctx: any) => {
      console.error(`[Telegram Bot] Error processing update ${ctx?.update?.update_id || 'unknown'}:`, err?.message || err);
    });

    const isUserAllowed = (userId: number, username?: string): boolean => {
      const allowed = config.telegramAllowedUsers || process.env.TELEGRAM_ALLOWED_USERS;
      if (!allowed || !allowed.trim()) return true; // Whitelist empty = open to all
      const list = allowed.split(',').map((s) => s.trim().toLowerCase().replace('@', ''));
      if (list.includes(userId.toString())) return true;
      if (username && list.includes(username.toLowerCase())) return true;
      return false;
    };

    // /start command
    bot.command('start', async (ctx) => {
      if (!isUserAllowed(ctx.from.id, ctx.from.username)) {
        return ctx.reply('⛔ Akses ditolak. Akun Telegram Anda belum terdaftar dalam whitelist.');
      }

      await ctx.replyWithHTML(
        `🎬 <b>Selamat Datang di KlipStudio AI Bot!</b>\n\n` +
        `Bot ini otomatis memotong video menjadi <b>Shorts / TikTok / Reels</b> viral dengan <b>Facecam Detection (1/3 Face + 2/3 Game)</b> dan <b>Subtitle Kinetik</b> (Hormozi, Lime, Cyan, Minimal)!\n\n` +
        `<b>2 Cara Memberikan Video:</b>\n` +
        `• <b>Kirim Link YouTube:</b> Kirim link video YouTube (termasuk live stream, shorts, youtu.be)\n` +
        `• <b>Kirim File Video:</b> Kirim langsung video dari galeri/file HP Anda ke chat ini (s.d 20 MB via Telegram, atau s.d 2 GB via Web Dashboard)\n\n` +
        `<b>Cara Menggunakan:</b>\n` +
        `1️⃣ Kirim link YouTube atau kirim file video langsung di chat ini\n` +
        `2️⃣ Atur rasio (9:16 / 16:9), Facecam Split, Subtitle & Target Durasi secara interaktif\n` +
        `3️⃣ <i>(Opsional)</i> Berikan instruksi / custom prompt khusus untuk AI\n` +
        `4️⃣ Tekan <b>Mulai Ingest & Temukan Klip</b>, lalu pilih klip viral yang ingin Anda render menjadi video MP4!\n\n` +
        `<b>Perintah Cepat:</b>\n` +
        `• /history - Lihat riwayat proyek & unduh klip video\n` +
        `• /demo - Coba render sampel video demo\n` +
        `• /status - Cek status Deepgram Nova-3 & Bedrock Claude\n` +
        `• /help - Panduan lengkap`,
        Markup.inlineKeyboard([
          [Markup.button.callback('📜 Riwayat Klip & Proyek', 'action_history')],
          [
            Markup.button.callback('✨ Klip Sampel Demo', 'action_demo'),
            Markup.button.callback('📊 Status Mesin AI', 'action_status'),
          ],
        ])
      );
    });

    // /help command
    bot.command('help', async (ctx) => {
      await ctx.replyWithHTML(
        `💡 <b>Panduan KlipStudio AI Bot:</b>\n\n` +
        `1. <b>Kirim Link YouTube:</b> Kirim link video YouTube kapan saja.\n` +
        `2. <b>Konfigurasi Interaktif:</b>\n` +
        `   • <b>Rasio Frame:</b> 9:16 Vertikal (Shorts/TikTok) atau 16:9 Lanskap.\n` +
        `   • <b>Face Split 1/3+2/3:</b> Otomatis mendeteksi wajah streamer di 1/3 atas, dan gameplay di 2/3 bawah (dengan opsi Blur Latar atau Centralize).\n` +
        `   • <b>Subtitle Kinetik:</b> Hormozi, Cyber Lime, Electric Cyan, atau Minimal Frost.\n` +
        `   • <b>Target Durasi:</b> Auto, 30 Detik, 1 Menit, atau 2 Menit.\n` +
        `   • <b>Prompt AI:</b> Arahkan AI untuk mencari bagian tertentu (misal tips, momen lucu, dll).\n` +
        `3. <b>Pilih & Render Klip:</b> Setelah AI selesai menganalisa, daftar klip viral akan muncul dengan tombol pilihan untuk merender klip favorit Anda menjadi video MP4 langsung di chat!`
      );
    });

    // /status command
    bot.command('status', async (ctx) => {
      await sendStatusMessage(ctx);
    });

    // /history command
    bot.command('history', async (ctx) => {
      await handleShowHistory(ctx);
    });

    // /demo command
    bot.command('demo', async (ctx) => {
      await handleSendDemo(ctx);
    });

    // /watermark command
    bot.command('watermark', async (ctx) => {
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) session.isWaitingWatermarkPhoto = true;
      await ctx.replyWithHTML(
        `🏷️ <b>Pengaturan Watermark / Logo:</b>\n\n` +
        `Kirimkan foto/gambar logo PNG/JPG (disarankan transparan) ke chat ini.\n` +
        `Logo akan otomatis disimpan dan dipasang statis di pojok kiri bawah (berseberangan dengan source di pojok kanan atas) pada setiap video klip yang dirender.`
      );
    });

    // /prompt command
    bot.command('prompt', async (ctx) => {
      const userId = ctx.from.id;
      const text = ctx.message.text.replace(/^\/prompt\s*/i, '').trim();
      const session = userSessions.get(userId);
      if (!session) {
        return ctx.reply('Kirimkan link YouTube terlebih dahulu sebelum mengatur prompt.');
      }
      if (!text) {
        return ctx.reply('Contoh penggunaan: /prompt Fokus ke bagian tips bisnis dan motivasi');
      }
      session.customPrompt = text;
      session.isWaitingPrompt = false;
      await ctx.reply(`✅ Prompt fokus AI disimpan: "${text}"`);
      await updateFormatSelector(ctx, userId);
    });

    // /cancel command
    bot.command('cancel', async (ctx) => {
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.isWaitingPrompt = false;
        session.isWaitingChannelName = false;
        session.isWaitingWatermarkPhoto = false;
        session.isWaitingCustomRange = false;
        session.waitingCustomRangeJobId = undefined;
        await ctx.reply('Input dibatalkan.');
        await updateFormatSelector(ctx, userId);
      }
    });

    // Action demo button
    bot.action('action_demo', async (ctx) => {
      await ctx.answerCbQuery('Memuat sampel demo...');
      await handleSendDemo(ctx);
    });

    // Action status button
    bot.action('action_status', async (ctx) => {
      await ctx.answerCbQuery();
      await sendStatusMessage(ctx);
    });

    // Action history button
    bot.action('action_history', async (ctx) => {
      await ctx.answerCbQuery();
      await handleShowHistory(ctx);
    });

    // Action prompt request button
    bot.action('prompt_input_request', async (ctx) => {
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (!session) return ctx.answerCbQuery('Sesi kedaluwarsa.');
      session.isWaitingPrompt = true;
      await ctx.answerCbQuery('Silakan ketik prompt di chat');
      await ctx.reply(
        '✍️ <b>Ketikkan instruksi / prompt fokus untuk AI:</b>\n\n' +
        '<i>Contoh:</i>\n' +
        '• "Fokus pada bagian ketika dia membagikan tips bisnis dan motivasi"\n' +
        '• "Ambil momen paling lucu atau fail saat main game"\n' +
        '• "Cari perdebatan paling sengit dan adu argumen"\n\n' +
        '<i>Atau ketik /cancel untuk membatalkan.</i>',
        { parse_mode: 'HTML' }
      );
    });

    // Action prompt clear button
    bot.action('prompt_clear', async (ctx) => {
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.customPrompt = undefined;
        session.isWaitingPrompt = false;
        await ctx.answerCbQuery('Prompt fokus AI dihapus.');
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Framing Layout selector
    bot.action(/set_framing_(standard|split|podcast_dynamic|podcast_speaker)/, async (ctx) => {
      const layout = ctx.match[1];
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        if (layout === 'split') {
          session.framingLayout = 'streamer_split';
          session.splitMode = true;
          session.aspectRatio = '9:16';
          await ctx.answerCbQuery('🎮 Streamer Split 1/3 Face + 2/3 Game Aktif');
        } else if (layout === 'podcast_dynamic') {
          session.framingLayout = 'podcast_dynamic';
          session.splitMode = false;
          session.aspectRatio = '9:16';
          await ctx.answerCbQuery('🎙️ Podcast Multi-Grid Dinamis (1 Full / 2 Atas-Bawah / 3 / 4) Aktif');
        } else if (layout === 'podcast_speaker') {
          session.framingLayout = 'podcast_speaker';
          session.splitMode = false;
          session.aspectRatio = '9:16';
          await ctx.answerCbQuery('🎯 Podcast Active Speaker Tracking (Auto Zoom ke Pembicara) Aktif');
        } else {
          session.framingLayout = 'standard';
          session.splitMode = false;
          await ctx.answerCbQuery('📱 Standar 9:16 (Blur / Center) Aktif');
        }
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Streamer Split Mode toggle
    bot.action('toggle_split', async (ctx) => {
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.splitMode = !session.splitMode;
        if (session.splitMode) {
          session.aspectRatio = '9:16';
          session.framingLayout = 'streamer_split';
        } else {
          session.framingLayout = 'standard';
        }
        await ctx.answerCbQuery(session.splitMode ? 'Face Split 1/3+2/3 Aktif (Facecam Detection)' : 'Mode Standar Aktif');
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Gameplay Crop callback
    bot.action(/set_gameplay_crop_(blur|center)/, async (ctx) => {
      const mode = ctx.match[1] as 'blur' | 'center';
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.gameplayCropMode = mode;
        await ctx.answerCbQuery(`Latar gameplay: ${mode === 'blur' ? 'Blurry Background' : 'Centralize Full'}`);
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Language callback
    bot.action(/set_lang_(auto|id|en)/, async (ctx) => {
      const lang = ctx.match[1];
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.language = lang;
        const label = lang === 'auto' ? 'Otomatis' : (lang === 'id' ? 'Bahasa Indonesia' : 'English');
        await ctx.answerCbQuery(`Bahasa: ${label}`);
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Ratio callback
    bot.action(/set_ratio_(9:16|16:9)/, async (ctx) => {
      const ratio = ctx.match[1] as '16:9' | '9:16';
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.aspectRatio = ratio;
        await ctx.answerCbQuery(`Rasio: ${ratio}`);
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Crop callback
    bot.action(/set_crop_(blur|center)/, async (ctx) => {
      const crop = ctx.match[1] as 'blur' | 'center';
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.cropMode = crop;
        await ctx.answerCbQuery(`Mode potong: ${crop === 'blur' ? 'Blur Background' : 'Center Crop'}`);
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Style callback (including Gen-Z presets)
    bot.action(/set_style_(hormozi|beast|tiktok_bounce|retro_fire|neon_glow|lime|cyan|minimal)/, async (ctx) => {
      const style = ctx.match[1] as SubtitleStylePreset;
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.style = style;
        await ctx.answerCbQuery(`Gaya subtitle: ${style}`);
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Mode Switcher (AI Clipper vs Subtitle Saja)
    bot.action('toggle_mode', async (ctx) => {
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.mode = session.mode === 'subtitle_only' ? 'clipper' : 'subtitle_only';
        await ctx.answerCbQuery(session.mode === 'subtitle_only' ? 'Mode: Subtitle Saja (Full Video)' : 'Mode: AI Clipper (Cari Klip Viral)');
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Watermark toggle
    bot.action('toggle_watermark', async (ctx) => {
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.enableWatermark = !session.enableWatermark;
        await ctx.answerCbQuery(session.enableWatermark ? 'Watermark: AKTIF (Kiri Bawah)' : 'Watermark: NONAKTIF');
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Hook Card toggle
    bot.action('toggle_hook_card', async (ctx) => {
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.enableHookCard = session.enableHookCard === false ? true : false;
        await ctx.answerCbQuery(session.enableHookCard ? 'Retro Hook Card: AKTIF' : 'Retro Hook Card: NONAKTIF');
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Voiceover toggle
    bot.action('toggle_voiceover', async (ctx) => {
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.enableHookVoiceover = session.enableHookVoiceover === false ? true : false;
        await ctx.answerCbQuery(session.enableHookVoiceover ? 'Voiceover AI (ID): AKTIF' : 'Voiceover AI: NONAKTIF');
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Direct Render toggle
    bot.action('toggle_direct_render', async (ctx) => {
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.directRender = !session.directRender;
        await ctx.answerCbQuery(session.directRender ? '⚡ Langsung Render: AKTIF' : '⚡ Langsung Render: NONAKTIF');
        await updateFormatSelector(ctx, userId);
      }
    });

    // Handle Custom Minute Range Request
    bot.action(/^(?:custom_range_req[:_])(.*)/, async (ctx) => {
      const jobId = ctx.match[1];
      const userId = ctx.from.id;
      let session = userSessions.get(userId);
      if (!session) {
        session = {
          url: '',
          language: 'auto',
          aspectRatio: '9:16',
          cropMode: 'blur',
          style: 'hormozi',
          splitMode: false,
          gameplayCropMode: 'blur',
          targetDuration: 'auto',
        };
        userSessions.set(userId, session);
      }
      session.isWaitingCustomRange = true;
      session.waitingCustomRangeJobId = jobId;

      await ctx.answerCbQuery();
      await ctx.replyWithHTML(
        `✂️ <b>Potong Rentang Menit Sendiri (Custom Range):</b>\n\n` +
        `Ketik rentang waktu menit/detik yang ingin Anda potong menjadi video klip pendek:\n\n` +
        `<i>Format:</i> <code>MM:SS - MM:SS</code> atau <code>detik - detik</code>\n` +
        `<i>Contoh:</i>\n` +
        `• <code>01:30 - 02:45</code>\n` +
        `• <code>00:45 - 01:30</code>\n` +
        `• <code>90 - 165</code>\n\n` +
        `<i>AI akan langsung memotong video pada rentang tersebut, membuat subtitle kinetik, dan merender hasilnya! Ketik /cancel untuk membatalkan.</i>`
      );
    });

    // Handle Channel / Source attribution request
    bot.action('input_channel_request', async (ctx) => {
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (!session) return ctx.answerCbQuery('Sesi kedaluwarsa.');
      session.isWaitingChannelName = true;
      await ctx.answerCbQuery('Ketik nama channel sumber...');
      await ctx.reply(
        '📺 <b>Ketik nama Channel Sumber Video / Attribution (CR):</b>\n\n' +
        '<i>Contoh:</i>\n' +
        '• "Windah Basudara"\n' +
        '• "Deddy Corbuzier"\n' +
        '• "Reza Arap"\n\n' +
        '<i>Atau ketik /cancel untuk membatalkan.</i>',
        { parse_mode: 'HTML' }
      );
    });

    // Handle Duration callback
    bot.action(/set_dur_(auto|30s|60s|120s)/, async (ctx) => {
      const dur = ctx.match[1] as 'auto' | '30s' | '60s' | '120s';
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (session) {
        session.targetDuration = dur;
        const labels: Record<string, string> = {
          auto: 'Auto AI (20-60s)',
          '30s': '30 Detik (Quick)',
          '60s': '1 Menit (Standard)',
          '120s': '2 Menit (In-Depth)'
        };
        await ctx.answerCbQuery(`Target durasi: ${labels[dur] || dur}`);
        await updateFormatSelector(ctx, userId);
      }
    });

    // Execute processing callback
    bot.action('action_process', async (ctx) => {
      await ctx.answerCbQuery('Memulai analisis video...');
      const userId = ctx.from.id;
      const session = userSessions.get(userId);
      if (!session) {
        return ctx.reply('Sesi telah kedaluwarsa. Silakan kirimkan link YouTube kembali.');
      }
      // Run decoupled in background so Telegram's polling/webhook completes immediately
      executeVideoProcessing(ctx, session).catch((err) => {
        console.error('[Telegram] Error in executeVideoProcessing:', err);
      });
    });

    // Parsing helpers for interactive button callbacks
    function parseRenderClipCallback(data: string): { jobId: string; clipId: string } | null {
      if (data.startsWith('render_clip:')) {
        const parts = data.split(':');
        return parts.length >= 3 ? { jobId: parts[1], clipId: parts[2] } : null;
      }
      const rest = data.replace(/^render_clip_/, '');
      const m = rest.match(/^(job_[^_]+_[^_]+)_(.+)$/);
      if (m) return { jobId: m[1], clipId: m[2] };
      const lastUnderscore = rest.lastIndexOf('_');
      if (lastUnderscore !== -1) {
        return { jobId: rest.slice(0, lastUnderscore), clipId: rest.slice(lastUnderscore + 1) };
      }
      return null;
    }

    function parseRenderAllCallback(data: string): string | null {
      if (data.startsWith('render_all:')) return data.split(':')[1] || null;
      return data.replace(/^render_all_/, '') || null;
    }

    function parseViewJobCallback(data: string): string | null {
      if (data.startsWith('view_job:')) return data.split(':')[1] || null;
      return data.replace(/^view_job_/, '') || null;
    }

    function parseSendRenderedCallback(data: string): { jobId: string; renderKey: string } | null {
      if (data.startsWith('send_rendered:')) {
        const parts = data.split(':');
        return parts.length >= 3 ? { jobId: parts[1], renderKey: parts.slice(2).join(':') } : null;
      }
      const rest = data.replace(/^send_rendered_/, '');
      const m = rest.match(/^(job_[^_]+_[^_]+)_(.+)$/);
      if (m) return { jobId: m[1], renderKey: m[2] };
      return null;
    }

    // Handle request to inspect specific project from history
    bot.action(/^(?:view_job[:_])(.*)/, async (ctx) => {
      const data = ctx.match[0];
      const jobId = parseViewJobCallback(data);
      if (!jobId) return ctx.answerCbQuery('Format data tidak valid.');
      await ctx.answerCbQuery();
      handleShowProjectDetails(ctx, jobId).catch((err) => {
        console.error('[Telegram] Error in handleShowProjectDetails:', err);
      });
    });

    // Handle render specific clip callback
    bot.action(/^(?:render_clip[:_])(.*)/, async (ctx) => {
      const data = ctx.match[0];
      const parsed = parseRenderClipCallback(data);
      if (!parsed) {
        await ctx.answerCbQuery('Format data tidak valid.');
        return ctx.reply('Format permintaan render tidak valid.');
      }
      await ctx.answerCbQuery('Memulai render klip...');
      handleRenderAndSendClip(ctx, parsed.jobId, parsed.clipId).catch((err) => {
        console.error('[Telegram] Error in handleRenderAndSendClip:', err);
      });
    });

    // Handle render all clips callback
    bot.action(/^(?:render_all[:_])(.*)/, async (ctx) => {
      const data = ctx.match[0];
      const jobId = parseRenderAllCallback(data);
      if (!jobId) {
        await ctx.answerCbQuery('Format data tidak valid.');
        return ctx.reply('Format permintaan render tidak valid.');
      }
      await ctx.answerCbQuery('Memulai render semua klip...');
      handleRenderAllClips(ctx, jobId).catch((err) => {
        console.error('[Telegram] Error in handleRenderAllClips:', err);
      });
    });

    // Handle sending already rendered clip immediately
    bot.action(/^(?:send_rendered[:_])(.*)/, async (ctx) => {
      const data = ctx.match[0];
      const parsed = parseSendRenderedCallback(data);
      if (!parsed) {
        await ctx.answerCbQuery('Format data tidak valid.');
        return ctx.reply('Format permintaan kirim tidak valid.');
      }
      await ctx.answerCbQuery('Mengirimkan file video...');
      handleSendExistingClip(ctx, parsed.jobId, parsed.renderKey).catch((err) => {
        console.error('[Telegram] Error in handleSendExistingClip:', err);
      });
    });

    // Listen to incoming text messages
    bot.on('text', async (ctx) => {
      if (!isUserAllowed(ctx.from.id, ctx.from.username)) return;

      const userId = ctx.from.id;
      const text = ctx.message.text.trim();

      // Check if user was waiting to input custom prompt or channel name
      const session = userSessions.get(userId);
      if (session && session.isWaitingPrompt) {
        session.customPrompt = text;
        session.isWaitingPrompt = false;
        await ctx.reply(`✅ Prompt fokus AI disimpan:\n"<b>${escapeHtml(text)}</b>"`, { parse_mode: 'HTML' });
        await updateFormatSelector(ctx, userId);
        return;
      }

      if (session && session.isWaitingChannelName) {
        session.sourceChannelName = text;
        session.isWaitingChannelName = false;
        await ctx.reply(`✅ Channel Attribution disimpan: "<b>CR: ${escapeHtml(text)}</b>"`, { parse_mode: 'HTML' });
        await updateFormatSelector(ctx, userId);
        return;
      }

      // Check if user was waiting to input custom minute range for clipping
      if (session && session.isWaitingCustomRange && session.waitingCustomRangeJobId) {
        const jobId = session.waitingCustomRangeJobId;
        session.isWaitingCustomRange = false;
        session.waitingCustomRangeJobId = undefined;

        const job = jobManager.getJob(jobId) || (await jobManager.getJobAsync(jobId));
        if (!job) {
          return ctx.reply('Data proyek tidak ditemukan. Silakan kirimkan video atau link YouTube baru.');
        }

        const parts = text.split(/\s*(?:-|–|—|sampai|to)\s*/i);
        if (parts.length < 2) {
          return ctx.replyWithHTML(
            `⚠️ <b>Format rentang waktu tidak valid.</b>\n\nContoh yang benar:\n• <code>01:30 - 02:45</code>\n• <code>90 - 150</code>\n\nSilakan tekan tombol <b>✂️ Potong Menit Sendiri</b> pada menu klip untuk mencoba lagi.`
          );
        }

        const startSec = parseTimeToSeconds(parts[0]);
        const endSec = parseTimeToSeconds(parts[1]);

        if (startSec === null || endSec === null || isNaN(startSec) || isNaN(endSec)) {
          return ctx.replyWithHTML(
            `⚠️ <b>Format angka waktu tidak dikenali.</b>\n\nContoh format yang didukung: <code>01:30 - 02:45</code> atau <code>90 - 150</code>.`
          );
        }

        if (startSec < 0 || endSec <= startSec) {
          return ctx.reply('Waktu mulai harus lebih kecil dari waktu selesai.');
        }

        const videoDur = job.metadata?.duration || 7200;
        if (startSec >= videoDur) {
          return ctx.reply(`Waktu mulai (${formatTime(startSec)}) melebihi durasi video (${formatTime(videoDur)}).`);
        }

        const validEnd = Math.min(videoDur, endSec);
        const customClip = jobManager.addCustomClip(jobId, startSec, validEnd);

        await ctx.replyWithHTML(
          `✂️ <b>Klip Custom Ditambahkan!</b>\n` +
          `• Judul: <b>${escapeHtml(customClip.title)}</b>\n` +
          `• Rentang: <code>${formatTime(customClip.start_time)}</code> s/d <code>${formatTime(customClip.end_time)}</code> (${customClip.duration} detik)\n\n` +
          `<i>Memulai proses render video dengan opsi editing aktif...</i>`
        );

        handleRenderAndSendClip(ctx, jobId, customClip.id).catch((err) => {
          console.error('[Telegram] Error rendering custom clip:', err);
        });
        return;
      }

      // Check for YouTube URL (supports watch?v=, live/, shorts/, youtu.be/, embed/, with or without http/https)
      const ytRegex = /((?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|live\/|shorts\/|embed\/|v\/)|youtu\.be\/)[\w-]{11}[^\s]*)/i;
      const match = text.match(ytRegex);

      if (!match) {
        if (!text.startsWith('/')) {
          await ctx.reply(
            'Kirimkan tautan YouTube atau unggah file video langsung (.mp4, .mov, .webm) untuk mulai membuat klip viral.\n\n' +
            'Mendukung:\n' +
            '• Link YouTube: /live/..., /watch?v=..., youtu.be/..., /shorts/...\n' +
            '• Kirim file video langsung (hingga 20 MB via Telegram, atau hingga 2 GB via Web Dashboard)',
            { parse_mode: 'HTML' }
          );
        }
        return;
      }

      let url = match[1].trim().replace(/[),.;!]+$/, '');
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        url = 'https://' + url;
      }

      // Initialize session with user preferences
      userSessions.set(userId, {
        url,
        sourceType: 'youtube',
        language: 'auto',
        aspectRatio: '9:16',
        cropMode: 'blur',
        style: 'hormozi',
        splitMode: false,
        gameplayCropMode: 'blur',
        targetDuration: 'auto',
        customPrompt: undefined,
        isWaitingPrompt: false,
      });

      await sendFormatSelector(ctx, userId);
    });

    // Listen to direct video & document file uploads in Telegram
    bot.on(['video', 'document'], async (ctx) => {
      if (!isUserAllowed(ctx.from.id, ctx.from.username)) return;

      const userId = ctx.from.id;
      const msg = ctx.message as any;

      let fileId: string | null = null;
      let fileName = 'video.mp4';
      let fileSize = 0;

      if (msg.video) {
        fileId = msg.video.file_id;
        fileName = msg.video.file_name || `telegram_video_${Date.now()}.mp4`;
        fileSize = msg.video.file_size || 0;
      } else if (msg.document) {
        const mime = msg.document.mime_type || '';
        const name = msg.document.file_name || '';
        if (mime.startsWith('video/') || name.match(/\.(mp4|mov|webm|mkv|avi|m4v)$/i)) {
          fileId = msg.document.file_id;
          fileName = name || `telegram_video_${Date.now()}.mp4`;
          fileSize = msg.document.file_size || 0;
        }
      }

      if (!fileId) {
        return ctx.reply('Mohon kirimkan file video yang valid (.mp4, .mov, .webm, dll).');
      }

      // Telegram Bot API limit: getFile supports up to 20MB
      const MAX_TELEGRAM_BOT_SIZE = 20 * 1024 * 1024;
      if (fileSize > MAX_TELEGRAM_BOT_SIZE) {
        return ctx.replyWithHTML(
          `⚠️ <b>Ukuran file video terlalu besar (${(fileSize / (1024 * 1024)).toFixed(1)} MB)</b>\n\n` +
          `Telegram Bot API membatasi bot mengunduh file langsung maksimal <b>20 MB</b>.\n\n` +
          `💡 <b>Alternatif Cepat:</b>\n` +
          `1. Unggah file video tanpa batasan ukuran di <b>Web Dashboard KlipStudio</b> (mendukung s.d <b>2 GB</b>).\n` +
          `2. Atau unggah ke YouTube (bisa disetel Unlisted) lalu kirimkan linknya ke sini.`
        );
      }

      const downloadingMsg = await ctx.replyWithHTML(
        `📥 <b>Menerima file video "${escapeHtml(fileName)}"...</b>\n` +
        `Ukuran: ${(fileSize / (1024 * 1024)).toFixed(1)} MB\n` +
        `<i>Sedang mengunduh file ke penyimpanan KlipStudio...</i>`
      );

      try {
        const fileLink = await ctx.telegram.getFileLink(fileId);
        const tempId = 'upload_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 5);
        const downloadsDir = path.resolve(process.cwd(), 'data', 'downloads');
        if (!fs.existsSync(downloadsDir)) fs.mkdirSync(downloadsDir, { recursive: true });
        const localFilePath = path.resolve(downloadsDir, `${tempId}.mp4`);

        await downloadTelegramFile(fileLink.href, localFilePath);

        await ctx.telegram.deleteMessage(ctx.chat!.id, downloadingMsg.message_id).catch(() => {});

        // Initialize user session with uploaded video
        userSessions.set(userId, {
          url: `upload://${encodeURIComponent(fileName)}`,
          sourceType: 'upload',
          localFilePath,
          originalFileName: fileName,
          language: 'auto',
          aspectRatio: '9:16',
          cropMode: 'blur',
          style: 'hormozi',
          splitMode: false,
          gameplayCropMode: 'blur',
          targetDuration: 'auto',
          customPrompt: undefined,
          isWaitingPrompt: false,
        });

        await sendFormatSelector(ctx, userId);
      } catch (err: any) {
        console.error('Failed to download telegram video:', err);
        await ctx.telegram.editMessageText(
          ctx.chat!.id,
          downloadingMsg.message_id,
          undefined,
          `❌ Gagal mengunduh file video: ${escapeHtml(err.message)}`
        ).catch(() => {});
      }
    });

    // Listen to incoming photos for Watermark Logo
    bot.on('photo', async (ctx) => {
      if (!isUserAllowed(ctx.from.id, ctx.from.username)) return;

      const photos = ctx.message.photo;
      if (!photos || photos.length === 0) return;
      const bestPhoto = photos[photos.length - 1]; // Highest resolution photo

      const downloadingMsg = await ctx.reply('📥 Mengunduh dan menyimpan logo watermark...');

      try {
        const fileLink = await ctx.telegram.getFileLink(bestPhoto.file_id);
        const wmDir = path.resolve(process.cwd(), 'data', 'watermark');
        if (!fs.existsSync(wmDir)) fs.mkdirSync(wmDir, { recursive: true });
        const targetPath = path.resolve(wmDir, `watermark_${Date.now()}.png`);

        await downloadTelegramFile(fileLink.href, targetPath);

        const watermarkUrl = `/media/watermark/${path.basename(targetPath)}`;
        const { saveConfig } = await import('./config');
        saveConfig({
          watermarkPath: targetPath,
          watermarkUrl,
          enableWatermark: true,
        });

        const userId = ctx.from.id;
        const session = userSessions.get(userId);
        if (session) {
          session.enableWatermark = true;
          session.isWaitingWatermarkPhoto = false;
        }

        await ctx.telegram.editMessageText(
          ctx.chat!.id,
          downloadingMsg.message_id,
          undefined,
          `✅ <b>Logo watermark berhasil diperbarui!</b>\n\n` +
          `Watermark telah <b>DIAKTIFKAN</b>. Logo akan otomatis dipasang di pojok kiri bawah (berseberangan secara diagonal dengan source di pojok kanan atas) pada setiap video klip yang dirender.`,
          { parse_mode: 'HTML' }
        );

        if (session && session.selectorMsgId) {
          await updateFormatSelector(ctx, userId);
        }
      } catch (err: any) {
        await ctx.telegram.editMessageText(
          ctx.chat!.id,
          downloadingMsg.message_id,
          undefined,
          `❌ Gagal menyimpan logo watermark: ${escapeHtml(err.message)}`
        ).catch(() => {});
      }
    });

    bot.launch(() => {
      console.log('🤖 KlipStudio Telegram Bot is successfully online and listening!');
    });

    // Graceful stop
    process.once('SIGINT', () => bot.stop('SIGINT'));
    process.once('SIGTERM', () => bot.stop('SIGTERM'));

    return bot;
  } catch (err) {
    console.error('Failed to launch Telegram Bot:', err);
    return null;
  }
}

async function sendStatusMessage(ctx: any) {
  const curConfig = getConfig();
  const ffmpegExists = fs.existsSync(path.resolve(process.cwd(), 'bin', 'ffmpeg'));
  const ytdlpExists = fs.existsSync(path.resolve(process.cwd(), 'bin', 'yt-dlp'));

  const msg = `📊 <b>Status Sistem KlipStudio AI:</b>\n\n` +
    `• <b>Deepgram Nova-3:</b> ${curConfig.deepgramApiKey ? '✅ Aktif (Latest STT)' : '⚠️ Demo Engine'}\n` +
    `• <b>Claude Sonnet (Bedrock):</b> ${curConfig.awsAccessKeyId || curConfig.bedrockCloudApiKey ? '✅ Aktif' : '⚠️ Heuristic AI'}\n` +
    `• <b>Facecam Detection:</b> ✅ Siap (OpenCV Haar Cascade)\n` +
    `• <b>FFmpeg libass:</b> ${ffmpegExists ? '✅ Siap' : '⚠️ System'}\n` +
    `• <b>Database:</b> ✅ PostgreSQL Persisten\n` +
    `• <b>Web Dashboard:</b> http://localhost:${process.env.PORT || 5001}`;

  await ctx.replyWithHTML(msg);
}

async function sendFormatSelector(ctx: any, userId: number) {
  const session = userSessions.get(userId)!;
  const keyboard = buildFormatKeyboard(session);
  const text = formatSelectorText(session);

  const sent = await ctx.replyWithHTML(text, keyboard);
  session.selectorMsgId = sent.message_id;
}

async function updateFormatSelector(ctx: any, userId: number) {
  const session = userSessions.get(userId);
  if (!session) return;
  const keyboard = buildFormatKeyboard(session);
  const text = formatSelectorText(session);

  try {
    if (ctx.callbackQuery) {
      await ctx.editMessageText(text, { parse_mode: 'HTML', ...keyboard });
    } else if (session.selectorMsgId) {
      await ctx.telegram.editMessageText(ctx.chat!.id, session.selectorMsgId, undefined, text, {
        parse_mode: 'HTML',
        ...keyboard,
      });
    }
  } catch (e) {}
}

function formatSelectorText(session: UserSession): string {
  const isUpload = session.sourceType === 'upload';
  const header = isUpload
    ? `📁 <b>Konfigurasi Klip Video (Upload Langsung):</b>\n` +
      `📼 <b>File Video:</b> <code>${escapeHtml(session.originalFileName || 'video.mp4')}</code>\n\n`
    : `📹 <b>Konfigurasi Klip Video YouTube:</b>\n` +
      `🔗 <code>${escapeHtml(session.url)}</code>\n\n`;

  const modeLabel = session.mode === 'subtitle_only' ? '📝 Subtitle Saja (Full Video)' : '⚡ AI Clipper (Cari Klip Viral)';
  const langLabel = session.language === 'auto' ? '🌐 Otomatis' : (session.language === 'id' ? '🇮🇩 Bahasa Indonesia' : '🇺🇸 English');
  const durLabel = session.targetDuration === 'auto'
    ? '✨ Auto (20-60s)'
    : session.targetDuration === '30s'
    ? '⚡ 30 Detik (Quick)'
    : session.targetDuration === '60s'
    ? '⏱️ 1 Menit'
    : '🎬 2 Menit';

  let layoutLabel = '';
  const fl = session.framingLayout || (session.splitMode ? 'streamer_split' : 'standard');
  if (fl === 'podcast_dynamic') {
    layoutLabel = '🎙️ Podcast Multi-Grid (1 Full / 2 Atas-Bawah / 3 / 4 Dinamis)';
  } else if (fl === 'podcast_speaker') {
    layoutLabel = '🎯 Podcast Active Speaker Tracking (Auto Zoom ke Pembicara)';
  } else if (fl === 'streamer_split' || session.splitMode) {
    layoutLabel = `🎮 Streamer Split 1/3 Face + 2/3 Game (${session.gameplayCropMode === 'blur' ? 'Latar Blur' : 'Centralize Full'})`;
  } else if (session.aspectRatio === '9:16') {
    layoutLabel = session.cropMode === 'blur' ? 'Smart Blur Stack' : 'Center Action Crop';
  } else {
    layoutLabel = '16:9 Original Landscape';
  }

  const promptSnippet = session.customPrompt
    ? `<i>"${escapeHtml(session.customPrompt)}"</i>`
    : '<i>(Tidak ada - mencari momen viral otomatis)</i>';

  const wmStatus = session.enableWatermark ? '✅ Aktif (Pojok Kiri Bawah)' : '⚪ Nonaktif';
  const cardStatus = session.enableHookCard !== false ? '✅ Aktif (Retro Window)' : '⚪ Nonaktif';
  const voStatus = session.enableHookVoiceover !== false ? '✅ Aktif (Pause Intro & Neural Voice)' : '⚪ Nonaktif';
  const crStatus = session.sourceChannelName ? `📺 CR: ${escapeHtml(session.sourceChannelName)}` : '📺 Otomatis (Link YouTube)';
  const directRenderStatus = session.directRender ? '✅ Aktif (Auto Render Klip Pertama)' : '⚪ Nonaktif (Pilih Manual)';

  return `${header}` +
    `• <b>Mode Kerja:</b> ${modeLabel}\n` +
    `• <b>Bahasa Audio:</b> ${langLabel}\n` +
    `• <b>Aspek Rasio:</b> ${session.aspectRatio === '9:16' ? '📱 9:16 Vertical (Shorts/TikTok)' : '🖥️ 16:9 Landscape'}\n` +
    `• <b>Layout & Framing:</b> ${layoutLabel}\n` +
    `• <b>Facecam Detection:</b> ${session.splitMode || fl.startsWith('podcast') ? '✅ Aktif (OpenCV)' : '⚪ Standar'}\n` +
    `• <b>Gaya Subtitle:</b> 🟡 ${session.style.toUpperCase()}\n` +
    `• <b>Target Durasi:</b> ${durLabel}\n` +
    `• <b>Watermark Logo:</b> ${wmStatus}\n` +
    `• <b>Retro Hook Card:</b> ${cardStatus}\n` +
    `• <b>Indonesian Voiceover:</b> ${voStatus}\n` +
    `• <b>Attribution Sumber:</b> ${crStatus}\n` +
    `• <b>Langsung Render:</b> ${directRenderStatus}\n` +
    `• <b>Fokus AI (Prompt):</b> ${promptSnippet}\n\n` +
    `<i>Pilih pengaturan di bawah ini lalu tekan <b>Mulai Ingest & Temukan Klip</b>:</i>`;
}

function buildFormatKeyboard(session: UserSession) {
  const isVertical = session.aspectRatio === '9:16';
  const curLang = session.language || 'auto';
  const dur = session.targetDuration || 'auto';
  const isSubtitleOnly = session.mode === 'subtitle_only';
  const fl = session.framingLayout || (session.splitMode ? 'streamer_split' : 'standard');

  return Markup.inlineKeyboard([
    // Row 0: Mode Switcher
    [
      Markup.button.callback(
        isSubtitleOnly ? '📝 Mode: Subtitle Saja (Full Video)' : '⚡ Mode: AI Clipper (Cari Klip Viral)',
        'toggle_mode'
      ),
    ],
    // Row 1: Language
    [
      Markup.button.callback(curLang === 'auto' ? '✅ 🌐 Auto' : '🌐 Auto', 'set_lang_auto'),
      Markup.button.callback(curLang === 'id' ? '✅ 🇮🇩 Indonesia' : '🇮🇩 Indonesia', 'set_lang_id'),
      Markup.button.callback(curLang === 'en' ? '✅ 🇺🇸 English' : '🇺🇸 English', 'set_lang_en'),
    ],
    // Row 2: Ratio
    [
      Markup.button.callback(isVertical ? '✅ 📱 9:16 Vertical' : '📱 9:16 Vertical', 'set_ratio_9:16'),
      Markup.button.callback(!isVertical ? '✅ 🖥️ 16:9 Landscape' : '🖥️ 16:9 Landscape', 'set_ratio_16:9'),
    ],
    // Row 3: Framing & Layout Options
    [
      Markup.button.callback(fl === 'standard' ? '✅ 📱 Standar' : '📱 Standar', 'set_framing_standard'),
      Markup.button.callback(fl === 'streamer_split' ? '✅ 🎮 Gamer Split' : '🎮 Gamer Split', 'set_framing_split'),
    ],
    [
      Markup.button.callback(fl === 'podcast_dynamic' ? '✅ 🎙️ Podcast Multi-Grid' : '🎙️ Podcast Multi-Grid', 'set_framing_podcast_dynamic'),
      Markup.button.callback(fl === 'podcast_speaker' ? '✅ 🎯 Speaker Tracking' : '🎯 Speaker Tracking', 'set_framing_podcast_speaker'),
    ],
    // Row 4: Detail options if gamer split
    fl === 'streamer_split'
      ? [
          Markup.button.callback(
            session.gameplayCropMode === 'blur' ? '✅ 🌫️ Game Blur' : '🌫️ Game Blur',
            'set_gameplay_crop_blur'
          ),
          Markup.button.callback(
            session.gameplayCropMode === 'center' ? '✅ 🎯 Game Full' : '🎯 Game Full',
            'set_gameplay_crop_center'
          ),
        ]
      : (fl === 'standard' && isVertical
        ? [
            Markup.button.callback(
              session.cropMode === 'blur' ? '✅ 🌫️ Blur Stack' : '🌫️ Blur Stack',
              'set_crop_blur'
            ),
            Markup.button.callback(
              session.cropMode === 'center' ? '✅ 🎯 Center Crop' : '🎯 Center Crop',
              'set_crop_center'
            ),
          ]
        : []),
    // Row 5A: Kinetic Subtitles (Viral / Gen-Z Presets)
    [
      Markup.button.callback(session.style === 'hormozi' ? '✅ Hormozi' : 'Hormozi', 'set_style_hormozi'),
      Markup.button.callback(session.style === 'beast' ? '✅ 💥 Beast' : '💥 Beast', 'set_style_beast'),
      Markup.button.callback(session.style === 'tiktok_bounce' ? '✅ 🎵 TikTok' : '🎵 TikTok', 'set_style_tiktok_bounce'),
      Markup.button.callback(session.style === 'retro_fire' ? '✅ 🔥 Fire' : '🔥 Fire', 'set_style_retro_fire'),
    ],
    // Row 5B: Kinetic Subtitles (Clean / Neon Presets)
    [
      Markup.button.callback(session.style === 'neon_glow' ? '✅ ⚡ Neon' : '⚡ Neon', 'set_style_neon_glow'),
      Markup.button.callback(session.style === 'lime' ? '✅ 🟢 Lime' : '🟢 Lime', 'set_style_lime'),
      Markup.button.callback(session.style === 'cyan' ? '✅ 🔵 Cyan' : '🔵 Cyan', 'set_style_cyan'),
      Markup.button.callback(session.style === 'minimal' ? '✅ ⚪ Minimal' : '⚪ Minimal', 'set_style_minimal'),
    ],
    // Row 6: Toggles: Watermark, Hook Card, Voiceover
    [
      Markup.button.callback(session.enableWatermark ? '✅ 🏷️ Watermark: ON' : '⚪ 🏷️ Watermark: OFF', 'toggle_watermark'),
      Markup.button.callback(session.enableHookCard !== false ? '✅ 🖼️ Card: ON' : '⚪ 🖼️ Card: OFF', 'toggle_hook_card'),
      Markup.button.callback(session.enableHookVoiceover !== false ? '✅ 🎙️ VO: ON' : '⚪ 🎙️ VO: OFF', 'toggle_voiceover'),
    ],
    // Row 7: Channel Attribution
    [
      Markup.button.callback(
        session.sourceChannelName ? `📺 CR: ${escapeHtml(session.sourceChannelName).slice(0, 16)}...` : '📺 Set Channel Attribution (CR)',
        'input_channel_request'
      ),
    ],
    // Row 8: Target Duration (if clipper mode)
    !isSubtitleOnly
      ? [
          Markup.button.callback(dur === 'auto' ? '✅ ✨ Auto' : '✨ Auto', 'set_dur_auto'),
          Markup.button.callback(dur === '30s' ? '✅ ⚡ 30s' : '⚡ 30s', 'set_dur_30s'),
          Markup.button.callback(dur === '60s' ? '✅ ⏱️ 1m' : '⏱️ 1m', 'set_dur_60s'),
          Markup.button.callback(dur === '120s' ? '✅ 🎬 2m' : '🎬 2m', 'set_dur_120s'),
        ]
      : [],
    // Row 9: Custom Prompt button
    session.customPrompt
      ? [
          Markup.button.callback('✏️ Ganti Prompt AI', 'prompt_input_request'),
          Markup.button.callback('❌ Hapus Prompt', 'prompt_clear'),
        ]
      : [
          Markup.button.callback('✏️ Tambah Prompt / Fokus AI (Opsional)', 'prompt_input_request'),
        ],
    // Row 9.5: Direct Render Toggle
    [
      Markup.button.callback(
        session.directRender ? '✅ ⚡ Langsung Render: ON' : '⚪ ⚡ Langsung Render: OFF',
        'toggle_direct_render'
      ),
    ],
    // Row 10: Action button
    [Markup.button.callback(isSubtitleOnly ? '🚀 Mulai Transkripsi & Siapkan Subtitle' : '🚀 Mulai Ingest & Temukan Klip Viral', 'action_process')],
  ].filter((row) => row.length > 0));
}

async function executeVideoProcessing(ctx: any, session: UserSession) {
  const chatId = ctx.chat?.id;
  if (!chatId) return;

  const statusMsg = await ctx.reply(
    session.sourceType === 'upload' ? '⏳ Menyiapkan pipeline video upload...' : '⏳ Menyiapkan pipeline video YouTube...'
  );

  let lastEditTime = 0;
  const updateMsg = async (htmlText: string, force = false) => {
    const now = Date.now();
    if (!force && now - lastEditTime < 2000) {
      return; // Skip rapid updates to stay within Telegram API rate limits
    }
    lastEditTime = now;
    try {
      await ctx.telegram.editMessageText(chatId, statusMsg.message_id, undefined, htmlText, {
        parse_mode: 'HTML',
      });
    } catch (e) {}
  };

  let job: ProjectJob | null = null;
  const progressListener = async (updatedJob: ProjectJob) => {
    if (updatedJob.status === 'downloading') {
      const isUpload = session.sourceType === 'upload';
      const label = isUpload ? '📁 <b>Validasi & persiapan file video...</b>' : '📥 <b>Mengunduh video YouTube & ekstraksi audio...</b>';
      await updateMsg(`${label} (${updatedJob.progress}%)\n<i>${escapeHtml(updatedJob.stageMessage)}</i>`);
    } else if (updatedJob.status === 'transcribing') {
      await updateMsg(`🎙️ <b>Transkripsi kata Deepgram Nova-3 [${(session.language || 'auto').toUpperCase()}]...</b> (${updatedJob.progress}%)`);
    } else if (updatedJob.status === 'analyzing') {
      await updateMsg(`🧠 <b>Menganalisis momen viral dengan Claude Sonnet (Bedrock)...</b> (${updatedJob.progress}%)`);
    }
  };

  try {
    job = jobManager.createJob(session.url, session.language || 'auto', {
      sourceType: session.sourceType,
      localFilePath: session.localFilePath,
      originalFileName: session.originalFileName,
      mode: session.mode,
      sourceChannelName: session.sourceChannelName,
      customPrompt: session.customPrompt,
      targetDuration: session.targetDuration,
      aspectRatio: session.aspectRatio,
      cropMode: session.cropMode,
      style: session.style,
      splitMode: session.splitMode,
      gameplayCropMode: session.gameplayCropMode,
      autoRender: session.directRender,
      autoRenderOptions: session.directRender ? {
        aspectRatio: session.aspectRatio,
        cropMode: session.cropMode,
        style: session.style,
        splitMode: session.splitMode,
        gameplayCropMode: session.gameplayCropMode,
        framingLayout: session.framingLayout,
        enableWatermark: session.enableWatermark,
        enableHookCard: session.enableHookCard,
        enableHookVoiceover: session.enableHookVoiceover,
        clippingAccountName: session.clippingAccountName,
        sourceCreditText: session.sourceChannelName,
      } : undefined,
    });

    // Listen to progress events
    jobManager.on(`progress:${job.id}`, progressListener);

    // Execute background video ingestion
    await jobManager.processVideo(job.id);

    const completedJob = jobManager.getJob(job.id);
    if (!completedJob || completedJob.status === 'error' || completedJob.clips.length === 0) {
      return await updateMsg(`❌ <b>Gagal memproses video:</b> ${escapeHtml(completedJob?.error || 'Tidak ada momen viral yang terdeteksi')}`, true);
    }

    // Delete progress message
    await ctx.telegram.deleteMessage(chatId, statusMsg.message_id).catch(() => {});

    // If direct render is enabled, automatically render the top clip first
    if (session.directRender && completedJob.clips.length > 0) {
      await ctx.replyWithHTML(
        `⚡ <b>Langsung Render Aktif!</b>\nOtomatis merender klip #1: "<b>${escapeHtml(completedJob.clips[0].title)}</b>"...`
      );
      await handleRenderAndSendClip(ctx, completedJob.id, completedJob.clips[0].id);
    }

    // Send Interactive Clips Result Menu
    await sendClipsMenu(ctx, completedJob, session);

  } catch (err: any) {
    console.error('Telegram job error:', err);
    await updateMsg(`❌ Terjadi kesalahan: ${escapeHtml(err.message)}`, true);
  } finally {
    if (job) {
      jobManager.removeListener(`progress:${job.id}`, progressListener);
    }
  }
}

async function sendClipsMenu(ctx: any, job: ProjectJob, session?: UserSession) {
  const clips = job.clips;
  const videoTitle = job.metadata?.title || 'YouTube Video';

  let text = `🎉 <b>Ditemukan ${clips.length} Momen Viral Berkualitas Tinggi!</b>\n` +
    `📺 <b>Video:</b> <i>${escapeHtml(videoTitle)}</i>\n\n`;

  if (job.customPrompt) {
    text += `🎯 <b>Fokus AI:</b> "<i>${escapeHtml(job.customPrompt)}</i>"\n\n`;
  }

  clips.forEach((c, idx) => {
    text += `<b>${idx + 1}️⃣ ${escapeHtml(c.title)}</b>\n` +
      `⏱️ <b>Durasi:</b> ${c.duration}s [${formatTime(c.start_time)} - ${formatTime(c.end_time)}] · 🔥 <b>Score:</b> ${c.viral_score}/100\n` +
      `🎯 <b>Hook:</b> "<i>${escapeHtml(c.hook)}</i>"\n` +
      `💡 <b>Kenapa Viral:</b> ${escapeHtml(c.virality_reason)}\n` +
      `🏷️ <code>${c.hashtags.join(' ')}</code>\n\n`;
  });

  text += `👇 <i>Pilih klip di bawah ini untuk langsung merender dan menerima video MP4 lengkap dengan subtitle kinetik:</i>`;

  const buttons: any[] = [
    [Markup.button.callback('✂️ Potong Menit Sendiri (Custom Range)', `custom_range_req:${job.id}`)],
    ...clips.map((c, idx) => [
      Markup.button.callback(
        `🎬 Render & Kirim Klip #${idx + 1} (${c.duration}s · Score ${c.viral_score})`,
        `render_clip:${job.id}:${c.id}`
      ),
    ]),
  ];

  if (clips.length > 1) {
    buttons.push([Markup.button.callback(`⚡ Render Semua ${clips.length} Klip Sekaligus`, `render_all:${job.id}`)]);
  }

  buttons.push([Markup.button.callback('📜 Buka Riwayat Proyek', 'action_history')]);

  await ctx.replyWithHTML(text, Markup.inlineKeyboard(buttons));
}

async function handleRenderAndSendClip(ctx: any, jobId: string, clipId: string) {
  const userId = ctx.from.id;
  const session = userSessions.get(userId);

  let job = jobManager.getJob(jobId);
  if (!job) {
    job = await jobManager.getJobAsync(jobId);
  }
  if (!job) {
    return ctx.reply('Data proyek tidak ditemukan.');
  }

  const clip = job.clips.find((c) => c.id === clipId);
  if (!clip) {
    return ctx.reply('Klip tidak ditemukan.');
  }

  const aspectRatio = (session?.aspectRatio || job.aspectRatio || '9:16') as '9:16' | '16:9';
  const cropMode = (session?.cropMode || job.cropMode || 'blur') as 'blur' | 'center';
  const style = (session?.style || job.style || 'hormozi') as SubtitleStylePreset;
  const splitMode = session?.splitMode !== undefined ? session.splitMode : (job.splitMode ?? false);
  const gameplayCropMode = (session?.gameplayCropMode || job.gameplayCropMode || 'blur') as 'blur' | 'center';
  const framingLayout = session?.framingLayout || (splitMode ? 'streamer_split' : 'standard');

  let layoutNotice = '';
  if (framingLayout === 'podcast_dynamic') layoutNotice = ' (🎙️ Podcast Multi-Grid)';
  else if (framingLayout === 'podcast_speaker') layoutNotice = ' (🎯 Active Speaker Tracking)';
  else if (splitMode || framingLayout === 'streamer_split') layoutNotice = ' (🎮 Face Split 1/3+2/3)';

  const progressMsg = await ctx.replyWithHTML(
    `✂️ <b>Sedang merender "${escapeHtml(clip.title)}"...</b>\n` +
    `• Rasio: <code>${aspectRatio}</code>${layoutNotice}\n` +
    `• Subtitle: <code>${style.toUpperCase()}</code>\n` +
    `• Menerapkan FFmpeg kinetic subtitles & video compositor...`
  );

  let lastProgressEdit = 0;
  let lastProgressPct = -1;

  const renderProgressListener = async ({ progress, stage }: { progress: number; stage: string }) => {
    const now = Date.now();
    if ((now - lastProgressEdit >= 2500 && Math.abs(progress - lastProgressPct) >= 5) || progress >= 98) {
      lastProgressEdit = now;
      lastProgressPct = progress;
      const bar = renderProgressBar(progress);
      const text = `✂️ <b>Sedang merender "${escapeHtml(clip.title)}"...</b>\n` +
        `• Rasio: <code>${aspectRatio}</code>${layoutNotice}\n` +
        `• Subtitle: <code>${style.toUpperCase()}</code>\n\n` +
        `<b>[${bar}] ${progress}%</b>\n` +
        `<i>${escapeHtml(stage || 'Menerapkan efek & render video...')}</i>`;
      try {
        await ctx.telegram.editMessageText(ctx.chat!.id, progressMsg.message_id, undefined, text, {
          parse_mode: 'HTML',
        });
      } catch (e) {}
    }
  };

  jobManager.on(`renderProgress:${job.id}:${clip.id}`, renderProgressListener);

  try {
    const rendered = await jobManager.renderClipSegment(
      job.id,
      clip.id,
      aspectRatio,
      cropMode,
      style,
      {
        splitMode: framingLayout === 'streamer_split' || splitMode,
        gameplayCropMode,
        framingLayout,
        enableWatermark: session?.enableWatermark,
        enableHookCard: session?.enableHookCard,
        enableHookVoiceover: session?.enableHookVoiceover,
        clippingAccountName: session?.clippingAccountName,
        sourceCreditText: session?.sourceChannelName,
      }
    );

    if (fs.existsSync(rendered.outputPath)) {
      const caption = `🎬 <b>${escapeHtml(clip.title)}</b>\n\n` +
        `🔥 <b>Viral Score:</b> ${clip.viral_score}/100\n` +
        `⏱️ <b>Durasi:</b> ${clip.duration}s [${formatTime(clip.start_time)} - ${formatTime(clip.end_time)}]\n` +
        `🎯 <b>Hook:</b> "<i>${escapeHtml(clip.hook)}</i>"\n\n` +
        `💡 <b>Kenapa Viral:</b> ${escapeHtml(clip.virality_reason)}\n\n` +
        `🏷️ ${clip.hashtags.join(' ')}`;

      // Build extra options for other clips
      const otherButtons = job.clips
        .filter((c) => c.id !== clip.id)
        .map((c) => [
          Markup.button.callback(`🎬 Render Klip Lain: ${escapeHtml(c.title).slice(0, 24)}...`, `render_clip:${job.id}:${c.id}`),
        ]);
      otherButtons.push([Markup.button.callback('📜 Lihat Semua Proyek', 'action_history')]);

      await ctx.replyWithVideo(
        { source: rendered.outputPath },
        {
          caption: caption.slice(0, 1024),
          parse_mode: 'HTML',
          supports_streaming: true,
          reply_markup: { inline_keyboard: otherButtons },
        }
      );

      await ctx.telegram.deleteMessage(ctx.chat!.id, progressMsg.message_id).catch(() => {});
    } else {
      throw new Error('File hasil render tidak ditemukan di storage.');
    }
  } catch (err: any) {
    console.error('Render clip error:', err);
    await ctx.reply(`❌ Gagal merender klip: ${err.message}`);
  } finally {
    jobManager.removeListener(`renderProgress:${job.id}:${clip.id}`, renderProgressListener);
  }
}

async function handleRenderAllClips(ctx: any, jobId: string) {
  let job = jobManager.getJob(jobId);
  if (!job) {
    job = await jobManager.getJobAsync(jobId);
  }
  if (!job) return ctx.reply('Proyek tidak ditemukan.');

  await ctx.reply(`⚡ Memulai proses render untuk seluruh ${job.clips.length} klip secara berurutan...`);

  for (const clip of job.clips) {
    await handleRenderAndSendClip(ctx, jobId, clip.id);
  }

  await ctx.reply('✅ Seluruh klip telah berhasil di-render dan dikirimkan!');
}

async function handleSendExistingClip(ctx: any, jobId: string, renderKey: string) {
  let job = jobManager.getJob(jobId);
  if (!job) {
    job = await jobManager.getJobAsync(jobId);
  }
  if (!job) return ctx.reply('Data proyek tidak ditemukan.');

  let renderedFile = path.resolve(process.cwd(), 'data', 'clips', `${job.id}_${renderKey}.mp4`);
  if (!fs.existsSync(renderedFile)) {
    // Try sanitized key with hyphen instead of colon (e.g. 9-16) or vice versa
    const altKey = renderKey.includes(':') ? renderKey.replace(/:/g, '-') : renderKey.replace(/9-16/g, '9:16');
    const altFile = path.resolve(process.cwd(), 'data', 'clips', `${job.id}_${altKey}.mp4`);
    if (fs.existsSync(altFile)) {
      renderedFile = altFile;
    }
  }

  if (!fs.existsSync(renderedFile)) {
    return ctx.reply('File video klip tidak ditemukan di server.');
  }

  await ctx.replyWithVideo(
    { source: renderedFile },
    {
      caption: `🎬 <b>${escapeHtml(job.metadata?.title || 'Klip Video')}</b>\nRender Key: <code>${renderKey}</code>`,
      parse_mode: 'HTML',
      supports_streaming: true,
    }
  );
}

async function handleShowHistory(ctx: any) {
  const allJobs = jobManager.getAllJobs();
  const validJobs = allJobs.filter((j) => j.status === 'ready' || (j.clips && j.clips.length > 0));

  if (validJobs.length === 0) {
    return ctx.reply(
      '📜 <b>Belum ada riwayat klip video di database.</b>\n\n' +
      'Kirimkan tautan YouTube di chat ini untuk membuat klip video pertama Anda!',
      { parse_mode: 'HTML' }
    );
  }

  let text = `📜 <b>Riwayat Proyek & Klip Video (Tersimpan di Database):</b>\n\n`;

  const buttons: any[] = [];
  const displayLimit = Math.min(6, validJobs.length);

  for (let i = 0; i < displayLimit; i++) {
    const job = validJobs[i];
    const title = job.metadata?.title || 'YouTube Video';
    const clipsCount = job.clips?.length || 0;
    const renderedCount = Object.keys(job.renderedClips || {}).length;
    const durStr = job.metadata?.duration ? formatTime(job.metadata.duration) : '-';

    text += `<b>${i + 1}️⃣ ${escapeHtml(title)}</b>\n` +
      `⏱️ Durasi: ${durStr} · ✂️ ${clipsCount} Klip Terdeteksi · 🎬 ${renderedCount} Video Rendered\n\n`;

    buttons.push([
      Markup.button.callback(`📁 Buka Proyek #${i + 1}: ${title.slice(0, 24)}...`, `view_job:${job.id}`),
    ]);
  }

  await ctx.replyWithHTML(text, Markup.inlineKeyboard(buttons));
}

async function handleShowProjectDetails(ctx: any, jobId: string) {
  let job = jobManager.getJob(jobId);
  if (!job) {
    job = await jobManager.getJobAsync(jobId);
  }
  if (!job) return ctx.reply('Proyek tidak ditemukan.');

  const clips = job.clips || [];
  const title = job.metadata?.title || 'YouTube Video';
  const renderedKeys = Object.keys(job.renderedClips || {});

  let text = `📁 <b>Detail Proyek:</b>\n` +
    `📺 <b>Judul:</b> <i>${escapeHtml(title)}</i>\n` +
    `⏱️ <b>Durasi Asli:</b> ${job.metadata?.duration ? formatTime(job.metadata.duration) : '-'}\n` +
    `✂️ <b>Total Klip Viral:</b> ${clips.length}\n` +
    `🎬 <b>Video Rendered:</b> ${renderedKeys.length}\n\n`;

  const buttons: any[] = [];

  clips.forEach((c, idx) => {
    text += `<b>${idx + 1}. ${escapeHtml(c.title)}</b>\n` +
      `⏱️ ${c.duration}s · 🔥 Score: ${c.viral_score}/100\n` +
      `🎯 "<i>${escapeHtml(c.hook)}</i>"\n\n`;

    // Check if this clip has an existing rendered MP4
    const existingKey = renderedKeys.find((k) => k.startsWith(c.id));
    if (existingKey) {
      buttons.push([
        Markup.button.callback(`▶️ Kirim Video Klip #${idx + 1} (Tersedia)`, `send_rendered:${job.id}:${existingKey}`),
      ]);
    } else {
      buttons.push([
        Markup.button.callback(`✂️ Render Klip #${idx + 1} (${c.duration}s)`, `render_clip:${job.id}:${c.id}`),
      ]);
    }
  });

  buttons.push([Markup.button.callback('🔙 Kembali ke Daftar History', 'action_history')]);

  await ctx.replyWithHTML(text, Markup.inlineKeyboard(buttons));
}

async function handleSendDemo(ctx: any) {
  const clipsDir = path.resolve(process.cwd(), 'data', 'clips');
  const demoFile = path.resolve(clipsDir, 'demo_podcast_clip-1_9:16_blur_hormozi.mp4');

  if (!fs.existsSync(demoFile)) {
    return ctx.reply('Sampel demo belum dibuat. Buka dashboard di browser terlebih dahulu atau kirimkan link YouTube.');
  }

  await ctx.replyWithVideo(
    { source: demoFile },
    {
      caption: `🎬 <b>The Brutal Truth About Hard Work (Sampel Demo)</b>\n\n` +
        `🔥 <b>Viral Score:</b> 96/100\n` +
        `🎯 <b>Hook:</b> "If you are working on the wrong vehicle, no amount of hard work will save you."\n\n` +
        `💡 <b>Kenapa Viral:</b> Membuka dengan curiosity gap dan kontradiksi terhadap hustle culture tradisional, memicu shareability tinggi.\n\n` +
        `🏷️ #business #mindset #success #leverage #viralshorts`,
      parse_mode: 'HTML',
      supports_streaming: true,
    }
  );
}
