import { Cpu, Mic, ShieldCheck, Sliders, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { AndroidArchitectureView } from './components/AndroidArchitectureView';
import { PowerCore } from './components/PowerCore';
import { PresetSelector } from './components/PresetSelector';
import { SettingsPrivacyView } from './components/SettingsPrivacyView';
import { VoiceTestStudio } from './components/VoiceTestStudio';
import { VoiceVisualizer } from './components/VoiceVisualizer';
import { VOICE_PRESETS } from './engine/presets';
import { useVoiceEngine } from './hooks/useVoiceEngine';

type NavTab = 'studio' | 'presets' | 'android' | 'settings';

const NAV_ITEMS: { id: NavTab; label: string; mobileLabel: string; icon: typeof Sparkles }[] = [
  { id: 'studio', label: 'Studio', mobileLabel: 'Studio', icon: Sparkles },
  { id: 'presets', label: 'Voice Styles', mobileLabel: 'Styles', icon: Sliders },
  { id: 'android', label: 'Android Guide', mobileLabel: 'Android', icon: Cpu },
  { id: 'settings', label: 'Privacy & Audio', mobileLabel: 'Settings', icon: ShieldCheck },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('studio');
  const engine = useVoiceEngine();

  const activePreset =
    VOICE_PRESETS.find((p) => p.id === engine.activePresetId) ?? VOICE_PRESETS[0];

  return (
    <div className="min-h-dvh flex flex-col text-[#F4F1FF]">
      {/* Compact Sticky Top Navigation Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 bg-[#07050D]/85 backdrop-blur-md border-b border-violet-300/12">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className="font-display text-lg sm:text-xl font-bold tracking-wider text-[#F4F1FF] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-md"
          >
            NITYA <span className="text-cyan-300">VOICE</span>
          </button>

          {/* Zone 2: Desktop Single-Line Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden lg:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-cyan-300 border-cyan-400'
                      : 'text-[#A69EC2] border-transparent hover:text-[#F4F1FF]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            {engine.permissionState === 'granted' ? (
              <button
                type="button"
                onClick={engine.toggleVoiceChanger}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  engine.voiceChangerOn
                    ? 'bg-cyan-400 text-[#060912] shadow-[0_0_20px_rgba(34,211,238,0.35)] hover:bg-cyan-300'
                    : 'bg-[#171029] border border-violet-300/22 text-[#F4F1FF] hover:border-cyan-400/50'
                }`}
              >
                {engine.voiceChangerOn ? 'Changer ON' : 'Changer OFF'}
              </button>
            ) : (
              <button
                type="button"
                onClick={engine.enableMicrophone}
                disabled={engine.permissionState === 'requesting'}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-cyan-400 text-[#060912] text-xs font-semibold hover:bg-cyan-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <Mic className="h-3.5 w-3.5 shrink-0" />
                <span>{engine.permissionState === 'requesting' ? 'Allowing...' : 'Enable Mic'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Responsive Workspace (Mobile Thumb-First + Full Desktop Multi-Column) */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:py-8">
        {activeTab === 'studio' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left / Primary Column: Power Core & Real-Time Audio Level Visualizer */}
            <div className="lg:col-span-5 space-y-5">
              <PowerCore
                voiceChangerOn={engine.voiceChangerOn}
                permissionState={engine.permissionState}
                permissionError={engine.permissionError}
                liveMonitorOn={engine.liveMonitorOn}
                micMuted={engine.micMuted}
                activePreset={activePreset}
                isCustomTuned={engine.isCustomTuned}
                telemetry={engine.telemetry}
                onToggleVoiceChanger={engine.toggleVoiceChanger}
                onEnableMic={engine.enableMicrophone}
                onToggleLiveMonitor={engine.toggleLiveMonitor}
                onToggleMute={engine.toggleMicMute}
              />

              <VoiceVisualizer
                getMeterSnapshot={engine.getMeterSnapshot}
                voiceChangerOn={engine.voiceChangerOn}
                permissionState={engine.permissionState}
                testMode={engine.testState.mode}
                micMuted={engine.micMuted}
              />
            </div>

            {/* Right / Companion Column: Private Test Voice Recorder + Quick Female Preset Selector */}
            <div className="lg:col-span-7 space-y-5">
              <VoiceTestStudio
                testMode={engine.testState.mode}
                hasClip={engine.testState.hasClip}
                clipDurationSec={engine.testState.clipDurationSec}
                recordingElapsedSec={engine.testState.recordingElapsedSec}
                playbackProgress={engine.testState.playbackProgress}
                voiceChangerOn={engine.voiceChangerOn}
                onStartRecording={engine.startTestRecording}
                onStopRecording={() => engine.finishTestRecording(true)}
                onPlayClip={engine.playTestClip}
                onStopPlayback={engine.stopTestPlayback}
                onClearClip={engine.clearRecordedClip}
                onSetVoiceChanger={engine.setVoiceChangerState}
              />

              <PresetSelector
                activePresetId={engine.activePresetId}
                dspParams={engine.dspParams}
                isCustomTuned={engine.isCustomTuned}
                onSelectPreset={engine.selectPreset}
                onUpdateParam={engine.updateDspParam}
                onResetPreset={engine.resetActivePreset}
              />
            </div>
          </div>
        )}

        {activeTab === 'presets' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F1FF]">
                  Female Voice Styles &amp; Tuning
                </h1>
                <p className="mt-1 text-sm text-[#A69EC2]">
                  Select a natural female vocal profile or customize pitch, formants, and silky air in real time.
                </p>
              </div>
              <button
                type="button"
                onClick={engine.toggleVoiceChanger}
                className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap self-start sm:self-auto ${
                  engine.voiceChangerOn
                    ? 'bg-cyan-400/18 border border-cyan-400/60 text-cyan-200'
                    : 'bg-[#171029] border border-violet-300/20 text-[#E5E0F8]'
                }`}
              >
                {engine.voiceChangerOn ? 'Effect Active (Tap for Original)' : 'Bypass Active (Tap to Enable)'}
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7">
                <PresetSelector
                  activePresetId={engine.activePresetId}
                  dspParams={engine.dspParams}
                  isCustomTuned={engine.isCustomTuned}
                  onSelectPreset={engine.selectPreset}
                  onUpdateParam={engine.updateDspParam}
                  onResetPreset={engine.resetActivePreset}
                  showFineTuneByDefault
                />
              </div>

              <div className="lg:col-span-5 space-y-5">
                <VoiceVisualizer
                  getMeterSnapshot={engine.getMeterSnapshot}
                  voiceChangerOn={engine.voiceChangerOn}
                  permissionState={engine.permissionState}
                  testMode={engine.testState.mode}
                  micMuted={engine.micMuted}
                />

                <VoiceTestStudio
                  testMode={engine.testState.mode}
                  hasClip={engine.testState.hasClip}
                  clipDurationSec={engine.testState.clipDurationSec}
                  recordingElapsedSec={engine.testState.recordingElapsedSec}
                  playbackProgress={engine.testState.playbackProgress}
                  voiceChangerOn={engine.voiceChangerOn}
                  onStartRecording={engine.startTestRecording}
                  onStopRecording={() => engine.finishTestRecording(true)}
                  onPlayClip={engine.playTestClip}
                  onStopPlayback={engine.stopTestPlayback}
                  onClearClip={engine.clearRecordedClip}
                  onSetVoiceChanger={engine.setVoiceChangerState}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'android' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F1FF]">
                Android Native Architecture &amp; Live Chat Guide
              </h1>
              <p className="mt-1 text-sm text-[#A69EC2] max-w-3xl">
                How NITYA VOICE separates UI from low-latency native audio processing, what Android&apos;s security model allows, and how to integrate live voice chat honestly with free tools.
              </p>
            </div>
            <AndroidArchitectureView />
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="space-y-6">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F1FF]">
                Settings &amp; Privacy Controls
              </h1>
              <p className="mt-1 text-sm text-[#A69EC2]">
                Tune low-latency DSP buffering, microphone capture preprocessing, and strict on-device privacy rules.
              </p>
            </div>

            <SettingsPrivacyView
              settings={engine.settings}
              devices={engine.devices}
              permissionState={engine.permissionState}
              telemetry={engine.telemetry}
              hasClip={engine.testState.hasClip}
              onUpdateSetting={engine.updateSettings}
              onDisconnectMic={engine.disableMicrophone}
              onEnableMic={engine.enableMicrophone}
              onClearClip={engine.clearRecordedClip}
              onResetAll={engine.resetAllSettings}
            />
          </div>
        )}
      </main>

      {/* Quiet Desktop Footer */}
      <footer className="hidden lg:block border-t border-violet-300/10 py-5 px-8">
        <div className="max-w-7xl mx-auto flex items-center justify-between text-xs text-[#8B81AD]">
          <span>NITYA VOICE · Local On-Device Audio Prototype</span>
          <span>Zero Cloud Uploads · Open Web &amp; Android Oboe DSP Architecture</span>
        </div>
      </footer>

      {/* Mobile Fixed Bottom Tab Bar (Thumb-Zone Ergonomics, <= 15% aggregate sticky height) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0B0714]/92 backdrop-blur-md border-t border-violet-300/14 pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-16 max-w-lg mx-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  isActive ? 'text-cyan-300' : 'text-[#8F85B2] hover:text-[#E5E0F8]'
                }`}
              >
                <Icon className="h-5 w-5" strokeWidth={isActive ? 2.2 : 1.8} />
                <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
