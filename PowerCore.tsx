import { Headphones, Mic, MicOff, Power, ShieldAlert, Volume2 } from 'lucide-react';
import { EngineTelemetry, MicPermissionState, VoicePreset } from '../engine/types';

interface PowerCoreProps {
  voiceChangerOn: boolean;
  permissionState: MicPermissionState;
  permissionError: string | null;
  liveMonitorOn: boolean;
  micMuted: boolean;
  activePreset: VoicePreset;
  isCustomTuned: boolean;
  telemetry: EngineTelemetry | null;
  onToggleVoiceChanger: () => void;
  onEnableMic: () => void;
  onToggleLiveMonitor: () => void;
  onToggleMute: () => void;
}

export function PowerCore({
  voiceChangerOn,
  permissionState,
  permissionError,
  liveMonitorOn,
  micMuted,
  activePreset,
  isCustomTuned,
  telemetry,
  onToggleVoiceChanger,
  onEnableMic,
  onToggleLiveMonitor,
  onToggleMute,
}: PowerCoreProps) {
  const micGranted = permissionState === 'granted';

  return (
    <section className="rounded-3xl bg-[#100B1C] border border-violet-300/14 p-6 sm:p-8 flex flex-col items-center text-center relative overflow-hidden">
      {/* Subtle ambient glow strictly tied to actual ON state */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-64 w-64 rounded-full blur-3xl transition-opacity duration-300 ${
          voiceChangerOn ? 'bg-cyan-400/20 opacity-100' : 'bg-violet-600/15 opacity-70'
        }`}
      />

      {/* Quiet unboxed status metadata line */}
      <div className="relative z-10 flex flex-wrap items-center justify-center gap-2 text-xs text-[#A69EC2]">
        <span className={voiceChangerOn ? 'text-cyan-300 font-medium' : 'text-[#C8BFE6] font-medium'}>
          {voiceChangerOn ? 'Female Effect Active' : 'Original Voice Bypass'}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          {activePreset.name}
          {isCustomTuned ? ' (Tuned)' : ''}
        </span>
        {telemetry && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#9B91BC]">
              {telemetry.totalEstimatedLatencyMs} ms
            </span>
          </>
        )}
      </div>

      {/* Dominant Focal Anchor: One-Tap Voice Changer ON/OFF Button */}
      <div className="relative z-10 my-7 sm:my-8 flex items-center justify-center">
        {/* Outer architectural ring */}
        <div
          className={`p-3 rounded-full transition-all duration-200 ${
            voiceChangerOn
              ? 'bg-gradient-to-b from-cyan-400/20 via-violet-500/15 to-cyan-400/10 shadow-[0_0_52px_rgba(34,211,238,0.28)]'
              : 'bg-violet-400/8 shadow-[0_0_32px_rgba(124,58,237,0.14)]'
          }`}
        >
          <button
            type="button"
            onClick={onToggleVoiceChanger}
            aria-pressed={voiceChangerOn}
            aria-label={voiceChangerOn ? 'Turn Voice Changer off' : 'Turn Voice Changer on'}
            className={`group relative h-44 w-44 sm:h-48 sm:w-48 rounded-full flex flex-col items-center justify-center gap-2 border transition-all duration-200 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-4 focus-visible:ring-offset-[#100B1C] cursor-pointer ${
              voiceChangerOn
                ? 'bg-gradient-to-b from-[#171230] to-[#0C1829] border-cyan-400/75 text-cyan-200 shadow-[inset_0_0_28px_rgba(34,211,238,0.22)]'
                : 'bg-gradient-to-b from-[#1B132E] to-[#110B1F] border-violet-300/22 text-[#E5E0F8] hover:border-violet-300/40'
            }`}
          >
            <Power
              className={`h-11 w-11 transition-colors duration-200 ${
                voiceChangerOn
                  ? 'text-cyan-300 drop-shadow-[0_0_12px_rgba(34,211,238,0.75)]'
                  : 'text-violet-300/80 group-hover:text-violet-200'
              }`}
              strokeWidth={2}
            />
            <span className="font-display text-xl font-semibold tracking-wide text-[#F4F1FF]">
              {voiceChangerOn ? 'ON' : 'OFF'}
            </span>
            <span className="text-xs text-[#A69EC2]">
              {voiceChangerOn ? 'Tap for Original' : 'Tap to Transform'}
            </span>
          </button>
        </div>
      </div>

      {/* Clear human explanation of current routing */}
      <p className="relative z-10 max-w-sm text-sm text-[#B4ABD1] leading-relaxed">
        {voiceChangerOn
          ? `Applying ${activePreset.name} (${activePreset.pitchLabel}) soft vocal formant processing locally on your device.`
          : 'Voice changer is bypassed. Your original microphone audio passes through untouched.'}
      </p>

      {/* Microphone Permission Error Banner */}
      {permissionError && (
        <div
          role="alert"
          className="relative z-10 mt-5 w-full rounded-xl bg-rose-500/10 border border-rose-400/25 px-4 py-3 text-left flex items-start gap-3"
        >
          <ShieldAlert className="h-4 w-4 text-rose-300 shrink-0 mt-0.5" />
          <p className="text-xs text-rose-100 leading-relaxed">{permissionError}</p>
        </div>
      )}

      {/* Thumb-Friendly Quick Control Row */}
      <div className="relative z-10 mt-6 w-full grid grid-cols-2 gap-3">
        {!micGranted ? (
          <button
            type="button"
            onClick={onEnableMic}
            disabled={permissionState === 'requesting'}
            className="col-span-2 min-h-[48px] px-4 py-3 rounded-xl bg-cyan-400 text-[#060912] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-cyan-300 active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Mic className="h-4 w-4 shrink-0" />
            <span>
              {permissionState === 'requesting' ? 'Requesting Microphone...' : 'Enable Microphone Access'}
            </span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={onToggleLiveMonitor}
              aria-pressed={liveMonitorOn}
              className={`min-h-[48px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-center gap-2 border transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                liveMonitorOn
                  ? 'bg-cyan-400/15 border-cyan-400/60 text-cyan-200'
                  : 'bg-[#171029] border-violet-300/16 text-[#E4DFFA] hover:border-violet-300/32'
              }`}
            >
              {liveMonitorOn ? (
                <Volume2 className="h-4 w-4 text-cyan-300 shrink-0" />
              ) : (
                <Headphones className="h-4 w-4 text-violet-300 shrink-0" />
              )}
              <span className="truncate">{liveMonitorOn ? 'Monitor Live' : 'Live Monitor'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={micMuted}
              className={`min-h-[48px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-center gap-2 border transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                micMuted
                  ? 'bg-rose-500/15 border-rose-400/50 text-rose-200'
                  : 'bg-[#171029] border-violet-300/16 text-[#E4DFFA] hover:border-violet-300/32'
              }`}
            >
              {micMuted ? (
                <MicOff className="h-4 w-4 text-rose-300 shrink-0" />
              ) : (
                <Mic className="h-4 w-4 text-cyan-300 shrink-0" />
              )}
              <span className="truncate">{micMuted ? 'Mic Muted' : 'Mic Active'}</span>
            </button>
          </>
        )}
      </div>

      {liveMonitorOn && (
        <p className="relative z-10 mt-3 text-xs text-cyan-200/80">
          Headphones recommended during Live Monitor to avoid speaker echo feedback.
        </p>
      )}
    </section>
  );
}
