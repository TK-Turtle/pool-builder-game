# 技術選定書（Civ × バンサバ 3D・AI完結開発＆パッケージング最適化版）

> 最終更新：2026-12-13（GDD v1.4「Civ × バンサバ 3D本製造ビジョン」およびローカル実行環境 `Node v22.19.0 / npm 10.9.3` 準拠）
> 対象プロジェクト：LINK ARENA / 資源覇権の軍事コンサル（`pool-builder-game`）
> 前提方針：**実装・自動テスト・画面検証・BOOTH/SteamパッケージングまでをAIエージェント（Antigravity）が追加ランタイムなしで一貫実行できること**を最優先とする。
> 関連ドキュメント：[GDD v1.4](game_design_doc.md) / [v1.0バランス＆E2Eレポート](prototype_balance_report.md) / [ML自動バランス調整計画](ml_balance_plan.md) / [宣伝・リリース戦略](marketing_strategy.md)

---

## 1. ローカル実行環境と設計方針

ローカルPC環境（2026-12-13確認済み）：
- **導入済み**：`Node.js v22.19.0` / `npm v10.9.3` / `git` / `gh CLI` / `Python`
- **未導入**：Rust（Cargo）、.NET SDK、Godot、Unity

この端末で即座に開発・テスト・`.exe`/`.zip` パッケージングまで完走するため、以下を確定方針とする。

1. **100%テキスト＆CLI完結（GUIエディタ不要）**：3D大陸マップ・3Dキャラ/要塞・UI・ビルド設定まですべて TypeScript / JSON / CSS で記述。
2. **Node.js v22 + npm のみで完結**：Rust/MSVC不要の **Electron + `electron-builder`** を採用し、`npm install` だけで Windows 配布パッケージまで生成。
3. **検証母艦（ルート `index.html`）との完全共存**：本製造コードは **`app/`** ディレクトリに独立配置し、v1.0プロトタイプ（ルート `index.html`・`scripts/balance_sim.mjs`・`scripts/e2e_test.py`）を壊さず維持する。
4. **3Dマップ（Civ）× 3D見下ろし戦闘（バンサバ）の単一エンジン統合**：**Three.js（WebGL2）** 1つで「3Dヘックス大陸マップの領土塗り替え＆設備建築」と「18秒3D見下ろしセミオート戦闘」をシームレスに描画する。
5. **コード生成3Dアセット ＋ `.glb` 差し替え両対応**：初期は Three.js のプロシージャル幾何学／ボクセル構成で即座に立体モデルを量産し、後から Blender / MagicaVoxel 製の `.glb`（glTF）モデルへそのまま差し替え可能にする。

---

## 2. 確定技術スタック

| レイヤー | 確定採用技術 | 採用理由 |
| :--- | :--- | :--- |
| **言語・型検査** | **TypeScript（strict）** | 変更のたびに `tsc --noEmit` で型バグを即検知 |
| **ビルドツール** | **Vite** | 高速HMR。Web試遊版・BOOTH版・Steam版を環境変数フラグで出し分け |
| **コアロジック** | **純粋 TypeScript（`app/src/core/`）** | 描画・DOM非依存。v1.0の `BALANCE_CONFIG`・Mulberry32 PRNG をそのまま引き継ぎ、Vitest / Node v22 で高速ヘッドレス検証 |
| **3Dレンダラ** | **Three.js（WebGL2）** | Civ風3Dヘックス大陸マップ（領土塗り替え・設備3Dモデル）と18秒見下ろし3D戦闘を単一エンジンで描画。外部GUI不要 |
| **編成・内政・HUD UI** | **React 19 + CSS Modules** | 高密度なデッキ構築・闇市・スパイ工作・ツールチップUIを型安全に高速構築 |
| **サウンド** | **Web Audio API（プロシージャルSE）＋ 外部音声差し替え対応** | 初期はコード生成シンセSEで無音を即解消し、後から `.ogg` / `.mp3` を配置するだけで差し替え可能 |
| **多言語対応（i18n）** | **型安全JSON辞書（`app/src/data/locales/`）** | `ja` / `en` / `zh-CN` を初期設計から分離し、Steam海外展開へ直結 |
| **自動テスト** | **Vitest** | コアロジック単体テスト・フリーズ/NaN検知・バランス回帰テストを `npm test` で自動実行 |
| **デスクトップ化・配布** | **Electron + `electron-builder`** | WindowsポータブルZIP（BOOTH用）・unpackedフォルダ（Steam用）をワンコマンド出力。Chromium固定で環境差異ゼロ |
| **Steam連携（本リリース時）** | **`steamworks.js`**（ビルド済みN-APIバイナリ） | コンパイラ不要で導入可能。Steam実績・Steam Auto-Cloud・Steam Deck判定に対応 |

