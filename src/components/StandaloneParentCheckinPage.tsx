import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  MapPin,
  Search,
  UserCheck,
} from 'lucide-react';
import {
  getMeetingCheckinWindowState,
  isValidSignatureDataUrl,
  MeetingSession,
  MeetingTenantScope,
  submitParentCheckin,
  subscribeParentMeetings,
} from '../services/meetingCheckinDb';
import {
  detectClassFromMeetingText,
  formatParentStudentClassSeat,
  formatStudentRosterCheckinValue,
  PARENT_CLASSES,
  PARENT_GRADES,
  PARENT_RELATION_PRESETS,
  PARENT_SEATS_DEFAULT,
  PARENT_SEATS_EXTENDED,
  parseStudentRosterEntry,
} from '../utils/parentCheckinHelpers';
import {SignaturePad} from './SignaturePad';
import {useParentCheckinFlags} from '../hooks/useParentCheckinFlags';

const LEGACY_PARENT_RECEIPTS_STORAGE_KEY = 'pesmath_parent_checkin_receipts_v1';

interface StandaloneParentCheckinPageProps {
  initialMeetingId?: string;
  meetingScope?: MeetingTenantScope;
  siteTitle?: string;
  onBackToApp?: () => void;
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

export const StandaloneParentCheckinPage: React.FC<
  StandaloneParentCheckinPageProps
> = ({initialMeetingId, meetingScope, siteTitle, onBackToApp}) => {
  const displayOrgName = siteTitle?.trim() || '臺北市西門國小';
  const [parentMeetings, setParentMeetings] = useState<MeetingSession[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(
    initialMeetingId || null,
  );
  const [studentByMeeting, setStudentByMeeting] = useState<
    Record<string, string>
  >({});
  const [gradeByMeeting, setGradeByMeeting] = useState<
    Record<string, number | null>
  >({});
  const [classByMeeting, setClassByMeeting] = useState<
    Record<string, number | null>
  >({});
  const [seatByMeeting, setSeatByMeeting] = useState<
    Record<string, number | null>
  >({});
  const [extraStudentByMeeting, setExtraStudentByMeeting] = useState<
    Record<string, string>
  >({});
  const [manualStudentModeByMeeting, setManualStudentModeByMeeting] = useState<
    Record<string, boolean>
  >({});
  const [selectedRosterStudentByMeeting, setSelectedRosterStudentByMeeting] =
    useState<Record<string, string>>({});
  const [rosterSearchByMeeting, setRosterSearchByMeeting] = useState<
    Record<string, string>
  >({});
  const [showExtendedSeatsByMeeting, setShowExtendedSeatsByMeeting] = useState<
    Record<string, boolean>
  >({});
  const [showExtraStudentByMeeting, setShowExtraStudentByMeeting] = useState<
    Record<string, boolean>
  >({});
  const [showNoteInputByMeeting, setShowNoteInputByMeeting] = useState<
    Record<string, boolean>
  >({});
  const [forceClassEditByMeeting, setForceClassEditByMeeting] = useState<
    Record<string, boolean>
  >({});
  const [parentNameByMeeting, setParentNameByMeeting] = useState<
    Record<string, string>
  >({});
  const [relationByMeeting, setRelationByMeeting] = useState<
    Record<string, string>
  >({});
  const [sigByMeeting, setSigByMeeting] = useState<
    Record<string, string | null>
  >({});
  const [padResetNonce, setPadResetNonce] = useState<Record<string, number>>(
    {},
  );
  const [submittingMeetingId, setSubmittingMeetingId] = useState<string | null>(
    null,
  );
  const [lastSubmittedAtByMeeting, setLastSubmittedAtByMeeting] = useState<
    Record<string, number>
  >({});
  const step1Ref = useRef<HTMLDivElement | null>(null);
  const step2Ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_PARENT_RECEIPTS_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    document.title = `${displayOrgName}｜學校日家長線上簽到`;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(timer);
  }, [displayOrgName]);

  useEffect(() => {
    setIsLoading(true);
    setDbError(null);
    const unsub = subscribeParentMeetings(
      (list) => {
        setParentMeetings(list);
        setIsLoading(false);
      },
      (err) => {
        setDbError(err.message);
        setIsLoading(false);
      },
      meetingScope,
    );
    return () => unsub();
  }, [meetingScope?.siteSlug, meetingScope?.siteOwnerUid]);

