import { PITCH_WORKLET_PROCESSOR_CODE } from './pitchWorkletCode';
import { DEFAULT_PRIVACY_SETTINGS, LATENCY_PROFILES, VOICE_PRESETS } from './presets';
import {
  AudioInputDevice,
  AudioMeterSnapshot,
  AudioPrivacySettings,
  EngineTelemetry,
  MicPermissionState,
  TestPlaybackMode,
  VoiceDspParams,
} from './types';

export interface VoiceEngineListener {
  onPermissionChange?: (state: MicPermissionState, error?: string | null) => void;
  onDevicesChange?: (devices: AudioInputDevice[]) => void;
  onTelemetryChange?: (telemetry: EngineTelemetry) => void;
  onEnabledChange?: (enabled: boolean) => void;
  onTestStateChange?: (state: {
    mode: TestPlaybackMode;
    hasClip: boolean;
    clipDurationSec: number;
    recordingElapsedSec: number;
    playbackProgress: number;
  }) => void;
}

/**
 * Real-time ScriptProcessor fallback pitch shifter (used only if AudioWorklet is unavailable).
 * Runs the exact same 4-point Hermite Hann-windowed overlap-add pitch shifter & soft noise gate
 * so female voice pitch shifting never silently drops to EQ-only on older Android WebViews.
 */
class FallbackPitchShifter {
  readonly node: ScriptProcessorNode;
  private bufferSize = 16384;
  private bufferMask = 16383;
  private buffer = new Float32Array(16384);
  private writeIndex = 0;
  private phase = 0;
  private smoothedRatio = 1.23;
  private smoothedWindowSamples: number;
  private envRms = 0;
  private gateGain = 1.0;
  private dcPrevIn = 0;
  private dcPrevOut = 0;

  pitchRatio = 1.23;
  windowMs = 32;
  gateEnabled = true;
  gateThresholdDb = -46;

  constructor(ctx: AudioContext) {
    this.smoothedWindowSamples = Math.round((32 / 1000) * ctx.sampleRate);
    // 512 samples (~10.6 ms at 48 kHz) keeps fallback latency low
    this.node = ctx.createScriptProcessor(512, 1, 1);
    this.node.onaudioprocess = (event) => {
      const inCh = event.inputBuffer.getChannelData(0);
      const outCh = event.outputBuffer.getChannelData(0);
      const sr = ctx.sampleRate;

      const targetWindowSamples = Math.max(
        256,
        Math.min(4096, Math.round((this.windowMs / 1000) * sr))
      );
      this.smoothedRatio += (this.pitchRatio - this.smoothedRatio) * 0.14;
      this.smoothedWindowSamples += (targetWindowSamples - this.smoothedWindowSamples) * 0.1;

      const win = this.smoothedWindowSamples;
      const phaseInc = (this.smoothedRatio - 1.0) / win;
      const baseDelay = 6.0;
      const gateThreshLinear = Math.pow(10, this.gateThresholdDb / 20);

      for (let i = 0; i < outCh.length; i++) {
        const rawIn = inCh[i];
        const dcClean = rawIn - this.dcPrevIn + 0.995 * this.dcPrevOut;
        this.dcPrevIn = rawIn;
        this.dcPrevOut = dcClean;

        const absIn = Math.abs(dcClean);
        this.envRms = this.envRms * 0.985 + absIn * 0.015;
        let targetGate = 1.0;
        if (this.gateEnabled && this.envRms < gateThreshLinear) {
          const r = this.envRms / Math.max(1e-6, gateThreshLinear);
          targetGate = Math.max(0.05, r * r);
        }
        const coeff = targetGate > this.gateGain ? 0.045 : 0.0025;
        this.gateGain += (targetGate - this.gateGain) * coeff;

        this.buffer[this.writeIndex] = dcClean * this.gateGain;

        this.phase += phaseInc;
        if (this.phase >= 1.0) this.phase -= 1.0;
        else if (this.phase < 0.0) this.phase += 1.0;

        const p1 = this.phase;
        const p2 = p1 >= 0.5 ? p1 - 0.5 : p1 + 0.5;
        const s1 = this.readCubic(baseDelay + (1.0 - p1) * win);
        const s2 = this.readCubic(baseDelay + (1.0 - p2) * win);

        const sin1 = Math.sin(Math.PI * p1);
        const w1 = sin1 * sin1;
        outCh[i] = Math.tanh((s1 * w1 + s2 * (1.0 - w1)) * 0.98);

        this.writeIndex = (this.writeIndex + 1) & this.bufferMask;
      }
    };
  }

