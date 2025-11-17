# Anonote

TypeScript/Express 製の極小 BBS です。匿名投稿、管理者ログイン、IP ブロック、カスタム絵文字、リアクションなど Flask 版で提供していた機能をそのまま引き継ぎつつ、バックエンドを完全に TypeScript 化しました。

## 主な機能
- 匿名投稿 + 管理者投稿（最大 1000 件。超過分は FIFO で削除）
- 返信・リノート風投稿
- 管理者ログイン / ログアウト・投稿削除
- IP ブロックと解除
- カスタム絵文字アップロード（`static/emojis` に保存）
- 投稿へのリアクション（Cookie で 1 投稿 1 リアクション）
- CSRF 対策（`csurf`）とセッションログイン

## 技術スタック
- Node.js 18+ / TypeScript 5
- Express 4 + Nunjucks（テンプレートは既存の Jinja2 風レイアウトを再利用）
- TypeORM + SQLite（`instance/anonote.sqlite`）
- connect-sqlite3 によるセッション永続化
- multer による画像アップロード

## 環境変数
`.env` に設定するか、直接環境変数を与えてください。

| 変数名 | 必須 | 説明 |
| --- | --- | --- |
| `PORT` | 任意 | HTTP ポート（既定: `5000`） |
| `SESSION_SECRET` | 推奨 | セッション署名キー。未設定時は `SECRET_KEY`、さらに未設定ならランダム生成 |
| `SECRET_KEY` | 推奨 | CSRF 等で使用。Flask 版互換 |
| `ADMIN_USERNAME` | 推奨 | 初回起動時に作成される管理者ユーザー名（10 文字以内） |
| `ADMIN_PASSWORD` | 推奨 | 上記ユーザーの平文パスワード（bcrypt でハッシュ化され保存） |
| `DATABASE_FILE` | 任意 | SQLite ファイル名（既定: `anonote.sqlite`） |
| `TRUST_X_FORWARDED_FOR` | 任意 | `true/1/yes` のいずれかで `X-Forwarded-For` を信頼 |

`.env.example` をコピーして編集するとスムーズです。

起動時に `ADMIN_USERNAME` と `ADMIN_PASSWORD` が設定されていれば管理者アカウントを自動作成します。どちらかが欠け、かつ管理者が一人も存在しない場合は警告のみが表示されます。

## セットアップ
```bash
npm install
npm run dev
```
- 開発時は http://localhost:5000 にアクセス
- 本番起動は `npm run build && npm start`

## データディレクトリ
- `instance/anonote.sqlite`: アプリ本体の SQLite DB
- `instance/sessions.sqlite`: セッションストア
- `static/emojis`: 管理画面からアップロードした絵文字ファイル

## 既知の注意点
- セッション Cookie を HTTPS で運用する場合は `NODE_ENV=production` とリバースプロキシの設定を忘れずに。
- `TRUST_X_FORWARDED_FOR` を有効にする際はプロキシ経路を信頼できることを確認してください。
- アップロード画像の上限は 200 KB です。必要に応じて `src/server.ts` の `multer` 設定を調整してください。

## 旧 Flask 版について
`app.py` や `requirements.txt` は互換性維持のため残していますが、バックエンドは TypeScript 実装が正と考えてください。Flask 版はサポート対象外です。