---

## 3. ディレクトリ構成

```text
pool-builder-game/
├── index.html                      # 【維持】v1.0 プロトタイプ（検証母艦 / GitHub Pages）
├── scripts/                        # 【維持】v1.0 balance_sim.mjs / e2e_test.py
├── docs/                           # GDD v1.4 / 技術選定書 / 宣伝戦略書 / バランスレポート
└── app/                            # 【新規】本製造（Civ × バンサバ 3D / BOOTH & Steam版）
    ├── package.json
    ├── vite.config.ts
    ├── tsconfig.json
    ├── index.html
    ├── electron/
    │   ├── main.cjs                # Electronメインプロセス（ウィンドウ・フルスクリーン・Steam初期化）
    │   └── preload.cjs             # 安全なIPCブリッジ（セーブ・設定・プラットフォーム情報）
    ├── src/
    │   ├── data/                   # v1.0から引き継ぐ BALANCE_CONFIG / catalog / locales
    │   ├── core/                   # 【純粋TS】決定論RNG・状態遷移・内政・戦闘物理シム
    │   ├── engine3d/               # 【Three.js】3Dヘックス大陸マップ ＆ 3D見下ろし戦闘シーン
    │   ├── audio/                  # Web Audio プロシージャルSE / BGM管理
    │   ├── ui/                     # 【React】編成・闇市・国家拡充・HUD・デバッグUI
    │   ├── platform/               # Web / BOOTH / Steam のセーブ・実績・入力差分吸収
    │   └── main.tsx
    ├── tests/                      # Vitest 自動テスト
    └── release/                    # パッケージ出力先（.gitignore対象）
        ├── booth/                  # BOOTH配布用ポータブルZIP
        └── steam/                  # Steam Depotアップロード用ビルド
```

---

## 4. ビルド＆パッケージングコマンド（`app/` 内）

| コマンド | 用途 | 出力 |
| :--- | :--- | :--- |
| `npm run dev` | ブラウザ開発サーバ起動 | `http://localhost:5173` |
| `npm run electron:dev` | Electronウィンドウで直接起動確認 | ローカルデスクトップ実行 |
| `npm run typecheck` | TypeScript厳格型チェック | エラー0確認 |
| `npm test` | Vitest単体・ロジック回帰テスト | 全PASS確認 |
| `npm run build:web` | Web試遊版ビルド | `app/dist/` |
| `npm run package:booth` | **BOOTH初期リリース用パッケージ生成** | `app/release/booth/LinkArena-*-win-x64.zip` |
| `npm run package:steam` | **Steam本リリース用パッケージ生成** | `app/release/steam/win-unpacked/` |

---

## 5. 本製造フェーズ計画

1. **Phase A（基盤構築＆BOOTHパッケージング疎通）**：`app/` に Vite + React + Three.js + Electron + Vitest を構築し、3Dヘックス大陸マップ＆3D戦闘プレビューが動く状態で `npm run package:booth`（Windows `.exe` / `.zip` 生成・起動）まで疎通確認する。
2. **Phase B（v1.0 コアロジック完全移植）**：`index.html` v1.0 の `BALANCE_CONFIG`・28種サプライ・3陣営・3設備・スパイ工作・領土奪取を `app/src/core/` へ完全移植し、Vitestで再現性を保証。
3. **Phase C（Civ 3Dマップ × バンサバ 3D戦闘 本実装）**：領土購入・奪取で3D大陸タイルが陣営色に塗り替わり、生産設備が3D建築として建ち、戦闘ボタンで戦場へズームインする本製造体験を完成させる。
4. **Phase D（BOOTH初期リリース）**：SE/BGM・チュートリアル・セーブ機能・フルスクリーン設定を整え、`npm run package:booth` でBOOTH公開。
5. **Phase E（Steam本リリース＆Next Fest）**：`steamworks.js`（実績・Auto-Cloud）・ゲームパッド/Steam Deck操作・日英中ローカライズ・Steam Demoビルドを統合してリリース。