  private readCubic(delaySamples: number): number {
    let readPos = this.writeIndex - delaySamples;
    while (readPos < 0) readPos += this.bufferSize;
    const i1 = Math.floor(readPos) & this.bufferMask;
    const i0 = (i1 - 1) & this.bufferMask;
    const i2 = (i1 + 1) & this.bufferMask;
    const i3 = (i1 + 2) & this.bufferMask;
    const t = readPos - Math.floor(readPos);

    const y0 = this.buffer[i0];
    const y1 = this.buffer[i1];
    const y2 = this.buffer[i2];
    const y3 = this.buffer[i3];

    const c0 = y1;
    const c1 = 0.5 * (y2 - y0);
    const c2 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3;
    const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
    return ((c3 * t + c2) * t + c1) * t + c0;
  }

  dispose() {
    this.node.onaudioprocess = null;
    try {
      this.node.disconnect();
    } catch {
      // ignore
    }
  }
}

/**
 * Decoupled Voice Processing Engine (Real-Time Web Audio DSP implementation).
 * Mirrors the planned native Android C++ Oboe + DSP architecture:
 * zero UI framework dependencies, reactive listener interface,
 * true zero-DSP bypass (OFF), real-time female preset DSP (ON), and private TEST audition.
 */
export class VoiceEngine {
  private ctx: AudioContext | null = null;
  private workletLoaded = false;
  private usingWorklet = false;

  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micGateGain: GainNode | null = null;

  // Shared DSP Bus (receives either Live Mic or Private Test Playback clip)
  private busInput: GainNode | null = null;

  // Wet (Female Voice Effect) Chain Nodes
  private chestHighPass: BiquadFilterNode | null = null;
  private mudCutFilter: BiquadFilterNode | null = null;
  private pitchNode: AudioWorkletNode | null = null;
  private fallbackPitchShifter: FallbackPitchShifter | null = null;
  private formantFilter: BiquadFilterNode | null = null;
  private sweetnessFilter: BiquadFilterNode | null = null;
  private airShelfFilter: BiquadFilterNode | null = null;
  private softnessLowPass: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private warmthDelay: DelayNode | null = null;
  private warmthFilter: BiquadFilterNode | null = null;
  private warmthGain: GainNode | null = null;
  private wetOutputGain: GainNode | null = null;

  // Dry/Wet Click-free Crossfader
  private wetMixGain: GainNode | null = null;
  private dryMixGain: GainNode | null = null;

  // Monitoring, Metering, and Processed Stream Output
  private postMixer: GainNode | null = null;
  private monitorGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private processedDestination: MediaStreamAudioDestinationNode | null = null;

  // State
  private enabled = false;
  private liveMonitorEnabled = false;
  private muted = false;
  private params: VoiceDspParams = { ...VOICE_PRESETS[0].params };
  private settings: AudioPrivacySettings = { ...DEFAULT_PRIVACY_SETTINGS };

  // Private Test Voice Recorder (100% in-memory raw dry PCM, never leaves device)
  private testMode: TestPlaybackMode = 'idle';
  private recordedBuffer: AudioBuffer | null = null;
  private recordingChunks: Float32Array[] = [];
  private dryCaptureWorkletNode: AudioWorkletNode | null = null;
  private dryCaptureFallbackNode: ScriptProcessorNode | null = null;
  private recorderSilentGain: GainNode | null = null;
  private recordingStartTime = 0;
  private recordingTimerId: number | null = null;
  private maxRecordSeconds = 8;

  private playbackSource: AudioBufferSourceNode | null = null;
  private playbackStartTime = 0;
  private playbackProgressRaf: number | null = null;
  private playbackLoop = false;

  // Meter scratch buffers
  private timeData = new Float32Array(256);
  private freqData = new Uint8Array(128);
  private waveformOut = new Float32Array(64);
  private spectrumOut = new Float32Array(24);
  private peakHold = 0;
  private peakDecayCounter = 0;

  private listeners = new Set<VoiceEngineListener>();

