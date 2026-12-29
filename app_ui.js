/**
 * app_ui.js
 * クイズエンジン（全4モード）・簡易鍵盤UI・カスタムドリル・分析/混同マトリクス・設定・アプリ統合
 */
(function (global) {
  'use strict';

  const CONFIG = global.APP_CONFIG;
  const THEORY = global.THEORY;
  const STORAGE = global.STORAGE;
  const SCHEDULER = global.SCHEDULER;

  // ============================================================================
  // 共通ユーティリティ
  // ============================================================================
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatSec(ms) {
    return `${(Math.max(0, ms) / 1000).toFixed(2)}s`;
  }

  function gradeMeta(outcome) {
    if (outcome === 'fast')  return { symbol: '◎', label: '即答正解', cls: 'is-fast' };
    if (outcome === 'slow')  return { symbol: '△', label: '遅い正解', cls: 'is-slow' };
    return { symbol: '×', label: '不正解', cls: 'is-wrong' };
  }

  function isIOSDevice() {
    const ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  function categoryLabel(cat) {
    switch (cat) {
      case 'degree': return '度数';
      case 'interval': return 'インターバル';
      case 'chord': return 'コード';
      case 'progression': return 'コード進行';
      case 'dictation': return 'ミニ聴音';
      default: return cat;
    }
  }

  // ============================================================================
  // 簡易鍵盤UI (KeyboardUI)
  // ============================================================================
  class KeyboardUI {
    constructor(containerEl, app) {
      this.container = containerEl;
      this.app = app;
      this.keyEls = new Map(); // midi -> button
      this.activePointers = new Map(); // pointerId -> { midi, voice }
      this.pcKeyVoices = new Map(); // event.code -> { midi, voice }
      this.startMidi = 48; // C3
      this.endMidi = 72;   // C5 (2オクターブ = 15白鍵)
      this.selectedMidis = new Set();
      this.hintRootMidi = null;
      this.correctMidis = new Set();
      this.wrongMidis = new Set();
      this.correctPcs = new Set();
      this.wrongPcs = new Set();
    }

    computeRange() {
      const s = this.app.data.settings;
      const start = Math.max(24, Math.min(72, s.keyboardStartMidi));
      // 2オクターブ: 24半音 (C3〜C5 = 15白鍵), 2.5オクターブ: 29半音 (C3〜F5 = 18白鍵)
      const spanSemis = s.keyboardOctaves === 2.5 ? 29 : 24;
      this.startMidi = start;
      this.endMidi = start + spanSemis;
    }

    render() {
      this.computeRange();
      const s = this.app.data.settings;
      const keyPc = this.app.quiz.currentKeyPc;
      const tonality = s.tonality;
      const guide = s.guideMode;

      const whites = [];
      const blacks = [];
      for (let m = this.startMidi; m <= this.endMidi; m++) {
        if (THEORY.isBlackKey(m)) blacks.push(m);
        else whites.push(m);
      }

      const layer = document.createElement('div');
      layer.className = 'piano-keys-layer';

      const whiteCount = whites.length;
      const whiteWidthPct = 100 / whiteCount;
      const whiteIndexMap = new Map();

      // PCキーボード逆引きマップ
      const pcHintByOffset = {};
      Object.entries(CONFIG.PC_KEY_MAP).forEach(([code, off]) => {
        const ch = code === 'Semicolon' ? ';' : code === 'Quote' ? "'" : code.replace('Key', '');
        pcHintByOffset[off] = ch;
      });

      whites.forEach((midi, idx) => {
        whiteIndexMap.set(midi, idx);
        const btn = this._createKeyButton(midi, false, keyPc, tonality, guide, pcHintByOffset);
        layer.appendChild(btn);
      });

      blacks.forEach(midi => {
        // 直前の白鍵の位置を基準に配置
        const prevWhiteIdx = whiteIndexMap.get(midi - 1);
        if (prevWhiteIdx === undefined) return;
        const btn = this._createKeyButton(midi, true, keyPc, tonality, guide, pcHintByOffset);
        const blackWidthPct = whiteWidthPct * 0.62;
        const leftPct = (prevWhiteIdx + 1) * whiteWidthPct - blackWidthPct / 2;
        btn.style.width = `${blackWidthPct}%`;
        btn.style.left = `${leftPct}%`;
        layer.appendChild(btn);
      });

      this.container.innerHTML = '';
      this.container.appendChild(layer);
      this.keyEls.clear();
      layer.querySelectorAll('.piano-key').forEach(el => {
        this.keyEls.set(Number(el.dataset.midi), el);
      });

      this._bindContainerPointers(layer);
      this.updateHighlights();

      // レンジラベル更新
      const rangeEl = document.getElementById('kb-range-label');
      if (rangeEl) {
        const lo = THEORY.noteName(this.startMidi, keyPc, tonality, true);
        const hi = THEORY.noteName(this.endMidi, keyPc, tonality, true);
        rangeEl.textContent = `${lo} 〜 ${hi}`;
      }
    }

    _createKeyButton(midi, isBlack, keyPc, tonality, guide, pcHintByOffset) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `piano-key ${isBlack ? 'black' : 'white'}`;
      btn.dataset.midi = String(midi);

      const labelText = THEORY.getKeyLabel(midi, keyPc, tonality, guide);
      const isTonic = THEORY.mod12(midi - keyPc) === 0;
      if (isTonic && guide !== 'none') btn.classList.add('is-tonic-mark');

      const badge = document.createElement('span');
      badge.className = 'key-badge-mark';
      btn.appendChild(badge);

      const lbl = document.createElement('span');
      lbl.className = 'key-label';
      lbl.textContent = labelText;
      btn.appendChild(lbl);

      const relOff = midi - this.startMidi;
      if (pcHintByOffset[relOff] !== undefined) {
        const hint = document.createElement('span');
        hint.className = 'key-pc-hint';
        hint.textContent = pcHintByOffset[relOff];
        btn.appendChild(hint);
      }

      btn.setAttribute('aria-label', `${THEORY.noteName(midi, keyPc, tonality, true)} ${labelText}`);
      return btn;
    }

    _bindContainerPointers(layer) {
      // マルチタッチ対応＆反応漏れ防止（pointerIdごとに独立追跡）
      layer.addEventListener('pointerdown', (e) => {
        const keyEl = e.target.closest('.piano-key');
        if (!keyEl) return;
        e.preventDefault();
        const midi = Number(keyEl.dataset.midi);
        this.pressKey(midi, e.pointerId);
      });

      const endPointer = (e) => {
        if (this.activePointers.has(e.pointerId)) {
          this.releasePointer(e.pointerId);
        }
      };
      if (!this._windowPtrBound) {
        window.addEventListener('pointerup', endPointer);
        window.addEventListener('pointercancel', endPointer);
        this._windowPtrBound = true;
      }
      layer.addEventListener('pointerup', endPointer);
      layer.addEventListener('pointercancel', endPointer);
    }

    pressKey(midi, pointerId = null) {
      this.app.audio.ensureResumed();
      const keyEl = this.keyEls.get(midi);
      if (keyEl) keyEl.classList.add('is-pressed');

      const voice = this.app.audio.playNote(midi, { duration: 1.6, velocity: 88 });
      if (pointerId !== null) {
        this.activePointers.set(pointerId, { midi, voice });
      }

      const lastEl = document.getElementById('kb-last-note');
      if (lastEl) {
        const s = this.app.data.settings;
        lastEl.textContent = THEORY.noteName(midi, this.app.quiz.currentKeyPc, s.tonality, true);
      }

      this.app.quiz.handlePianoInput(midi);
    }

    releasePointer(pointerId) {
      const info = this.activePointers.get(pointerId);
      if (!info) return;
      this.activePointers.delete(pointerId);
      if (info.voice) info.voice.stop(0.28);
      const stillHeld = Array.from(this.activePointers.values()).some(v => v.midi === info.midi)
        || Array.from(this.pcKeyVoices.values()).some(v => v.midi === info.midi);
      if (!stillHeld) {
        const keyEl = this.keyEls.get(info.midi);
        if (keyEl) keyEl.classList.remove('is-pressed');
      }
    }

    pressPCKey(code, offset) {
      if (this.pcKeyVoices.has(code)) return;
      const midi = this.startMidi + offset;
      if (midi > 96) return;
      this.app.audio.ensureResumed();
      const keyEl = this.keyEls.get(midi);
      if (keyEl) keyEl.classList.add('is-pressed');
      const voice = this.app.audio.playNote(midi, { duration: 1.8, velocity: 88 });
      this.pcKeyVoices.set(code, { midi, voice });

      const lastEl = document.getElementById('kb-last-note');
      if (lastEl) {
        lastEl.textContent = THEORY.noteName(midi, this.app.quiz.currentKeyPc, this.app.data.settings.tonality, true);
      }
      this.app.quiz.handlePianoInput(midi);
    }

    releasePCKey(code) {
      const info = this.pcKeyVoices.get(code);
      if (!info) return;
      this.pcKeyVoices.delete(code);
      if (info.voice) info.voice.stop(0.28);
      const keyEl = this.keyEls.get(info.midi);
      if (keyEl) keyEl.classList.remove('is-pressed');
    }

    setHighlights({ selected = [], hintRoot = null, correct = [], wrong = [], correctPcs = [], wrongPcs = [] } = {}) {
      this.selectedMidis = new Set(selected);
      this.hintRootMidi = hintRoot;
      this.correctMidis = new Set(correct);
      this.wrongMidis = new Set(wrong);
      this.correctPcs = new Set(correctPcs.map(x => THEORY.mod12(x)));
      this.wrongPcs = new Set(wrongPcs.map(x => THEORY.mod12(x)));
      this.updateHighlights();
    }

    updateHighlights() {
      this.keyEls.forEach((el, midi) => {
        el.classList.remove('is-selected', 'is-hint-root', 'is-correct', 'is-wrong');
        const badge = el.querySelector('.key-badge-mark');
        const pc = THEORY.mod12(midi);
        let mark = '';

        if (this.correctMidis.has(midi) || this.correctPcs.has(pc)) {
          el.classList.add('is-correct');
          mark = '◎';
        } else if (this.wrongMidis.has(midi) || this.wrongPcs.has(pc)) {
          el.classList.add('is-wrong');
          mark = '×';
        } else if (this.selectedMidis.has(midi)) {
          el.classList.add('is-selected');
          mark = '●';
        } else if (this.hintRootMidi === midi) {
          el.classList.add('is-hint-root');
          mark = '基';
        }
        if (badge) badge.textContent = mark;
      });
    }

    ensureMidiVisible(midi) {
      this.computeRange();
      if (midi >= this.startMidi && midi <= this.endMidi) return;
      let targetStart = this.startMidi;
      while (midi < targetStart && targetStart > 24) targetStart -= 12;
      while (midi > this.endMidi && targetStart < 72) {
        targetStart += 12;
        this.endMidi = targetStart + (this.app.data.settings.keyboardOctaves === 2.5 ? 29 : 24);
      }
      this.app.data.settings.keyboardStartMidi = Math.max(24, Math.min(72, targetStart));
      this.app.saveData();
      this.render();
    }
  }

  // ============================================================================
  // クイズエンジン (QuizEngine)
  // ============================================================================
  class QuizEngine {
    constructor(app) {
      this.app = app;
      this.mode = 'degree'; // 'degree' | 'interval' | 'chord' | 'dictation'
      this.currentKeyPc = 0;
      this.prevKeyPc = null;
      this.lastStatKey = null;

      this.state = 'idle'; // 'idle' | 'playing' | 'answering' | 'answered'
      this.currentQuestion = null;
      this.userInput = [];          // モードに応じた回答バッファ
      this.activeSlotIdx = 0;       // コード進行スロット編集位置
      this.replayCount = 0;

      this.timerStartMs = 0;
      this.lastResponseMs = 0;
      this.timerInterval = null;
      this.pendingAdvanceTimer = null;
      this.playSeqToken = 0;

      this.sessionStats = { total: 0, fast: 0, slow: 0, wrong: 0 };
      this.lastResult = null;
    }

    clearTimers() {
      if (this.timerInterval) {
        clearInterval(this.timerInterval);
        this.timerInterval = null;
      }
      if (this.pendingAdvanceTimer) {
        clearTimeout(this.pendingAdvanceTimer);
        this.pendingAdvanceTimer = null;
      }
    }

    setMode(newMode) {
      if (!['degree', 'interval', 'chord', 'dictation'].includes(newMode)) return;
      this.playSeqToken++;
      this.clearTimers();
      this.app.audio.stopAllScheduled();
      this.mode = newMode;
      this.state = 'idle';
      this.currentQuestion = null;
      this.userInput = [];
      this.activeSlotIdx = 0;
      this.lastResult = null;
      this.lastStatKey = null;
      this.app.keyboard.setHighlights();
      this.app.updateModeTabs();
      this.app.renderQuickBar();
      this.renderAnswerArea();
      this.updateStatusUI();
      if (this.app.audio.unlocked) {
        this.nextQuestion();
      }
    }

    _pickKey() {
      const s = this.app.data.settings;
      if (s.keyMode === 'random') {
        const pool = CONFIG.KEYS.map(k => k.pc).filter(pc => pc !== this.prevKeyPc);
        return pool[Math.floor(Math.random() * pool.length)];
      }
      return s.fixedKeyPc;
    }

    async nextQuestion() {
      const token = ++this.playSeqToken;
      this.clearTimers();
      this.app.audio.stopAllScheduled();
      await this.app.audio.ensureResumed();

      const s = this.app.data.settings;
      this.prevKeyPc = this.currentKeyPc;
      const newKey = this._pickKey();
      const keyChanged = this.prevKeyPc === null || newKey !== this.prevKeyPc || this.state === 'idle';
      this.currentKeyPc = newKey;

      // ドローンがONなら新キーのトニックへ滑らか追従
      this.app.audio.setDrone(s.droneEnabled, s.droneVolume, THEORY.closestPitchClassMidi(this.currentKeyPc, 42));

      this.userInput = [];
      this.activeSlotIdx = 0;
      this.replayCount = 0;
      this.lastResult = null;
      this.state = 'playing';

      this.currentQuestion = this._buildQuestion(this.mode, this.currentKeyPc, s);
      if (!this.currentQuestion) {
        this.state = 'idle';
        this.app.showToast('出題可能な項目がありません。設定またはカスタムドリルを確認してください。');
        return;
      }

      // 鍵盤ガイド表示を新キーに合わせて更新
      this.app.updateHeaderBadges();
      this.app.keyboard.render();
      this._applyInitialHints();
      this.renderAnswerArea();
      this.updateStatusUI();

      // ear-reset（耳リセット）
      if (s.earResetMode !== 'off' && this.sessionStats.total > 0) {
        await this.app.audio.playEarReset(s.earResetMode);
        if (token !== this.playSeqToken) return;
      }

      // カデンツ再生判定
      const shouldPlayCadence = s.cadenceType !== 'off' && (
        s.cadenceTiming === 'every' || (s.cadenceTiming === 'onKeyChange' && keyChanged)
      );

      await this._playCurrentAudio(token, shouldPlayCadence);
    }

    _applyInitialHints() {
      const q = this.currentQuestion;
      if (!q) {
        this.app.keyboard.setHighlights();
        return;
      }
      if (q.type === 'interval' && this.app.data.settings.intervalAnswerUI === 'keyboard' && this.app.data.settings.intervalShowRootHint) {
        this.app.keyboard.ensureMidiVisible(q.rootMidi);
        this.app.keyboard.setHighlights({ hintRoot: q.rootMidi });
      } else if (q.type === 'dictation' && this.app.data.settings.dictGiveFirstNote && q.events.length > 0) {
        this.app.keyboard.ensureMidiVisible(q.events[0].midi);
        this.app.keyboard.setHighlights({ hintRoot: q.events[0].midi });
      } else {
        this.app.keyboard.setHighlights();
      }
    }

    _buildQuestion(mode, keyPc, s) {
      const tonality = s.tonality;

      // ---- モード1：度数 ----
      if (mode === 'degree') {
        let poolDegs = [];
        if (s.degreeRange === 'chromatic') {
          poolDegs = CONFIG.DEGREES.slice();
        } else if (s.degreeRange === 'custom') {
          poolDegs = CONFIG.DEGREES.filter(d => s.degreeCustom.includes(d.semitone));
        } else {
          poolDegs = CONFIG.DEGREES.filter(d => tonality === 'minor' ? d.minorDiatonic : d.majorDiatonic);
        }
        if (poolDegs.length === 0) poolDegs = CONFIG.DEGREES.filter(d => d.majorDiatonic);

        const chosen = SCHEDULER.pickNext(
          poolDegs,
          d => `degree:${tonality}:${d.semitone}`,
          this.app.data,
          this.lastStatKey
        );
        const statKey = `degree:${tonality}:${chosen.semitone}`;
        this.lastStatKey = statKey;

        // 音域内で該当度数のMIDIを選択
        const lo = Math.min(s.degreeLowMidi, s.degreeHighMidi);
        const hi = Math.max(s.degreeLowMidi, s.degreeHighMidi);
        const candidates = [];
        for (let m = lo; m <= hi; m++) {
          if (THEORY.mod12(m - keyPc) === chosen.semitone) candidates.push(m);
        }
        const targetMidi = candidates.length > 0
          ? candidates[Math.floor(Math.random() * candidates.length)]
          : THEORY.closestPitchClassMidi(keyPc + chosen.semitone, 64);

        return {
          type: 'degree',
          keyPc,
          tonality,
          degree: chosen,
          targetMidi,
          statKey,
          label: `${chosen.label} (${tonality === 'minor' ? chosen.minorSolfege : chosen.majorSolfege})`,
          confusionCategory: 'degree',
          actualLabel: chosen.label
        };
      }

      // ---- モード2：インターバル ----
      if (mode === 'interval') {
        let pool = CONFIG.INTERVALS.filter(iv => s.intervalIncludeCompound || !iv.compound);
        if (s.intervalRangeMode === 'custom') {
          const filtered = pool.filter(iv => s.intervalCustom.includes(iv.id));
          if (filtered.length > 0) pool = filtered;
        }
        const chosen = SCHEDULER.pickNext(
          pool,
          iv => `interval:${iv.id}`,
          this.app.data,
          this.lastStatKey
        );
        const statKey = `interval:${chosen.id}`;
        this.lastStatKey = statKey;

        // 方向決定
        let dir = s.intervalDirection;
        if (dir === 'mixed') {
          const dirs = ['harmonic', 'asc', 'desc'];
          dir = dirs[Math.floor(Math.random() * dirs.length)];
        }

        const lo = Math.min(s.intervalLowMidi, s.intervalHighMidi);
        const hi = Math.max(s.intervalLowMidi, s.intervalHighMidi);
        const span = chosen.semitones;

        let rootMidi;
        if (s.intervalRootMode === 'fixed') {
          rootMidi = THEORY.closestPitchClassMidi(keyPc, Math.round((lo + hi) / 2 - span / 2));
          if (rootMidi + span > hi) rootMidi -= 12;
          if (rootMidi < lo) rootMidi += 12;
        } else {
          const maxRoot = Math.max(lo, hi - span);
          rootMidi = lo + Math.floor(Math.random() * (maxRoot - lo + 1));
        }

        const highMidi = rootMidi + span;
        const noteA = dir === 'desc' ? highMidi : rootMidi;
        const noteB = dir === 'desc' ? rootMidi : highMidi;

        return {
          type: 'interval',
          keyPc,
          tonality,
          interval: chosen,
          direction: dir,
          rootMidi,
          highMidi,
          noteA,
          noteB,
          statKey,
          label: `${chosen.short} ${chosen.name}`,
          confusionCategory: 'interval',
          actualLabel: chosen.short
        };
      }

      // ---- モード3：コード & コード進行 ----
      if (mode === 'chord') {
        const bassMode = s.chordBassMode;
        const allowInv = !!s.chordAllowInversions;

        if (s.chordSubMode === 'single') {
          const pool = THEORY.getActiveChords(s);
          const chosen = SCHEDULER.pickNext(
            pool,
            c => `chord:${tonality}:${c.id}`,
            this.app.data,
            this.lastStatKey
          );
          const statKey = `chord:${tonality}:${chosen.id}`;
          this.lastStatKey = statKey;

          const voiced = THEORY.voiceLeadChord(chosen, keyPc, null, {
            targetCenter: 62,
            bassMode,
            allowInversions: allowInv
          });

          // 構成音回答用の正解ピッチクラス集合（ベース抜き時はルート除外された鳴音PC）
          const expectedPcs = Array.from(new Set(
            (bassMode === 'rootless' ? voiced.upper : voiced.all).map(m => THEORY.mod12(m))
          )).sort((a, b) => a - b);

          return {
            type: 'chord_single',
            subTask: s.chordSingleTask,
            keyPc,
            tonality,
            chord: chosen,
            voiced,
            expectedPcs,
            bassMode,
            allowInv,
            playStyle: s.chordPlayStyle,
            buttonPool: pool,
            statKey,
            label: THEORY.getChordDisplayRoman(chosen),
            confusionCategory: 'chord',
            actualLabel: THEORY.getChordDisplayRoman(chosen)
          };
        }

        // コード進行
        const length = [2, 4, 8].includes(Number(s.progLength)) ? Number(s.progLength) : 4;
        let source = s.progSource;
        if (source === 'mixed') source = Math.random() < 0.55 ? 'preset' : 'random';

        let chordSeq = [];
        let presetName = 'ランダム機能和声進行';
        let activeTonality = tonality;
        let statKey = `prog:${tonality}:random:${length}`;

        if (source === 'preset') {
          const matched = CONFIG.PROGRESSION_PRESETS.filter(p => p.tonality === tonality);
          let preset = null;
          if (s.progSelectedPresetId && s.progSelectedPresetId !== 'all') {
            preset = CONFIG.PROGRESSION_PRESETS.find(p => p.id === s.progSelectedPresetId);
          }
          if (!preset && matched.length > 0) {
            // レベルに応じたプリセット優先、無ければ同調性全体から
            const maxLv = Math.max(...(s.chordLevels || [1]));
            const lvFit = matched.filter(p => p.minLevel <= maxLv);
            const choosePool = lvFit.length > 0 ? lvFit : matched;
            preset = SCHEDULER.pickNext(
              choosePool,
              p => `prog:${p.id}`,
              this.app.data,
              this.lastStatKey
            );
          }
          if (preset) {
            activeTonality = preset.tonality;
            chordSeq = THEORY.getPresetProgression(preset, length, s);
            presetName = preset.name;
            statKey = `prog:${preset.id}`;
          }
        }

        if (chordSeq.length === 0) {
          chordSeq = THEORY.generateRandomProgression(length, s);
        }
        this.lastStatKey = statKey;

        // 滑らかなボイスリーディング適用
        const voicedList = [];
        let prevUpper = null;
        chordSeq.forEach((ch) => {
          const finalV = THEORY.voiceLeadChord(ch, keyPc, allowInv ? prevUpper : null, {
            targetCenter: 62,
            bassMode,
            allowInversions: allowInv
          });
          prevUpper = finalV.upper;
          voicedList.push(finalV);
        });

        // ボタン候補プールに進行内の全コードが必ず含まれるよう結合
        const activePool = THEORY.getActiveChords(s);
        const buttonMap = new Map();
        activePool.forEach(c => buttonMap.set(c.id, c));
        chordSeq.forEach(c => buttonMap.set(c.id, c));
        const buttonPool = Array.from(buttonMap.values());

        this.userInput = new Array(chordSeq.length).fill(null);

        return {
          type: 'chord_progression',
          keyPc,
          tonality: activeTonality,
          chordSeq,
          voicedList,
          presetName,
          bassMode,
          allowInv,
          playStyle: s.chordPlayStyle,
          buttonPool,
          statKey,
          label: presetName,
          confusionCategory: null,
          actualLabel: chordSeq.map(c => THEORY.getChordDisplayRoman(c)).join('-')
        };
      }

      // ---- モード4：ミニ聴音 ----
      if (mode === 'dictation') {
        const len = Math.max(2, Math.min(8, Number(s.dictLength) || 4));
        const lo = Math.min(s.dictLowMidi, s.dictHighMidi);
        const hi = Math.max(s.dictLowMidi, s.dictHighMidi);
        const events = THEORY.generateDictationPhrase(keyPc, tonality, len, s.dictDifficulty, lo, hi);
        const statKey = `dict:${s.dictDifficulty}:${len}`;
        this.lastStatKey = statKey;
        return {
          type: 'dictation',
          keyPc,
          tonality,
          events,
          difficulty: s.dictDifficulty,
          statKey,
          label: `聴音 (${s.dictDifficulty} / ${len}音)`,
          confusionCategory: null,
          actualLabel: events.map(e => THEORY.degreeLabel(e.midi, keyPc)).join(' ')
        };
      }
      return null;
    }

    async _playCurrentAudio(token, includeCadence) {
      const q = this.currentQuestion;
      if (!q) return;
      const s = this.app.data.settings;
      const audio = this.app.audio;

      let timeline = [];
      let cursor = 0;

      if (includeCadence && s.cadenceType !== 'off') {
        const cadEvents = THEORY.buildCadenceEvents(q.keyPc, q.tonality, s.cadenceType);
        cadEvents.forEach(ev => {
          timeline.push({ ...ev, type: 'chord', startOffset: ev.startOffset });
          cursor = Math.max(cursor, ev.startOffset + ev.duration);
        });
        cursor += 0.45;
      }

      const questionStartOffset = cursor;
      const qEvents = this._buildQuestionEvents(q, cursor);
      timeline.push(...qEvents);

      if (s.timerStart === 'start') {
        this.timerStartMs = performance.now() + questionStartOffset * 1000;
        this._startLiveTimer();
      }

      const res = audio.playEvents(timeline);
      await res.promise;
      if (token !== this.playSeqToken) return;

      if (this.state === 'playing') {
        this.state = 'answering';
        if (s.timerStart === 'end' || this.timerStartMs === 0) {
          this.timerStartMs = performance.now();
          this._startLiveTimer();
        }
        this.updateStatusUI();
      }
    }

    _buildQuestionEvents(q, offsetSec) {
      const s = this.app.data.settings;
      const evs = [];

      if (q.type === 'degree') {
        evs.push({ type: 'note', midi: q.targetMidi, startOffset: offsetSec, duration: 1.25, velocity: 88 });
      } else if (q.type === 'interval') {
        if (q.direction === 'harmonic') {
          evs.push({
            type: 'chord',
            notes: [q.noteA, q.noteB],
            startOffset: offsetSec,
            duration: 1.45,
            velocity: 86,
            arpeggio: false
          });
        } else {
          evs.push({ type: 'note', midi: q.noteA, startOffset: offsetSec, duration: 0.72, velocity: 86 });
          evs.push({ type: 'note', midi: q.noteB, startOffset: offsetSec + 0.58, duration: 1.05, velocity: 88 });
        }
      } else if (q.type === 'chord_single') {
        const em = q.bassMode === 'emphasis';
        if (q.playStyle === 'block') {
          evs.push({ type: 'chord', notes: q.voiced.all, bassNotes: q.voiced.bass, bassEmphasis: em, startOffset: offsetSec, duration: 1.5, velocity: 84, arpeggio: false });
        } else if (q.playStyle === 'arpeggio') {
          evs.push({ type: 'chord', notes: q.voiced.all, bassNotes: q.voiced.bass, bassEmphasis: em, startOffset: offsetSec, duration: 1.8, velocity: 84, arpeggio: true, arpStep: 0.13 });
        } else {
          // block -> arpeggio
          evs.push({ type: 'chord', notes: q.voiced.all, bassNotes: q.voiced.bass, bassEmphasis: em, startOffset: offsetSec, duration: 1.1, velocity: 82, arpeggio: false });
          evs.push({ type: 'chord', notes: q.voiced.all, bassNotes: q.voiced.bass, bassEmphasis: em, startOffset: offsetSec + 1.25, duration: 1.45, velocity: 84, arpeggio: true, arpStep: 0.12 });
        }
      } else if (q.type === 'chord_progression') {
        const em = q.bassMode === 'emphasis';
        const barSec = 1.22;
        q.voicedList.forEach((v, idx) => {
          const st = offsetSec + idx * barSec;
          if (q.playStyle === 'arpeggio') {
            evs.push({ type: 'chord', notes: v.all, bassNotes: v.bass, bassEmphasis: em, startOffset: st, duration: 1.12, velocity: 82, arpeggio: true, arpStep: 0.10 });
          } else {
            evs.push({ type: 'chord', notes: v.all, bassNotes: v.bass, bassEmphasis: em, startOffset: st, duration: 1.08, velocity: 82, arpeggio: false });
          }
        });
      } else if (q.type === 'dictation') {
        q.events.forEach(ev => {
          evs.push({ type: 'note', midi: ev.midi, startOffset: offsetSec + ev.startOffset, duration: ev.duration, velocity: ev.velocity });
        });
      }
      return evs;
    }

    _startLiveTimer() {
      if (this.timerInterval) clearInterval(this.timerInterval);
      const timerEl = document.getElementById('live-timer');
      this.timerInterval = setInterval(() => {
        if (this.state !== 'answering' && this.state !== 'playing') {
          clearInterval(this.timerInterval);
          this.timerInterval = null;
          return;
        }
        const elapsed = Math.max(0, performance.now() - this.timerStartMs);
        if (timerEl) timerEl.textContent = `${(elapsed / 1000).toFixed(1)}s`;
      }, 80);
    }

    async replayQuestion() {
      if (!this.currentQuestion) {
        this.nextQuestion();
        return;
      }
      const token = ++this.playSeqToken;
      this.app.audio.stopAllScheduled();
      this.replayCount++;
      this.updateStatusUI();
      const qEvents = this._buildQuestionEvents(this.currentQuestion, 0);
      await this.app.audio.playEvents(qEvents).promise;
      if (token !== this.playSeqToken) return;
      if (this.state === 'playing') {
        this.state = 'answering';
        this.timerStartMs = performance.now();
        this._startLiveTimer();
        this.updateStatusUI();
      }
    }

    async playCadenceOnly() {
      const token = ++this.playSeqToken;
      this.app.audio.stopAllScheduled();
      const s = this.app.data.settings;
      const type = s.cadenceType === 'off' ? 'I-V7-I' : s.cadenceType;
      const cad = THEORY.buildCadenceEvents(this.currentKeyPc, s.tonality, type).map(ev => ({ ...ev, type: 'chord' }));
      await this.app.audio.playEvents(cad).promise;
      if (token !== this.playSeqToken) return;
    }

    // ---- ユーザー入力ハンドリング ----
    handlePianoInput(midi) {
      if (!this.currentQuestion || (this.state !== 'answering' && this.state !== 'playing')) {
        // 自由試聴モード
        return;
      }
      const q = this.currentQuestion;
      const s = this.app.data.settings;

      if (q.type === 'degree') {
        const degSemi = THEORY.mod12(midi - q.keyPc);
        if (s.instantJudgeSingle) {
          this.submitDegree(degSemi, midi);
        } else {
          this.userInput = [degSemi, midi];
          this.app.keyboard.setHighlights({ selected: [midi] });
          this.renderAnswerArea();
        }
        return;
      }

      if (q.type === 'interval' && s.intervalAnswerUI === 'keyboard') {
        if (s.intervalShowRootHint) {
          this.userInput = [midi];
          this.app.keyboard.setHighlights({ hintRoot: q.rootMidi, selected: [midi] });
        } else {
          if (this.userInput.includes(midi)) {
            this.userInput = this.userInput.filter(x => x !== midi);
          } else {
            if (this.userInput.length >= 2) this.userInput.shift();
            this.userInput.push(midi);
          }
          this.app.keyboard.setHighlights({ selected: this.userInput });
        }
        this.renderAnswerArea();
        return;
      }

      if (q.type === 'chord_single' && q.subTask === 'notes') {
        if (this.userInput.includes(midi)) {
          this.userInput = this.userInput.filter(x => x !== midi);
        } else {
          this.userInput.push(midi);
        }
        this.app.keyboard.setHighlights({ selected: this.userInput });
        this.renderAnswerArea();
        return;
      }

      if (q.type === 'chord_progression' && s.chordAnswerUI === 'keyboard') {
        // ルート音のピッチクラスを現在スロットへ入力
        const pc = THEORY.mod12(midi - q.keyPc);
        this.userInput[this.activeSlotIdx] = { kind: 'rootPc', pc, midi };
        if (this.activeSlotIdx < q.chordSeq.length - 1) this.activeSlotIdx++;
        this.app.keyboard.setHighlights({ selected: [midi] });
        this.renderAnswerArea();
        return;
      }

      if (q.type === 'dictation') {
        if (this.userInput.length < q.events.length) {
          this.userInput.push(midi);
          this.app.keyboard.setHighlights({
            hintRoot: s.dictGiveFirstNote ? q.events[0].midi : null,
            selected: this.userInput
          });
          this.renderAnswerArea();
        }
      }
    }

    handleAnswerButton(value) {
      if (!this.currentQuestion || (this.state !== 'answering' && this.state !== 'playing')) return;
      const q = this.currentQuestion;
      const s = this.app.data.settings;

      if (q.type === 'degree') {
        const degSemi = Number(value);
        this.app.audio.playNote(THEORY.closestPitchClassMidi(q.keyPc + degSemi, q.targetMidi), { duration: 0.7, velocity: 82 });
        if (s.instantJudgeSingle) {
          this.submitDegree(degSemi, THEORY.closestPitchClassMidi(q.keyPc + degSemi, q.targetMidi));
        } else {
          this.userInput = [degSemi, THEORY.closestPitchClassMidi(q.keyPc + degSemi, q.targetMidi)];
          this.renderAnswerArea();
        }
      } else if (q.type === 'interval') {
        if (s.instantJudgeSingle) {
          this.submitIntervalById(value);
        } else {
          this.userInput = [value];
          this.renderAnswerArea();
        }
      } else if (q.type === 'chord_single') {
        if (s.instantJudgeSingle) {
          this.submitChordSingleById(value);
        } else {
          this.userInput = [value];
          this.renderAnswerArea();
        }
      } else if (q.type === 'chord_progression') {
        this.userInput[this.activeSlotIdx] = { kind: 'id', id: value };
        if (this.activeSlotIdx < q.chordSeq.length - 1) this.activeSlotIdx++;
        this.renderAnswerArea();
      }
    }

    undoInput() {
      if (!this.currentQuestion || this.state === 'answered') return;
      const q = this.currentQuestion;
      if (q.type === 'dictation' || (q.type === 'chord_single' && q.subTask === 'notes')) {
        this.userInput.pop();
        this._applyInitialHints();
        this.app.keyboard.setHighlights({
          hintRoot: (q.type === 'dictation' && this.app.data.settings.dictGiveFirstNote) ? q.events[0].midi : null,
          selected: this.userInput
        });
      } else if (q.type === 'chord_progression') {
        if (this.userInput[this.activeSlotIdx]) {
          this.userInput[this.activeSlotIdx] = null;
        } else if (this.activeSlotIdx > 0) {
          this.activeSlotIdx--;
          this.userInput[this.activeSlotIdx] = null;
        }
      } else {
        this.userInput = [];
      }
      this.renderAnswerArea();
    }

    clearInput() {
      if (!this.currentQuestion || this.state === 'answered') return;
      const q = this.currentQuestion;
      if (q.type === 'chord_progression') {
        this.userInput = new Array(q.chordSeq.length).fill(null);
        this.activeSlotIdx = 0;
      } else {
        this.userInput = [];
      }
      this._applyInitialHints();
      this.renderAnswerArea();
    }

    playUserInput() {
      const q = this.currentQuestion;
      if (!q) return;
      this.app.audio.stopAllScheduled();
      if (q.type === 'dictation' && this.userInput.length > 0) {
        const evs = this.userInput.map((midi, i) => ({
          type: 'note', midi, startOffset: i * 0.44, duration: 0.40, velocity: 84
        }));
        this.app.audio.playEvents(evs);
      } else if (q.type === 'chord_single' && q.subTask === 'notes' && this.userInput.length > 0) {
        this.app.audio.playChord(this.userInput, { duration: 1.2, velocity: 82 });
      } else if (q.type === 'interval' && this.userInput.length > 0) {
        const notes = this.app.data.settings.intervalShowRootHint ? [q.rootMidi, this.userInput[0]] : this.userInput;
        this.app.audio.playChord(notes, { duration: 1.2, arpeggio: q.direction !== 'harmonic' });
      } else if (q.type === 'chord_progression') {
        const evs = [];
        this.userInput.forEach((entry, idx) => {
          if (!entry) return;
          if (entry.kind === 'id') {
            const c = THEORY.getChordById(entry.id, q.tonality);
            const v = THEORY.voiceLeadChord(c, q.keyPc, null, { targetCenter: 62, bassMode: q.bassMode, allowInversions: q.allowInv });
            evs.push({ type: 'chord', notes: v.all, startOffset: idx * 0.95, duration: 0.85, velocity: 82 });
          } else {
            evs.push({ type: 'note', midi: entry.midi, startOffset: idx * 0.95, duration: 0.75, velocity: 82 });
          }
        });
        this.app.audio.playEvents(evs);
      }
    }

    // ---- 確定ボタン ----
    submitOrNext() {
      if (this.state === 'idle' || this.state === 'answered') {
        this.nextQuestion();
        return;
      }
      const q = this.currentQuestion;
      if (!q) return;

      if (q.type === 'degree') {
        if (this.userInput.length > 0) this.submitDegree(this.userInput[0], this.userInput[1]);
        else this.app.showToast('鍵盤または度数ボタンを押してください。');
      } else if (q.type === 'interval') {
        if (this.app.data.settings.intervalAnswerUI === 'buttons') {
          if (this.userInput.length > 0) this.submitIntervalById(this.userInput[0]);
          else this.app.showToast('インターバルを選択してください。');
        } else {
          this.submitIntervalByKeyboard();
        }
      } else if (q.type === 'chord_single') {
        if (q.subTask === 'notes') this.submitChordNotes();
        else if (this.userInput.length > 0) this.submitChordSingleById(this.userInput[0]);
        else this.app.showToast('コードを選択してください。');
      } else if (q.type === 'chord_progression') {
        this.submitProgression();
      } else if (q.type === 'dictation') {
        this.submitDictation();
      }
    }

    _finishAnswer(isCorrect, detailText, { answeredLabel, compareData, resolveLine, kbMarks } = {}) {
      const q = this.currentQuestion;
      const s = this.app.data.settings;
      const elapsedMs = this.timerStartMs > 0 ? Math.max(80, Math.round(performance.now() - this.timerStartMs)) : 0;
      this.lastResponseMs = elapsedMs;
      if (this.timerInterval) {
        clearInterval(this.timerInterval);
        this.timerInterval = null;
      }

      const outcome = !isCorrect ? 'wrong' : (elapsedMs <= s.fastThresholdMs ? 'fast' : 'slow');
      this.state = 'answered';
      this.sessionStats.total++;
      this.sessionStats[outcome]++;

      // 統計記録
      SCHEDULER.record(this.app.data, {
        statKey: q.statKey,
        label: q.label,
        category: q.type === 'chord_single' ? 'chord' : q.type === 'chord_progression' ? 'progression' : q.type,
        outcome,
        responseMs: elapsedMs,
        confusionCategory: q.confusionCategory,
        actualLabel: q.actualLabel,
        answeredLabel: answeredLabel || q.actualLabel
      });
      this.app.saveData();

      this.lastResult = { outcome, isCorrect, elapsedMs, detailText, compareData, resolveLine };
      if (kbMarks) {
        this.app.keyboard.setHighlights(kbMarks);
      }

      this.renderAnswerArea();
      this.updateStatusUI();

      // 誤答時の自動比較再生
      if (!isCorrect && s.autoCompareOnWrong && compareData) {
        setTimeout(() => {
          if (this.state === 'answered' && this.lastResult?.compareData === compareData) {
            this.playCompare();
          }
        }, 280);
      }

      // スマート自動送り
      if (s.autoAdvance && (isCorrect || !s.stopOnWrong)) {
        const delay = isCorrect ? Math.max(200, s.autoAdvanceDelayMs) : 1800;
        this.pendingAdvanceTimer = setTimeout(() => {
          this.pendingAdvanceTimer = null;
          if (this.app.activeView === 'practice' && this.state === 'answered') {
            this.nextQuestion();
          }
        }, delay);
      }
    }

    submitDegree(answeredDegSemi, answeredMidi) {
      const q = this.currentQuestion;
      const ansInfo = THEORY.getDegreeInfo(answeredDegSemi);
      const isCorrect = answeredDegSemi === q.degree.semitone;
      const solf = q.tonality === 'minor' ? q.degree.minorSolfege : q.degree.majorSolfege;
      const real = THEORY.noteName(q.targetMidi, q.keyPc, q.tonality, true);
      const resLabel = THEORY.getResolutionLabel(q.degree.semitone, q.tonality);
      const detail = isCorrect
        ? `正解: ${q.degree.label}（${solf} / ${real}）`
        : `あなた: ${ansInfo.label} → 正解: ${q.degree.label}（${solf} / ${real}） ｜ 解決: ${resLabel}`;

      const resolveLine = THEORY.getResolutionLine(q.targetMidi, q.keyPc, q.tonality);
      const compareData = {
        label: '自分の回答音 → 正解音',
        events: [
          { type: 'note', midi: answeredMidi, startOffset: 0, duration: 0.65, velocity: 82 },
          { type: 'note', midi: q.targetMidi, startOffset: 0.78, duration: 0.95, velocity: 90 }
        ]
      };

      this._finishAnswer(isCorrect, detail, {
        answeredLabel: ansInfo.label,
        compareData,
        resolveLine,
        kbMarks: isCorrect
          ? { correctPcs: [q.targetMidi] }
          : { correctPcs: [q.targetMidi], wrong: [answeredMidi] }
      });
    }

    submitIntervalById(id) {
      const q = this.currentQuestion;
      const ansIv = CONFIG.INTERVALS.find(iv => iv.id === id);
      if (!ansIv) return;
      const isCorrect = ansIv.id === q.interval.id;
      const dirText = q.direction === 'harmonic' ? '同時発音' : q.direction === 'asc' ? '上行' : '下行';
      const aName = THEORY.noteName(q.noteA, q.keyPc, q.tonality, true);
      const bName = THEORY.noteName(q.noteB, q.keyPc, q.tonality, true);
      const detail = isCorrect
        ? `正解: ${q.interval.short} ${q.interval.name}（${dirText} / ${aName} - ${bName}）`
        : `あなた: ${ansIv.short} → 正解: ${q.interval.short} ${q.interval.name}（${aName} - ${bName}）`;

      const ansHigh = q.rootMidi + ansIv.semitones;
      const ansA = q.direction === 'desc' ? ansHigh : q.rootMidi;
      const ansB = q.direction === 'desc' ? q.rootMidi : ansHigh;
      const evs = [];
      if (q.direction === 'harmonic') {
        evs.push({ type: 'chord', notes: [ansA, ansB], startOffset: 0, duration: 0.85, velocity: 80 });
        evs.push({ type: 'chord', notes: [q.noteA, q.noteB], startOffset: 1.05, duration: 1.15, velocity: 88 });
      } else {
        evs.push({ type: 'note', midi: ansA, startOffset: 0, duration: 0.45, velocity: 80 });
        evs.push({ type: 'note', midi: ansB, startOffset: 0.4, duration: 0.6, velocity: 82 });
        evs.push({ type: 'note', midi: q.noteA, startOffset: 1.25, duration: 0.48, velocity: 86 });
        evs.push({ type: 'note', midi: q.noteB, startOffset: 1.68, duration: 0.8, velocity: 90 });
      }

      this._finishAnswer(isCorrect, detail, {
        answeredLabel: ansIv.short,
        compareData: { label: '回答インターバル → 正解インターバル', events: evs },
        kbMarks: { correct: [q.noteA, q.noteB] }
      });
    }

    submitIntervalByKeyboard() {
      const q = this.currentQuestion;
      const s = this.app.data.settings;
      let chosenDiff, wrongMidis = [];
      if (s.intervalShowRootHint) {
        if (this.userInput.length < 1) {
          this.app.showToast('もう1音の鍵盤を押してください。');
          return;
        }
        chosenDiff = Math.abs(this.userInput[0] - q.rootMidi);
        wrongMidis = [this.userInput[0]];
      } else {
        if (this.userInput.length < 2) {
          this.app.showToast('2音の鍵盤を選択してください。');
          return;
        }
        chosenDiff = Math.abs(this.userInput[1] - this.userInput[0]);
        wrongMidis = this.userInput.slice();
      }
      const isCorrect = chosenDiff === q.interval.semitones;
      const ansIv = CONFIG.INTERVALS.find(iv => iv.semitones === chosenDiff);
      const ansLabel = ansIv ? ansIv.short : `${chosenDiff}半音`;
      const detail = isCorrect
        ? `正解: ${q.interval.short} ${q.interval.name}`
        : `あなた: ${ansLabel} → 正解: ${q.interval.short} ${q.interval.name}`;

      const ansPair = s.intervalShowRootHint ? [q.rootMidi, this.userInput[0]] : this.userInput.slice();
      const evs = [
        { type: 'chord', notes: ansPair, startOffset: 0, duration: 0.9, velocity: 80 },
        { type: 'chord', notes: [q.noteA, q.noteB], startOffset: 1.1, duration: 1.1, velocity: 88 }
      ];

      this._finishAnswer(isCorrect, detail, {
        answeredLabel: ansLabel,
        compareData: { label: '回答2音 → 正解2音', events: evs },
        kbMarks: isCorrect
          ? { correct: [q.noteA, q.noteB] }
          : { correct: [q.noteA, q.noteB], wrong: wrongMidis.filter(m => m !== q.noteA && m !== q.noteB) }
      });
    }

    submitChordSingleById(id) {
      const q = this.currentQuestion;
      const ansChord = THEORY.getChordById(id, q.tonality);
      const isCorrect = ansChord.id === q.chord.id;
      const real = THEORY.getChordRealName(q.chord, q.keyPc, q.tonality);
      const ansDisp = THEORY.getChordDisplayRoman(ansChord);
      const actDisp = THEORY.getChordDisplayRoman(q.chord);
      const detail = isCorrect
        ? `正解: ${actDisp}（${real} / ${q.chord.label}）`
        : `あなた: ${ansDisp} → 正解: ${actDisp}（${real} / ${q.chord.label}）`;

      const ansVoiced = THEORY.voiceLeadChord(ansChord, q.keyPc, null, {
        targetCenter: 62, bassMode: q.bassMode, allowInversions: false
      });
      const evs = [
        { type: 'chord', notes: ansVoiced.all, bassNotes: ansVoiced.bass, bassEmphasis: q.bassMode === 'emphasis', startOffset: 0, duration: 1.0, velocity: 80 },
        { type: 'chord', notes: q.voiced.all, bassNotes: q.voiced.bass, bassEmphasis: q.bassMode === 'emphasis', startOffset: 1.2, duration: 1.35, velocity: 88 }
      ];
      this._finishAnswer(isCorrect, detail, {
        answeredLabel: ansDisp,
        compareData: { label: '回答コード → 正解コード', events: evs },
        kbMarks: { correctPcs: q.expectedPcs }
      });
    }

    submitChordNotes() {
      const q = this.currentQuestion;
      if (this.userInput.length === 0) {
        this.app.showToast('構成音を鍵盤で選んでください。');
        return;
      }
      const userPcs = Array.from(new Set(this.userInput.map(m => THEORY.mod12(m)))).sort((a, b) => a - b);
      const exp = q.expectedPcs;
      const isCorrect = userPcs.length === exp.length && userPcs.every((v, i) => v === exp[i]);
      const actDisp = THEORY.getChordDisplayRoman(q.chord);
      const real = THEORY.getChordRealName(q.chord, q.keyPc, q.tonality);
      const expNames = exp.map(pc => THEORY.noteName(pc, q.keyPc, q.tonality, false)).join('-');
      const usrNames = userPcs.map(pc => THEORY.noteName(pc, q.keyPc, q.tonality, false)).join('-');
      const detail = isCorrect
        ? `正解: ${actDisp}（${real}） 構成音: ${expNames}`
        : `あなた: ${usrNames} → 正解: ${actDisp}（${real} / ${expNames}）`;

      const evs = [
        { type: 'chord', notes: this.userInput, startOffset: 0, duration: 1.0, velocity: 80 },
        { type: 'chord', notes: q.voiced.all, startOffset: 1.2, duration: 1.3, velocity: 88 }
      ];
      this._finishAnswer(isCorrect, detail, {
        answeredLabel: usrNames,
        compareData: { label: '回答和音 → 正解和音', events: evs },
        kbMarks: isCorrect
          ? { correctPcs: exp }
          : { correctPcs: exp, wrongPcs: userPcs.filter(pc => !exp.includes(pc)) }
      });
    }

    submitProgression() {
      const q = this.currentQuestion;
      const filled = this.userInput.filter(Boolean).length;
      if (filled < q.chordSeq.length) {
        this.app.showToast(`残り ${q.chordSeq.length - filled} 小節を入力してください。`);
        return;
      }
      const s = this.app.data.settings;
      let correctCount = 0;
      const userLabels = [];
      const compareEvs = [];

      q.chordSeq.forEach((actualCh, idx) => {
        const entry = this.userInput[idx];
        let ok = false;
        if (s.chordAnswerUI === 'keyboard' && entry.kind === 'rootPc') {
          ok = THEORY.mod12(entry.pc) === THEORY.mod12(actualCh.root);
          userLabels.push(THEORY.noteName(q.keyPc + entry.pc, q.keyPc, q.tonality, false));
          compareEvs.push({ type: 'note', midi: entry.midi, startOffset: idx * 0.65, duration: 0.55, velocity: 80 });
        } else {
          const ansCh = THEORY.getChordById(entry.id, q.tonality);
          ok = ansCh.id === actualCh.id;
          userLabels.push(THEORY.getChordDisplayRoman(ansCh));
          const v = THEORY.voiceLeadChord(ansCh, q.keyPc, null, { targetCenter: 62, bassMode: q.bassMode, allowInversions: false });
          compareEvs.push({ type: 'chord', notes: v.all, startOffset: idx * 0.85, duration: 0.78, velocity: 80 });
        }
        if (ok) correctCount++;
        // ローマ数字方式のときは小節単位でコード混同マトリクスへ蓄積
        if (s.chordAnswerUI !== 'keyboard' && entry.kind === 'id') {
          const actLbl = THEORY.getChordDisplayRoman(actualCh);
          const usrLbl = THEORY.getChordDisplayRoman(THEORY.getChordById(entry.id, q.tonality));
          if (!this.app.data.confusions.chord) this.app.data.confusions.chord = {};
          const cm = this.app.data.confusions.chord;
          if (!cm[actLbl]) cm[actLbl] = {};
          cm[actLbl][usrLbl] = (cm[actLbl][usrLbl] || 0) + 1;
        }
      });

      const isCorrect = correctCount === q.chordSeq.length;
      const actStr = q.chordSeq.map(c => THEORY.getChordDisplayRoman(c)).join(' → ');
      const realStr = q.chordSeq.map(c => THEORY.getChordRealName(c, q.keyPc, q.tonality)).join(' → ');
      const usrStr = userLabels.join(' → ');
      const detail = isCorrect
        ? `正解 (${q.presetName}): ${actStr}（${realStr}）`
        : `${correctCount}/${q.chordSeq.length} 一致 ｜ あなた: ${usrStr} → 正解: ${actStr}（${realStr}）`;

      const gap = q.chordSeq.length * (s.chordAnswerUI === 'keyboard' ? 0.65 : 0.85) + 0.55;
      q.voicedList.forEach((v, idx) => {
        compareEvs.push({ type: 'chord', notes: v.all, startOffset: gap + idx * 0.88, duration: 0.8, velocity: 88 });
      });

      this._finishAnswer(isCorrect, detail, {
        answeredLabel: usrStr,
        compareData: { label: '回答進行 → 正解進行', events: compareEvs }
      });
    }

    submitDictation() {
      const q = this.currentQuestion;
      if (this.userInput.length < q.events.length) {
        this.app.showToast(`残り ${q.events.length - this.userInput.length} 音を入力してください。`);
        return;
      }
      const exp = q.events.map(e => e.midi);
      let okCount = 0;
      const wrongMidis = [];
      for (let i = 0; i < exp.length; i++) {
        if (this.userInput[i] === exp[i]) okCount++;
        else wrongMidis.push(this.userInput[i]);
      }
      const isCorrect = okCount === exp.length;
      const expStr = exp.map(m => THEORY.degreeSolfege(m, q.keyPc, q.tonality)).join(' - ');
      const usrStr = this.userInput.map(m => THEORY.degreeSolfege(m, q.keyPc, q.tonality)).join(' - ');
      const detail = isCorrect
        ? `正解: ${expStr}（再生 ${this.replayCount + 1}回）`
        : `${okCount}/${exp.length}音一致 ｜ あなた: ${usrStr} → 正解: ${expStr}`;

      const evs = [];
      this.userInput.forEach((m, i) => {
        evs.push({ type: 'note', midi: m, startOffset: i * 0.42, duration: 0.36, velocity: 80 });
      });
      const gap = this.userInput.length * 0.42 + 0.55;
      q.events.forEach(ev => {
        evs.push({ type: 'note', midi: ev.midi, startOffset: gap + ev.startOffset, duration: ev.duration, velocity: 88 });
      });

      this._finishAnswer(isCorrect, detail, {
        answeredLabel: usrStr,
        compareData: { label: '自分の入力 → 正解フレーズ', events: evs },
        kbMarks: isCorrect ? { correct: exp } : { correct: exp, wrong: wrongMidis }
      });
    }

    playCompare() {
      if (!this.lastResult || !this.lastResult.compareData) return;
      this.app.audio.stopAllScheduled();
      this.app.audio.playEvents(this.lastResult.compareData.events);
    }

    playResolve() {
      if (!this.lastResult || !this.lastResult.resolveLine) return;
      this.app.audio.stopAllScheduled();
      const line = this.lastResult.resolveLine;
      const evs = line.map((midi, i) => ({
        type: 'note',
        midi,
        startOffset: i * 0.36,
        duration: i === line.length - 1 ? 0.95 : 0.32,
        velocity: i === line.length - 1 ? 88 : 80
      }));
      this.app.audio.playEvents(evs);
    }

    // ---- UI更新 ----
    updateStatusUI() {
      const s = this.app.data.settings;
      const q = this.currentQuestion;
      document.getElementById('session-count-label').textContent = `問題: ${this.sessionStats.total}`;
      document.getElementById('session-fast-label').textContent = `◎ ${this.sessionStats.fast}`;
      document.getElementById('session-slow-label').textContent = `△ ${this.sessionStats.slow}`;
      document.getElementById('session-wrong-label').textContent = `× ${this.sessionStats.wrong}`;

      const mainText = document.getElementById('question-main-text');
      const subText = document.getElementById('question-sub-text');
      if (!q) {
        mainText.textContent = '「出題 (Enter)」を押して開始';
        subText.textContent = 'キーや出題設定は上バーのクイック切替で変更できます';
      } else if (q.type === 'degree') {
        const rangeName = s.degreeRange === 'diatonic' ? 'ダイアトニック7音' : s.degreeRange === 'chromatic' ? '半音階12音' : 'カスタム';
        mainText.textContent = `度数判定（${rangeName}）`;
        subText.textContent = `鳴った音のルートからの役割を回答してください（再生: ${this.replayCount + 1}回）`;
      } else if (q.type === 'interval') {
        const dir = q.direction === 'harmonic' ? '同時発音(ハモリ)' : q.direction === 'asc' ? '上行' : '下行';
        mainText.textContent = `インターバル判定（${dir}）`;
        subText.textContent = `2音の音程幅を選択してください（再生: ${this.replayCount + 1}回）`;
      } else if (q.type === 'chord_single') {
        const taskLabel = q.subTask === 'notes' ? '構成音を鍵盤で全選択' : 'ローマ数字/コード名を判定';
        const bassLbl = q.bassMode === 'rootless' ? 'ベース抜き' : q.bassMode === 'emphasis' ? 'ベース強調' : '通常ベース';
        mainText.textContent = `単コード聴き取り（${taskLabel}）`;
        subText.textContent = `${bassLbl} / ${q.allowInv ? '転回あり' : '基本形'} / ${q.playStyle === 'block' ? 'ブロック' : q.playStyle === 'arpeggio' ? '分散' : '両方'}`;
      } else if (q.type === 'chord_progression') {
        mainText.textContent = `コード進行（${q.chordSeq.length}小節）`;
        subText.textContent = s.chordAnswerUI === 'keyboard' ? '鍵盤でルート音を順に押してください' : '各小節のローマ数字を順に入力してください';
      } else if (q.type === 'dictation') {
        const diffLbl = q.difficulty === 'stepwise' ? '順次中心' : q.difficulty === 'leaps' ? '跳躍あり' : '半音階・リズム付';
        mainText.textContent = `ミニ聴音（${q.events.length}音 / ${diffLbl}）`;
        subText.textContent = `鍵盤で再現してください（再生: ${this.replayCount + 1}回${s.dictGiveFirstNote ? ' / 最初の音: 基マーク' : ''}）`;
      }

      // フィードバックボックス
      const fb = document.getElementById('feedback-box');
      if (this.state === 'answered' && this.lastResult) {
        const gm = gradeMeta(this.lastResult.outcome);
        fb.className = `feedback-box ${gm.cls}`;
        document.getElementById('feedback-badge').textContent = `${gm.symbol} ${gm.label}`;
        document.getElementById('feedback-time').textContent = formatSec(this.lastResult.elapsedMs);
        document.getElementById('feedback-detail').textContent = this.lastResult.detailText;
      } else {
        fb.className = 'feedback-box hidden';
      }

      // ボタン表示切替
      const multiInput = q && (q.type === 'dictation' || q.type === 'chord_progression' || (q.type === 'chord_single' && q.subTask === 'notes') || (q.type === 'interval' && s.intervalAnswerUI === 'keyboard'));
      document.getElementById('btn-play-user').classList.toggle('hidden', !multiInput);
      document.getElementById('btn-undo').classList.toggle('hidden', !multiInput || this.state === 'answered');
      document.getElementById('btn-clear-input').classList.toggle('hidden', !multiInput || this.state === 'answered');

      document.getElementById('btn-compare').classList.toggle('hidden', !(this.state === 'answered' && this.lastResult?.compareData));
      document.getElementById('btn-resolve').classList.toggle('hidden', !(this.state === 'answered' && this.lastResult?.resolveLine));

      const submitBtn = document.getElementById('btn-submit');
      if (this.state === 'idle') submitBtn.innerHTML = '出題 <kbd>Enter</kbd>';
      else if (this.state === 'answered') submitBtn.innerHTML = '次の問題 <kbd>Enter</kbd>';
      else submitBtn.innerHTML = '確定 <kbd>Enter</kbd>';
    }

    renderAnswerArea() {
      const q = this.currentQuestion;
      const s = this.app.data.settings;
      const slotsBar = document.getElementById('input-slots-bar');
      const grid = document.getElementById('answer-buttons-grid');
      const hint = document.getElementById('answer-hint-note');

      slotsBar.classList.add('hidden');
      slotsBar.innerHTML = '';
      grid.innerHTML = '';
      hint.textContent = '';

      if (!q) {
        hint.textContent = '音を有効にしてモードを選ぶとすぐ問題が始まります。';
        return;
      }

      // 度数モード
      if (q.type === 'degree') {
        if (s.degreeAnswerUI === 'buttons') {
          let pool = CONFIG.DEGREES;
          if (s.degreeRange === 'diatonic') pool = CONFIG.DEGREES.filter(d => q.tonality === 'minor' ? d.minorDiatonic : d.majorDiatonic);
          else if (s.degreeRange === 'custom') pool = CONFIG.DEGREES.filter(d => s.degreeCustom.includes(d.semitone));
          pool.forEach(d => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ans-btn';
            btn.innerHTML = `<span>${escapeHtml(d.label)}</span><small>${escapeHtml(q.tonality === 'minor' ? d.minorSolfege : d.majorSolfege)}</small>`;
            if (this.state === 'answered') {
              if (d.semitone === q.degree.semitone) btn.classList.add('is-correct');
              btn.disabled = true;
            } else if (this.userInput[0] === d.semitone) {
              btn.classList.add('is-selected');
            }
            btn.addEventListener('click', () => this.handleAnswerButton(d.semitone));
            grid.appendChild(btn);
          });
          hint.textContent = 'ボタンまたは下の鍵盤どちらからでも回答できます。';
        } else {
          hint.textContent = s.instantJudgeSingle
            ? '下の鍵盤をタップすると即判定されます（右下の「単音: 即判定」で確定式へ切替可）。'
            : '下の鍵盤で音を選び「確定 (Enter)」を押してください。';
        }
        return;
      }

      // インターバル
      if (q.type === 'interval') {
        if (s.intervalAnswerUI === 'buttons') {
          let pool = CONFIG.INTERVALS.filter(iv => s.intervalIncludeCompound || !iv.compound);
          if (s.intervalRangeMode === 'custom') {
            const filtered = pool.filter(iv => s.intervalCustom.includes(iv.id));
            if (filtered.length > 0) pool = filtered;
          }
          pool.forEach(iv => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ans-btn';
            btn.innerHTML = `<span>${escapeHtml(iv.short)}</span><small>${escapeHtml(iv.name.replace(/ \(.*\)/, ''))}</small>`;
            if (this.state === 'answered') {
              if (iv.id === q.interval.id) btn.classList.add('is-correct');
              btn.disabled = true;
            } else if (this.userInput[0] === iv.id) {
              btn.classList.add('is-selected');
            }
            btn.addEventListener('click', () => this.handleAnswerButton(iv.id));
            grid.appendChild(btn);
          });
          hint.textContent = '各インターバルボタンをタップして判定します。';
        } else {
          slotsBar.classList.remove('hidden');
          const txt = this.userInput.length > 0
            ? this.userInput.map(m => THEORY.noteName(m, q.keyPc, q.tonality, true)).join(' / ')
            : (s.intervalShowRootHint ? 'もう1音を選択' : '2音を選択');
          slotsBar.innerHTML = `<span class="slot-chip is-active">${escapeHtml(txt)}</span>`;
          hint.textContent = s.intervalShowRootHint
            ? '「基」マークの基準音から目的の音程の鍵盤を押して「確定」してください。'
            : '鍵盤で2音を選んで「確定」してください。';
        }
        return;
      }

      // 単コード
      if (q.type === 'chord_single') {
        if (q.subTask === 'notes') {
          slotsBar.classList.remove('hidden');
          const names = this.userInput.map(m => THEORY.noteName(m, q.keyPc, q.tonality, false));
          slotsBar.innerHTML = names.length > 0
            ? names.map(n => `<span class="slot-chip is-filled">${escapeHtml(n)}</span>`).join('')
            : '<span class="slot-chip">構成音を鍵盤で選択</span>';
          hint.textContent = q.bassMode === 'rootless'
            ? '※ベース抜きモードです。ルート音を除いた構成音（オクターブ不問）を押して確定してください。'
            : '構成音を鍵盤でトグル選択し（オクターブ不問）、「確定」してください。';
        } else {
          q.buttonPool.forEach(c => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ans-btn';
            btn.innerHTML = `<span>${escapeHtml(THEORY.getChordDisplayRoman(c))}</span><small>${escapeHtml(THEORY.getChordRealName(c, q.keyPc, q.tonality))}</small>`;
            if (this.state === 'answered') {
              if (c.id === q.chord.id) btn.classList.add('is-correct');
              btn.disabled = true;
            } else if (this.userInput[0] === c.id) {
              btn.classList.add('is-selected');
            }
            btn.addEventListener('click', () => this.handleAnswerButton(c.id));
            grid.appendChild(btn);
          });
          hint.textContent = 'ローマ数字（度数表記）をタップして判定します。';
        }
        return;
      }

      // コード進行
      if (q.type === 'chord_progression') {
        slotsBar.classList.remove('hidden');
        q.chordSeq.forEach((actualCh, idx) => {
          const entry = this.userInput[idx];
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'slot-chip';
          let lbl = '?';
          if (entry) {
            if (entry.kind === 'id') {
              lbl = THEORY.getChordDisplayRoman(THEORY.getChordById(entry.id, q.tonality));
            } else {
              lbl = THEORY.noteName(q.keyPc + entry.pc, q.keyPc, q.tonality, false);
            }
            chip.classList.add('is-filled');
          }
          if (this.state === 'answered') {
            let ok = false;
            if (entry) {
              ok = entry.kind === 'rootPc'
                ? THEORY.mod12(entry.pc) === THEORY.mod12(actualCh.root)
                : entry.id === actualCh.id;
            }
            chip.classList.add(ok ? 'is-correct' : 'is-wrong');
            lbl = `${lbl}${ok ? '◎' : '→' + THEORY.getChordDisplayRoman(actualCh)}`;
          } else if (idx === this.activeSlotIdx) {
            chip.classList.add('is-active');
          }
          chip.innerHTML = `<span class="slot-idx">${idx + 1}.</span>${escapeHtml(lbl)}`;
          chip.addEventListener('click', () => {
            if (this.state === 'answered') return;
            this.activeSlotIdx = idx;
            this.renderAnswerArea();
          });
          slotsBar.appendChild(chip);
        });

        if (s.chordAnswerUI === 'roman') {
          q.buttonPool.forEach(c => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ans-btn';
            btn.innerHTML = `<span>${escapeHtml(THEORY.getChordDisplayRoman(c))}</span><small>${escapeHtml(THEORY.getChordRealName(c, q.keyPc, q.tonality))}</small>`;
            if (this.state === 'answered') btn.disabled = true;
            btn.addEventListener('click', () => this.handleAnswerButton(c.id));
            grid.appendChild(btn);
          });
          hint.textContent = 'スロットをクリックすると途中の小節を修正できます。';
        } else {
          hint.textContent = '下の鍵盤で各小節のルート音を順に押してから「確定」してください。';
        }
        return;
      }

      // ミニ聴音
      if (q.type === 'dictation') {
        slotsBar.classList.remove('hidden');
        q.events.forEach((ev, idx) => {
          const m = this.userInput[idx];
          const chip = document.createElement('span');
          chip.className = 'slot-chip';
          if (m !== undefined) {
            const name = THEORY.degreeSolfege(m, q.keyPc, q.tonality);
            chip.classList.add('is-filled');
            if (this.state === 'answered') {
              const ok = m === ev.midi;
              chip.classList.add(ok ? 'is-correct' : 'is-wrong');
              chip.innerHTML = `<span class="slot-idx">${idx + 1}.</span>${escapeHtml(name)}${ok ? '◎' : '×'}`;
            } else {
              chip.innerHTML = `<span class="slot-idx">${idx + 1}.</span>${escapeHtml(name)}`;
            }
          } else {
            chip.innerHTML = `<span class="slot-idx">${idx + 1}.</span>?`;
          }
          slotsBar.appendChild(chip);
        });
        hint.textContent = '「入力再生」で自分のフレーズを確認して、「確定」後は「比較再生 (R)」でA/B聴き比べができます。';
      }
    }
  }

  // ============================================================================
  // アプリ本体統合・サブ画面描画 (App)
  // ============================================================================
  class EarTrainerApp {
    constructor() {
      this.data = STORAGE.load();
      this.audio = new global.PianoAudioEngine();
      this.activeView = 'practice';
      this.drillCategory = 'degree';
      this.matrixCategory = 'degree';
      this.toastTimer = null;
      this.modalCallback = null;

      this.quiz = new QuizEngine(this);
      this.keyboard = new KeyboardUI(document.getElementById('keyboard-container'), this);

      this.applyTheme();
      this._initAudioBindings();
      this._bindGlobalEvents();
      this._checkPortraitLock();

      // ヘッダー・クイックバー・鍵盤初期描画
      this.syncHeaderControls();
      this.renderQuickBar();
      this.keyboard.render();
      this.quiz.renderAnswerArea();
      this.quiz.updateStatusUI();

      // iOS消音案内バナー
      if (isIOSDevice() && !this.data.settings.dismissedMuteHint) {
        document.getElementById('ios-mute-banner').classList.remove('hidden');
      }
    }

    saveData() {
      STORAGE.save(this.data);
    }

    applyTheme() {
      const theme = this.data.settings.theme === 'light' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', theme);
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) metaTheme.setAttribute('content', theme === 'light' ? '#f1f4f8' : '#0e1116');
    }

    _initAudioBindings() {
      const s = this.data.settings;
      this.audio.setMasterVolume(s.masterVolume);
      this.audio.setReverb(s.reverbEnabled, s.reverbMix);
      this.audio.setDrone(s.droneEnabled, s.droneVolume, THEORY.closestPitchClassMidi(s.fixedKeyPc, 42));

      this.audio.onStatusChange = (st) => {
        const badge = document.getElementById('audio-status-badge');
        const txt = document.getElementById('audio-mode-text');
        const pWrap = document.getElementById('audio-progress-wrap');
        const pBar = document.getElementById('audio-progress-bar');
        badge.classList.remove('is-sample', 'is-loading');

        if (st.mode === 'loading') {
          badge.classList.add('is-loading');
          txt.textContent = `読込中 ${Math.round(st.progress * 100)}%`;
          pWrap.classList.remove('hidden');
          pBar.style.width = `${Math.round(st.progress * 100)}%`;
        } else if (st.mode === 'sample') {
          badge.classList.add('is-sample');
          txt.textContent = `実録サンプル (${st.loadedCount})`;
          pWrap.classList.add('hidden');
        } else {
          txt.textContent = '内蔵合成（フォールバック）';
          pWrap.classList.add('hidden');
        }
      };
    }

    showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.remove('hidden');
      if (this.toastTimer) clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
    }

    openConfirmModal(title, message, onConfirm, confirmLabel = '実行する') {
      document.getElementById('modal-title').textContent = title;
      document.getElementById('modal-message').textContent = message;
      document.getElementById('modal-confirm').textContent = confirmLabel;
      document.getElementById('confirm-modal').classList.remove('hidden');
      this.modalCallback = onConfirm;
    }

    closeModal() {
      document.getElementById('confirm-modal').classList.add('hidden');
      this.modalCallback = null;
    }

    _checkPortraitLock() {
      const mq = window.matchMedia('(orientation: portrait) and (max-width: 1024px)');
      const update = () => {
        const lock = document.getElementById('portrait-lock');
        lock.setAttribute('aria-hidden', mq.matches ? 'false' : 'true');
        if (mq.matches) {
          this.audio.stopAllScheduled();
        }
      };
      update();
      if (mq.addEventListener) mq.addEventListener('change', update);
      else window.addEventListener('resize', update);
    }

    switchView(viewName) {
      this.activeView = viewName;
      if (viewName !== 'practice') {
        this.quiz.clearTimers();
        this.audio.stopAllScheduled();
      }
      document.querySelectorAll('.view-tab').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.view === viewName);
      });
      document.querySelectorAll('.view-panel').forEach(panel => {
        panel.classList.toggle('is-active', panel.id === `view-${viewName}`);
      });

      if (viewName === 'drill') this.renderDrillView();
      else if (viewName === 'analytics') this.renderAnalyticsView();
      else if (viewName === 'settings') this.renderSettingsView();
      else {
        this.renderQuickBar();
        this.keyboard.render();
        this.quiz.renderAnswerArea();
        this.quiz.updateStatusUI();
      }
    }

    updateModeTabs() {
      document.querySelectorAll('.mode-tab').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.mode === this.quiz.mode);
      });
    }

    updateHeaderBadges() {
      const s = this.data.settings;
      const keyInfo = THEORY.getKeyInfo(this.quiz.currentKeyPc);
      const tonText = s.tonality === 'minor' ? keyInfo.minorName : keyInfo.majorName;
      document.getElementById('key-badge').textContent = `Key: ${tonText}`;

      const droneBtn = document.getElementById('btn-drone-toggle');
      droneBtn.classList.toggle('is-on', !!s.droneEnabled);
      droneBtn.innerHTML = `ドローン: ${s.droneEnabled ? 'ON' : 'OFF'} <kbd>D</kbd>`;

      const autoBtn = document.getElementById('btn-auto-advance-toggle');
      autoBtn.classList.toggle('is-on', !!s.autoAdvance);
      autoBtn.textContent = `自動送り: ${s.autoAdvance ? 'ON' : 'OFF'}`;

      const instBtn = document.getElementById('btn-instant-judge');
      instBtn.classList.toggle('is-on', !!s.instantJudgeSingle);
      instBtn.textContent = `単音: ${s.instantJudgeSingle ? '即判定' : '確定式'}`;

      const spanBtn = document.getElementById('btn-oct-span');
      spanBtn.textContent = s.keyboardOctaves === 2.5 ? '2.5オクターブ' : '2オクターブ';

      document.querySelectorAll('.guide-btn').forEach(btn => {
        btn.classList.toggle('is-active', btn.dataset.guide === s.guideMode);
      });
    }

    syncHeaderControls() {
      const s = this.data.settings;
      document.getElementById('header-master-vol').value = String(s.masterVolume);
      this.updateHeaderBadges();
    }

    _bindGlobalEvents() {
      // 初回アンロックスタート
      document.getElementById('btn-start-app').addEventListener('click', async () => {
        try {
          await this.audio.unlock();
        } catch (e) {
          this.showToast(e.message || '音声初期化エラー');
        }
        document.getElementById('start-overlay').classList.add('hidden');
        this.data.meta.totalSessions = (this.data.meta.totalSessions || 0) + 1;
        this.saveData();
        this.quiz.nextQuestion();
      });

      // iOSバックグラウンド復帰時のAudioContext自動再開
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.audio.unlocked) {
          this.audio.ensureResumed();
        }
      });

      // 消音バナー閉じる
      document.getElementById('btn-dismiss-mute').addEventListener('click', () => {
        this.data.settings.dismissedMuteHint = true;
        this.saveData();
        document.getElementById('ios-mute-banner').classList.add('hidden');
      });

      // モードタブ
      document.querySelectorAll('.mode-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          if (this.activeView !== 'practice') this.switchView('practice');
          this.quiz.setMode(btn.dataset.mode);
        });
      });

      // 画面タブ
      document.querySelectorAll('.view-tab').forEach(btn => {
        btn.addEventListener('click', () => this.switchView(btn.dataset.view));
      });

      // 明暗切替
      document.getElementById('btn-theme-toggle').addEventListener('click', () => {
        this.data.settings.theme = this.data.settings.theme === 'dark' ? 'light' : 'dark';
        this.applyTheme();
        this.saveData();
      });

      // ヘッダー音量
      document.getElementById('header-master-vol').addEventListener('input', (e) => {
        const v = Number(e.target.value);
        this.data.settings.masterVolume = v;
        this.audio.setMasterVolume(v);
        this.saveData();
      });

      // アクションボタン
      document.getElementById('btn-replay').addEventListener('click', () => this.quiz.replayQuestion());
      document.getElementById('btn-cadence').addEventListener('click', () => this.quiz.playCadenceOnly());
      document.getElementById('btn-drone-toggle').addEventListener('click', () => this.toggleDrone());
      document.getElementById('btn-play-user').addEventListener('click', () => this.quiz.playUserInput());
      document.getElementById('btn-undo').addEventListener('click', () => this.quiz.undoInput());
      document.getElementById('btn-clear-input').addEventListener('click', () => this.quiz.clearInput());
      document.getElementById('btn-compare').addEventListener('click', () => this.quiz.playCompare());
      document.getElementById('btn-resolve').addEventListener('click', () => this.quiz.playResolve());
      document.getElementById('btn-submit').addEventListener('click', () => this.quiz.submitOrNext());
      document.getElementById('btn-auto-advance-toggle').addEventListener('click', () => {
        this.data.settings.autoAdvance = !this.data.settings.autoAdvance;
        this.saveData();
        this.updateHeaderBadges();
      });

      // 鍵盤ツールバー
      document.getElementById('btn-oct-down').addEventListener('click', () => {
        this.data.settings.keyboardStartMidi = Math.max(24, this.data.settings.keyboardStartMidi - 12);
        this.saveData();
        this.keyboard.render();
      });
      document.getElementById('btn-oct-up').addEventListener('click', () => {
        this.data.settings.keyboardStartMidi = Math.min(72, this.data.settings.keyboardStartMidi + 12);
        this.saveData();
        this.keyboard.render();
      });
      document.getElementById('btn-oct-span').addEventListener('click', () => {
        this.data.settings.keyboardOctaves = this.data.settings.keyboardOctaves === 2 ? 2.5 : 2;
        this.saveData();
        this.updateHeaderBadges();
        this.keyboard.render();
      });
      document.querySelectorAll('.guide-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          this.data.settings.guideMode = btn.dataset.guide;
          this.saveData();
          this.updateHeaderBadges();
          this.keyboard.render();
        });
      });
      document.getElementById('btn-instant-judge').addEventListener('click', () => {
        this.data.settings.instantJudgeSingle = !this.data.settings.instantJudgeSingle;
        this.saveData();
        this.updateHeaderBadges();
        this.quiz.renderAnswerArea();
      });

      // ドリルタブ・ボタン
      document.querySelectorAll('.drill-cat-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          this.drillCategory = btn.dataset.drillCat;
          document.querySelectorAll('.drill-cat-tab').forEach(b => b.classList.toggle('is-active', b === btn));
          this.renderDrillView();
        });
      });
      document.getElementById('btn-drill-select-weak').addEventListener('click', () => this.autoSelectWeakDrill());
      document.getElementById('btn-drill-select-all').addEventListener('click', () => this.bulkSetDrill(true));
      document.getElementById('btn-drill-clear').addEventListener('click', () => this.bulkSetDrill(false));
      document.getElementById('btn-drill-apply-start').addEventListener('click', () => this.applyDrillAndStart());
      document.getElementById('btn-drill-save-preset').addEventListener('click', () => this.saveDrillPreset());

      // 分析タブ・バックアップボタン
      document.querySelectorAll('.matrix-tab').forEach(btn => {
        btn.addEventListener('click', () => {
          this.matrixCategory = btn.dataset.matrixCat;
          document.querySelectorAll('.matrix-tab').forEach(b => b.classList.toggle('is-active', b === btn));
          this.renderConfusionMatrix();
        });
      });
      document.getElementById('btn-export-json').addEventListener('click', () => {
        STORAGE.exportJSON(this.data);
        this.showToast('JSONバックアップをダウンロードしました。');
      });
      document.getElementById('input-import-json').addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const check = STORAGE.validateImportJSON(String(reader.result || ''));
          if (!check.ok) {
            this.showToast(check.error);
            return;
          }
          this.openConfirmModal(
            'バックアップのインポート',
            '現在の学習データと設定を、選択したJSONファイルの内容で置き換えますか？',
            () => {
              this.data = check.data;
              this.saveData();
              this.applyTheme();
              this._initAudioBindings();
              this.syncHeaderControls();
              this.renderAnalyticsView();
              this.showToast('バックアップをインポートしました。');
            },
            '上書きインポート'
          );
        };
        reader.readAsText(file);
        e.target.value = '';
      });
      document.getElementById('btn-reset-data').addEventListener('click', () => {
        this.openConfirmModal(
          '学習履歴のリセット',
          'すべての回答統計・混同マトリクス・履歴ログを消去します。この操作は取り消せません。',
          () => {
            const keepSettings = this.data.settings;
            const keepPresets = this.data.drillPresets;
            this.data = STORAGE.createEmptyData();
            this.data.settings = keepSettings;
            this.data.drillPresets = keepPresets;
            this.saveData();
            this.quiz.sessionStats = { total: 0, fast: 0, slow: 0, wrong: 0 };
            this.renderAnalyticsView();
            this.showToast('学習履歴をリセットしました。');
          },
          'リセットする'
        );
      });

      // モーダル
      document.getElementById('modal-cancel').addEventListener('click', () => this.closeModal());
      document.getElementById('modal-confirm').addEventListener('click', () => {
        const cb = this.modalCallback;
        this.closeModal();
        if (cb) cb();
      });

      // PCキーボードショートカット
      window.addEventListener('keydown', (e) => {
        if (e.repeat) return;
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
        if (!document.getElementById('start-overlay').classList.contains('hidden')) return;
        if (!document.getElementById('confirm-modal').classList.contains('hidden')) return;
        if (this.activeView !== 'practice') return;

        if (e.code === 'Space') {
          e.preventDefault();
          this.quiz.replayQuestion();
        } else if (e.code === 'Enter') {
          e.preventDefault();
          this.quiz.submitOrNext();
        } else if (e.code === 'KeyC') {
          e.preventDefault();
          this.quiz.playCadenceOnly();
        } else if (e.code === 'KeyR') {
          e.preventDefault();
          this.quiz.playCompare();
        } else if (e.code === 'KeyN') {
          e.preventDefault();
          this.quiz.playResolve();
        } else if (e.code === 'KeyD' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          this.toggleDrone();
        } else if (e.code === 'Backspace') {
          e.preventDefault();
          this.quiz.undoInput();
        } else if (CONFIG.PC_KEY_MAP[e.code] !== undefined) {
          e.preventDefault();
          this.keyboard.pressPCKey(e.code, CONFIG.PC_KEY_MAP[e.code]);
        }
      });

      window.addEventListener('keyup', (e) => {
        if (CONFIG.PC_KEY_MAP[e.code] !== undefined) {
          this.keyboard.releasePCKey(e.code);
        }
      });
    }

    toggleDrone() {
      const s = this.data.settings;
      s.droneEnabled = !s.droneEnabled;
      this.audio.setDrone(s.droneEnabled, s.droneVolume, THEORY.closestPitchClassMidi(this.quiz.currentKeyPc, 42));
      this.saveData();
      this.updateHeaderBadges();
    }

    // ---- クイック設定バー（モード別に頻出スイッチを1行配置） ----
    renderQuickBar() {
      const bar = document.getElementById('quick-bar');
      bar.innerHTML = '';
      const s = this.data.settings;

      const addSelect = (label, options, value, onChange) => {
        const chip = document.createElement('div');
        chip.className = 'quick-chip';
        const lbl = document.createElement('label');
        lbl.textContent = label;
        const sel = document.createElement('select');
        options.forEach(opt => {
          const o = document.createElement('option');
          o.value = String(opt.value);
          o.textContent = opt.label;
          if (String(opt.value) === String(value)) o.selected = true;
          sel.appendChild(o);
        });
        sel.addEventListener('change', () => onChange(sel.value));
        chip.appendChild(lbl);
        chip.appendChild(sel);
        bar.appendChild(chip);
      };

      // 共通
      addSelect('調', [{ value: 'major', label: '長調' }, { value: 'minor', label: '短調' }], s.tonality, v => {
        s.tonality = v;
        if (s.progSelectedPresetId !== 'all') {
          const p = CONFIG.PROGRESSION_PRESETS.find(x => x.id === s.progSelectedPresetId);
          if (p && p.tonality !== v) s.progSelectedPresetId = 'all';
        }
        this.saveData(); this.quiz.nextQuestion();
      });
      addSelect('キー', [
        { value: 'random', label: '毎問ランダム' },
        ...CONFIG.KEYS.map(k => ({ value: `fixed_${k.pc}`, label: `固定: ${k.label}` }))
      ], s.keyMode === 'random' ? 'random' : `fixed_${s.fixedKeyPc}`, v => {
        if (v === 'random') s.keyMode = 'random';
        else { s.keyMode = 'fixed'; s.fixedKeyPc = Number(v.replace('fixed_', '')); }
        this.saveData(); this.quiz.nextQuestion();
      });
      addSelect('カデンツ', [
        { value: 'off', label: 'OFF' },
        { value: 'I-V7-I', label: 'I-V7-I' },
        { value: 'I-IV-V-I', label: 'I-IV-V-I' }
      ], s.cadenceType, v => { s.cadenceType = v; this.saveData(); });
      addSelect('出題', [
        { value: 'weakness', label: '弱点優先' },
        { value: 'random', label: 'ランダム' },
        { value: 'review', label: '復習のみ' }
      ], s.schedulingMode, v => { s.schedulingMode = v; this.saveData(); });

      // モード別
      if (this.quiz.mode === 'degree') {
        addSelect('範囲', [
          { value: 'diatonic', label: 'ダイアトニック' },
          { value: 'chromatic', label: '半音階12音' },
          { value: 'custom', label: 'カスタム' }
        ], s.degreeRange, v => { s.degreeRange = v; this.saveData(); this.quiz.nextQuestion(); });
        addSelect('回答UI', [
          { value: 'keyboard', label: '鍵盤' },
          { value: 'buttons', label: '度数ボタン' }
        ], s.degreeAnswerUI, v => { s.degreeAnswerUI = v; this.saveData(); this.quiz.renderAnswerArea(); });
      } else if (this.quiz.mode === 'interval') {
        addSelect('方向', [
          { value: 'harmonic', label: '同時(ハモリ)' },
          { value: 'asc', label: '上行' },
          { value: 'desc', label: '下行' },
          { value: 'mixed', label: '混合' }
        ], s.intervalDirection, v => { s.intervalDirection = v; this.saveData(); this.quiz.nextQuestion(); });
        addSelect('基準音', [
          { value: 'fixed', label: 'トニック固定' },
          { value: 'random', label: 'ランダム' }
        ], s.intervalRootMode, v => { s.intervalRootMode = v; this.saveData(); this.quiz.nextQuestion(); });
        addSelect('回答UI', [
          { value: 'buttons', label: '音程ボタン' },
          { value: 'keyboard', label: '鍵盤' }
        ], s.intervalAnswerUI, v => { s.intervalAnswerUI = v; this.saveData(); this.quiz._applyInitialHints(); this.quiz.renderAnswerArea(); });
      } else if (this.quiz.mode === 'chord') {
        addSelect('形式', [
          { value: 'single', label: '単コード' },
          { value: 'progression', label: 'コード進行' }
        ], s.chordSubMode, v => { s.chordSubMode = v; this.saveData(); this.renderQuickBar(); this.quiz.nextQuestion(); });
        if (s.chordSubMode === 'single') {
          addSelect('判定', [
            { value: 'symbol', label: 'ローマ数字' },
            { value: 'notes', label: '構成音(鍵盤)' }
          ], s.chordSingleTask, v => { s.chordSingleTask = v; this.saveData(); this.quiz.nextQuestion(); });
        } else {
          addSelect('小節', [
            { value: 2, label: '2小節' },
            { value: 4, label: '4小節' },
            { value: 8, label: '8小節' }
          ], s.progLength, v => { s.progLength = Number(v); this.saveData(); this.quiz.nextQuestion(); });
          addSelect('ソース', [
            { value: 'mixed', label: '混合' },
            { value: 'preset', label: '定番プリセット' },
            { value: 'random', label: 'ランダム生成' }
          ], s.progSource, v => { s.progSource = v; this.saveData(); this.quiz.nextQuestion(); });
          addSelect('回答UI', [
            { value: 'roman', label: 'ローマ数字' },
            { value: 'keyboard', label: '鍵盤ルート' }
          ], s.chordAnswerUI, v => { s.chordAnswerUI = v; this.saveData(); this.quiz.nextQuestion(); });
        }
        addSelect('ベース', [
          { value: 'normal', label: '通常' },
          { value: 'emphasis', label: '強調' },
          { value: 'rootless', label: 'ベース抜き' }
        ], s.chordBassMode, v => { s.chordBassMode = v; this.saveData(); this.quiz.nextQuestion(); });
        addSelect('転回形', [
          { value: 'false', label: '基本形のみ' },
          { value: 'true', label: '転回あり' }
        ], String(s.chordAllowInversions), v => { s.chordAllowInversions = v === 'true'; this.saveData(); this.quiz.nextQuestion(); });
        addSelect('弾き方', [
          { value: 'block', label: 'ブロック' },
          { value: 'arpeggio', label: '分散' },
          { value: 'both', label: '両方' }
        ], s.chordPlayStyle, v => { s.chordPlayStyle = v; this.saveData(); this.quiz.nextQuestion(); });
      } else if (this.quiz.mode === 'dictation') {
        addSelect('音数', [2,3,4,5,6,7,8].map(n => ({ value: n, label: `${n}音` })), s.dictLength, v => {
          s.dictLength = Number(v); this.saveData(); this.quiz.nextQuestion();
        });
        addSelect('難易度', [
          { value: 'stepwise', label: '順次中心' },
          { value: 'leaps', label: '跳躍あり' },
          { value: 'chromatic', label: '半音階・リズム' }
        ], s.dictDifficulty, v => { s.dictDifficulty = v; this.saveData(); this.quiz.nextQuestion(); });
        addSelect('初音ヒント', [
          { value: 'true', label: 'ON' },
          { value: 'false', label: 'OFF' }
        ], String(s.dictGiveFirstNote), v => { s.dictGiveFirstNote = v === 'true'; this.saveData(); this.quiz._applyInitialHints(); });
      }
    }

    // ---- カスタムドリル画面 ----
    _getDrillCatalog() {
      const s = this.data.settings;
      if (this.drillCategory === 'degree') {
        return {
          items: CONFIG.DEGREES.map(d => ({
            id: d.semitone,
            title: `${d.label} (${s.tonality === 'minor' ? d.minorSolfege : d.majorSolfege})`,
            sub: d.name,
            statKey: `degree:${s.tonality}:${d.semitone}`
          })),
          selected: s.degreeCustom
        };
      }
      if (this.drillCategory === 'interval') {
        return {
          items: CONFIG.INTERVALS.filter(iv => s.intervalIncludeCompound || !iv.compound).map(iv => ({
            id: iv.id,
            title: `${iv.short} ${iv.name}`,
            sub: `${iv.semitones}半音`,
            statKey: `interval:${iv.id}`
          })),
          selected: s.intervalCustom
        };
      }
      return {
        items: THEORY.getAllChords(s.tonality).map(c => ({
          id: c.id,
          title: THEORY.getChordDisplayRoman(c),
          sub: `Lv${c.level} ${c.label}`,
          statKey: `chord:${s.tonality}:${c.id}`
        })),
        selected: s.chordCustomIds
      };
    }

    renderDrillView() {
      const grid = document.getElementById('drill-items-grid');
      grid.innerHTML = '';
      const cat = this._getDrillCatalog();
      const selectedSet = new Set(cat.selected);
      const thr = this.data.settings.fastThresholdMs;

      cat.items.forEach(item => {
        const st = this.data.stats[item.statKey];
        const card = document.createElement('label');
        card.className = `drill-item-card${selectedSet.has(item.id) ? ' is-checked' : ''}`;
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = selectedSet.has(item.id);
        cb.addEventListener('change', () => {
          this._toggleDrillItem(item.id, cb.checked);
          card.classList.toggle('is-checked', cb.checked);
        });

        let statLine = '未回答';
        if (st && st.attempts > 0) {
          const acc = Math.round((st.correct / st.attempts) * 100);
          statLine = `正答${acc}% ◎${st.fastCorrect}/△${st.slowCorrect}/×${st.attempts - st.correct}`;
          if (st.avgResponseMs > thr) statLine += ' [遅]';
        }
        const wrap = document.createElement('div');
        wrap.innerHTML = `<div><strong>${escapeHtml(item.title)}</strong></div><div class="drill-item-meta">${escapeHtml(item.sub)}</div><div class="drill-item-meta">${escapeHtml(statLine)}</div>`;
        card.appendChild(cb);
        card.appendChild(wrap);
        grid.appendChild(card);
      });

      this.renderDrillPresets();
    }

    _toggleDrillItem(id, checked) {
      const s = this.data.settings;
      const arr = this.drillCategory === 'degree' ? s.degreeCustom
        : this.drillCategory === 'interval' ? s.intervalCustom
        : s.chordCustomIds;
      const idx = arr.indexOf(id);
      if (checked && idx === -1) arr.push(id);
      if (!checked && idx !== -1) arr.splice(idx, 1);
      this.saveData();
    }

    bulkSetDrill(selectAll) {
      const cat = this._getDrillCatalog();
      const s = this.data.settings;
      const vals = selectAll ? cat.items.map(i => i.id) : [];
      if (this.drillCategory === 'degree') s.degreeCustom = vals;
      else if (this.drillCategory === 'interval') s.intervalCustom = vals;
      else s.chordCustomIds = vals;
      this.saveData();
      this.renderDrillView();
    }

    autoSelectWeakDrill() {
      const cat = this._getDrillCatalog();
      const thr = this.data.settings.fastThresholdMs;
      const weakIds = cat.items.filter(item => {
        const st = this.data.stats[item.statKey];
        if (!st || st.attempts === 0) return false;
        return SCHEDULER.isReviewCandidate(st, thr);
      }).map(i => i.id);

      if (weakIds.length === 0) {
        this.showToast('復習が必要な苦手項目がまだ見つかりませんでした。');
        return;
      }
      const s = this.data.settings;
      if (this.drillCategory === 'degree') s.degreeCustom = weakIds;
      else if (this.drillCategory === 'interval') s.intervalCustom = weakIds;
      else s.chordCustomIds = weakIds;
      this.saveData();
      this.renderDrillView();
      this.showToast(`苦手項目 ${weakIds.length} 件を選択しました。`);
    }

    applyDrillAndStart() {
      const s = this.data.settings;
      if (this.drillCategory === 'degree') {
        if (s.degreeCustom.length === 0) return this.showToast('1つ以上チェックしてください。');
        s.degreeRange = 'custom';
        this.saveData();
        this.switchView('practice');
        this.quiz.setMode('degree');
      } else if (this.drillCategory === 'interval') {
        if (s.intervalCustom.length === 0) return this.showToast('1つ以上チェックしてください。');
        s.intervalRangeMode = 'custom';
        this.saveData();
        this.switchView('practice');
        this.quiz.setMode('interval');
      } else {
        if (s.chordCustomIds.length === 0) return this.showToast('1つ以上チェックしてください。');
        s.chordUseCustom = true;
        s.chordSubMode = 'single';
        this.saveData();
        this.switchView('practice');
        this.quiz.setMode('chord');
      }
    }

    saveDrillPreset() {
      const input = document.getElementById('drill-preset-name');
      const name = input.value.trim();
      if (!name) return this.showToast('プリセット名を入力してください。');
      const cat = this._getDrillCatalog();
      if (cat.selected.length === 0) return this.showToast('1つ以上チェックしてから保存してください。');
      this.data.drillPresets.push({
        id: `p_${Date.now()}`,
        name,
        mode: this.drillCategory,
        items: cat.selected.slice()
      });
      input.value = '';
      this.saveData();
      this.renderDrillPresets();
      this.showToast('プリセットを保存しました。');
    }

    renderDrillPresets() {
      const wrap = document.getElementById('drill-presets-list');
      wrap.innerHTML = '';
      const filtered = this.data.drillPresets.filter(p => p.mode === this.drillCategory);
      if (filtered.length === 0) {
        wrap.innerHTML = '<span class="panel-desc-sm">保存済みプリセットはありません。</span>';
        return;
      }
      filtered.forEach(p => {
        const chip = document.createElement('div');
        chip.className = 'preset-chip';
        const loadBtn = document.createElement('button');
        loadBtn.type = 'button';
        loadBtn.className = 'btn btn-ghost btn-xs';
        loadBtn.textContent = `${p.name} (${p.items.length})`;
        loadBtn.addEventListener('click', () => {
          const s = this.data.settings;
          if (p.mode === 'degree') s.degreeCustom = p.items.slice();
          else if (p.mode === 'interval') s.intervalCustom = p.items.slice();
          else s.chordCustomIds = p.items.slice();
          this.saveData();
          this.renderDrillView();
          this.showToast(`「${p.name}」を読み込みました。`);
        });
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-icon-close';
        delBtn.textContent = '×';
        delBtn.setAttribute('aria-label', `${p.name}を削除`);
        delBtn.addEventListener('click', () => {
          this.openConfirmModal('プリセット削除', `「${p.name}」を削除しますか？`, () => {
            this.data.drillPresets = this.data.drillPresets.filter(x => x.id !== p.id);
            this.saveData();
            this.renderDrillPresets();
          }, '削除');
        });
        chip.appendChild(loadBtn);
        chip.appendChild(delBtn);
        wrap.appendChild(chip);
      });
    }

    // ---- 分析画面 ----
    renderAnalyticsView() {
      const sum = SCHEDULER.getSummary(this.data);
      const sg = document.getElementById('analytics-summary-grid');
      sg.innerHTML = `
        <div class="summary-card"><div class="summary-label">総回答数</div><div class="summary-value">${sum.attempts}</div></div>
        <div class="summary-card"><div class="summary-label">正答率</div><div class="summary-value">${sum.accuracy}%</div></div>
        <div class="summary-card is-fast"><div class="summary-label">◎ 即答正解</div><div class="summary-value">${sum.fast}</div></div>
        <div class="summary-card is-slow"><div class="summary-label">△ 遅い正解</div><div class="summary-value">${sum.slow}</div></div>
        <div class="summary-card is-wrong"><div class="summary-label">× 不正解</div><div class="summary-value">${sum.wrong}</div></div>
        <div class="summary-card"><div class="summary-label">平均回答時間</div><div class="summary-value">${formatSec(sum.avgMs)}</div></div>
      `;

      this.renderConfusionMatrix();

      // 弱点ランキング
      const weakWrap = document.getElementById('weakness-ranking-wrap');
      const ranking = SCHEDULER.getWeaknessRanking(this.data, null, 15);
      if (ranking.length === 0) {
        weakWrap.innerHTML = '<p class="panel-desc-sm">まだ回答データがありません。</p>';
      } else {
        weakWrap.innerHTML = `
          <table class="data-table">
            <thead><tr><th>項目</th><th>種別</th><th>正答率</th><th>平均時間</th><th>◎ / △ / ×</th></tr></thead>
            <tbody>
              ${ranking.map(r => `
                <tr>
                  <td><strong>${escapeHtml(r.label)}</strong></td>
                  <td>${escapeHtml(categoryLabel(r.category))}</td>
                  <td>${r.accuracy}% (${r.correct}/${r.attempts})</td>
                  <td>${formatSec(r.avgResponseMs)}</td>
                  <td>◎${r.fastCorrect} / △${r.slowCorrect} / ×${r.attempts - r.correct}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `;
      }

      // 直近履歴
      const histWrap = document.getElementById('recent-history-wrap');
      const hist = this.data.history.slice(0, 25);
      if (hist.length === 0) {
        histWrap.innerHTML = '<p class="panel-desc-sm">履歴はまだありません。</p>';
      } else {
        histWrap.innerHTML = `
          <table class="data-table">
            <thead><tr><th>判定</th><th>種別</th><th>正解</th><th>回答</th><th>時間</th></tr></thead>
            <tbody>
              ${hist.map(h => {
                const gm = gradeMeta(h.outcome);
                return `
                  <tr>
                    <td><span class="badge-inline ${gm.cls}">${gm.symbol} ${gm.label.slice(0,2)}</span></td>
                    <td>${escapeHtml(categoryLabel(h.category))}</td>
                    <td>${escapeHtml(h.actual)}</td>
                    <td>${escapeHtml(h.answered)}</td>
                    <td>${formatSec(h.responseMs)}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        `;
      }
    }

    renderConfusionMatrix() {
      const wrap = document.getElementById('confusion-matrix-wrap');
      const mat = SCHEDULER.getConfusionMatrix(this.data, this.matrixCategory);
      if (mat.rows.length === 0) {
        wrap.innerHTML = '<p class="panel-desc-sm">このカテゴリの混同データはまだありません。問題を解くと自動で集計されます。</p>';
        return;
      }

      const isLight = this.data.settings.theme === 'light';
      const headCols = mat.labels.map(l => `<th>${escapeHtml(l)}</th>`).join('');
      const bodyRows = mat.rows.map(row => {
        const tds = row.cells.map(cell => {
          if (cell.count === 0) return '<td>·</td>';
          const alpha = (0.14 + (cell.pct / 100) * 0.60).toFixed(2);
          const bg = cell.isDiag
            ? `rgba(${isLight ? '27, 127, 82' : '67, 181, 129'}, ${alpha})`
            : `rgba(${isLight ? '184, 45, 56' : '224, 92, 100'}, ${alpha})`;
          const cls = cell.isDiag ? 'is-diag' : 'is-err';
          const sym = cell.isDiag ? '◎' : '×';
          return `<td class="${cls}" style="background:${bg}" title="正解:${escapeHtml(cell.actual)} / 回答:${escapeHtml(cell.answered)} = ${cell.count}回 (${cell.pct}%)">${sym}${cell.count}<span class="matrix-cell-sub">${cell.pct}%</span></td>`;
        }).join('');
        return `<tr><th>${escapeHtml(row.actual)}</th>${tds}<th>${row.total}</th></tr>`;
      }).join('');

      wrap.innerHTML = `
        <table class="matrix-table">
          <thead><tr><th>正解＼回答</th>${headCols}<th>計</th></tr></thead>
          <tbody>${bodyRows}</tbody>
        </table>
      `;
    }

    // ---- 設定画面 ----
    renderSettingsView() {
      const container = document.getElementById('settings-grid');
      const s = this.data.settings;
      container.innerHTML = '';

      const makeCard = (title) => {
        const sec = document.createElement('div');
        sec.className = 'card-section';
        const h = document.createElement('h3');
        h.textContent = title;
        sec.appendChild(h);
        container.appendChild(sec);
        return sec;
      };

      const addSelectRow = (card, label, options, val, onChange) => {
        const row = document.createElement('div');
        row.className = 'setting-row';
        row.innerHTML = `<label>${escapeHtml(label)}</label>`;
        const sel = document.createElement('select');
        options.forEach(o => {
          const opt = document.createElement('option');
          opt.value = String(o.value);
          opt.textContent = o.label;
          if (String(o.value) === String(val)) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.addEventListener('change', () => { onChange(sel.value); this.saveData(); this.updateHeaderBadges(); });
        row.appendChild(sel);
        card.appendChild(row);
      };

      const addToggleRow = (card, label, checked, onChange) => {
        const row = document.createElement('div');
        row.className = 'setting-row';
        row.innerHTML = `<label>${escapeHtml(label)}</label>`;
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = !!checked;
        cb.addEventListener('change', () => { onChange(cb.checked); this.saveData(); this.updateHeaderBadges(); });
        row.appendChild(cb);
        card.appendChild(row);
      };

      const addRangeRow = (card, label, min, max, step, val, fmt, onChange) => {
        const row = document.createElement('div');
        row.className = 'setting-row';
        row.innerHTML = `<label>${escapeHtml(label)}</label>`;
        const wrap = document.createElement('div');
        wrap.className = 'setting-control-inline';
        const rng = document.createElement('input');
        rng.type = 'range';
        rng.min = String(min); rng.max = String(max); rng.step = String(step); rng.value = String(val);
        const mono = document.createElement('span');
        mono.className = 'setting-val-mono';
        mono.textContent = fmt(val);
        rng.addEventListener('input', () => {
          const num = Number(rng.value);
          mono.textContent = fmt(num);
          onChange(num);
          this.saveData();
        });
        wrap.appendChild(rng);
        wrap.appendChild(mono);
        row.appendChild(wrap);
        card.appendChild(row);
      };

      // 1. 音源・音響
      const cAudio = makeCard('音源エンジン・音響設定');
      addRangeRow(cAudio, 'マスター音量', 0, 1, 0.02, s.masterVolume, v => `${Math.round(v * 100)}%`, v => {
        s.masterVolume = v;
        this.audio.setMasterVolume(v);
        document.getElementById('header-master-vol').value = String(v);
      });
      addToggleRow(cAudio, 'ホール系リバーブ ON/OFF', s.reverbEnabled, v => {
        s.reverbEnabled = v; this.audio.setReverb(v, s.reverbMix);
      });
      addRangeRow(cAudio, 'リバーブ量', 0, 0.7, 0.02, s.reverbMix, v => `${Math.round(v * 100)}%`, v => {
        s.reverbMix = v; this.audio.setReverb(s.reverbEnabled, v);
      });
      addToggleRow(cAudio, 'ドローン（基準音キープ）', s.droneEnabled, v => {
        s.droneEnabled = v; this.audio.setDrone(v, s.droneVolume, THEORY.closestPitchClassMidi(this.quiz.currentKeyPc, 42));
      });
      addRangeRow(cAudio, 'ドローン音量', 0.02, 0.45, 0.01, s.droneVolume, v => `${Math.round(v * 100)}%`, v => {
        s.droneVolume = v; this.audio.setDrone(s.droneEnabled, v, THEORY.closestPitchClassMidi(this.quiz.currentKeyPc, 42));
      });
      const reloadRow = document.createElement('div');
      reloadRow.className = 'setting-row';
      reloadRow.innerHTML = `<label>実録サンプル再検出 (assets/piano/)</label>`;
      const reloadBtn = document.createElement('button');
      reloadBtn.type = 'button';
      reloadBtn.className = 'btn btn-secondary btn-xs';
      reloadBtn.textContent = '再読込';
      reloadBtn.addEventListener('click', async () => {
        const ok = await this.audio.loadSamples(true);
        this.showToast(ok ? '実録サンプルを読み込みました。' : '実録サンプル未配置のため内蔵合成を継続します。');
      });
      reloadRow.appendChild(reloadBtn);
      cAudio.appendChild(reloadRow);

      // 2. 判定・自動送り・出題共通
      const cQuiz = makeCard('共通出題・判定・スマート送り');
      addSelectRow(cQuiz, '出題スケジューリング', [
        { value: 'weakness', label: '弱点優先' },
        { value: 'random', label: 'ランダム' },
        { value: 'review', label: '復習のみ' }
      ], s.schedulingMode, v => s.schedulingMode = v);
      addSelectRow(cQuiz, 'カデンツ再生タイミング', [
        { value: 'onKeyChange', label: 'キー変更時のみ' },
        { value: 'every', label: '毎問再生' }
      ], s.cadenceTiming, v => s.cadenceTiming = v);
      addSelectRow(cQuiz, '問題間の耳リセット', [
        { value: 'off', label: 'OFF' },
        { value: 'silence', label: '短い無音 (0.4s)' },
        { value: 'soft', label: '軽いリセット音' }
      ], s.earResetMode, v => s.earResetMode = v);
      addRangeRow(cQuiz, '◎ 即答しきい値', 500, 5000, 100, s.fastThresholdMs, v => `${(v / 1000).toFixed(1)}s`, v => s.fastThresholdMs = v);
      addSelectRow(cQuiz, '回答タイム計測開始', [
        { value: 'end', label: '問題再生終了時点' },
        { value: 'start', label: '問題再生開始時点' }
      ], s.timerStart, v => s.timerStart = v);
      addToggleRow(cQuiz, '正解時の自動送り（スマートモード）', s.autoAdvance, v => s.autoAdvance = v);
      addRangeRow(cQuiz, '自動送り待ち時間', 200, 2000, 100, s.autoAdvanceDelayMs, v => `${(v / 1000).toFixed(1)}s`, v => s.autoAdvanceDelayMs = v);
      addToggleRow(cQuiz, '誤答時だけ自動送りを止める', s.stopOnWrong, v => s.stopOnWrong = v);
      addToggleRow(cQuiz, '誤答時に自動比較再生する', s.autoCompareOnWrong, v => s.autoCompareOnWrong = v);

      // 3. コード難易度・応用・進行プリセット
      const cChord = makeCard('コード & コード進行 詳細');
      const lvRow = document.createElement('div');
      lvRow.className = 'setting-row';
      lvRow.innerHTML = '<label>難易度段階（複数選択可）</label>';
      const lvBox = document.createElement('div');
      lvBox.className = 'checkbox-group';
      [
        { lv: 1, lbl: '1:三和音' },
        { lv: 2, lbl: '2:7th' },
        { lv: 3, lbl: '3:応用' }
      ].forEach(item => {
        const pill = document.createElement('label');
        pill.className = 'checkbox-pill';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = s.chordLevels.includes(item.lv);
        cb.addEventListener('change', () => {
          const set = new Set(s.chordLevels);
          if (cb.checked) set.add(item.lv);
          else if (set.size > 1) set.delete(item.lv);
          else cb.checked = true;
          s.chordLevels = Array.from(set).sort();
          s.chordUseCustom = false;
          this.saveData();
        });
        pill.appendChild(cb);
        pill.append(item.lbl);
        lvBox.appendChild(pill);
      });
      lvRow.appendChild(lvBox);
      cChord.appendChild(lvRow);

      const grpRow = document.createElement('div');
      grpRow.className = 'setting-row';
      grpRow.innerHTML = '<label>応用カテゴリ (Lv3)</label>';
      const grpBox = document.createElement('div');
      grpBox.className = 'checkbox-group';
      [
        { id: 'secDom', lbl: 'セカンダリーD' },
        { id: 'sdm', lbl: 'SDM/借用' },
        { id: 'slash', lbl: '分数/オン' },
        { id: 'mod', lbl: 'sus4/add9' }
      ].forEach(g => {
        const pill = document.createElement('label');
        pill.className = 'checkbox-pill';
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = s.chordAppSubGroups.includes(g.id);
        cb.addEventListener('change', () => {
          const set = new Set(s.chordAppSubGroups);
          if (cb.checked) set.add(g.id); else set.delete(g.id);
          s.chordAppSubGroups = Array.from(set);
          this.saveData();
        });
        pill.appendChild(cb);
        pill.append(g.lbl);
        grpBox.appendChild(pill);
      });
      grpRow.appendChild(grpBox);
      cChord.appendChild(grpRow);

      addSelectRow(cChord, '定番進行プリセット指定', [
        { value: 'all', label: '調性に合う全プリセット' },
        ...CONFIG.PROGRESSION_PRESETS.map(p => ({ value: p.id, label: p.name }))
      ], s.progSelectedPresetId, v => s.progSelectedPresetId = v);
      addToggleRow(cChord, 'コードカスタムドリルを優先使用', s.chordUseCustom, v => s.chordUseCustom = v);

      // 4. インターバル・度数・聴音 音域
      const cRanges = makeCard('音域・拡張・表示設定');
      addToggleRow(cRanges, 'インターバルにオクターブ超えを含める', s.intervalIncludeCompound, v => s.intervalIncludeCompound = v);
      addToggleRow(cRanges, 'インターバル鍵盤モードで基準音を表示', s.intervalShowRootHint, v => s.intervalShowRootHint = v);

      const midiOpts = [];
      for (let m = 36; m <= 84; m += 1) {
        midiOpts.push({ value: m, label: THEORY.noteName(m, 0, 'major', true) });
      }
      addSelectRow(cRanges, '度数：下限音', midiOpts.filter(o => o.value <= 72), s.degreeLowMidi, v => s.degreeLowMidi = Number(v));
      addSelectRow(cRanges, '度数：上限音', midiOpts.filter(o => o.value >= 55), s.degreeHighMidi, v => s.degreeHighMidi = Number(v));
      addSelectRow(cRanges, '音程：下限音', midiOpts.filter(o => o.value <= 67), s.intervalLowMidi, v => s.intervalLowMidi = Number(v));
      addSelectRow(cRanges, '音程：上限音', midiOpts.filter(o => o.value >= 60), s.intervalHighMidi, v => s.intervalHighMidi = Number(v));
      addSelectRow(cRanges, '聴音：下限音', midiOpts.filter(o => o.value <= 72), s.dictLowMidi, v => s.dictLowMidi = Number(v));
      addSelectRow(cRanges, '聴音：上限音', midiOpts.filter(o => o.value >= 60), s.dictHighMidi, v => s.dictHighMidi = Number(v));
      addSelectRow(cRanges, 'カラーテーマ', [
        { value: 'dark', label: 'ダークモード（標準）' },
        { value: 'light', label: 'ライトモード' }
      ], s.theme, v => { s.theme = v; this.applyTheme(); });

      // 5. PCキーボードショートカット一覧
      const cKeys = makeCard('PCキーボード ショートカット');
      cKeys.innerHTML += `
        <table class="data-table">
          <tbody>
            <tr><td><kbd>Space</kbd></td><td>問題リプレイ</td></tr>
            <tr><td><kbd>Enter</kbd></td><td>確定 / 次の問題へ</td></tr>
            <tr><td><kbd>C</kbd></td><td>カデンツ再生</td></tr>
            <tr><td><kbd>R</kbd></td><td>誤答時の比較再生</td></tr>
            <tr><td><kbd>N</kbd></td><td>解決音ナビ再生（度数モード）</td></tr>
            <tr><td><kbd>D</kbd></td><td>ドローン ON/OFF</td></tr>
            <tr><td><kbd>Backspace</kbd></td><td>1音 / 1スロット戻す</td></tr>
            <tr><td><kbd>A S X F G H J K L ; '</kbd> / <kbd>W E T Y U O P</kbd></td><td>簡易鍵盤の発音・回答（Dはドローン優先のためE音はX）</td></tr>
          </tbody>
        </table>
      `;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    global.app = new EarTrainerApp();
  });
})(window);
