/**
 * Standalone AudioWorkletProcessor for real-time low-latency female voice pitch shifting.
 *
 * DSP design:
 * 1. DC blocker + gentle downward-expander noise gate (avoids harsh mute chopping).
 * 2. Dual-tap 180-degree Hann-windowed overlap-add circular delay line:
 *      w1(phi) = sin^2(pi * phi), w2(phi) = 1 - w1(phi) === cos^2(pi * phi)
 *    Constant-sum amplitude everywhere -> click-free pitch shifting.
 * 3. Lightweight SOLA (Synchronized Overlap-Add) phase alignment on grain wrap:
 *    When a tap starts fading in from zero, correlates a 48-sample neighborhood against
 *    the currently dominant tap to lock glottal pulses in phase and remove comb-filtering.
 * 4. 4-point Cubic Hermite (Catmull-Rom) fractional delay interpolation for silky highs.
 * 5. Optional dry PCM capture tap via MessagePort for glitch-free private TEST recording.
 */
export const PITCH_WORKLET_PROCESSOR_CODE = `
class NityaPitchShiftProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'pitchRatio', defaultValue: 1.23, minValue: 0.65, maxValue: 1.85, automationRate: 'k-rate' },
      { name: 'windowMs', defaultValue: 32, minValue: 16, maxValue: 55, automationRate: 'k-rate' },
      { name: 'gateEnabled', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'gateThresholdDb', defaultValue: -46, minValue: -70, maxValue: -20, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.bufferSize = 16384;
    this.bufferMask = this.bufferSize - 1;
    this.buffer = new Float32Array(this.bufferSize);
    this.writeIndex = 0;
    this.phase = 0;
    this.prevP1 = 0;
    this.prevP2 = 0.5;
    this.solaOffset1 = 0;
    this.solaOffset2 = 0;

    this.smoothedRatio = 1.23;
    this.smoothedWindowSamples = Math.round((32 / 1000) * sampleRate);
    this.envRms = 0;
    this.gateGain = 1.0;
    this.dcPrevIn = 0;
    this.dcPrevOut = 0;

    // Optional dry PCM capture for private TEST clip recording
    this.isRecording = false;
    this.recordBatchSize = 1024;
    this.recordBatch = new Float32Array(this.recordBatchSize);
    this.recordBatchOffset = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === 'record') {
        if (msg.active) {
          this.isRecording = true;
          this.recordBatchOffset = 0;
        } else {
          if (this.recordBatchOffset > 0) {
            const tail = this.recordBatch.slice(0, this.recordBatchOffset);
            this.port.postMessage({ type: 'pcm', samples: tail }, [tail.buffer]);
            this.recordBatchOffset = 0;
          }
          this.isRecording = false;
        }
      }
    };
  }

  readSampleCubic(delaySamples) {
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

    // 4-point cubic Hermite interpolation
    const c0 = y1;
    const c1 = 0.5 * (y2 - y0);
    const c2 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3;
    const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
    return ((c3 * t + c2) * t + c1) * t + c0;
  }

  /**
   * Find best lag offset (in samples) around nominalDelay so the newly fading-in grain
   * aligns in phase with the currently active reference grain at refDelay.
   */
  findSolaOffset(nominalDelay, refDelay, maxLag) {
    const corrLen = 40;
    const step = 3;
    let bestOffset = 0;
    let bestScore = -1e9;

    const minDelay = 8;
    const maxDelay = this.bufferSize - corrLen - 16;

    for (let lag = -maxLag; lag <= maxLag; lag += step) {
      const candDelay = nominalDelay + lag;
      if (candDelay < minDelay || candDelay > maxDelay) continue;

      let dot = 0;
      let energyCand = 1e-6;
      const baseCand = Math.floor(this.writeIndex - candDelay);
      const baseRef = Math.floor(this.writeIndex - refDelay);

      for (let k = 0; k < corrLen; k += 2) {
        const sc = this.buffer[(baseCand - k) & this.bufferMask];
        const sr = this.buffer[(baseRef - k) & this.bufferMask];
        dot += sc * sr;
        energyCand += sc * sc;
      }

      const normScore = dot / Math.sqrt(energyCand);
      if (normScore > bestScore) {
        bestScore = normScore;
        bestOffset = lag;
      }
    }
    return bestOffset;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const outCh0 = output[0];
    if (!input || input.length === 0 || !input[0]) {
      outCh0.fill(0);
      if (output[1]) output[1].fill(0);
      return true;
    }

    const inCh0 = input[0];
    const targetRatio = parameters.pitchRatio[0];
    const targetWindowMs = parameters.windowMs[0];
    const gateEnabled = parameters.gateEnabled[0] > 0.5;
    const gateThreshLinear = Math.pow(10, parameters.gateThresholdDb[0] / 20);
    const targetWindowSamples = Math.max(
      256,
      Math.min(4096, Math.round((targetWindowMs / 1000) * sampleRate))
    );

    // Smooth parameter updates to prevent zipper noise
    this.smoothedRatio += (targetRatio - this.smoothedRatio) * 0.1;
    this.smoothedWindowSamples += (targetWindowSamples - this.smoothedWindowSamples) * 0.06;

    const win = this.smoothedWindowSamples;
    const phaseInc = (this.smoothedRatio - 1.0) / win;
    const maxSolaLag = Math.min(Math.floor(win * 0.16), Math.round(0.0045 * sampleRate));
    const baseDelay = 8.0 + maxSolaLag;

    // Gentle downward expander time constants
    const envAlpha = 0.015;
    const gateAttack = 0.045;
    const gateRelease = 0.0025;

    for (let i = 0; i < outCh0.length; i++) {
      const rawIn = inCh0[i];

      // Optional dry PCM capture for private TEST voice recording
      if (this.isRecording) {
        this.recordBatch[this.recordBatchOffset++] = rawIn;
        if (this.recordBatchOffset >= this.recordBatchSize) {
          const chunk = this.recordBatch.slice(0);
          this.port.postMessage({ type: 'pcm', samples: chunk }, [chunk.buffer]);
          this.recordBatchOffset = 0;
        }
      }

      // DC blocker to keep circular buffer centered
      const dcClean = rawIn - this.dcPrevIn + 0.995 * this.dcPrevOut;
      this.dcPrevIn = rawIn;
      this.dcPrevOut = dcClean;

      // Soft noise gate envelope tracking
      const absIn = Math.abs(dcClean);
      this.envRms = this.envRms * (1 - envAlpha) + absIn * envAlpha;

      let targetGate = 1.0;
      if (gateEnabled && this.envRms < gateThreshLinear) {
        const ratioBelow = this.envRms / Math.max(1e-6, gateThreshLinear);
        targetGate = Math.max(0.05, ratioBelow * ratioBelow);
      }
      const coeff = targetGate > this.gateGain ? gateAttack : gateRelease;
      this.gateGain += (targetGate - this.gateGain) * coeff;

      const gatedIn = dcClean * this.gateGain;

      // Write into circular delay line
      this.buffer[this.writeIndex] = gatedIn;

      // Advance phase in [0, 1)
      this.phase += phaseInc;
      if (this.phase >= 1.0) this.phase -= 1.0;
      else if (this.phase < 0.0) this.phase += 1.0;

      const p1 = this.phase;
      const p2 = p1 >= 0.5 ? p1 - 0.5 : p1 + 0.5;

      // Detect grain boundary wraps (where weight === 0) and phase-align via SOLA
      const p1Wrapped =
        (phaseInc > 0 && p1 < this.prevP1) || (phaseInc < 0 && p1 > this.prevP1);
      const p2Wrapped =
        (phaseInc > 0 && p2 < this.prevP2) || (phaseInc < 0 && p2 > this.prevP2);

      if (p1Wrapped && maxSolaLag >= 6 && this.envRms > 0.002) {
        const nomD1 = baseDelay + (1.0 - p1) * win;
        const refD2 = baseDelay + (1.0 - p2) * win + this.solaOffset2;
        this.solaOffset1 = this.findSolaOffset(nomD1, refD2, maxSolaLag);
      }
      if (p2Wrapped && maxSolaLag >= 6 && this.envRms > 0.002) {
        const nomD2 = baseDelay + (1.0 - p2) * win;
        const refD1 = baseDelay + (1.0 - p1) * win + this.solaOffset1;
        this.solaOffset2 = this.findSolaOffset(nomD2, refD1, maxSolaLag);
      }

      this.prevP1 = p1;
      this.prevP2 = p2;

      const d1 = baseDelay + (1.0 - p1) * win + this.solaOffset1;
      const d2 = baseDelay + (1.0 - p2) * win + this.solaOffset2;

      const s1 = this.readSampleCubic(d1);
      const s2 = this.readSampleCubic(d2);

      // Constant-sum Hann window weights: sin^2(pi*p1) + sin^2(pi*p2) === 1
      const sin1 = Math.sin(Math.PI * p1);
      const w1 = sin1 * sin1;
      const w2 = 1.0 - w1;

      const shifted = s1 * w1 + s2 * w2;

      // Soft tanh limiter safeguard against digital clipping
      outCh0[i] = Math.tanh(shifted * 0.98);

      this.writeIndex = (this.writeIndex + 1) & this.bufferMask;
    }

    for (let ch = 1; ch < output.length; ch++) {
      output[ch].set(outCh0);
    }

    return true;
  }
}

registerProcessor('nitya-pitch-shift-processor', NityaPitchShiftProcessor);

class NityaDryCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.active = false;
    this.batchSize = 1024;
    this.batch = new Float32Array(this.batchSize);
    this.offset = 0;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || msg.type !== 'record') return;
      if (msg.active) {
        this.active = true;
        this.offset = 0;
      } else {
        if (this.offset > 0) {
          const tail = this.batch.slice(0, this.offset);
          this.port.postMessage({ type: 'pcm', samples: tail }, [tail.buffer]);
          this.offset = 0;
        }
        this.active = false;
      }
    };
  }

  process(inputs) {
    if (!this.active) return true;
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const ch0 = input[0];
    for (let i = 0; i < ch0.length; i++) {
      this.batch[this.offset++] = ch0[i];
      if (this.offset >= this.batchSize) {
        const chunk = this.batch.slice(0);
        this.port.postMessage({ type: 'pcm', samples: chunk }, [chunk.buffer]);
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor('nitya-dry-capture-processor', NityaDryCaptureProcessor);
`;
