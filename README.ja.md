# Panelize

<p align="center">
  <a href="README.md"><strong>English</strong></a> |
  <a href="README.zh-CN.md"><strong>简体中文</strong></a> |
  <a href="README.ja.md"><strong>日本語</strong></a>
</p>

<p align="center">
  <img src="assets/screenshots/promo-en-poster.webp" alt="Panelize デモ：ChatGPT、Claude、Gemini、DeepSeek に一度に質問して回答を並べて比較" width="800">
  <br>
  <a href="https://youtu.be/kCRXBVeXbrA">▶ 高画質の動画を見る</a> · <a href="https://panelize.dev">🌐 panelize.dev</a>
</p>

<p align="center">
  <strong>タブ切り替えをやめて、複数 AI の回答を1画面で比較。</strong>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii"><img src="https://img.shields.io/chrome-web-store/v/iokalaafkmjffolodkkgbbccmofbglii?label=Chrome%20Web%20Store&color=4285F4" alt="Chrome Web Store version"></a>
  <a href="https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii"><img src="https://img.shields.io/chrome-web-store/users/iokalaafkmjffolodkkgbbccmofbglii?color=brightgreen" alt="Chrome Web Store users"></a>
  <a href="https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii"><img src="https://img.shields.io/chrome-web-store/rating/iokalaafkmjffolodkkgbbccmofbglii" alt="Chrome Web Store rating"></a>
  <a href="https://github.com/Manho/Panelize"><img src="https://img.shields.io/github/stars/Manho/Panelize?style=flat" alt="GitHub stars"></a>
  <img src="https://img.shields.io/badge/license-MIT-green.svg" alt="License">
  <a href="https://microsoftedge.microsoft.com/addons/detail/panelize/ngmejfmhbijfhhbaomijdhnanglepeak"><img src="https://img.shields.io/badge/Microsoft%20Edge-Add--ons-0078D7.svg" alt="Microsoft Edge Add-ons"></a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii"><img src="https://img.shields.io/badge/Chrome%20%E3%81%AB%E7%84%A1%E6%96%99%E3%81%A7%E8%BF%BD%E5%8A%A0-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chrome に無料で追加"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/panelize/ngmejfmhbijfhhbaomijdhnanglepeak"><img src="https://img.shields.io/badge/Edge%20%E3%81%AB%E7%84%A1%E6%96%99%E3%81%A7%E8%BF%BD%E5%8A%A0-0078D7?style=for-the-badge" alt="Edge に無料で追加"></a>
</p>

<p align="center">
  <sub>Chrome Web Store 2,000+ ユーザー · 4.9★（14件の評価） · 無料・MIT ライセンス · API キー不要ですぐ利用可能</sub><br>
  <sub>Panelize が役に立ったら、GitHub で ⭐ を付けていただけると他の人にも届きやすくなります。</sub>
</p>

---

## Panelize とは？

Panelize は、1つのプロンプト（テキスト・画像・ドキュメント）を ChatGPT、Claude、Gemini、Grok、DeepSeek などの AI チャットに同時に送り、回答を1つのウィンドウで並べて比較できる無料・オープンソースの Chrome / Microsoft Edge 拡張機能です。標準搭載のプロバイダーは公式サイトをそのまま読み込み、普段のログインを使うため、API キーも追加のサブスクリプションも不要です。

さらに、任意の AI チャットサイト（`Perplexity`、`Mistral Le Chat`、`Poe`、`HuggingChat`、`muse.ai`、`Open WebUI` など）や、ローカル・クラウドの OpenAI 互換 API（CORS 設定不要の `Ollama`、`LM Studio`、`vLLM`、`OpenRouter`、`DeepSeek API`）も自由に追加して並べて比較できます。

**1つのウィンドウで、複数 AI の回答を同時に比較。**

---

## 主な機能

### 🎯 1回の入力で同時送信（送信確認付き）

統一入力欄から、選択した最大12パネル（標準搭載の14プロバイダー：13種類の AI チャット＋Google AI モード、および追加したカスタム AI サイト・API から選択）へ同時に送信できます。プレーンテキストの **Send All** / **Fill** は各パネルへの反映を確認してから入力欄をクリアするため、一部失敗しても下書きが失われず失敗したパネルだけ再試行できます。

### 📎 PDF・ドキュメント・画像の一括添付

