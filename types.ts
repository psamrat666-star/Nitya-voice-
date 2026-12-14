export type LatencyProfileId = 'ultra-low' | 'balanced' | 'smooth';

export type MicPermissionState = 'idle' | 'requesting' | 'granted' | 'denied' | 'unsupported' | 'error';

export interface VoiceDspParams {
  /** Pitch shift in semitones (e.g., +2.2 to +5.5 for female styles) */
  pitchSemitones: number;
  /** High-pass chest cut frequency in Hz */
  chestCutHz: number;
  /** Low-mid mud reduction in dB (negative) */
  mudCutDb: number;
  /** Vocal formant brightness frequency in Hz */
  formantFreqHz: number;
  /** Vocal formant gain in dB */
  formantGainDb: number;
  /** Sweetness presence gain at ~2.8 kHz in dB */
  sweetnessDb: number;
  /** Breathy silky air shelf at ~7.2 kHz in dB */
  airGainDb: number;
  /** Softness low-pass cutoff in Hz (lower = softer/warmer) */
  softnessCutoffHz: number;
  /** Subtle warm micro-ambience blend (0 to 0.2) */
  warmthMix: number;
  /** Output trim gain (0.5 to 1.5) */
  outputGain: number;
}

export interface VoicePreset {
  id: string;
  name: string;
  character: string;
  description: string;
  pitchLabel: string;
  params: VoiceDspParams;
}

export interface AudioPrivacySettings {
  latencyProfile: LatencyProfileId;
  noiseGateEnabled: boolean;
  noiseGateThresholdDb: number;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  autoMuteOnBackground: boolean;
  autoClearTestClip: boolean;
  headphoneSafetyCap: boolean;
  selectedDeviceId: string;
}

export interface AudioMeterSnapshot {
  /** Normalized 0..1 level for visualizers */
  level: number;
  /** Calibrated RMS dBFS (-60 to 0) */
  db: number;
  /** Peak hold normalized 0..1 */
  peak: number;
  /** True when voice signal is above noise gate */
  isSpeaking: boolean;
  /** Time-domain waveform samples (64 points, -1..1) */
  waveform: Float32Array;
  /** Frequency spectrum energy bins (24 points, 0..1) */
  spectrum: Float32Array;
}

export interface EngineTelemetry {
  sampleRate: number;
  baseLatencyMs: number;
  outputLatencyMs: number;
  workletWindowMs: number;
  totalEstimatedLatencyMs: number;
  usingWorklet: boolean;
}

export interface AudioInputDevice {
  deviceId: string;
  label: string;
}

export type TestPlaybackMode = 'idle' | 'recording' | 'playing';
