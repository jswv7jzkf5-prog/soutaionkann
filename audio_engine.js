/**
 * audio_engine.js
 * Web Audio API 音響エンジン
 * - 実録ピアノ・マルチサンプル再生（ピッチシフト・ベロシティレイヤー・ステレオパン・ダンパー減衰）
 * - 高品質フォールバック合成（インハーモニシティ付き倍音・ハンマー打鍵ノイズ・減衰LPF・ステレオ感）
 * - プロシージャル・ホールリバーブ（ConvolverNode）
 * - マスターリミッター（DynamicsCompressorNode）＆音量管理
 * - 持続ドローン（基準音キープ）
 * - iOS Safari アンロック＆マルチタッチ安全制御
 */
(function (global) {
  'use strict';

  class PianoAudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
      this.dryGain = null;
      this.wetGain = null;
      this.reverbNode = null;
      this.droneBus = null;

      this.unlocked = false;
      this.masterVolume = 0.8;
      this.reverbEnabled = true;
      this.reverbMix = 0.24;
      this.droneEnabled = false;
      this.droneVolume = 0.16;
      this.currentDroneMidi = 36; // C2

      // 実録サンプル管理
      this.samples = []; // [{ midi, layerId, centerVel, buffer, gainScale }]
      this.sampleMode = 'synth'; // 'sample' | 'synth' | 'loading'
      this.sampleLoadProgress = 0; // 0..1
      this.sampleLoadedCount = 0;
      this.sampleError = null;
      this.loadPromise = null;
      this.hasCheckedSamples = false;

      // 共有ノイズバッファ（ハンマー打鍵音 & 耳リセット用）
      this.noiseBuffer = null;

      // アクティブな持続音（手動鍵盤押下・ドローン・スケジュール）
      this.activeVoices = new Map(); // voiceId -> stopFn
      this.droneVoices = null;
      this.scheduledTimers = new Set();
      this.scheduledNodes = new Set();
      this.voiceCounter = 0;

      // 状態変化コールバック
      this.onStatusChange = null;
    }

    emitStatus() {
      if (typeof this.onStatusChange === 'function') {
        this.onStatusChange({
          mode: this.sampleMode,
          progress: this.sampleLoadProgress,
          loadedCount: this.sampleLoadedCount,
          unlocked: this.unlocked,
          error: this.sampleError
        });
      }
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) {
          throw new Error('このブラウザは Web Audio API に対応していません。');
        }
        this.ctx = new AudioCtx({ latencyHint: 'interactive' });
        this._buildMasterChain();
        this._buildNoiseBuffer();
      }
      return this.ctx;
    }

    _buildMasterChain() {
      const ctx = this.ctx;
      this.dryGain = ctx.createGain();
      this.wetGain = ctx.createGain();
      this.masterGain = ctx.createGain();
      this.droneBus = ctx.createGain();

      // 耳の疲労防止＆音割れ回避用ソフトリミッター
      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-12, ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4, ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.004, ctx.currentTime);
      this.compressor.release.setValueAtTime(0.18, ctx.currentTime);

      // プロシージャル生成ホール系IRリバーブ（外部ファイル不要）
      this.reverbNode = ctx.createConvolver();
      this.reverbNode.buffer = this._createHallImpulseResponse(ctx, 2.35, 2.9);

      // ルーティング
      this.dryGain.connect(this.compressor);
      this.reverbNode.connect(this.wetGain);
      this.wetGain.connect(this.compressor);
      this.droneBus.connect(this.compressor);
      this.compressor.connect(this.masterGain);
      this.masterGain.connect(ctx.destination);

      this.applyMixSettings();
    }

    _createHallImpulseResponse(ctx, durationSec, decayPower) {
      const rate = ctx.sampleRate;
      const length = Math.floor(rate * durationSec);
      const ir = ctx.createBuffer(2, length, rate);

      // 初期反射（左右別のディレイタップ）
      const earlyTapsL = [
        { t: 0.014, g: 0.32 }, { t: 0.023, g: 0.25 }, { t: 0.037, g: 0.20 },
        { t: 0.052, g: 0.16 }, { t: 0.068, g: 0.13 }, { t: 0.089, g: 0.09 }
      ];
      const earlyTapsR = [
        { t: 0.017, g: 0.30 }, { t: 0.029, g: 0.24 }, { t: 0.041, g: 0.19 },
        { t: 0.058, g: 0.15 }, { t: 0.076, g: 0.12 }, { t: 0.094, g: 0.08 }
      ];

      for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        const taps = ch === 0 ? earlyTapsL : earlyTapsR;
        // 決定論的ノイズで自然なホール密度を作成
        let lpState = 0;
        let seed = ch === 0 ? 123456789 : 987654321;
        const rand = () => {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return (seed / 4294967296) * 2 - 1;
        };

        for (let i = 0; i < length; i++) {
          const progress = i / length;
          const env = Math.pow(1 - progress, decayPower);
          // 後半にかけて高域を落とす簡易ローパス（温かい木製ホール感）
          const dampCoeff = 0.22 + progress * 0.62;
          const white = rand();
          lpState = lpState * dampCoeff + white * (1 - dampCoeff);
          // プリディレイ約12msで打鍵の輪郭を残す
          const fadeIn = Math.min(1, i / (rate * 0.018));
          data[i] = lpState * env * fadeIn * 0.55;
        }

        for (const tap of taps) {
          const idx = Math.floor(tap.t * rate);
          if (idx < length) {
            data[idx] += tap.g * (ch === 0 ? 1 : -0.95);
            if (idx + 1 < length) data[idx + 1] += tap.g * 0.4;
          }
        }
      }
      return ir;
    }

    _buildNoiseBuffer() {
      const ctx = this.ctx;
      const length = Math.floor(ctx.sampleRate * 0.6);
      const buf = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    // iOS Safari 向け初回アンロック
    async unlock() {
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch (e) {
          console.warn('AudioContext resume failed:', e);
        }
      }
      if (!this.unlocked) {
        try {
          const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
          const src = ctx.createBufferSource();
          src.buffer = silent;
          src.connect(ctx.destination);
          src.start(0);
          src.stop(ctx.currentTime + 0.01);
        } catch (_) {
          // ignore
        }
        this.unlocked = true;
      }
      this.emitStatus();

      // 初回アンロック時にサンプル自動検出を起動（1回のみ）
      if (!this.hasCheckedSamples && global.PIANO_SAMPLES_CONFIG && global.PIANO_SAMPLES_CONFIG.autoDetect) {
        this.loadSamples(false);
      }
      return ctx;
    }

    async ensureResumed() {
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        try { await ctx.resume(); } catch (_) {}
      }
      return ctx;
    }

    applyMixSettings() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const vol = Math.max(0, Math.min(1, this.masterVolume));
      this.masterGain.gain.setTargetAtTime(vol * 0.95, now, 0.02);

      const mix = this.reverbEnabled ? Math.max(0, Math.min(0.8, this.reverbMix)) : 0;
      this.dryGain.gain.setTargetAtTime(1.0 - mix * 0.35, now, 0.025);
      this.wetGain.gain.setTargetAtTime(mix * 1.15, now, 0.025);

      const dVol = this.droneEnabled ? Math.max(0, Math.min(0.6, this.droneVolume)) : 0;
      this.droneBus.gain.setTargetAtTime(dVol, now, 0.08);
    }

    setMasterVolume(v) {
      this.masterVolume = v;
      this.applyMixSettings();
    }

    setReverb(enabled, mix) {
      this.reverbEnabled = !!enabled;
      if (typeof mix === 'number') this.reverbMix = mix;
      this.applyMixSettings();
    }

    setDrone(enabled, volume, tonicMidi) {
      this.droneEnabled = !!enabled;
      if (typeof volume === 'number') this.droneVolume = volume;
      const changedNote = typeof tonicMidi === 'number' && tonicMidi !== this.currentDroneMidi;
      if (typeof tonicMidi === 'number') {
        this.currentDroneMidi = tonicMidi;
      }
      if (!this.ctx) return;
      this.applyMixSettings();
      if (this.droneEnabled) {
        if (!this.droneVoices || changedNote) {
          this._startDroneVoices(this.currentDroneMidi);
        }
      } else {
        this._stopDroneVoices();
      }
    }

    _startDroneVoices(midi) {
      this._stopDroneVoices();
      if (!this.ctx || !this.droneEnabled) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;

      // 低音域に安定配置（C2〜B2 = MIDI 36〜47）
      let baseMidi = midi;
      while (baseMidi < 36) baseMidi += 12;
      while (baseMidi > 47) baseMidi -= 12;
      const freq = global.THEORY.midiToFreq(baseMidi);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);
      filter.Q.setValueAtTime(0.7, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(0.55, now + 0.35);

      // 柔らかいオルガン/ウォームパッド風（ルート＋微細デチューン＋5度控えめ）
      const oscConfigs = [
        { type: 'sine',     mult: 1,   detune: -3, gain: 0.55 },
        { type: 'triangle', mult: 1,   detune:  3, gain: 0.28 },
        { type: 'sine',     mult: 2,   detune:  0, gain: 0.16 },
        { type: 'sine',     mult: 1.5, detune:  0, gain: 0.08 } // わずかな5度倍音で聴きやすい重心
      ];

      const oscs = [];
      for (const cfg of oscConfigs) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = cfg.type;
        osc.frequency.setValueAtTime(freq * cfg.mult, now);
        osc.detune.setValueAtTime(cfg.detune, now);
        g.gain.setValueAtTime(cfg.gain, now);
        osc.connect(g);
        g.connect(filter);
        osc.start(now);
        oscs.push(osc);
      }

      filter.connect(env);
      env.connect(this.droneBus);
      this.droneVoices = { oscs, env, filter };
    }

    _stopDroneVoices() {
      if (!this.droneVoices || !this.ctx) return;
      const { oscs, env } = this.droneVoices;
      const now = this.ctx.currentTime;
      try {
        env.gain.cancelScheduledValues(now);
        env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), now);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
        oscs.forEach(o => {
          try { o.stop(now + 0.28); } catch (_) {}
        });
      } catch (_) {}
      this.droneVoices = null;
    }

    // ------------------------------------------------------------------------
    // 実録ピアノ・マルチサンプル読み込み
    // ------------------------------------------------------------------------
    async _fetchAndDecode(url) {
      try {
        const res = await fetch(url, { method: 'GET', cache: 'force-cache' });
        if (!res.ok) return null;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        // GitHub Pages や SPA サーバーが 404 の代わりに HTML を返すケースを除外
        if (ct.includes('text/html') || ct.includes('text/plain') || ct.includes('application/json')) {
          return null;
        }
        const buf = await res.arrayBuffer();
        if (!buf || buf.byteLength < 512) return null;
        return await this.ctx.decodeAudioData(buf);
      } catch (_) {
        return null;
      }
    }

    async loadSamples(force = false) {
      if (this.loadPromise && !force) return this.loadPromise;
      const cfg = global.PIANO_SAMPLES_CONFIG;
      if (!cfg || (!cfg.autoDetect && !force)) {
        this.sampleMode = 'synth';
        this.hasCheckedSamples = true;
        this.emitStatus();
        return false;
      }

      // file:// 直開き時は CORS で fetch が確実に失敗するため即座にフォールバック
      if (location.protocol === 'file:') {
        this.sampleMode = 'synth';
        this.sampleError = 'file://直開きのため内蔵合成を使用';
        this.hasCheckedSamples = true;
        this.emitStatus();
        return false;
      }

      this.ensureContext();
      this.hasCheckedSamples = true;
      this.sampleMode = 'loading';
      this.sampleLoadProgress = 0;
      this.sampleLoadedCount = 0;
      this.sampleError = null;
      this.emitStatus();

      this.loadPromise = (async () => {
        const basePath = cfg.basePath || 'assets/piano/';
        const exts = cfg.extensions || ['mp3', 'm4a', 'wav'];
        const layers = cfg.velocityLayers || [{ id: 'mf', suffix: '_mf', centerVel: 82 }];
        const plainLayerId = cfg.plainFileLayerId || 'mf';
        const plainLayer = layers.find(l => l.id === plainLayerId) || layers[0];

        // 1. 代表プローブ音で存在確認（未配置時に大量の404を出さないための工夫）
        const probeNote = cfg.notes.find(n => n.name === cfg.probeNoteName) || cfg.notes[Math.floor(cfg.notes.length / 2)];
        const probeStem = probeNote.file || probeNote.name;
        let detectedExt = null;
        let useLayerSuffixes = false;

        // まずプレーンファイル（例: C4.mp3）をチェック
        for (const ext of exts) {
          const buf = await this._fetchAndDecode(`${basePath}${probeStem}.${ext}`);
          if (buf) {
            detectedExt = ext;
            useLayerSuffixes = false;
            this.samples.push({
              midi: probeNote.midi,
              name: probeNote.name,
              layerId: plainLayer.id,
              centerVel: plainLayer.centerVel,
              buffer: buf
            });
            break;
          }
        }

        // 見つからなければベロシティ接尾辞付き（例: C4_mf.mp3）をチェック
        if (!detectedExt) {
          outer:
          for (const layer of layers) {
            for (const ext of exts) {
              const buf = await this._fetchAndDecode(`${basePath}${probeStem}${layer.suffix}.${ext}`);
              if (buf) {
                detectedExt = ext;
                useLayerSuffixes = true;
                this.samples.push({
                  midi: probeNote.midi,
                  name: probeNote.name,
                  layerId: layer.id,
                  centerVel: layer.centerVel,
                  buffer: buf
                });
                break outer;
              }
            }
          }
        }

        if (!detectedExt) {
          this.samples = [];
          this.sampleMode = 'synth';
          this.sampleLoadProgress = 1;
          this.emitStatus();
          return false;
        }

        // 2. 検出できた形式・構造で残りのサンプルを並列制限付きでロード
        const tasks = [];
        for (const note of cfg.notes) {
          const stem = note.file || note.name;
          if (!useLayerSuffixes) {
            if (note.name === probeNote.name) continue;
            tasks.push({ note, layer: plainLayer, url: `${basePath}${stem}.${detectedExt}` });
          } else {
            for (const layer of layers) {
              if (note.name === probeNote.name && this.samples.some(s => s.midi === note.midi && s.layerId === layer.id)) {
                continue;
              }
              tasks.push({ note, layer, url: `${basePath}${stem}${layer.suffix}.${detectedExt}` });
            }
          }
        }

        let completed = 0;
        const total = tasks.length + 1;
        this.sampleLoadedCount = this.samples.length;
        this.sampleLoadProgress = 1 / total;
        this.emitStatus();

        const maxConc = Math.max(1, cfg.maxConcurrentLoads || 4);
        let idx = 0;
        const worker = async () => {
          while (idx < tasks.length) {
            const current = tasks[idx++];
            const buf = await this._fetchAndDecode(current.url);
            if (buf) {
              this.samples.push({
                midi: current.note.midi,
                name: current.note.name,
                layerId: current.layer.id,
                centerVel: current.layer.centerVel,
                buffer: buf
              });
              this.sampleLoadedCount = this.samples.length;
            }
            completed++;
            this.sampleLoadProgress = (completed + 1) / total;
            this.emitStatus();
          }
        };

        await Promise.all(Array.from({ length: Math.min(maxConc, tasks.length) }, () => worker()));

        if (this.samples.length > 0) {
          this.samples.sort((a, b) => a.midi - b.midi || a.centerVel - b.centerVel);
          this.sampleMode = 'sample';
        } else {
          this.sampleMode = 'synth';
        }
        this.sampleLoadProgress = 1;
        this.emitStatus();
        return this.sampleMode === 'sample';
      })();

      return this.loadPromise;
    }

    _findBestSample(targetMidi, velocity) {
      if (!this.samples.length) return null;
      let best = null;
      let bestScore = Infinity;
      for (const s of this.samples) {
        const pitchDist = Math.abs(targetMidi - s.midi);
        const velDist = Math.abs(velocity - s.centerVel) / 127;
        // 音高の近さを最優先し、同距離・近い音高内でベロシティが近いレイヤーを選ぶ
        const score = pitchDist * 2.2 + velDist * 1.4;
        if (score < bestScore) {
          bestScore = score;
          best = s;
        }
      }
      return best;
    }

    // 音高に応じたステレオパン（低音: 左 -0.58 〜 高音: 右 +0.58）
    _createPanner(midi) {
      const ctx = this.ctx;
      const panVal = Math.max(-0.6, Math.min(0.6, ((midi - 60) / 36) * 0.52));
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(panVal, ctx.currentTime);
        return panner;
      }
      // 旧Safari互換フォールバック
      const gain = ctx.createGain();
      return gain;
    }

    // ------------------------------------------------------------------------
    // 単音発音（実録サンプル優先 / 高品質フォールバック合成）
    // startTime: AudioContext時間（省略時: now）
    // duration: 秒（null なら手動ノートオフまで持続）
    // ------------------------------------------------------------------------
    playNote(midi, options = {}) {
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const startTime = Math.max(ctx.currentTime, options.startTime ?? ctx.currentTime);
      const duration = options.duration !== undefined ? options.duration : 1.1;
      const velocity = Math.max(12, Math.min(127, options.velocity ?? 84));
      const gainBoost = options.gainScale ?? 1.0;

      const voiceId = `v_${++this.voiceCounter}`;
      const stopFn = this.sampleMode === 'sample' && this.samples.length > 0
        ? this._triggerSampleVoice(midi, startTime, duration, velocity, gainBoost)
        : this._triggerSynthPianoVoice(midi, startTime, duration, velocity, gainBoost);

      this.activeVoices.set(voiceId, stopFn);
      if (duration !== null) {
        const cleanupMs = Math.max(50, (startTime - ctx.currentTime + duration + 1.2) * 1000);
        const t = setTimeout(() => {
          this.activeVoices.delete(voiceId);
          this.scheduledTimers.delete(t);
        }, cleanupMs);
        this.scheduledTimers.add(t);
      }

      return {
        id: voiceId,
        stop: (fadeOutSec = 0.25) => {
          stopFn(fadeOutSec);
          this.activeVoices.delete(voiceId);
        }
      };
    }

    _triggerSampleVoice(midi, startTime, duration, velocity, gainBoost) {
      const ctx = this.ctx;
      const cfg = global.PIANO_SAMPLES_CONFIG || {};
      const sample = this._findBestSample(midi, velocity);
      if (!sample) {
        return this._triggerSynthPianoVoice(midi, startTime, duration, velocity, gainBoost);
      }

      const src = ctx.createBufferSource();
      src.buffer = sample.buffer;
      const semis = midi - sample.midi;
      src.playbackRate.setValueAtTime(Math.pow(2, semis / 12), startTime);
      const detune = (cfg.detuneCents && cfg.detuneCents[sample.name]) || 0;
      if (detune && src.detune) {
        src.detune.setValueAtTime(detune, startTime);
      }

      // ベロシティ連動ローパスフィルタ（弱音＝柔らかく、強音＝倍音豊かに）
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      const velNorm = velocity / 127;
      const cutoff = 1200 + Math.pow(velNorm, 1.4) * 11000;
      filter.frequency.setValueAtTime(cutoff, startTime);
      filter.Q.setValueAtTime(0.6, startTime);

      const env = ctx.createGain();
      const targetGain = Math.pow(velNorm, 1.35) * (cfg.masterSampleGain || 1.0) * 0.92 * gainBoost;
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(targetGain, startTime + 0.004);

      const panner = this._createPanner(midi);
      src.connect(filter);
      filter.connect(env);
      env.connect(panner);
      panner.connect(this.dryGain);
      panner.connect(this.reverbNode);

      src.start(startTime);
      this.scheduledNodes.add(src);

      let stopped = false;
      const releaseSec = cfg.releaseSeconds || 0.42;

      const scheduleStop = (atTime, rel) => {
        if (stopped) return;
        stopped = true;
        const safeAt = Math.max(ctx.currentTime, atTime);
        try {
          env.gain.cancelScheduledValues(safeAt);
          env.gain.setValueAtTime(Math.max(0.0001, targetGain * 0.9), safeAt);
          env.gain.exponentialRampToValueAtTime(0.0001, safeAt + rel);
          src.stop(safeAt + rel + 0.06);
        } catch (_) {}
      };

      if (duration !== null) {
        scheduleStop(startTime + duration, releaseSec);
      }

      src.onended = () => {
        this.scheduledNodes.delete(src);
        try {
          src.disconnect();
          filter.disconnect();
          env.disconnect();
          panner.disconnect();
        } catch (_) {}
      };

      return (fadeOut = 0.25) => scheduleStop(ctx.currentTime, fadeOut);
    }

    /**
     * 高品質フォールバック合成：ピアノ寄せ音響モデル
     * - 複数倍音＋音域別の弦インハーモニシティ（非整数倍音ズレ）
     * - 2本弦イメージの微細デチューンユニゾン
     * - 打鍵ハンマーノイズ（バンドパス通過ショートノイズ）
     * - 時間経過で減衰するローパスフィルタ
     * - 音域に応じた減衰カーブ＋ステレオパン＋クリックフリーリリース
     */
    _triggerSynthPianoVoice(midi, startTime, duration, velocity, gainBoost) {
      const ctx = this.ctx;
      const freq = global.THEORY.midiToFreq(midi);
      const velNorm = velocity / 127;
      // 音高に応じた正規化（低音0.0 〜 高音1.0）
      const pitchNorm = Math.max(0, Math.min(1, (midi - 28) / 60));

      // インハーモニシティ係数 B（生ピアノの弦剛性シミュレーション）
      const inharmB = 0.00014 + Math.pow(pitchNorm, 1.9) * 0.00075;

      // 音域別の自然減衰時間（低音は長く、高音は短い）
      const naturalDecay = 3.9 - pitchNorm * 2.4; // 3.9s -> 1.5s

      // フィルター（打鍵直後の明るいアタック→指数減衰で丸い余韻に）
      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      const maxCut = Math.min(11500, Math.max(950, freq * (5.2 - pitchNorm * 1.8) + velNorm * 3200));
      const sustainCut = Math.min(3400, Math.max(360, freq * 2.3 + velNorm * 650));
      lpf.frequency.setValueAtTime(maxCut, startTime);
      lpf.frequency.exponentialRampToValueAtTime(sustainCut, startTime + Math.min(0.65, naturalDecay * 0.35));
      lpf.Q.setValueAtTime(0.85, startTime);

      const env = ctx.createGain();
      const peakGain = Math.pow(velNorm, 1.35) * 0.30 * gainBoost;
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(peakGain, startTime + 0.005);
      // 打鍵直後の減衰 → 長いサステインテール
      env.gain.exponentialRampToValueAtTime(peakGain * 0.48, startTime + 0.14);
      env.gain.exponentialRampToValueAtTime(peakGain * 0.08, startTime + naturalDecay * 0.72);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + naturalDecay + 0.8);

      const panner = this._createPanner(midi);
      lpf.connect(env);
      env.connect(panner);
      panner.connect(this.dryGain);
      panner.connect(this.reverbNode);

      // 倍音定義（音域が高いほど高次倍音を絞って耳障りさを防止）
      const maxHarmonics = midi > 76 ? 4 : midi > 62 ? 6 : 8;
      const harmonicAmps = [1.0, 0.46, 0.25, 0.14, 0.095, 0.06, 0.038, 0.025];
      const oscs = [];

      for (let n = 1; n <= maxHarmonics; n++) {
        const stretchedFreq = n * freq * Math.sqrt(1 + inharmB * n * n);
        if (stretchedFreq > ctx.sampleRate * 0.44) break;

        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = n === 1 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(stretchedFreq, startTime);

        // 高次倍音ほど早く減衰する自然なピアノ倍音特性
        const amp = (harmonicAmps[n - 1] || 0.02) * (n === 1 ? 1 : (0.65 + velNorm * 0.55));
        const hDecay = naturalDecay / Math.pow(n, 0.72);
        g.gain.setValueAtTime(amp, startTime);
        if (n >= 2) {
          g.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(0.18, hDecay));
        }

        osc.connect(g);
        g.connect(lpf);
        osc.start(startTime);
        oscs.push(osc);
        this.scheduledNodes.add(osc);
      }

      // 2本弦の微細なデチューン・ユニゾン（温かい立体感）
      const unison = ctx.createOscillator();
      const unisonGain = ctx.createGain();
      unison.type = 'sine';
      unison.frequency.setValueAtTime(freq, startTime);
      unison.detune.setValueAtTime(midi < 48 ? 1.3 : 2.1, startTime);
      unisonGain.gain.setValueAtTime(0.32, startTime);
      unison.connect(unisonGain);
      unisonGain.connect(lpf);
      unison.start(startTime);
      oscs.push(unison);
      this.scheduledNodes.add(unison);

      // 打鍵ハンマーノイズ（短いバンドパス通過ノイズ）
      let noiseSrc = null;
      if (this.noiseBuffer) {
        noiseSrc = ctx.createBufferSource();
        noiseSrc.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(950 + pitchNorm * 2600 + velNorm * 900, startTime);
        bp.Q.setValueAtTime(1.4, startTime);
        const ng = ctx.createGain();
        const noiseAmp = peakGain * (0.11 + velNorm * 0.13);
        ng.gain.setValueAtTime(noiseAmp, startTime);
        ng.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.028);
        noiseSrc.connect(bp);
        bp.connect(ng);
        ng.connect(panner); // ハンマー打鍵感はLPFを通さず直接パンナーへ少し足す
        noiseSrc.start(startTime);
        noiseSrc.stop(startTime + 0.04);
        this.scheduledNodes.add(noiseSrc);
      }

      let stopped = false;
      const stopAll = (atTime, relSec) => {
        if (stopped) return;
        stopped = true;
        const safeAt = Math.max(ctx.currentTime, atTime);
        try {
          env.gain.cancelScheduledValues(safeAt);
          env.gain.setValueAtTime(Math.max(0.0001, env.gain.value || peakGain * 0.35), safeAt);
          env.gain.exponentialRampToValueAtTime(0.0001, safeAt + relSec);
          const endAt = safeAt + relSec + 0.05;
          oscs.forEach(o => {
            try { o.stop(endAt); } catch (_) {}
          });
        } catch (_) {}
      };

      const maxLife = duration !== null ? duration : naturalDecay + 0.6;
      const relTime = duration !== null ? 0.38 : 0.45;
      stopAll(startTime + maxLife, relTime);

      // クリーンアップ
      oscs[0].onended = () => {
        oscs.forEach(o => this.scheduledNodes.delete(o));
        if (noiseSrc) this.scheduledNodes.delete(noiseSrc);
        try {
          lpf.disconnect();
          env.disconnect();
          panner.disconnect();
        } catch (_) {}
      };

      return (fadeOut = 0.22) => {
        stopped = false; // 手動早切りのため再適用を許可
        stopAll(ctx.currentTime, fadeOut);
      };
    }

    // 和音発音（bassNotes を強調する場合は gainScale アップ）
    playChord(notes, options = {}) {
      const ctx = this.ensureContext();
      const startTime = Math.max(ctx.currentTime, options.startTime ?? ctx.currentTime);
      const duration = options.duration ?? 1.15;
      const velocity = options.velocity ?? 80;
      const arpeggio = !!options.arpeggio;
      const arpStep = options.arpStep ?? 0.095;
      const bassNotes = options.bassNotes || [];
      const bassEmphasis = !!options.bassEmphasis;

      const sorted = notes.slice().sort((a, b) => a - b);
      // 和音時は音数で軽くゲイン補正して濁り・張り付きを防ぐ
      const polyScale = sorted.length >= 5 ? 0.72 : sorted.length >= 4 ? 0.80 : 0.88;

      sorted.forEach((midi, idx) => {
        const isBass = bassNotes.includes(midi);
        const offset = arpeggio ? idx * arpStep : idx * 0.008; // ブロックでもごくわずかな人間味ズレ
        const gScale = polyScale * (isBass && bassEmphasis ? 1.45 : isBass ? 1.05 : 1.0);
        const vel = isBass && bassEmphasis ? Math.min(118, velocity + 18) : velocity;
        this.playNote(midi, {
          startTime: startTime + offset,
          duration: arpeggio ? Math.max(0.55, duration - offset) : duration,
          velocity: vel,
          gainScale: gScale
        });
      });
    }

    // 軽い耳リセット音（非調性の柔らかいフィルタ音＋ノイズ）
    playEarReset(mode = 'silence') {
      if (mode === 'off') return Promise.resolve();
      const ctx = this.ensureContext();
      if (mode === 'silence') {
        return new Promise(resolve => {
          const t = setTimeout(() => {
            this.scheduledTimers.delete(t);
            resolve();
          }, 420);
          this.scheduledTimers.add(t);
        });
      }
      // 'soft'：柔らかい風切音と短い中立トーン2音
      const now = ctx.currentTime;
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1100, now);
        bp.frequency.exponentialRampToValueAtTime(420, now + 0.35);
        bp.Q.setValueAtTime(1.8, now);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.075, now + 0.06);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
        src.connect(bp);
        bp.connect(g);
        g.connect(this.dryGain);
        src.start(now);
        src.stop(now + 0.4);
      }
      return new Promise(resolve => {
        const t = setTimeout(() => {
          this.scheduledTimers.delete(t);
          resolve();
        }, 460);
        this.scheduledTimers.add(t);
      });
    }

    // 予約・再生中の問題音声を一括停止（ドローンは維持）
    stopAllScheduled() {
      this.scheduledTimers.forEach(t => clearTimeout(t));
      this.scheduledTimers.clear();
      this.activeVoices.forEach(stopFn => {
        try { stopFn(0.08); } catch (_) {}
      });
      this.activeVoices.clear();
    }

    // イベント配列のスケジュール再生
    // event: { type: 'note'|'chord', midi, notes, bassNotes, bassEmphasis, arpeggio, startOffset, duration, velocity }
    playEvents(events) {
      if (!events || events.length === 0) return { totalMs: 0, promise: Promise.resolve() };
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const baseTime = ctx.currentTime + 0.04;
      let maxEnd = 0;

      for (const ev of events) {
        const st = baseTime + (ev.startOffset || 0);
        const dur = ev.duration ?? 0.9;
        if (ev.type === 'chord' || Array.isArray(ev.notes)) {
          this.playChord(ev.notes, {
            startTime: st,
            duration: dur,
            velocity: ev.velocity ?? 80,
            arpeggio: !!ev.arpeggio,
            arpStep: ev.arpStep ?? 0.095,
            bassNotes: ev.bassNotes || [],
            bassEmphasis: !!ev.bassEmphasis
          });
          const extra = ev.arpeggio ? (ev.notes.length * (ev.arpStep ?? 0.095)) : 0;
          maxEnd = Math.max(maxEnd, (ev.startOffset || 0) + Math.max(dur, extra));
        } else {
          this.playNote(ev.midi, {
            startTime: st,
            duration: dur,
            velocity: ev.velocity ?? 84,
            gainScale: ev.gainScale ?? 1.0
          });
          maxEnd = Math.max(maxEnd, (ev.startOffset || 0) + dur);
        }
      }

      const totalMs = Math.round(maxEnd * 1000) + 50;
      const promise = new Promise(resolve => {
        const t = setTimeout(() => {
          this.scheduledTimers.delete(t);
          resolve();
        }, totalMs);
        this.scheduledTimers.add(t);
      });
      return { totalMs, promise };
    }
  }

  global.PianoAudioEngine = PianoAudioEngine;
})(window);
