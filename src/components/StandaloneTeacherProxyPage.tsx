import React, {useEffect, useMemo, useState} from 'react';
import {User} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CalendarCheck,
  Check,
  CheckCircle2,
  ClipboardCheck,
  LogIn,
  LogOut,
  MapPin,
  PenTool,
  Search,
  UserCheck,
} from 'lucide-react';
import {
  checkIsTeacherAdmin,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from '../services/googleAuth';
import {subscribeSharedSiteConfig} from '../services/firestoreSync';
import {
  isValidSignatureDataUrl,
  isWildcardPresetTeacherEntry,
  matchRosterTeacherWithCheckin,
  MeetingCheckin,
  MeetingSession,
  MeetingTenantScope,
  parsePresetTeacherEntry,
  submitAdminProxyTeacherAttendance,
  subscribeAllCheckinsForAdmin,
  subscribeMeetingRosters,
  subscribeMeetings,
} from '../services/meetingCheckinDb';
import {
  archiveSingleSignatureToWorkspace,
  DEFAULT_SIGNATURE_DRIVE_FOLDER,
  DEFAULT_SIGNATURE_SHEET_TAB,
} from '../services/signatureStorage';
import {subscribeTeacherSiteBySlug} from '../services/teacherSitesDb';
import {SignatureStorageConfig, TeacherSiteConfig} from '../types/journal';
import {SignaturePad} from './SignaturePad';

interface StandaloneTeacherProxyPageProps {
  initialMeetingId?: string;
  siteSlug?: string;
  onBackToApp?: () => void;
}

export const StandaloneTeacherProxyPage: React.FC<
  StandaloneTeacherProxyPageProps
> = ({initialMeetingId, siteSlug, onBackToApp}) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isRootAdmin, setIsRootAdmin] = useState(false);
  const [isCheckingAdmin, setIsCheckingAdmin] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [hasAccessToken, setHasAccessToken] = useState(false);

  const [site, setSite] = useState<TeacherSiteConfig | null>(null);
  const [hasLoadedSite, setHasLoadedSite] = useState(!siteSlug);
  const [sharedSigConfig, setSharedSigConfig] = useState<SignatureStorageConfig | null>(
    null,
  );

  const [meetings, setMeetings] = useState<MeetingSession[]>([]);
  const [rostersById, setRostersById] = useState<Record<string, string[]>>({});
  const [allCheckins, setAllCheckins] = useState<MeetingCheckin[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);

  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(
    initialMeetingId || null,
  );
  const [rosterSearch, setRosterSearch] = useState('');
  const [isManualMode, setIsManualMode] = useState(false);
  const [showSignedList, setShowSignedList] = useState(false);

  const [proxyName, setProxyName] = useState('');
  const [proxyEmail, setProxyEmail] = useState('');
  const [proxyRoleNote, setProxyRoleNote] = useState('');
  const [sigDataUrl, setSigDataUrl] = useState<string | null>(null);
  const [padNonce, setPadNonce] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [dbError, setDbError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const displayOrgName = site?.siteTitle?.trim() || '臺北市西門國小';

  useEffect(() => {
    document.title = `${displayOrgName}｜教師會議現場代簽專頁`;
  }, [displayOrgName]);

  useEffect(() => {
    if (!siteSlug) {
      setSite(null);
      setHasLoadedSite(true);
      return;
    }
    setHasLoadedSite(false);
    const unsub = subscribeTeacherSiteBySlug(siteSlug, (found) => {
      setSite(found);
      setHasLoadedSite(true);
    });
    return () => unsub();
  }, [siteSlug]);

  useEffect(() => {
    const unsub = subscribeSharedSiteConfig((cfg) => {
      if (cfg?.signatureStorageTarget) {
        setSharedSigConfig({
          target: cfg.signatureStorageTarget,
          sheetId: cfg.signatureSheetId || '',
          sheetTabName: cfg.signatureSheetTabName || DEFAULT_SIGNATURE_SHEET_TAB,
          driveFolderName:
            cfg.signatureDriveFolderName || DEFAULT_SIGNATURE_DRIVE_FOLDER,
        });
      } else {
        setSharedSigConfig(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsubAuth = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setHasAccessToken(Boolean(token));
        setAuthReady(true);
      },
      (authedUser) => {
        setUser(authedUser);
        setHasAccessToken(Boolean(getAccessToken()));
        setAuthReady(true);
      },
    );
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    let active = true;
    if (!authReady) return;
    if (!user) {
      setIsRootAdmin(false);
      setIsCheckingAdmin(false);
      return;
    }
    setIsCheckingAdmin(true);
    void checkIsTeacherAdmin(user)
      .then((res) => {
        if (!active) return;
        setIsRootAdmin(res);
      })
      .finally(() => {
        if (active) setIsCheckingAdmin(false);
      });
    return () => {
      active = false;
    };
  }, [authReady, user]);

  const isAuthorizedAdmin = siteSlug
    ? Boolean(user && site && user.uid === site.ownerUid)
    : Boolean(user && isRootAdmin);

  const meetingScope = useMemo<MeetingTenantScope | undefined>(() => {
    if (!siteSlug) return undefined;
    return {
      siteSlug,
      siteOwnerUid: site?.ownerUid ?? null,
    };
  }, [siteSlug, site?.ownerUid]);

  useEffect(() => {
    if (!authReady || isCheckingAdmin || !hasLoadedSite) return;
    if (!isAuthorizedAdmin) {
      setMeetings([]);
      setRostersById({});
      setAllCheckins([]);
      setIsLoadingData(false);
      return;
    }

    setIsLoadingData(true);
    setDbError(null);
    const unsubMeetings = subscribeMeetings(
      (list) => {
        const teacherOnly = list.filter((m) => m.audience !== 'parent');
        setMeetings(teacherOnly);
        setIsLoadingData(false);
      },
      (err) => {
        setDbError(err.message);
        setIsLoadingData(false);
      },
      meetingScope,
    );
    const unsubRosters = subscribeMeetingRosters(
      (map) => setRostersById(map),
      undefined,
      meetingScope,
    );
    const unsubCheckins = subscribeAllCheckinsForAdmin(
      (rows) => setAllCheckins(rows),
      (err) => setDbError(err.message),
      meetingScope,
    );

    return () => {
      unsubMeetings();
      unsubRosters();
      unsubCheckins();
    };
  }, [
    authReady,
    isCheckingAdmin,
    hasLoadedSite,
    isAuthorizedAdmin,
    meetingScope,
  ]);

  // Select target meeting automatically
  useEffect(() => {
    if (meetings.length === 0) return;
    if (initialMeetingId && meetings.some((m) => m.id === initialMeetingId)) {
      setSelectedMeetingId(initialMeetingId);
      return;
    }
    if (selectedMeetingId && meetings.some((m) => m.id === selectedMeetingId)) {
      return;
    }
    const firstOpen = meetings.find((m) => m.isOpen);
    setSelectedMeetingId(firstOpen ? firstOpen.id : meetings[0]?.id ?? null);
  }, [meetings, initialMeetingId, selectedMeetingId]);

  const targetMeeting = useMemo(() => {
    if (!selectedMeetingId) return meetings[0] ?? null;
    return meetings.find((m) => m.id === selectedMeetingId) ?? meetings[0] ?? null;
  }, [meetings, selectedMeetingId]);

  // Reset form selections when switching meetings
  useEffect(() => {
    setProxyName('');
    setProxyEmail('');
    setProxyRoleNote('');
    setSigDataUrl(null);
    setPadNonce((n) => n + 1);
    setRosterSearch('');
    setIsManualMode(false);
    setShowSignedList(false);
  }, [targetMeeting?.id]);

  const meetingRosterRecords = useMemo(() => {
    if (!targetMeeting) return [];
    return allCheckins.filter((c) => c.meetingId === targetMeeting.id);
  }, [allCheckins, targetMeeting]);

  const parsedPresetEntries = useMemo(() => {
    if (!targetMeeting) return [];
    const raw = rostersById[targetMeeting.id] || [];
    return raw
      .map(parsePresetTeacherEntry)
      .filter((entry) => !isWildcardPresetTeacherEntry(entry));
  }, [rostersById, targetMeeting]);

  const unsignedEntries = useMemo(
    () =>
      parsedPresetEntries.filter(
        (entry) => !matchRosterTeacherWithCheckin(entry, meetingRosterRecords),
      ),
    [parsedPresetEntries, meetingRosterRecords],
  );

  const effectiveManualMode = parsedPresetEntries.length === 0 || isManualMode;

  const filteredUnsigned = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return unsignedEntries;
    return unsignedEntries.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.roleOrNote.toLowerCase().includes(q),
    );
  }, [unsignedEntries, rosterSearch]);

  const effectiveSigStorageConfig: SignatureStorageConfig | null = useMemo(() => {
    if (siteSlug && site?.signatureStorageTarget) {
      return {
        target: site.signatureStorageTarget,
        sheetId: site.signatureSheetId || '',
        sheetTabName: site.signatureSheetTabName || DEFAULT_SIGNATURE_SHEET_TAB,
        driveFolderName:
          site.signatureDriveFolderName || DEFAULT_SIGNATURE_DRIVE_FOLDER,
      };
    }
    return sharedSigConfig;
  }, [siteSlug, site, sharedSigConfig]);

  const handleSignIn = async () => {
    setDbError(null);
    setIsSigningIn(true);
    try {
      const res = await googleSignIn();
      if (res) {
        setUser(res.user);
        setHasAccessToken(Boolean(res.accessToken));
      }
    } catch (err: any) {
      setDbError(err?.message || 'Google 登入失敗，請再試一次。');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleProxySubmit = async () => {
    if (!targetMeeting || !isAuthorizedAdmin) return;
    if (!proxyName.trim()) {
      setDbError('請點選或輸入與會教師姓名。');
      return;
    }
    if (!isValidSignatureDataUrl(sigDataUrl)) {
      setDbError('請先於下方簽名框親自手寫簽名後再送出。');
      return;
    }

    setDbError(null);
    setStatusBanner(null);
    setIsSubmitting(true);
    try {
      const rand = Math.random().toString(36).slice(2, 8);
      const presetCheckinId = `${targetMeeting.id.trim().slice(0, 90)}_proxy_${Date.now()}_${rand}`;
      let finalSigUrl = sigDataUrl;
      let sigStorageType: 'firestore' | 'drive' | 'sheet' = 'firestore';
      let sigDriveFileId = '';
      let sigSheetId = '';
      let sigSheetTab = '';

      const token = hasAccessToken ? getAccessToken() : null;
      if (
        effectiveSigStorageConfig &&
        token &&
        (effectiveSigStorageConfig.target === 'drive' ||
          Boolean(effectiveSigStorageConfig.sheetId))
      ) {
        try {
          const archived = await archiveSingleSignatureToWorkspace({
            audience: 'teacher',
            checkinId: presetCheckinId,
            meetingId: targetMeeting.id,
            meetingTitle: targetMeeting.title,
            signerName: proxyName.trim(),
            signerMeta: proxyEmail.trim() || proxyRoleNote.trim(),
            attendanceStatus: '出席',
            checkedInAtMs: Date.now(),
            signatureDataUrl: sigDataUrl,
            storageConfig: effectiveSigStorageConfig,
            accessToken: token,
          });
          finalSigUrl = archived.signatureDataUrl;
          sigStorageType = archived.signatureStorageType;
          sigDriveFileId = archived.signatureDriveFileId || '';
          sigSheetId = archived.signatureSheetId || '';
          sigSheetTab = archived.signatureSheetTab || '';
        } catch (archiveErr) {
          console.warn(
            'Standalone proxy direct signature archive failed; falling back to Firestore staging:',
            archiveErr,
          );
        }
      }

      await submitAdminProxyTeacherAttendance(
        {
          meetingId: targetMeeting.id,
          meetingTitle: targetMeeting.title,
          teacherName: proxyName.trim(),
          teacherEmail: proxyEmail.trim(),
          roleOrNote: proxyRoleNote.trim(),
          attendanceNote: '現場平板代簽',
          signatureDataUrl: finalSigUrl,
          signatureStorageType: sigStorageType,
          signatureDriveFileId: sigDriveFileId,
          signatureSheetId: sigSheetId,
          signatureSheetTab: sigSheetTab,
          presetCheckinId,
        },
        meetingScope,
      );

      const completedName = proxyName.trim();
      setStatusBanner(
        `已完成「${completedName}」現場簽到！下一位教師可直接點選姓名簽名。`,
      );
      setProxyName('');
      setProxyEmail('');
      setProxyRoleNote('');
      setSigDataUrl(null);
      setPadNonce((n) => n + 1);
      setIsManualMode(false);
    } catch (err: any) {
      setDbError(err?.message || '送出現場簽到失敗，請稍後再試。');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-stone-900 flex flex-col">
      <header className="bg-white border-b border-stone-200 px-4 sm:px-6 py-4">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#1E3A8A]/10 text-[#1E3A8A] border border-[#1E3A8A]/20 flex items-center justify-center shrink-0">
              <PenTool className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#1E3A8A] tracking-wide">
                {displayOrgName} · 教師社群會議
              </p>
              <h1 className="font-editorial text-lg sm:text-xl font-bold text-stone-950 truncate">
                教師現場代簽專頁
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user && (
              <button
                type="button"
                onClick={() => void logout()}
                className="px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg inline-flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">登出</span>
              </button>
            )}
            {onBackToApp && (
              <button
                type="button"
                onClick={onBackToApp}
                className="px-3 py-1.5 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>返回網站</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-6 py-5 sm:py-8">
        <div className="max-w-2xl mx-auto space-y-4">
          {dbError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs sm:text-sm flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span className="break-words">{dbError}</span>
              </div>
              <button
                type="button"
                onClick={() => setDbError(null)}
                className="text-xs font-medium text-red-700 hover:underline shrink-0"
              >
                關閉
              </button>
            </div>
          )}

          {statusBanner && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs sm:text-sm flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{statusBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="text-xs font-medium text-emerald-800 hover:underline shrink-0"
              >
                關閉
              </button>
            </div>
          )}

          {!authReady || isCheckingAdmin || !hasLoadedSite ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
              正在確認管理教師授權狀態...
            </div>
          ) : !user ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-4">
              <CalendarCheck className="w-10 h-10 text-[#1E3A8A] mx-auto" />
              <div className="space-y-1.5">
                <h2 className="font-editorial text-xl font-bold text-stone-950">
                  管理教師登入後即可啟用現場代簽
                </h2>
                <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto">
                  完成登入後，與會教師只需在平板上點選自己姓名並手寫簽名即可連續簽到。
                </p>
              </div>
              <button
                type="button"
                disabled={isSigningIn}
                onClick={handleSignIn}
                className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-xl inline-flex items-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                <span>{isSigningIn ? '登入中...' : 'Google 管理教師登入'}</span>
              </button>
            </div>
          ) : !isAuthorizedAdmin ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-4">
              <AlertCircle className="w-10 h-10 text-amber-600 mx-auto" />
              <div className="space-y-1.5">
                <h2 className="font-editorial text-xl font-bold text-stone-950">
                  此帳號尚未具備管理權限
                </h2>
                <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto">
                  目前登入：{user.email}。現場代簽專頁僅限會議管理教師開啟。
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignIn}
                className="min-h-[42px] px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-xl inline-flex items-center gap-1.5"
              >
                <LogIn className="w-4 h-4" />
                <span>切換管理教師帳號</span>
              </button>
            </div>
          ) : isLoadingData ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
              正在載入會議與教師名單...
            </div>
          ) : !targetMeeting ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-2">
              <CalendarCheck className="w-10 h-10 text-stone-400 mx-auto" />
              <h2 className="font-editorial text-lg font-bold text-stone-900">
                目前尚無教師會議場次
              </h2>
              <p className="text-xs sm:text-sm text-stone-600">
                請先於管理後台建立教師會議場次後再開啟現場代簽專頁。
              </p>
            </div>
          ) : (
            <>
              {meetings.length > 1 && (
                <div className="bg-white border border-stone-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label
                    htmlFor="proxy-meeting-selector"
                    className="text-xs font-semibold text-stone-700 shrink-0"
                  >
                    切換會議場次
                  </label>
                  <select
                    id="proxy-meeting-selector"
                    value={targetMeeting.id}
                    onChange={(e) => setSelectedMeetingId(e.target.value)}
                    className="w-full sm:w-auto sm:min-w-[260px] h-9 px-3 text-xs sm:text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  >
                    {meetings.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.isOpen ? '開放中 · ' : '已關閉 · '}
                        {m.title}（{m.meetingDate}）
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <article className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-6 space-y-5 shadow-xs">
                <div className="space-y-2 border-b border-stone-100 pb-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span
                      className={`font-semibold ${
                        targetMeeting.isOpen
                          ? 'text-emerald-800'
                          : 'text-stone-500'
                      }`}
                    >
                      {targetMeeting.isOpen ? '開放現場簽到' : '已關閉（現場補簽模式）'}
                    </span>
                    <span aria-hidden="true" className="text-stone-300">
                      ·
                    </span>
                    <span className="font-mono-tabular text-stone-600">
                      {targetMeeting.meetingDate}
                    </span>
                    {targetMeeting.location && (
                      <>
                        <span aria-hidden="true" className="text-stone-300">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1 text-stone-600">
                          <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                          <span>{targetMeeting.location}</span>
                        </span>
                      </>
                    )}
                  </div>

                  <h2 className="font-editorial text-xl sm:text-2xl font-bold text-stone-950 leading-snug break-words">
                    {targetMeeting.title}
                  </h2>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600 pt-0.5">
                    <div className="font-mono-tabular">
                      {parsedPresetEntries.length > 0 ? (
                        <span>
                          應到 {parsedPresetEntries.length} 人 · 已完成{' '}
                          <strong className="text-emerald-800">
                            {meetingRosterRecords.length}
                          </strong>{' '}
                          人 · 待簽到{' '}
                          <strong className="text-[#1E3A8A]">
                            {unsignedEntries.length}
                          </strong>{' '}
                          人
                        </span>
                      ) : (
                        <span>
                          已簽到{' '}
                          <strong className="text-emerald-800">
                            {meetingRosterRecords.length}
                          </strong>{' '}
                          人
                        </span>
                      )}
                    </div>
                    {meetingRosterRecords.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowSignedList((prev) => !prev)}
                        className="text-xs font-medium text-[#1E3A8A] hover:underline"
                      >
                        {showSignedList
                          ? '隱藏已簽名單'
                          : `查看已簽 (${meetingRosterRecords.length})`}
                      </button>
                    )}
                  </div>

                  {showSignedList && meetingRosterRecords.length > 0 && (
                    <div className="pt-2 text-xs text-stone-700 leading-relaxed border-t border-stone-100">
                      已簽到：{meetingRosterRecords.map((r) => r.userName).join('、')}
                    </div>
                  )}
                </div>

                {/* Step 1: Select Teacher */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-800">
                      {effectiveManualMode
                        ? '1. 輸入與會教師姓名 *'
                        : `1. 點選您的姓名（待簽到 ${unsignedEntries.length} 位）*`}
                    </span>
                    {parsedPresetEntries.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextManual = !isManualMode;
                          setIsManualMode(nextManual);
                          if (nextManual) {
                            setProxyName('');
                            setProxyEmail('');
                            setProxyRoleNote('');
                          }
                        }}
                        className="text-[11px] font-medium text-[#1E3A8A] hover:underline"
                      >
                        {effectiveManualMode ? '回名單點選' : '其他教師手動輸入'}
                      </button>
                    )}
                  </div>

                  {!effectiveManualMode ? (
                    <div className="space-y-2.5">
                      {unsignedEntries.length > 10 && (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={rosterSearch}
                            onChange={(e) => setRosterSearch(e.target.value)}
                            placeholder="搜尋待簽姓名或職務..."
                            className="w-full sm:w-64 h-9 pl-8 pr-3 text-xs bg-[#FBF9F5] border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                          />
                        </div>
                      )}

                      {filteredUnsigned.length > 0 ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {filteredUnsigned.map((entry) => {
                            const active = proxyName.trim() === entry.name;
                            return (
                              <button
                                key={entry.raw}
                                type="button"
                                onClick={() => {
                                  setProxyName(entry.name);
                                  setProxyEmail(entry.email || '');
                                  setProxyRoleNote(entry.roleOrNote);
                                  setStatusBanner(null);
                                  setDbError(null);
                                }}
                                className={`min-h-[48px] px-3 py-2 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 ${
                                  active
                                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] shadow-2xs'
                                    : 'bg-[#FBF9F5] text-stone-900 border-stone-300 hover:border-[#1E3A8A]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-xs sm:text-sm truncate">
                                    {entry.name}
                                  </div>
                                  {entry.roleOrNote && (
                                    <div
                                      className={`text-[11px] truncate ${
                                        active ? 'text-white/80' : 'text-stone-500'
                                      }`}
                                    >
                                      {entry.roleOrNote}
                                    </div>
                                  )}
                                </div>
                                {active && <Check className="w-4 h-4 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="py-6 text-center text-xs sm:text-sm text-stone-600 bg-[#FBF9F5] border border-stone-200 rounded-xl">
                          {unsignedEntries.length === 0 ? (
                            <span className="inline-flex items-center gap-1.5 text-emerald-800 font-semibold">
                              <UserCheck className="w-4 h-4" />
                              <span>名單內教師已全數完成簽到！</span>
                            </span>
                          ) : (
                            '找不到符合搜尋的教師姓名'
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        maxLength={100}
                        value={proxyName}
                        onChange={(e) => setProxyName(e.target.value)}
                        placeholder="與會教師姓名 *"
                        className="h-11 px-3.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                      <input
                        type="text"
                        maxLength={120}
                        value={proxyRoleNote}
                        onChange={(e) => setProxyRoleNote(e.target.value)}
                        placeholder="職務 / 年段（選填）"
                        className="h-11 px-3.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                    </div>
                  )}
                </div>

                {/* Step 2: Signature Pad */}
                {proxyName.trim() ? (
                  <div className="space-y-3 pt-2 border-t border-stone-100">
                    <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                      <span className="font-bold text-[#1E3A8A]">
                        2. 請「{proxyName.trim()}」於下方親筆簽名
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setProxyName('');
                          setProxyEmail('');
                          setProxyRoleNote('');
                          setSigDataUrl(null);
                          setPadNonce((n) => n + 1);
                        }}
                        className="text-xs text-stone-500 hover:text-stone-800 hover:underline"
                      >
                        改選其他教師
                      </button>
                    </div>

                    <SignaturePad
                      key={`${targetMeeting.id}-${padNonce}`}
                      signerLabel={`${proxyName.trim()}親筆簽名`}
                      disabled={isSubmitting}
                      onChange={setSigDataUrl}
                    />

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-stone-600">
                        {isValidSignatureDataUrl(sigDataUrl) ? (
                          <span className="text-emerald-800 font-semibold">
                            ✓ 已完成手寫簽名，點擊按鈕即可完成。
                          </span>
                        ) : (
                          <span>完成後將自動清空畫面，方便下一位教師接續簽名。</span>
                        )}
                      </span>

                      <button
                        type="button"
                        disabled={
                          isSubmitting ||
                          !proxyName.trim() ||
                          !isValidSignatureDataUrl(sigDataUrl)
                        }
                        onClick={handleProxySubmit}
                        className="w-full sm:w-auto min-h-[46px] px-6 py-2.5 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-45 rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-4 h-4" />
                        <span>
                          {isSubmitting ? '送出簽到中...' : '確認簽名並完成現場簽到'}
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="px-4 py-3 text-xs text-stone-600 bg-[#FBF9F5] border border-stone-200 rounded-xl">
                    請先於上方點選（或輸入）教師姓名，即可展開手寫簽名板。
                  </div>
                )}
              </article>
            </>
          )}
        </div>
      </main>

      <footer className="py-5 px-4 text-center text-xs text-stone-500">
        {displayOrgName} · 教師社群會議現場代簽專頁
      </footer>
    </div>
  );
};
