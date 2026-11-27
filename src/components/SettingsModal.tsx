import React, { useState, useEffect } from 'react';
import { X, Key, ShieldCheck, AlertCircle, Save, Sparkles, Cpu, Check, HelpCircle, Image, Mic, MessageSquare, Upload } from 'lucide-react';
import { testDeepgramKey, testBedrock, saveConfig, uploadWatermarkLogo } from '../services/api';
import { AppConfig } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: AppConfig | null;
  onConfigSaved: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  config,
  onConfigSaved,
}) => {
  const [deepgramKey, setDeepgramKey] = useState('');
  const [bedrockApiUrl, setBedrockApiUrl] = useState('https://api.bedrock.com.de/v1/messages');
  const [bedrockCloudApiKey, setBedrockCloudApiKey] = useState('');
  const [bedrockModel, setBedrockModel] = useState('claude-sonnet-5-5');
  const [awsRegion, setAwsRegion] = useState('us-east-1');
  const [awsAccessKeyId, setAwsAccessKeyId] = useState('');
  const [awsSecretAccessKey, setAwsSecretAccessKey] = useState('');
  const [bedrockModelId, setBedrockModelId] = useState('anthropic.claude-3-5-sonnet-20241022-v2:0');
  const [anthropicKey, setAnthropicKey] = useState('');
  const [minimaxApiKey, setMinimaxApiKey] = useState('');
  const [minimaxApiUrl, setMinimaxApiUrl] = useState('https://api.minimax.io/v1/chat/completions');
  const [minimaxModel, setMinimaxModel] = useState('MiniMax-Text-01');
  const [enableHybridHighlight, setEnableHybridHighlight] = useState(true);
  const [telegramToken, setTelegramToken] = useState('');
  const [telegramAllowed, setTelegramAllowed] = useState('');

  // Watermark & Branding States
  const [enableWatermark, setEnableWatermark] = useState(false);
  const [watermarkUrl, setWatermarkUrl] = useState('');
  const [isUploadingWm, setIsUploadingWm] = useState(false);
  const [enableHookCard, setEnableHookCard] = useState(true);
  const [enableHookVoiceover, setEnableHookVoiceover] = useState(true);
  const [clippingAccountName, setClippingAccountName] = useState('@klipstudio_id');
  const [voiceGender, setVoiceGender] = useState<'male' | 'female'>('male');
  const [enableSourceAttribution, setEnableSourceAttribution] = useState(true);

  const [deepgramTestStatus, setDeepgramTestStatus] = useState<{ loading?: boolean; success?: boolean; msg?: string } | null>(null);
  const [bedrockTestStatus, setBedrockTestStatus] = useState<{ loading?: boolean; success?: boolean; msg?: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    if (config) {
      if (config.bedrockApiUrl) setBedrockApiUrl(config.bedrockApiUrl);
      if (config.bedrockModel) setBedrockModel(config.bedrockModel);
      setAwsRegion(config.awsRegion || 'us-east-1');
      setBedrockModelId(config.bedrockModelId || 'anthropic.claude-3-5-sonnet-20241022-v2:0');
      if (config.minimaxApiUrl) setMinimaxApiUrl(config.minimaxApiUrl);
      if (config.minimaxModel) setMinimaxModel(config.minimaxModel);
      if (config.enableHybridHighlight !== undefined) setEnableHybridHighlight(config.enableHybridHighlight);
      if (config.enableWatermark !== undefined) setEnableWatermark(config.enableWatermark);
      if (config.watermarkUrl) setWatermarkUrl(config.watermarkUrl);
      if (config.enableHookCard !== undefined) setEnableHookCard(config.enableHookCard);
      if (config.enableHookVoiceover !== undefined) setEnableHookVoiceover(config.enableHookVoiceover);
      if (config.clippingAccountName) setClippingAccountName(config.clippingAccountName);
      if (config.voiceGender) setVoiceGender(config.voiceGender);
      if (config.enableSourceAttribution !== undefined) setEnableSourceAttribution(config.enableSourceAttribution);
    }
  }, [config]);

  if (!isOpen) return null;

  const handleTestDeepgram = async () => {
    setDeepgramTestStatus({ loading: true });
    try {
      const res = await testDeepgramKey(deepgramKey);
      setDeepgramTestStatus({ loading: false, success: res.success, msg: res.message });
    } catch (err: any) {
      setDeepgramTestStatus({ loading: false, success: false, msg: err.message });
    }
  };

  const handleTestBedrock = async () => {
    setBedrockTestStatus({ loading: true });
    try {
      const res = await testBedrock({
        bedrockApiUrl,
        bedrockCloudApiKey,
        bedrockModel,
        awsRegion,
        awsAccessKeyId,
        awsSecretAccessKey,
        bedrockModelId,
        anthropicApiKey: anthropicKey,
      });
      setBedrockTestStatus({ loading: false, success: res.success, msg: res.message });
    } catch (err: any) {
      setBedrockTestStatus({ loading: false, success: false, msg: err.message });
    }
  };

  const handleWatermarkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setIsUploadingWm(true);
      try {
        const res = await uploadWatermarkLogo(file);
        setWatermarkUrl(res.watermarkUrl);
        setEnableWatermark(true);
        onConfigSaved();
      } catch (err: any) {
        alert(`Gagal mengunggah logo: ${err.message}`);
      } finally {
        setIsUploadingWm(false);
      }
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const updates: Record<string, any> = {
        awsRegion,
        bedrockModelId,
        bedrockApiUrl,
        bedrockModel,
        minimaxApiUrl,
        minimaxModel,
        enableHybridHighlight,
        enableWatermark,
        enableHookCard,
        enableHookVoiceover,
        clippingAccountName: clippingAccountName.trim() || '@klipstudio_id',
        voiceGender,
        enableSourceAttribution,
      };
      if (deepgramKey.trim()) updates.deepgramApiKey = deepgramKey.trim();
      if (bedrockCloudApiKey.trim()) updates.bedrockCloudApiKey = bedrockCloudApiKey.trim();
      if (awsAccessKeyId.trim()) updates.awsAccessKeyId = awsAccessKeyId.trim();
      if (awsSecretAccessKey.trim()) updates.awsSecretAccessKey = awsSecretAccessKey.trim();
      if (anthropicKey.trim()) updates.anthropicApiKey = anthropicKey.trim();
      if (minimaxApiKey.trim()) updates.minimaxApiKey = minimaxApiKey.trim();
      if (telegramToken.trim()) updates.telegramBotToken = telegramToken.trim();
      if (telegramAllowed.trim()) updates.telegramAllowedUsers = telegramAllowed.trim();

      await saveConfig(updates);
      setSaveSuccess(true);
      onConfigSaved();
      setTimeout(() => {
        setSaveSuccess(false);
        onClose();
      }, 900);
    } catch (err) {
      console.error('Failed to save config:', err);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn">
      <div className="bg-studio-canvas border border-studio-subtle rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-studio-lg p-6 space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-studio-subtle pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-studio-surface border border-studio-subtle flex items-center justify-center text-studio-gold">
              <Key className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-studio-text tracking-tight">API Engine Configuration</h2>
              <p className="text-xs text-studio-muted">Deepgram Transcription & AWS Bedrock Claude Sonnet</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-studio-muted hover:text-studio-text flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Info banner about zero-friction fallback */}
        <div className="p-3.5 rounded-lg bg-studio-surface/60 border border-studio-subtle text-xs text-studio-muted flex items-start gap-2.5 leading-relaxed">
          <HelpCircle className="w-4 h-4 text-studio-gold flex-shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-studio-text">No keys handy? </span>
            KlipStudio includes an intelligent built-in heuristic viral analyzer and sample audio engine. You can test and render videos immediately even with empty credentials!
          </div>
        </div>

        {/* Section 1: Deepgram API */}
        <div className="space-y-3 p-4 rounded-xl bg-studio-surface/40 border border-studio-subtle">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-studio-cyan" />
              <label className="text-xs font-mono uppercase font-bold text-studio-text">
                Deepgram Nova-3 API Key
              </label>
            </div>
            {config?.hasDeepgramKey && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-studio-cyan/10 border border-studio-cyan/30 text-studio-cyan">
                Active Key Saved
              </span>
            )}
          </div>

          <p className="text-[11px] text-studio-muted leading-tight">
            Powers ultra-fast speech-to-text with precise word-level timestamps used for synced kinetic subtitles.
          </p>

          <div className="flex gap-2">
            <input
              type="password"
              value={deepgramKey}
              onChange={(e) => setDeepgramKey(e.target.value)}
              placeholder={config?.hasDeepgramKey ? '•••••••••••••••••••••••• (Leave blank to keep current)' : 'Enter Deepgram Token (e.g. 4a8b...)'}
              className="flex-1 px-3 py-2 bg-studio-surface border border-studio-subtle rounded-lg text-xs font-mono text-studio-text placeholder-studio-muted/60 focus:outline-none focus:border-studio-cyan"
            />
            <button
              type="button"
              onClick={handleTestDeepgram}
              disabled={deepgramTestStatus?.loading}
              className="px-3 py-2 rounded-lg bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-xs font-mono text-studio-text transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              {deepgramTestStatus?.loading ? 'Pinging...' : 'Test Key'}
            </button>
          </div>

          {deepgramTestStatus && (
            <div
              className={`text-[11px] font-mono p-2 rounded flex items-center gap-2 ${
                deepgramTestStatus.success
                  ? 'bg-emerald-950/40 border border-emerald-500/30 text-emerald-300'
                  : 'bg-red-950/40 border border-red-500/30 text-red-300'
              }`}
            >
              {deepgramTestStatus.success ? (
                <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 text-red-400" />
              )}
              <span>{deepgramTestStatus.msg}</span>
            </div>
          )}
        </div>

        {/* Section 2: Bedrock Claude Sonnet API */}
        <div className="space-y-3 p-4 rounded-xl bg-studio-surface/40 border border-studio-subtle">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-studio-gold" />
              <label className="text-xs font-mono uppercase font-bold text-studio-text">
                Bedrock Claude Sonnet API
              </label>
            </div>
            {(config?.hasBedrockCloudKey || config?.hasBedrockCredentials) && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-studio-gold/10 border border-studio-gold/30 text-studio-gold">
                Credentials Active
              </span>
            )}
          </div>

          <p className="text-[11px] text-studio-muted leading-tight">
            Menganalisis momen viral, kalimat hook retensi 3 detik pertama, dan skor virality.
          </p>

          {/* Primary Option: Bedrock Cloud API Key (api.bedrock.com.de) */}
          <div className="space-y-2 p-3 rounded-lg bg-studio-surface/70 border border-studio-gold/30">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-mono font-bold text-studio-gold flex items-center gap-1.5">
                <span>🔑 Bedrock Cloud API Key (x-api-key)</span>
              </label>
              <span className="text-[10px] text-studio-muted font-mono">Disarankan</span>
            </div>
            <input
              type="password"
              value={bedrockCloudApiKey}
              onChange={(e) => setBedrockCloudApiKey(e.target.value)}
              placeholder={config?.hasBedrockCloudKey ? '•••••••••••••••••••••••••••••••• (Leave blank to keep current)' : 'Masukkan Bedrock API Key Anda'}
              className="w-full px-3 py-2 bg-studio-surface border border-studio-subtle rounded-lg text-xs font-mono text-studio-text placeholder-studio-muted/60 focus:outline-none focus:border-studio-gold"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <div>
                <label className="text-[10px] font-mono text-studio-muted mb-0.5 block">Endpoint URL</label>
                <input
                  type="text"
                  value={bedrockApiUrl}
                  onChange={(e) => setBedrockApiUrl(e.target.value)}
                  placeholder="https://api.bedrock.com.de/v1/messages"
                  className="w-full px-2.5 py-1.5 bg-studio-surface border border-studio-subtle rounded text-[11px] font-mono text-studio-text focus:outline-none focus:border-studio-gold"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono text-studio-muted mb-0.5 block">Model</label>
                <input
                  type="text"
                  value={bedrockModel}
                  onChange={(e) => setBedrockModel(e.target.value)}
                  placeholder="claude-sonnet-5-5"
                  className="w-full px-2.5 py-1.5 bg-studio-surface border border-studio-subtle rounded text-[11px] font-mono text-studio-text focus:outline-none focus:border-studio-gold"
                />
              </div>
            </div>
          </div>

          {/* Secondary Option: Official AWS Bedrock IAM Credentials */}
          <details className="text-xs text-studio-muted pt-1">
            <summary className="cursor-pointer hover:text-studio-text font-mono text-[11px] select-none py-1">
              ▸ Atau gunakan Kredensial Resmi AWS IAM (Opsional)
            </summary>
            <div className="space-y-2 mt-2 p-3 rounded-lg bg-studio-surface/30 border border-studio-subtle/50">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-mono text-studio-muted mb-1 block">AWS Region</label>
                  <input
                    type="text"
                    value={awsRegion}
                    onChange={(e) => setAwsRegion(e.target.value)}
                    placeholder="us-east-1"
                    className="w-full px-2.5 py-1.5 bg-studio-surface border border-studio-subtle rounded text-xs font-mono text-studio-text focus:outline-none focus:border-studio-gold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono text-studio-muted mb-1 block">Bedrock Model ID</label>
                  <input
                    type="text"
                    value={bedrockModelId}
                    onChange={(e) => setBedrockModelId(e.target.value)}
                    placeholder="anthropic.claude-3-5-sonnet-20241022-v2:0"
                    className="w-full px-2.5 py-1.5 bg-studio-surface border border-studio-subtle rounded text-xs font-mono text-studio-text focus:outline-none focus:border-studio-gold"
                  />
                </div>
              </div>
              <input
                type="password"
                value={awsAccessKeyId}
                onChange={(e) => setAwsAccessKeyId(e.target.value)}
                placeholder={config?.hasBedrockCredentials ? '•••••••••••••••••••• (Saved)' : 'AWS Access Key ID'}
                className="w-full px-2.5 py-1.5 bg-studio-surface border border-studio-subtle rounded text-xs font-mono text-studio-text focus:outline-none focus:border-studio-gold"
              />
              <input
                type="password"
                value={awsSecretAccessKey}
                onChange={(e) => setAwsSecretAccessKey(e.target.value)}
                placeholder={config?.hasBedrockCredentials ? '•••••••••••••••••••••••• (Saved)' : 'AWS Secret Access Key'}
                className="w-full px-2.5 py-1.5 bg-studio-surface border border-studio-subtle rounded text-xs font-mono text-studio-text focus:outline-none focus:border-studio-gold"
              />
            </div>
          </details>

          {/* Tertiary Option: Direct Anthropic API Key */}
          <details className="text-xs text-studio-muted">
            <summary className="cursor-pointer hover:text-studio-text font-mono text-[11px] select-none py-1">
              ▸ Atau gunakan Anthropic Direct API Key (sk-ant-...)
            </summary>
            <div className="mt-2">
              <input
                type="password"
                value={anthropicKey}
                onChange={(e) => setAnthropicKey(e.target.value)}
                placeholder={config?.hasAnthropicKey ? '•••••••••••••••• (Saved)' : 'sk-ant-api03-...'}
                className="w-full px-3 py-2 bg-studio-surface border border-studio-subtle rounded-lg text-xs font-mono text-studio-text placeholder-studio-muted/60 focus:outline-none focus:border-studio-gold"
              />
            </div>
          </details>

          <div className="pt-1 flex items-center justify-between">
            <button
              type="button"
              onClick={handleTestBedrock}
              disabled={bedrockTestStatus?.loading}
              className="px-3 py-1.5 rounded-lg bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-xs font-mono text-studio-text transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              {bedrockTestStatus?.loading ? 'Menguji API...' : 'Test Connection'}
            </button>
          </div>

          {bedrockTestStatus && (
            <div
              className={`text-[11px] font-mono p-2 rounded flex items-center gap-2 ${
                bedrockTestStatus.success
                  ? 'bg-emerald-950/40 border border-emerald-500/30 text-emerald-300'
                  : 'bg-red-950/40 border border-red-500/30 text-red-300'
              }`}
            >
              {bedrockTestStatus.success ? (
                <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 text-red-400" />
              )}
              <span>{bedrockTestStatus.msg}</span>
            </div>
          )}
        </div>

        {/* Section 2B: Hybrid AI Highlight Detection & MiniMax Vision */}
        <div className="space-y-3 p-4 rounded-xl bg-studio-surface/40 border border-studio-subtle">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-studio-gold" />
              <label className="text-xs font-mono uppercase font-bold text-studio-text">
                Hybrid Highlight + MiniMax Vision
              </label>
            </div>
            {config?.hasMinimaxKey ? (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                Vision Active
              </span>
            ) : (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-studio-surface border border-studio-subtle text-studio-muted">
                Audio + Scene Only
              </span>
            )}
          </div>

          <p className="text-[11px] text-studio-muted leading-tight">
            Menggabungkan PySceneDetect, Audio Energy/Emotion Analysis, MiniMax Vision (konteks visual frame), dan Claude Bedrock untuk memilih highlight paling akurat.
          </p>

          <label className="flex items-center gap-2 text-xs text-studio-text cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={enableHybridHighlight}
              onChange={(e) => setEnableHybridHighlight(e.target.checked)}
              className="rounded border-studio-subtle text-studio-gold focus:ring-studio-gold w-3.5 h-3.5 cursor-pointer"
            />
            <span>Aktifkan Hybrid Multimodal Highlight Detection</span>
          </label>

          <div className="space-y-2 pt-1">
            <div>
              <label className="text-[10px] font-mono text-studio-muted mb-1 block">MiniMax Vision API Key (Opsional untuk analisis frame)</label>
              <input
                type="password"
                value={minimaxApiKey}
                onChange={(e) => setMinimaxApiKey(e.target.value)}
                placeholder={config?.hasMinimaxKey ? '•••••••••••••••••••••••••••••••• (Saved)' : 'Masukkan MiniMax API Key...'}
                className="w-full px-3 py-2 bg-studio-surface border border-studio-subtle rounded-lg text-xs font-mono text-studio-text placeholder-studio-muted/60 focus:outline-none focus:border-studio-gold"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-mono text-studio-muted mb-1 block">MiniMax API URL</label>
                <input
                  type="text"
                  value={minimaxApiUrl}
                  onChange={(e) => setMinimaxApiUrl(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-studio-surface border border-studio-subtle rounded text-xs font-mono text-studio-text focus:outline-none focus:border-studio-gold"
                />
              </div>
              <div>
                <label className="text-[10px] font-mono text-studio-muted mb-1 block">MiniMax Vision Model</label>
                <input
                  type="text"
                  value={minimaxModel}
                  onChange={(e) => setMinimaxModel(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-studio-surface border border-studio-subtle rounded text-xs font-mono text-studio-text focus:outline-none focus:border-studio-gold"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Section 3: Telegram Bot Integration */}
        <div className="space-y-3 p-4 rounded-xl bg-studio-surface/40 border border-studio-subtle">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-4 h-4 text-studio-cyan flex items-center justify-center font-bold text-xs">✈️</span>
              <label className="text-xs font-mono uppercase font-bold text-studio-text">
                Telegram Bot Integration
              </label>
            </div>
            {config?.hasTelegramToken && (
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-studio-cyan/10 border border-studio-cyan/30 text-studio-cyan">
                Bot Active
              </span>
            )}
          </div>

          <p className="text-[11px] text-studio-muted leading-tight">
            Kirim link YouTube langsung di chat Telegram untuk otomatis memotong video dan menerima file MP4 siap posting.
          </p>

          <div className="space-y-2">
            <div>
              <label className="text-[10px] font-mono text-studio-muted mb-1 block">Telegram Bot Token (dari @BotFather)</label>
              <input
                type="password"
                value={telegramToken}
                onChange={(e) => setTelegramToken(e.target.value)}
                placeholder={config?.hasTelegramToken ? '•••••••••••••••••••••••••••••••• (Leave blank to keep current)' : '1234567890:ABCdefGhIJKlmNoPQRsTUVwxyZ...'}
                className="w-full px-3 py-2 bg-studio-surface border border-studio-subtle rounded-lg text-xs font-mono text-studio-text placeholder-studio-muted/60 focus:outline-none focus:border-studio-cyan"
              />
            </div>

            <div>
              <label className="text-[10px] font-mono text-studio-muted mb-1 block">
                Whitelist User ID / Username (Opsional, pisahkan dengan koma)
              </label>
              <input
                type="text"
                value={telegramAllowed}
                onChange={(e) => setTelegramAllowed(e.target.value)}
                placeholder="misal: 123456789, @usernameku (kosongkan jika terbuka untuk siapa saja)"
                className="w-full px-3 py-2 bg-studio-surface border border-studio-subtle rounded-lg text-xs font-mono text-studio-text placeholder-studio-muted/60 focus:outline-none focus:border-studio-cyan"
              />
            </div>
          </div>
        </div>

        {/* Section 4: Watermark & Branding (Logo Bergerak, Hook Card & Voiceover) */}
        <div className="space-y-4 p-4 rounded-xl bg-studio-surface/40 border border-studio-subtle">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-4 h-4 text-studio-gold flex items-center justify-center font-bold text-xs">🏷️</span>
              <label className="text-xs font-mono uppercase font-bold text-studio-text">
                Watermark & Retro Hook Overlay
              </label>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-studio-gold/10 border border-studio-gold/30 text-studio-gold">
              Branding
            </span>
          </div>

          <p className="text-[11px] text-studio-muted leading-tight">
            Konfigurasi watermark logo (posisi pojok kiri bawah berseberangan dengan credit source di pojok kanan atas), Retro Window Hook Card, dan Indonesian AI Voiceover.
          </p>

          {/* Watermark Logo Upload & Toggle */}
          <div className="p-3 bg-studio-surface border border-studio-subtle rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-studio-text flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={enableWatermark}
                  onChange={(e) => setEnableWatermark(e.target.checked)}
                  className="rounded border-studio-subtle text-studio-gold focus:ring-studio-gold w-4 h-4 cursor-pointer"
                />
                <span>Aktifkan Watermark Logo (Pojok Kiri Bawah)</span>
              </label>
              <span className="text-[10px] font-mono text-studio-muted">
                Pojok Kiri Bawah
              </span>
            </div>

            <div className="flex items-center gap-3 pt-1">
              {watermarkUrl ? (
                <div className="w-20 h-10 bg-studio-canvas border border-studio-subtle rounded flex items-center justify-center overflow-hidden p-1 flex-shrink-0">
                  <img src={watermarkUrl} alt="Logo Watermark" className="max-w-full max-h-full object-contain" />
                </div>
              ) : (
                <div className="w-20 h-10 bg-studio-canvas border border-dashed border-studio-subtle rounded flex items-center justify-center text-[10px] font-mono text-studio-muted flex-shrink-0">
                  No Logo
                </div>
              )}

              <label className="flex-1 cursor-pointer">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleWatermarkUpload}
                  disabled={isUploadingWm}
                  className="hidden"
                />
                <span className="px-3 py-1.5 rounded-lg bg-studio-canvas hover:bg-studio-hover border border-studio-subtle text-xs font-mono text-studio-text transition-colors flex items-center justify-center gap-1.5 w-full">
                  <Upload className="w-3.5 h-3.5 text-studio-gold" />
                  <span>{isUploadingWm ? 'Mengunggah...' : watermarkUrl ? 'Ganti Logo Watermark' : 'Unggah Logo Watermark (PNG/JPG)'}</span>
                </span>
              </label>
            </div>
          </div>

          {/* Retro Hook Card & Indonesian Voiceover */}
          <div className="p-3 bg-studio-surface border border-studio-subtle rounded-xl space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-studio-text flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={enableHookCard}
                  onChange={(e) => setEnableHookCard(e.target.checked)}
                  className="rounded border-studio-subtle text-studio-gold focus:ring-studio-gold w-4 h-4 cursor-pointer"
                />
                <span>Tampilkan Retro Hook Card (Window Biru)</span>
              </label>

              <label className="text-xs font-bold text-studio-text flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={enableHookVoiceover}
                  onChange={(e) => setEnableHookVoiceover(e.target.checked)}
                  className="rounded border-studio-subtle text-studio-gold focus:ring-studio-gold w-4 h-4 cursor-pointer"
                />
                <span>Voiceover AI Bahasa Indonesia</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="text-[10px] font-mono text-studio-muted mb-1 block">
                  Nama Akun Clipping (Di bawah papan):
                </label>
                <input
                  type="text"
                  value={clippingAccountName}
                  onChange={(e) => setClippingAccountName(e.target.value)}
                  placeholder="@nama_akun_kamu"
                  className="w-full px-3 py-1.5 bg-studio-canvas border border-studio-subtle rounded-lg text-xs font-mono text-studio-text placeholder-studio-muted/60 focus:outline-none focus:border-studio-gold"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono text-studio-muted mb-1 block">
                  Model Suara Voiceover (Free TTS):
                </label>
                <select
                  value={voiceGender}
                  onChange={(e) => setVoiceGender(e.target.value as 'male' | 'female')}
                  className="w-full px-3 py-1.5 bg-studio-canvas border border-studio-subtle rounded-lg text-xs font-mono text-studio-text focus:outline-none focus:border-studio-gold cursor-pointer"
                >
                  <option value="male">🎙️ Pria (id-ID-ArdiNeural - Energik)</option>
                  <option value="female">🎙️ Wanita (id-ID-GadisNeural - Ramah)</option>
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-studio-subtle/60 flex items-center justify-between">
              <label className="text-xs text-studio-muted flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableSourceAttribution}
                  onChange={(e) => setEnableSourceAttribution(e.target.checked)}
                  className="rounded border-studio-subtle text-studio-gold focus:ring-studio-gold w-3.5 h-3.5 cursor-pointer"
                />
                <span>Tampilkan Badge Attribution Sumber (CR)</span>
              </label>
              <span className="text-[10px] text-studio-muted font-mono">Pojok Kanan Atas</span>
            </div>
          </div>
        </div>

        {/* Save Footer */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-studio-subtle">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-xs text-studio-muted hover:text-studio-text transition-colors"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="px-5 py-2 rounded-lg bg-studio-gold hover:bg-amber-400 text-black font-bold text-xs flex items-center gap-1.5 shadow-gold-glow transition-all active:scale-95 disabled:opacity-50"
          >
            {saveSuccess ? (
              <>
                <Check className="w-4 h-4 text-black" />
                <span>Saved!</span>
              </>
            ) : isSaving ? (
              <span>Saving...</span>
            ) : (
              <>
                <Save className="w-4 h-4 text-black" />
                <span>Save Credentials</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
