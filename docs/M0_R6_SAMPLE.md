# M0 R6 — isolated billing workbench (SAMPLE)
Plan A release gate: both normal payment entries open the original payment module (stats, renewals, receipts and original collection form). Only the explicit admin “R6 測試工作台” action mounts the inline memory-only sandbox. Its banner states no real collections or ledger entries; real payment controls are hidden while previewing. “返回正式付款”, any normal navigation, logout and reload discard the simulation. No URL, saved setting, cloud data or parent message can activate live R6. R6 contains no production transaction API; the iframe is opaque-origin and its document CSP denies network/forms/frames. The original host collection and synchronization code is unchanged.
Calendar selections use ISO dates as unique keys. Clear resets all dates, overrides, exclusions, recurrence terms, and first date. A second click deletes rather than hides a manual date; when repeating, an explicit exclusion prevents a canceled occurrence from reappearing while continuing to fill the purchased quantity. A deliberate reselection restores it.
Public repository contains the sample logo and a SAMPLE stamp placeholder instead of the private company seal. No real student records or private labels are included.
Tests: npm test; npm run check; node tests/m0-r6-workbench.cjs (40 repeat/reset cycles and 64 markup variants, VM, not browser PDF rendering).
Release gate: draft only until browser/desktop and mobile, gateway/SQL staging, backup, cloud sync and production acceptance checks required by AGENTS.md are completed. Do not use for real payment, invoice, receipt, accounting or customer data.

Plan A does NOT include the new transaction backend, customer proof storage, or activation of the new accounting module. This branch remains draft until owner approval; no schema change or production deployment is required for this gate. The independently hosted R6 v8 design baseline remains unchanged.

### 付款專屬閱讀介面（2026-12-24）
沿用主程式 CSS tokens：暖白背景、青色、淺藍選取、18px 卡片圓角、陰影、字體。R6 測試期間暫時隱藏原一般導覽；桌面固定顯示原有十項工作台選單，手機使用十項下拉選單；右上返回泳堂管家及正式付款及收據均由宿主處理。一般主程式及正式付款畫面不更改。R6 仍只讀取虛構資料、不可入帳。A4 單據樣式不受工作台 CSS 影響。

正式收款回歸測試發現舊的全域透明日期圖示 CSS 把普通日期欄變成覆蓋整個表單的透明層。將規則限定四種真正的日曆圖示標籤；原有收款日期、儲存及收據仍使用原有程式邏輯。

CI runner 缺少繁中系統字型時會產生方格，故加入僅供測試的 GP CI CJK 字型（Noto Sans CJK HK 開源 SIL OFL 1.1 的已重新命名精簡版；只涵蓋程式內測試字元，未含任何正式學生資料，不在 dist、正式站或單據模板內）。CI 本機安裝，不接觸 Supabase，另以實際 PDF 文字確認繁中付款標籤。
