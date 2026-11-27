import React from 'react';
import { Sliders, Sparkles, Video, Cpu, ShieldCheck, Database } from 'lucide-react';
import { AppConfig } from '../types';

interface HeaderProps {
  config: AppConfig | null;
  onOpenSettings: () => void;
  onLoadDemo: () => void;
  isProcessing: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  config,
  onOpenSettings,
  onLoadDemo,
  isProcessing,
}) => {
  return (
    <header className="border-b border-studio-subtle bg-studio-canvas/90 backdrop-blur-md sticky top-0 z-40 px-4 lg:px-8 py-3.5">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
        {/* Brand & Tally Status */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-studio-tally to-red-700 flex items-center justify-center shadow-tally-glow text-white font-mono font-bold text-sm tracking-wider">
            KS
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold tracking-tight text-studio-text text-base">KLIPSTUDIO</span>
              <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-studio-surface border border-studio-subtle text-studio-muted">
                v2.4 Pro
              </span>
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-studio-surface border border-studio-subtle text-[11px] font-mono">
                <span className={`w-2 h-2 rounded-full ${isProcessing ? 'bg-studio-amber animate-pulse' : 'bg-studio-lime'}`} />
                <span className={isProcessing ? 'text-studio-amber' : 'text-studio-lime'}>
                  {isProcessing ? 'PROCESSING' : 'STUDIO READY'}
                </span>
              </div>
            </div>
            <p className="text-xs text-studio-muted hidden sm:block">
              AI YouTube Clip Extractor · Deepgram STT · Claude 3.5 Sonnet Bedrock · Kinetic Subtitles
            </p>
          </div>
        </div>

        {/* Engine status pills & actions */}
        <div className="flex items-center gap-2.5">
          {/* Deepgram Status */}
          <div
            className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono border ${
              config?.hasDeepgramKey
                ? 'bg-studio-cyan/10 border-studio-cyan/30 text-studio-cyan'
                : 'bg-studio-surface border-studio-subtle text-studio-muted'
            }`}
            title={config?.hasDeepgramKey ? 'Deepgram Nova-3 Active' : 'Demo Transcription Engine'}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Deepgram Nova-3</span>
            {config?.hasDeepgramKey && <ShieldCheck className="w-3 h-3 text-studio-cyan" />}
          </div>

          {/* Bedrock Claude Status */}
          <div
            className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono border ${
              config?.hasBedrockCloudKey || config?.hasBedrockCredentials || config?.hasAnthropicKey
                ? 'bg-studio-gold/10 border-studio-gold/30 text-studio-gold'
                : 'bg-studio-surface border-studio-subtle text-studio-muted'
            }`}
            title={config?.hasBedrockCloudKey ? `Bedrock API (${config.bedrockModel || 'claude-sonnet-5-5'}) Active` : config?.hasBedrockCredentials ? 'AWS Bedrock Claude Sonnet Active' : 'Heuristic Viral Analyzer'}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{config?.bedrockModel || 'Claude Sonnet'}</span>
            {(config?.hasBedrockCloudKey || config?.hasBedrockCredentials || config?.hasAnthropicKey) && (
              <ShieldCheck className="w-3 h-3 text-studio-gold" />
            )}
          </div>

          {/* Database & Storage Status */}
          <div
            className={`hidden lg:flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono border ${
              config?.isPostgresConnected
                ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300'
                : 'bg-studio-surface border-studio-subtle text-studio-muted'
            }`}
            title={config?.isPostgresConnected ? 'PostgreSQL Database & Storage Active' : 'Disk / JSON Storage Active'}
          >
            <Database className="w-3.5 h-3.5" />
            <span>{config?.isPostgresConnected ? 'PostgreSQL' : 'Disk Storage'}</span>
            {config?.isPostgresConnected && <ShieldCheck className="w-3 h-3 text-emerald-400" />}
          </div>

          {/* Quick Demo Button */}
          <button
            onClick={onLoadDemo}
            disabled={isProcessing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-studio-text text-xs font-medium transition-colors disabled:opacity-50"
            title="Load instant pre-analyzed trending podcast demo video"
          >
            <Video className="w-3.5 h-3.5 text-studio-gold" />
            <span>Load Demo Video</span>
          </button>

          {/* Settings Trigger */}
          <button
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-studio-text text-xs font-medium transition-colors"
            title="Configure Deepgram & AWS Bedrock API Keys"
          >
            <Sliders className="w-3.5 h-3.5 text-studio-muted" />
            <span className="hidden sm:inline">API Config</span>
          </button>
        </div>
      </div>
    </header>
  );
};
