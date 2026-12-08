import React, {useEffect, useMemo, useState} from 'react';
import {User} from 'firebase/auth';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ExternalLink,
  Globe,
  PauseCircle,
  PlayCircle,
  ShieldCheck,
  Sheet,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  approveTeacherSiteRequest,
  buildTeacherSiteUrl,
  deleteTeacherSiteByAdmin,
  deleteTeacherSiteRequestByAdmin,
  rejectTeacherSiteRequest,
  setTeacherSiteStatus,
  subscribeAllSiteRequestsForAdmin,
  subscribeAllTeacherSitesForAdmin,
} from '../services/teacherSitesDb';
import {TeacherSiteConfig, TeacherSiteRequest} from '../types/journal';
import {
  TeacherSiteApplyPanel,
  TeacherSiteRequestSubmitInput,
} from './TeacherSiteApplyPanel';

interface AdminSiteRequestsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSite: (siteSlug: string) => void;
  user?: User | null;
  isSchoolAuthorized?: boolean;
  isSigningIn?: boolean;
  mySiteRequest?: TeacherSiteRequest | null;
  mySite?: TeacherSiteConfig | null;
  onSubmitSiteRequest?: (input: TeacherSiteRequestSubmitInput) => Promise<void>;
  onSchoolSignIn?: () => void;
}

type ModalTab = 'requests' | 'sites';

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

