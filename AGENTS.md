# Codex 專案工作指引

開始修改前，先完整閱讀 `README.md` 同 `PROJECT_BRIEF.md`。

所有新增功能、介面及程式修改均須遵守 [全域設計及開發規範 v1.0](docs/DESIGN_GUIDELINES.md)，除非使用者明確要求更改。

## 工作原則

- 保留使用者沒有要求更改的功能、文字及資料格式。
- 修改前檢查 `dist/index.html`、`dist/styles.css`、`dist/app.js`。
- 網站係 buildless 靜態專案；正式可部署內容全部位於 `dist/`。
- 保持 `swim-class-balance.v1` 及 `swim-class-suite.v2` 相容，避免令舊資料消失。
- 不要在前端、Git 儲存庫或備份加入 API key、密碼或私人憑證。
- 涉及刪除、資料遷移、雲端同步、真正登入或自動對外發送前，先向使用者解釋風險並取得明確確認。

## Modal-01 標準大型表單視窗

- 適用於新增／編輯學生、公司資料設定、新增／編輯教練、大型付款表單，以及日後同類型的大型表單。小型確認、警告及特殊用途視窗不套用大型尺寸。
- 以「新增學生」視窗為視覺基準。共用 CSS 位於 `dist/styles.css` 的 `Modal-01` 區塊：`.standard-modal` 外框、`.standard-modal-layout` 排列、`.standard-modal-header`、`.standard-modal-body`、`.standard-modal-footer`。新表單優先沿用這些類別及既有 `.icon-button`、`.button` 樣式。
- 手機外框左右各留 6px、上下按現有學生視窗各留約 10px，並避開安全區域；外框 1px、圓角 20px。內容左右內距 14px。桌面最大寬度 620px。
- Header 與 Footer 固定在視窗內，只有 Body 獨立垂直捲動；Footer 的主要確認／儲存按鈕在上，取消在下，兩者全寬，最後一欄不得被遮住。需檢查鍵盤彈出、收起及旋轉。
- 套用標準時保留原有欄位、資料格式及互動。其他現有頁面如需同步改動，先列出受影響範圍並等使用者確認。

## 完成定義

每次修改後至少執行：

```powershell
npm test
npm run check
```

如果改動介面，亦要在 390px 手機寬度及一般桌面寬度實際預覽，檢查沒有水平溢出、遮擋或無法操作的按鈕。部署前確認瀏覽器 console 沒有錯誤。

## 部署

呢個分享包不屬於任何現有 Sites 專案。使用者要求部署時，應為使用者建立或連接佢自己嘅 GitHub／Sites 專案；不要猜測或重用其他人的 project ID。


## 雲端同步及正式發佈規範（v2）

- Supabase `swim_app_data` 為管理員業務資料的權威來源；保留既有學生及 suite 本機格式作離線副本。所有業務儲存必須透過共用 `saveAll()` 並註冊至 `cloudCollections` 或 `cloudFields`，不得繞過同步或自行全量覆蓋。逐筆使用穩定 ID；未知欄位須保留，新增欄位須同步調整 gateway 白名單及測試。
- 自動同步必須先核對共同 revision，再以 record delta 提交，伺服器條件更新；衝突或無共同版本一律停止覆寫、保留本機待同步資料。只有安全核對完成後才可更新介面；不得自動丟棄開啟中的表單或未儲存設定。
- 離線保留待同步資料，恢復網絡／前景／登入時重新核對。同步狀態不得在伺服器未確認時顯示成功。
- 財務記錄必須具唯一且不可重用 ID、單據編號，雲端確認後方可發出正式收據；更正須以核准的沖銷流程處理，不能以同步改寫或刪除。新 Invoice／Official Receipt 模組必須加入服務端唯一性驗證、交易及冪等測試。
- 導師及家長權限保持分隔。不可向該界面同步完整管理員資料。導師工作台快照須使用受限資料及另行版本化後才可改自動同步。
- 程式版本由部署 Git SHA 獨立管理，每次部署須執行測試及 stamp，不可把資料 revision 當作程式版本；新程式更新須待草稿及上載完成、確認入口已發佈。登入只允許一次性短時更新交接，不長期儲存 token，不存密碼或 refresh token。
- 正式部署前核對最新 main、開放 PR 及其他工作階段；先執行容量/重複資料審核及安全備份，測試 gateway/SQL 再發佈前端。所有新增／刪改功能必須測試雙裝置、離線、過期登入、競爭條件、舊資料相容；未驗收不得部署。實際 PostgreSQL 權限與資料保護測試必須在獨立空白測試專案以虛構資料執行 `supabase/cloud_sync_staging_tests.sql`；同時 Verify cloud sync 的獨立 Chromium 瀏覽器測試必須通過。
- 備份及財務資料只存私有受保護位置，不得上載公開 Git。手動覆蓋必須備份兩端；不得擅自清理歷史、財務資料或 Storage 檔案。詳見 `docs/CLOUD_SYNC_V2.md`。
