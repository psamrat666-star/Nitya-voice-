import { Mic, Play, Repeat, Square, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { TestPlaybackMode } from '../engine/types';

interface VoiceTestStudioProps {
  testMode: TestPlaybackMode;
  hasClip: boolean;
  clipDurationSec: number;
  recordingElapsedSec: number;
  playbackProgress: number;
  voiceChangerOn: boolean;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onPlayClip: (loop: boolean) => void;
  onStopPlayback: () => void;
  onClearClip: () => void;
  onSetVoiceChanger: (on: boolean) => void;
}

export function VoiceTestStudio({
  testMode,
  hasClip,
  clipDurationSec,
  recordingElapsedSec,
  playbackProgress,
  voiceChangerOn,
  onStartRecording,
  onStopRecording,
  onPlayClip,
  onStopPlayback,
  onClearClip,
  onSetVoiceChanger,
}: VoiceTestStudioProps) {
  const [loopEnabled, setLoopEnabled] = useState(true);

  const isRecording = testMode === 'recording';
  const isPlaying = testMode === 'playing';
  const maxRecordSec = 8;

  const progressPct = isRecording
    ? Math.min(100, (recordingElapsedSec / maxRecordSec) * 100)
    : isPlaying
      ? Math.min(100, playbackProgress * 100)
      : hasClip
        ? 100
        : 0;

  return (
    <section className="rounded-2xl bg-[#100B1C] border border-violet-300/14 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F4F1FF]">
            Private Voice Test
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#A69EC2] leading-relaxed">
            Record a short phrase locally, then compare your original voice against the active female preset without speaker feedback.
          </p>
        </div>
        {hasClip && !isRecording && (
          <button
            type="button"
            onClick={onClearClip}
            aria-label="Delete recorded test clip"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-[#171029] border border-violet-300/14 text-[#A69EC2] hover:text-rose-300 hover:border-rose-400/35 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Progress / Timeline Track */}
      <div className="mt-4">
        <div className="flex items-center justify-between text-xs text-[#A69EC2] mb-2">
          <span>
            {isRecording
              ? 'Recording dry voice locally...'
              : isPlaying
                ? voiceChangerOn
                  ? 'Playing with Female Effect ON'
                  : 'Playing Original Voice (OFF)'
                : hasClip
                  ? 'Test clip stored in memory only'
                  : 'Ready to record up to 8 seconds'}
          </span>
          <span className="font-mono tabular-nums text-[#D4CCEF]">
            {isRecording
              ? `${recordingElapsedSec.toFixed(1)}s / ${maxRecordSec}.0s`
              : hasClip
                ? `${clipDurationSec.toFixed(1)}s`
                : '0.0s'}
          </span>
        </div>

        <div className="h-2 w-full rounded-full bg-violet-300/12 overflow-hidden">
          <div
            className={`h-full rounded-full transition-[width] duration-75 ${
              isRecording
                ? 'bg-rose-400'
                : voiceChangerOn
                  ? 'bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.65)]'
                  : 'bg-violet-400'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Primary Action Buttons */}
      <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
        {!isRecording ? (
          <button
            type="button"
            onClick={onStartRecording}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-[#19112D] border border-violet-300/22 text-[#F4F1FF] hover:border-cyan-400/50 hover:bg-[#1F1538] font-medium text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            <Mic className="h-4 w-4 text-cyan-300 shrink-0" />
            <span>{hasClip ? 'Record New Clip' : 'Test Voice · Record'}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onStopRecording}
            className="min-h-[48px] px-4 py-3 rounded-xl bg-rose-500/20 border border-rose-400/60 text-rose-100 hover:bg-rose-500/30 font-semibold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
          >
            <Square className="h-4 w-4 fill-current shrink-0" />
            <span>Stop & Listen</span>
          </button>
        )}

        <div className="flex items-center gap-2">
          {!isPlaying ? (
            <button
              type="button"
              disabled={!hasClip || isRecording}
              onClick={() => onPlayClip(loopEnabled)}
              className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-cyan-400 text-[#060912] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-cyan-300 disabled:bg-violet-300/12 disabled:text-[#7E74A1] disabled:cursor-not-allowed transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              <Play className="h-4 w-4 fill-current shrink-0" />
              <span>Play Private Test</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onStopPlayback}
              className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-cyan-400/15 border border-cyan-400/60 text-cyan-200 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-cyan-400/25 transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap"
            >
              <Square className="h-4 w-4 fill-current shrink-0" />
              <span>Stop Playback</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setLoopEnabled((v) => !v)}
            aria-pressed={loopEnabled}
            aria-label={loopEnabled ? 'Disable playback loop' : 'Enable playback loop'}
            title={loopEnabled ? 'Loop playback enabled' : 'Play once'}
            className={`min-h-[48px] min-w-[48px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              loopEnabled
                ? 'bg-cyan-400/15 border-cyan-400/50 text-cyan-300'
                : 'bg-[#171029] border-violet-300/16 text-[#9B91BC] hover:text-[#E5E0F8]'
            }`}
          >
            <Repeat className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Instant A/B Comparison Segmented Switch (Works live during playback!) */}
      {hasClip && (
        <div className="mt-4 pt-4 border-t border-violet-300/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span className="text-xs text-[#A69EC2]">
            Compare live while playing:
          </span>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#090612] border border-violet-300/12">
            <button
              type="button"
              onClick={() => onSetVoiceChanger(false)}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                !voiceChangerOn
                  ? 'bg-[#21173A] text-[#F4F1FF]'
                  : 'text-[#9B91BC] hover:text-[#E5E0F8]'
              }`}
            >
              Original Voice
            </button>
            <button
              type="button"
              onClick={() => onSetVoiceChanger(true)}
              className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                voiceChangerOn
                  ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/40'
                  : 'text-[#9B91BC] hover:text-[#E5E0F8]'
              }`}
            >
              Female Effect
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