  subscribe(listener: VoiceEngineListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Real processed MediaStream carrying female effect (ON) or untouched mic (OFF) */
  getProcessedStream(): MediaStream | null {
    return this.processedDestination?.stream ?? null;
  }

  private emitPermission(state: MicPermissionState, error?: string | null) {
    this.listeners.forEach((l) => l.onPermissionChange?.(state, error ?? null));
  }

  private emitDevices(devices: AudioInputDevice[]) {
    this.listeners.forEach((l) => l.onDevicesChange?.(devices));
  }

  private emitEnabled(on: boolean) {
    this.listeners.forEach((l) => l.onEnabledChange?.(on));
  }

  private emitTelemetry() {
    if (!this.ctx) return;
    const baseMs = (this.ctx.baseLatency ?? 0.01) * 1000;
    const outputMs =
      ((this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0.012) * 1000;
    const workletWindowMs = LATENCY_PROFILES[this.settings.latencyProfile].windowMs;
    const fallbackBufferMs = this.usingWorklet ? 0 : (512 / this.ctx.sampleRate) * 1000;
    const effectiveWindowDelay = workletWindowMs * 0.5 + fallbackBufferMs;

    const telemetry: EngineTelemetry = {
      sampleRate: this.ctx.sampleRate,
      baseLatencyMs: Number(baseMs.toFixed(1)),
      outputLatencyMs: Number(outputMs.toFixed(1)),
      workletWindowMs,
      totalEstimatedLatencyMs: Number((baseMs + outputMs + effectiveWindowDelay).toFixed(1)),
      usingWorklet: this.usingWorklet,
    };
    this.listeners.forEach((l) => l.onTelemetryChange?.(telemetry));
  }

  private emitTestState(recordingElapsedSec = 0, playbackProgress = 0) {
    this.listeners.forEach((l) =>
      l.onTestStateChange?.({
        mode: this.testMode,
        hasClip: Boolean(this.recordedBuffer),
        clipDurationSec: this.recordedBuffer ? this.recordedBuffer.duration : 0,
        recordingElapsedSec,
        playbackProgress,
      })
    );
  }

  private async loadWorkletModule(ctx: AudioContext): Promise<boolean> {
    if (!ctx.audioWorklet) return false;

    // Attempt 1: standard Blob URL
    try {
      const blob = new Blob([PITCH_WORKLET_PROCESSOR_CODE], {
        type: 'application/javascript',
      });
      const blobUrl = URL.createObjectURL(blob);
      try {
        await ctx.audioWorklet.addModule(blobUrl);
        return true;
      } finally {
        URL.revokeObjectURL(blobUrl);
      }
    } catch {
      // Attempt 2: data URL fallback for stricter CSP sandboxes
      try {
        const dataUrl = `data:application/javascript;charset=utf-8,${encodeURIComponent(
          PITCH_WORKLET_PROCESSOR_CODE
        )}`;
        await ctx.audioWorklet.addModule(dataUrl);
        return true;
      } catch (err) {
        console.warn('AudioWorklet unavailable; activating low-latency fallback pitch shifter:', err);
        return false;
      }
    }
  }

  /** Initialize AudioContext and construct the decoupled DSP pipeline */
  private async ensureContextAndGraph(): Promise<void> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    if (!this.workletLoaded) {
      const ok = await this.loadWorkletModule(this.ctx);
      this.workletLoaded = true;
      this.usingWorklet = ok;
    }

    if (this.busInput) {
      return;
    }

    const ctx = this.ctx;

    this.busInput = ctx.createGain();
    this.busInput.gain.value = 1.0;

    this.inputAnalyser = ctx.createAnalyser();
    this.inputAnalyser.fftSize = 256;
    this.inputAnalyser.smoothingTimeConstant = 0.72;
    this.busInput.connect(this.inputAnalyser);

    // --- DRY PATH (Original Microphone Voice — 0 ms added DSP, unchanged) ---
    this.dryMixGain = ctx.createGain();
    this.dryMixGain.gain.value = this.enabled ? 0.0 : 1.0;

    // --- WET PATH (Soft Natural Female Voice DSP Chain) ---
    this.chestHighPass = ctx.createBiquadFilter();
    this.chestHighPass.type = 'highpass';
    this.chestHighPass.Q.value = 0.72;

    this.mudCutFilter = ctx.createBiquadFilter();
    this.mudCutFilter.type = 'peaking';
    this.mudCutFilter.frequency.value = 305;
    this.mudCutFilter.Q.value = 1.15;

    if (this.usingWorklet) {
      this.pitchNode = new AudioWorkletNode(ctx, 'nitya-pitch-shift-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
    } else {
      this.fallbackPitchShifter = new FallbackPitchShifter(ctx);
    }

    this.formantFilter = ctx.createBiquadFilter();
    this.formantFilter.type = 'peaking';
    this.formantFilter.Q.value = 1.25;

    this.sweetnessFilter = ctx.createBiquadFilter();
    this.sweetnessFilter.type = 'peaking';
    this.sweetnessFilter.frequency.value = 2850;
    this.sweetnessFilter.Q.value = 1.2;

    this.airShelfFilter = ctx.createBiquadFilter();
    this.airShelfFilter.type = 'highshelf';
    this.airShelfFilter.frequency.value = 7200;

    this.softnessLowPass = ctx.createBiquadFilter();
    this.softnessLowPass.type = 'lowpass';
    this.softnessLowPass.Q.value = 0.6;

    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -20;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 3.2;
    this.compressor.attack.value = 0.006;
    this.compressor.release.value = 0.14;

    // Subtle micro-warmth reflection
    this.warmthDelay = ctx.createDelay(0.05);
    this.warmthDelay.delayTime.value = 0.013;
    this.warmthFilter = ctx.createBiquadFilter();
    this.warmthFilter.type = 'lowpass';
    this.warmthFilter.frequency.value = 3600;
    this.warmthGain = ctx.createGain();

    this.wetOutputGain = ctx.createGain();
    this.wetMixGain = ctx.createGain();
    this.wetMixGain.gain.value = this.enabled ? 1.0 : 0.0;

    this.postMixer = ctx.createGain();
    this.postMixer.gain.value = 1.0;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.78;

    this.monitorGain = ctx.createGain();
    this.monitorGain.gain.value = 0.0;

    if (typeof ctx.createMediaStreamDestination === 'function') {
      this.processedDestination = ctx.createMediaStreamDestination();
    }

    // Wire Dry Path (unchanged original voice)
    this.busInput.connect(this.dryMixGain);
    this.dryMixGain.connect(this.postMixer);

    // Wire Wet Path (selected female voice preset)
    this.busInput.connect(this.chestHighPass);
    this.chestHighPass.connect(this.mudCutFilter);

    if (this.pitchNode) {
      this.mudCutFilter.connect(this.pitchNode);
      this.pitchNode.connect(this.formantFilter);
    } else if (this.fallbackPitchShifter) {
      this.mudCutFilter.connect(this.fallbackPitchShifter.node);
      this.fallbackPitchShifter.node.connect(this.formantFilter);
    } else {
      this.mudCutFilter.connect(this.formantFilter);
    }

    this.formantFilter.connect(this.sweetnessFilter);
    this.sweetnessFilter.connect(this.airShelfFilter);
    this.airShelfFilter.connect(this.softnessLowPass);
    this.softnessLowPass.connect(this.compressor);

    // Parallel warmth reflection
    this.compressor.connect(this.wetOutputGain);
    this.compressor.connect(this.warmthDelay);
    this.warmthDelay.connect(this.warmthFilter);
    this.warmthFilter.connect(this.warmthGain);
    this.warmthGain.connect(this.wetOutputGain);

    this.wetOutputGain.connect(this.wetMixGain);
    this.wetMixGain.connect(this.postMixer);

    // Post-mix analyser, processed WebRTC-ready stream, & private monitor output
    this.postMixer.connect(this.analyser);
    if (this.processedDestination) {
      this.postMixer.connect(this.processedDestination);
    }
    this.postMixer.connect(this.monitorGain);
    this.monitorGain.connect(ctx.destination);

    this.applyParamsToNodes();
    this.applySettingsToNodes();
    this.emitTelemetry();
  }

  /** Request microphone permission and attach live input to the engine */
  async requestMicrophone(deviceId?: string): Promise<boolean> {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.emitPermission(
        'unsupported',
        'Microphone capture is not supported in this browser environment.'
      );
      return false;
    }

    this.emitPermission('requesting');

    try {
      await this.ensureContextAndGraph();
      this.stopMicrophoneStreamOnly();

      const targetDevice = deviceId ?? this.settings.selectedDeviceId;
      const baseConstraints: MediaTrackConstraints = {
        echoCancellation: this.settings.echoCancellation,
        noiseSuppression: this.settings.noiseSuppression,
        autoGainControl: this.settings.autoGainControl,
        channelCount: 1,
      };

      const audioConstraints: MediaTrackConstraints =
        targetDevice && targetDevice !== 'default'
          ? { ...baseConstraints, deviceId: { exact: targetDevice } }
          : baseConstraints;

      try {
        this.micStream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false,
        });
      } catch (firstErr) {
        const errName = (firstErr as DOMException)?.name;
        // If a saved deviceId was unplugged, fall back cleanly to system default mic
        if (
          targetDevice &&
          targetDevice !== 'default' &&
          (errName === 'OverconstrainedError' || errName === 'NotFoundError')
        ) {
          this.micStream = await navigator.mediaDevices.getUserMedia({
            audio: baseConstraints,
            video: false,
          });
        } else {
          throw firstErr;
        }
      }

      if (!this.ctx || !this.busInput) return false;
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      // Detect unexpected hardware disconnect or OS mic revocation
      const audioTrack = this.micStream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.onended = () => {
          if (this.micStream && this.micStream.getAudioTracks()[0] === audioTrack) {
            this.disconnectMicrophone();
          }
        };
      }

