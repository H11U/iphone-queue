# Loudness Queue

Loudness Queueは、iPhoneへAirDropしたWAVを「ファイル」アプリから取り込み、端末内だけで保存・解析・再生するPWAです。大きい曲だけを下げる片方向ノーマライズを行い、静かな曲は増幅しません。

## 目的

- WAVをサーバーへ送信しない
- OPFSへWAV原本を保存し、IndexedDBへメタデータとLUFS結果を保存する
- 初回だけIntegrated LUFSを解析し、同一SHA-256では再解析を避ける
- YouTube風の即席キューで、追加、次に再生、今すぐ再生、並べ替え、連続再生を行う

## 対応環境

- iOS 17.5以上のSafari/WebKit
- ホーム画面へ追加したPWA
- 通常ブラウズモード
- デスクトップSafari、Chrome、Firefoxの基本操作

プライベートブラウズでは永続保存を保証しません。検出できる場合は画面上部に警告を表示します。

## 対応WAV形式

- RIFF/WAVE、リトルエンディアン
- mono、stereo
- PCM 16-bit、24-bit、32-bit integer
- IEEE Float 32-bit
- WAVE_FORMAT_EXTENSIBLEのPCM/Float32
- 未知チャンクと奇数サイズチャンクのパディング

非対応: 3ch以上、圧縮WAV、ADPCM、A-law、mu-law、RF64、64-bit float、壊れたチャンク構造。

## ラウドネス調整

基準は `-14 LUFS` 固定です。再生時のゲインは毎回以下で計算します。

```ts
Math.min(0, -14.0 - integratedLUFS);
```

正のゲインは適用しません。コンプレッサー、リミッター、再エンコード、WAV原本の書き換えも行いません。

## ローカル保存

OPFS:

```text
OPFS/
├── tracks/
│   └── <track UUID>.wav
└── temp/
```

IndexedDB:

- `tracks`: 登録中の曲。Integrated LUFSはここにも保存するため、削除済み曲用キャッシュを消しても登録曲の調整は残ります。
- `analysisCaches`: 削除済み曲を再取り込みした時の解析省略用キャッシュ。
- `queueState`: 即席キュー、現在曲、再生位置、リピート状態。
- `settings`: 表示、削除確認、画面維持などの設定。

キャッシュ再利用条件は、ファイル全体のSHA-256、`analysisVersion`、`measurementProfileId` の3つがすべて一致する場合だけです。ファイル名、サイズ、更新日時、曲の長さ、Track IDは条件に含めません。

## 削除の違い

- 曲削除: OPFS内WAVとTrackRecordを削除し、削除前のLUFS結果はAnalysisCacheへ残します。
- キューを空にする: QueueItem、currentItemId、currentTimeSecondsだけを削除します。曲は消えません。
- 解析キャッシュ削除: AnalysisCacheRecordだけを削除します。登録曲、WAV、登録曲のLUFS、キュー、設定は消えません。
- すべてのアプリデータを削除: 二段階確認後にOPFS、Track、AnalysisCache、QueueState、Settings、一時ファイルを削除します。

## LUFS解析

`vendor/libebur128` にlibebur128 v1.2.6のソースとMITライセンスを同梱しています。

WASMビルド:

```bash
pnpm build:wasm
bash scripts/verify-wasm.sh
```

このリポジトリの解析Facadeは `public/wasm/libebur128.js` と `public/wasm/libebur128.wasm` が存在する場合にWorker内でロードします。WASM成果物が無い場合は、端末内の簡易エネルギーメーターへフォールバックします。フォールバックは6dB差などの相対挙動確認用で、EBU R 128準拠の完了扱いにはしません。

この作業環境ではEmscripten `emcc` が未導入のため、WASM再ビルドは未実行です。

## 開発

```bash
pnpm install
pnpm dev
pnpm build
pnpm test
pnpm lint
pnpm format:check
pnpm verify
```

本番ビルドは `dist/` へ静的出力します。サブパス配置に対応するためViteの `base` は `./` です。HTTPSで配信してください。

## GitHub Pages

`.github/workflows/pages.yml` は `pnpm install`、`pnpm build`、`dist/` の静的配信だけを行います。WAVや利用状況をActionsへ送信する処理はありません。

## PWA

- `display: standalone`
- iPhone safe area対応
- Vite PWAによるService Workerとアプリシェルのプリキャッシュ
- HTML、JS、CSS、Worker、WASM、アイコンを同一オリジンの静的資産として扱う
- Service Workerのキャッシュ削除はアプリシェルだけを対象にし、OPFSとIndexedDBは削除しません

## テスト

単体テスト:

- ゲイン計算
- インクリメンタルSHA-256
- WAVパーサー
- 解析キャッシュキー
- キュー操作

E2E:

- PlaywrightでPWAシェル起動を確認するテストを用意しています。ブラウザバイナリの有無に依存します。

## iPhone実機テスト手順

1. HTTPSサイトをSafariで開く
2. ホーム画面へ追加
3. PWAとして起動
4. ファイルアプリから複数WAVを追加
5. LUFS解析完了を確認
6. 大きい曲だけ減衰することを確認
7. 静かな曲が増幅されないことを確認
8. 即席キューを作成
9. 前面で連続再生
10. 画面ロック中の再生
11. ロック中の次曲切り替え
12. コントロールセンター操作
13. AirPods操作
14. PWA終了後のキュー復元
15. オフライン起動
16. 解析キャッシュ削除後も曲が残る
17. 同名の別ミックスが再解析される
18. 完全に同じファイルがキャッシュヒットする
19. ストレージ容量表示
20. すべてのデータ削除

## 既知の制限

- iOSのバックグラウンド中の次曲自動開始、Bluetooth、AirPods、コントロールセンター操作は実機確認が必要です。
- Emscriptenが無い環境ではlibebur128 WASMを再生成できません。
- WASM成果物が未配置の場合、LUFS解析はローカル簡易フォールバックです。
- OPFS非対応ブラウザではIndexedDB Blobフォールバックで基本操作を維持しますが、正式な保存先としてはOPFS対応環境を優先します。

## ライセンス

アプリ本体はプロジェクト所有者の扱いです。libebur128はMIT Licenseで、`vendor/libebur128/COPYING` と `public/licenses/libebur128-MIT.txt` に同梱しています。
