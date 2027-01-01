# BlockGrid Web

以 `/Users/mulaguido/Documents/Codex/2026-12-07/block-blast-ios-claude/BlockGrid` 的 SwiftUI 版本為基礎，製作可在桌面與手機瀏覽器遊玩的 React/Vite 版本。

Live demo: https://yulife1289-dev.github.io/blockgrid-web/

## Premium 玩法

訪客可直接開始，第一次主動送分才需暱稱。放置預覽會顯示消線、連擊與預計得分。本機開發可執行 `npm run dev -- --host 127.0.0.1`。[驗收說明與開關](docs/premium-ux.md) · [離線難度模擬](docs/simulation/report.md)

## 原版功能

- 8×8 棋盤、27 種固定方向 polyomino 方塊、三格待放托盤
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

1. 依序套用 `supabase/migrations/001_create_leaderboard.sql` 與 `supabase/migrations/002_retention.sql`。
2. 複製 `.env.example` 為 `.env.local`，填入 Supabase URL 與 anon key。
3. GitHub Pages 部署時，在 repository secrets 設定 `VITE_SUPABASE_URL` 與 `VITE_SUPABASE_ANON_KEY`。

排行榜使用公開 anon 讀寫與 RLS；任何訪客都能提交格式正確的分數，因此它是社群排行榜，不是防作弊競賽系統。

## 驗證

```bash
npm test
npm run build
```

`design/blockgrid-web-concept.png` 是本次網頁版的視覺概念稿；遊戲核心規則位於 `src/gameLogic.js`，UI 組合位於 `src/main.jsx`。

## 落下方塊預覽

