import {ClassBoardItem, JournalPost} from '../types/journal';

export function buildStarterTeacherPosts(
  siteTitle: string,
  ownerName: string,
): JournalPost[] {
  const today = new Date().toISOString().slice(0, 10);
  const yearNumber = new Date().getFullYear() - 1911;
  const academicYear = `${yearNumber} 學年度`;

  return [
    {
      slug: 'welcome-teacher-site',
      title: `歡迎來到「${siteTitle}」教學專欄`,
      summary: `${ownerName} 老師的個人數位教學空間已開通，這裡將分享課堂筆記、數學探索活動與學習重點整理。`,
      content: `## 空間啟用說明\n\n歡迎家長與同學來到 **${siteTitle}**！本網站採用教師專屬 Google Sheet 雲端資料庫即時同步管理：\n\n1. **教學專欄**：彙整課堂講義、解題思路與延伸探究筆記。\n2. **班網專區**：提供每日聯絡簿、最新消息、班級行事曆與表單／學習單檔案下載。\n\n若您是網站管理教師（${ownerName}），登入後可透過右上角「管理後台」隨時新增或修改文章、調整網站主題色，或依需求開啟「會議簽到與紀錄」模組。`,
      category: '教學筆記',
      academicYear,
      publishedAt: today,
      author: ownerName,
      isFeatured: true,
      status: 'Published',
    },
    {
      slug: 'class-guide-overview',
      title: '親師生線上資源與班網導覽',
      summary: '快速認識本網站「聯絡簿、最新消息、行事曆、檔案下載」四大班網常用功能。',
      content: `### 班網四大核心功能\n\n- **聯絡簿**：每日回家功課、用具攜帶與注意事項提醒。\n- **最新消息**：班級公告、評量通知與親師聯繫重點。\n- **行事曆**：學期重要日程、校外教學與評量日期一覽。\n- **檔案下載**：補充學習單、通知單與常用表單下載連結。\n\n所有資料均儲存於教師個人的 Google 試算表與雲端硬碟，安全獨立且方便更新。`,
      category: '親師交流',
      academicYear,
      publishedAt: today,
      author: ownerName,
      isFeatured: false,
      status: 'Published',
    },
  ];
}

export function buildStarterClassBoardItems(
  siteTitle: string,
  ownerName: string,
): ClassBoardItem[] {
  const today = new Date().toISOString().slice(0, 10);
  const nextWeek = new Date(Date.now() + 7 * 86400000)
    .toISOString()
    .slice(0, 10);

  return [
    {
      id: 'cb-homework-welcome',
      category: '聯絡簿',
      title: `${today} 今日聯絡事項範例`,
      date: today,
      summary: '請複習課本單元重點，並確認明日上課學具已備齊。',
      content:
        '1. 完成今日課堂練習與回家作業。\n2. 請家長協助簽閱聯絡簿。\n3. 明日請攜帶直尺、三角板與筆記本。',
      isPinned: true,
      isPublished: true,
      updatedAt: today,
    },
    {
      id: 'cb-news-welcome',
      category: '最新消息',
      title: `「${siteTitle}」班網正式啟用公告`,
      date: today,
      summary: `${ownerName} 老師已啟用專屬班網，歡迎家長收藏本頁或掃描 QR Code 隨時查看最新訊息。`,
      content:
        '本班網彙整每日聯絡簿、最新消息、班級行事曆與檔案下載功能。各項重要通知將同步更新於此，方便親師即時掌握班級動態。',
      isPinned: true,
      isPublished: true,
      updatedAt: today,
    },
    {
      id: 'cb-calendar-welcome',
      category: '行事曆',
      title: '班級重要日程範例（可於後台自由編輯）',
      date: nextWeek,
      summary: '範例行程：單元複習檢核與學習單繳交日。',
      content:
        '提醒同學提前整理單元筆記；教師登入後可於「行事曆」分頁直接新增、修改或刪除各項班級活動日程。',
      isPinned: false,
      isPublished: true,
      updatedAt: today,
    },
    {
      id: 'cb-file-welcome',
      category: '檔案下載',
      title: '班級常用表單與學習單下載（範例項目）',
      date: today,
      summary: '教師可直接上傳 PDF／圖片至個人 Google Drive，或貼上雲端檔案連結供家長下載。',
      content:
        '點擊「編輯」即可更換為實際的學習單、請假表單或活動通知單檔案連結。',
      fileUrl: '',
      fileLabel: '尚待教師上傳檔案',
      isPinned: false,
      isPublished: true,
      updatedAt: today,
    },
  ];
}
