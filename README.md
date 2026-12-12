# Pool Builder Game（LINK ARENA v1.0 — 資源覇権の軍事コンサル）

「ロックマンエグゼのカスタム画面サイクル × ハートオブクラウン／ドミニオンのデッキ構築＆覇権レース × バンサバ風セミオート見下ろしアクション」を融合させ、**資源を巡る国家間戦争で軍事コンサルタントとして陣営を選び、領土と生産設備を拡充して勝利を目指す**非カード型対戦ゲームのブラウザ・プロトタイプ完成版（v1.0）です。

- **スマホ／PC試遊URL（GitHub Pages）**：https://tk-turtle.github.io/pool-builder-game/

## 遊び方（3ステップ）

1. **編成（⚙️）**：ランダム提示からオート武器・パッシブを装着し、使い切り枠に戦闘スキル／スパイ工作／国家戦略スキルをセットします。メイン武器と同色または⚪白はリンクで追加装着できます。
2. **18秒戦闘（⚔️）**：ドラッグまたは `WASD`／矢印キーで移動するセミオート戦闘。キーボード `1〜6` でスキル発動、`P` または `Esc` でポーズできます。HPが0になると所持金の35%（最低2G・上限8G）をロストします。
3. **内政・闇市・専属契約（🏰 / 🛒 / ✨）**：8Gで1国と専属契約＆神の洗礼を結び、生産設備（採掘場・兵器廠・神殿）と領土を拡充して**先に20覇権点**へ到達すれば勝利です。

## 検証・デバッグ機能（v1.0 検証母艦）

- **シード固定による試合再現**：URLに `?seed=12345` を付与すると、初期山・市場・敵出現・CPU行動が同一シードで再現されます。
- **CPU難易度切替**：ヘッダーの `🤖 標準` / `🔥 強敵` ボタン（または `?diff=hard`）で切り替え可能です。
- **軽量デバッグパネル**：URLに `?debug=1` を付与するか、ヘッダータイトルを5回連続クリックすると開閉します（`+10G` / `信仰+5` / `全設備+1` / `無敵切替` / `任意カード提示追加` / `シード指定リスタート` / `BALANCE_CONFIG JSON出力`）。
- **試合テレメトリJSON出力**：決着モーダルの「📊 検証JSONをコピー」「💾 JSON保存」から、ラウンド別推移・購入履歴・山分類を含むJSONを出力できます。

## 自動検証コマンド

```bash
# 1. index.html 内スクリプトの構文チェック
node -e "const fs=require('fs');const m=fs.readFileSync('index.html','utf8').match(/<script[^>]*>([\s\S]*?)<\/script>/);fs.writeFileSync('/tmp/check.js',m[1]);" && node --check /tmp/check.js

# 2. バランスシミュレーション実行（対CPU標準600戦・強敵300戦・対称PvP660戦）
node scripts/balance_sim.mjs

# 3. ヘッドレスChromium E2Eテスト実行（要 chromium / python3-websockets）
python3 scripts/e2e_test.py
```

## リポジトリ構成

- `index.html`：単一HTMLプレイアブル・プロトタイプ完成版（v1.0）
- `docs/game_design_doc.md`：**総合ゲームデザインドキュメント（GDD v1.4）** — v1.0確定ルール・数値仕様・第9章プロトタイプ完成定義
- `docs/prototype_balance_report.md`：v0.7 → v1.0 バランスシミュレーション比較＆E2E検証レポート
- `scripts/balance_sim.mjs`：`index.html` の `BALANCE_CONFIG` を直接読み込むヘッドレスバランスシミュレータ
- `scripts/e2e_test.py`：ヘッドレスChromiumによる全機能E2E自動テスト
- `docs/brainstorming_log.md` / `docs/concept_summary.md` / `docs/mvp_spec.md` / `docs/ml_balance_plan.md`：設計履歴・初期仕様・バランス検証計画