[開啟落下方塊預覽](https://yulife1289-dev.github.io/blockgrid-web/?preview=falling)。8 欄 × 16 行的棋盤使用 8 種 2～4 格方塊，消滿一行即往下補齊。每累計消除 5 行就升級，從每格 1.1 秒逐步加速，最快每格 0.22 秒。方塊堆到新方塊無法出現時結算。

- 手機左手使用方向鍵。按住 180 毫秒後，每 70 毫秒連續移動一格。右手用 A 旋轉，B 放開才快速落下，手指滑出 B 可取消。直式按鍵在棋盤下，矮橫式畫面在棋盤右側。
- 桌面可用方向鍵、A／B 或空白鍵操作。Esc 暫停。語言、音效和觸覺可在「設定」調整。
- 落下模式的進度和個人最佳保存在此瀏覽器。切換分頁或重新整理後，可從暫停畫面繼續。完成第一次線上載入及離線快取後，也能離線開局與續玩。
- `npm test` 驗證發牌、落地計時、消行和計分。`npm run test:e2e` 檢查鍵盤、觸控、離線續玩和預覽資料隔離。安裝 Playwright WebKit 後，可用 `npx playwright test --config playwright.falling-webkit.config.js` 驗證落下方塊的 WebKit 觸控流程。

## 續玩與留存實驗

首頁分別列出經典與每日進度。每局固定牌池、實驗組別與每日日期。未記錄日期的舊每日可繼續遊玩；既有暱稱、手牌、分數及連擊保留。每日在台灣時間 08:00 更新。線上首次載入並完成離線快取後，可以關網路繼續玩，重新連線會補送待傳紀錄。

正式環境先套用 `supabase/migrations/002_retention.sql`，再部署網站。舊榜使用 `leaderboard_entries`，新版牌池使用 `leaderboard_entries_v2`。匿名事件獨立存放於 `telemetry_events`，瀏覽器僅能新增。分組以此瀏覽器的隨機識別碼固定；清除網站資料及更換裝置會被視為不同玩家。

### 發布順序及判讀

GitHub repository variables 於建置時生效。修改後重新執行 Deploy BlockGrid Web；未設定時採基準版本。已開局的設定會隨存檔保留。公開版新版由 `VITE_PREMIUM_PUBLIC` 控制，未設定時預設 `on`，僅在 `https://yulife1289-dev.github.io/blockgrid-web/` 生效；設為 `off` 並重新部署即回復舊版。詳見 [驗收說明](docs/premium-ux.md)。

| 發布階段 | 設定 | 觀察指標 |
| --- | --- | --- |
| 全量續玩修復 | `VITE_EXPERIMENT_STAGE=baseline`，其餘採預設 | 收集七天基準。回首頁及重新整理都必須還原同一盤 |
| 殘局重試 | `VITE_EXPERIMENT_STAGE=replay` | 有解終盤玩家中，24 小時內在另一場正式局落下第一塊的比例 |
| 經克牌池 | `VITE_EXPERIMENT_STAGE=pool` | 首局落子後，24 小時內開始另一場正式局並落子的比例；同時看首局中途離開與手數 P90 |
| 短程每日 | `VITE_EXPERIMENT_STAGE=daily` | 玩過每日後，下一個 UTC 日再玩每日的比例；追蹤達標、達標後續玩和第七日回訪 |
| 消除動畫 | `VITE_EXPERIMENT_STAGE=effects` | 經典或每日正式落下第一塊後，24 小時內在另一局正式落子的比例 |

四階段各自 50/50 固定分組，依序進行。要保留勝出設計，分別設定 `VITE_REPLAY_WINNER=on`、`VITE_POOL_WINNER=v2`、`VITE_DAILY_WINNER=on`、`VITE_EFFECTS_WINNER=on`。將實驗階段切回 baseline 可停止招募。將對應 winner 還原為 off 或 v1，重新建置即可關閉後續新局的該功能。第二版的 20 手 5 線任務用正式引擎在建置時驗證未來 60 個 UTC 日期；試行或全量採用期間，每週一自動重建。超過已驗證日期範圍時，下一個每日局回到無限模式。

資料庫擁有者執行 `supabase/retention-report.sql` 查看成熟群組；正式開始前記錄基準期間、每組目標人數與開始日。用 `node scripts/experiment-size.mjs 0.25` 將實際基準比例換成每組目標人數，例如基準 25% 時每組 1,251 人（雙側 α=0.05、檢定力 80%、可偵測提升 5 個百分點）。滿 14 天且達預定樣本後以兩比例差的雙側 95% 信賴區間判讀；下界大於 0 且中途離開率未惡化，才推廣。到第 28 天仍不足則記錄「資料不足」。D1、D7 以 UTC 日曆日計算，等待相應觀察窗結束才結算。測試環境使用隔離資料及瀏覽器設定檔。

### 驗收

[消除動畫預覽](https://yulife1289-dev.github.io/blockgrid-web/?preview=effects) 提供七個情境，包括單線、平行雙線、十字雙線、三線、五連擊、中斷及全消。預覽只使用當頁記憶體。全消示範在右下角補一格，消除兩線並得到 260 分。音效與觸覺可分別關閉，也支援系統的減少動態效果設定。

這次發布維持正式局動畫 A/B 關閉。桌面鍵盤、手機觸控與音效取消由自動化回歸涵蓋。真人試玩已暫停，尚無玩家留存結果。[玩家回饋表](docs/effects-playtest.md) 可供日後使用。

`npm test` 包含十個真實終盤的九個可解案例與一個無解案例，以及每日解題路徑回放。以 `npx playwright install chromium` 安裝測試瀏覽器後執行 `npm run test:e2e`，在桌面鍵盤及行動觸控模式驗收正式建置。有 Docker 的環境可執行 `scripts/test-db.sh`，在獨立 PostgreSQL 16 實例驗證遷移、權限、排行榜分流與報表。正式經典與每日採用共 27 種固定連通形狀：1 個單格、2 種方塊（2×2、3×3）、8 種橫／直長條（長度 2 至 5，各含兩個方向）、4 種短轉角、4 種 L／J、4 種 T、4 種 S／Z（不含十字）；形狀集合對轉置封閉（每個橫條都有對應直條）。預設 v1 均勻抽取；v2 以長度分組，每個長度各占一個抽牌名額，兩個方向都能放下時各半機率。已開始的 28 種存檔與每日重試沿用原本含十字的 28 種牌池以重現發牌；未標記牌池版本的舊存檔則沿用原本的牌池（原 v1 12 種、v2 17 種）。排行榜仍依既有規則分流與計分。
