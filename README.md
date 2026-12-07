# BlockGrid Web

以 `/Users/mulaguido/Documents/Codex/2026-12-07/block-blast-ios-claude/BlockGrid` 的 SwiftUI 版本為基礎，製作可在桌面與手機瀏覽器遊玩的 React/Vite 版本。

Live demo: https://yulife1289-dev.github.io/blockgrid-web/

## 功能

- 8×8 棋盤、固定方向 polyomino 方塊、三格待放托盤
- 點選方塊後點棋盤放置，完整列/行同步消除
- 沿用原作分數公式、連擊、遊戲結束與每日挑戰
- 經典模式、每日挑戰、暫停/重新開始、玩法說明、設定
- 開始遊戲前輸入玩家暱稱，並可在設定中修改
- 滑鼠/觸控拖曳方塊，合法與非法位置即時預示
- Supabase 共享經典模式排行榜（需設定 Supabase 環境變數）
- 繁體中文預設，設定中可切換英文
- 最高分、連勝、遊戲進度與偏好儲存在瀏覽器 `localStorage`
- 響應式桌面/手機版、鍵盤 focus 樣式、`prefers-reduced-motion` 支援

## 啟動

```bash
npm install
npm run dev
```

開啟 Vite 顯示的本機網址即可。

## 共享排行榜設定

1. 在 Supabase 執行 `supabase/migrations/001_create_leaderboard.sql`。
2. 複製 `.env.example` 為 `.env.local`，填入 Supabase URL 與 anon key。
3. GitHub Pages 部署時，在 repository secrets 設定 `VITE_SUPABASE_URL` 與 `VITE_SUPABASE_ANON_KEY`。

排行榜使用公開 anon 讀寫與 RLS；任何訪客都能提交格式正確的分數，因此它是社群排行榜，不是防作弊競賽系統。

## 驗證

```bash
npm test
npm run build
```

`design/blockgrid-web-concept.png` 是本次網頁版的視覺概念稿；遊戲核心規則位於 `src/gameLogic.js`，UI 組合位於 `src/main.jsx`。
