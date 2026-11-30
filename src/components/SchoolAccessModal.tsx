import React, {useEffect, useState} from 'react';
import {User} from 'firebase/auth';
import {
  AlertCircle,
  CalendarCheck,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Lock,
  LogOut,
  Send,
  ShieldCheck,
  Sheet,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import {SCHOOL_DOMAIN} from '../services/googleAuth';
import {
  buildTeacherSiteUrl,
  checkSiteSlugAvailable,
  normalizeSiteSlug,
} from '../services/teacherSitesDb';
import {TeacherSiteConfig, TeacherSiteRequest} from '../types/journal';

interface SchoolAccessModalProps {
  isOpen: boolean;
  reasonTitle?: string;
  reasonDescription?: string;
  user: User | null;
  isSchoolAuthorized: boolean;
  isTeacherAdmin: boolean;
  isSigningIn: boolean;
  authError: string | null;
  onClearAuthError: () => void;
  onSchoolSignIn: () => void;
  onAdminSignIn: () => void;
  onSignOut: () => void;
  onClose: () => void;
  // Multi-tenant Personal Teacher Site
  mySiteRequest?: TeacherSiteRequest | null;
  mySite?: TeacherSiteConfig | null;
  onSubmitSiteRequest?: (input: {
    applicantName: string;
    requestedSlug: string;
    siteTitle: string;
    siteSubtitle: string;
    purpose: string;
    isResubmit?: boolean;
  }) => Promise<void>;
  onOpenMySite?: (siteSlug: string) => void;
  pendingSiteRequestsCount?: number;
  onOpenAdminSiteRequests?: () => void;
}

export const SchoolAccessModal: React.FC<SchoolAccessModalProps> = ({
  isOpen,
  reasonTitle,
  reasonDescription,
  user,
  isSchoolAuthorized,
  isTeacherAdmin,
  isSigningIn,
  authError,
  onClearAuthError,
  onSchoolSignIn,
  onAdminSignIn,
  onSignOut,
  onClose,
  mySiteRequest,
  mySite,
  onSubmitSiteRequest,
  onOpenMySite,
  pendingSiteRequestsCount = 0,
  onOpenAdminSiteRequests,
}) => {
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
    if (!isOpen) return;
    setRequestError(null);
    setRequestSuccess(null);
    if (mySiteRequest && mySiteRequest.status === 'rejected') {
      setApplicantName(mySiteRequest.applicantName || user?.displayName || '');
      setRequestedSlug(mySiteRequest.requestedSlug || '');
      setSiteTitle(mySiteRequest.siteTitle || '');
      setSiteSubtitle(mySiteRequest.siteSubtitle || '');
      setPurpose(mySiteRequest.purpose || '');
    } else if (!applicantName && user?.displayName) {
      setApplicantName(user.displayName);
    }
  }, [isOpen, user?.displayName, mySiteRequest]);

  if (!isOpen) return null;

  const handleVerifySlug = async (rawValue: string) => {
    const clean = normalizeSiteSlug(rawValue);
    setRequestedSlug(clean);
    if (!clean) {
      setSlugCheckMsg(null);
      return;
    }
    setIsCheckingSlug(true);
    try {
      const res = await checkSiteSlugAvailable(clean);
      setSlugCheckMsg({
        available: res.available,
        text: res.available
          ? `代碼「${res.slug}」可使用`
          : res.reason || '此代碼無法使用',
      });
    } finally {
      setIsCheckingSlug(false);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitSiteRequest) return;
    setRequestError(null);
    setRequestSuccess(null);
    setIsSubmittingRequest(true);
    try {
      await onSubmitSiteRequest({
        applicantName,
        requestedSlug: normalizeSiteSlug(requestedSlug),
        siteTitle,
        siteSubtitle,
        purpose,
        isResubmit: mySiteRequest?.status === 'rejected',
      });
      setRequestSuccess('申請已送出！管理教師核准後即可開通您的專屬教師網站。');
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
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-stone-950/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="school-access-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#FBF9F5] border border-stone-200 rounded-2xl shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 py-4 bg-white border-b border-stone-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center shrink-0">
              {isSchoolAuthorized ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#1E3A8A] font-semibold">
                HMES Community Access
              </p>
              <h2
                id="school-access-modal-title"
                className="font-editorial text-base sm:text-lg font-bold text-stone-950 truncate"
              >
                {reasonTitle || '西門社群教師驗證與個人網站申請'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="p-2 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <p className="text-xs sm:text-sm text-stone-700 leading-relaxed">
            {reasonDescription ||
              `為保護校內教師社群會議資料、限定教案與簽到紀錄，網站部分選項與專欄已上鎖。使用 @${SCHOOL_DOMAIN} 學校帳號登入，即可解鎖校內資源、參與會議簽到，或申請開啟 1 位教師專屬的個人教學與班級網頁。`}
          </p>

          {isSchoolAuthorized && user ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-2 text-xs sm:text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    已完成校內社群帳號驗證
                    {isTeacherAdmin ? '（管理教師權限）' : `（@${SCHOOL_DOMAIN}）`}
                  </span>
                </div>
                {isTeacherAdmin && onOpenAdminSiteRequests && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAdminSiteRequests();
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>教師網站申請審核</span>
                    {pendingSiteRequestsCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-amber-300 text-stone-950 font-mono-tabular text-[10px]">
                        {pendingSiteRequestsCount}
                      </span>
                    )}
                  </button>
                )}
              </div>
              <p className="text-xs text-emerald-900">
                目前登入：<span className="font-mono-tabular font-semibold">{user.email}</span>
              </p>
            </div>
          ) : user ? (
            <div
              role="alert"
              className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold">目前登入帳號非校內驗證網域</div>
                  <div className="mt-0.5 text-amber-900 break-all">
                    您目前登入的是 <span className="font-mono-tabular font-semibold">{user.email}</span>，需切換為{' '}
                    <span className="font-mono-tabular font-semibold">@{SCHOOL_DOMAIN}</span> 帳號或授權管理員才能解鎖。
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                登出切換帳號
              </button>
            </div>
          ) : null}

          {authError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span className="leading-relaxed break-words">{authError}</span>
              </div>
              <button
                type="button"
                onClick={onClearAuthError}
                className="text-red-700 hover:underline shrink-0"
              >
                關閉
              </button>
            </div>
          )}

          {!isSchoolAuthorized && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="p-4 rounded-xl bg-white border border-[#1E3A8A]/25 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-stone-950 text-sm">
                    <CalendarCheck className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                    <span>方法一：社群教師登入</span>
                  </div>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    使用 <span className="font-mono-tabular font-semibold text-[#1E3A8A]">@{SCHOOL_DOMAIN}</span> 學校帳號，即可解鎖校內文章、進行會議簽到並申請個人專屬網頁。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onSchoolSignIn}
                  disabled={isSigningIn}
                  className="w-full min-h-[42px] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-xl transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{isSigningIn ? '登入驗證中...' : `@${SCHOOL_DOMAIN} 教師登入`}</span>
                </button>
              </div>

              <div className="p-4 rounded-xl bg-white border border-stone-200 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-stone-950 text-sm">
                    <Sheet className="w-4 h-4 text-stone-700 shrink-0" />
                    <span>方法二：管理教師 / 個人資料庫登入</span>
                  </div>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    提供 Google Sheets 與雲端硬碟讀寫授權，可管理個人網站或進行社群網站後台審核。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onAdminSignIn}
                  disabled={isSigningIn}
                  className="w-full min-h-[42px] px-3.5 py-2 text-xs sm:text-sm font-semibold text-stone-800 bg-[#FBF9F5] border border-stone-300 hover:bg-stone-100 disabled:opacity-60 rounded-xl transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <Sheet className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                  <span>Google 帳號授權登入</span>
                </button>
              </div>
            </div>
          )}

          {/* Teacher Personal Website Application / Management Panel (1 Teacher = 1 Site) */}
          {isSchoolAuthorized && user && onSubmitSiteRequest && (
            <section className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-3">
                <div className="space-y-0.5">
                  <h3 className="font-editorial text-base font-bold text-stone-950 flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-[#1E3A8A]" />
                    <span>我的個人教學網站與班網（1 師 1 站）</span>
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    核准後將開啟獨立網址，資料完全存於您自己的 Google Sheet 與雲端硬碟，不占用管理者空間。
                  </p>
                </div>
              </div>

              {requestError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-2">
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
                            onClose();
                          }}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-xl hover:bg-[#172554] inline-flex items-center gap-1.5"
                        >
                          <span>前往管理我的專屬網站</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : mySiteRequest?.status === 'pending' ? (
                <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2 text-xs">
                  <div className="font-bold text-amber-950 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-amber-700" />
                    <span>網站申請審核中</span>
                  </div>
                  <div className="text-stone-700 space-y-1">
                    <div>
                      <strong>申請名稱：</strong>
                      {mySiteRequest.siteTitle}（代碼：
                      <code className="font-mono-tabular bg-white px-1.5 py-0.5 rounded border border-amber-200">
                        ?site={mySiteRequest.requestedSlug}
                      </code>
                      ）
                    </div>
                    <div>
                      <strong>申請用途：</strong>
                      {mySiteRequest.purpose}
                    </div>
                  </div>
                  <p className="text-amber-900">
                    待管理教師核准後，系統將自動為您開通獨立網址，即可建立個人 Google Sheet 與班級網頁。
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSubmitApplication} className="space-y-3.5">
                  {mySiteRequest?.status === 'rejected' && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
                      <div className="font-semibold">前次申請未通過，歡迎修改後重新送出</div>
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
                        value={applicantName}
                        onChange={(e) => setApplicantName(e.target.value)}
                        placeholder="例如：林雅雯"
                        className="w-full h-9 px-3 bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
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
                          value={requestedSlug}
                          onChange={(e) => {
                            setRequestedSlug(e.target.value.toLowerCase());
                            setSlugCheckMsg(null);
                          }}
                          onBlur={() => void handleVerifySlug(requestedSlug)}
                          placeholder="例如：lin-math 或 class502"
                          className="flex-1 h-9 px-3 font-mono-tabular bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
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
                        value={siteTitle}
                        onChange={(e) => setSiteTitle(e.target.value)}
                        placeholder="例如：五年二班班網與數學專欄"
                        className="w-full h-9 px-3 bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                    </div>

                    <div>
                      <label className="block font-medium text-stone-700 mb-1">
                        網站副標題（選填）
                      </label>
                      <input
                        type="text"
                        value={siteSubtitle}
                        onChange={(e) => setSiteSubtitle(e.target.value)}
                        placeholder="例如：林雅雯老師 · 班級經營與教學分享"
                        className="w-full h-9 px-3 bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block font-medium text-stone-700 mb-1">
                        申請用途說明 *
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={purpose}
                        onChange={(e) => setPurpose(e.target.value)}
                        placeholder="請簡述使用需求，例如：建置班級聯絡簿、最新消息與數學教學專欄..."
                        className="w-full p-2.5 bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#FBF9F5] border border-stone-200 text-[11px] text-stone-600 leading-relaxed">
                    預設開通頻道為「教學專欄」與「班網（聯絡簿、最新消息、行事曆、檔案下載）」，「會議簽到與紀錄」預設隱藏可自行開啟；不開放百年西門互動網與 403 班網。
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isSubmittingRequest}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-xl hover:bg-[#172554] disabled:opacity-50 inline-flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {isSubmittingRequest
                          ? '送出申請中...'
                          : mySiteRequest?.status === 'rejected'
                            ? '重新送出開站申請'
                            : '送出個人網站開站申請'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          {isSchoolAuthorized && (
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              {!isTeacherAdmin && (
                <button
                  type="button"
                  onClick={onAdminSignIn}
                  disabled={isSigningIn}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold text-stone-800 bg-white border border-stone-300 hover:bg-stone-50 disabled:opacity-60 rounded-xl transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <Sheet className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                  <span>切換為 Google 完整授權（讀寫個人試算表）</span>
                </button>
              )}
              {user && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-stone-600 bg-stone-100 hover:bg-stone-200 rounded-xl transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>登出</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
