import { Lock, Mic, RotateCcw, ShieldCheck, SlidersHorizontal, Trash2 } from 'lucide-react';
import { LATENCY_PROFILES } from '../engine/presets';
import {
  AudioInputDevice,
  AudioPrivacySettings,
  EngineTelemetry,
  LatencyProfileId,
  MicPermissionState,
} from '../engine/types';

interface SettingsPrivacyViewProps {
  settings: AudioPrivacySettings;
  devices: AudioInputDevice[];
  permissionState: MicPermissionState;
  telemetry: EngineTelemetry | null;
  hasClip: boolean;
  onUpdateSetting: <K extends keyof AudioPrivacySettings>(
    key: K,
    value: AudioPrivacySettings[K]
  ) => void;
  onDisconnectMic: () => void;
  onEnableMic: () => void;
  onClearClip: () => void;
  onResetAll: () => void;
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}

function ToggleRow({ label, description, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5 border-b border-violet-300/10 last:border-b-0">
      <div className="min-w-0">
        <div className="text-sm font-medium text-[#F4F1FF]">{label}</div>
        <p className="text-xs text-[#A69EC2] mt-0.5 leading-relaxed">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 rounded-full transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
          checked ? 'bg-cyan-400' : 'bg-violet-300/18'
        }`}
      >
        <span
          className={`block h-5 w-5 rounded-full bg-[#07050D] shadow transition-transform duration-150 ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsPrivacyView({
  settings,
  devices,
  permissionState,
  telemetry,
  hasClip,
  onUpdateSetting,
  onDisconnectMic,
  onEnableMic,
  onClearClip,
  onResetAll,
}: SettingsPrivacyViewProps) {
  const latencyIds: LatencyProfileId[] = ['ultra-low', 'balanced', 'smooth'];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Low-Latency & Microphone Processing Card */}
      <section className="rounded-2xl bg-[#100B1C] border border-violet-300/14 p-5 sm:p-6 space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-[#171029] border border-violet-300/16 flex items-center justify-center text-cyan-300 shrink-0">
            <SlidersHorizontal className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F4F1FF]">
              Low-Latency Audio Engine
            </h2>
            <p className="text-xs text-[#A69EC2]">
              Control DSP window size, microphone source, and capture filters
            </p>
          </div>
        </div>

        {/* Latency Buffer Profile */}
        <div>
          <span className="block text-sm font-medium text-[#E5E0F8] mb-2.5">
            DSP Latency Profile
          </span>
          <div className="grid grid-cols-3 gap-2">
            {latencyIds.map((id) => {
              const profile = LATENCY_PROFILES[id];
              const active = settings.latencyProfile === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdateSetting('latencyProfile', id)}
                  aria-pressed={active}
                  className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                    active
                      ? 'bg-cyan-400/15 border-cyan-400/60 text-cyan-200'
                      : 'bg-[#150F25] border-violet-300/14 text-[#B9B0D6] hover:border-violet-300/30'
                  }`}
                >
                  <div className="text-xs font-semibold whitespace-nowrap">{profile.label}</div>
                  <div className="font-mono text-[11px] tabular-nums text-[#9B91BC] mt-0.5">
                    {profile.windowMs} ms
                  </div>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-[#A69EC2]">
            {LATENCY_PROFILES[settings.latencyProfile].description}
          </p>
        </div>

        {/* Measured Engine Diagnostics (only shown when AudioContext is active) */}
        {telemetry && (
          <div className="grid grid-cols-3 gap-3 rounded-xl bg-[#090612] border border-violet-300/10 p-3.5">
            <div>
              <div className="text-[11px] text-[#958BB8]">Sample Rate</div>
              <div className="font-mono text-sm font-medium tabular-nums text-[#F4F1FF] mt-0.5">
                {(telemetry.sampleRate / 1000).toFixed(1)} kHz
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#958BB8]">DSP Window</div>
              <div className="font-mono text-sm font-medium tabular-nums text-[#F4F1FF] mt-0.5">
                {telemetry.workletWindowMs} ms
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#958BB8]">Est. Total</div>
              <div className="font-mono text-sm font-medium tabular-nums text-cyan-300 mt-0.5">
                {telemetry.totalEstimatedLatencyMs} ms
              </div>
            </div>
          </div>
        )}

        {/* Input Device Picker */}
        <div>
          <label htmlFor="mic-device-select" className="block text-sm font-medium text-[#E5E0F8] mb-2">
            Microphone Input Device
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <select
              id="mic-device-select"
              value={settings.selectedDeviceId}
              onChange={(e) => onUpdateSetting('selectedDeviceId', e.target.value)}
              disabled={devices.length === 0}
              className="flex-1 min-h-[44px] rounded-xl bg-[#161027] border border-violet-300/18 px-3.5 text-sm text-[#F4F1FF] focus:outline-none focus:border-cyan-400 disabled:opacity-60"
            >
              <option value="default">System Default Microphone</option>
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>

            {permissionState === 'granted' ? (
              <button
                type="button"
                onClick={onDisconnectMic}
                className="min-h-[44px] px-4 rounded-xl bg-rose-500/12 border border-rose-400/35 text-rose-200 text-xs font-medium hover:bg-rose-500/20 transition-colors cursor-pointer whitespace-nowrap"
              >
                Release Mic
              </button>
            ) : (
              <button
                type="button"
                onClick={onEnableMic}
                className="min-h-[44px] px-4 rounded-xl bg-cyan-400 text-[#060912] text-xs font-semibold hover:bg-cyan-300 transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5"
              >
                <Mic className="h-3.5 w-3.5" />
                <span>Grant Access</span>
              </button>
            )}
          </div>
        </div>

        {/* Noise Gate + Capture Preprocessing */}
        <div className="pt-2 border-t border-violet-300/10">
          <ToggleRow
            label="Soft Noise Gate"
            description="Gently lowers room hiss between spoken phrases without hard chopping."
            checked={settings.noiseGateEnabled}
            onChange={(v) => onUpdateSetting('noiseGateEnabled', v)}
          />

          {settings.noiseGateEnabled && (
            <div className="py-3 border-b border-violet-300/10">
              <div className="flex items-center justify-between text-xs mb-2">
                <label htmlFor="gate-thresh" className="text-[#DCD5F6]">
                  Gate Threshold
                </label>
                <span className="font-mono tabular-nums text-cyan-300">
                  {settings.noiseGateThresholdDb} dB
                </span>
              </div>
              <input
                id="gate-thresh"
                type="range"
                min={-65}
                max={-25}
                step={1}
                value={settings.noiseGateThresholdDb}
                onChange={(e) => onUpdateSetting('noiseGateThresholdDb', parseInt(e.target.value, 10))}
                className="nitya-slider"
              />
            </div>
          )}

          <ToggleRow
            label="Hardware Echo Cancellation"
            description="Uses device acoustic echo cancellation to prevent headphone or speaker bleed."
            checked={settings.echoCancellation}
            onChange={(v) => onUpdateSetting('echoCancellation', v)}
          />
          <ToggleRow
            label="Hardware Noise Suppression"
            description="Filters steady fan and ambient background noise before pitch processing."
            checked={settings.noiseSuppression}
            onChange={(v) => onUpdateSetting('noiseSuppression', v)}
          />
          <ToggleRow
            label="Auto Gain Control"
            description="Automatically normalizes quiet voices (leave off for cleanest natural dynamics)."
            checked={settings.autoGainControl}
            onChange={(v) => onUpdateSetting('autoGainControl', v)}
          />
        </div>
      </section>

      {/* Privacy & Local Data Controls Card */}
      <section className="rounded-2xl bg-[#100B1C] border border-violet-300/14 p-5 sm:p-6 flex flex-col justify-between gap-6">
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#171029] border border-violet-300/16 flex items-center justify-center text-cyan-300 shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F4F1FF]">
                Privacy & On-Device Safety
              </h2>
              <p className="text-xs text-[#A69EC2]">
                100% local audio processing · Zero cloud uploads · No paid APIs
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#090612] border border-violet-300/12 p-4 flex items-start gap-3">
            <Lock className="h-4 w-4 text-cyan-300 shrink-0 mt-0.5" />
            <div className="text-xs text-[#B9B0D6] leading-relaxed">
              Your voice never leaves this device. All pitch shifting, formant shaping, and private test recordings run strictly in local RAM using free, open web and Android native audio APIs.
            </div>
          </div>

          <div>
            <ToggleRow
              label="Auto-Mute When Backgrounded"
              description="Automatically mutes live microphone capture whenever you switch tabs or lock the screen."
              checked={settings.autoMuteOnBackground}
              onChange={(v) => onUpdateSetting('autoMuteOnBackground', v)}
            />
            <ToggleRow
              label="Auto-Delete Test Clip After Playback"
              description="Immediately wipes your private test recording from memory as soon as playback finishes."
              checked={settings.autoClearTestClip}
              onChange={(v) => onUpdateSetting('autoClearTestClip', v)}
            />
            <ToggleRow
              label="Headphone Volume Safety Cap"
              description="Caps private monitoring output at 85% to protect ears from sudden feedback spikes."
              checked={settings.headphoneSafetyCap}
              onChange={(v) => onUpdateSetting('headphoneSafetyCap', v)}
            />
          </div>
        </div>

        {/* Destructive / Cleanup Actions */}
        <div className="pt-4 border-t border-violet-300/12 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!hasClip}
            onClick={onClearClip}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#171029] border border-violet-300/16 text-xs font-medium text-[#E5E0F8] hover:border-rose-400/45 hover:text-rose-200 disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Purge Test Clip</span>
          </button>

          <button
            type="button"
            onClick={onResetAll}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#171029] border border-violet-300/16 text-xs font-medium text-[#E5E0F8] hover:border-cyan-400/45 hover:text-cyan-200 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Preferences</span>
          </button>
        </div>
      </section>
    </div>
  );
}