export const AdminSiteRequestsModal: React.FC<AdminSiteRequestsModalProps> = ({
  isOpen,
  onClose,
  onOpenSite,
  user = null,
  isSchoolAuthorized = false,
  isSigningIn = false,
  mySiteRequest = null,
  mySite = null,
  onSubmitSiteRequest,
  onSchoolSignIn,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('requests');
  const [requests, setRequests] = useState<TeacherSiteRequest[]>([]);
  const [sites, setSites] = useState<TeacherSiteConfig[]>([]);
  const [requestFilter, setRequestFilter] = useState<'pending' | 'all'>(
    'pending',
  );
  const [noteByUid, setNoteByUid] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(
    null,
  );
  const [confirmDeleteRequestUid, setConfirmDeleteRequestUid] = useState<
    string | null
  >(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showSelfApplyPanel, setShowSelfApplyPanel] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage(null);
    setStatusMessage(null);
    const unsubReq = subscribeAllSiteRequestsForAdmin(
      (list) => setRequests(list),
      (err) => setErrorMessage(err.message),
    );
    const unsubSites = subscribeAllTeacherSitesForAdmin(
      (list) => setSites(list),
      (err) => setErrorMessage(err.message),
    );
    return () => {
      unsubReq();
      unsubSites();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'pending').length,
    [requests],
  );

  const displayedRequests = useMemo(() => {
    if (requestFilter === 'pending') {
      return requests.filter((r) => r.status === 'pending');
    }
    return requests;
  }, [requests, requestFilter]);

  if (!isOpen) return null;

  const handleApprove = async (req: TeacherSiteRequest) => {
    setBusyId(req.ownerUid);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const note = (noteByUid[req.ownerUid] || '').trim();
      await approveTeacherSiteRequest(
        req,
        note || '已核准開通個人教學網站與專屬班網空間',
      );
      setStatusMessage(
        `已核准「${req.applicantName} 老師」開通個人網站（?site=${req.requestedSlug}），並已同步發送審核通過通知至教師首頁！`,
      );
    } catch (err: any) {
      setErrorMessage(err?.message || '核准申請失敗，請稍後再試。');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: TeacherSiteRequest) => {
    setBusyId(req.ownerUid);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const note = (noteByUid[req.ownerUid] || '').trim();
      await rejectTeacherSiteRequest(
        req,
        note || '請調整申請網址代碼或用途說明後重新送出。',
      );
      setStatusMessage(
        `已退回「${req.applicantName}」的申請，並已同步發送審核提醒通知至教師首頁。`,
      );
    } catch (err: any) {
      setErrorMessage(err?.message || '退回申請失敗，請稍後再試。');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSiteStatus = async (site: TeacherSiteConfig) => {
    const nextStatus = site.status === 'active' ? 'suspended' : 'active';
    setBusyId(site.siteSlug);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await setTeacherSiteStatus(site.siteSlug, nextStatus);
      setStatusMessage(
        nextStatus === 'active'
          ? `已恢復「${site.siteTitle}」對外開放。`
          : `已暫停「${site.siteTitle}」網站顯示。`,
      );
    } catch (err: any) {
      setErrorMessage(err?.message || '變更網站狀態失敗。');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSite = async (site: TeacherSiteConfig) => {
    setBusyId(site.siteSlug);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await deleteTeacherSiteByAdmin(site);
      setConfirmDeleteSlug(null);
      setStatusMessage(`已移除教師網站紀錄「${site.siteTitle}」（${site.siteSlug}）。`);
    } catch (err: any) {
      setErrorMessage(err?.message || '移除網站失敗。');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRequest = async (req: TeacherSiteRequest) => {
    setBusyId(req.ownerUid);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await deleteTeacherSiteRequestByAdmin(req.ownerUid);
      setConfirmDeleteRequestUid(null);
      setStatusMessage(
        `已刪除「${req.applicantName}」的網站申請紀錄（?site=${req.requestedSlug}）。`,
      );
    } catch (err: any) {
      setErrorMessage(err?.message || '刪除申請紀錄失敗。');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-stone-950/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-sites-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] bg-[#FBF9F5] border border-stone-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="px-4 sm:px-6 py-4 bg-white border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-mono-tabular uppercase tracking-wider text-[#1E3A8A] font-semibold">
                Multi-Tenant Site Governance
              </p>
              <h2
                id="admin-sites-modal-title"
                className="font-editorial text-lg font-bold text-stone-950 truncate"
              >
                教師個人網站申請審核與開通管理（1 師 1 站）
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="關閉審核視窗"
            className="p-2 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Sub-Navigation */}
        <div className="px-4 sm:px-6 py-2.5 bg-[#F7F4EE] border-b border-stone-200 flex items-center gap-2 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-xl border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'requests'
                ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                : 'bg-white text-stone-700 border-stone-200 hover:border-stone-300'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>待審核與申請紀錄</span>
            {pendingCount > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[11px] font-mono-tabular ${
                  activeTab === 'requests'
                    ? 'bg-white/20 text-white'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {pendingCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('sites')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-xl border inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'sites'
                ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                : 'bg-white text-stone-700 border-stone-200 hover:border-stone-300'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>已開通教師網站 ({sites.length})</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {errorMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-start justify-between gap-2"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="text-red-700 hover:underline shrink-0"
              >
                關閉
              </button>
            </div>
          )}

          {statusMessage && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{statusMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="text-emerald-800 hover:underline shrink-0"
              >
                關閉
              </button>
            </div>
          )}

          {/* Self-service website application guide for signed-in teachers without a site */}
          {onSubmitSiteRequest && !mySite && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-white border border-stone-200 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-bold text-stone-950 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#1E3A8A] shrink-0" />
                    <span>
                      {mySiteRequest?.status === 'pending'
                        ? '您有一筆個人網站申請已同步至 Firebase 等待審核'
                        : '尚未持有自己的專屬教師網站？'}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500">
                    {mySiteRequest?.status === 'pending'
                      ? `申請代碼 ?site=${mySiteRequest.requestedSlug}，可直接於下方清單核准開通。`
                      : '可點右側「我要申請網站」填寫建站資料並同步至 Firebase 申請清單。'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSelfApplyPanel((prev) => !prev)}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-xl inline-flex items-center gap-1.5 shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {showSelfApplyPanel
                      ? '收合申請表單'
                      : mySiteRequest?.status === 'pending'
                        ? '查看我的申請狀態'
                        : '我要申請網站'}
                  </span>
                </button>
              </div>

              {showSelfApplyPanel && (
                <TeacherSiteApplyPanel
                  user={user}
                  isSchoolAuthorized={isSchoolAuthorized}
                  mySiteRequest={mySiteRequest}
                  mySite={mySite}
                  onSubmitSiteRequest={onSubmitSiteRequest}
                  onOpenMySite={onOpenSite}
                  onSchoolSignIn={onSchoolSignIn}
                  isSigningIn={isSigningIn}
                  defaultOpenForm
                  onAfterNavigate={onClose}
                />
              )}
            </div>
          )}

          {activeTab === 'requests' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setRequestFilter('pending')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 ${
                      requestFilter === 'pending'
                        ? 'bg-white border-stone-900 text-stone-950 font-semibold'
                        : 'bg-white/70 border-stone-200 text-stone-600'
                    }`}
                  >
                    僅看待審核 ({pendingCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRequestFilter('all')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 ${
                      requestFilter === 'all'
                        ? 'bg-white border-stone-900 text-stone-950 font-semibold'
                        : 'bg-white/70 border-stone-200 text-stone-600'
                    }`}
                  >
                    全部申請 ({requests.length})
                  </button>
                </div>
                <span className="text-[11px] text-stone-500">
                  核准後預設開啟：教學專欄、班網（會議簽到由教師自行開啟）
                </span>
              </div>

              {displayedRequests.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-sm text-stone-500">
                  {requestFilter === 'pending'
                    ? '目前沒有待審核的教師網站申請。'
                    : '目前尚無任何教師網站申請紀錄。'}
                </div>
              ) : (
                <div className="space-y-3">
                  {displayedRequests.map((req) => {
                    const isBusy = busyId === req.ownerUid;
                    const isConfirmDelReq =
                      confirmDeleteRequestUid === req.ownerUid;
                    return (
                      <article
                        key={req.id}
                        className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span
                                className={`px-2 py-0.5 rounded-md font-semibold ${
                                  req.status === 'pending'
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                    : req.status === 'approved'
                                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                      : 'bg-red-50 text-red-800 border border-red-200'
                                }`}
                              >
                                {req.status === 'pending'
                                  ? '待審核'
                                  : req.status === 'approved'
                                    ? '已核准'
                                    : '已退回'}
                              </span>
                              <span className="font-mono-tabular text-stone-500">
                                ?site={req.requestedSlug}
                              </span>
                              <span className="text-stone-400">·</span>
                              <span className="font-mono-tabular text-stone-500">
                                申請時間：{formatDateTime(req.createdAtMs)}
                              </span>
                            </div>

                            <h3 className="font-editorial text-base font-bold text-stone-950">
                              {req.siteTitle}
                            </h3>
                            <p className="text-xs text-stone-600">
                              申請人：
                              <strong className="text-stone-900">
                                {req.applicantName}
                              </strong>{' '}
                              （<span className="font-mono-tabular">{req.ownerEmail}</span>）
                              {req.siteSubtitle ? ` · ${req.siteSubtitle}` : ''}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {req.status === 'approved' && (
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenSite(req.requestedSlug);
                                  onClose();
                                }}
                                className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-[#1E3A8A]/5 border border-[#1E3A8A]/25 rounded-xl hover:bg-[#1E3A8A]/10 inline-flex items-center gap-1 shrink-0"
                              >
                                <span>前往該教師網站</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {isConfirmDelReq ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteRequest(req)}
                                  className="min-h-[36px] px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-xl hover:bg-red-700 disabled:opacity-50"
                                >
                                  確認刪除
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRequestUid(null)}
                                  className="min-h-[36px] px-2.5 py-1.5 text-xs text-stone-600 bg-stone-100 rounded-xl hover:bg-stone-200"
                                >
                                  取消
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  setConfirmDeleteRequestUid(req.ownerUid)
                                }
                                title="刪除這筆申請紀錄"
                                aria-label={`刪除 ${req.applicantName} 的申請紀錄`}
                                className="min-h-[36px] min-w-[36px] px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:text-red-700 bg-white border border-stone-200 hover:border-red-300 hover:bg-red-50 rounded-xl inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>刪除紀錄</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="p-3 bg-[#FBF9F5] border border-stone-200/80 rounded-xl text-xs text-stone-700 leading-relaxed">
                          <strong className="text-stone-900">申請用途：</strong>
                          {req.purpose}
                        </div>

                        {req.status === 'pending' ? (
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1">
                            <input
                              type="text"
                              value={noteByUid[req.ownerUid] ?? ''}
                              onChange={(e) =>
                                setNoteByUid((prev) => ({
                                  ...prev,
                                  [req.ownerUid]: e.target.value,
                                }))
                              }
                              placeholder="審核備註或退回原因（選填）"
                              className="flex-1 h-9 px-3 text-xs bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                            />
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleReject(req)}
                                className="px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-300 rounded-xl hover:bg-red-50 disabled:opacity-50 inline-flex items-center gap-1"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>退回</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleApprove(req)}
                                className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-xl hover:bg-[#172554] disabled:opacity-50 inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {isBusy ? '開通中...' : '核准並建立專屬網站'}
                                </span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          req.reviewNote && (
                            <div className="text-xs text-stone-500">
                              審核備註：{req.reviewNote}
                            </div>
                          )
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'sites' && (
            <div className="space-y-3">
              {sites.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-sm text-stone-500">
                  目前尚無已開通的教師個人網站。
                </div>
              ) : (
                sites.map((site) => {
                  const isBusy = busyId === site.siteSlug;
                  const isConfirmDel = confirmDeleteSlug === site.siteSlug;
                  return (
                    <article
                      key={site.siteSlug}
                      className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`px-2 py-0.5 rounded-md font-semibold ${
                                site.status === 'active'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {site.status === 'active' ? '啟用中' : '已暫停'}
                            </span>
                            <span className="font-mono-tabular text-stone-500">
                              ?site={site.siteSlug}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${
                                site.spreadsheetId
                                  ? 'bg-[#1E3A8A]/5 text-[#1E3A8A]'
                                  : 'bg-stone-100 text-stone-500'
                              }`}
                            >
                              <Sheet className="w-3 h-3" />
                              <span>
                                {site.spreadsheetId
                                  ? '已連結個人 Google Sheet'
                                  : '尚未建立 Google Sheet'}
                              </span>
                            </span>
                          </div>
                          <h3 className="font-editorial text-base font-bold text-stone-950">
                            {site.siteTitle}
                          </h3>
                          <p className="text-xs text-stone-600">
                            擁有教師：{site.ownerName}（
                            <span className="font-mono-tabular">
                              {site.ownerEmail}
                            </span>
                            ） · 開啟頻道：
                            {[
                              site.enabledChannels.journal && '教學專欄',
                              site.enabledChannels.classBoard && '班網',
                              site.enabledChannels.meetings && '會議簽到',
                              site.enabledChannels.resources && '教學資源',
                              site.enabledChannels.assessment && '檢測題庫',
                            ]
                              .filter(Boolean)
                              .join('、')}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onOpenSite(site.siteSlug);
                              onClose();
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-[#1E3A8A]/5 border border-[#1E3A8A]/25 rounded-xl hover:bg-[#1E3A8A]/10 inline-flex items-center gap-1"
                          >
                            <span>開啟網頁</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleSiteStatus(site)}
                            className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-xl hover:bg-stone-50 inline-flex items-center gap-1"
                          >
                            {site.status === 'active' ? (
                              <>
                                <PauseCircle className="w-3.5 h-3.5 text-amber-700" />
                                <span>暫停</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle className="w-3.5 h-3.5 text-emerald-700" />
                                <span>啟用</span>
                              </>
                            )}
                          </button>

                          {isConfirmDel ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeleteSite(site)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-xl hover:bg-red-700"
                              >
                                確認刪除
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSlug(null)}
                                className="px-2 py-1.5 text-xs text-stone-600 bg-stone-100 rounded-xl"
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteSlug(site.siteSlug)}
                              className="p-2 text-stone-500 hover:text-red-700 rounded-lg hover:bg-red-50 transition-colors"
                              aria-label={`刪除 ${site.siteTitle}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="text-[11px] font-mono-tabular text-stone-400 truncate">
                        網址：{buildTeacherSiteUrl(site.siteSlug)}
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
