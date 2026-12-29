/**
 * core_theory.js
 * 定数・プリセット・音楽理論エンジン・localStorage永続化・弱点優先スケジューラー・混同マトリクス集計
 */
(function (global) {
  'use strict';

  // ============================================================================
  // 1. アプリ定数・デフォルト設定 (APP_CONFIG)
  // ============================================================================
  const APP_CONFIG = {
    SCHEMA_VERSION: 1,
    STORAGE_KEY: 'relative_ear_trainer_v1',

    // 12キー定義（長調/短調ともに調号に基づく自然な異名同音スペリングを使用）
    KEYS: [
      { id: 'C',  pc: 0,  label: 'C',     majorName: 'C (ハ長調)',    minorName: 'Cm (ハ短調)',     preferFlatsMajor: false, preferFlatsMinor: true  },
      { id: 'Db', pc: 1,  label: 'Db/C#', majorName: 'Db (変ニ長調)', minorName: 'C#m (嬰ハ短調)',  preferFlatsMajor: true,  preferFlatsMinor: false },
      { id: 'D',  pc: 2,  label: 'D',     majorName: 'D (ニ長調)',    minorName: 'Dm (ニ短調)',     preferFlatsMajor: false, preferFlatsMinor: true  },
      { id: 'Eb', pc: 3,  label: 'Eb',    majorName: 'Eb (変ホ長調)', minorName: 'Ebm (変ホ短調)',  preferFlatsMajor: true,  preferFlatsMinor: true  },
      { id: 'E',  pc: 4,  label: 'E',     majorName: 'E (ホ長調)',    minorName: 'Em (ホ短調)',     preferFlatsMajor: false, preferFlatsMinor: false },
      { id: 'F',  pc: 5,  label: 'F',     majorName: 'F (ヘ長調)',    minorName: 'Fm (ヘ短調)',     preferFlatsMajor: true,  preferFlatsMinor: true  },
      { id: 'Gb', pc: 6,  label: 'F#/Gb', majorName: 'F# / Gb',       minorName: 'F#m (嬰ヘ短調)',  preferFlatsMajor: true,  preferFlatsMinor: false },
      { id: 'G',  pc: 7,  label: 'G',     majorName: 'G (ト長調)',    minorName: 'Gm (ト短調)',     preferFlatsMajor: false, preferFlatsMinor: true  },
      { id: 'Ab', pc: 8,  label: 'Ab',    majorName: 'Ab (変イ長調)', minorName: 'G#m (嬰ト短調)',  preferFlatsMajor: true,  preferFlatsMinor: false },
      { id: 'A',  pc: 9,  label: 'A',     majorName: 'A (イ長調)',    minorName: 'Am (イ短調)',     preferFlatsMajor: false, preferFlatsMinor: false },
      { id: 'Bb', pc: 10, label: 'Bb',    majorName: 'Bb (変ロ長調)', minorName: 'Bbm (変ロ短調)',  preferFlatsMajor: true,  preferFlatsMinor: true  },
      { id: 'B',  pc: 11, label: 'B',     majorName: 'B (ロ長調)',    minorName: 'Bm (ロ短調)',     preferFlatsMajor: false, preferFlatsMinor: false }
    ],

    // 音名配列
    SHARP_NAMES: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'],
    FLAT_NAMES:  ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'],

    // 度数定義（ルートからの半音数 0..11）
    DEGREES: [
      { semitone: 0,  label: '1',     majorSolfege: 'ド',  minorSolfege: 'ド',  name: '主音 (Tonic)',        majorDiatonic: true,  minorDiatonic: true  },
      { semitone: 1,  label: 'b2',    majorSolfege: '♭レ', minorSolfege: '♭レ', name: '短2度 (ナポリ)',      majorDiatonic: false, minorDiatonic: false },
      { semitone: 2,  label: '2',     majorSolfege: 'レ',  minorSolfege: 'レ',  name: '長2度 (上主音)',      majorDiatonic: true,  minorDiatonic: true  },
      { semitone: 3,  label: 'b3',    majorSolfege: '♭ミ', minorSolfege: 'ミ',  name: '短3度',               majorDiatonic: false, minorDiatonic: true  },
      { semitone: 4,  label: '3',     majorSolfege: 'ミ',  minorSolfege: '♮ミ', name: '長3度',               majorDiatonic: true,  minorDiatonic: false },
      { semitone: 5,  label: '4',     majorSolfege: 'ファ', minorSolfege: 'ファ', name: '完全4度 (下属音)',   majorDiatonic: true,  minorDiatonic: true  },
      { semitone: 6,  label: '#4/b5', majorSolfege: '♯ファ', minorSolfege: '♭ソ', name: '増4度 / 減5度',      majorDiatonic: false, minorDiatonic: false },
      { semitone: 7,  label: '5',     majorSolfege: 'ソ',  minorSolfege: 'ソ',  name: '完全5度 (属音)',      majorDiatonic: true,  minorDiatonic: true  },
      { semitone: 8,  label: 'b6',    majorSolfege: '♭ラ', minorSolfege: 'ラ',  name: '短6度',               majorDiatonic: false, minorDiatonic: true  },
      { semitone: 9,  label: '6',     majorSolfege: 'ラ',  minorSolfege: '♮ラ', name: '長6度',               majorDiatonic: true,  minorDiatonic: false },
      { semitone: 10, label: 'b7',    majorSolfege: '♭シ', minorSolfege: 'シ',  name: '短7度 (下主音)',      majorDiatonic: false, minorDiatonic: true  },
      { semitone: 11, label: '7',     majorSolfege: 'シ',  minorSolfege: '導シ', name: '長7度 (導音)',       majorDiatonic: true,  minorDiatonic: false }
    ],

    // インターバル定義（0..19：P1〜P8 基本 + オクターブ超え拡張）
    INTERVALS: [
      { id: 'P1',  semitones: 0,  short: 'P1',  name: '完全1度 (ユニゾン)',     compound: false },
      { id: 'm2',  semitones: 1,  short: 'm2',  name: '短2度',                  compound: false },
      { id: 'M2',  semitones: 2,  short: 'M2',  name: '長2度',                  compound: false },
      { id: 'm3',  semitones: 3,  short: 'm3',  name: '短3度',                  compound: false },
      { id: 'M3',  semitones: 4,  short: 'M3',  name: '長3度',                  compound: false },
      { id: 'P4',  semitones: 5,  short: 'P4',  name: '完全4度',                compound: false },
      { id: 'TT',  semitones: 6,  short: 'TT',  name: '増4度/減5度 (トライトーン)', compound: false },
      { id: 'P5',  semitones: 7,  short: 'P5',  name: '完全5度',                compound: false },
      { id: 'm6',  semitones: 8,  short: 'm6',  name: '短6度',                  compound: false },
      { id: 'M6',  semitones: 9,  short: 'M6',  name: '長6度',                  compound: false },
      { id: 'm7',  semitones: 10, short: 'm7',  name: '短7度',                  compound: false },
      { id: 'M7',  semitones: 11, short: 'M7',  name: '長7度',                  compound: false },
      { id: 'P8',  semitones: 12, short: 'P8',  name: '完全8度 (オクターブ)',   compound: false },
      { id: 'm9',  semitones: 13, short: 'm9',  name: '短9度',                  compound: true  },
      { id: 'M9',  semitones: 14, short: 'M9',  name: '長9度',                  compound: true  },
      { id: 'm10', semitones: 15, short: 'm10', name: '短10度',                 compound: true  },
      { id: 'M10', semitones: 16, short: 'M10', name: '長10度',                 compound: true  },
      { id: 'P11', semitones: 17, short: 'P11', name: '完全11度',               compound: true  },
      { id: 'A11', semitones: 18, short: '#11', name: '増11度',                 compound: true  },
      { id: 'P12', semitones: 19, short: 'P12', name: '完全12度',               compound: true  }
    ],

    // コード定義（長調用・短調用）
    // level: 1 = ダイアトニック三和音, 2 = ダイアトニック7th, 3 = 応用
    // subGroup: 'triad' | 'seventh' | 'secDom' | 'sdm' | 'slash' | 'mod'
    CHORDS_MAJOR: [
      // Level 1: ダイアトニック三和音
      { id: 'I',       roman: 'I',       quality: 'maj',   root: 0,  intervals: [0, 4, 7],       bass: 0,  level: 1, subGroup: 'triad',   func: 'T',  label: 'トニック (長三和音)' },
      { id: 'IIm',     roman: 'IIm',     quality: 'min',   root: 2,  intervals: [0, 3, 7],       bass: 2,  level: 1, subGroup: 'triad',   func: 'SD', label: 'サブドミナント (短三和音)' },
      { id: 'IIIm',    roman: 'IIIm',    quality: 'min',   root: 4,  intervals: [0, 3, 7],       bass: 4,  level: 1, subGroup: 'triad',   func: 'T',  label: 'トニック代理 (短三和音)' },
      { id: 'IV',      roman: 'IV',      quality: 'maj',   root: 5,  intervals: [0, 4, 7],       bass: 5,  level: 1, subGroup: 'triad',   func: 'SD', label: 'サブドミナント (長三和音)' },
      { id: 'V',       roman: 'V',       quality: 'maj',   root: 7,  intervals: [0, 4, 7],       bass: 7,  level: 1, subGroup: 'triad',   func: 'D',  label: 'ドミナント (長三和音)' },
      { id: 'VIm',     roman: 'VIm',     quality: 'min',   root: 9,  intervals: [0, 3, 7],       bass: 9,  level: 1, subGroup: 'triad',   func: 'T',  label: 'トニック代理 (短三和音)' },
      { id: 'VIIdim',  roman: 'VIIdim',  quality: 'dim',   root: 11, intervals: [0, 3, 6],       bass: 11, level: 1, subGroup: 'triad',   func: 'D',  label: '導音上の減三和音' },
      // Level 2: ダイアトニック7th
      { id: 'IM7',     roman: 'IM7',     quality: 'maj7',  root: 0,  intervals: [0, 4, 7, 11],   bass: 0,  level: 2, subGroup: 'seventh', func: 'T',  label: 'メジャー7th' },
      { id: 'IIm7',    roman: 'IIm7',    quality: 'min7',  root: 2,  intervals: [0, 3, 7, 10],   bass: 2,  level: 2, subGroup: 'seventh', func: 'SD', label: 'マイナー7th' },
      { id: 'IIIm7',   roman: 'IIIm7',   quality: 'min7',  root: 4,  intervals: [0, 3, 7, 10],   bass: 4,  level: 2, subGroup: 'seventh', func: 'T',  label: 'マイナー7th' },
      { id: 'IVM7',    roman: 'IVM7',    quality: 'maj7',  root: 5,  intervals: [0, 4, 7, 11],   bass: 5,  level: 2, subGroup: 'seventh', func: 'SD', label: 'メジャー7th' },
      { id: 'V7',      roman: 'V7',      quality: 'dom7',  root: 7,  intervals: [0, 4, 7, 10],   bass: 7,  level: 2, subGroup: 'seventh', func: 'D',  label: 'ドミナント7th' },
      { id: 'VIm7',    roman: 'VIm7',    quality: 'min7',  root: 9,  intervals: [0, 3, 7, 10],   bass: 9,  level: 2, subGroup: 'seventh', func: 'T',  label: 'マイナー7th' },
      { id: 'VIIm7b5', roman: 'VIIm7b5', quality: 'm7b5',  root: 11, intervals: [0, 3, 6, 10],   bass: 11, level: 2, subGroup: 'seventh', func: 'D',  label: 'ハーフディミニッシュ' },
      // Level 3: 応用（セカンダリードミナント）
      { id: 'I7',      roman: 'I7',      quality: 'dom7',  root: 0,  intervals: [0, 4, 7, 10],   bass: 0,  level: 3, subGroup: 'secDom',  func: 'SD', label: 'V7/IV (セカンダリー)' },
      { id: 'II7',     roman: 'II7',     quality: 'dom7',  root: 2,  intervals: [0, 4, 7, 10],   bass: 2,  level: 3, subGroup: 'secDom',  func: 'SD', label: 'V7/V (ドッペルドミナント)' },
      { id: 'III7',    roman: 'III7',    quality: 'dom7',  root: 4,  intervals: [0, 4, 7, 10],   bass: 4,  level: 3, subGroup: 'secDom',  func: 'D',  label: 'V7/VI (セカンダリー)' },
      { id: 'VI7',     roman: 'VI7',     quality: 'dom7',  root: 9,  intervals: [0, 4, 7, 10],   bass: 9,  level: 3, subGroup: 'secDom',  func: 'D',  label: 'V7/II (セカンダリー)' },
      { id: 'VII7',    roman: 'VII7',    quality: 'dom7',  root: 11, intervals: [0, 4, 7, 10],   bass: 11, level: 3, subGroup: 'secDom',  func: 'D',  label: 'V7/III (セカンダリー)' },
      // Level 3: 応用（サブドミナントマイナー）
      { id: 'IVm',     roman: 'IVm',     quality: 'min',   root: 5,  intervals: [0, 3, 7],       bass: 5,  level: 3, subGroup: 'sdm',     func: 'SDM', label: 'サブドミナントマイナー' },
      { id: 'IVm7',    roman: 'IVm7',    quality: 'min7',  root: 5,  intervals: [0, 3, 7, 10],   bass: 5,  level: 3, subGroup: 'sdm',     func: 'SDM', label: 'サブドミナントマイナー7' },
      { id: 'bVI',     roman: 'bVI',     quality: 'maj',   root: 8,  intervals: [0, 4, 7],       bass: 8,  level: 3, subGroup: 'sdm',     func: 'SDM', label: '同主短調からの借用' },
      { id: 'bVIM7',   roman: 'bVIM7',   quality: 'maj7',  root: 8,  intervals: [0, 4, 7, 11],   bass: 8,  level: 3, subGroup: 'sdm',     func: 'SDM', label: 'bVIメジャー7th (借用)' },
      { id: 'bVII',    roman: 'bVII',    quality: 'maj',   root: 10, intervals: [0, 4, 7],       bass: 10, level: 3, subGroup: 'sdm',     func: 'SDM', label: 'サブトニック (借用)' },
      { id: 'bVII7',   roman: 'bVII7',   quality: 'dom7',  root: 10, intervals: [0, 4, 7, 10],   bass: 10, level: 3, subGroup: 'sdm',     func: 'SDM', label: 'バックドア7th' },
      { id: 'IV7',     roman: 'IV7',     quality: 'dom7',  root: 5,  intervals: [0, 4, 7, 10],   bass: 5,  level: 3, subGroup: 'sdm',     func: 'SD',  label: 'ブルース借用 IV7' },
      // Level 3: 分数コード / オンコード
      { id: 'I/III',   roman: 'I/III',   quality: 'maj',   root: 0,  intervals: [0, 4, 7],       bass: 4,  level: 3, subGroup: 'slash',   func: 'T',  label: '第1転回形オンコード' },
      { id: 'V/VII',   roman: 'V/VII',   quality: 'maj',   root: 7,  intervals: [0, 4, 7],       bass: 11, level: 3, subGroup: 'slash',   func: 'D',  label: 'ベース導音のV' },
      { id: 'IV/V',    roman: 'IV/V',    quality: 'maj',   root: 5,  intervals: [0, 4, 7],       bass: 7,  level: 3, subGroup: 'slash',   func: 'D',  label: 'V9sus4相当の分数コード' },
      { id: 'V7/IV',   roman: 'V7/bass4',quality: 'dom7',  root: 7,  intervals: [0, 4, 7, 10],   bass: 5,  level: 3, subGroup: 'slash',   func: 'D',  label: 'ベース4音のV7(第3転回形)', displayRoman: 'V7/4' },
      // Level 3: sus4 / add9
      { id: 'Isus4',   roman: 'Isus4',   quality: 'sus4',  root: 0,  intervals: [0, 5, 7],       bass: 0,  level: 3, subGroup: 'mod',     func: 'T',  label: 'サスフォー' },
      { id: 'Vsus4',   roman: 'Vsus4',   quality: 'sus4',  root: 7,  intervals: [0, 5, 7],       bass: 7,  level: 3, subGroup: 'mod',     func: 'D',  label: 'ドミナントサスフォー' },
      { id: 'V7sus4',  roman: 'V7sus4',  quality: '7sus4', root: 7,  intervals: [0, 5, 7, 10],   bass: 7,  level: 3, subGroup: 'mod',     func: 'D',  label: '7thサスフォー' },
      { id: 'Iadd9',   roman: 'Iadd9',   quality: 'add9',  root: 0,  intervals: [0, 4, 7, 14],   bass: 0,  level: 3, subGroup: 'mod',     func: 'T',  label: 'アドナインス' },
      { id: 'IVadd9',  roman: 'IVadd9',  quality: 'add9',  root: 5,  intervals: [0, 4, 7, 14],   bass: 5,  level: 3, subGroup: 'mod',     func: 'SD', label: 'アドナインス' }
    ],

    CHORDS_MINOR: [
      // Level 1: 短調ダイアトニック三和音（和声短音階のVも利用）
      { id: 'i',       roman: 'i',       quality: 'min',   root: 0,  intervals: [0, 3, 7],       bass: 0,  level: 1, subGroup: 'triad',   func: 'T',  label: 'トニック (短三和音)' },
      { id: 'iidim',   roman: 'iidim',   quality: 'dim',   root: 2,  intervals: [0, 3, 6],       bass: 2,  level: 1, subGroup: 'triad',   func: 'SD', label: '減三和音' },
      { id: 'bIII',    roman: 'bIII',    quality: 'maj',   root: 3,  intervals: [0, 4, 7],       bass: 3,  level: 1, subGroup: 'triad',   func: 'T',  label: '平行長調トニック' },
      { id: 'iv',      roman: 'iv',      quality: 'min',   root: 5,  intervals: [0, 3, 7],       bass: 5,  level: 1, subGroup: 'triad',   func: 'SD', label: 'サブドミナント' },
      { id: 'v',       roman: 'v',       quality: 'min',   root: 7,  intervals: [0, 3, 7],       bass: 7,  level: 1, subGroup: 'triad',   func: 'D',  label: '自然短音階のV' },
      { id: 'V',       roman: 'V',       quality: 'maj',   root: 7,  intervals: [0, 4, 7],       bass: 7,  level: 1, subGroup: 'triad',   func: 'D',  label: '和声短音階のドミナント' },
      { id: 'bVI',     roman: 'bVI',     quality: 'maj',   root: 8,  intervals: [0, 4, 7],       bass: 8,  level: 1, subGroup: 'triad',   func: 'SD', label: '長三和音 (bVI)' },
      { id: 'bVII',    roman: 'bVII',    quality: 'maj',   root: 10, intervals: [0, 4, 7],       bass: 10, level: 1, subGroup: 'triad',   func: 'D',  label: 'サブトニック (bVII)' },
      // Level 2: ダイアトニック7th
      { id: 'im7',     roman: 'im7',     quality: 'min7',  root: 0,  intervals: [0, 3, 7, 10],   bass: 0,  level: 2, subGroup: 'seventh', func: 'T',  label: 'マイナー7th' },
      { id: 'iim7b5',  roman: 'iim7b5',  quality: 'm7b5',  root: 2,  intervals: [0, 3, 6, 10],   bass: 2,  level: 2, subGroup: 'seventh', func: 'SD', label: 'ハーフディミニッシュ' },
      { id: 'bIIIM7',  roman: 'bIIIM7',  quality: 'maj7',  root: 3,  intervals: [0, 4, 7, 11],   bass: 3,  level: 2, subGroup: 'seventh', func: 'T',  label: 'メジャー7th' },
      { id: 'ivm7',    roman: 'ivm7',    quality: 'min7',  root: 5,  intervals: [0, 3, 7, 10],   bass: 5,  level: 2, subGroup: 'seventh', func: 'SD', label: 'マイナー7th' },
      { id: 'vm7',     roman: 'vm7',     quality: 'min7',  root: 7,  intervals: [0, 3, 7, 10],   bass: 7,  level: 2, subGroup: 'seventh', func: 'D',  label: 'マイナー7th (自然短音階)' },
      { id: 'V7',      roman: 'V7',      quality: 'dom7',  root: 7,  intervals: [0, 4, 7, 10],   bass: 7,  level: 2, subGroup: 'seventh', func: 'D',  label: 'ドミナント7th (和声短音階)' },
      { id: 'bVIM7',   roman: 'bVIM7',   quality: 'maj7',  root: 8,  intervals: [0, 4, 7, 11],   bass: 8,  level: 2, subGroup: 'seventh', func: 'SD', label: 'メジャー7th' },
      { id: 'bVII7',   roman: 'bVII7',   quality: 'dom7',  root: 10, intervals: [0, 4, 7, 10],   bass: 10, level: 2, subGroup: 'seventh', func: 'D',  label: 'ドミナント7th (bVII7)' },
      // Level 3: 応用
      { id: 'I7',      roman: 'I7',      quality: 'dom7',  root: 0,  intervals: [0, 4, 7, 10],   bass: 0,  level: 3, subGroup: 'secDom',  func: 'D',  label: 'V7/iv (セカンダリー)' },
      { id: 'II7',     roman: 'II7',     quality: 'dom7',  root: 2,  intervals: [0, 4, 7, 10],   bass: 2,  level: 3, subGroup: 'secDom',  func: 'SD', label: 'V7/v (セカンダリー)' },
      { id: 'IV',      roman: 'IV',      quality: 'maj',   root: 5,  intervals: [0, 4, 7],       bass: 5,  level: 3, subGroup: 'sdm',     func: 'SD', label: 'ドリアン借用 IV' },
      { id: 'bII',     roman: 'bII',     quality: 'maj',   root: 1,  intervals: [0, 4, 7],       bass: 1,  level: 3, subGroup: 'sdm',     func: 'SD', label: 'ナポリのII' },
      { id: 'viidim7', roman: 'viidim7', quality: 'dim7',  root: 11, intervals: [0, 3, 6, 9],    bass: 11, level: 3, subGroup: 'secDom',  func: 'D',  label: '導音の減7和音' },
      { id: 'i/bIII',  roman: 'i/bIII',  quality: 'min',   root: 0,  intervals: [0, 3, 7],       bass: 3,  level: 3, subGroup: 'slash',   func: 'T',  label: 'オンコード第1転回形' },
      { id: 'V/7',     roman: 'V/7',     quality: 'maj',   root: 7,  intervals: [0, 4, 7],       bass: 11, level: 3, subGroup: 'slash',   func: 'D',  label: 'ベース導音のV' },
      { id: 'isus4',   roman: 'isus4',   quality: 'sus4',  root: 0,  intervals: [0, 5, 7],       bass: 0,  level: 3, subGroup: 'mod',     func: 'T',  label: 'サスフォー' },
      { id: 'iadd9',   roman: 'iadd9',   quality: 'add9',  root: 0,  intervals: [0, 3, 7, 14],   bass: 0,  level: 3, subGroup: 'mod',     func: 'T',  label: 'アドナインス' }
    ],

    // 単コードクオリティ名（表示用）
    QUALITY_LABELS: {
      maj:   'メジャー (長三和音)',
      min:   'マイナー (短三和音)',
      dim:   'ディミニッシュ (減三和音)',
      maj7:  'メジャー7th',
      min7:  'マイナー7th',
      dom7:  'ドミナント7th',
      m7b5:  'マイナー7b5 (半減)',
      dim7:  'ディミニッシュ7th',
      sus4:  'サスフォー',
      '7sus4':'7thサスフォー',
      add9:  'アドナインス'
    },

    // 定番コード進行プリセット
    PROGRESSION_PRESETS: [
      { id: 'royal',      name: '王道進行 (IV-V-IIIm-VIm)',          tonality: 'major', minLevel: 1, seq: ['IV', 'V', 'IIIm', 'VIm'], seq7: ['IVM7', 'V7', 'IIIm7', 'VIm7'] },
      { id: 'komuro',     name: '小室進行 (VIm-IV-V-I)',             tonality: 'major', minLevel: 1, seq: ['VIm', 'IV', 'V', 'I'],   seq7: ['VIm7', 'IVM7', 'V7', 'IM7'] },
      { id: 'canon',      name: 'カノン進行 (I-V-VIm-IIIm-IV-I-IV-V)',tonality: 'major', minLevel: 1, seq: ['I', 'V', 'VIm', 'IIIm', 'IV', 'I', 'IV', 'V'], seq7: ['IM7', 'V7', 'VIm7', 'IIIm7', 'IVM7', 'IM7', 'IVM7', 'V7'] },
      { id: 'pop_axis',   name: 'ポップ軸進行 (I-V-VIm-IV)',         tonality: 'major', minLevel: 1, seq: ['I', 'V', 'VIm', 'IV'],   seq7: ['IM7', 'V7', 'VIm7', 'IVM7'] },
      { id: 'fifties',    name: '50s進行 (I-VIm-IV-V)',              tonality: 'major', minLevel: 1, seq: ['I', 'VIm', 'IV', 'V'],   seq7: ['IM7', 'VIm7', 'IVM7', 'V7'] },
      { id: 'two_five_1', name: 'ツーファイブワン (IIm7-V7-IM7)',    tonality: 'major', minLevel: 2, seq: ['IIm', 'V', 'I', 'I'],    seq7: ['IIm7', 'V7', 'IM7', 'VI7'] },
      { id: 'marusa',     name: '丸サ進行系 (IVM7-III7-VIm7-I7)',    tonality: 'major', minLevel: 3, seq: ['IVM7', 'III7', 'VIm7', 'I7'], seq7: ['IVM7', 'III7', 'VIm7', 'I7'] },
      { id: 'sdm_cad',    name: 'SDM終止系 (I-IV-IVm-I)',            tonality: 'major', minLevel: 3, seq: ['I', 'IV', 'IVm', 'I'],   seq7: ['IM7', 'IVM7', 'IVm7', 'IM7'] },
      { id: 'blues',      name: 'ブルース進行系 (I7-IV7-I7-V7)',     tonality: 'major', minLevel: 3, seq: ['I7', 'IV7', 'I7', 'V7', 'IV7', 'IV7', 'I7', 'V7'], seq7: ['I7', 'IV7', 'I7', 'V7', 'IV7', 'IV7', 'I7', 'V7'] },
      { id: 'minor_pop',  name: '短調王道 (i-bVI-bIII-bVII)',        tonality: 'minor', minLevel: 1, seq: ['i', 'bVI', 'bIII', 'bVII'], seq7: ['im7', 'bVIM7', 'bIIIM7', 'bVII7'] },
      { id: 'andalusian', name: 'アンダルシア (i-bVII-bVI-V7)',      tonality: 'minor', minLevel: 1, seq: ['i', 'bVII', 'bVI', 'V'], seq7: ['im7', 'bVII7', 'bVIM7', 'V7'] },
      { id: 'minor_251',  name: '短調II-V-i (iim7b5-V7-im7)',        tonality: 'minor', minLevel: 2, seq: ['iidim', 'V', 'i', 'i'],  seq7: ['iim7b5', 'V7', 'im7', 'ivm7'] }
    ],

    // PCキーボード -> 相対半音オフセット（ベースオクターブからの差分）
    PC_KEY_MAP: {
      KeyA: 0,  KeyW: 1,  KeyS: 2,  KeyE: 3,  KeyX: 4,
      KeyF: 5,  KeyT: 6,  KeyG: 7,  KeyY: 8,  KeyH: 9,
      KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14,
      KeyP: 15, Semicolon: 16, Quote: 17
    },

    DEFAULT_SETTINGS: {
      // 表示・UX
      theme: 'dark',                 // 'dark' | 'light'
      guideMode: 'solfege',          // 'solfege' | 'degree' | 'note' | 'none'
      keyboardOctaves: 2,            // 2 | 2.5
      keyboardStartMidi: 48,         // C3
      instantJudgeSingle: true,      // 単音問題はタップ即判定か

      // 音響
      masterVolume: 0.8,
      reverbEnabled: true,
      reverbMix: 0.24,
      droneEnabled: false,
      droneVolume: 0.16,
      sampleModeAuto: true,          // 実録自動検出

      // 共通出題設定
      tonality: 'major',             // 'major' | 'minor'
      keyMode: 'fixed',              // 'fixed' | 'random'
      fixedKeyPc: 0,                 // 0 = C
      cadenceType: 'I-V7-I',         // 'off' | 'I-V7-I' | 'I-IV-V-I'
      cadenceTiming: 'onKeyChange',  // 'every' | 'onKeyChange'
      earResetMode: 'silence',       // 'off' | 'silence' | 'soft'
      schedulingMode: 'weakness',    // 'weakness' | 'random' | 'review'
      fastThresholdMs: 1500,         // 即答しきい値 (ms)
      timerStart: 'end',             // 'end' (再生終了後) | 'start' (再生開始時)
      autoAdvance: true,             // スマート自動送り
      autoAdvanceDelayMs: 500,       // 正解後の自動送り待ち
      stopOnWrong: true,             // 誤答時は止めて比較再生・確認を挟む
      autoCompareOnWrong: true,      // 誤答直後に自動比較再生
      dismissedMuteHint: false,      // iOS消音スイッチ案内を閉じたか

      // モード1：度数
      degreeRange: 'diatonic',       // 'diatonic' | 'chromatic' | 'custom'
      degreeCustom: [0, 2, 4, 5, 7, 9, 11],
      degreeLowMidi: 55,             // G3
      degreeHighMidi: 76,            // E5
      degreeAnswerUI: 'keyboard',    // 'keyboard' | 'buttons'

      // モード2：インターバル
      intervalDirection: 'harmonic', // 'harmonic' | 'asc' | 'desc' | 'mixed'
      intervalIncludeCompound: false,
      intervalRangeMode: 'all',      // 'all' | 'custom'
      intervalCustom: ['m2', 'M2', 'm3', 'M3', 'P4', 'TT', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'],
      intervalRootMode: 'fixed',     // 'fixed' | 'random'
      intervalLowMidi: 48,           // C3
      intervalHighMidi: 79,          // G5
      intervalAnswerUI: 'buttons',   // 'buttons' | 'keyboard'
      intervalShowRootHint: true,    // 鍵盤モードで基準音をヒント表示

      // モード3：コード & 進行
      chordSubMode: 'single',        // 'single' | 'progression'
      chordSingleTask: 'symbol',     // 'symbol' (度数/クオリティボタン) | 'notes' (構成音鍵盤)
      chordLevels: [1],              // [1], [1,2], [1,2,3] など累積・個別
      chordAppSubGroups: ['secDom', 'sdm', 'slash', 'mod'],
      chordUseCustom: false,
      chordCustomIds: ['I', 'IIm', 'IIIm', 'IV', 'V', 'VIm'],
      chordBassMode: 'normal',       // 'normal' | 'emphasis' | 'rootless'
      chordAllowInversions: false,
      chordPlayStyle: 'block',       // 'block' | 'arpeggio' | 'both'
      progLength: 4,                 // 2 | 4 | 8
      progSource: 'mixed',           // 'preset' | 'random' | 'mixed'
      progSelectedPresetId: 'all',   // 'all' or preset id
      chordAnswerUI: 'roman',        // 'roman' | 'keyboard'

      // モード4：ミニ聴音
      dictLength: 4,                 // 2..8
      dictDifficulty: 'stepwise',    // 'stepwise' | 'leaps' | 'chromatic'
      dictGiveFirstNote: true,       // 最初の音をヒント表示
      dictLowMidi: 58,               // Bb3
      dictHighMidi: 76               // E5
    },

    // カスタムドリル用プリセット初期値
    DEFAULT_DRILL_PRESETS: [
      { id: 'preset_thirds', name: '長3度・短3度・完全4度集中', mode: 'interval', items: ['m3', 'M3', 'P4'] },
      { id: 'preset_tendency', name: '導音・ファ・ラ徹底 (4/6/7)', mode: 'degree', items: [5, 9, 11] },
      { id: 'preset_pop4', name: '主要4コード (I/IV/V/VIm)', mode: 'chord', items: ['I', 'IV', 'V', 'VIm'] }
    ]
  };

  // ============================================================================
  // 2. 音楽理論エンジン (THEORY)
  // ============================================================================
  const THEORY = {
    midiToFreq(midi) {
      return 440 * Math.pow(2, (midi - 69) / 12);
    },

    mod12(n) {
      return ((n % 12) + 12) % 12;
    },

    getKeyInfo(keyPc) {
      const pc = this.mod12(keyPc);
      return APP_CONFIG.KEYS.find(k => k.pc === pc) || APP_CONFIG.KEYS[0];
    },

    preferFlats(keyPc, tonality) {
      const info = this.getKeyInfo(keyPc);
      return tonality === 'minor' ? info.preferFlatsMinor : info.preferFlatsMajor;
    },

    noteName(midi, keyPc = 0, tonality = 'major', withOctave = true) {
      const pc = this.mod12(midi);
      const useFlat = this.preferFlats(keyPc, tonality);
      const names = useFlat ? APP_CONFIG.FLAT_NAMES : APP_CONFIG.SHARP_NAMES;
      const octave = Math.floor(midi / 12) - 1;
      return withOctave ? `${names[pc]}${octave}` : names[pc];
    },

    isBlackKey(midi) {
      const pc = this.mod12(midi);
      return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
    },

    getDegreeInfo(semitone) {
      const s = this.mod12(semitone);
      return APP_CONFIG.DEGREES[s];
    },

    degreeSolfege(midi, keyPc, tonality = 'major') {
      const deg = this.mod12(midi - keyPc);
      const info = APP_CONFIG.DEGREES[deg];
      return tonality === 'minor' ? info.minorSolfege : info.majorSolfege;
    },

    degreeLabel(midi, keyPc) {
      const deg = this.mod12(midi - keyPc);
      return APP_CONFIG.DEGREES[deg].label;
    },

    getKeyLabel(midi, keyPc, tonality, guideMode) {
      switch (guideMode) {
        case 'solfege': return this.degreeSolfege(midi, keyPc, tonality);
        case 'degree':  return this.degreeLabel(midi, keyPc);
        case 'note':    return this.noteName(midi, keyPc, tonality, false);
        case 'none':    return '';
        default:        return '';
      }
    },

    // トニック周辺の適切なMIDI高さを返す
    closestPitchClassMidi(pc, targetCenter) {
      const normPc = this.mod12(pc);
      let best = normPc;
      let bestDist = Infinity;
      for (let oct = 0; oct <= 8; oct++) {
        const m = oct * 12 + normPc;
        const d = Math.abs(m - targetCenter);
        if (d < bestDist) {
          bestDist = d;
          best = m;
        }
      }
      return best;
    },

    // 解決音ナビ：正解音MIDIから主音 (1 = ド) へ自然に解決するMIDI列を返す
    getResolutionLine(targetMidi, keyPc, tonality = 'major') {
      const deg = this.mod12(targetMidi - keyPc);
      const baseTonic = targetMidi - deg; // targetMidi以下の直近トニック
      const patternsMajor = {
        0:  [0],
        1:  [1, 0],
        2:  [2, 0],
        3:  [3, 2, 0],
        4:  [4, 2, 0],
        5:  [5, 4, 2, 0],
        6:  [6, 5, 4, 2, 0],
        7:  [7, 5, 4, 2, 0],
        8:  [8, 7, 5, 4, 2, 0],
        9:  [9, 7, 5, 4, 2, 0],
        10: [10, 9, 7, 5, 4, 2, 0],
        11: [11, 12]
      };
      const patternsMinor = {
        0:  [0],
        1:  [1, 0],
        2:  [2, 0],
        3:  [3, 2, 0],
        4:  [4, 5, 3, 2, 0],
        5:  [5, 3, 2, 0],
        6:  [6, 5, 3, 2, 0],
        7:  [7, 5, 3, 2, 0],
        8:  [8, 7, 5, 3, 2, 0],
        9:  [9, 11, 12],
        10: [10, 12],
        11: [11, 12]
      };
      const map = tonality === 'minor' ? patternsMinor : patternsMajor;
      const offsets = map[deg] || [deg, 0];
      return offsets.map(off => baseTonic + off);
    },

    getResolutionLabel(semitone, tonality = 'major') {
      const deg = this.mod12(semitone);
      const labelsMajor = {
        0: '1 (主音に定着)',
        1: 'b2 → 1',
        2: '2 → 1',
        3: 'b3 → 2 → 1',
        4: '3 → 2 → 1',
        5: '4 → 3 → 2 → 1',
        6: 'b5 → 4 → 3 → 2 → 1',
        7: '5 → 4 → 3 → 2 → 1',
        8: 'b6 → 5 → 4 → 3 → 2 → 1',
        9: '6 → 5 → 4 → 3 → 2 → 1',
        10: 'b7 → 6 → 5 → 4 → 3 → 2 → 1',
        11: '7 → 1 (上オクターブ)'
      };
      const labelsMinor = {
        0: '1 (主音に定着)',
        1: 'b2 → 1',
        2: '2 → 1',
        3: 'b3 → 2 → 1',
        4: '3 → 4 → b3 → 2 → 1',
        5: '4 → b3 → 2 → 1',
        6: 'b5 → 4 → b3 → 2 → 1',
        7: '5 → 4 → b3 → 2 → 1',
        8: 'b6 → 5 → 4 → b3 → 2 → 1',
        9: '6 → 7 → 1 (上オクターブ)',
        10: 'b7 → 1 (上オクターブ)',
        11: '7 → 1 (上オクターブ)'
      };
      return (tonality === 'minor' ? labelsMinor : labelsMajor)[deg] || '→ 1';
    },

    // コードプール取得
    getAllChords(tonality = 'major') {
      return tonality === 'minor' ? APP_CONFIG.CHORDS_MINOR : APP_CONFIG.CHORDS_MAJOR;
    },

    getChordById(id, tonality = 'major') {
      const list = this.getAllChords(tonality);
      return list.find(c => c.id === id) || list[0];
    },

    // 設定に応じた出題対象コード一覧
    getActiveChords(settings) {
      const all = this.getAllChords(settings.tonality);
      if (settings.chordUseCustom && settings.chordCustomIds.length > 0) {
        const filtered = all.filter(c => settings.chordCustomIds.includes(c.id));
        if (filtered.length > 0) return filtered;
      }
      const levels = settings.chordLevels && settings.chordLevels.length ? settings.chordLevels : [1];
      const groups = settings.chordAppSubGroups || ['secDom', 'sdm', 'slash', 'mod'];
      const res = all.filter(c => {
        if (!levels.includes(c.level)) return false;
        if (c.level === 3 && !groups.includes(c.subGroup)) return false;
        return true;
      });
      return res.length > 0 ? res : all.filter(c => c.level === 1);
    },

    // コードの実音表記（例：C MajorのIIm7 -> "Dm7", V/VII -> "G/B"）
    getChordRealName(chordDef, keyPc, tonality = 'major') {
      const rootName = this.noteName(keyPc + chordDef.root, keyPc, tonality, false);
      const qSuffixMap = {
        maj: '', min: 'm', dim: 'dim', maj7: 'M7', min7: 'm7',
        dom7: '7', m7b5: 'm7b5', dim7: 'dim7', sus4: 'sus4',
        '7sus4': '7sus4', add9: 'add9'
      };
      const base = `${rootName}${qSuffixMap[chordDef.quality] ?? ''}`;
      if (chordDef.bass !== undefined && this.mod12(chordDef.bass) !== this.mod12(chordDef.root)) {
        const bassName = this.noteName(keyPc + chordDef.bass, keyPc, tonality, false);
        return `${base}/${bassName}`;
      }
      return base;
    },

    // ローマ数字表示
    getChordDisplayRoman(chordDef) {
      return chordDef.displayRoman || chordDef.roman;
    },

    // カデンツのコード配列（MIDI配列のイベント）を生成
    buildCadenceEvents(keyPc, tonality = 'major', cadenceType = 'I-V7-I') {
      if (cadenceType === 'off') return [];
      const seqMajor = cadenceType === 'I-IV-V-I' ? ['I', 'IV', 'V7', 'I'] : ['I', 'V7', 'I'];
      const seqMinor = cadenceType === 'I-IV-V-I' ? ['i', 'iv', 'V7', 'i'] : ['i', 'V7', 'i'];
      const ids = tonality === 'minor' ? seqMinor : seqMajor;
      const events = [];
      let prevUpper = null;
      let timeOffset = 0;
      ids.forEach((id, idx) => {
        const chordDef = this.getChordById(id, tonality);
        const isLast = idx === ids.length - 1;
        const voiced = this.voiceLeadChord(chordDef, keyPc, prevUpper, {
          targetCenter: 62,
          bassMode: 'normal',
          allowInversions: idx > 0
        });
        prevUpper = voiced.upper;
        const dur = isLast ? 0.9 : 0.56;
        events.push({
          notes: voiced.all,
          bassNotes: voiced.bass,
          upperNotes: voiced.upper,
          startOffset: timeOffset,
          duration: dur,
          velocity: isLast ? 86 : 76
        });
        timeOffset += isLast ? 1.0 : 0.58;
      });
      return events;
    },

    // 滑らかなボイスリーディング付きボイシング生成
    voiceLeadChord(chordDef, keyPc, prevUpper = null, options = {}) {
      const targetCenter = options.targetCenter ?? 62; // D4あたり
      const bassMode = options.bassMode || 'normal'; // 'normal' | 'emphasis' | 'rootless'
      const allowInversions = !!options.allowInversions;

      // 上声ピッチクラス一覧（add9などは intervals の順序そのまま）
      const rawUpperIntervals = chordDef.intervals.slice();
      const baseRootMidi = this.closestPitchClassMidi(keyPc + chordDef.root, 60);

      // ベース抜き時はルート音を除き、代わりに3度/5度/7度(+テンション)で響きを保持
      let upperIntervals = rawUpperIntervals;
      if (bassMode === 'rootless' && rawUpperIntervals.length >= 3) {
        upperIntervals = rawUpperIntervals.filter(iv => iv % 12 !== 0);
        if (upperIntervals.length < 2) upperIntervals = rawUpperIntervals.slice();
      }

      // 候補ボイシング生成
      const candidates = [];
      if (!allowInversions) {
        // 基本形を targetCenter に近づけたオクターブシフト候補
        for (let shift = -1; shift <= 1; shift++) {
          const voicing = upperIntervals.map(iv => baseRootMidi + iv + shift * 12).sort((a, b) => a - b);
          candidates.push(voicing);
        }
      } else {
        // 転回形（各音をオクターブ上下して近い範囲に収めた候補）
        const n = upperIntervals.length;
        const baseNotes = upperIntervals.map(iv => 60 + this.mod12(keyPc + chordDef.root + iv));
        // 各音について 48〜76 の範囲内の候補を全組み合わせ生成（3〜4音なので多くても数十通り）
        const octaveChoices = baseNotes.map(noteMidi => {
          const arr = [];
          const pc = this.mod12(noteMidi);
          for (let m = 52; m <= 76; m++) {
            if (this.mod12(m) === pc) arr.push(m);
          }
          return arr;
        });

        const buildCombos = (idx, acc) => {
          if (idx === octaveChoices.length) {
            const sorted = acc.slice().sort((a, b) => a - b);
            const span = sorted[sorted.length - 1] - sorted[0];
            // 密集しすぎ・広がりすぎを除外
            if (span >= 3 && span <= 16) {
              // 同音重複がないことを確認
              let hasDup = false;
              for (let i = 1; i < sorted.length; i++) {
                if (sorted[i] === sorted[i - 1]) { hasDup = true; break; }
              }
              if (!hasDup) candidates.push(sorted);
            }
            return;
          }
          for (const m of octaveChoices[idx]) {
            acc.push(m);
            buildCombos(idx + 1, acc);
            acc.pop();
          }
        };
        buildCombos(0, []);
        if (candidates.length === 0) {
          candidates.push(upperIntervals.map(iv => baseRootMidi + iv).sort((a, b) => a - b));
        }
      }

      // スコアリング：前コードとの最小L1移動距離 + 中心音高の安定性
      let bestUpper = candidates[0];
      let bestScore = Infinity;
      const sortedPrev = prevUpper ? prevUpper.slice().sort((a, b) => a - b) : null;

      for (const cand of candidates) {
        const avg = cand.reduce((s, n) => s + n, 0) / cand.length;
        let score = Math.abs(avg - targetCenter) * 0.55;
        const span = cand[cand.length - 1] - cand[0];
        if (span > 12) score += (span - 12) * 0.6;
        if (cand[0] < 54) score += (54 - cand[0]) * 1.1; // 低域での濁り回避
        if (cand[cand.length - 1] > 76) score += (cand[cand.length - 1] - 76) * 0.8;

        if (sortedPrev && sortedPrev.length > 0) {
          // 最近傍声部移動コストの合計（声部数が違っても破綻しないよう平均化）
          let moveCost = 0;
          for (const n of cand) {
            let minD = Infinity;
            for (const p of sortedPrev) {
              const d = Math.abs(n - p);
              if (d < minD) minD = d;
            }
            moveCost += minD;
          }
          for (const p of sortedPrev) {
            let minD = Infinity;
            for (const n of cand) {
              const d = Math.abs(n - p);
              if (d < minD) minD = d;
            }
            moveCost += minD * 0.5;
          }
          score += moveCost * 1.25;
        }
        if (score < bestScore) {
          bestScore = score;
          bestUpper = cand;
        }
      }

      // ベース音配置
      let bassNotes = [];
      if (bassMode !== 'rootless') {
        const bassPc = this.mod12(keyPc + (chordDef.bass !== undefined ? chordDef.bass : chordDef.root));
        let bassMidi = this.closestPitchClassMidi(bassPc, 43); // G2周辺 (C2〜B2)
        if (bassMidi < 36) bassMidi += 12;
        if (bassMidi > 51) bassMidi -= 12;
        bassNotes = [bassMidi];
        if (bassMode === 'emphasis' && bassMidi - 12 >= 28) {
          bassNotes.push(bassMidi - 12);
        }
      }

      return {
        bass: bassNotes,
        upper: bestUpper,
        all: [...bassNotes, ...bestUpper]
      };
    },

    // 機能和声ベースのランダムコード進行生成
    generateRandomProgression(length, settings) {
      const pool = this.getActiveChords(settings);
      const tonality = settings.tonality;
      const byFunc = { T: [], SD: [], SDM: [], D: [] };
      pool.forEach(c => {
        if (byFunc[c.func]) byFunc[c.func].push(c);
      });

      const pickFrom = (arr) => arr[Math.floor(Math.random() * arr.length)];
      const tonicId = tonality === 'minor'
        ? (pool.find(c => c.id === 'im7')?.id || pool.find(c => c.id === 'i')?.id)
        : (pool.find(c => c.id === 'IM7')?.id || pool.find(c => c.id === 'I')?.id);

      const transitions = {
        T:   ['SD', 'SD', 'SDM', 'D', 'T'],
        SD:  ['D', 'D', 'SDM', 'T'],
        SDM: ['D', 'T', 'T'],
        D:   ['T', 'T', 'SD']
      };

      const seq = [];
      for (let i = 0; i < length; i++) {
        let chosen = null;
        if (i === 0 && tonicId && Math.random() < 0.65) {
          chosen = pool.find(c => c.id === tonicId);
        } else if (i === length - 1 && byFunc.D.length > 0 && Math.random() < 0.45 && length >= 4) {
          chosen = pickFrom(byFunc.D);
        } else if (seq.length > 0) {
          const prev = seq[seq.length - 1];
          const nextFuncs = transitions[prev.func] || ['T', 'SD', 'D'];
          const candidateFuncs = nextFuncs.filter(fn => byFunc[fn].length > 0);
          if (candidateFuncs.length > 0) {
            const targetFn = pickFrom(candidateFuncs);
            const candidates = byFunc[targetFn].filter(c => c.id !== prev.id);
            chosen = candidates.length > 0 ? pickFrom(candidates) : pickFrom(byFunc[targetFn]);
          }
        }
        if (!chosen) chosen = pickFrom(pool);
        seq.push(chosen);
      }
      return seq;
    },

    // プリセット進行を指定小節数(2/4/8)に合わせて展開
    getPresetProgression(preset, length, settings) {
      const hasSeventh = settings.chordLevels.includes(2);
      const rawIds = (hasSeventh && preset.seq7) ? preset.seq7 : preset.seq;
      const tonality = preset.tonality || settings.tonality;
      const expanded = [];
      for (let i = 0; i < length; i++) {
        const id = rawIds[i % rawIds.length];
        expanded.push(this.getChordById(id, tonality));
      }
      return expanded;
    },

    // ミニ聴音メロディ生成（音高＋リズム）
    generateDictationPhrase(keyPc, tonality, length, difficulty, lowMidi, highMidi) {
      const majorScale = [0, 2, 4, 5, 7, 9, 11];
      const minorScale = [0, 2, 3, 5, 7, 8, 10, 11]; // 和声短音階導音も許可
      const baseScale = tonality === 'minor' ? minorScale : majorScale;

      const scaleNotes = [];
      const chromaticNotes = [];
      for (let m = lowMidi; m <= highMidi; m++) {
        chromaticNotes.push(m);
        if (baseScale.includes(this.mod12(m - keyPc))) {
          scaleNotes.push(m);
        }
      }
      const usable = difficulty === 'chromatic' ? chromaticNotes : scaleNotes;
      if (usable.length === 0) return [];

      // 最初の音はトニック・3度・5度を優先
      const strongDegrees = tonality === 'minor' ? [0, 3, 7] : [0, 4, 7];
      const startCandidates = scaleNotes.filter(m => strongDegrees.includes(this.mod12(m - keyPc)));
      let current = startCandidates.length > 0
        ? startCandidates[Math.floor(Math.random() * startCandidates.length)]
        : usable[Math.floor(usable.length / 2)];

      const midis = [current];
      for (let i = 1; i < length; i++) {
        const idx = usable.indexOf(current);
        let next = current;

        if (difficulty === 'stepwise') {
          // 順次進行中心（±1〜2度）
          const steps = [-2, -1, -1, -1, 1, 1, 1, 2];
          let delta = steps[Math.floor(Math.random() * steps.length)];
          let nextIdx = idx + delta;
          if (nextIdx < 0) nextIdx = Math.min(usable.length - 1, idx + Math.abs(delta));
          if (nextIdx >= usable.length) nextIdx = Math.max(0, idx - Math.abs(delta));
          next = usable[nextIdx];
        } else if (difficulty === 'leaps') {
          // 3度〜6度程度の跳躍あり
          const maxJump = 5;
          const candidates = usable.filter((m, ci) => {
            const dist = Math.abs(ci - idx);
            return dist >= 1 && dist <= maxJump;
          });
          next = candidates.length > 0
            ? candidates[Math.floor(Math.random() * candidates.length)]
            : usable[Math.min(usable.length - 1, Math.max(0, idx + 1))];
        } else {
          // 半音階含む（半音〜完全5度程度）
          const candidates = usable.filter(m => {
            const d = Math.abs(m - current);
            return d >= 1 && d <= 7;
          });
          next = candidates.length > 0
            ? candidates[Math.floor(Math.random() * candidates.length)]
            : current;
        }
        midis.push(next);
        current = next;
      }

      // リズム生成（difficulty === 'chromatic' のときは8分・付点などバリエーションを付与）
      const events = [];
      let t = 0;
      const baseBeat = 0.48;
      for (let i = 0; i < midis.length; i++) {
        let durBeats = 1.0;
        if (difficulty === 'chromatic') {
          const r = Math.random();
          if (i === midis.length - 1) durBeats = 1.4;
          else if (r < 0.30) durBeats = 0.5;
          else if (r < 0.50) durBeats = 1.5;
          else durBeats = 1.0;
        } else {
          durBeats = (i === midis.length - 1) ? 1.25 : 1.0;
        }
        const sec = durBeats * baseBeat;
        events.push({
          midi: midis[i],
          startOffset: t,
          duration: Math.max(0.22, sec * 0.94),
          velocity: i === 0 ? 88 : (i === midis.length - 1 ? 82 : 78)
        });
        t += sec;
      }
      return events;
    }
  };

  // ============================================================================
  // 3. 永続化・バックアップ管理 (STORAGE)
  // ============================================================================
  const STORAGE = {
    createEmptyData() {
      return {
        schemaVersion: APP_CONFIG.SCHEMA_VERSION,
        settings: JSON.parse(JSON.stringify(APP_CONFIG.DEFAULT_SETTINGS)),
        stats: {},        // key -> { attempts, correct, fastCorrect, slowCorrect, streak, totalResponseMs, avgResponseMs, lastAnsweredAt, label, category }
        confusions: {     // category -> { actualKey: { answeredKey: count } }
          degree: {},
          interval: {},
          chord: {}
        },
        history: [],      // 直近100件の回答ログ
        drillPresets: JSON.parse(JSON.stringify(APP_CONFIG.DEFAULT_DRILL_PRESETS)),
        meta: {
          createdAt: Date.now(),
          updatedAt: Date.now(),
          totalSessions: 0
        }
      };
    },

    load() {
      try {
        const raw = localStorage.getItem(APP_CONFIG.STORAGE_KEY);
        if (!raw) return this.createEmptyData();
        const parsed = JSON.parse(raw);
        return this.normalize(parsed);
      } catch (e) {
        console.warn('データ読込に失敗したため初期値を使用します:', e);
        return this.createEmptyData();
      }
    },

    normalize(raw) {
      const base = this.createEmptyData();
      if (!raw || typeof raw !== 'object') return base;
      base.schemaVersion = APP_CONFIG.SCHEMA_VERSION;
      base.settings = Object.assign({}, APP_CONFIG.DEFAULT_SETTINGS, raw.settings || {});
      // 配列型設定の安全チェック
      if (!Array.isArray(base.settings.degreeCustom) || base.settings.degreeCustom.length === 0) {
        base.settings.degreeCustom = APP_CONFIG.DEFAULT_SETTINGS.degreeCustom.slice();
      }
      if (!Array.isArray(base.settings.intervalCustom) || base.settings.intervalCustom.length === 0) {
        base.settings.intervalCustom = APP_CONFIG.DEFAULT_SETTINGS.intervalCustom.slice();
      }
      if (!Array.isArray(base.settings.chordLevels) || base.settings.chordLevels.length === 0) {
        base.settings.chordLevels = [1];
      }
      if (!Array.isArray(base.settings.chordAppSubGroups)) {
        base.settings.chordAppSubGroups = APP_CONFIG.DEFAULT_SETTINGS.chordAppSubGroups.slice();
      }
      if (!Array.isArray(base.settings.chordCustomIds)) {
        base.settings.chordCustomIds = APP_CONFIG.DEFAULT_SETTINGS.chordCustomIds.slice();
      }

      if (raw.stats && typeof raw.stats === 'object') {
        base.stats = raw.stats;
      }
      if (raw.confusions && typeof raw.confusions === 'object') {
        base.confusions = {
          degree: raw.confusions.degree && typeof raw.confusions.degree === 'object' ? raw.confusions.degree : {},
          interval: raw.confusions.interval && typeof raw.confusions.interval === 'object' ? raw.confusions.interval : {},
          chord: raw.confusions.chord && typeof raw.confusions.chord === 'object' ? raw.confusions.chord : {}
        };
      }
      if (Array.isArray(raw.history)) {
        base.history = raw.history.slice(0, 100);
      }
      if (Array.isArray(raw.drillPresets)) {
        base.drillPresets = raw.drillPresets;
      }
      if (raw.meta && typeof raw.meta === 'object') {
        base.meta = Object.assign(base.meta, raw.meta);
      }
      return base;
    },

    save(data) {
      try {
        data.meta.updatedAt = Date.now();
        localStorage.setItem(APP_CONFIG.STORAGE_KEY, JSON.stringify(data));
        return true;
      } catch (e) {
        console.warn('localStorageへの保存に失敗しました:', e);
        return false;
      }
    },

    exportJSON(data) {
      const payload = JSON.stringify(data, null, 2);
      const blob = new Blob([payload], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const d = new Date();
      const pad = n => String(n).padStart(2, '0');
      const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}`;
      a.href = url;
      a.download = `relative-ear-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },

    validateImportJSON(text) {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (e) {
        return { ok: false, error: 'JSONの形式が不正です。' };
      }
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, error: 'オブジェクト形式のJSONではありません。' };
      }
      if (!parsed.settings && !parsed.stats && !parsed.confusions) {
        return { ok: false, error: 'このアプリのバックアップデータではないようです。' };
      }
      return { ok: true, data: this.normalize(parsed) };
    }
  };

  // ============================================================================
  // 4. 弱点優先スケジューラー＆混同マトリクス集計 (SCHEDULER)
  // ============================================================================
  const SCHEDULER = {
    getEmptyStat(label, category) {
      return {
        label,
        category,
        attempts: 0,
        correct: 0,
        fastCorrect: 0,
        slowCorrect: 0,
        streak: 0,
        totalResponseMs: 0,
        avgResponseMs: 0,
        lastAnsweredAt: 0
      };
    },

    // 結果記録: outcome = 'fast' (◎) | 'slow' (△) | 'wrong' (×)
    record(data, info) {
      const { statKey, label, category, outcome, responseMs, confusionCategory, actualLabel, answeredLabel } = info;
      if (!data.stats[statKey]) {
        data.stats[statKey] = this.getEmptyStat(label, category);
      }
      const st = data.stats[statKey];
      st.label = label;
      st.category = category;
      st.attempts += 1;
      const clampedMs = Math.max(50, Math.min(60000, Math.round(responseMs || 0)));
      st.totalResponseMs += clampedMs;
      st.avgResponseMs = Math.round(st.totalResponseMs / st.attempts);
      st.lastAnsweredAt = Date.now();

      if (outcome === 'fast') {
        st.correct += 1;
        st.fastCorrect += 1;
        st.streak += 1;
      } else if (outcome === 'slow') {
        st.correct += 1;
        st.slowCorrect += 1;
        st.streak += 1;
      } else {
        st.streak = 0;
      }

      // 混同マトリクス更新
      if (confusionCategory && actualLabel && answeredLabel) {
        if (!data.confusions[confusionCategory]) {
          data.confusions[confusionCategory] = {};
        }
        const mat = data.confusions[confusionCategory];
        if (!mat[actualLabel]) mat[actualLabel] = {};
        mat[actualLabel][answeredLabel] = (mat[actualLabel][answeredLabel] || 0) + 1;
      }

      // 履歴記録（先頭に追加、最大100件）
      data.history.unshift({
        ts: Date.now(),
        category,
        actual: actualLabel || label,
        answered: answeredLabel || (outcome === 'wrong' ? '誤答' : label),
        outcome,
        responseMs: clampedMs
      });
      if (data.history.length > 100) data.history.length = 100;
    },

    // 弱点スコア計算（大きいほど優先的に出題）
    computeWeight(stat, now, fastThresholdMs) {
      if (!stat || stat.attempts === 0) {
        return 2.6; // 未回答項目は少し優先して網羅
      }
      const accuracy = stat.correct / stat.attempts;
      const slowRatio = stat.slowCorrect / stat.attempts;
      const wrongRatio = 1 - accuracy;
      const hoursSince = Math.min(168, Math.max(0, (now - (stat.lastAnsweredAt || 0)) / 3600000));
      const recencyBonus = Math.log1p(hoursSince) * 0.42;
      const speedPenalty = stat.avgResponseMs > fastThresholdMs ? 0.85 : 0;
      const streakRelief = Math.min(stat.streak, 5) * 0.14;

      const weight = 0.65
        + wrongRatio * 4.2
        + slowRatio * 1.9
        + speedPenalty
        + recencyBonus
        - streakRelief;
      return Math.max(0.25, weight);
    },

    // 復習対象判定
    isReviewCandidate(stat, fastThresholdMs) {
      if (!stat || stat.attempts === 0) return false;
      const acc = stat.correct / stat.attempts;
      return acc < 0.85 || stat.slowCorrect > 0 || stat.streak === 0 || stat.avgResponseMs > fastThresholdMs;
    },

    // 候補配列から出題アイテムを1つ抽選
    pickNext(candidates, getStatKeyFn, data, lastKey = null) {
      if (!candidates || candidates.length === 0) return null;
      if (candidates.length === 1) return candidates[0];

      const mode = data.settings.schedulingMode || 'weakness';
      const threshold = data.settings.fastThresholdMs || 1500;
      const now = Date.now();

      let pool = candidates;
      if (mode === 'review') {
        const rev = candidates.filter(item => this.isReviewCandidate(data.stats[getStatKeyFn(item)], threshold));
        if (rev.length > 0) pool = rev;
      }

      // 直前と同じ問題の連続を可能な限り回避
      if (lastKey !== null && pool.length > 1) {
        const nonDup = pool.filter(item => getStatKeyFn(item) !== lastKey);
        if (nonDup.length > 0) pool = nonDup;
      }

      if (mode === 'random') {
        return pool[Math.floor(Math.random() * pool.length)];
      }

      // 重み付きルーレット選択
      const weights = pool.map(item => this.computeWeight(data.stats[getStatKeyFn(item)], now, threshold));
      const total = weights.reduce((s, w) => s + w, 0);
      let r = Math.random() * total;
      for (let i = 0; i < pool.length; i++) {
        r -= weights[i];
        if (r <= 0) return pool[i];
      }
      return pool[pool.length - 1];
    },

    // 全体サマリー計算
    getSummary(data, categoryFilter = null) {
      const statsArr = Object.values(data.stats).filter(s => !categoryFilter || s.category === categoryFilter);
      let attempts = 0, correct = 0, fast = 0, slow = 0, totalMs = 0;
      statsArr.forEach(s => {
        attempts += s.attempts;
        correct += s.correct;
        fast += s.fastCorrect;
        slow += s.slowCorrect;
        totalMs += s.totalResponseMs;
      });
      return {
        attempts,
        correct,
        fast,
        slow,
        wrong: attempts - correct,
        accuracy: attempts > 0 ? Math.round((correct / attempts) * 100) : 0,
        fastRate: attempts > 0 ? Math.round((fast / attempts) * 100) : 0,
        avgMs: attempts > 0 ? Math.round(totalMs / attempts) : 0
      };
    },

    // 弱点ランキング抽出
    getWeaknessRanking(data, categoryFilter = null, limit = 12) {
      const now = Date.now();
      const threshold = data.settings.fastThresholdMs || 1500;
      return Object.entries(data.stats)
        .filter(([, s]) => s.attempts > 0 && (!categoryFilter || s.category === categoryFilter))
        .map(([key, s]) => ({
          key,
          ...s,
          accuracy: Math.round((s.correct / s.attempts) * 100),
          score: this.computeWeight(s, now, threshold)
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    },

    // 混同マトリクス用データ整形
    getConfusionMatrix(data, confusionCategory) {
      const raw = (data.confusions && data.confusions[confusionCategory]) || {};
      const labelSet = new Set();
      Object.keys(raw).forEach(actual => {
        labelSet.add(actual);
        Object.keys(raw[actual]).forEach(ans => labelSet.add(ans));
      });
      const labels = Array.from(labelSet);
      // 音楽的に自然な順序へ整列
      if (confusionCategory === 'degree') {
        const order = APP_CONFIG.DEGREES.map(d => d.label);
        labels.sort((a, b) => (order.indexOf(a) === -1 ? 99 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 99 : order.indexOf(b)));
      } else if (confusionCategory === 'interval') {
        const order = APP_CONFIG.INTERVALS.map(i => i.short);
        labels.sort((a, b) => (order.indexOf(a) === -1 ? 99 : order.indexOf(a)) - (order.indexOf(b) === -1 ? 99 : order.indexOf(b)));
      } else {
        labels.sort();
      }
      const rows = labels.map(actual => {
        const rowMap = raw[actual] || {};
        let rowTotal = 0;
        labels.forEach(ans => { rowTotal += rowMap[ans] || 0; });
        const cells = labels.map(ans => {
          const count = rowMap[ans] || 0;
          const pct = rowTotal > 0 ? Math.round((count / rowTotal) * 100) : 0;
          return { actual, answered: ans, count, pct, isDiag: actual === ans };
        });
        return { actual, total: rowTotal, cells };
      }).filter(r => r.total > 0);
      return { labels, rows };
    }
  };

  global.APP_CONFIG = APP_CONFIG;
  global.THEORY = THEORY;
  global.STORAGE = STORAGE;
  global.SCHEDULER = SCHEDULER;
})(window);