**PDF、DOCX、TXT、Markdown、CSV、JSON、YAML、XML、TSV、LOG** や画像を統一入力欄から一度に添付できます。明示的な **Fill → Submit** の確認ステップとパネル単位の **Retry Failed** に対応し、未対応パネルは自動でスキップ、カスタム API パネルではプレーンテキストを自動インライン展開します。詳しくは [PDF・ドキュメント送信ガイド](https://panelize.dev/guides/send-pdf-to-multiple-ai-models/) をご覧ください。

### 📐 22種類のレイアウトとウィンドウ内パネル操作

最大 **12パネル** を表示できる **22種類のレイアウト**（`1×1`–`1×12`、`2×1`–`2×6`、`3×1`–`3×3`、`4×2`、ドラッグで列幅調整可能）に加え、会話を失わずに操作できるパネル管理機能を備えています：
- **ミュート（セッション限定）：** 会話を閉じずに特定のパネルを `Send All` / `Fill` / `Share` の対象から一時除外。
- **最大化＆復元：** 1つのパネルをリロードなしで全画面オーバーレイ表示し、ワンクリックで元に戻せます。
- **リロードなしのドラッグ並び替え：** Chromium ネイティブの `Element.prototype.moveBefore()` により、ライブの iframe やカスタム API 会話を保持したままパネルを並び替え可能（設定画面と自動同期）。
- **タブ / ポップアップのシームレス切替＆Gemini マルチアカウント：** 会話を維持したまま表示モードを切り替えられ、Gemini はパネルごとに `/u/0`–`/u/9` を選択できます。

<p align="center">
  <img src="assets/screenshots/select-layout.png" alt="最大12パネル・22種類のレイアウト選択画面" width="600">
</p>

### 🧩 カスタム AI サイト & OpenAI 互換 API

内蔵プロバイダーの更新を待たずに、使いたい AI をそのまま追加できます：
- **任意の AI サイト・セルフホスト Web UI：** `Perplexity`、`Mistral Le Chat`、`Poe`、`HuggingChat`、`muse.ai`、`Open WebUI`、`LibreChat`、`LobeChat` などの URL を貼り付けて、サイトごとの実行時権限（HTTPS サイトでログイン維持に必要な場合は関連する Cookie 同期オリジン権限を含む）で埋め込み可能。
- **OpenAI 互換 API：** ローカルサーバー（CORS 設定不要の `Ollama`、`LM Studio`、`vLLM`）やクラウド API（`OpenRouter`、`DeepSeek API`、`OpenAI`）に接続し、設定画面での `/models` 取得（モデル一覧の読み込みを押すと保存・有効化前に対象オリジンの権限を要求し、同一オリジンの `/models` エンドポイントへ API キー入力時は `Authorization: Bearer` 付きで問い合わせます）、ストリーミング Markdown / コード表示、画像・テキスト添付、端末内 `IndexedDB` 専用の API キー保存に対応。
- 詳しい手順は [カスタム AI & API セットアップガイド](https://panelize.dev/guides/add-custom-ai-and-api/) をご覧ください。

<p align="center">
  <img src="assets/screenshots/custom-hybrid.png" alt="Panelize ハイブリッド比較：ChatGPT Web、カスタム Perplexity サイト、ローカル Ollama API を並べて比較" width="800">
</p>

### 📸 比較結果を画像として共有

並べた比較結果を1枚の画像（クリップボードへコピー / PNG ダウンロード）として出力できます。プロンプト見出しの編集に対応し、**現在の表示**だけでなく最新プロンプト以降の回答をつなぎ合わせる**回答全体**モードも選べます。

<p align="center">
  <img src="assets/screenshots/share-en.webp" alt="Panelize の共有比較画像の例" width="760">
</p>

### 📚 Prompt Library & 一時チャット

- **Prompt Library：** よく使うプロンプトをカテゴリ・タグ・`{topic}` 変数付きで保存し、JSON でインポート / エクスポート可能。
- **一時チャットの一括切替：** 対応する標準プロバイダー（ChatGPT、Claude、Gemini、Grok、Yuanbao、Google AI Studio）およびカスタム Web AI（Perplexity など）でワンクリック切替。

### 🔒 プライバシーと権限

- **Panelize 運営サーバーなし・トラッキングなし・解析なし：** 中継サーバーやテレメトリは一切なく、MIT ライセンスでソースコードを公開しています。
- **選択した AI サービスへ直接送信：** 入力したプロンプトや添付ファイルは、お使いのブラウザから選択した AI 公式サイトまたは API エンドポイントへ直接送信され、各サービスのプライバシーポリシーと利用規約が適用されます。
- **ブラウザ管理ストレージと端末限定 API キー：** 設定はブラウザ管理ストレージに保存され、ブラウザ同期が有効な場合は一部設定が Chrome Sync で同期されることがあります。Prompt Library とカスタム設定はローカルに保存され、任意のカスタム API キーは**端末内の `IndexedDB` のみに保存**（Chrome Sync 対象外・JSON エクスポート除外、設定先エンドポイント URL および設定画面でモデル一覧を読み込む際の同一オリジン `/models` 検出エンドポイントへの `Authorization: Bearer` ヘッダー送信のみに使用）。
- **オンデマンドのホスト権限と透明な Cookie 処理：** オプションの標準プロバイダーやカスタム AI は、有効化・追加・設定画面でのモデル一覧読み込み時にのみ実行時ホスト権限を要求します（保存前のモデル一覧読み込みでは対象 API オリジンの権限を要求し、同一オリジンの `/models` エンドポイントへ問い合わせます）。認証や Cookie 同期が必要な場合は関連ホスト権限も併せて要求します（Qwen グローバル版の `auth.qwen.ai`、Google AI Studio の `alkalimakersuite-pa.clients6.google.com`、ChatGLM の関連 `http://chatglm.cn/*`、および共有ホスティング以外のサブドメイン HTTPS カスタムサイト向け `http://` または親ドメインワイルドカード `https://*.<domain>/*`・`http://*.<domain>/*`）。`declarativeNetRequest` は埋め込み防止ヘッダーの除去（Chrome 145+ では Panelize 自身のページに限定）とローカル API 向け `Origin` ヘッダー除去に使用します。`cookies` 権限はローカル内のみで2つの限定用途に使用します：① トップレベルの Multi-Panel タブから Grok 自身の `wss://grok.com/*` WebSocket 接続へ既存の `grok.com` セッション Cookie をセッション限定で転送（および Grok の Cookie 同意選択を保持）、② ChatGLM およびユーザー追加の HTTPS カスタムサイト向けに既存トップレベル非 `HttpOnly` Cookie を拡張機能の独立 CHIPS パーティションへ一方向ミラーリングしてログイン状態を維持。Cookie の値は Panelize の設定に保存されず、Panelize 運営サーバーや無関係な第三者へ送信されることは一切ありません。ストア版では GitHub 更新チェックを行いません。詳細は [PRIVACY.md](PRIVACY.md) をご覧ください。

---

## 対応 AI プロバイダー

### 標準搭載プロバイダー（14種：13 AI チャット＋Google AI モード）

基本8種はそのまま利用でき、`*` 付きの6種は**設定**でオンにした際にのみ対象プロバイダーに必要なホスト権限（認証・API・Cookie 同期用の関連オリジンを含む）を要求します。

- ChatGPT
- Claude
- Gemini
- Grok
- DeepSeek
- Kimi
- Doubao
- Google（AI モード / 検索）
- Qwen（中国版）`*`
- Qwen（グローバル版）`*`
- Zhipu (China)`*`
- Z.ai (Global)`*`
- Yuanbao`*`
- Google AI Studio`*`

### + カスタム AI サイト & OpenAI 互換 API

**設定 → カスタム AI を追加**（またはパネルの `+` / `⇄` メニュー内の **カスタム AI を追加 / 他のサービス…**）から追加できます：
- **AI サイト：** `Perplexity`、`Mistral Le Chat`、`Poe`、`HuggingChat`、`muse.ai` など
- **ローカル / セルフホスト Web UI：** `Open WebUI`、`LibreChat`、`LobeChat`、`Dify` など
- **OpenAI 互換 API：** `Ollama`（CORS 設定不要）、`LM Studio`、`vLLM`、`OpenRouter`、`DeepSeek API`、`OpenAI` など — [セットアップガイド ↗](https://panelize.dev/guides/add-custom-ai-and-api/)

<p align="center">
  <img src="assets/screenshots/settings.png" alt="設定とプロバイダー管理画面" width="700">
</p>

---

## インストール

### Chrome Web Store（推奨）

1. [Chrome Web Store ページ](https://chromewebstore.google.com/detail/panelize/iokalaafkmjffolodkkgbbccmofbglii) を開く
2. **Add to Chrome** をクリック
3. インストール後、`Cmd/Ctrl + Shift + E` で Panelize を開く

### Microsoft Edge アドオン

1. [Microsoft Edge Add-ons ページ](https://microsoftedge.microsoft.com/addons/detail/panelize/ngmejfmhbijfhhbaomijdhnanglepeak) を開く
2. **インストール**（**Get**）をクリック
3. インストール後、`Cmd/Ctrl + Shift + E` で Panelize を開く

> **対応ブラウザ：** Panelize は Chrome と Microsoft Edge を公式サポート（Chrome Web Store / Microsoft Edge アドオンで配布）しており、Brave や Arc などの Chromium 系ブラウザでも Chrome Web Store からインストールできます。現在 Firefox 版はメンテナンスしていません。

<details>
<summary><strong>手動インストール（開発者向け）</strong></summary>

1. このリポジトリのソースコードをダウンロード
2. `chrome://extensions/`（または `edge://extensions/`）を開く
3. デベロッパーモードを有効化
4. 「パッケージ化されていない拡張機能を読み込む」でフォルダを選択

</details>

---

## クイックスタート

1. **各 AI サービスへログイン**（通常のブラウザタブで事前ログイン）
2. **`Cmd/Ctrl + Shift + E` を押す**
3. **レイアウトを選ぶ（最大12パネル、または `+` からカスタム AI を追加）**
4. **入力（必要に応じてファイル添付）して送信**（ミュート以外の全パネルへ同時送信）

---

## キーボードショートカット

| 操作 | ショートカット |
|------|----------------|
| Panelize を開く | `Cmd/Ctrl + Shift + E` |
| Prompt Library を開く | `Cmd/Ctrl + Shift + L` |

`chrome://extensions/shortcuts`（または `edge://extensions/shortcuts`）で変更できます。

---

## よくある質問

**ChatGPT、Claude、Gemini に同じ質問を一度にするには？**
→ Panelize をインストールし、`Cmd/Ctrl + Shift + E` で開いてプロバイダーとレイアウトを選び、プロンプトを入力して **Send All** をクリックします。回答はそれぞれのパネルに表示されます。

**無料ですか？API キーは必要ですか？**
→ 無料で、MIT ライセンスです。標準搭載プロバイダーやカスタム AI サイトでは API キーは不要で、普段のアカウントでログインしてそのまま使えます（ChatGPT Plus や Claude Pro などの有料プランも利用可能）。クラウドの OpenAI 互換 API（OpenRouter や DeepSeek API など）を追加する場合のみ API キーを使用します（端末内 `IndexedDB` のみに保存、ローカルの Ollama などはキー不要）。

**PDF やドキュメントを複数 AI に同時送信できますか？**
→ はい。PDF、DOCX、TXT、Markdown、CSV、JSON、YAML、XML、TSV、LOG や画像を統一入力欄に添付し、**Fill → Submit** で確認して送信できます。詳しくは [PDF・ドキュメント送信ガイド](https://panelize.dev/guides/send-pdf-to-multiple-ai-models/) をご覧ください。

**会話を保ったままパネルのミュート・最大化・並び替えはできますか？**
→ はい。各パネルの **Mute** でセッション中の同時送信・共有から除外、**Maximize** でリロードなしの全画面表示、ヘッダーのドラッグで `Element.prototype.moveBefore()` によるリロードなし並び替えが可能です。

**なぜ `cookies` やヘッダー変更の権限が必要なのですか？**
→ 埋め込み表示のために `declarativeNetRequest` でフレーム制限ヘッダーを除去（Chrome 145+ では Panelize ページ内のみ）し、ローカル API 向けに `Origin` ヘッダーを除去するためです。また `cookies` 権限はローカル内でのみ、トップレベルの Multi-Panel タブから Grok 自身の `wss://grok.com/*` WebSocket 接続へのセッション限定 Cookie 転送（および Grok の Cookie 同意保持）と、ChatGLM / ユーザー追加 HTTPS カスタムサイトのトップレベル非 `HttpOnly` Cookie 一方向ミラーリングに使用します。Cookie の値は Panelize の設定に保存されず、Panelize 運営サーバーや無関係な第三者へ送信されることは一切ありません。詳細は [PRIVACY.md](PRIVACY.md) をご覧ください。

**AI 各社の利用規約（ToS）に違反しませんか？**
→ Panelize は独立したオープンソースプロジェクトであり、いずれの AI プロバイダーとも提携・承認関係にありません。ブラウザ上で各社の公式サイトをご自身のログインで開き、送信操作時のみプロンプトを送信します。利用規約は各社で異なり変更される場合もあるため、ご利用になるサービスの規約をご自身でご確認ください。

**ChatHub や ChatALL との違いは？**
→ ChatHub や ChatALL は複数のモデルを1つのチャット画面にまとめます。Panelize は各社の公式サイトをそのまま表示するため、プラン、モデル選択、チャット履歴は各アカウントに残りつつ、カスタム AI サイトや OpenAI 互換 API パネルも並べて比較できます。

## トラブルシューティング

**ログイン画面が表示される場合**
→ 先に通常タブで対象サービスへログインし、Panelize を再読み込みしてください（Qwen グローバル版は設定で `chat.qwen.ai` と `auth.qwen.ai` の両方を許可する必要があります）。

**ショートカットが動作しない場合**
→ `chrome://extensions/shortcuts` で競合を確認してください。

**サポートが必要な場合**
→ [Issue を作成](https://github.com/Manho/Panelize/issues)

---

## コントリビューション

コントリビューション歓迎です。

- 🐛 バグ報告
- 💡 機能提案
- 🌍 翻訳の改善
- 🔧 Pull Request

---

## サポート

Panelize は無料でオープンソースのプロジェクトです。お役に立ちましたら、[コーヒーをおごる ↗](https://www.creem.io/product/prod_251L781OFoY218MIE84jx1) から継続的な開発をご支援いただけます。

---

## License

MIT License。詳細は [LICENSE](LICENSE) を参照してください。