  // Auto-select target session from QR code or first open session
  useEffect(() => {
    if (parentMeetings.length === 0) return;
    if (
      initialMeetingId &&
      parentMeetings.some((m) => m.id === initialMeetingId)
    ) {
      setSelectedMeetingId(initialMeetingId);
      return;
    }
    if (
      selectedMeetingId &&
      parentMeetings.some((m) => m.id === selectedMeetingId)
    ) {
      return;
    }
    const firstOpen = parentMeetings.find(
      (m) => getMeetingCheckinWindowState(m, nowMs).status === 'open',
    );
    setSelectedMeetingId(
      firstOpen ? firstOpen.id : parentMeetings[0]?.id ?? null,
    );
  }, [parentMeetings, initialMeetingId, selectedMeetingId, nowMs]);

  const targetSession = useMemo(() => {
    if (!selectedMeetingId) return parentMeetings[0] ?? null;
    return (
      parentMeetings.find((m) => m.id === selectedMeetingId) ??
      parentMeetings[0] ??
      null
    );
  }, [parentMeetings, selectedMeetingId]);

  const otherOpenSessions = useMemo(
    () =>
      parentMeetings.filter(
        (m) =>
          m.id !== targetSession?.id &&
          getMeetingCheckinWindowState(m, nowMs).status === 'open',
      ),
    [parentMeetings, targetSession?.id, nowMs],
  );

  const targetDetectedClass = useMemo(
    () =>
      targetSession
        ? detectClassFromMeetingText(
            targetSession.title,
            targetSession.location,
            siteTitle,
          )
        : null,
    [targetSession?.title, targetSession?.location, siteTitle],
  );

  const targetSelectedGrade = targetSession
    ? gradeByMeeting[targetSession.id] !== undefined
      ? gradeByMeeting[targetSession.id]
      : targetDetectedClass?.grade ?? null
    : null;

  const targetSelectedClass = targetSession
    ? classByMeeting[targetSession.id] !== undefined
      ? classByMeeting[targetSession.id]
      : targetDetectedClass?.classNum ?? null
    : null;

  const targetStudentVal = targetSession
    ? studentByMeeting[targetSession.id] || ''
    : '';

  const parentFlags = useParentCheckinFlags({
    meeting: targetSession,
    siteTitle,
    selectedGrade: targetSelectedGrade,
    selectedClass: targetSelectedClass,
    studentVal: targetStudentVal,
    meetingScope,
    enabled: Boolean(targetSession),
  });

