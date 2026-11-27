import React from 'react';
import { Download, Cpu, Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';
import { ProjectJob } from '../types';

interface PipelineMonitorProps {
  job: ProjectJob;
}

export const PipelineMonitor: React.FC<PipelineMonitorProps> = ({ job }) => {
  const steps = [
    {
      id: 'downloading',
      label: 'Stream Ingest',
      desc: 'Downloading video & audio track',
      icon: Download,
      active: job.status === 'downloading',
      done: ['transcribing', 'analyzing', 'ready', 'rendering'].includes(job.status),
    },
    {
      id: 'transcribing',
      label: 'Deepgram Nova-3',
      desc: 'Word-level sync & punctuation',
      icon: Cpu,
      active: job.status === 'transcribing',
      done: ['analyzing', 'ready', 'rendering'].includes(job.status),
    },
    {
      id: 'analyzing',
      label: 'Claude 3.5 Sonnet',
      desc: 'Bedrock viral retention engine',
      icon: Sparkles,
      active: job.status === 'analyzing',
      done: ['ready', 'rendering'].includes(job.status),
    },
    {
      id: 'ready',
      label: 'Clips Ready',
      desc: 'Viral segments ranked',
      icon: CheckCircle2,
      active: job.status === 'ready' || job.status === 'rendering',
      done: ['ready', 'rendering'].includes(job.status),
    },
  ];

  if (job.status === 'idle') return null;

  return (
    <div className="bg-studio-canvas border border-studio-subtle rounded-xl p-5 shadow-studio-md space-y-4">
      {/* Header with progress & error */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-studio-amber animate-pulse" />
          <h3 className="text-sm font-bold text-studio-text tracking-tight">Studio Pipeline Ingest</h3>
        </div>
        <div className="font-mono text-xs text-studio-gold font-bold">
          {job.progress}%
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full bg-studio-surface rounded-full h-2 overflow-hidden border border-studio-subtle/40">
        <div
          className="h-full bg-gradient-to-r from-studio-tally via-studio-amber to-studio-gold transition-all duration-300 rounded-full"
          style={{ width: `${Math.max(4, job.progress)}%` }}
        />
      </div>

      {/* Stage Message */}
      <div className="text-xs font-mono text-studio-muted flex items-center justify-between">
        <span className="truncate">{job.stageMessage}</span>
        {job.error && (
          <span className="text-red-400 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>Error occurred</span>
          </span>
        )}
      </div>

      {/* Steps Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <div
              key={step.id}
              className={`p-3 rounded-lg border text-left transition-all ${
                step.active
                  ? 'bg-studio-surface border-studio-gold/60 shadow-gold-glow'
                  : step.done
                  ? 'bg-studio-surface/60 border-studio-lime/40 text-studio-text'
                  : 'bg-studio-surface/20 border-studio-subtle text-studio-dim'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <Icon
                  className={`w-4 h-4 ${
                    step.active
                      ? 'text-studio-gold animate-bounce'
                      : step.done
                      ? 'text-studio-lime'
                      : 'text-studio-dim'
                  }`}
                />
                {step.done && <CheckCircle2 className="w-3.5 h-3.5 text-studio-lime" />}
              </div>
              <div
                className={`text-xs font-bold ${
                  step.active ? 'text-studio-gold' : step.done ? 'text-studio-text' : 'text-studio-dim'
                }`}
              >
                {step.label}
              </div>
              <div className="text-[10px] text-studio-muted truncate">{step.desc}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
