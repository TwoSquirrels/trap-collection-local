# trap-collection-local

[traPtitech/trap-collection-launcher](https://github.com/traPtitech/trap-collection-launcher) をベースに、公式エディション機能を残したまま `config_local.json` で独自のローカルエディションを定義・起動できるように改造したランチャーです。

## 本家からの変更点

- 本家の設定ファイル（`config.json`）とは別に `config_local.json` を読み込み、定義したローカルエディションをエディション選択画面に並べて表示します。本家の `config.json` には書き込まないため、本家ランチャーと共存できます。
- ローカルエディションを選ぶと、ログインやダウンロードを通らず直接ゲーム選択画面へ遷移します。オフライン環境でもエディション一覧からローカルエディションを選択できます。
- ローカルエディションの `games` には、自作ゲームの定義オブジェクトと、本家 `config.json` にダウンロード済みゲームの `version.id`（文字列）を混在できます。
- ローカルゲームの定義では、展示に不要な項目（`id`・`createdAt`・`description`・`version`・各 `updateAt`）を省略できます。ポスター画像・背景動画・実行ファイルには絶対パスと `contents/` 基準の相対パスの両方を指定できます。
- 背景動画（`video`）が未指定のゲームでは、ポスター画像を背景に表示します。
- ローカルの画像・動画をカスタムプロトコル `local-media://`（動画の `Range` リクエスト対応）で配信します。配信対象は `config.json` と `config_local.json` に登録された `poster` と `video` のパスのみに制限しています。
- Windows の `app` 起動を PowerShell 経由から直接 `spawn` に変更し、`.exe` に加えて `.bat`・`.cmd` の起動に対応しました。起動に失敗した場合はエラーをログに出力し、最小化したランチャーを復帰させます。
- 公式版への自動更新（`updateElectronApp`）を停止しました。
- ローカルエディション選択中のサイドバーには、プロダクトキー確認の代わりに `config_local.json` の変更を即座に反映する「再読み込み」を表示します。

## `config_local.json` の設定

### 保存場所

本家の `config.json` と同じユーザーデータフォルダーに置かれます。初回起動時に既定値が入ったファイルが自動で作成されます。

- Windows: `%AppData%\trap-collection\config_local.json`
- macOS: `~/Library/Application Support/trap-collection/config_local.json`

環境変数 `LOCAL_STORE_NAME` を設定している場合は `<値>.json` が読み込まれます。

### 記述例

```json
{
  "localEditions": [
    {
      "name": "展示ゲームセット",
      "games": [
        "本家config.jsonにあるゲームのversion.id（任意）",
        {
          "name": "サンプルゲーム",
          "description": "ゲームの説明文",
          "version": { "name": "v1.0.0" },
          "poster": { "path": "D:/my-games/game1/poster.png" },
          "video": { "path": "D:/my-games/game1/video.mp4" },
          "info": {
            "type": "app",
            "entryPoint": "D:/my-games/game1/game.exe"
          }
        }
      ]
    }
  ]
}
```

### 各項目の仕様

`localEditions` はエディションの配列です。各要素には `name`（必須）・`id`（任意）・`games`（必須）を指定します。`games` に文字列を書いた場合は本家 `config.json` の `gameInfo` から一致する `version.id` を参照し、オブジェクトを書いた場合は以下の項目でローカルゲームを定義します。

| 項目                                                                         | 必須                 | 内容                                                              |
| ---------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------- |
| `name`                                                                       | 必須                 | ゲームタイトル                                                    |
| `poster.path`                                                                | 必須                 | ポスター画像のパス（絶対パス、または `contents/` からの相対パス） |
| `info.type`                                                                  | 必須                 | 起動種別（`app`・`jar`・`url`）                                   |
| `info.entryPoint`                                                            | `app` / `jar` で必須 | 実行ファイルのパス（絶対パス、または `contents/` からの相対パス） |
| `info.url`                                                                   | `url` で必須         | Electron ウィンドウで開く URL                                     |
| `description`                                                                | 任意                 | ゲームの説明文（省略時は空文字）                                  |
| `version.name`                                                               | 任意                 | スライダー上に表示するバージョン表記（省略時は空文字）            |
| `version.id`                                                                 | 任意                 | ゲームの識別子（省略時は自動で割り当て）                          |
| `video.path`                                                                 | 任意                 | 背景動画のパス（省略時はポスター画像を背景表示）                  |
| `id`・`createdAt`・`version.description`・`version.createdAt`・各 `updateAt` | 任意                 | 本家 `config.json` との互換用フィールド（省略可能）               |

ローカルゲームのオブジェクト定義では、`poster.path`・`video.path`・`info.entryPoint` の相対パスはいずれも `contents/` 基準で解決します（`contents/` は `config_local.json` と同じフォルダー配下にあります）。文字列で指定した本家 `config.json` 由来のゲームは、本家と同様に `contents/games/<version.id>/dist/` 基準のまま動作します。

## 開発とビルド

### 依存パッケージの導入

```bash
npm i
```

### 開発起動

```bash
npm run start
```

### ポータブル版のビルド

```bash
npm run package
```

Windows では `out/trap-collection-win32-x64/` に実行ファイル一式が出力されます。別 PC へ持ち運ぶ場合は、このフォルダーごとコピー（または zip で圧縮して展開）し、中の `trap-collection.exe` を実行します。あわせて、別 PC 側の `config_local.json` とその中で指定したゲームデータも配置します。

### インストーラーの作成

```bash
npm run make
```

`out/make/` 配下にインストーラーが出力されます。
