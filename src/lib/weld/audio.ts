let ctx: AudioContext | null = null;
let crackle: AudioBufferSourceNode | null = null;
let hum: OscillatorNode | null = null;
let filter: BiquadFilterNode | null = null;
let gain: GainNode | null = null;

function noiseBuffer(ac: AudioContext) {
  const len = ac.sampleRate;
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.96 + white * 0.04;
    data[i] = last * 3.2;
  }
  return buf;
}

export function unlockArcAudio() {
  if (typeof window === "undefined") return;
  if (!ctx) {
    const ac = new AudioContext();
    ctx = ac;
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer(ac);
    src.loop = true;
    crackle = src;
    const osc = ac.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 110;
    hum = osc;
    filter = ac.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 900;
    filter.Q.value = 0.7;
    gain = ac.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    src.start();
    osc.start();
  }
  void ctx.resume();
}

export function setArcSound(on: boolean, proc: string, amps: number) {
  if (!ctx || !gain || !filter || !hum) return;
  const t = ctx.currentTime;
  const mig = proc === "MIG/MAG";
  const stick = proc === "Eletrodo Revestido";
  filter.frequency.setTargetAtTime(stick ? 420 : mig ? 780 : 1400, t, 0.05);
  hum.frequency.setTargetAtTime(70 + amps * 0.35, t, 0.05);
  const level = on ? Math.min(0.09, 0.03 + amps / 4000) : 0;
  gain.gain.cancelScheduledValues(t);
  gain.gain.linearRampToValueAtTime(level, t + 0.04);
}

export function suspendArcAudio() {
  if (ctx && ctx.state === "running") void ctx.suspend();
}
