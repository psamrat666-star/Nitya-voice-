import { Check, RotateCcw, Sliders } from 'lucide-react';
import { useState } from 'react';
import { VOICE_PRESETS } from '../engine/presets';
import { VoiceDspParams } from '../engine/types';

interface PresetSelectorProps {
  activePresetId: string;
  dspParams: VoiceDspParams;
  isCustomTuned: boolean;
  onSelectPreset: (id: string) => void;
  onUpdateParam: <K extends keyof VoiceDspParams>(key: K, value: VoiceDspParams[K]) => void;
  onResetPreset: () => void;
  showFineTuneByDefault?: boolean;
}

export function PresetSelector({
  activePresetId,
  dspParams,
  isCustomTuned,
  onSelectPreset,
  onUpdateParam,
  onResetPreset,
  showFineTuneByDefault = false,
}: PresetSelectorProps) {
  const [fineTuneOpen, setFineTuneOpen] = useState(showFineTuneByDefault);

  return (
    <section className="rounded-2xl bg-[#100B1C] border border-violet-300/14 p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F4F1FF]">
            Female Voice Styles
          </h2>
          <p className="text-xs text-[#A69EC2] mt-0.5">
            Tuned formant curves and gentle pitch lift for natural speech
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFineTuneOpen((v) => !v)}
          aria-expanded={fineTuneOpen}
          className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            fineTuneOpen
              ? 'bg-cyan-400/15 border-cyan-400/50 text-cyan-200'
              : 'bg-[#171029] border-violet-300/16 text-[#D4CCEF] hover:border-violet-300/32'
          }`}
        >
          <Sliders className="h-3.5 w-3.5" />
          <span>Fine-Tune</span>
        </button>
      </div>

      {/* Preset Cards List */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {VOICE_PRESETS.map((preset) => {
          const isSelected = preset.id === activePresetId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset.id)}
              aria-pressed={isSelected}
              className={`text-left rounded-xl p-4 border transition-all active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                isSelected
                  ? 'bg-[#171330] border-cyan-400/65 shadow-[0_0_24px_rgba(34,211,238,0.12)]'
                  : 'bg-[#140E24] border-violet-300/12 hover:border-violet-300/28 hover:bg-[#18112B]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-semibold text-sm text-[#F4F1FF]">
                  {preset.name}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-xs tabular-nums text-cyan-300/90">
                    {preset.pitchLabel}
                  </span>
                  {isSelected && (
                    <span className="h-5 w-5 rounded-full bg-cyan-400/20 text-cyan-300 flex items-center justify-center">
                      <Check className="h-3 w-3" strokeWidth={2.5} />
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-1 text-xs text-[#9E94BF]">
                {preset.character}
              </div>

              <p className="mt-2 text-xs text-[#B9B0D6] leading-relaxed">
                {preset.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Expandable Real-Time DSP Fine-Tuning Controls */}
      {fineTuneOpen && (
        <div className="mt-6 pt-5 border-t border-violet-300/12 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#F4F1FF]">
                Real-Time Tone Shaping
              </h3>
              <p className="text-xs text-[#A69EC2]">
                Adjust while speaking or looping a private test clip
              </p>
            </div>
            {isCustomTuned && (
              <button
                type="button"
                onClick={onResetPreset}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#171029] border border-violet-300/16 text-xs text-cyan-200 hover:border-cyan-400/50 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset Preset</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
            {/* Pitch Shift */}
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <label htmlFor="slider-pitch" className="text-[#DCD5F6] font-medium">
                  Pitch Lift
                </label>
                <span className="font-mono tabular-nums text-cyan-300">
                  {dspParams.pitchSemitones >= 0 ? '+' : ''}
                  {dspParams.pitchSemitones.toFixed(1)} st
                </span>
              </div>
              <input
                id="slider-pitch"
                type="range"
                min={0.5}
                max={7.0}
                step={0.1}
                value={dspParams.pitchSemitones}
                onChange={(e) => onUpdateParam('pitchSemitones', parseFloat(e.target.value))}
                className="nitya-slider"
              />
            </div>

            {/* Sweetness Presence */}
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <label htmlFor="slider-sweetness" className="text-[#DCD5F6] font-medium">
                  Vocal Sweetness
                </label>
                <span className="font-mono tabular-nums text-cyan-300">
                  +{dspParams.sweetnessDb.toFixed(1)} dB
                </span>
              </div>
              <input
                id="slider-sweetness"
                type="range"
                min={0}
                max={6.5}
                step={0.1}
                value={dspParams.sweetnessDb}
                onChange={(e) => onUpdateParam('sweetnessDb', parseFloat(e.target.value))}
                className="nitya-slider"
              />
            </div>

            {/* Formant Clarity */}
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <label htmlFor="slider-formant" className="text-[#DCD5F6] font-medium">
                  Formant Brightness
                </label>
                <span className="font-mono tabular-nums text-cyan-300">
                  {Math.round(dspParams.formantFreqHz)} Hz
                </span>
              </div>
              <input
                id="slider-formant"
                type="range"
                min={950}
                max={1900}
                step={25}
                value={dspParams.formantFreqHz}
                onChange={(e) => onUpdateParam('formantFreqHz', parseFloat(e.target.value))}
                className="nitya-slider"
              />
            </div>

            {/* Breathy Silky Air */}
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <label htmlFor="slider-air" className="text-[#DCD5F6] font-medium">
                  Silky Air
                </label>
                <span className="font-mono tabular-nums text-cyan-300">
                  +{dspParams.airGainDb.toFixed(1)} dB
                </span>
              </div>
              <input
                id="slider-air"
                type="range"
                min={0}
                max={6.0}
                step={0.2}
                value={dspParams.airGainDb}
                onChange={(e) => onUpdateParam('airGainDb', parseFloat(e.target.value))}
                className="nitya-slider"
              />
            </div>

            {/* Chest Low Cut */}
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <label htmlFor="slider-chest" className="text-[#DCD5F6] font-medium">
                  Chest Low Trim
                </label>
                <span className="font-mono tabular-nums text-cyan-300">
                  {Math.round(dspParams.chestCutHz)} Hz
                </span>
              </div>
              <input
                id="slider-chest"
                type="range"
                min={100}
                max={240}
                step={5}
                value={dspParams.chestCutHz}
                onChange={(e) => onUpdateParam('chestCutHz', parseFloat(e.target.value))}
                className="nitya-slider"
              />
            </div>

            {/* Softness Ceiling */}
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <label htmlFor="slider-softness" className="text-[#DCD5F6] font-medium">
                  High-End Softness
                </label>
                <span className="font-mono tabular-nums text-cyan-300">
                  {(dspParams.softnessCutoffHz / 1000).toFixed(1)} kHz
                </span>
              </div>
              <input
                id="slider-softness"
                type="range"
                min={8000}
                max={15000}
                step={200}
                value={dspParams.softnessCutoffHz}
                onChange={(e) => onUpdateParam('softnessCutoffHz', parseFloat(e.target.value))}
                className="nitya-slider"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
