import React, {useEffect, useRef, useState} from 'react';
import {User} from 'firebase/auth';
import {
  AlertCircle,
  CalendarCheck,
  CheckCircle2,
  Globe,
  GraduationCap,
  Lock,
  LogOut,
  ShieldCheck,
  Sheet,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import {isHmesStudentEmail} from '../services/googleAuth';
import {TeacherSiteConfig, TeacherSiteRequest} from '../types/journal';
import {
  TeacherSiteApplyPanel,
  TeacherSiteRequestSubmitInput,
} from './TeacherSiteApplyPanel';

interface SchoolAccessModalProps {
  isOpen: boolean;
  reasonTitle?: string;
  reasonDescription?: string;
  user: User | null;
  isSchoolAuthorized: boolean;
  isXimenAuthorized?: boolean;
  requireXimenDomain?: boolean;
  isTeacherAdmin: boolean;
  isSigningIn: boolean;
  authError: string | null;
  onClearAuthError: () => void;
  onSchoolSignIn: () => void;
  onXimenSignIn?: () => void;
  onAdminSignIn: () => void;
  onSignOut: () => void;
  onClose: () => void;
  // Multi-tenant Personal Teacher Site
  mySiteRequest?: TeacherSiteRequest | null;
  mySite?: TeacherSiteConfig | null;
  onSubmitSiteRequest?: (input: TeacherSiteRequestSubmitInput) => Promise<void>;
  onOpenMySite?: (siteSlug: string) => void;
  pendingSiteRequestsCount?: number;
  onOpenAdminSiteRequests?: () => void;
  focusSiteApplication?: boolean;
}

export const SchoolAccessModal: React.FC<SchoolAccessModalProps> = ({
  isOpen,
  reasonTitle,
  reasonDescription,
  user,
  isSchoolAuthorized,
  isXimenAuthorized = false,
  requireXimenDomain = false,
  isTeacherAdmin,
  isSigningIn,
  authError,
  onClearAuthError,
  onSchoolSignIn,
  onXimenSignIn,
  onAdminSignIn,
  onSignOut,
  onClose,
  mySiteRequest = null,
  mySite = null,
  onSubmitSiteRequest,
  onOpenMySite,
  pendingSiteRequestsCount = 0,
  onOpenAdminSiteRequests,
  focusSiteApplication = false,
}) => {
  const siteSectionAnchorRef = useRef<HTMLDivElement>(null);
  const [isSiteApplyExpanded, setIsSiteApplyExpanded] = useState(
    focusSiteApplication,
  );

  useEffect(() => {
    if (!isOpen) return;
    setIsSiteApplyExpanded(focusSiteApplication);
  }, [isOpen, focusSiteApplication]);

  useEffect(() => {
    if (!isOpen || !focusSiteApplication) return;
    const timer = window.setTimeout(() => {
      siteSectionAnchorRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isOpen, focusSiteApplication]);

  if (!isOpen) return null;

  const shouldRenderSiteSection =
    Boolean(onSubmitSiteRequest) &&
    (!requireXimenDomain || focusSiteApplication);
  const showExpandedSitePanel =
    isSiteApplyExpanded ||
    focusSiteApplication ||
    Boolean(mySite) ||
    mySiteRequest?.status === 'pending' ||
    mySiteRequest?.status === 'rejected';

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
                {requireXimenDomain ? 'HMES Community Access' : 'Teacher Access'}
              </p>
              <h2
                id="school-access-modal-title"
                className="font-editorial text-base sm:text-lg font-bold text-stone-950 truncate"
              >
                {reasonTitle || '教師 Google 帳號登入與服務'}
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
              '使用任一已驗證的 Google 帳號登入，即可參與會議簽到、管理個人資料，或申請開啟 1 位教師專屬的個人教學與班網；「領域社群」專區僅限登入西門國小教師帳號（@hmes.tp.edu.tw，不含學生帳號）瀏覽。'}
          </p>

          {!isSchoolAuthorized && (
            <div className="p-3.5 rounded-xl bg-sky-50/80 border border-sky-200 text-sky-950 text-xs flex items-start gap-2.5">
              <GraduationCap className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
              <div className="space-y-0.5 leading-relaxed">
                <div className="font-bold">學生免登入提醒（僅限教師登入）</div>
                <p className="text-sky-900">
                  西門國小學生帳號（
                  <span className="font-mono-tabular font-semibold">
                    hmes1xxxxx / s1xxxxx@hmes.tp.edu.tw
                  </span>
                  ）請勿由此登入。同學免登入即可直接瀏覽首頁文章、使用「教學資源平台」與練習「學力檢測互動題庫」！
                </p>
              </div>
            </div>
          )}

          {isSchoolAuthorized && user ? (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-2 text-xs sm:text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    已完成教師 Google 帳號驗證
                    {isTeacherAdmin
                      ? '（管理教師權限）'
                      : isXimenAuthorized
                        ? '（西門教師 @hmes.tp.edu.tw）'
                        : '（一般教師登入 · 可使用會議簽到與個人網站申請）'}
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
          ) : user && isHmesStudentEmail(user.email) ? (
            <div
              role="alert"
              className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <GraduationCap className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold">
                    目前登入為西門學生帳號（無教師身分權限）
                  </div>
                  <div className="mt-0.5 text-amber-900 break-all leading-relaxed">
                    您目前登入的是學生信箱{' '}
                    <span className="font-mono-tabular font-semibold">
                      {user.email}
                    </span>
                    （僅可使用「百年西門圖庫」下載素材），無法進入教師會議簽到、個人網站申請或「領域社群」。
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                登出學生帳號
              </button>
            </div>
          ) : user ? (
            <div
              role="alert"
              className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-semibold">目前登入帳號尚未完成電子郵件驗證</div>
                  <div className="mt-0.5 text-amber-900 break-all">
                    您目前登入的是 <span className="font-mono-tabular font-semibold">{user.email || '未識別帳號'}</span>，請改用已完成 Google 驗證的帳號重新登入。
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

          {requireXimenDomain && !isXimenAuthorized && (
            <div className="p-4 sm:p-5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-3">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1 text-xs sm:text-sm">
                  <div className="font-bold text-stone-950">
                    「領域社群」僅限西門國小教師（@hmes.tp.edu.tw）開啟
                  </div>
                  <p className="text-xs text-amber-900 leading-relaxed">
                    {user?.email
                      ? `您目前登入的帳號（${user.email}）可用於申請個人教學網站與一般登入；若要解鎖西門國小「領域社群」共備內容，請切換為 @hmes.tp.edu.tw 校內教師 Google 帳號。`
                      : '此專區彙整西門國小社群共備議程與內部資料，請登入 @hmes.tp.edu.tw 西門教師 Google 帳號解鎖瀏覽。'}
                  </p>
                </div>
              </div>
              {onXimenSignIn && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onXimenSignIn}
                    disabled={isSigningIn}
                    className="min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-xl transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>
                      {isSigningIn
                        ? '登入驗證中...'
                        : user
                          ? '切換為西門教師帳號（@hmes.tp.edu.tw）'
                          : '登入西門教師帳號（@hmes.tp.edu.tw）'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {!isSchoolAuthorized && (
            <div
              className={`grid grid-cols-1 ${
                requireXimenDomain ? '' : 'sm:grid-cols-2'
              } gap-3.5`}
            >
              {!requireXimenDomain && (
                <div className="p-4 rounded-xl bg-white border border-[#1E3A8A]/25 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 font-bold text-stone-950 text-sm">
                      <CalendarCheck className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                      <span>方法一：教師 Google 帳號登入</span>
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      不限信箱網域，使用教師 Google 帳號登入即可進行會議簽到並申請個人專屬網頁（已自動排除學生帳號 hmes1xxxxx / s1xxxxx）；「領域社群」需使用西門教師帳號。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onSchoolSignIn}
                    disabled={isSigningIn}
                    className="w-full min-h-[42px] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-xl transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>{isSigningIn ? '登入驗證中...' : 'Google 教師帳號登入'}</span>
                  </button>
                </div>
              )}

              <div className="p-4 rounded-xl bg-white border border-stone-200 flex flex-col justify-between gap-4">
                <div className="flex items-center gap-1.5 font-bold text-stone-950 text-sm">
                  <Sheet className="w-4 h-4 text-stone-700 shrink-0" />
                  <span>管理者登入</span>
                </div>
                <button
                  type="button"
                  onClick={onAdminSignIn}
                  disabled={isSigningIn}
                  className="w-full min-h-[42px] px-3.5 py-2 text-xs sm:text-sm font-semibold text-stone-800 bg-[#FBF9F5] border border-stone-300 hover:bg-stone-100 disabled:opacity-60 rounded-xl transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <Sheet className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                  <span>{isSigningIn ? '登入驗證中...' : '管理者登入'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Teacher Personal Website Application / Management Panel (1 Teacher = 1 Site) */}
          {shouldRenderSiteSection && onSubmitSiteRequest && (
            <div ref={siteSectionAnchorRef}>
              {showExpandedSitePanel ? (
                <TeacherSiteApplyPanel
                  user={user}
                  isSchoolAuthorized={isSchoolAuthorized}
                  mySiteRequest={mySiteRequest}
                  mySite={mySite}
                  onSubmitSiteRequest={onSubmitSiteRequest}
                  onOpenMySite={onOpenMySite}
                  onSchoolSignIn={onSchoolSignIn}
                  isSigningIn={isSigningIn}
                  defaultOpenForm={
                    focusSiteApplication ||
                    isSiteApplyExpanded ||
                    mySiteRequest?.status === 'rejected'
                  }
                  onAfterNavigate={onClose}
                />
              ) : (
                <div className="bg-white border border-stone-200 rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-stone-900 min-w-0">
                    <Globe className="w-4 h-4 text-[var(--site-primary)] shrink-0" />
                    <span className="truncate">我的個人教學網站與班網（1 師 1 站）</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsSiteApplyExpanded(true)}
                    className="px-3.5 py-2 text-xs font-semibold text-[var(--site-primary-contrast)] bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] rounded-xl inline-flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>我要申請網站</span>
                  </button>
                </div>
              )}
            </div>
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