  const handleSubmit = async (meeting: MeetingSession) => {
    const parentVal = (parentNameByMeeting[meeting.id] || '').trim();
    const rawRelationVal = (relationByMeeting[meeting.id] || '').trim();
    const relationVal = rawRelationVal === parentVal ? '' : rawRelationVal;
    const sigVal = sigByMeeting[meeting.id] || null;
    const isManualMode = Boolean(manualStudentModeByMeeting[meeting.id]);
    const hasStudentRoster = Boolean(
      meeting.studentRoster && meeting.studentRoster.length > 0,
    );

    let studentVal = (studentByMeeting[meeting.id] || '').trim();
    if (hasStudentRoster && !isManualMode) {
      if (!studentVal) {
        setDbError('請先於上方「1. 點選學生姓名」選擇您的孩子。');
        step1Ref.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
        return;
      }
    } else if (!isManualMode) {
      const detectedClass = detectClassFromMeetingText(
        meeting.title,
        meeting.location,
        siteTitle,
      );
      const effectiveGrade =
        gradeByMeeting[meeting.id] !== undefined
          ? gradeByMeeting[meeting.id]
          : detectedClass?.grade ?? null;
      const effectiveClass =
        classByMeeting[meeting.id] !== undefined
          ? classByMeeting[meeting.id]
          : detectedClass?.classNum ?? null;
      const effectiveSeat = seatByMeeting[meeting.id] ?? null;
      const extraName = (extraStudentByMeeting[meeting.id] || '').trim();

      if (effectiveGrade === null || effectiveClass === null) {
        setDbError('請先於上方「1. 學生班級與座號」點選學生的年級與班級。');
        step1Ref.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
        return;
      }
      if (effectiveSeat === null && !extraName) {
        setDbError('請點選學生座號（或補充學生姓名）。');
        step1Ref.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
        return;
      }
      if (!studentVal) {
        studentVal = formatParentStudentClassSeat({
          grade: effectiveGrade,
          classNum: effectiveClass,
          seatNum: effectiveSeat,
          extraName,
        });
      }
    }

    if (!studentVal) {
      setDbError('請點選或輸入學生資料。');
      step1Ref.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
      return;
    }
    if (!parentVal) {
      setDbError('請於「2. 出席家長稱謂／姓名」點選或輸入家長稱謂。');
      step2Ref.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
      return;
    }
    if (!isValidSignatureDataUrl(sigVal)) {
      setDbError('請先於簽名框內親自手寫簽名後再送出。');
      return;
    }

    setSubmittingMeetingId(meeting.id);
    setDbError(null);
    setStatusBanner(null);

    try {
      const {checkedInAtMs} = await submitParentCheckin(
        {
          meetingId: meeting.id,
          meetingTitle: meeting.title,
          studentClassAndSeat: studentVal,
          parentName: parentVal,
          relationshipOrNote: relationVal,
          signatureDataUrl: sigVal,
        },
        meetingScope,
      );

      setStudentByMeeting((prev) => ({...prev, [meeting.id]: ''}));
      setGradeByMeeting((prev) => {
        const next = {...prev};
        delete next[meeting.id];
        return next;
      });
      setClassByMeeting((prev) => {
        const next = {...prev};
        delete next[meeting.id];
        return next;
      });
      setSeatByMeeting((prev) => ({...prev, [meeting.id]: null}));
      setExtraStudentByMeeting((prev) => ({...prev, [meeting.id]: ''}));
      setManualStudentModeByMeeting((prev) => ({...prev, [meeting.id]: false}));
      setSelectedRosterStudentByMeeting((prev) => ({...prev, [meeting.id]: ''}));
      setRosterSearchByMeeting((prev) => ({...prev, [meeting.id]: ''}));
      setShowExtraStudentByMeeting((prev) => ({...prev, [meeting.id]: false}));
      setShowNoteInputByMeeting((prev) => ({...prev, [meeting.id]: false}));
      setForceClassEditByMeeting((prev) => ({...prev, [meeting.id]: false}));
      setParentNameByMeeting((prev) => ({...prev, [meeting.id]: ''}));
      setRelationByMeeting((prev) => ({...prev, [meeting.id]: ''}));
      setSigByMeeting((prev) => ({...prev, [meeting.id]: null}));
      setPadResetNonce((prev) => ({
        ...prev,
        [meeting.id]: (prev[meeting.id] || 0) + 1,
      }));
      setLastSubmittedAtByMeeting((prev) => ({
        ...prev,
        [meeting.id]: checkedInAtMs,
      }));
      window.setTimeout(() => {
        setLastSubmittedAtByMeeting((prev) => {
          if (prev[meeting.id] !== checkedInAtMs) return prev;
          const next = {...prev};
          delete next[meeting.id];
          return next;
        });
      }, 6000);
      setStatusBanner(
        `已完成「${meeting.title}」家長報到簽名！為保護個資，畫面不保留上一位姓名與簽名，下一位家長可直接填寫。`,
      );
      window.scrollTo({top: 0, behavior: 'smooth'});
    } catch (err: any) {
      setDbError(err?.message || '送出家長簽到失敗，請稍後再試。');
    } finally {
      setSubmittingMeetingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-stone-900 flex flex-col">
      {/* Standalone Institutional School Day Header (Zero knowledge-base links or teacher UI) */}
      <header className="bg-white border-b border-stone-200 px-4 sm:px-6 py-4">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-emerald-800 tracking-wide">
                {displayOrgName} · 學校日親師活動
              </p>
              <h1 className="font-editorial text-lg sm:text-xl font-bold text-stone-950 truncate">
                家長免登入線上簽到
              </h1>
            </div>
          </div>

          {onBackToApp ? (
            <button
              type="button"
              onClick={onBackToApp}
              className="px-3 py-1.5 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-300 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>返回網站</span>
            </button>
          ) : (
            <span className="text-xs font-medium text-stone-500 whitespace-nowrap shrink-0">
              免登入・快速點選
            </span>
          )}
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

          {isLoading ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
              正在載入學校日簽到場次...
            </div>
          ) : !targetSession ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-8 sm:p-10 text-center space-y-3">
              <UserCheck className="w-10 h-10 text-stone-400 mx-auto" />
              <h2 className="font-editorial text-xl font-bold text-stone-900">
                目前尚未開放學校日家長簽到場次
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                請向現場班級導師確認活動是否已開放簽到，或重新掃描教室提供的 QR Code。
              </p>
            </div>
          ) : (
            (() => {
              const meeting = targetSession;
              const windowState = getMeetingCheckinWindowState(meeting, nowMs);
              const isCurrentlySignable = windowState.status === 'open';
              const lastSubmittedAt = lastSubmittedAtByMeeting[meeting.id];
              const studentVal = studentByMeeting[meeting.id] || '';
              const parentVal = parentNameByMeeting[meeting.id] || '';
              const relationVal = relationByMeeting[meeting.id] || '';
              const sigVal = sigByMeeting[meeting.id] || null;
              const isSigReady = isValidSignatureDataUrl(sigVal);

              const detectedClass = detectClassFromMeetingText(
                meeting.title,
                meeting.location,
                siteTitle,
              );
              const selectedGrade =
                gradeByMeeting[meeting.id] !== undefined
                  ? gradeByMeeting[meeting.id]
                  : detectedClass?.grade ?? null;
              const selectedClass =
                classByMeeting[meeting.id] !== undefined
                  ? classByMeeting[meeting.id]
                  : detectedClass?.classNum ?? null;
              const selectedSeat = seatByMeeting[meeting.id] ?? null;
              const extraStudentName = extraStudentByMeeting[meeting.id] || '';
              const isManualStudentMode = Boolean(
                manualStudentModeByMeeting[meeting.id],
              );
              const studentRoster = meeting.studentRoster || [];
              const hasStudentRoster = studentRoster.length > 0;
              const useRosterPicker = hasStudentRoster && !isManualStudentMode;
              const selectedRosterStudent =
                selectedRosterStudentByMeeting[meeting.id] || '';
              const rosterSearch = (
                rosterSearchByMeeting[meeting.id] || ''
              ).trim();
              const filteredRosterStudents = rosterSearch
                ? studentRoster.filter((entry) =>
                    entry.toLowerCase().includes(rosterSearch.toLowerCase()),
                  )
                : studentRoster;

              const showExtendedSeats = Boolean(
                showExtendedSeatsByMeeting[meeting.id],
              );
              const showExtraStudentInput = Boolean(
                showExtraStudentByMeeting[meeting.id],
              );
              const showNoteInput = Boolean(
                showNoteInputByMeeting[meeting.id] || relationVal.trim(),
              );
              const isChangingDetectedClass = Boolean(
                forceClassEditByMeeting[meeting.id],
              );
              const showClassPicker =
                !detectedClass ||
                isChangingDetectedClass ||
                selectedGrade === null ||
                selectedClass === null;

              const syncStudentSelection = (next: {
                grade: number | null;
                classNum: number | null;
                seatNum: number | null;
                extraName: string;
              }) => {
                setGradeByMeeting((prev) => ({
                  ...prev,
                  [meeting.id]: next.grade,
                }));
                setClassByMeeting((prev) => ({
                  ...prev,
                  [meeting.id]: next.classNum,
                }));
                setSeatByMeeting((prev) => ({
                  ...prev,
                  [meeting.id]: next.seatNum,
                }));
                setExtraStudentByMeeting((prev) => ({
                  ...prev,
                  [meeting.id]: next.extraName,
                }));
                const formatted = formatParentStudentClassSeat(next);
                setStudentByMeeting((prev) => ({
                  ...prev,
                  [meeting.id]: formatted,
                }));
              };

              const seatNumbers = showExtendedSeats
                ? PARENT_SEATS_EXTENDED
                : PARENT_SEATS_DEFAULT;

              return (
                <>
                  {initialMeetingId && meeting.id !== initialMeetingId && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                      您掃描的原場次已結束或不存在，已為您顯示目前可用的家長簽到場次。
                    </div>
                  )}

                  <article className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-6 space-y-5 shadow-xs">
                    <div className="space-y-2 border-b border-stone-100 pb-4">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            windowState.status === 'open'
                              ? 'text-emerald-800'
                              : windowState.status === 'not-started'
                                ? 'text-amber-800'
                                : 'text-stone-500'
                          }`}
                        >
                          {windowState.badgeLabel}
                        </span>
                        <span aria-hidden="true" className="text-stone-300">
                          ·
                        </span>
                        <span className="font-mono-tabular text-stone-600">
                          {meeting.meetingDate}
                        </span>
                        {meeting.academicYear && (
                          <>
                            <span aria-hidden="true" className="text-stone-300">
                              ·
                            </span>
                            <span className="font-mono-tabular text-stone-600">
                              {meeting.academicYear}
                            </span>
                          </>
                        )}
                      </div>

                      <h2 className="font-editorial text-xl sm:text-2xl font-bold text-stone-950 leading-snug break-words">
                        {meeting.title}
                      </h2>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600">
                        {meeting.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span>{meeting.location}</span>
                          </span>
                        )}
                        {(meeting.checkinStartAtMs !== null ||
                          meeting.checkinEndAtMs !== null) && (
                          <span className="inline-flex items-center gap-1 text-emerald-900 font-medium">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              開放時段：
                              {meeting.checkinStartAtMs !== null
                                ? formatDateTime(meeting.checkinStartAtMs)
                                : '立即開放'}
                              {' ～ '}
                              {meeting.checkinEndAtMs !== null
                                ? formatDateTime(meeting.checkinEndAtMs)
                                : '活動結束'}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>

                    {meeting.agendaSummary && (
                      <p className="text-xs sm:text-sm text-stone-700 leading-relaxed whitespace-pre-line bg-[#FBF9F5] border border-stone-200/80 rounded-xl p-3.5">
                        {meeting.agendaSummary}
                      </p>
                    )}

                    {/* Privacy-safe completion notice (zero PII or signature retained on screen) */}
                    {lastSubmittedAt && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-emerald-950">
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>
                            已完成報到並傳送給導師（為保護個資，畫面不保留學生與家長簽名紀錄）。
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setLastSubmittedAtByMeeting((prev) => {
                              const next = {...prev};
                              delete next[meeting.id];
                              return next;
                            })
                          }
                          className="text-xs font-medium text-emerald-800 hover:underline shrink-0"
                        >
                          關閉
                        </button>
                      </div>
                    )}

                    {/* Standalone Tap-Friendly Parent Form */}
                    {isCurrentlySignable ? (
                        <div className="space-y-4 pt-1">
                          {/* Step 1: 1-tap Student Roster Picker OR Grade / Class / Seat Selector */}
                          <div ref={step1Ref} className="space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-stone-800">
                                {useRosterPicker
                                  ? '1. 點選學生姓名 *'
                                  : '1. 學生班級與座號 *'}
                                {studentVal && (
                                  <span className="ml-2 font-mono-tabular font-bold text-emerald-800">
                                    {studentVal}
                                  </span>
                                )}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextManual = !isManualStudentMode;
                                  setManualStudentModeByMeeting((prev) => ({
                                    ...prev,
                                    [meeting.id]: nextManual,
                                  }));
                                  if (!nextManual && hasStudentRoster) {
                                    setStudentByMeeting((prev) => ({
                                      ...prev,
                                      [meeting.id]: selectedRosterStudent
                                        ? formatStudentRosterCheckinValue(
                                            selectedRosterStudent,
                                            detectedClass,
                                          )
                                        : '',
                                    }));
                                  }
                                }}
                                className="text-[11px] font-medium text-emerald-800 hover:underline"
                              >
                                {isManualStudentMode
                                  ? hasStudentRoster
                                    ? '改用學生名單點選'
                                    : '改用快速點選'
                                  : '改用手動輸入'}
                              </button>
                            </div>

                            {isManualStudentMode ? (
                              <input
                                id={`standalone-student-${meeting.id}`}
                                type="text"
                                maxLength={80}
                                value={studentVal}
                                onChange={(e) =>
                                  setStudentByMeeting((prev) => ({
                                    ...prev,
                                    [meeting.id]: e.target.value,
                                  }))
                                }
                                placeholder="例如：403 班 12 號 王小明"
                                className="w-full h-11 px-3.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700"
                              />
                            ) : useRosterPicker ? (
                              <div className="space-y-2.5">
                                <div className="px-3 py-1.5 bg-emerald-50/60 border border-emerald-200 rounded-xl text-xs font-medium text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                                  <span>
                                    {detectedClass ? (
                                      <>
                                        班級：
                                        <strong className="font-mono-tabular">
                                          {detectedClass.grade}
                                          {String(
                                            detectedClass.classNum,
                                          ).padStart(2, '0')}{' '}
                                          班
                                        </strong>
                                        （直接點選小孩姓名）
                                      </>
                                    ) : (
                                      '請直接點選小孩姓名'
                                    )}
                                  </span>
                                  {parentFlags.checkedRosterCount > 0 && (
                                    <span className="font-mono-tabular font-semibold text-emerald-800 shrink-0">
                                      已簽到 {parentFlags.checkedRosterCount} /{' '}
                                      {studentRoster.length} 位
                                    </span>
                                  )}
                                </div>

                                {studentRoster.length > 10 && (
                                  <div className="relative">
                                    <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                    <input
                                      type="text"
                                      value={rosterSearchByMeeting[meeting.id] || ''}
                                      onChange={(e) =>
                                        setRosterSearchByMeeting((prev) => ({
                                          ...prev,
                                          [meeting.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="搜尋座號或學生姓名..."
                                      className="w-full h-10 pl-9 pr-3 text-xs sm:text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700"
                                    />
                                  </div>
                                )}

                                {filteredRosterStudents.length === 0 ? (
                                  <div className="p-3 text-xs text-stone-500 bg-stone-50 border border-stone-200 rounded-xl text-center">
                                    找不到符合「{rosterSearch}」的學生，可清除搜尋或點右上角「改用手動輸入」。
                                  </div>
                                ) : (
                                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    {filteredRosterStudents.map((entry) => {
                                      const parsed =
                                        parseStudentRosterEntry(entry);
                                      const active =
                                        selectedRosterStudent === entry;
                                      const alreadySigned =
                                        parentFlags.isRosterEntryCheckedIn(
                                          entry,
                                        );
                                      return (
                                        <button
                                          key={entry}
                                          type="button"
                                          onClick={() => {
                                            setSelectedRosterStudentByMeeting(
                                              (prev) => ({
                                                ...prev,
                                                [meeting.id]: entry,
                                              }),
                                            );
                                            setStudentByMeeting((prev) => ({
                                              ...prev,
                                              [meeting.id]:
                                                formatStudentRosterCheckinValue(
                                                  entry,
                                                  detectedClass,
                                                ),
                                            }));
                                          }}
                                          className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-left transition-colors flex items-center justify-between gap-1.5 ${
                                            active
                                              ? 'bg-emerald-800 text-white border-emerald-800 shadow-2xs'
                                              : alreadySigned
                                                ? 'bg-emerald-50/65 text-emerald-950 border-emerald-300 hover:border-emerald-700'
                                                : 'bg-white text-stone-800 border-stone-300 hover:border-emerald-700'
                                          }`}
                                        >
                                          <span className="flex items-center gap-1.5 min-w-0">
                                            {parsed.seatLabel && (
                                              <span
                                                className={`text-[11px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                                                  active
                                                    ? 'bg-white/20 text-white'
                                                    : 'bg-stone-100 text-stone-600'
                                                }`}
                                              >
                                                {parsed.seatLabel}
                                              </span>
                                            )}
                                            <span className="text-xs sm:text-sm font-semibold truncate">
                                              {parsed.name}
                                            </span>
                                          </span>
                                          {alreadySigned && (
                                            <span
                                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                                                active
                                                  ? 'bg-white/20 text-white'
                                                  : 'bg-emerald-100 text-emerald-800'
                                              }`}
                                            >
                                              已簽到
                                            </span>
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="space-y-2.5">
                                {!showClassPicker &&
                                selectedGrade !== null &&
                                selectedClass !== null ? (
                                  <div className="flex items-center justify-between gap-2 px-3 py-2 bg-emerald-50/50 border border-emerald-200 rounded-xl text-xs">
                                    <span className="font-semibold text-emerald-900 font-mono-tabular">
                                      已帶入班級：{selectedGrade}
                                      {String(selectedClass).padStart(2, '0')} 班（請點選下方座號）
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setForceClassEditByMeeting((prev) => ({
                                          ...prev,
                                          [meeting.id]: true,
                                        }))
                                      }
                                      className="text-emerald-800 font-medium hover:underline shrink-0"
                                    >
                                      更換班級
                                    </button>
                                  </div>
                                ) : (
                                  <div className="space-y-2">
                                    <div className="grid grid-cols-6 gap-1.5">
                                      {PARENT_GRADES.map((g) => {
                                        const active = selectedGrade === g;
                                        return (
                                          <button
                                            key={g}
                                            type="button"
                                            onClick={() =>
                                              syncStudentSelection({
                                                grade: g,
                                                classNum: selectedClass,
                                                seatNum: selectedSeat,
                                                extraName: extraStudentName,
                                              })
                                            }
                                            className={`min-h-[40px] text-xs font-semibold rounded-lg border transition-colors ${
                                              active
                                                ? 'bg-emerald-800 text-white border-emerald-800 shadow-2xs'
                                                : 'bg-white text-stone-700 border-stone-300 hover:border-emerald-700'
                                            }`}
                                          >
                                            {g} 年
                                          </button>
                                        );
                                      })}
                                    </div>

                                    <div className="grid grid-cols-5 gap-1.5">
                                      {PARENT_CLASSES.map((c) => {
                                        const active = selectedClass === c;
                                        return (
                                          <button
                                            key={c}
                                            type="button"
                                            onClick={() =>
                                              syncStudentSelection({
                                                grade: selectedGrade,
                                                classNum: c,
                                                seatNum: selectedSeat,
                                                extraName: extraStudentName,
                                              })
                                            }
                                            className={`min-h-[40px] text-xs font-semibold rounded-lg border transition-colors ${
                                              active
                                                ? 'bg-emerald-800 text-white border-emerald-800 shadow-2xs'
                                                : 'bg-white text-stone-700 border-stone-300 hover:border-emerald-700'
                                            }`}
                                          >
                                            {c} 班
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                                {/* Seat Number Grid */}
                                <div className="space-y-1.5">
                                  {(selectedGrade === null ||
                                    selectedClass === null) && (
                                    <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900 flex items-center justify-between gap-2">
                                      <span>
                                        {selectedGrade === null &&
                                        selectedClass === null
                                          ? '請先點選上方「年級」與「班級」，再選座號'
                                          : selectedGrade === null
                                            ? '請補點上方「年級」'
                                            : '請補點上方「班別」'}
                                      </span>
                                    </div>
                                  )}
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
                                    <span>
                                      點選座號
                                      {Object.keys(parentFlags.summary.bySeatHash)
                                        .length > 0 && (
                                        <span className="ml-2 text-emerald-800 font-medium">
                                          （✓ 表示已有簽到）
                                        </span>
                                      )}
                                    </span>
                                    <div className="flex items-center gap-3">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setShowExtraStudentByMeeting(
                                            (prev) => ({
                                              ...prev,
                                              [meeting.id]:
                                                !showExtraStudentInput,
                                            }),
                                          )
                                        }
                                        className="text-stone-600 hover:text-emerald-800 hover:underline"
                                      >
                                        {showExtraStudentInput
                                          ? '收合學生姓名'
                                          : '+ 補充學生姓名'}
                                      </button>
                                      {!showExtendedSeats && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setShowExtendedSeatsByMeeting(
                                              (prev) => ({
                                                ...prev,
                                                [meeting.id]: true,
                                              }),
                                            )
                                          }
                                          className="text-stone-600 hover:text-emerald-800 hover:underline"
                                        >
                                          + 31–36 號
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5">
                                    {seatNumbers.map((s) => {
                                      const active = selectedSeat === s;
                                      const seatSigned =
                                        parentFlags.isSeatCheckedIn(s);
                                      return (
                                        <button
                                          key={s}
                                          type="button"
                                          onClick={() =>
                                            syncStudentSelection({
                                              grade: selectedGrade,
                                              classNum: selectedClass,
                                              seatNum: s,
                                              extraName: extraStudentName,
                                            })
                                          }
                                          className={`min-h-[40px] text-xs font-mono-tabular font-semibold rounded-lg border transition-colors ${
                                            active
                                              ? 'bg-emerald-800 text-white border-emerald-800 shadow-2xs'
                                              : seatSigned
                                                ? 'bg-emerald-50 text-emerald-900 border-emerald-400 hover:border-emerald-700'
                                                : 'bg-white text-stone-800 border-stone-300 hover:border-emerald-700'
                                          }`}
                                        >
                                          {s}
                                          {seatSigned ? ' ✓' : ''}
                                        </button>
                                      );
                                    })}
                                  </div>

                                  {showExtraStudentInput && (
                                    <input
                                      type="text"
                                      maxLength={40}
                                      value={extraStudentName}
                                      onChange={(e) =>
                                        syncStudentSelection({
                                          grade: selectedGrade,
                                          classNum: selectedClass,
                                          seatNum: selectedSeat,
                                          extraName: e.target.value,
                                        })
                                      }
                                      placeholder="學生姓名（選填，可留白）"
                                      className="w-full h-10 px-3 text-xs sm:text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700"
                                    />
                                  )}
                                </div>
                              </div>
                            )}

                            {parentFlags.isCurrentStudentCheckedIn && (
                              <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                                <span>
                                  此學生已有簽到紀錄；若另一位家長需補充簽到，仍可直接於下方簽名送出。
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Step 2: 1-tap Parent Role + Optional Custom Name */}
                          <div ref={step2Ref} className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label
                                htmlFor={`standalone-parent-${meeting.id}`}
                                className="block text-xs font-semibold text-stone-800"
                              >
                                2. 出席家長稱謂／姓名 *
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  setShowNoteInputByMeeting((prev) => ({
                                    ...prev,
                                    [meeting.id]: !showNoteInput,
                                  }))
                                }
                                className="text-[11px] font-medium text-stone-600 hover:text-emerald-800 hover:underline"
                              >
                                {showNoteInput
                                  ? '收合備註'
                                  : '+ 留話給老師（選填）'}
                              </button>
                            </div>

                            <div className="grid grid-cols-5 gap-1.5">
                              {PARENT_RELATION_PRESETS.map((preset) => {
                                const active = parentVal.trim() === preset;
                                return (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => {
                                      setParentNameByMeeting((prev) => ({
                                        ...prev,
                                        [meeting.id]: preset,
                                      }));
                                      if (relationVal.trim() === preset) {
                                        setRelationByMeeting((prev) => ({
                                          ...prev,
                                          [meeting.id]: '',
                                        }));
                                      }
                                    }}
                                    className={`min-h-[40px] px-1 text-xs font-semibold rounded-lg border transition-colors ${
                                      active
                                        ? 'bg-emerald-800 text-white border-emerald-800 shadow-2xs'
                                        : 'bg-white text-stone-700 border-stone-300 hover:border-emerald-700'
                                    }`}
                                  >
                                    {preset}
                                  </button>
                                );
                              })}
                            </div>

                            <input
                              id={`standalone-parent-${meeting.id}`}
                              type="text"
                              maxLength={80}
                              value={parentVal}
                              onChange={(e) =>
                                setParentNameByMeeting((prev) => ({
                                  ...prev,
                                  [meeting.id]: e.target.value,
                                }))
                              }
                              placeholder="點上方稱謂即可，或加註姓氏／全名（如：王媽媽）"
                              className="w-full h-10 px-3.5 text-xs sm:text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700"
                            />

                            {showNoteInput && (
                              <input
                                id={`standalone-relation-${meeting.id}`}
                                type="text"
                                maxLength={120}
                                value={relationVal}
                                onChange={(e) =>
                                  setRelationByMeeting((prev) => ({
                                    ...prev,
                                    [meeting.id]: e.target.value,
                                  }))
                                }
                                placeholder="給老師的備註（選填）"
                                className="w-full h-10 px-3.5 text-xs sm:text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700"
                              />
                            )}
                          </div>

                          <SignaturePad
                            key={`${meeting.id}-${padResetNonce[meeting.id] || 0}`}
                            signerLabel={parentVal.trim() || '家長親筆簽名'}
                            disabled={submittingMeetingId === meeting.id}
                            onChange={(dataUrl) =>
                              setSigByMeeting((prev) => ({
                                ...prev,
                                [meeting.id]: dataUrl,
                              }))
                            }
                          />

                          {(() => {
                            const missingSteps: string[] = [];
                            if (useRosterPicker) {
                              if (!studentVal.trim()) {
                                missingSteps.push('學生姓名');
                              }
                            } else if (isManualStudentMode) {
                              if (!studentVal.trim()) {
                                missingSteps.push('學生班級與座號');
                              }
                            } else {
                              if (selectedGrade === null) {
                                missingSteps.push('年級');
                              }
                              if (selectedClass === null) {
                                missingSteps.push('班別');
                              }
                              if (
                                selectedSeat === null &&
                                !extraStudentName.trim()
                              ) {
                                missingSteps.push('座號');
                              }
                            }
                            if (!parentVal.trim()) {
                              missingSteps.push('家長稱謂');
                            }
                            if (!isSigReady) {
                              missingSteps.push('手寫簽名');
                            }
                            const isReadyToSubmit = missingSteps.length === 0;
                            const isStudentMissing =
                              useRosterPicker || isManualStudentMode
                                ? !studentVal.trim()
                                : selectedGrade === null ||
                                  selectedClass === null ||
                                  (selectedSeat === null &&
                                    !extraStudentName.trim());

                            return (
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                                <span className="text-xs text-stone-600">
                                  {isReadyToSubmit ? (
                                    <span className="text-emerald-800 font-semibold">
                                      ✓ 資料與簽名已完成，點擊按鈕即可送出。
                                    </span>
                                  ) : (
                                    <span className="inline-flex flex-wrap items-center gap-1.5 text-amber-800 font-medium">
                                      <span>
                                        尚缺：{missingSteps.join('、')}
                                      </span>
                                      {isStudentMissing && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            step1Ref.current?.scrollIntoView({
                                              behavior: 'smooth',
                                              block: 'center',
                                            })
                                          }
                                          className="underline font-semibold text-emerald-800 hover:text-emerald-950"
                                        >
                                          前往補選
                                        </button>
                                      )}
                                    </span>
                                  )}
                                </span>

                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={submittingMeetingId === meeting.id}
                                    onClick={() => handleSubmit(meeting)}
                                    className={`w-full sm:w-auto min-h-[46px] px-6 py-2.5 text-sm font-semibold text-white rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap disabled:opacity-55 ${
                                      isReadyToSubmit
                                        ? 'bg-emerald-700 hover:bg-emerald-800 shadow-xs'
                                        : 'bg-emerald-700/75 hover:bg-emerald-800'
                                    }`}
                                  >
                                    <ClipboardCheck className="w-4 h-4" />
                                    <span>
                                      {submittingMeetingId === meeting.id
                                        ? '簽到送出中...'
                                        : '確認簽名並送出家長簽到'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                    ) : (
                      <div
                        className={`flex items-center gap-2 text-xs sm:text-sm px-4 py-3 rounded-xl border ${
                          windowState.status === 'not-started'
                            ? 'bg-amber-50 border-amber-200 text-amber-900 font-medium'
                            : 'bg-stone-50 border-stone-200 text-stone-600'
                        }`}
                      >
                        <Clock className="w-4 h-4 shrink-0" />
                        <span>{windowState.detailText}</span>
                      </div>
                    )}
                  </article>

                  {/* Optional switcher ONLY when other open parent sessions also exist */}
                  {otherOpenSessions.length > 0 && (
                    <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-2.5">
                      <div className="text-xs font-semibold text-stone-700">
                        切換其他開放中的學校日場次
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {otherOpenSessions.map((other) => (
                          <button
                            key={other.id}
                            type="button"
                            onClick={() => setSelectedMeetingId(other.id)}
                            className="px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                          >
                            {other.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              );
            })()
          )}
        </div>
      </main>

      <footer className="py-5 px-4 text-center text-xs text-stone-500">
        {displayOrgName} · 學校日家長簽到專頁（簽到資料僅供導師／管理教師查閱）
      </footer>
    </div>
  );
};
