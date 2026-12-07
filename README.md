# BlockGrid Web

以 `/Users/mulaguido/Documents/Codex/2026-12-07/block-blast-ios-claude/BlockGrid` 的 SwiftUI 版本為基礎，製作可在桌面與手機瀏覽器遊玩的 React/Vite 版本。

Live demo: https://yulife1289-dev.github.io/blockgrid-web/

## 功能

- 8×8 棋盤、固定方向 polyomino 方塊、三格待放托盤
- 點選方塊後點棋盤放置，完整列/行同步消除
- 沿用原作分數公式、連擊、遊戲結束與每日挑戰
- 經典模式、每日挑戰、暫停/重新開始、玩法說明、設定
- 繁體中文預設，設定中可切換英文
- 最高分、連勝、遊戲進度與偏好儲存在瀏覽器 `localStorage`
- 響應式桌面/手機版、鍵盤 focus 樣式、`prefers-reduced-motion` 支援

## 啟動

```bash
npm install
npm run dev
```

開啟 Vite 顯示的本機網址即可。

## 驗證

```bash
npm test
npm run build
```

`design/blockgrid-web-concept.png` 是本次網頁版的視覺概念稿；遊戲核心規則位於 `src/gameLogic.js`，UI 組合位於 `src/main.jsx`。
