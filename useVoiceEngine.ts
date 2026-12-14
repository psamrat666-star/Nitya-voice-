import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_PRIVACY_SETTINGS, VOICE_PRESETS } from '../engine/presets';
import {
  AudioInputDevice,
  AudioMeterSnapshot,
  AudioPrivacySettings,
  EngineTelemetry,
  MicPermissionState,
  TestPlaybackMode,
  VoiceDspParams,
} from '../engine/types';
import { VoiceEngine } from '../engine/VoiceEngine';

const STORAGE_KEY_SETTINGS = 'nitya_voice_settings_v1';
const STORAGE_KEY_PRESET = 'nitya_voice_preset_v1';

function loadStoredSettings(): AudioPrivacySettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (!raw) return DEFAULT_PRIVACY_SETTINGS;
    return { ...DEFAULT_PRIVACY_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PRIVACY_SETTINGS;
  }
}

function loadStoredPresetId(): string {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PRESET);
    if (raw && VOICE_PRESETS.some((p) => p.id === raw)) return raw;
  } catch {
    // ignore
  }
  return VOICE_PRESETS[0].id;
}

export function useVoiceEngine() {
  const engineRef = useRef<VoiceEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new VoiceEngine();
  }

  const [permissionState, setPermissionState] = useState<MicPermissionState>('idle');
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [devices, setDevices] = useState<AudioInputDevice[]>([]);

  const [voiceChangerOn, setVoiceChangerOn] = useState<boolean>(false);
  const [liveMonitorOn, setLiveMonitorOn] = useState<boolean>(false);
  const [micMuted, setMicMuted] = useState<boolean>(false);

  const [activePresetId, setActivePresetId] = useState<string>(loadStoredPresetId);
  const [dspParams, setDspParams] = useState<VoiceDspParams>(() => {
    const preset = VOICE_PRESETS.find((p) => p.id === loadStoredPresetId()) ?? VOICE_PRESETS[0];
    return { ...preset.params };
  });
  const [isCustomTuned, setIsCustomTuned] = useState<boolean>(false);

  const [settings, setSettings] = useState<AudioPrivacySettings>(loadStoredSettings);
  const [telemetry, setTelemetry] = useState<EngineTelemetry | null>(null);

  const [testState, setTestState] = useState<{
    mode: TestPlaybackMode;
    hasClip: boolean;
    clipDurationSec: number;
    recordingElapsedSec: number;
    playbackProgress: number;
  }>({
    mode: 'idle',
    hasClip: false,
    clipDurationSec: 0,
    recordingElapsedSec: 0,
    playbackProgress: 0,
  });

  // Subscribe UI state to decoupled engine events
  useEffect(() => {
    const engine = engineRef.current!;
    const unsubscribe = engine.subscribe({
      onPermissionChange: (state, err) => {
        setPermissionState(state);
        setPermissionError(err ?? null);
        if (state !== 'granted') {
          setLiveMonitorOn(false);
        }
      },
      onDevicesChange: setDevices,
      onTelemetryChange: setTelemetry,
      onEnabledChange: setVoiceChangerOn,
      onTestStateChange: setTestState,
    });

    engine.updateParams(dspParams);
    void engine.updateSettings(settings);

    return () => {
      unsubscribe();
    };
    // Run once on mount for engine subscription
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clean up audio resources on unmount
  useEffect(() => {
    const engine = engineRef.current;
    return () => {
      engine?.destroy();
    };
  }, []);

  // Privacy control: auto-mute microphone when tab/app goes into background
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && settings.autoMuteOnBackground && permissionState === 'granted') {
        engineRef.current?.setMuted(true);
        setMicMuted(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [settings.autoMuteOnBackground, permissionState]);

  const enableMicrophone = useCallback(async () => {
    return engineRef.current!.requestMicrophone();
  }, []);

  const disableMicrophone = useCallback(() => {
    engineRef.current!.disconnectMicrophone();
    setLiveMonitorOn(false);
    setMicMuted(false);
  }, []);

  const toggleVoiceChanger = useCallback(async () => {
    const next = !voiceChangerOn;
    // If turning ON and mic is not yet active and no recorded clip exists, request mic seamlessly
    if (next && permissionState !== 'granted' && !testState.hasClip) {
      const ok = await engineRef.current!.requestMicrophone();
      if (!ok) return;
    }
    engineRef.current!.setEnabled(next);
    setVoiceChangerOn(next);
  }, [voiceChangerOn, permissionState, testState.hasClip]);

  const setVoiceChangerState = useCallback((on: boolean) => {
    engineRef.current!.setEnabled(on);
    setVoiceChangerOn(on);
  }, []);

  const toggleLiveMonitor = useCallback(async () => {
    const next = !liveMonitorOn;
    const ok = await engineRef.current!.setLiveMonitor(next);
    if (ok) {
      setLiveMonitorOn(next);
    }
  }, [liveMonitorOn]);

  const toggleMicMute = useCallback(() => {
    const next = !micMuted;
    engineRef.current!.setMuted(next);
    setMicMuted(next);
  }, [micMuted]);

  const selectPreset = useCallback((presetId: string) => {
    const preset = VOICE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActivePresetId(preset.id);
    setDspParams({ ...preset.params });
    setIsCustomTuned(false);
    engineRef.current!.updateParams(preset.params);
    try {
      localStorage.setItem(STORAGE_KEY_PRESET, preset.id);
    } catch {
      // ignore storage quota
    }
  }, []);

  const updateDspParam = useCallback(<K extends keyof VoiceDspParams>(key: K, value: VoiceDspParams[K]) => {
    setDspParams((prev) => {
      const updated = { ...prev, [key]: value };
      engineRef.current!.updateParams(updated);
      return updated;
    });
    setIsCustomTuned(true);
  }, []);

  const resetActivePreset = useCallback(() => {
    const preset = VOICE_PRESETS.find((p) => p.id === activePresetId) ?? VOICE_PRESETS[0];
    setDspParams({ ...preset.params });
    setIsCustomTuned(false);
    engineRef.current!.updateParams(preset.params);
  }, [activePresetId]);

  const updateSettings = useCallback(
    <K extends keyof AudioPrivacySettings>(key: K, value: AudioPrivacySettings[K]) => {
      setSettings((prev) => {
        const next = { ...prev, [key]: value };
        try {
          localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(next));
        } catch {
          // ignore
        }
        void engineRef.current!.updateSettings(next);
        return next;
      });
    },
    []
  );

  const resetAllSettings = useCallback(() => {
    setSettings(DEFAULT_PRIVACY_SETTINGS);
    try {
      localStorage.removeItem(STORAGE_KEY_SETTINGS);
      localStorage.removeItem(STORAGE_KEY_PRESET);
    } catch {
      // ignore
    }
    const defaultPreset = VOICE_PRESETS[0];
    setActivePresetId(defaultPreset.id);
    setDspParams({ ...defaultPreset.params });
    setIsCustomTuned(false);
    engineRef.current!.updateParams(defaultPreset.params);
    void engineRef.current!.updateSettings(DEFAULT_PRIVACY_SETTINGS);
    engineRef.current!.clearRecordedClip();
  }, []);

  const startTestRecording = useCallback(async () => {
    if (liveMonitorOn) {
      await engineRef.current!.setLiveMonitor(false);
      setLiveMonitorOn(false);
    }
    return engineRef.current!.startTestRecording();
  }, [liveMonitorOn]);

  const finishTestRecording = useCallback((autoPlay = true) => {
    engineRef.current!.finishTestRecording(autoPlay);
  }, []);

  const playTestClip = useCallback(
    async (loop = false) => {
      if (liveMonitorOn) {
        await engineRef.current!.setLiveMonitor(false);
        setLiveMonitorOn(false);
      }
      return engineRef.current!.playTestClip(loop);
    },
    [liveMonitorOn]
  );

  const stopTestPlayback = useCallback(() => {
    engineRef.current!.stopTestPlayback();
  }, []);

  const clearRecordedClip = useCallback(() => {
    engineRef.current!.clearRecordedClip();
  }, []);

  const getMeterSnapshot = useCallback((): AudioMeterSnapshot => {
    return engineRef.current!.getMeterSnapshot();
  }, []);

  return {
    permissionState,
    permissionError,
    devices,
    voiceChangerOn,
    liveMonitorOn,
    micMuted,
    activePresetId,
    dspParams,
    isCustomTuned,
    settings,
    telemetry,
    testState,
    enableMicrophone,
    disableMicrophone,
    toggleVoiceChanger,
    setVoiceChangerState,
    toggleLiveMonitor,
    toggleMicMute,
    selectPreset,
    updateDspParam,
    resetActivePreset,
    updateSettings,
    resetAllSettings,
    startTestRecording,
    finishTestRecording,
    playTestClip,
    stopTestPlayback,
    clearRecordedClip,
    getMeterSnapshot,
  };
}
