/**
 * 実録ピアノ・マルチサンプル設定ファイル
 * assets/piano/ に音源ファイルを配置した際の命名規則・音域・ベロシティレイヤーをここで管理します。
 * ファイルが存在しない場合や読込失敗時は、自動的に高品質フォールバック合成エンジンで動作します。
 */
window.PIANO_SAMPLES_CONFIG = {
  // 起動時にローカル音源の自動検出を行うか（false にすると内蔵合成のみ使用し404を出さない）
  autoDetect: true,

  // 音源フォルダの相対パス（末尾スラッシュ必須）
  basePath: 'assets/piano/',

  // 優先して探す拡張子（iOS Safari互換性の高い mp3 / m4a を先頭に）
  extensions: ['mp3', 'm4a', 'wav'],

  // 同時並列フェッチの上限（モバイル回線やiOS Safariでの安定性確保）
  maxConcurrentLoads: 4,

  // ピッチシフト補完を許可する最大半音距離（これを超える場合は最寄り音を使うが警告なし）
  maxPitchShiftSemitones: 7,

  // ベロシティレイヤー定義（minVel / maxVel は MIDIベロシティ 1〜127）
  // 接尾辞パターンを順に確認するため、mf だけ置いても pp/mf/ff を全部置いても自動認識します
  velocityLayers: [
    { id: 'pp', suffix: '_pp', centerVel: 42,  minVel: 1,  maxVel: 62 },
    { id: 'mf', suffix: '_mf', centerVel: 82,  minVel: 63, maxVel: 102 },
    { id: 'ff', suffix: '_ff', centerVel: 114, minVel: 103, maxVel: 127 }
  ],

  // ファイル名にレイヤー接尾辞が無い場合（例: C4.mp3）にどのレイヤーとして扱うか
  plainFileLayerId: 'mf',

  // 標準の3〜4半音おきマルチサンプル音一覧（17音：C2〜C6）
  // # はURLで問題になりやすいため s を使用（Ds=D#, Fs=F#, As=A#）
  // 独自ファイル名を使いたい場合は file プロパティに 'C4_custom' 等（拡張子除く）を指定可能
  notes: [
    { name: 'C2',  midi: 36 },
    { name: 'Ds2', midi: 39 },
    { name: 'Fs2', midi: 42 },
    { name: 'A2',  midi: 45 },
    { name: 'C3',  midi: 48 },
    { name: 'Ds3', midi: 51 },
    { name: 'Fs3', midi: 54 },
    { name: 'A3',  midi: 57 },
    { name: 'C4',  midi: 60 },
    { name: 'Ds4', midi: 63 },
    { name: 'Fs4', midi: 66 },
    { name: 'A4',  midi: 69 },
    { name: 'C5',  midi: 72 },
    { name: 'Ds5', midi: 75 },
    { name: 'Fs5', midi: 78 },
    { name: 'A5',  midi: 81 },
    { name: 'C6',  midi: 84 }
  ],

  // 自動検出時に最初に確認する代表プローブ音（ここが無ければ全ファイル走査をスキップして高速起動）
  probeNoteName: 'C4',

  // サンプル固有のチューニング補正（セント単位、必要な場合のみ追記）
  detuneCents: {},

  // 全体ゲイン補正（実録サンプルの音量が小さい/大きい場合に調整）
  masterSampleGain: 1.0,

  // リリース時の自然な減衰時間（秒）
  releaseSeconds: 0.42
};
