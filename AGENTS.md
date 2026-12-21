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