      this.micSource = this.ctx.createMediaStreamSource(this.micStream);
      this.micGateGain = this.ctx.createGain();
      this.micGateGain.gain.value = this.muted ? 0 : 1;

      this.micSource.connect(this.micGateGain);
      this.micGateGain.connect(this.busInput);

      await this.refreshInputDevices();
      this.updateOutputRouting();
      this.emitPermission('granted');
      this.emitTelemetry();
      return true;
    } catch (err) {
      const domErr = err as DOMException;
      if (domErr?.name === 'NotAllowedError' || domErr?.name === 'PermissionDeniedError') {
        this.emitPermission(
          'denied',
          'Microphone permission was denied. Allow microphone access in browser settings and try again.'
        );
      } else if (domErr?.name === 'NotFoundError' || domErr?.name === 'DevicesNotFoundError') {
        this.emitPermission('error', 'No microphone device was detected on this device.');
      } else {
        this.emitPermission('error', domErr?.message || 'Unable to access microphone.');
      }
      return false;
    }
  }

  async refreshInputDevices(): Promise<AudioInputDevice[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const inputs = list
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId || 'default',
          label: d.label || `Microphone ${idx + 1}`,
        }));
      this.emitDevices(inputs);
      return inputs;
    } catch {
      return [];
    }
  }

  private stopMicrophoneStreamOnly() {
    if (this.micGateGain) {
      try {
        this.micGateGain.disconnect();
      } catch {
        // ignore
      }
      this.micGateGain = null;
    }
    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {
        // ignore
      }
      this.micSource = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => {
        t.onended = null;
        t.stop();
      });
      this.micStream = null;
    }
  }

  disconnectMicrophone() {
    this.stopTestRecording();
    this.stopTestPlayback();
    this.liveMonitorEnabled = false;
    this.stopMicrophoneStreamOnly();
    this.updateOutputRouting();
    this.emitPermission('idle');
  }

  /** One-tap Voice Changer ON/OFF with smooth click-free crossfade */
  setEnabled(on: boolean) {
    this.enabled = on;
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.ctx || !this.wetMixGain || !this.dryMixGain) return;
    const now = this.ctx.currentTime;
    this.wetMixGain.gain.cancelScheduledValues(now);
    this.dryMixGain.gain.cancelScheduledValues(now);
    this.wetMixGain.gain.setTargetAtTime(on ? 1.0 : 0.0, now, 0.014);
    this.dryMixGain.gain.setTargetAtTime(on ? 0.0 : 1.0, now, 0.014);
  }

  /** Toggle private real-time headphone monitor */
  async setLiveMonitor(on: boolean): Promise<boolean> {
    if (on && !this.micStream) {
      const ok = await this.requestMicrophone();
      if (!ok) return false;
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    if (on && this.testMode === 'playing') {
      this.stopTestPlayback();
    }
    this.liveMonitorEnabled = on;
    this.updateOutputRouting();
    return true;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.updateOutputRouting();
  }

  private updateOutputRouting() {
    if (!this.ctx || !this.monitorGain) return;
    const now = this.ctx.currentTime;
    const shouldHearOutput =
      (this.liveMonitorEnabled && this.testMode !== 'recording') || this.testMode === 'playing';
    const maxSafeGain = this.settings.headphoneSafetyCap ? 0.85 : 1.0;

    this.monitorGain.gain.cancelScheduledValues(now);
    this.monitorGain.gain.setTargetAtTime(shouldHearOutput ? maxSafeGain : 0.0, now, 0.016);

    // Mute live mic while playing back a recorded test clip so there is zero mic bleed
    if (this.micGateGain) {
      const allowMic = !this.muted && this.testMode !== 'playing';
      this.micGateGain.gain.cancelScheduledValues(now);
      this.micGateGain.gain.setTargetAtTime(allowMic ? 1.0 : 0.0, now, 0.014);
    }
  }

  /** Update real-time DSP parameters smoothly */
  updateParams(next: VoiceDspParams) {
    this.params = { ...next };
    this.applyParamsToNodes();
  }

  private applyParamsToNodes() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const p = this.params;
    const ratio = Math.pow(2, p.pitchSemitones / 12);

    if (this.chestHighPass) {
      this.chestHighPass.frequency.setTargetAtTime(p.chestCutHz, now, 0.02);
    }
    if (this.mudCutFilter) {
      this.mudCutFilter.gain.setTargetAtTime(p.mudCutDb, now, 0.02);
    }
    if (this.pitchNode) {
      const pitchParam = this.pitchNode.parameters.get('pitchRatio');
      if (pitchParam) {
        pitchParam.setTargetAtTime(ratio, now, 0.02);
      }
    }
    if (this.fallbackPitchShifter) {
      this.fallbackPitchShifter.pitchRatio = ratio;
    }
    if (this.formantFilter) {
      this.formantFilter.frequency.setTargetAtTime(p.formantFreqHz, now, 0.02);
      this.formantFilter.gain.setTargetAtTime(p.formantGainDb, now, 0.02);
    }
    if (this.sweetnessFilter) {
      this.sweetnessFilter.gain.setTargetAtTime(p.sweetnessDb, now, 0.02);
    }
    if (this.airShelfFilter) {
      this.airShelfFilter.gain.setTargetAtTime(p.airGainDb, now, 0.02);
    }
    if (this.softnessLowPass) {
      this.softnessLowPass.frequency.setTargetAtTime(p.softnessCutoffHz, now, 0.02);
    }
    if (this.warmthGain) {
      this.warmthGain.gain.setTargetAtTime(p.warmthMix, now, 0.02);
    }
    if (this.wetOutputGain) {
      this.wetOutputGain.gain.setTargetAtTime(p.outputGain, now, 0.02);
    }
  }

  async updateSettings(next: AudioPrivacySettings) {
    const needsMicRestart =
      Boolean(this.micStream) &&
      (next.echoCancellation !== this.settings.echoCancellation ||
        next.noiseSuppression !== this.settings.noiseSuppression ||
        next.autoGainControl !== this.settings.autoGainControl ||
        next.selectedDeviceId !== this.settings.selectedDeviceId);

    this.settings = { ...next };
    this.applySettingsToNodes();
    this.updateOutputRouting();
    this.emitTelemetry();

    if (needsMicRestart) {
      await this.requestMicrophone(next.selectedDeviceId);
    }
  }

  private applySettingsToNodes() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const windowMs = LATENCY_PROFILES[this.settings.latencyProfile].windowMs;

    if (this.pitchNode) {
      const winParam = this.pitchNode.parameters.get('windowMs');
      const gateEnParam = this.pitchNode.parameters.get('gateEnabled');
      const gateThParam = this.pitchNode.parameters.get('gateThresholdDb');

      if (winParam) winParam.setTargetAtTime(windowMs, now, 0.03);
      if (gateEnParam) gateEnParam.setValueAtTime(this.settings.noiseGateEnabled ? 1 : 0, now);
      if (gateThParam) gateThParam.setTargetAtTime(this.settings.noiseGateThresholdDb, now, 0.02);
    }

    if (this.fallbackPitchShifter) {
      this.fallbackPitchShifter.windowMs = windowMs;
      this.fallbackPitchShifter.gateEnabled = this.settings.noiseGateEnabled;
      this.fallbackPitchShifter.gateThresholdDb = this.settings.noiseGateThresholdDb;
    }
  }

  // --- PRIVATE TEST VOICE RECORDER & REAL-TIME A/B AUDITION ---

  private teardownDryRecorderNodes() {
    if (this.dryCaptureWorkletNode) {
      try {
        this.dryCaptureWorkletNode.port.postMessage({ type: 'record', active: false });
        this.dryCaptureWorkletNode.port.onmessage = null;
        this.dryCaptureWorkletNode.disconnect();
      } catch {
        // ignore
      }
      this.dryCaptureWorkletNode = null;
    }
    if (this.dryCaptureFallbackNode) {
      try {
        this.dryCaptureFallbackNode.disconnect();
      } catch {
        // ignore
      }
      this.dryCaptureFallbackNode.onaudioprocess = null;
      this.dryCaptureFallbackNode = null;
    }
    if (this.recorderSilentGain) {
      try {
        this.recorderSilentGain.disconnect();
      } catch {
        // ignore
      }
      this.recorderSilentGain = null;
    }
  }

  async startTestRecording(): Promise<boolean> {
    if (!this.micStream) {
      const ok = await this.requestMicrophone();
      if (!ok) return false;
    }
    if (!this.ctx || !this.micSource) return false;

    this.stopTestPlayback();
    this.stopTestRecording();

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    this.recordingChunks = [];
    this.testMode = 'recording';
    this.recordingStartTime = performance.now();
    this.updateOutputRouting();

    // Capture raw dry PCM directly off micSource so user can switch ON/OFF & presets live on playback
    const silentGain = this.ctx.createGain();
    silentGain.gain.value = 0;
    this.recorderSilentGain = silentGain;

    if (this.usingWorklet) {
      const captureNode = new AudioWorkletNode(this.ctx, 'nitya-dry-capture-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      captureNode.port.onmessage = (event) => {
        if (this.testMode !== 'recording') return;
        const msg = event.data;
        if (msg?.type === 'pcm' && msg.samples instanceof Float32Array) {
          this.recordingChunks.push(msg.samples);
        }
      };
      this.micSource.connect(captureNode);
      captureNode.connect(silentGain);
      silentGain.connect(this.ctx.destination);
      captureNode.port.postMessage({ type: 'record', active: true });
      this.dryCaptureWorkletNode = captureNode;
    } else {
      const processor = this.ctx.createScriptProcessor(1024, 1, 1);
      processor.onaudioprocess = (event) => {
        if (this.testMode !== 'recording') return;
        const inputData = event.inputBuffer.getChannelData(0);
        this.recordingChunks.push(new Float32Array(inputData));
      };
      this.micSource.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(this.ctx.destination);
      this.dryCaptureFallbackNode = processor;
    }

    this.emitTestState(0, 0);

    this.recordingTimerId = window.setInterval(() => {
      const elapsed = (performance.now() - this.recordingStartTime) / 1000;
      if (elapsed >= this.maxRecordSeconds) {
        this.finishTestRecording(true);
      } else {
        this.emitTestState(elapsed, 0);
      }
    }, 80);

    return true;
  }

  finishTestRecording(autoPlay = true) {
    if (this.testMode !== 'recording') return;

    if (this.recordingTimerId !== null) {
      window.clearInterval(this.recordingTimerId);
      this.recordingTimerId = null;
    }

    this.teardownDryRecorderNodes();

    const totalLength = this.recordingChunks.reduce((acc, c) => acc + c.length, 0);
    if (this.ctx && totalLength > 0) {
      const buffer = this.ctx.createBuffer(1, totalLength, this.ctx.sampleRate);
      const channel = buffer.getChannelData(0);
      let offset = 0;
      for (const chunk of this.recordingChunks) {
        channel.set(chunk, offset);
        offset += chunk.length;
      }
      this.recordedBuffer = buffer;
    }
    this.recordingChunks = [];
    this.testMode = 'idle';
    this.updateOutputRouting();
    this.emitTestState(0, 0);

    if (autoPlay && this.recordedBuffer) {
      // Ensure TEST immediately auditions the processed female voice privately
      if (!this.enabled) {
        this.setEnabled(true);
        this.emitEnabled(true);
      }
      void this.playTestClip(false);
    }
  }

  stopTestRecording() {
    if (this.testMode === 'recording') {
      this.finishTestRecording(false);
    }
  }

  async playTestClip(loop = false): Promise<boolean> {
    if (!this.recordedBuffer) return false;
    await this.ensureContextAndGraph();
    if (!this.ctx || !this.busInput) return false;

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    this.stopTestPlayback();
    this.playbackLoop = loop;

    const src = this.ctx.createBufferSource();
    src.buffer = this.recordedBuffer;
    src.loop = loop;
    src.connect(this.busInput);

    this.playbackSource = src;
    this.testMode = 'playing';
    this.playbackStartTime = this.ctx.currentTime;
    this.updateOutputRouting();

    src.onended = () => {
      if (this.playbackSource !== src) return;
      this.playbackSource = null;
      this.testMode = 'idle';
      if (this.playbackProgressRaf !== null) {
        cancelAnimationFrame(this.playbackProgressRaf);
        this.playbackProgressRaf = null;
      }
      if (this.settings.autoClearTestClip) {
        this.recordedBuffer = null;
      }
      this.updateOutputRouting();
      this.emitTestState(0, 0);
    };

    src.start();

    const duration = Math.max(0.05, this.recordedBuffer.duration);
    const tick = () => {
      if (this.testMode !== 'playing' || !this.ctx) return;
      const elapsed = this.ctx.currentTime - this.playbackStartTime;
      const progress = this.playbackLoop
        ? (elapsed % duration) / duration
        : Math.min(1, elapsed / duration);
      this.emitTestState(0, progress);
      this.playbackProgressRaf = requestAnimationFrame(tick);
    };
    this.playbackProgressRaf = requestAnimationFrame(tick);
    return true;
  }

  stopTestPlayback() {
    if (this.playbackProgressRaf !== null) {
      cancelAnimationFrame(this.playbackProgressRaf);
      this.playbackProgressRaf = null;
    }
    if (this.playbackSource) {
      const src = this.playbackSource;
      this.playbackSource = null;
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // ignore
      }
    }
    if (this.testMode === 'playing') {
      this.testMode = 'idle';
      this.updateOutputRouting();
      this.emitTestState(0, 0);
    }
  }

  clearRecordedClip() {
    this.stopTestPlayback();
    this.recordedBuffer = null;
    this.emitTestState(0, 0);
  }

  /** Pull real-time amplitude, dBFS, waveform, and spectrum snapshot for UI rendering */
  getMeterSnapshot(): AudioMeterSnapshot {
    const activeAnalyser =
      this.testMode === 'playing' || this.enabled ? this.analyser : this.inputAnalyser;

    if (!activeAnalyser || (!this.micStream && this.testMode !== 'playing')) {
      this.waveformOut.fill(0);
      this.spectrumOut.fill(0);
      this.peakHold = Math.max(0, this.peakHold - 0.04);
      return {
        level: 0,
        db: -60,
        peak: this.peakHold,
        isSpeaking: false,
        waveform: this.waveformOut,
        spectrum: this.spectrumOut,
      };
    }

    activeAnalyser.getFloatTimeDomainData(this.timeData);
    activeAnalyser.getByteFrequencyData(this.freqData);

    let sumSq = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const v = Number.isFinite(this.timeData[i]) ? this.timeData[i] : 0;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / this.timeData.length);
    const db = rms > 0.00001 ? Math.max(-60, Math.min(0, 20 * Math.log10(rms))) : -60;
    const normalized = Math.max(0, Math.min(1, (db + 60) / 56));

    if (normalized > this.peakHold) {
      this.peakHold = normalized;
      this.peakDecayCounter = 18;
    } else if (this.peakDecayCounter > 0) {
      this.peakDecayCounter--;
    } else {
      this.peakHold = Math.max(normalized, this.peakHold - 0.02);
    }

    const step = Math.floor(this.timeData.length / this.waveformOut.length);
    for (let i = 0; i < this.waveformOut.length; i++) {
      const sample = this.timeData[i * step] ?? 0;
      this.waveformOut[i] = Number.isFinite(sample) ? sample : 0;
    }

    for (let i = 0; i < this.spectrumOut.length; i++) {
      const binIndex = Math.min(this.freqData.length - 1, Math.floor(1 + i * 2.2));
      this.spectrumOut[i] = (this.freqData[binIndex] ?? 0) / 255;
    }

    return {
      level: normalized,
      db: Math.round(db),
      peak: this.peakHold,
      isSpeaking: db > this.settings.noiseGateThresholdDb + 2,
      waveform: this.waveformOut,
      spectrum: this.spectrumOut,
    };
  }

  destroy() {
    this.disconnectMicrophone();
    if (this.fallbackPitchShifter) {
      this.fallbackPitchShifter.dispose();
      this.fallbackPitchShifter = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
