# 全自動雲端同步 v2 — 上線及復原手冊

## 現有架構審核

基礎 Git SHA：`720c5b1785fc6d4fa94d58b803a2a09c3611f723`，工作期間合併考慮 `f816cb1d8d6c7012872f93cf36c2c369ba303d52` 的公司電郵欄位。原有 `swim_app_data` 以 singleton 主鍵儲存 students JSONB、suite JSONB、revision、updated_at。原寫入覆寫同一列及加一 revision，不會有 revision 數量等同歷史副本數量。Postgres MVCC、WAL、索引、備份及 Storage 另計。正式專案已完成容量、重複 ID、學生編號、RLS 及現行 gateway 檢查；具體營運數據及備份不放入公開 Git。原本 app 只於登入或背景回來讀資料，斷線寫入失敗會停用自動上載；前端程式版本沒有 deploy stamp。

## 方案

- Gateway protocol 2：data-status 僅回傳 revision/updated_at；data-patch 傳送 changed record 的 upsert/remove/order 或已註冊設定。舊 clients data-save 保留相容性但受相同財務完整性檢查。使用原子 revision 條件 PATCH；資料庫仍是單一 JSONB 列，因此內部可能重寫該列，但不累積每次的完整用戶快照。未發現正式 schema 的其他表或 trigger 前不作假設。
- 每次本機儲存 debounce 800ms；管理員前景每 10 秒查 metadata，版本變更才讀最新內容。登入／回前景／恢復網絡時立即核對。這是輪詢而非 Realtime WebSocket；背景頁面由瀏覽器暫停時不保證即時。
- 保留既有 localStorage keys。已知共同版本才自動上載，雙向同時修改停止覆蓋，保留本機資料；不自動合併財務或課堂衝突。首次有不一致本機資料須人工核對。手動下載或同版本上載前保留雙方快照於同裝置的 IndexedDB；只能匯出最新一次快照，不自動清除正式資料。裝置瀏覽資料被刪除時本機復原備份亦可能遺失，須另行匯出安全保存。
- Gateway/SQL 防止重複學生 ID/學生編號、課堂 ID、付款 ID/收據編號，並拒絕改寫既有付款。現有 invoice 是續費試算預覽，未有獨立正式 Invoice/Official Receipt 編號或 PDF 持久化模組；不可宣稱已實現完整會計編號分組。新單據需伺服器交易分配編號及持久化記錄。現有付款收據編號格式不變，後端檢查唯一；未確認收款不能開啟正式收據。獨立導師出席、請假、家長權限保持原狀；導師快照發佈仍手動，避免用過期快照覆蓋別人。現有公司圖片私有 Storage；學生相片等舊 base64 欄位不擅自搬遷。
- Deploy workflow 從 Git SHA stamp index meta、全部本地 HTML JavaScript/CSS cache key、version.json，登入／焦點／每 60 秒查新版本。實際入口及草稿核對後重新載入，透過同 tab sessionStorage 短時（最多 30 秒）一次性交接既有 access token；讀取時立即清除並由 gateway 驗證原角色、原有效期限。不存密碼或 refresh token，不增加登入時限。正常登入仍只在記憶體；瀏覽器禁用 sessionStorage 時不強制 reload。GitHub Pages CDN 可能短暫不同步，避免 reload loop。
- 操作頁「設定 → 雲端同步」有獨立資料／程式版本、最後成功同步及狀態，三項自動開關為每部裝置偏好，草稿保護永久啟用。手動同步為安全核對；只在使用者明確輸入當前雲端 revision、確認已逐筆核對合併及保留雙方備份後允許人工復原，仍須 CAS 及財務完整性檢查。

## 上線順序（需要已連接的 Supabase 管理權限）

1. 停止同一專案的其他部署工作；確認 main 最新 head、目前正式 gateway 版本及 live 權限。
2. 執行 `supabase/cloud_sync_audit.sql`，記錄所有回傳容量（bytes）與重複 groups；如有重複或資料結構非預期，停止。核對所有現有集合 ID、會計紀錄及現有 trigger。不可把私有內容輸出到公開 Git。
3. 先建立私有 checkpoint，另建立私有加密外部業務資料及 Storage 檔案備份；驗證完整性及可還原。容量是一次完整 snapshot，而非每次 sync 備份。若備份或權限不足停止正式遷移。加密備份的解密匙必須由持有人安全獨立保存，切勿提交 Git。
4. 在獨立空白測試專案/資料庫執行 `supabase/cloud_sync_integrity.sql`，執行 `supabase/cloud_sync_staging_tests.sql` 進行真實 PostgreSQL 權限、競爭及保護測試（使用虛構資料並 rollback，絕不可在正式專案執行）；另用舊版客戶端試驗；正式執行需審核現有資料（legacy 無號收據須先商討）。
5. 先部署 `swim-admin-gateway` v2，確認舊版 app 的登入、data-read、data-save、catalog、導師、家長、公司圖片功能相容。只用測試資料做 data-patch/409/重複付款驗收，正式資料不做試寫。
6. main 更新前再核對最新提交及 PR、重新測試。在 GitHub Pages 成功 deployment 後用兩部裝置驗收。舊前端未啟用版本探測前需初次手動重新整理，此後自動版本更新。核對正式 DB revision 無異常、實際使用空間及備份可靠性。
7. 備份保留建議：外部日備份 7 天、週備份 4 週、月備份按公司政策，未取得批准不可刪除任何既有備份或財務資料。正式備份設定/成本要看 Supabase 方案。

## 復原

- 程式出問題：停止前端部署；先備份兩端。GitHub revert 本 PR 對應合併 commit（勿 reset/force-push 或覆蓋其他提交）；恢復原 gateway 前需確認新版客戶端停止寫入。舊 frontend 調用原 data-save 仍相容，但依然不應覆蓋新版本。
- 資料衝突：先各自匯出 JSON，另從進階設定匯出最近一次復原快照，使用 `scripts/merge-device-backups.mjs` 進行預覽核對，不自動匯入或覆蓋。人工核對後匯入合併檔，再由進階設定按上載並輸入指定復原版本。
- DB 需要還原：不要自行把舊版整列覆蓋正式 DB，尤其已入帳付款。管理員先對比 checkpoint、現況與帳簿，指定正確的修補交易；只有經批准的精確資料修復才可暫停 integrity guard。
- 如需緊急回退 guard：只在受控維護視窗且已停止寫入時，`drop trigger if exists swim_cloud_guard_v2 on public.swim_app_data;`。不得刪除 checkpoint 或私有儲存檔案。

## 瀏覽器驗收

GitHub Actions 的 Verify cloud sync 工作流程以兩個獨立 Chromium profiles（390px 手機、1440px 桌面）及隔離虛構 API 測試版面、自動同步、草稿、離線及程式更新；禁止向正式服務發送請求。另須以實際獨立測試專案測試登入及 gateway，再正式發佈。
