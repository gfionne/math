import React, {useEffect, useState} from 'react';
import {User} from 'firebase/auth';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {SCHOOL_DOMAIN} from '../services/googleAuth';
import {
  buildTeacherSiteUrl,
  checkSiteSlugAvailable,
  normalizeSiteSlug,
  validateSiteSlug,
} from '../services/teacherSitesDb';
import {TeacherSiteConfig, TeacherSiteRequest} from '../types/journal';

export interface TeacherSiteRequestSubmitInput {
  applicantName: string;
  requestedSlug: string;
  siteTitle: string;
  siteSubtitle: string;
  purpose: string;
  isResubmit?: boolean;
}

interface TeacherSiteApplyPanelProps {
  user: User | null;
  isSchoolAuthorized: boolean;
  mySiteRequest: TeacherSiteRequest | null;
  mySite: TeacherSiteConfig | null;
  onSubmitSiteRequest: (input: TeacherSiteRequestSubmitInput) => Promise<void>;
  onOpenMySite?: (siteSlug: string) => void;
  onSchoolSignIn?: () => void;
  isSigningIn?: boolean;
  defaultOpenForm?: boolean;
  onAfterNavigate?: () => void;
}

function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export const TeacherSiteApplyPanel: React.FC<TeacherSiteApplyPanelProps> = ({
  user,
  isSchoolAuthorized,
  mySiteRequest,
  mySite,
  onSubmitSiteRequest,
  onOpenMySite,
  onSchoolSignIn,
  isSigningIn = false,
  defaultOpenForm = false,
  onAfterNavigate,
}) => {
  const [showForm, setShowForm] = useState<boolean>(
    defaultOpenForm || mySiteRequest?.status === 'rejected',
  );
  const [applicantName, setApplicantName] = useState('');
  const [requestedSlug, setRequestedSlug] = useState('');
  const [siteTitle, setSiteTitle] = useState('');
  const [siteSubtitle, setSiteSubtitle] = useState('');
  const [purpose, setPurpose] = useState('');
  const [slugCheckMsg, setSlugCheckMsg] = useState<{
    available: boolean;
    text: string;
  } | null>(null);
  const [isCheckingSlug, setIsCheckingSlug] = useState(false);
  const [isSubmittingRequest, setIsSubmittingRequest] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [requestSuccess, setRequestSuccess] = useState<string | null>(null);
  const [copiedMySiteUrl, setCopiedMySiteUrl] = useState(false);

  useEffect(() => {
    if (defaultOpenForm || mySiteRequest?.status === 'rejected') {
      setShowForm(true);
    }
  }, [defaultOpenForm, mySiteRequest?.status]);

  useEffect(() => {
    setRequestError(null);
    if (mySiteRequest && mySiteRequest.status === 'rejected') {
      setApplicantName(mySiteRequest.applicantName || user?.displayName || '');
      setRequestedSlug(mySiteRequest.requestedSlug || '');
      setSiteTitle(mySiteRequest.siteTitle || '');
      setSiteSubtitle(mySiteRequest.siteSubtitle || '');
      setPurpose(mySiteRequest.purpose || '');
    } else if (!applicantName && user?.displayName) {
      setApplicantName(user.displayName);
    }
  }, [user?.displayName, mySiteRequest]);

  const handleVerifySlug = async (rawValue: string) => {
    const clean = normalizeSiteSlug(rawValue);
    setRequestedSlug(clean);
    if (!clean) {
      setSlugCheckMsg(null);
      return;
    }
    const formatCheck = validateSiteSlug(clean);
    if (!formatCheck.valid) {
      setSlugCheckMsg({
        available: false,
        text: formatCheck.error || '網址代碼格式不正確',
      });
      return;
    }
    setIsCheckingSlug(true);
    try {
      const res = await checkSiteSlugAvailable(clean);
      setSlugCheckMsg({
        available: res.available,
        text: res.available
          ? `代碼「${res.slug}」可使用（?site=${res.slug}）`
          : res.reason || '此代碼無法使用',
      });
    } finally {
      setIsCheckingSlug(false);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setRequestError(null);
    setRequestSuccess(null);

    const normalizedSlug = normalizeSiteSlug(requestedSlug);
    const slugCheck = validateSiteSlug(normalizedSlug);
    if (!slugCheck.valid) {
      setRequestError(slugCheck.error || '請輸入合法的專屬網址代碼。');
      return;
    }

    setIsSubmittingRequest(true);
    try {
      await onSubmitSiteRequest({
        applicantName,
        requestedSlug: slugCheck.slug,
        siteTitle,
        siteSubtitle,
        purpose,
        isResubmit: mySiteRequest?.status === 'rejected',
      });
      setRequestSuccess(
        '已送出申請並同步至 Firebase 網站申請清單！管理員審核通過後即可立即開通。',
      );
    } catch (err: any) {
      setRequestError(err?.message || '送出網站申請失敗，請稍後再試。');
    } finally {
      setIsSubmittingRequest(false);
    }
  };

  const handleCopyMySiteLink = async () => {
    if (!mySite) return;
    const url = buildTeacherSiteUrl(mySite.siteSlug);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedMySiteUrl(true);
      window.setTimeout(() => setCopiedMySiteUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section
      id="teacher-site-application-section"
      className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 pb-3">
        <div className="space-y-0.5 min-w-0">
          <h3 className="font-editorial text-base font-bold text-stone-950 flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-[var(--site-primary)] shrink-0" />
            <span>我的個人教學網站與班網（1 師 1 站）</span>
          </h3>
          <p className="text-[11px] text-stone-500">
            核准後將開啟獨立網址，文章與班網資料存於教師自己的 Google Sheet 與雲端硬碟，不占用管理者空間。
          </p>
        </div>

        {isSchoolAuthorized &&
          !mySite &&
          mySiteRequest?.status !== 'pending' &&
          !showForm && (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="px-3.5 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] rounded-xl inline-flex items-center gap-1.5 shadow-xs transition-colors shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>我要申請網站</span>
            </button>
          )}
      </div>

      {requestError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
          <span>{requestError}</span>
        </div>
      )}

      {requestSuccess && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{requestSuccess}</span>
        </div>
      )}

      {/* Case 1: Already holds an approved site */}
      {mySite ? (
        <div className="p-4 rounded-xl bg-[#F7F4EE] border border-stone-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-xs">
                <span
                  className={`px-2 py-0.5 rounded-md font-semibold ${
                    mySite.status === 'active'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {mySite.status === 'active' ? '已開通啟用中' : '已暫停對外顯示'}
                </span>
                <span className="font-mono-tabular text-stone-500">
                  ?site={mySite.siteSlug}
                </span>
              </div>
              <div className="font-editorial text-base font-bold text-stone-950 mt-1">
                {mySite.siteTitle}
              </div>
              <div className="text-xs text-stone-600 mt-0.5">
                {mySite.spreadsheetId
                  ? '已連結您的專屬 Google Sheet 資料庫'
                  : '尚未建立個人 Google Sheet（進入網站後可一鍵建立）'}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyMySiteLink}
                className="px-3 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-xl hover:bg-stone-50 inline-flex items-center gap-1"
              >
                {copiedMySiteUrl ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedMySiteUrl ? '已複製網址' : '複製專屬網址'}</span>
              </button>

              {onOpenMySite && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenMySite(mySite.siteSlug);
                    onAfterNavigate?.();
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-xl hover:bg-[var(--site-primary-hover)] inline-flex items-center gap-1.5"
                >
                  <span>前往管理我的專屬網站</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      ) : !isSchoolAuthorized || !user ? (
        /* Case 2: Not yet signed in with verified @hmes.tp.edu.tw account */
        <div className="p-4 rounded-xl bg-[#FBF9F5] border border-stone-200 space-y-3">
          <div className="space-y-1">
            <div className="text-xs sm:text-sm font-bold text-stone-950 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[var(--site-primary)] shrink-0" />
              <span>我要申請專屬教學與班級網站（3 步驟完成）</span>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              校內教師使用{' '}
              <span className="font-mono-tabular font-semibold text-[var(--site-primary)]">
                @{SCHOOL_DOMAIN}
              </span>{' '}
              帳號驗證登入後，即可線上提交建站申請，系統將即時同步至 Firebase 網站申請清單供管理員審核。
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-stone-700">
            <div className="p-2.5 bg-white border border-stone-200 rounded-lg">
              <strong className="block text-stone-950">步驟 1 · 校內身分驗證</strong>
              以 @{SCHOOL_DOMAIN} 帳號登入系統。
            </div>
            <div className="p-2.5 bg-white border border-stone-200 rounded-lg">
              <strong className="block text-stone-950">步驟 2 · 送出建站申請</strong>
              設定網址代碼與用途，同步至 Firebase 清單。
            </div>
            <div className="p-2.5 bg-white border border-stone-200 rounded-lg">
              <strong className="block text-stone-950">步驟 3 · 審核開通綁定</strong>
              核准後一鍵建立個人 Google Sheet 即可啟用。
            </div>
          </div>
          {onSchoolSignIn && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onSchoolSignIn}
                disabled={isSigningIn}
                className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] disabled:opacity-60 rounded-xl inline-flex items-center gap-1.5 transition-colors"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {isSigningIn
                    ? '驗證登入中...'
                    : `使用 @${SCHOOL_DOMAIN} 登入並開始申請`}
                </span>
              </button>
            </div>
          )}
        </div>
      ) : mySiteRequest?.status === 'pending' ? (
        /* Case 3: Application submitted and synced to Firebase, awaiting admin review */
        <div className="p-4 rounded-xl bg-amber-50/75 border border-amber-200 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-amber-950 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-700 shrink-0" />
              <span>已同步至 Firebase 網站申請清單 · 等待管理員審核中</span>
            </div>
            <span className="px-2 py-0.5 rounded-md bg-white border border-amber-200 text-amber-900 font-mono-tabular text-[11px]">
              送出時間：{formatDateTime(mySiteRequest.updatedAtMs)}
            </span>
          </div>
          <div className="text-stone-700 space-y-1 bg-white/75 border border-amber-200/80 rounded-lg p-3">
            <div>
              <strong>申請網站名稱：</strong>
              {mySiteRequest.siteTitle}（網址代碼：
              <code className="font-mono-tabular bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                ?site={mySiteRequest.requestedSlug}
              </code>
              ）
            </div>
            {mySiteRequest.siteSubtitle && (
              <div>
                <strong>網站副標題：</strong>
                {mySiteRequest.siteSubtitle}
              </div>
            )}
            <div>
              <strong>申請用途說明：</strong>
              {mySiteRequest.purpose}
            </div>
          </div>
          <p className="text-amber-900 leading-relaxed">
            您的申請已進入系統管理員的待審核清單。核准後系統將自動開通專屬網址，預設啟用「教學專欄」與「班網」，您可再自行決定是否開啟「會議簽到與紀錄」。
          </p>
        </div>
      ) : !showForm ? (
        /* Case 4a: Authenticated teacher without a site — onboarding CTA before expanding form */
        <div className="p-4 rounded-xl bg-[#FBF9F5] border border-[var(--site-primary-border)]/60 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="text-xs sm:text-sm font-bold text-stone-950 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[var(--site-primary)] shrink-0" />
                <span>您尚未持有專屬教師網站</span>
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                每位校內教師可申請 1 座專屬網站，送出申請後會即時同步至 Firebase 網站申請清單，待管理員審核開通即可綁定您的個人 Google Sheet。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="px-4 py-2.5 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] rounded-xl inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors shrink-0 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>我要申請網站</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-stone-600">
            <div className="p-2.5 bg-white border border-stone-200 rounded-lg">
              <strong className="text-stone-900 block">1. 填寫建站資料</strong>
              自訂專屬代碼（Slug）與網站名稱。
            </div>
            <div className="p-2.5 bg-white border border-stone-200 rounded-lg">
              <strong className="text-stone-900 block">2. 同步 Firebase 清單</strong>
              即時進入管理員待審核清單。
            </div>
            <div className="p-2.5 bg-white border border-stone-200 rounded-lg">
              <strong className="text-stone-900 block">3. 核准即刻啟用</strong>
              預設開通「教學專欄」＋「班網 4 大功能」。
            </div>
          </div>
        </div>
      ) : (
        /* Case 4b: Guided application form */
        <form onSubmit={handleSubmitApplication} className="space-y-3.5">
          {mySiteRequest?.status === 'rejected' && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
              <div className="font-semibold">
                前次申請未通過，請調整後重新送出
              </div>
              {mySiteRequest.reviewNote && (
                <div>審核說明：{mySiteRequest.reviewNote}</div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-stone-700 mb-1">
                申請教師姓名 *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={applicantName}
                onChange={(e) => setApplicantName(e.target.value)}
                placeholder="例如：林雅雯"
                className="w-full h-9 px-3 bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
              />
            </div>

            <div>
              <label className="block font-medium text-stone-700 mb-1">
                專屬網址代碼 (Slug) *
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={requestedSlug}
                  onChange={(e) => {
                    setRequestedSlug(e.target.value.toLowerCase());
                    setSlugCheckMsg(null);
                  }}
                  onBlur={() => void handleVerifySlug(requestedSlug)}
                  placeholder="例如：lin-math 或 class502"
                  className="flex-1 h-9 px-3 font-mono-tabular bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                />
                <button
                  type="button"
                  disabled={isCheckingSlug || !requestedSlug.trim()}
                  onClick={() => void handleVerifySlug(requestedSlug)}
                  className="h-9 px-2.5 text-xs font-medium text-stone-700 bg-stone-100 border border-stone-300 rounded-xl hover:bg-stone-200 shrink-0"
                >
                  {isCheckingSlug ? '檢查中' : '檢查代碼'}
                </button>
              </div>
              {slugCheckMsg && (
                <div
                  className={`mt-1 text-[11px] font-medium ${
                    slugCheckMsg.available ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {slugCheckMsg.text}
                </div>
              )}
            </div>

            <div>
              <label className="block font-medium text-stone-700 mb-1">
                網站名稱 *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={siteTitle}
                onChange={(e) => setSiteTitle(e.target.value)}
                placeholder="例如：五年二班班網與數學專欄"
                className="w-full h-9 px-3 bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
              />
            </div>

            <div>
              <label className="block font-medium text-stone-700 mb-1">
                網站副標題（選填）
              </label>
              <input
                type="text"
                maxLength={200}
                value={siteSubtitle}
                onChange={(e) => setSiteSubtitle(e.target.value)}
                placeholder="例如：林雅雯老師 · 班級經營與教學分享"
                className="w-full h-9 px-3 bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-medium text-stone-700 mb-1">
                申請用途說明 *
              </label>
              <textarea
                rows={2}
                required
                maxLength={500}
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="請簡述使用需求，例如：建置班級聯絡簿、最新消息與數學教學專欄..."
                className="w-full p-2.5 bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#FBF9F5] border border-stone-200 text-[11px] text-stone-600 leading-relaxed">
            預設開通頻道為「教學專欄」與「班網（聯絡簿、最新消息、行事曆、檔案下載）」，「會議簽到與紀錄」預設隱藏可自行開啟；不開放百年西門互動網與 403 班網。
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {mySiteRequest?.status !== 'rejected' && !defaultOpenForm && (
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-3.5 py-2 text-xs font-medium text-stone-600 bg-stone-100 hover:bg-stone-200 rounded-xl transition-colors"
              >
                收合表單
              </button>
            )}
            <button
              type="submit"
              disabled={isSubmittingRequest}
              className="px-4 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] rounded-xl hover:bg-[var(--site-primary-hover)] disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {isSubmittingRequest
                  ? '同步申請中...'
                  : mySiteRequest?.status === 'rejected'
                    ? '重新送出並同步至 Firebase'
                    : '送出申請並同步至 Firebase'}
              </span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
