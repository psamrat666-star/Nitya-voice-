import { AlertTriangle, Check, Copy, Cpu, Layers, Radio, Smartphone } from 'lucide-react';
import { useState } from 'react';

type SnippetKey = 'kotlin' | 'cpp' | 'manifest';

const CODE_SNIPPETS: Record<SnippetKey, { label: string; filename: string; code: string }> = {
  kotlin: {
    label: 'Kotlin Engine Bridge',
    filename: 'VoiceEngineBridge.kt',
    code: `package com.nityavoice.engine

// Pure engine bridge — strictly decoupled from Jetpack Compose UI
class VoiceEngineBridge {
    companion object {
        init {
            System.loadLibrary("nitya_voice_dsp")
        }
    }

    external fun startEngine(sampleRate: Int, framesPerBurst: Int): Boolean
    external fun stopEngine()
    external fun setEffectEnabled(enabled: Boolean)
    external fun setPresetParams(
        pitchSemitones: Float,
        chestCutHz: Float,
        formantFreqHz: Float,
        sweetnessDb: Float,
        airGainDb: Float,
        softnessCutoffHz: Float
    )
    external fun getInputLevelDb(): Float
}`,
  },
  cpp: {
    label: 'C++ Oboe DSP Engine',
    filename: 'NityaOboeEngine.cpp',
    code: `#include <oboe/Oboe.h>
#include <atomic>
#include "SignalsmithStretch.h" // MIT-licensed free formant-preserving shifter

class NityaOboeEngine : public oboe::AudioStreamDataCallback {
public:
    std::atomic<bool> effectEnabled{false};
    std::atomic<float> pitchSemitones{3.6f};

    bool start() {
        oboe::AudioStreamBuilder outBuilder;
        outBuilder.setDirection(oboe::Direction::Output)
            ->setPerformanceMode(oboe::PerformanceMode::LowLatency)
            ->setSharingMode(oboe::SharingMode::Exclusive)
            ->setFormat(oboe::AudioFormat::Float)
            ->setChannelCount(oboe::ChannelCount::Mono)
            ->setDataCallback(this)
            ->openStream(outputStream_);

        oboe::AudioStreamBuilder inBuilder;
        inBuilder.setDirection(oboe::Direction::Input)
            ->setInputPreset(oboe::InputPreset::VoiceCommunication)
            ->setPerformanceMode(oboe::PerformanceMode::LowLatency)
            ->setSharingMode(oboe::SharingMode::Exclusive)
            ->setFormat(oboe::AudioFormat::Float)
            ->setChannelCount(oboe::ChannelCount::Mono)
            ->openStream(inputStream_);

        inputStream_->requestStart();
        return outputStream_->requestStart() == oboe::Result::OK;
    }

    oboe::DataCallbackResult onAudioReady(
        oboe::AudioStream*, void* audioData, int32_t numFrames) override {
        auto* out = static_cast<float*>(audioData);
        inputStream_->read(inBuffer_, numFrames, 0);

        if (!effectEnabled.load(std::memory_order_relaxed)) {
            std::copy(inBuffer_, inBuffer_ + numFrames, out); // True bypass
            return oboe::DataCallbackResult::Continue;
        }
        // Run lock-free high-pass -> formant EQ -> pitch stretch -> soft limiter
        processFemaleVoiceDsp(inBuffer_, out, numFrames);
        return oboe::DataCallbackResult::Continue;
    }
};`,
  },
  manifest: {
    label: 'Android Manifest',
    filename: 'AndroidManifest.xml',
    code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <!-- Standard runtime microphone permission -->
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />

    <!-- Required on Android 14+ to keep low-latency audio active in background -->
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE" />

    <application android:label="NITYA VOICE">
        <service
            android:name=".service.VoiceEngineForegroundService"
            android:foregroundServiceType="microphone"
            android:exported="false" />
    </application>
</manifest>`,
  },
};

export function AndroidArchitectureView() {
  const [activeSnippet, setActiveSnippet] = useState<SnippetKey>('kotlin');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(CODE_SNIPPETS[activeSnippet].code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  return (
    <div className="space-y-6">
      {/* Honest OS Capability Boundary Notice */}
      <section className="rounded-2xl bg-[#140D24] border border-amber-400/28 p-5 sm:p-6">
        <div className="flex items-start gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-amber-400/12 border border-amber-400/25 flex items-center justify-center text-amber-300 shrink-0">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="space-y-2">
            <h2 className="font-display text-lg font-semibold text-[#F4F1FF]">
              Android System Microphone &amp; Free Fire Reality Check
            </h2>
            <p className="text-sm text-[#D1C9EB] leading-relaxed">
              Standard Android applications <strong className="text-[#F4F1FF] font-semibold">cannot replace Android&apos;s global system microphone</strong> or automatically inject processed voice audio into third-party games such as <strong className="text-[#F4F1FF] font-semibold">Free Fire</strong>.
            </p>
            <p className="text-xs sm:text-sm text-[#A69EC2] leading-relaxed">
              Android isolates every app&apos;s audio capture stream at the OS Audio Policy level for user privacy and security. When Free Fire opens the microphone, it reads directly from the hardware Audio HAL rather than another user-installed app. Any third-party Play Store app claiming automatic system-wide Free Fire voice injection without hardware or OEM hooks is misleading users.
            </p>
          </div>
        </div>
      </section>

      {/* Architecture Layers & Live Chat Paths Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Decoupled Native Architecture */}
        <section className="rounded-2xl bg-[#100B1C] border border-violet-300/14 p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#171029] border border-violet-300/16 flex items-center justify-center text-cyan-300 shrink-0">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F4F1FF]">
                Decoupled Android Architecture
              </h2>
              <p className="text-xs text-[#A69EC2]">
                100% free open-source toolchain · Zero paid cloud APIs
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-xl bg-[#150F25] border border-violet-300/12 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#F4F1FF]">01. Mobile UI Layer</span>
                <span className="text-xs text-cyan-300 font-mono">Jetpack Compose</span>
              </div>
              <p className="mt-1.5 text-xs text-[#B2A9CF] leading-relaxed">
                Renders the one-tap Power Core, waveform visualizer, preset cards, and privacy switches. Contains zero audio math and observes read-only <span className="font-mono text-[#DDD6F7]">StateFlow</span> streams.
              </p>
            </div>

            <div className="rounded-xl bg-[#150F25] border border-violet-300/12 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#F4F1FF]">02. Domain &amp; Service Bridge</span>
                <span className="text-xs text-cyan-300 font-mono">Kotlin + JNI</span>
              </div>
              <p className="mt-1.5 text-xs text-[#B2A9CF] leading-relaxed">
                Manages <span className="font-mono text-[#DDD6F7]">RECORD_AUDIO</span> permissions, Android 14+ Microphone Foreground Service lifecycle, Jetpack DataStore settings, and thread-safe atomic JNI parameter updates.
              </p>
            </div>

            <div className="rounded-xl bg-[#150F25] border border-violet-300/12 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-[#F4F1FF]">03. Native Low-Latency DSP Engine</span>
                <span className="text-xs text-cyan-300 font-mono">C++20 + Oboe</span>
              </div>
              <p className="mt-1.5 text-xs text-[#B2A9CF] leading-relaxed">
                Uses <strong className="text-[#E9E4FF]">Google Oboe</strong> (Apache 2.0) over native AAudio/OpenSL ES with <span className="font-mono text-[#DDD6F7]">LowLatency</span> + <span className="font-mono text-[#DDD6F7]">Exclusive</span> stream mode and <strong className="text-[#E9E4FF]">Signalsmith Stretch</strong> (MIT) for natural formant-preserving female pitch shifting without allocations on the audio callback thread.
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-violet-300/10 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A69EC2]">
            <span>Android Studio</span>
            <span aria-hidden="true">·</span>
            <span>Android NDK + CMake</span>
            <span aria-hidden="true">·</span>
            <span>Google Oboe (Free)</span>
            <span aria-hidden="true">·</span>
            <span>Signalsmith Stretch (MIT)</span>
          </div>
        </section>

        {/* Additional Integration Required for Live Voice Chat */}
        <section className="rounded-2xl bg-[#100B1C] border border-violet-300/14 p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#171029] border border-violet-300/16 flex items-center justify-center text-cyan-300 shrink-0">
              <Radio className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F4F1FF]">
                Required Integration for Live Voice Chat
              </h2>
              <p className="text-xs text-[#A69EC2]">
                Legitimate ways to route NITYA VOICE into live squad conversations
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-xl bg-[#150F25] border border-violet-300/12 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F1FF]">
                <Smartphone className="h-4 w-4 text-cyan-300 shrink-0" />
                <span>Option A · Companion WebRTC Squad Room (Software-Only, Free)</span>
              </div>
              <p className="mt-1.5 text-xs text-[#B2A9CF] leading-relaxed">
                Integrate Nitya Voice&apos;s C++ Oboe output buffer directly into an open-source <strong className="text-[#E9E4FF]">WebRTC</strong> voice channel inside the app. Squadmates join your Nitya room in the background while keeping Free Fire&apos;s built-in mic muted.
              </p>
            </div>

            <div className="rounded-xl bg-[#150F25] border border-violet-300/12 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F1FF]">
                <Cpu className="h-4 w-4 text-cyan-300 shrink-0" />
                <span>Option B · External USB-C / TRRS Audio Loopback (Works in Free Fire)</span>
              </div>
              <p className="mt-1.5 text-xs text-[#B2A9CF] leading-relaxed">
                Run NITYA VOICE on a secondary phone or USB-C audio interface and route its headphone output via a shielded 3.5mm TRRS attenuator cable into the gaming device&apos;s external mic input. Requires zero root and works natively with Free Fire&apos;s in-game voice chat.
              </p>
            </div>

            <div className="rounded-xl bg-[#150F25] border border-violet-300/12 p-4">
              <div className="text-sm font-semibold text-[#F4F1FF]">
                Option C · OEM Game Space Hooks (System-Privileged Only)
              </div>
              <p className="mt-1.5 text-xs text-[#B2A9CF] leading-relaxed">
                Built-in changers inside Xiaomi Game Turbo or ASUS ROG Armoury Crate rely on OEM-signed Audio HAL privileges not available to third-party Play Store developers. Rooted custom Audio HAL modules exist experimentally but break Play Store compliance and risk game anti-cheat detection.
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Copyable Native Starter Architecture Blueprint */}
      <section className="rounded-2xl bg-[#100B1C] border border-violet-300/14 p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#F4F1FF]">
              Native Android Starter Contract
            </h2>
            <p className="text-xs text-[#A69EC2] mt-0.5">
              Same engine/UI separation implemented in this web prototype, ready for Android Studio
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#090612] border border-violet-300/12 overflow-x-auto">
              {(Object.keys(CODE_SNIPPETS) as SnippetKey[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveSnippet(key)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeSnippet === key
                      ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/40'
                      : 'text-[#9B91BC] hover:text-[#E5E0F8]'
                  }`}
                >
                  {CODE_SNIPPETS[key].label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCopy}
              aria-label="Copy code snippet"
              className="min-h-[40px] px-3 py-2 rounded-xl bg-[#171029] border border-violet-300/16 text-xs font-medium text-[#E5E0F8] hover:border-cyan-400/50 hover:text-cyan-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-cyan-300" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-[#080510] border border-violet-300/12 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-violet-300/10 flex items-center justify-between text-xs text-[#9B91BC] font-mono">
            <span>{CODE_SNIPPETS[activeSnippet].filename}</span>
            <span>Free / Open-Source Stack</span>
          </div>
          <pre className="p-4 text-xs font-mono text-[#DDD6F7] overflow-x-auto leading-relaxed">
            <code>{CODE_SNIPPETS[activeSnippet].code}</code>
          </pre>
        </div>
      </section>
    </div>
  );
}
