import { useEffect, useRef, useState } from 'react';
import { AudioMeterSnapshot, MicPermissionState, TestPlaybackMode } from '../engine/types';

interface VoiceVisualizerProps {
  getMeterSnapshot: () => AudioMeterSnapshot;
  voiceChangerOn: boolean;
  permissionState: MicPermissionState;
  testMode: TestPlaybackMode;
  micMuted: boolean;
}

export function VoiceVisualizer({
  getMeterSnapshot,
  voiceChangerOn,
  permissionState,
  testMode,
  micMuted,
}: VoiceVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [readout, setReadout] = useState({ db: -60, levelPct: 0, isSpeaking: false });

  useEffect(() => {
    let rafId = 0;
    let frameCount = 0;

    const render = () => {
      const snap = getMeterSnapshot();
      frameCount++;

      // Throttle React numeric text updates to ~15fps for crisp readability & low CPU
      if (frameCount % 4 === 0) {
        setReadout({
          db: snap.db,
          levelPct: Math.round(snap.level * 100),
          isSpeaking: snap.isSpeaking,
        });
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const rect = canvas.getBoundingClientRect();
        const targetW = Math.max(1, Math.floor(rect.width * dpr));
        const targetH = Math.max(1, Math.floor(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          const w = rect.width;
          const h = rect.height;
          ctx.clearRect(0, 0, w, h);

          // Subtle horizontal center reference line
          ctx.strokeStyle = 'rgba(167, 139, 250, 0.12)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
          ctx.stroke();

          // Draw 24 harmonic spectrum bars behind the waveform
          const barCount = snap.spectrum.length;
          const barGap = 4;
          const barWidth = Math.max(3, (w - barGap * (barCount - 1)) / barCount);

          for (let i = 0; i < barCount; i++) {
            const energy = snap.spectrum[i];
            const barH = Math.max(3, energy * (h * 0.78));
            const x = i * (barWidth + barGap);
            const y = (h - barH) / 2;

            const grad = ctx.createLinearGradient(0, y, 0, y + barH);
            if (voiceChangerOn) {
              grad.addColorStop(0, 'rgba(34, 211, 238, 0.65)');
              grad.addColorStop(0.5, 'rgba(139, 92, 246, 0.42)');
              grad.addColorStop(1, 'rgba(34, 211, 238, 0.65)');
            } else {
              grad.addColorStop(0, 'rgba(167, 139, 250, 0.38)');
              grad.addColorStop(1, 'rgba(124, 58, 237, 0.22)');
            }

            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.roundRect(x, y, barWidth, barH, 3);
            ctx.fill();
          }

          // Draw crisp live waveform curve on top
          const wf = snap.waveform;
          ctx.beginPath();
          for (let i = 0; i < wf.length; i++) {
            const x = (i / (wf.length - 1)) * w;
            const y = h / 2 + wf[i] * (h * 0.44);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }

          ctx.lineWidth = voiceChangerOn ? 2.2 : 1.6;
          ctx.strokeStyle = voiceChangerOn ? '#22D3EE' : '#A78BFA';
          if (voiceChangerOn && snap.level > 0.04) {
            ctx.shadowColor = 'rgba(34, 211, 238, 0.75)';
            ctx.shadowBlur = 10;
          } else {
            ctx.shadowBlur = 0;
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [getMeterSnapshot, voiceChangerOn]);

  const isActiveAudio = (permissionState === 'granted' && !micMuted) || testMode === 'playing';
  const meterSegments = 20;
  const litSegments = Math.round((readout.levelPct / 100) * meterSegments);

  return (
    <div className="rounded-2xl bg-[#100B1C] border border-violet-300/12 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 text-xs text-[#A69EC2]">
          <span className="font-medium text-[#E9E4FF]">Audio Level</span>
          <span aria-hidden="true">·</span>
          <span>
            {testMode === 'playing'
              ? 'Test Playback'
              : micMuted
                ? 'Microphone Muted'
                : permissionState === 'granted'
                  ? readout.isSpeaking
                    ? 'Voice Detected'
                    : 'Listening'
                  : 'Microphone Off'}
          </span>
        </div>
        <span className="font-mono text-xs tabular-nums text-[#C4BBE3]">
          {isActiveAudio ? `${readout.db} dBFS` : '-- dBFS'}
        </span>
      </div>

      {/* Live Waveform & Spectrum Canvas */}
      <div className="relative h-24 sm:h-28 w-full rounded-xl bg-[#090612] border border-violet-300/10 overflow-hidden px-2 py-2">
        <canvas
          ref={canvasRef}
          className="h-full w-full block"
          aria-label="Live microphone audio waveform visualizer"
        />
        {!isActiveAudio && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="text-xs text-[#8076A3]">
              {micMuted
                ? 'Input muted — tap unmute to resume metering'
                : 'Enable microphone to see live voice waveform'}
            </span>
          </div>
        )}
      </div>

      {/* Segmented Precision Level Bar */}
      <div className="mt-3.5 flex items-center gap-1" aria-hidden="true">
        {Array.from({ length: meterSegments }).map((_, idx) => {
          const isLit = isActiveAudio && idx < litSegments;
          const isHot = idx >= 17;
          const isMid = idx >= 12 && idx < 17;

          let colorClass = 'bg-violet-300/12';
          if (isLit) {
            if (isHot) colorClass = 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.6)]';
            else if (isMid) colorClass = voiceChangerOn ? 'bg-cyan-300' : 'bg-violet-400';
            else colorClass = voiceChangerOn ? 'bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.45)]' : 'bg-violet-500';
          }

          return (
            <div
              key={idx}
              className={`h-2 flex-1 rounded-sm transition-colors duration-75 ${colorClass}`}
            />
          );
        })}
      </div>
    </div>
  );
}
