# Project Abyss プロトタイプ (Babylon.js + Electron)

`doc.md` の仕様をもとにした 3D ローグライクのプロトタイプです。

実装済み要素:

- BSP + MST + ループ追加のプロシージャルダンジョン生成
- 敵追跡にA*経路探索を利用したナビゲーション
- A*経路の短期キャッシュ（goal単位再利用 + LRU/TTL）
- FPS操作、通常攻撃 / スキル / アルティメット / 回避（スタミナ制）
- 5武器（剣 / 大剣 / 短剣 / 弓 / 魔法杖）ごとの挙動分離
- 武器別の専用SE（通常/スキル/アルティメット/切替）
- 敵FSM（待機 → 索敵 → 追跡 → 攻撃 → 逃走）
- プレイヤー行動に応じた敵の遠距離重み適応
- 5階層進行と階層スケーリング（`base * (1 + floor * 0.3)`）
- ミニマップ、体力/スタミナ、クールダウン、バフ、AI進化ログ

## セットアップ

```bash
npm install
```

## 開発起動

```bash
npm run dev
```

## 操作

- 移動: `WASD`
- 通常攻撃: `左クリック`
- 回避: `Shift`
- スキル: `E`
- アルティメット: `Q`
- 武器切替: `1`〜`5`（剣 / 大剣 / 短剣 / 弓 / 魔法杖）
- インタラクト: `F`
- リスタート（死亡/クリア時）: `R`

## 本番ビルド

```bash
npm run build
```

出力先:

- レンダラー: `dist/`
- Electron メイン/プリロード: `dist-electron/`

## 素材

`public/assets/textures` に以下のテクスチャをダウンロード済みです。

- `floor_diff.jpg`
- `wall_diff.jpg`
- `wall_alt_diff.jpg`
- `chest_diff.jpg`

`public/assets/audio` に以下の音素材をダウンロード済みです。

- `bgm.ogg`
- `ranged.ogg`
- `hit.ogg`
- `hurt.ogg`
- `interact.ogg`
- `weapons/` 配下に武器別SE（`*_attack`, `*_skill`, `*_ultimate`, `*_switch`）
