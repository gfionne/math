import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {User} from 'firebase/auth';
import QRCode from 'qrcode';
import {
  AlertCircle,
  AlertTriangle,
  BellRing,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  CloudUpload,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  HardDrive,
  History,
  Lock,
  LogOut,
  MapPin,
  PenTool,
  Plus,
  Printer,
  QrCode,
  Search,
  Settings2,
  Sheet,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  buildDirectCheckinUrl,
  buildMeetingCheckinsCsv,
  buildPrintableMeetingSheetHtml,
  cancelMeetingCheckin,
  cleanupOrphanedCheckinsForAdmin,
  compareMeetingsByUrgency,
  createMeetingSession,
  deleteMeetingSession,
  deleteParentCheckinForAdmin,
  estimateSignatureSizeBytes,
  formatPresetTeacherEntry,
  getDefaultTeacherRosterPreset,
  getMeetingCheckinCountdown,
  getMeetingCheckinWindowState,
  getMeetingNotificationUrgency,
  isSignaturePendingOffload,
  isTeacherOnLeaveStatus,
  isUserAssignedToMeetingRoster,
  isValidSignatureDataUrl,
  isWildcardPresetTeacherEntry,
  matchRosterTeacherWithCheckin,
  MeetingCheckin,
  MeetingSession,
  MeetingTenantScope,
  migrateLegacyParentMeetingsForAdmin,
  normalizeAnnounceBeforeDays,
  normalizePresetTeachersList,
  normalizeTeacherAttendanceStatus,
  ParentCheckin,
  parsePresetTeacherEntry,
  parseTeacherRosterTextInput,
  reassignAdminCheckinToProxy,
  saveDefaultTeacherRosterPreset,
  saveMeetingRoster,
  submitAdminProxyTeacherAttendance,
  submitAdminTeacherLeaveRecord,
  submitMeetingCheckin,
  submitParentCheckin,
  subscribeAllCheckinsForAdmin,
  subscribeAllParentCheckinsForAdmin,
  subscribeMeetingRosters,
  subscribeMeetings,
  subscribeMyCheckins,
  subscribeParentMeetings,
  syncMissingParentCheckinFlagsForAdmin,
  TEACHER_ATTENDANCE_STATUS_OPTIONS,
  TEACHER_LEAVE_STATUS_OPTIONS,
  TeacherAttendanceStatus,
  updateMeetingSession,
  updateMyCheckinNote,
} from '../services/meetingCheckinDb';
import {getAccessToken} from '../services/googleAuth';
import {extractSpreadsheetId} from '../services/sheetsDb';
import {
  archiveSingleSignatureToWorkspace,
  batchArchiveSignaturesToWorkspace,
  BatchSignatureArchiveItem,
  DEFAULT_SIGNATURE_DRIVE_FOLDER,
  DEFAULT_SIGNATURE_SHEET_TAB,
  resolveSheetSignaturesMap,
} from '../services/signatureStorage';
import {SignaturePad} from './SignaturePad';
import {SignatureImage} from './SignatureImage';
import {MeetingNoticeModal} from './MeetingNoticeModal';
import {InAppBrowserBanner} from './InAppBrowserBanner';
import {useParentCheckinFlags} from '../hooks/useParentCheckinFlags';
import {
  generateMeetingAttendancePdfBlob,
  triggerSafeBlobDownload,
} from '../utils/meetingPdfExport';
import {
  detectClassFromMeetingText,
  formatParentStudentClassSeat,
  formatStudentRosterCheckinValue,
  maskStudentRosterNames,
  MAX_STUDENT_ROSTER_SIZE,
  navigateToStandaloneTeacherProxy,
  normalizeStudentRosterList,
  PARENT_CLASSES,
  PARENT_GRADES,
  PARENT_RELATION_PRESETS,
  PARENT_SEATS_DEFAULT,
  PARENT_SEATS_EXTENDED,
  parseStudentRosterEntry,
  parseStudentRosterTextInput,
} from '../utils/parentCheckinHelpers';
import {
  JournalPost,
  SignatureStorageConfig,
  SignatureStorageTarget,
  SiteSettings,
} from '../types/journal';
import {ACADEMIC_YEAR_OPTIONS} from '../data/seedPosts';

const TEACHER_NOTE_STORAGE_KEY = 'pesmath_teacher_checkin_note_v1';
const TEACHER_IDENTITY_STORAGE_PREFIX = 'pesmath_teacher_identity_v2_';
const LEGACY_PARENT_RECEIPTS_STORAGE_KEY = 'pesmath_parent_checkin_receipts_v1';
const LEAVE_NOTE_PRESETS = [
  '研習 / 公派出席',
  '校外帶隊 / 比賽',
  '家中有事',
  '身體不適',
  '課務已調代',
] as const;

function getAttendanceBadgeClasses(status: TeacherAttendanceStatus): string {
  switch (status) {
    case '公假':
      return 'bg-[#1E3A8A]/10 text-[#1E3A8A] border-[#1E3A8A]/25';
    case '事假':
      return 'bg-amber-50 text-amber-900 border-amber-200';
    case '病假':
      return 'bg-rose-50 text-rose-900 border-rose-200';
    case '其他請假':
      return 'bg-stone-100 text-stone-700 border-stone-300';
    default:
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
}

interface MeetingCheckinModalProps {
  isOpen: boolean;
  initialLinkedPostSlug?: string;
  initialAudienceMode?: 'parent' | 'teacher';
  initialMeetingId?: string;
  meetingScope?: MeetingTenantScope;
  siteTitle?: string;
  siteSettings?: SiteSettings;
  defaultSpreadsheetId?: string;
  hasAccessToken?: boolean;
  onSaveSignatureStorageConfig?: (
    cfg: SignatureStorageConfig,
  ) => Promise<{success: boolean; message: string}>;
  onClose: () => void;
  user: User | null;
  isTeacherAdmin: boolean;
  isSchoolAuthorized: boolean;
  isSigningIn: boolean;
  authError: string | null;
  onClearAuthError: () => void;
  onSchoolSignIn: () => void;
  onAdminSignIn: () => void;
  onSignOut: () => void;
  posts: JournalPost[];
  onOpenLinkedPost: (slug: string) => void;
}

type ModalTab = 'sessions' | 'my-history' | 'admin';
type ViewTrack = 'parent' | 'teacher';
type SessionFilter = 'all' | 'open';

function readSavedTeacherNote(): string {
  try {
    return localStorage.getItem(TEACHER_NOTE_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveTeacherNote(note: string): void {
  try {
    localStorage.setItem(TEACHER_NOTE_STORAGE_KEY, note);
  } catch {
    // ignore storage errors
  }
}

function readSavedTeacherIdentity(
  uid?: string | null,
  fallbackDisplayName?: string | null,
): {name: string; note: string} {
  const fallbackName = (fallbackDisplayName || '').trim();
  try {
    if (uid) {
      const raw = localStorage.getItem(`${TEACHER_IDENTITY_STORAGE_PREFIX}${uid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as {name?: unknown; note?: unknown};
        const savedName = typeof parsed.name === 'string' ? parsed.name : '';
        const savedNote = typeof parsed.note === 'string' ? parsed.note : '';
        return {
          name: savedName.trim() ? savedName : fallbackName,
          note: savedNote,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    name: fallbackName,
    note: readSavedTeacherNote(),
  };
}

function saveTeacherIdentity(
  uid: string | null | undefined,
  name: string,
  note: string,
): void {
  saveTeacherNote(note);
  try {
    if (uid) {
      localStorage.setItem(
        `${TEACHER_IDENTITY_STORAGE_PREFIX}${uid}`,
        JSON.stringify({name, note}),
      );
    }
  } catch {
    // ignore storage errors
  }
}

function toDateTimeLocalValue(ms: number | null | undefined): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function parseDateTimeLocalValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function parseMeetingDateLabelToMs(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const normalized = cleaned
    .replace(/\//g, '-')
    .replace(/\s+/, 'T');
  const match = normalized.match(/^(\d{4}-\d{1,2}-\d{1,2})(?:T(\d{1,2}:\d{2}))?/);
  if (!match) return null;
  const [, datePart, timePart] = match;
  const [y, m, d] = datePart.split('-').map((n) => n.padStart(2, '0'));
  const hhmm = timePart
    ? timePart
        .split(':')
        .map((n) => n.padStart(2, '0'))
        .join(':')
    : '09:00';
  const parsed = new Date(`${y}-${m}-${d}T${hhmm}`).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

const ANNOUNCE_DAYS_PRESETS = [0, 1, 3, 7] as const;

function deriveAcademicYearFromDateLabel(rawDate: string): string {
  const ms = parseMeetingDateLabelToMs(rawDate);
  const d = ms !== null ? new Date(ms) : new Date();
  const month = d.getMonth() + 1;
  const rocYear = month >= 8 ? d.getFullYear() - 1911 : d.getFullYear() - 1912;
  return `${rocYear} 學年度`;
}

export const MeetingCheckinModal: React.FC<MeetingCheckinModalProps> = ({
  isOpen,
  initialLinkedPostSlug,
  initialAudienceMode,
  initialMeetingId,
  meetingScope,
  siteTitle,
  siteSettings,
  defaultSpreadsheetId,
  hasAccessToken,
  onSaveSignatureStorageConfig,
  onClose,
  user,
  isTeacherAdmin,
  isSchoolAuthorized,
  isSigningIn,
  authError,
  onClearAuthError,
  onSchoolSignIn,
  onAdminSignIn,
  onSignOut,
  posts,
  onOpenLinkedPost,
}) => {
  const activeSiteSlug = meetingScope?.siteSlug || null;
  const isPersonalSite = Boolean(activeSiteSlug);
  const displaySiteOrg = siteTitle?.trim() || '西門國小';
  const [viewTrack, setViewTrack] = useState<ViewTrack>(
    initialAudienceMode ?? (isSchoolAuthorized ? 'teacher' : 'parent'),
  );
  const [activeTab, setActiveTab] = useState<ModalTab>('sessions');
  const [meetings, setMeetings] = useState<MeetingSession[]>([]);
  const [parentMeetings, setParentMeetings] = useState<MeetingSession[]>([]);
  const [myCheckins, setMyCheckins] = useState<MeetingCheckin[]>([]);
  const [allCheckins, setAllCheckins] = useState<MeetingCheckin[]>([]);
  const [allParentCheckins, setAllParentCheckins] = useState<ParentCheckin[]>(
    [],
  );
  const [isLoadingMeetings, setIsLoadingMeetings] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Teacher check-in inputs
  const [teacherNoteInput, setTeacherNoteInput] = useState<string>(
    () => readSavedTeacherIdentity(user?.uid, user?.displayName).note,
  );
  const [customNameInput, setCustomNameInput] = useState<string>(
    () => readSavedTeacherIdentity(user?.uid, user?.displayName).name,
  );
  const [submittingMeetingId, setSubmittingMeetingId] = useState<string | null>(
    null,
  );
  const [activeSigningMeetingId, setActiveSigningMeetingId] = useState<
    string | null
  >(null);
  const [attendanceStatusByMeeting, setAttendanceStatusByMeeting] = useState<
    Record<string, TeacherAttendanceStatus>
  >({});
  const [leaveNoteByMeeting, setLeaveNoteByMeeting] = useState<
    Record<string, string>
  >({});
  const [signatureDraftByMeeting, setSignatureDraftByMeeting] = useState<
    Record<string, string | null>
  >({});
  const [editingCheckinId, setEditingCheckinId] = useState<string | null>(null);
  const [editingStatusDraft, setEditingStatusDraft] =
    useState<TeacherAttendanceStatus>('出席');
  const [editingLeaveNoteDraft, setEditingLeaveNoteDraft] =
    useState<string>('');
  const [editingNoteDraft, setEditingNoteDraft] = useState<string>('');
  const [editingSignatureDraft, setEditingSignatureDraft] = useState<
    string | null
  >(null);
  const [showEditSignaturePad, setShowEditSignaturePad] = useState(false);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>('all');

  // Login-free School Day parent check-in state
  const [parentStudentByMeeting, setParentStudentByMeeting] = useState<
    Record<string, string>
  >({});
  const [parentGradeByMeeting, setParentGradeByMeeting] = useState<
    Record<string, number | null>
  >({});
  const [parentClassByMeeting, setParentClassByMeeting] = useState<
    Record<string, number | null>
  >({});
  const [parentSeatByMeeting, setParentSeatByMeeting] = useState<
    Record<string, number | null>
  >({});
  const [parentExtraStudentByMeeting, setParentExtraStudentByMeeting] =
    useState<Record<string, string>>({});
  const [parentManualStudentModeByMeeting, setParentManualStudentModeByMeeting] =
    useState<Record<string, boolean>>({});
  const [
    parentSelectedRosterStudentByMeeting,
    setParentSelectedRosterStudentByMeeting,
  ] = useState<Record<string, string>>({});
  const [parentRosterSearchByMeeting, setParentRosterSearchByMeeting] =
    useState<Record<string, string>>({});
  const [parentShowExtendedSeatsByMeeting, setParentShowExtendedSeatsByMeeting] =
    useState<Record<string, boolean>>({});
  const [parentShowExtraStudentByMeeting, setParentShowExtraStudentByMeeting] =
    useState<Record<string, boolean>>({});
  const [parentShowNoteInputByMeeting, setParentShowNoteInputByMeeting] =
    useState<Record<string, boolean>>({});
  const [parentForceClassEditByMeeting, setParentForceClassEditByMeeting] =
    useState<Record<string, boolean>>({});
  const [parentNameByMeeting, setParentNameByMeeting] = useState<
    Record<string, string>
  >({});
  const [parentRelationByMeeting, setParentRelationByMeeting] = useState<
    Record<string, string>
  >({});
  const [parentSigByMeeting, setParentSigByMeeting] = useState<
    Record<string, string | null>
  >({});
  const [submittingParentMeetingId, setSubmittingParentMeetingId] = useState<
    string | null
  >(null);
  const [expandedParentMeetingId, setExpandedParentMeetingId] = useState<
    string | null
  >(null);
  const [parentPadResetNonce, setParentPadResetNonce] = useState<
    Record<string, number>
  >({});
  const [lastParentSubmittedAtByMeeting, setLastParentSubmittedAtByMeeting] =
    useState<Record<string, number>>({});

  // Admin Create Session Form (scoped strictly by current viewTrack)
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(() => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} 13:30`;
  });
  const [newLocation, setNewLocation] = useState('西門國小 會議室 / Google Meet');
  const [newAgenda, setNewAgenda] = useState('');
  const [newLinkedSlug, setNewLinkedSlug] = useState('');
  const [newIsOpen, setNewIsOpen] = useState(true);
  const [newCheckinStartLocal, setNewCheckinStartLocal] = useState('');
  const [newCheckinEndLocal, setNewCheckinEndLocal] = useState('');
  const [showCreateCustomWindow, setShowCreateCustomWindow] = useState(false);
  const [isCreatingSession, setIsCreatingSession] = useState(false);

  // Live clock ticker for automatic window opening/closing
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Admin Roster Inspection, Leave Registration, QR Sharing, Schedule Edit & Delete Confirmation
  const [expandedRosterMeetingId, setExpandedRosterMeetingId] = useState<
    string | null
  >(null);
  const [adminLeaveFormMeetingId, setAdminLeaveFormMeetingId] = useState<
    string | null
  >(null);
  const [adminLeaveName, setAdminLeaveName] = useState('');
  const [adminLeaveEmail, setAdminLeaveEmail] = useState('');
  const [adminLeaveStatus, setAdminLeaveStatus] =
    useState<Exclude<TeacherAttendanceStatus, '出席'>>('公假');
  const [adminLeaveRoleNote, setAdminLeaveRoleNote] = useState('');
  const [adminLeaveNote, setAdminLeaveNote] = useState('');
  const [isSubmittingAdminLeave, setIsSubmittingAdminLeave] = useState(false);
  const [adminProxyFormMeetingId, setAdminProxyFormMeetingId] = useState<
    string | null
  >(null);
  const [adminProxyName, setAdminProxyName] = useState('');
  const [adminProxyEmail, setAdminProxyEmail] = useState('');
  const [adminProxyRoleNote, setAdminProxyRoleNote] = useState('');
  const [adminProxyNote, setAdminProxyNote] = useState('');
  const [adminProxySigDataUrl, setAdminProxySigDataUrl] = useState<
    string | null
  >(null);
  const [adminProxyPadNonce, setAdminProxyPadNonce] = useState(0);
  const [isSubmittingAdminProxy, setIsSubmittingAdminProxy] = useState(false);
  const [confirmDeleteTeacherCheckinId, setConfirmDeleteTeacherCheckinId] =
    useState<string | null>(null);
  const [expandedQrMeetingId, setExpandedQrMeetingId] = useState<string | null>(
    null,
  );
  const [qrDataUrlByMeeting, setQrDataUrlByMeeting] = useState<
    Record<string, string>
  >({});
  const [copiedLinkMeetingId, setCopiedLinkMeetingId] = useState<string | null>(
    null,
  );
  const [editingDetailsMeetingId, setEditingDetailsMeetingId] = useState<
    string | null
  >(null);
  const [editTitle, setEditTitle] = useState('');
  const [editMeetingDate, setEditMeetingDate] = useState('');
  const [editAcademicYear, setEditAcademicYear] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editMeetUrl, setEditMeetUrl] = useState('');
  const [editLinkedPostSlug, setEditLinkedPostSlug] = useState('');
  const [editLinkedPostSearch, setEditLinkedPostSearch] = useState('');
  const [editAgendaSummary, setEditAgendaSummary] = useState('');
  const [isSavingMeetingDetails, setIsSavingMeetingDetails] = useState(false);
  const [editIsOpen, setEditIsOpen] = useState(true);
  const [editStartLocal, setEditStartLocal] = useState('');
  const [editEndLocal, setEditEndLocal] = useState('');
  const [editAllowLeaveReport, setEditAllowLeaveReport] = useState(true);
  const [editAnnounceBeforeDays, setEditAnnounceBeforeDays] = useState(0);
  const [editShowCustomWindow, setEditShowCustomWindow] = useState(false);
  const [showEditAdvanced, setShowEditAdvanced] = useState(false);
  const [expandedAdminToolsMeetingId, setExpandedAdminToolsMeetingId] =
    useState<string | null>(null);
  const [showIdentityEditor, setShowIdentityEditor] = useState(false);
  const [confirmDeleteMeetingId, setConfirmDeleteMeetingId] = useState<
    string | null
  >(null);
  const [deletingMeetingId, setDeletingMeetingId] = useState<string | null>(
    null,
  );
  const [confirmDeleteParentCheckinId, setConfirmDeleteParentCheckinId] =
    useState<string | null>(null);

  // Preset Participating Teacher Roster & Tap-to-Sign State
  const [meetingRostersById, setMeetingRostersById] = useState<
    Record<string, string[]>
  >({});
  const [hasLoadedRosters, setHasLoadedRosters] = useState(false);
  const [defaultRosterPreset, setDefaultRosterPreset] = useState<string[]>([]);
  const [isLoadingDefaultPreset, setIsLoadingDefaultPreset] = useState(false);
  const [isSavingDefaultPreset, setIsSavingDefaultPreset] = useState(false);
  const [newPresetTeachers, setNewPresetTeachers] = useState<string[]>([
    '全體西門教師｜*@hmes.tp.edu.tw',
  ]);
  const [newPresetTeacherInput, setNewPresetTeacherInput] = useState('');
  const [showCreateCustomRoster, setShowCreateCustomRoster] = useState(false);
  const [showBulkRosterPaste, setShowBulkRosterPaste] = useState(false);
  const [editingRosterMeetingId, setEditingRosterMeetingId] = useState<
    string | null
  >(null);
  const [editRosterDraft, setEditRosterDraft] = useState<string[]>([]);
  const [editRosterInput, setEditRosterInput] = useState('');
  const [quickRosterName, setQuickRosterName] = useState('');
  const [quickRosterEmail, setQuickRosterEmail] = useState('');
  const [quickRosterRole, setQuickRosterRole] = useState('');
  const [isSavingMeetingRoster, setIsSavingMeetingRoster] = useState(false);
  const [selectedSelfPresetByMeeting, setSelectedSelfPresetByMeeting] =
    useState<Record<string, string>>({});
  const [selectedSelfRoleByMeeting, setSelectedSelfRoleByMeeting] =
    useState<Record<string, string>>({});
  const [reassigningCheckinId, setReassigningCheckinId] = useState<string | null>(
    null,
  );
  const [confirmReassignCheckinId, setConfirmReassignCheckinId] = useState<
    string | null
  >(null);
  const [proxyRosterSearch, setProxyRosterSearch] = useState('');
  const [proxyManualModeByMeeting, setProxyManualModeByMeeting] = useState<
    Record<string, boolean>
  >({});
  const [proxyLastSuccessBanner, setProxyLastSuccessBanner] = useState<
    string | null
  >(null);

  // Parent Class Student Roster Create & Edit State
  const [showNewParentStudentRoster, setShowNewParentStudentRoster] =
    useState(false);
  const [newParentStudents, setNewParentStudents] = useState<string[]>([]);
  const [newParentStudentInput, setNewParentStudentInput] = useState('');
  const [newParentAutoNumber, setNewParentAutoNumber] = useState(true);
  const [editingStudentRosterMeetingId, setEditingStudentRosterMeetingId] =
    useState<string | null>(null);
  const [editStudentRosterDraft, setEditStudentRosterDraft] = useState<
    string[]
  >([]);
  const [editStudentRosterInput, setEditStudentRosterInput] = useState('');
  const [editStudentAutoNumber, setEditStudentAutoNumber] = useState(true);
  const [isSavingStudentRoster, setIsSavingStudentRoster] = useState(false);

  // Printable Roster Preview & Real PDF Export State
  const [previewRoster, setPreviewRoster] = useState<{
    meeting: MeetingSession;
    teacherCheckins: MeetingCheckin[];
    parentCheckins: ParentCheckin[];
  } | null>(null);
  const [activeNoticeMeeting, setActiveNoticeMeeting] =
    useState<MeetingSession | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfNotice, setPdfNotice] = useState<string | null>(null);
  const [readyPdfDownload, setReadyPdfDownload] = useState<{
    url: string;
    filename: string;
  } | null>(null);
  const [resolvedPreviewSheetSigs, setResolvedPreviewSheetSigs] = useState<
    Record<string, string>
  >({});

  // External Signature Storage (Google Drive / Google Sheet) & Batch Offload State
  const [showSignatureStoragePanel, setShowSignatureStoragePanel] =
    useState(false);
  const [sigStorageTarget, setSigStorageTarget] =
    useState<SignatureStorageTarget>(
      siteSettings?.signatureStorageTarget || 'drive',
    );
  const [sigSheetIdInput, setSigSheetIdInput] = useState<string>(
    siteSettings?.signatureSheetId || defaultSpreadsheetId || '',
  );
  const [sigSheetTabInput, setSigSheetTabInput] = useState<string>(
    siteSettings?.signatureSheetTabName || DEFAULT_SIGNATURE_SHEET_TAB,
  );
  const [sigDriveFolderInput, setSigDriveFolderInput] = useState<string>(
    siteSettings?.signatureDriveFolderName || DEFAULT_SIGNATURE_DRIVE_FOLDER,
  );
  const [isSavingSigStorageCfg, setIsSavingSigStorageCfg] = useState(false);
  const [confirmBatchArchiveState, setConfirmBatchArchiveState] = useState<{
    scopeLabel: string;
    items: BatchSignatureArchiveItem[];
    estimatedBytes: number;
  } | null>(null);
  const [isBatchArchiving, setIsBatchArchiving] = useState(false);
  const [batchArchiveProgress, setBatchArchiveProgress] = useState<{
    processed: number;
    total: number;
  } | null>(null);

  const hasMigratedLegacyRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    try {
      localStorage.removeItem(LEGACY_PARENT_RECEIPTS_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    setDbError(null);
    setStatusBanner(null);
    setSessionFilter('all');
    setActiveTab('sessions');
    setExpandedRosterMeetingId(null);
    setExpandedQrMeetingId(null);
    setEditingDetailsMeetingId(null);
    setEditingRosterMeetingId(null);
    setEditingStudentRosterMeetingId(null);
    setShowNewParentStudentRoster(false);
    setNewParentStudents([]);
    setNewParentStudentInput('');
    setNewParentAutoNumber(true);
    setExpandedAdminToolsMeetingId(null);
    setShowIdentityEditor(false);
    setConfirmDeleteMeetingId(null);
    setConfirmReassignCheckinId(null);
    setProxyLastSuccessBanner(null);
    setProxyRosterSearch('');

    const nextTrack: ViewTrack =
      initialAudienceMode ?? (isSchoolAuthorized ? 'teacher' : 'parent');
    setViewTrack(nextTrack);

    if (nextTrack === 'parent') {
      setNewLocation(
        isPersonalSite ? `${displaySiteOrg} 教室 / 活動空間` : '西門國小各班教室 / 視聽教室',
      );
    } else {
      setNewLocation(
        isPersonalSite ? `${displaySiteOrg} 會議空間 / Google Meet` : '西門國小 會議室 / Google Meet',
      );
    }
    if (initialLinkedPostSlug) {
      setNewLinkedSlug(initialLinkedPostSlug);
    }
  }, [
    isOpen,
    initialAudienceMode,
    initialLinkedPostSlug,
    isSchoolAuthorized,
    isPersonalSite,
    displaySiteOrg,
  ]);

  useEffect(() => {
    setQrDataUrlByMeeting({});
    checkedOrphanIdsRef.current.clear();
    syncedFlagCheckinIdsRef.current.clear();
  }, [activeSiteSlug]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewRoster) {
          setPreviewRoster(null);
        } else if (expandedAdminToolsMeetingId) {
          setExpandedAdminToolsMeetingId(null);
          setConfirmDeleteMeetingId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, previewRoster, expandedAdminToolsMeetingId]);

  useEffect(() => {
    return () => {
      if (readyPdfDownload?.url) {
        URL.revokeObjectURL(readyPdfDownload.url);
      }
      document.body.classList.remove('printing-attendance-sheet');
    };
  }, [readyPdfDownload]);

  useEffect(() => {
    const saved = readSavedTeacherIdentity(user?.uid, user?.displayName);
    setCustomNameInput(saved.name);
    setTeacherNoteInput(saved.note);
  }, [user?.uid, user?.displayName]);

  // One-time migration when a root admin loads the root modal to move any legacy parent session out of /meetings
  useEffect(() => {
    if (!isOpen || !isTeacherAdmin || isPersonalSite || hasMigratedLegacyRef.current) return;
    hasMigratedLegacyRef.current = true;
    void migrateLegacyParentMeetingsForAdmin();
  }, [isOpen, isTeacherAdmin, isPersonalSite]);

  // Strictly attach subscriptions ONLY for the active track (`parent` vs `teacher`)
  useEffect(() => {
    if (!isOpen) {
      setMeetings([]);
      setMeetingRostersById({});
      setHasLoadedRosters(false);
      setParentMeetings([]);
      setMyCheckins([]);
      setAllCheckins([]);
      setAllParentCheckins([]);
      setIsLoadingMeetings(false);
      return;
    }

    setDbError(null);

    if (viewTrack === 'parent') {
      setMeetings([]);
      setMeetingRostersById({});
      setHasLoadedRosters(false);
      setMyCheckins([]);
      setAllCheckins([]);
      setIsLoadingMeetings(true);

      const unsubParents = subscribeParentMeetings(
        (list) => {
          setParentMeetings(list);
          setIsLoadingMeetings(false);
        },
        (err) => {
          setIsLoadingMeetings(false);
          setDbError(err.message);
        },
        meetingScope,
      );

      let unsubAdminParents: (() => void) | undefined;
      if (isSchoolAuthorized && isTeacherAdmin && user) {
        unsubAdminParents = subscribeAllParentCheckinsForAdmin(
          (list) => {
            setAllParentCheckins(list);
          },
          (err) => {
            setDbError(err.message);
          },
          meetingScope,
        );
      } else {
        setAllParentCheckins([]);
      }

      return () => {
        unsubParents();
        unsubAdminParents?.();
      };
    }

    // Teacher Community Track
    setParentMeetings([]);
    setAllParentCheckins([]);

    if (!isSchoolAuthorized || !user) {
      setMeetings([]);
      setMeetingRostersById({});
      setHasLoadedRosters(false);
      setMyCheckins([]);
      setAllCheckins([]);
      setIsLoadingMeetings(false);
      return;
    }

    setIsLoadingMeetings(true);
    setHasLoadedRosters(false);

    const unsubMeetings = subscribeMeetings(
      (list) => {
        setMeetings(list);
        setIsLoadingMeetings(false);
      },
      (err) => {
        setIsLoadingMeetings(false);
        setDbError(err.message);
      },
      meetingScope,
    );

    const unsubRosters = subscribeMeetingRosters(
      (map) => {
        setMeetingRostersById(map);
        setHasLoadedRosters(true);
      },
      () => {
        setHasLoadedRosters(true);
      },
      meetingScope,
    );

    const unsubMy = subscribeMyCheckins(
      user.uid,
      (list) => {
        setMyCheckins(list);
      },
      (err) => {
        setDbError(err.message);
      },
      meetingScope,
    );

    let unsubAdminTeachers: (() => void) | undefined;
    if (isTeacherAdmin) {
      unsubAdminTeachers = subscribeAllCheckinsForAdmin(
        (list) => {
          setAllCheckins(list);
        },
        (err) => {
          setDbError(err.message);
        },
        meetingScope,
      );
    } else {
      setAllCheckins([]);
    }

    return () => {
      unsubMeetings();
      unsubRosters();
      unsubMy();
      unsubAdminTeachers?.();
    };
  }, [
    isOpen,
    viewTrack,
    isSchoolAuthorized,
    isTeacherAdmin,
    user,
    meetingScope?.siteSlug,
    meetingScope?.siteOwnerUid,
  ]);

  // Generate QR codes lazily whenever an admin opens any session's QR drawer (parent or teacher)
  useEffect(() => {
    if (!expandedQrMeetingId) {
      return;
    }
    const cacheKey = `${activeSiteSlug || 'root'}:${viewTrack}:${expandedQrMeetingId}`;
    if (qrDataUrlByMeeting[cacheKey]) {
      return;
    }
    const targetUrl = buildDirectCheckinUrl(
      viewTrack,
      expandedQrMeetingId,
      activeSiteSlug,
    );
    let active = true;
    void QRCode.toDataURL(targetUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: viewTrack === 'parent' ? '#065F46' : '#1E3A8A',
        light: '#FFFFFF',
      },
    })
      .then((dataUrl) => {
        if (active) {
          setQrDataUrlByMeeting((prev) => ({
            ...prev,
            [cacheKey]: dataUrl,
          }));
        }
      })
      .catch(() => {
        // ignore QR generation failure
      });
    return () => {
      active = false;
    };
  }, [expandedQrMeetingId, viewTrack, activeSiteSlug, qrDataUrlByMeeting]);

  const checkedOrphanIdsRef = useRef<Set<string>>(new Set());
  const syncedFlagCheckinIdsRef = useRef<Set<string>>(new Set());

  const eligibleTeacherMeetings = useMemo(() => {
    if (isTeacherAdmin) return meetings;
    if (!isSchoolAuthorized || !user || !hasLoadedRosters) return [];
    return meetings.filter((m) =>
      isUserAssignedToMeetingRoster(meetingRostersById[m.id] || [], user),
    );
  }, [
    isTeacherAdmin,
    meetings,
    isSchoolAuthorized,
    user,
    hasLoadedRosters,
    meetingRostersById,
  ]);

  const activeTeacherMeetingIdSet = useMemo(
    () => new Set(eligibleTeacherMeetings.map((m) => m.id)),
    [eligibleTeacherMeetings],
  );

  const activeParentMeetingIdSet = useMemo(
    () => new Set(parentMeetings.map((m) => m.id)),
    [parentMeetings],
  );

  // Only surface teacher check-ins whose parent teacher meeting still exists
  const activeMyCheckins = useMemo(() => {
    if (isLoadingMeetings) return [];
    return myCheckins.filter((item) =>
      activeTeacherMeetingIdSet.has(item.meetingId),
    );
  }, [isLoadingMeetings, myCheckins, activeTeacherMeetingIdSet]);

  const myCheckinByMeetingId = useMemo(() => {
    const map = new Map<string, MeetingCheckin>();
    for (const item of activeMyCheckins) {
      map.set(item.meetingId, item);
    }
    return map;
  }, [activeMyCheckins]);

  // Clean up orphaned check-ins scoped to the active track only
  useEffect(() => {
    if (!isOpen || !isTeacherAdmin || isLoadingMeetings) return;

    const listToCheck =
      viewTrack === 'parent' ? allParentCheckins : allCheckins;
    const validSet =
      viewTrack === 'parent'
        ? activeParentMeetingIdSet
        : activeTeacherMeetingIdSet;

    if (listToCheck.length === 0) return;

    const candidates = Array.from(
      new Set(
        listToCheck
          .map((c) => c.meetingId)
          .filter(
            (id) =>
              Boolean(id) &&
              !validSet.has(id) &&
              !checkedOrphanIdsRef.current.has(id),
          ),
      ),
    );
    if (candidates.length === 0) return;

    for (const id of candidates) {
      checkedOrphanIdsRef.current.add(id);
    }
    void cleanupOrphanedCheckinsForAdmin(candidates, meetingScope);
  }, [
    isOpen,
    viewTrack,
    isTeacherAdmin,
    isLoadingMeetings,
    allCheckins,
    allParentCheckins,
    activeTeacherMeetingIdSet,
    activeParentMeetingIdSet,
    meetingScope?.siteSlug,
    meetingScope?.siteOwnerUid,
  ]);

  const checkinsByMeetingIdForAdmin = useMemo(() => {
    const map = new Map<string, MeetingCheckin[]>();
    for (const item of allCheckins) {
      const list = map.get(item.meetingId);
      if (list) list.push(item);
      else map.set(item.meetingId, [item]);
    }
    return map;
  }, [allCheckins]);

  const parentCheckinsByMeetingIdForAdmin = useMemo(() => {
    const map = new Map<string, ParentCheckin[]>();
    for (const item of allParentCheckins) {
      const list = map.get(item.meetingId);
      if (list) list.push(item);
      else map.set(item.meetingId, [item]);
    }
    return map;
  }, [allParentCheckins]);

  const orderedParentMeetings = useMemo(() => {
    let base = parentMeetings;
    if (isTeacherAdmin && sessionFilter === 'open') {
      base = parentMeetings.filter(
        (m) => getMeetingCheckinWindowState(m, nowMs).status === 'open',
      );
    }
    if (!initialMeetingId) return base;
    return [...base].sort((a, b) => {
      if (a.id === initialMeetingId && b.id !== initialMeetingId) return -1;
      if (b.id === initialMeetingId && a.id !== initialMeetingId) return 1;
      return 0;
    });
  }, [parentMeetings, initialMeetingId, isTeacherAdmin, sessionFilter, nowMs]);

  const openParentMeetingsCount = useMemo(
    () =>
      parentMeetings.filter(
        (m) => getMeetingCheckinWindowState(m, nowMs).status === 'open',
      ).length,
    [parentMeetings, nowMs],
  );

  // Best-effort backfill of zero-PII hashed status flags for older parentCheckins
  useEffect(() => {
    if (
      !isOpen ||
      viewTrack !== 'parent' ||
      !isTeacherAdmin ||
      allParentCheckins.length === 0
    ) {
      return;
    }
    const unsynced = allParentCheckins.filter(
      (item) =>
        Boolean(item.id) &&
        Boolean(item.meetingId) &&
        Boolean(item.studentClassAndSeat.trim()) &&
        !syncedFlagCheckinIdsRef.current.has(item.id),
    );
    if (unsynced.length === 0) return;
    for (const item of unsynced) {
      syncedFlagCheckinIdsRef.current.add(item.id);
    }
    void syncMissingParentCheckinFlagsForAdmin(unsynced, meetingScope);
  }, [
    isOpen,
    viewTrack,
    isTeacherAdmin,
    allParentCheckins,
    meetingScope?.siteSlug,
    meetingScope?.siteOwnerUid,
  ]);

  const activeParentFlagMeeting = useMemo(() => {
    if (!isOpen || viewTrack !== 'parent' || orderedParentMeetings.length === 0) {
      return null;
    }
    if (expandedParentMeetingId) {
      return (
        orderedParentMeetings.find((m) => m.id === expandedParentMeetingId) ??
        null
      );
    }
    if (!isTeacherAdmin && orderedParentMeetings.length === 1) {
      return orderedParentMeetings[0];
    }
    return null;
  }, [
    isOpen,
    viewTrack,
    orderedParentMeetings,
    expandedParentMeetingId,
    isTeacherAdmin,
  ]);

  const activeParentFlagDetectedClass = useMemo(
    () =>
      activeParentFlagMeeting
        ? detectClassFromMeetingText(
            activeParentFlagMeeting.title,
            activeParentFlagMeeting.location,
            siteTitle,
          )
        : null,
    [activeParentFlagMeeting?.title, activeParentFlagMeeting?.location, siteTitle],
  );

  const activeParentFlagGrade = activeParentFlagMeeting
    ? parentGradeByMeeting[activeParentFlagMeeting.id] !== undefined
      ? parentGradeByMeeting[activeParentFlagMeeting.id]
      : activeParentFlagDetectedClass?.grade ?? null
    : null;

  const activeParentFlagClass = activeParentFlagMeeting
    ? parentClassByMeeting[activeParentFlagMeeting.id] !== undefined
      ? parentClassByMeeting[activeParentFlagMeeting.id]
      : activeParentFlagDetectedClass?.classNum ?? null
    : null;

  const activeParentFlagStudentVal = activeParentFlagMeeting
    ? parentStudentByMeeting[activeParentFlagMeeting.id] || ''
    : '';

  const parentFlags = useParentCheckinFlags({
    meeting: activeParentFlagMeeting,
    siteTitle,
    selectedGrade: activeParentFlagGrade,
    selectedClass: activeParentFlagClass,
    studentVal: activeParentFlagStudentVal,
    meetingScope,
    enabled: Boolean(activeParentFlagMeeting),
  });

  const displayedTeacherMeetings = useMemo(() => {
    const base =
      sessionFilter === 'open'
        ? eligibleTeacherMeetings.filter(
            (m) => getMeetingCheckinWindowState(m, nowMs).status === 'open',
          )
        : eligibleTeacherMeetings;
    return [...base].sort((a, b) => {
      if (initialMeetingId) {
        if (a.id === initialMeetingId && b.id !== initialMeetingId) return -1;
        if (b.id === initialMeetingId && a.id !== initialMeetingId) return 1;
      }
      return compareMeetingsByUrgency(a, b, {
        isACheckedIn: myCheckinByMeetingId.has(a.id),
        isBCheckedIn: myCheckinByMeetingId.has(b.id),
        nowMs,
      });
    });
  }, [
    eligibleTeacherMeetings,
    sessionFilter,
    nowMs,
    initialMeetingId,
    myCheckinByMeetingId,
  ]);

  const openTeacherMeetingsCount = useMemo(
    () =>
      eligibleTeacherMeetings.filter(
        (m) => getMeetingCheckinWindowState(m, nowMs).status === 'open',
      ).length,
    [eligibleTeacherMeetings, nowMs],
  );

  useEffect(() => {
    if (!isOpen) return;
    setSigStorageTarget(siteSettings?.signatureStorageTarget || 'drive');
    setSigSheetIdInput(
      siteSettings?.signatureSheetId || defaultSpreadsheetId || '',
    );
    setSigSheetTabInput(
      siteSettings?.signatureSheetTabName || DEFAULT_SIGNATURE_SHEET_TAB,
    );
    setSigDriveFolderInput(
      siteSettings?.signatureDriveFolderName || DEFAULT_SIGNATURE_DRIVE_FOLDER,
    );
  }, [
    isOpen,
    siteSettings?.signatureStorageTarget,
    siteSettings?.signatureSheetId,
    siteSettings?.signatureSheetTabName,
    siteSettings?.signatureDriveFolderName,
    defaultSpreadsheetId,
  ]);

  useEffect(() => {
    if (!previewRoster) {
      setResolvedPreviewSheetSigs({});
      return;
    }
    const refs = [
      ...previewRoster.teacherCheckins.map((c) => c.signatureDataUrl),
      ...previewRoster.parentCheckins.map((p) => p.signatureDataUrl),
    ].filter((s) => Boolean(s && s.startsWith('sheet://')));
    if (refs.length === 0) {
      setResolvedPreviewSheetSigs({});
      return;
    }
    let active = true;
    void resolveSheetSignaturesMap(refs, getAccessToken()).then((map) => {
      if (active) setResolvedPreviewSheetSigs(map);
    });
    return () => {
      active = false;
    };
  }, [previewRoster]);

  const effectiveStorageConfig: SignatureStorageConfig = useMemo(
    () => ({
      target: sigStorageTarget,
      sheetId: extractSpreadsheetId(sigSheetIdInput),
      sheetTabName: sigSheetTabInput.trim() || DEFAULT_SIGNATURE_SHEET_TAB,
      driveFolderName:
        sigDriveFolderInput.trim() || DEFAULT_SIGNATURE_DRIVE_FOLDER,
    }),
    [
      sigStorageTarget,
      sigSheetIdInput,
      sigSheetTabInput,
      sigDriveFolderInput,
    ],
  );

  const workspaceAccessToken = hasAccessToken ? getAccessToken() : null;
  const canDirectArchiveToWorkspace =
    isTeacherAdmin &&
    Boolean(workspaceAccessToken) &&
    (effectiveStorageConfig.target === 'drive' ||
      Boolean(effectiveStorageConfig.sheetId));

  const toBatchArchiveItems = (
    teacherRows: MeetingCheckin[],
    parentRows: ParentCheckin[],
  ): BatchSignatureArchiveItem[] => {
    const items: BatchSignatureArchiveItem[] = [];
    for (const c of teacherRows) {
      if (!isSignaturePendingOffload(c.signatureDataUrl)) continue;
      items.push({
        checkinId: c.id,
        audience: 'teacher',
        meetingId: c.meetingId,
        meetingTitle: c.meetingTitle,
        signerName: c.userName,
        signerMeta: c.userEmail || c.roleOrNote || '',
        attendanceStatus: c.attendanceStatus,
        checkedInAtMs: c.checkedInAtMs,
        signatureDataUrl: c.signatureDataUrl,
      });
    }
    for (const p of parentRows) {
      if (!isSignaturePendingOffload(p.signatureDataUrl)) continue;
      items.push({
        checkinId: p.id,
        audience: 'parent',
        meetingId: p.meetingId,
        meetingTitle: p.meetingTitle,
        signerName: `${p.studentClassAndSeat}｜${p.parentName}`,
        signerMeta: p.relationshipOrNote || '',
        attendanceStatus: '出席',
        checkedInAtMs: p.checkedInAtMs,
        signatureDataUrl: p.signatureDataUrl,
      });
    }
    return items;
  };

  const signatureStorageStats = useMemo(() => {
    const pendingTeacher = allCheckins.filter((c) =>
      isSignaturePendingOffload(c.signatureDataUrl),
    );
    const pendingParent = allParentCheckins.filter((p) =>
      isSignaturePendingOffload(p.signatureDataUrl),
    );
    const archivedTeacherCount = allCheckins.filter(
      (c) =>
        isValidSignatureDataUrl(c.signatureDataUrl) &&
        !isSignaturePendingOffload(c.signatureDataUrl),
    ).length;
    const archivedParentCount = allParentCheckins.filter(
      (p) =>
        isValidSignatureDataUrl(p.signatureDataUrl) &&
        !isSignaturePendingOffload(p.signatureDataUrl),
    ).length;
    let pendingBytes = 0;
    for (const c of pendingTeacher) {
      pendingBytes += estimateSignatureSizeBytes(c.signatureDataUrl);
    }
    for (const p of pendingParent) {
      pendingBytes += estimateSignatureSizeBytes(p.signatureDataUrl);
    }
    return {
      pendingTeacher,
      pendingParent,
      totalPendingCount: pendingTeacher.length + pendingParent.length,
      totalArchivedCount: archivedTeacherCount + archivedParentCount,
      pendingBytes,
    };
  }, [allCheckins, allParentCheckins]);

  // Auto-expand the first open parent meeting for non-admin parents
  useEffect(() => {
    if (!isOpen || viewTrack !== 'parent' || isTeacherAdmin) return;
    if (
      initialMeetingId &&
      orderedParentMeetings.some((m) => m.id === initialMeetingId)
    ) {
      setExpandedParentMeetingId(initialMeetingId);
      return;
    }
    if (
      expandedParentMeetingId &&
      orderedParentMeetings.some((m) => m.id === expandedParentMeetingId)
    ) {
      return;
    }
    const firstOpen = orderedParentMeetings.find(
      (m) => getMeetingCheckinWindowState(m, nowMs).status === 'open',
    );
    setExpandedParentMeetingId(
      firstOpen ? firstOpen.id : orderedParentMeetings[0]?.id ?? null,
    );
  }, [
    isOpen,
    viewTrack,
    isTeacherAdmin,
    orderedParentMeetings,
    initialMeetingId,
    expandedParentMeetingId,
    nowMs,
  ]);

  // Auto-open signature pad for the initialMeetingId (if open & unchecked & eligible) or first eligible open unchecked-in teacher meeting
  useEffect(() => {
    if (!isOpen || viewTrack !== 'teacher' || !isSchoolAuthorized) return;
    if (activeSigningMeetingId) {
      const stillOpenUnchecked = eligibleTeacherMeetings.some(
        (m) =>
          m.id === activeSigningMeetingId &&
          getMeetingCheckinWindowState(m, nowMs).status === 'open' &&
          !myCheckinByMeetingId.has(m.id),
      );
      if (stillOpenUnchecked) return;
    }
    const targetInitial = initialMeetingId
      ? eligibleTeacherMeetings.find(
          (m) =>
            m.id === initialMeetingId &&
            getMeetingCheckinWindowState(m, nowMs).status === 'open' &&
            !myCheckinByMeetingId.has(m.id),
        )
      : undefined;
    const nextOpen =
      targetInitial ??
      eligibleTeacherMeetings.find(
        (m) =>
          getMeetingCheckinWindowState(m, nowMs).status === 'open' &&
          !myCheckinByMeetingId.has(m.id),
      );
    setActiveSigningMeetingId(nextOpen ? nextOpen.id : null);
  }, [
    isOpen,
    viewTrack,
    isSchoolAuthorized,
    eligibleTeacherMeetings,
    myCheckinByMeetingId,
    activeSigningMeetingId,
    initialMeetingId,
    nowMs,
  ]);

  const sortedAllPostsForLinking = useMemo(() => {
    return [...posts].sort((a, b) =>
      (b.publishedAt || '').localeCompare(a.publishedAt || ''),
    );
  }, [posts]);

  const editPostsForLinking = useMemo(() => {
    const q = editLinkedPostSearch.trim().toLowerCase();
    if (!q) return sortedAllPostsForLinking;
    return sortedAllPostsForLinking.filter(
      (p) =>
        p.slug === editLinkedPostSlug ||
        p.title.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.academicYear || '').toLowerCase().includes(q),
    );
  }, [sortedAllPostsForLinking, editLinkedPostSearch, editLinkedPostSlug]);

  if (!isOpen) return null;

  const switchAdminTrack = (nextTrack: ViewTrack) => {
    if (!isTeacherAdmin) return;
    setDbError(null);
    setStatusBanner(null);
    setSessionFilter('all');
    setActiveTab('sessions');
    setExpandedRosterMeetingId(null);
    setExpandedQrMeetingId(null);
    setExpandedParentMeetingId(null);
    setEditingDetailsMeetingId(null);
    setEditingRosterMeetingId(null);
    setExpandedAdminToolsMeetingId(null);
    setConfirmDeleteMeetingId(null);
    setProxyLastSuccessBanner(null);
    setViewTrack(nextTrack);
    setNewTitle('');
    setNewAgenda('');
    setNewCheckinStartLocal('');
    setNewCheckinEndLocal('');
    setShowCreateCustomWindow(false);
    setShowCreateCustomRoster(false);
    setNewLocation(
      nextTrack === 'parent'
        ? isPersonalSite
          ? `${displaySiteOrg} 教室 / 活動空間`
          : '西門國小各班教室 / 視聽教室'
        : isPersonalSite
          ? `${displaySiteOrg} 會議空間 / Google Meet`
          : '西門國小 會議室 / Google Meet',
    );
  };

  const handleCheckin = async (meeting: MeetingSession) => {
    const selectedStatus: TeacherAttendanceStatus =
      meeting.allowLeaveReport === false
        ? '出席'
        : attendanceStatusByMeeting[meeting.id] || '出席';
    const isLeave = isTeacherOnLeaveStatus(selectedStatus);
    const sigUrl = isLeave ? '' : signatureDraftByMeeting[meeting.id] || '';
    const leaveNote = (leaveNoteByMeeting[meeting.id] || '').trim();

    const pickedSelfName = (selectedSelfPresetByMeeting[meeting.id] || '').trim();
    const pickedSelfRole = (selectedSelfRoleByMeeting[meeting.id] ?? '').trim();
    const selectedDisplayName = (pickedSelfName || customNameInput).trim();
    const effectiveRoleOrNote = pickedSelfName
      ? pickedRoleOrFallback(pickedSelfRole, teacherNoteInput)
      : teacherNoteInput.trim();

    function pickedRoleOrFallback(picked: string, fallback: string) {
      return (picked || fallback).trim();
    }

    const rosterEntries = (meetingRostersById[meeting.id] || []).map(
      parsePresetTeacherEntry,
    );
    const pickedPresetEntry = pickedSelfName
      ? rosterEntries.find(
          (e) =>
            e.name.trim().toLowerCase() === pickedSelfName.toLowerCase(),
        )
      : undefined;
    const myEmailLower = (user?.email || '').trim().toLowerCase();
    const myAccountNames = new Set(
      [
        customNameInput.trim(),
        user?.displayName?.trim() || '',
        user?.email?.split('@')[0]?.trim() || '',
        ...rosterEntries
          .filter((e) => e.email && myEmailLower && e.email.toLowerCase() === myEmailLower)
          .map((e) => e.name.trim()),
      ]
        .filter(Boolean)
        .map((s) => s.toLowerCase()),
    );
    const isAdminSigningForColleague = Boolean(
      isTeacherAdmin &&
        pickedSelfName &&
        !isLeave &&
        ((pickedPresetEntry?.email &&
          myEmailLower &&
          pickedPresetEntry.email.toLowerCase() !== myEmailLower) ||
          (myAccountNames.size > 0 &&
            !myAccountNames.has(pickedSelfName.toLowerCase()))),
    );

    if (!isLeave && !isValidSignatureDataUrl(sigUrl)) {
      setActiveSigningMeetingId(meeting.id);
      setDbError('請先在「親自手寫簽名區」書寫您的簽名後，再送出會議簽到。');
      return;
    }

    setDbError(null);
    setStatusBanner(null);
    setSubmittingMeetingId(meeting.id);
    try {
      if (!pickedSelfName) {
        saveTeacherIdentity(
          user?.uid,
          customNameInput.trim() || user?.displayName?.trim() || '',
          teacherNoteInput.trim(),
        );
      }
      let finalSigUrl = sigUrl;
      let sigStorageType: 'firestore' | 'drive' | 'sheet' = 'firestore';
      let sigDriveFileId = '';
      let sigSheetId = '';
      let sigSheetTab = '';
      let archivedExternally = false;

      if (isAdminSigningForColleague) {
        const rand = Math.random().toString(36).slice(2, 8);
        const proxyCheckinId = `${meeting.id.trim().slice(0, 90)}_proxy_${Date.now()}_${rand}`;
        if (canDirectArchiveToWorkspace && workspaceAccessToken) {
          try {
            const archived = await archiveSingleSignatureToWorkspace({
              audience: 'teacher',
              checkinId: proxyCheckinId,
              meetingId: meeting.id,
              meetingTitle: meeting.title,
              signerName: pickedSelfName,
              signerMeta:
                pickedPresetEntry?.email || effectiveRoleOrNote || '',
              attendanceStatus: '出席',
              checkedInAtMs: Date.now(),
              signatureDataUrl: sigUrl,
              storageConfig: effectiveStorageConfig,
              accessToken: workspaceAccessToken,
            });
            finalSigUrl = archived.signatureDataUrl;
            sigStorageType = archived.signatureStorageType;
            sigDriveFileId = archived.signatureDriveFileId || '';
            sigSheetId = archived.signatureSheetId || '';
            sigSheetTab = archived.signatureSheetTab || '';
            archivedExternally = true;
          } catch (archiveErr) {
            console.warn(
              'Proxy direct signature archive failed; falling back to Firestore staging:',
              archiveErr,
            );
          }
        }
        await submitAdminProxyTeacherAttendance(
          {
            meetingId: meeting.id,
            meetingTitle: meeting.title,
            teacherName: pickedSelfName,
            teacherEmail: pickedPresetEntry?.email || '',
            roleOrNote: effectiveRoleOrNote,
            attendanceNote: leaveNote || '現場簽到',
            signatureDataUrl: finalSigUrl,
            signatureStorageType: sigStorageType,
            signatureDriveFileId: sigDriveFileId,
            signatureSheetId: sigSheetId,
            signatureSheetTab: sigSheetTab,
            presetCheckinId: proxyCheckinId,
          },
          meetingScope,
        );
      } else {
        if (!isLeave && canDirectArchiveToWorkspace && workspaceAccessToken && user?.uid) {
          const expectedCheckinId = `${meeting.id.trim().slice(0, 90)}_${user.uid}`;
          const signerDisplay =
            selectedDisplayName ||
            user.displayName ||
            user.email?.split('@')[0] ||
            '社群教師';
          try {
            const archived = await archiveSingleSignatureToWorkspace({
              audience: 'teacher',
              checkinId: expectedCheckinId,
              meetingId: meeting.id,
              meetingTitle: meeting.title,
              signerName: signerDisplay,
              signerMeta: user.email || effectiveRoleOrNote,
              attendanceStatus: selectedStatus,
              checkedInAtMs: Date.now(),
              signatureDataUrl: sigUrl,
              storageConfig: effectiveStorageConfig,
              accessToken: workspaceAccessToken,
            });
            finalSigUrl = archived.signatureDataUrl;
            sigStorageType = archived.signatureStorageType;
            sigDriveFileId = archived.signatureDriveFileId || '';
            sigSheetId = archived.signatureSheetId || '';
            sigSheetTab = archived.signatureSheetTab || '';
            archivedExternally = true;
          } catch (archiveErr) {
            console.warn(
              'Direct signature archive failed; falling back to Firestore staging:',
              archiveErr,
            );
          }
        }

        await submitMeetingCheckin(
          {
            meetingId: meeting.id,
            meetingTitle: meeting.title,
            attendanceStatus: selectedStatus,
            leaveNote,
            roleOrNote: effectiveRoleOrNote,
            signatureDataUrl: finalSigUrl,
            signatureStorageType: sigStorageType,
            signatureDriveFileId: sigDriveFileId,
            signatureSheetId: sigSheetId,
            signatureSheetTab: sigSheetTab,
            customDisplayName: selectedDisplayName || undefined,
          },
          meetingScope,
        );
      }
      setSignatureDraftByMeeting((prev) => {
        const next = {...prev};
        delete next[meeting.id];
        return next;
      });
      setLeaveNoteByMeeting((prev) => {
        const next = {...prev};
        delete next[meeting.id];
        return next;
      });
      setSelectedSelfPresetByMeeting((prev) => {
        const next = {...prev};
        delete next[meeting.id];
        return next;
      });
      setSelectedSelfRoleByMeeting((prev) => {
        const next = {...prev};
        delete next[meeting.id];
        return next;
      });
      setActiveSigningMeetingId(null);
      setStatusBanner(
        isAdminSigningForColleague
          ? `已為「${pickedSelfName}」獨立記錄現場簽名（不覆蓋您的個人簽到狀態）！`
          : isLeave
            ? `已完成「${meeting.title}」請假登記（${selectedStatus}）！`
            : archivedExternally
              ? `已完成「${meeting.title}」手寫簽名並直接轉存至 ${
                  sigStorageType === 'sheet'
                    ? `Google Sheet 分頁「${sigSheetTab}」`
                    : 'Google 雲端硬碟'
                }！`
              : `已完成「${meeting.title}」手寫簽名與出席簽到！`,
      );
    } catch (err: any) {
      setDbError(err?.message || '簽到失敗，請再試一次。');
    } finally {
      setSubmittingMeetingId(null);
    }
  };

  const handleAdminAddLeaveRecord = async (meeting: MeetingSession) => {
    if (!isTeacherAdmin) return;
    if (!adminLeaveName.trim()) {
      setDbError('請輸入請假教師姓名。');
      return;
    }
    setDbError(null);
    setStatusBanner(null);
    setIsSubmittingAdminLeave(true);
    try {
      await submitAdminTeacherLeaveRecord(
        {
          meetingId: meeting.id,
          meetingTitle: meeting.title,
          teacherName: adminLeaveName.trim(),
          teacherEmail: adminLeaveEmail.trim(),
          attendanceStatus: adminLeaveStatus,
          roleOrNote: adminLeaveRoleNote.trim(),
          leaveNote: adminLeaveNote.trim(),
        },
        meetingScope,
      );
      setStatusBanner(
        `已為「${adminLeaveName.trim()}」登記 ${adminLeaveStatus} 紀錄。`,
      );
      setAdminLeaveName('');
      setAdminLeaveEmail('');
      setAdminLeaveRoleNote('');
      setAdminLeaveNote('');
      setAdminLeaveFormMeetingId(null);
    } catch (err: any) {
      setDbError(err?.message || '代為登記請假失敗，請稍後再試。');
    } finally {
      setIsSubmittingAdminLeave(false);
    }
  };

  const handleAdminAddProxyAttendanceRecord = async (
    meeting: MeetingSession,
  ) => {
    if (!isTeacherAdmin) return;
    if (!adminProxyName.trim()) {
      setDbError('請輸入現場與會教師姓名。');
      return;
    }
    if (!adminProxySigDataUrl || !isValidSignatureDataUrl(adminProxySigDataUrl)) {
      setDbError('請先請教師在平板簽名區內親自手寫簽名後再送出。');
      return;
    }
    setDbError(null);
    setStatusBanner(null);
    setIsSubmittingAdminProxy(true);
    try {
      const rand = Math.random().toString(36).slice(2, 8);
      const presetCheckinId = `${meeting.id.trim().slice(0, 90)}_proxy_${Date.now()}_${rand}`;
      let finalSigUrl = adminProxySigDataUrl;
      let sigStorageType: 'firestore' | 'drive' | 'sheet' = 'firestore';
      let sigDriveFileId = '';
      let sigSheetId = '';
      let sigSheetTab = '';
      let archivedExternally = false;

      if (canDirectArchiveToWorkspace && workspaceAccessToken) {
        try {
          const archived = await archiveSingleSignatureToWorkspace({
            audience: 'teacher',
            checkinId: presetCheckinId,
            meetingId: meeting.id,
            meetingTitle: meeting.title,
            signerName: adminProxyName.trim(),
            signerMeta: adminProxyEmail.trim() || adminProxyRoleNote.trim(),
            attendanceStatus: '出席',
            checkedInAtMs: Date.now(),
            signatureDataUrl: adminProxySigDataUrl,
            storageConfig: effectiveStorageConfig,
            accessToken: workspaceAccessToken,
          });
          finalSigUrl = archived.signatureDataUrl;
          sigStorageType = archived.signatureStorageType;
          sigDriveFileId = archived.signatureDriveFileId || '';
          sigSheetId = archived.signatureSheetId || '';
          sigSheetTab = archived.signatureSheetTab || '';
          archivedExternally = true;
        } catch (archiveErr) {
          console.warn(
            'Proxy direct signature archive failed; falling back to Firestore staging:',
            archiveErr,
          );
        }
      }

      await submitAdminProxyTeacherAttendance(
        {
          meetingId: meeting.id,
          meetingTitle: meeting.title,
          teacherName: adminProxyName.trim(),
          teacherEmail: adminProxyEmail.trim(),
          roleOrNote: adminProxyRoleNote.trim(),
          attendanceNote: adminProxyNote.trim(),
          signatureDataUrl: finalSigUrl,
          signatureStorageType: sigStorageType,
          signatureDriveFileId: sigDriveFileId,
          signatureSheetId: sigSheetId,
          signatureSheetTab: sigSheetTab,
          presetCheckinId,
        },
        meetingScope,
      );
      const completedName = adminProxyName.trim();
      const hasPresetRoster = (meetingRostersById[meeting.id] || []).length > 0;
      const successMsg = archivedExternally
        ? `已完成「${completedName}」現場簽到並轉存至 ${
            sigStorageType === 'sheet'
              ? `Google Sheet 分頁「${sigSheetTab}」`
              : 'Google 雲端硬碟'
          }！`
        : `已完成「${completedName}」現場簽到（含親筆簽名）！`;
      setStatusBanner(successMsg);
      setAdminProxyName('');
      setAdminProxyEmail('');
      setAdminProxyRoleNote('');
      setAdminProxyNote('');
      setAdminProxySigDataUrl(null);
      setAdminProxyPadNonce((n) => n + 1);
      if (hasPresetRoster) {
        // Keep the shared tablet signing panel open so the next teacher can tap their name immediately
        setProxyLastSuccessBanner(
          `${successMsg} 下一位教師可直接點選上方姓名簽名。`,
        );
        setProxyManualModeByMeeting((prev) => ({...prev, [meeting.id]: false}));
      } else {
        setProxyLastSuccessBanner(null);
        setAdminProxyFormMeetingId(null);
      }
    } catch (err: any) {
      setDbError(err?.message || '現場協助簽到失敗，請稍後再試。');
    } finally {
      setIsSubmittingAdminProxy(false);
    }
  };

  const handleDeleteTeacherCheckin = async (rec: MeetingCheckin) => {
    if (!isTeacherAdmin) return;
    setDbError(null);
    try {
      await cancelMeetingCheckin(rec.id, meetingScope);
      setConfirmDeleteTeacherCheckinId(null);
      setStatusBanner(`已移除「${rec.userName}」的簽到 / 請假紀錄。`);
    } catch (err: any) {
      setDbError(err?.message || '移除教師簽到紀錄失敗。');
    }
  };

  const handleParentCheckinSubmit = async (meeting: MeetingSession) => {
    const parentVal = (parentNameByMeeting[meeting.id] || '').trim();
    const rawRelationVal = (parentRelationByMeeting[meeting.id] || '').trim();
    const relationVal = rawRelationVal === parentVal ? '' : rawRelationVal;
    const sigUrl = parentSigByMeeting[meeting.id] || '';
    const isManualStudentMode = Boolean(
      parentManualStudentModeByMeeting[meeting.id],
    );
    const hasStudentRoster = Boolean(
      meeting.studentRoster && meeting.studentRoster.length > 0,
    );

    let studentVal = (parentStudentByMeeting[meeting.id] || '').trim();
    if (hasStudentRoster && !isManualStudentMode) {
      if (!studentVal) {
        setDbError('請先於上方「1. 點選學生姓名」選擇您的孩子。');
        document
          .getElementById(`parent-step1-${meeting.id}`)
          ?.scrollIntoView({behavior: 'smooth', block: 'center'});
        return;
      }
    } else if (!isManualStudentMode) {
      const detectedClass = detectClassFromMeetingText(
        meeting.title,
        meeting.location,
        siteTitle,
      );
      const effectiveGrade =
        parentGradeByMeeting[meeting.id] !== undefined
          ? parentGradeByMeeting[meeting.id]
          : detectedClass?.grade ?? null;
      const effectiveClass =
        parentClassByMeeting[meeting.id] !== undefined
          ? parentClassByMeeting[meeting.id]
          : detectedClass?.classNum ?? null;
      const effectiveSeat = parentSeatByMeeting[meeting.id] ?? null;
      const extraName = (parentExtraStudentByMeeting[meeting.id] || '').trim();

      if (effectiveGrade === null || effectiveClass === null) {
        setDbError('請先點選學生的年級與班級。');
        document
          .getElementById(`parent-step1-${meeting.id}`)
          ?.scrollIntoView({behavior: 'smooth', block: 'center'});
        return;
      }
      if (effectiveSeat === null && !extraName) {
        setDbError('請點選學生座號（或補充學生姓名）。');
        document
          .getElementById(`parent-step1-${meeting.id}`)
          ?.scrollIntoView({behavior: 'smooth', block: 'center'});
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
      document
        .getElementById(`parent-step1-${meeting.id}`)
        ?.scrollIntoView({behavior: 'smooth', block: 'center'});
      return;
    }
    if (!parentVal) {
      setDbError('請點選或輸入出席家長稱謂（如：爸爸、媽媽）。');
      document
        .getElementById(`parent-step2-${meeting.id}`)
        ?.scrollIntoView({behavior: 'smooth', block: 'center'});
      return;
    }
    if (!isValidSignatureDataUrl(sigUrl)) {
      setDbError('請先在「親自手寫簽名區」親筆簽名後，再送出簽到。');
      return;
    }

    setDbError(null);
    setStatusBanner(null);
    setSubmittingParentMeetingId(meeting.id);
    try {
      const rand = Math.random().toString(36).slice(2, 10);
      const presetCheckinId = `pchk_${Date.now()}_${rand}`;
      let finalSigUrl = sigUrl;
      let sigStorageType: 'firestore' | 'drive' | 'sheet' = 'firestore';
      let sigDriveFileId = '';
      let sigSheetId = '';
      let sigSheetTab = '';
      let archivedExternally = false;

      if (canDirectArchiveToWorkspace && workspaceAccessToken) {
        try {
          const archived = await archiveSingleSignatureToWorkspace({
            audience: 'parent',
            checkinId: presetCheckinId,
            meetingId: meeting.id,
            meetingTitle: meeting.title,
            signerName: `${studentVal}｜${parentVal}`,
            signerMeta: relationVal,
            attendanceStatus: '出席',
            checkedInAtMs: Date.now(),
            signatureDataUrl: sigUrl,
            storageConfig: effectiveStorageConfig,
            accessToken: workspaceAccessToken,
          });
          finalSigUrl = archived.signatureDataUrl;
          sigStorageType = archived.signatureStorageType;
          sigDriveFileId = archived.signatureDriveFileId || '';
          sigSheetId = archived.signatureSheetId || '';
          sigSheetTab = archived.signatureSheetTab || '';
          archivedExternally = true;
        } catch (archiveErr) {
          console.warn(
            'Parent direct signature archive failed; falling back to Firestore staging:',
            archiveErr,
          );
        }
      }

      const res = await submitParentCheckin(
        {
          meetingId: meeting.id,
          meetingTitle: meeting.title,
          studentClassAndSeat: studentVal,
          parentName: parentVal,
          relationshipOrNote: relationVal,
          signatureDataUrl: finalSigUrl,
          signatureStorageType: sigStorageType,
          signatureDriveFileId: sigDriveFileId,
          signatureSheetId: sigSheetId,
          signatureSheetTab: sigSheetTab,
          presetCheckinId,
        },
        meetingScope,
      );

      setParentStudentByMeeting((prev) => ({...prev, [meeting.id]: ''}));
      setParentGradeByMeeting((prev) => {
        const next = {...prev};
        delete next[meeting.id];
        return next;
      });
      setParentClassByMeeting((prev) => {
        const next = {...prev};
        delete next[meeting.id];
        return next;
      });
      setParentSeatByMeeting((prev) => ({...prev, [meeting.id]: null}));
      setParentExtraStudentByMeeting((prev) => ({...prev, [meeting.id]: ''}));
      setParentManualStudentModeByMeeting((prev) => ({...prev, [meeting.id]: false}));
      setParentSelectedRosterStudentByMeeting((prev) => ({
        ...prev,
        [meeting.id]: '',
      }));
      setParentRosterSearchByMeeting((prev) => ({...prev, [meeting.id]: ''}));
      setParentShowExtraStudentByMeeting((prev) => ({...prev, [meeting.id]: false}));
      setParentShowNoteInputByMeeting((prev) => ({...prev, [meeting.id]: false}));
      setParentForceClassEditByMeeting((prev) => ({...prev, [meeting.id]: false}));
      setParentNameByMeeting((prev) => ({...prev, [meeting.id]: ''}));
      setParentRelationByMeeting((prev) => ({...prev, [meeting.id]: ''}));
      setParentSigByMeeting((prev) => ({...prev, [meeting.id]: null}));
      setParentPadResetNonce((prev) => ({
        ...prev,
        [meeting.id]: (prev[meeting.id] || 0) + 1,
      }));
      const submittedTs = res.checkedInAtMs;
      setLastParentSubmittedAtByMeeting((prev) => ({
        ...prev,
        [meeting.id]: submittedTs,
      }));
      window.setTimeout(() => {
        setLastParentSubmittedAtByMeeting((prev) => {
          if (prev[meeting.id] !== submittedTs) return prev;
          const next = {...prev};
          delete next[meeting.id];
          return next;
        });
      }, 6000);
      setStatusBanner(
        archivedExternally
          ? `已完成「${meeting.title}」家長簽到並轉存至${
              sigStorageType === 'sheet' ? ' Google Sheet 分頁' : '雲端硬碟'
            }（為保護個資，畫面不保留上一位姓名與簽名）。`
          : `已完成「${meeting.title}」家長簽到！為保護個資，畫面不保留上一位姓名與簽名。`,
      );
    } catch (err: any) {
      setDbError(err?.message || '送出家長簽到失敗，請再試一次。');
    } finally {
      setSubmittingParentMeetingId(null);
    }
  };

  const handleUpdateNote = async (checkin: MeetingCheckin) => {
    const isLeave = isTeacherOnLeaveStatus(editingStatusDraft);
    const hasExistingSig = isValidSignatureDataUrl(checkin.signatureDataUrl);
    const needsSignature = !isLeave && !hasExistingSig;
    const shouldIncludeSig = !isLeave && (showEditSignaturePad || needsSignature);
    const nextSig = isLeave
      ? ''
      : shouldIncludeSig
        ? editingSignatureDraft || undefined
        : undefined;

    if (!isLeave && shouldIncludeSig && !isValidSignatureDataUrl(nextSig)) {
      setDbError('請先在下方畫布完成親自手寫簽名後再儲存。');
      return;
    }

    setDbError(null);
    try {
      let finalNextSig = nextSig;
      let sigStorageType: 'firestore' | 'drive' | 'sheet' | undefined;
      let sigDriveFileId: string | undefined;
      let sigSheetId: string | undefined;
      let sigSheetTab: string | undefined;

      if (
        !isLeave &&
        shouldIncludeSig &&
        nextSig &&
        canDirectArchiveToWorkspace &&
        workspaceAccessToken
      ) {
        try {
          const archived = await archiveSingleSignatureToWorkspace({
            audience: 'teacher',
            checkinId: checkin.id,
            meetingId: checkin.meetingId,
            meetingTitle: checkin.meetingTitle,
            signerName: checkin.userName,
            signerMeta: checkin.userEmail || editingNoteDraft.trim(),
            attendanceStatus: editingStatusDraft,
            checkedInAtMs: checkin.checkedInAtMs,
            signatureDataUrl: nextSig,
            storageConfig: effectiveStorageConfig,
            accessToken: workspaceAccessToken,
          });
          finalNextSig = archived.signatureDataUrl;
          sigStorageType = archived.signatureStorageType;
          sigDriveFileId = archived.signatureDriveFileId;
          sigSheetId = archived.signatureSheetId;
          sigSheetTab = archived.signatureSheetTab;
        } catch (archiveErr) {
          console.warn(
            'Update signature direct archive failed; storing inline in Firestore:',
            archiveErr,
          );
        }
      }

      await updateMyCheckinNote(
        {
          checkinId: checkin.id,
          attendanceStatus: editingStatusDraft,
          leaveNote: editingLeaveNoteDraft.trim(),
          roleOrNote: editingNoteDraft.trim(),
          signatureDataUrl: finalNextSig,
          signatureStorageType: sigStorageType,
          signatureDriveFileId: sigDriveFileId,
          signatureSheetId: sigSheetId,
          signatureSheetTab: sigSheetTab,
        },
        meetingScope,
      );
      saveTeacherIdentity(
        user?.uid,
        customNameInput.trim() || user?.displayName?.trim() || '',
        editingNoteDraft.trim(),
      );
      setEditingCheckinId(null);
      setEditingSignatureDraft(null);
      setShowEditSignaturePad(false);
      setStatusBanner(
        isLeave
          ? `已更新為請假登記（${editingStatusDraft}）與備註。`
          : nextSig
            ? '已更新您的出席狀態、備註與親自手寫簽名。'
            : '已更新您的簽到職務 / 備註。',
      );
    } catch (err: any) {
      setDbError(err?.message || '更新簽到狀態、備註或簽名失敗。');
    }
  };

  const handleCancelCheckin = async (checkin: MeetingCheckin) => {
    setDbError(null);
    try {
      await cancelMeetingCheckin(checkin.id, meetingScope);
      setConfirmCancelId(null);
      setStatusBanner(`已取消「${checkin.meetingTitle}」的簽到紀錄。`);
    } catch (err: any) {
      setDbError(err?.message || '取消簽到失敗。');
    }
  };

  const handleReassignMistakenCheckin = async (
    meeting: MeetingSession,
    checkin: MeetingCheckin,
  ) => {
    if (!isTeacherAdmin) return;
    setDbError(null);
    setStatusBanner(null);
    setReassigningCheckinId(checkin.id);
    try {
      const rosterEntries = (meetingRostersById[meeting.id] || []).map(
        parsePresetTeacherEntry,
      );
      const matchedEntry = rosterEntries.find(
        (entry) =>
          entry.name.trim().toLowerCase() ===
          checkin.userName.trim().toLowerCase(),
      );
      const myEmailLower = (user?.email || '').trim().toLowerCase();
      const safeMatchedEmail =
        matchedEntry?.email &&
        matchedEntry.email.trim().toLowerCase() !== myEmailLower
          ? matchedEntry.email.trim()
          : '';
      await reassignAdminCheckinToProxy(
        {
          record: checkin,
          matchedTeacherEmail: safeMatchedEmail,
        },
        meetingScope,
      );
      setConfirmReassignCheckinId(null);
      setStatusBanner(
        `已將「${checkin.userName}」轉存為獨立教師紀錄，並解除與您帳號的綁定！`,
      );
    } catch (err: any) {
      setDbError(err?.message || '轉存為獨立紀錄失敗，請稍後再試。');
    } finally {
      setReassigningCheckinId(null);
    }
  };

  const openAdminProxyFormForMeeting = (meetingId: string) => {
    setAdminLeaveFormMeetingId(null);
    setProxyLastSuccessBanner(null);
    setProxyRosterSearch('');
    setAdminProxyFormMeetingId(meetingId);
    setAdminProxyName('');
    setAdminProxyEmail('');
    setAdminProxyRoleNote('');
    setAdminProxyNote('');
    setAdminProxySigDataUrl(null);
    setAdminProxyPadNonce((n) => n + 1);
    setProxyManualModeByMeeting((prev) => ({
      ...prev,
      [meetingId]: false,
    }));
  };

  const handleDeleteParentCheckin = async (rec: ParentCheckin) => {
    if (!isTeacherAdmin) return;
    setDbError(null);
    try {
      await deleteParentCheckinForAdmin(rec.id, meetingScope);
      setConfirmDeleteParentCheckinId(null);
      setStatusBanner(
        `已移除「${rec.studentClassAndSeat} · ${rec.parentName}」的家長簽到紀錄。`,
      );
    } catch (err: any) {
      setDbError(err?.message || '移除家長簽到紀錄失敗。');
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isTeacherAdmin) return;
    const startMs = parseDateTimeLocalValue(newCheckinStartLocal);
    const endMs = parseDateTimeLocalValue(newCheckinEndLocal);
    if (startMs !== null && endMs !== null && endMs <= startMs) {
      setDbError('簽名截止時間必須晚於開放開始時間。');
      return;
    }

    const audience = viewTrack === 'parent' ? 'parent' : 'teacher';
    const pendingQuickEntry =
      audience === 'teacher' &&
      (quickRosterName.trim() || quickRosterEmail.trim())
        ? formatPresetTeacherEntry(
            quickRosterName,
            quickRosterEmail,
            quickRosterRole,
          )
        : '';
    const effectivePresetTeachers =
      audience === 'teacher'
        ? normalizePresetTeachersList([
            ...newPresetTeachers,
            ...(pendingQuickEntry ? [pendingQuickEntry] : []),
            ...parseTeacherRosterTextInput(newPresetTeacherInput),
          ])
        : undefined;
    const effectiveStudentRoster =
      audience === 'parent'
        ? normalizeStudentRosterList([
            ...newParentStudents,
            ...parseStudentRosterTextInput(newParentStudentInput, {
              autoNumber: newParentAutoNumber,
            }),
          ])
        : undefined;
    setIsCreatingSession(true);
    setDbError(null);
    setStatusBanner(null);
    try {
      const createdId = await createMeetingSession(
        {
          title: newTitle,
          meetingDate: newDate,
          academicYear: deriveAcademicYearFromDateLabel(newDate),
          location: newLocation,
          agendaSummary: newAgenda,
          meetUrl: '',
          linkedPostSlug: audience === 'teacher' ? newLinkedSlug : '',
          audience,
          isOpen: newIsOpen,
          allowLeaveReport: audience === 'teacher',
          announceBeforeDays: audience === 'teacher' ? 3 : 0,
          checkinStartAtMs: startMs,
          checkinEndAtMs: endMs,
          presetTeachers: effectivePresetTeachers,
          studentRoster: effectiveStudentRoster,
        },
        meetingScope,
      );
      setNewTitle('');
      setNewAgenda('');
      setNewLinkedSlug('');
      setNewCheckinStartLocal('');
      setNewCheckinEndLocal('');
      setNewIsOpen(true);
      setShowCreateCustomWindow(false);
      setShowCreateCustomRoster(false);
      setShowNewParentStudentRoster(false);
      setNewParentStudents([]);
      setNewParentStudentInput('');
      setNewParentAutoNumber(true);
      setNewPresetTeachers(['全體西門教師｜*@hmes.tp.edu.tw']);
      setNewPresetTeacherInput('');
      setQuickRosterName('');
      setQuickRosterEmail('');
      setQuickRosterRole('');
      setSessionFilter('all');
      setActiveTab('sessions');
      setExpandedQrMeetingId(createdId);
      if (audience === 'parent') {
        const studentCount = effectiveStudentRoster?.length || 0;
        setStatusBanner(
          studentCount > 0
            ? `已建立「學校日／家長免登入」場次（含 ${studentCount} 位班級學生名單，家長可直接點選姓名簽到），並已開啟專屬 QR Code！`
            : '已建立「學校日／家長免登入」場次，並已開啟專屬掃碼 QR Code 與直達網址。',
        );
      } else {
        const rosterCount = effectivePresetTeachers?.length || 0;
        setStatusBanner(
          rosterCount > 0
            ? `已成功建立教師社群會議場次（含 ${rosterCount} 位預設與會教師名單），並已產生專屬掃碼 QR Code 與直達網址！`
            : '已成功建立教師社群會議場次，並已產生專屬掃碼 QR Code 與直達網址！',
        );
      }
    } catch (err: any) {
      setDbError(err?.message || '建立場次失敗。');
    } finally {
      setIsCreatingSession(false);
    }
  };

  const handleLoadDefaultRosterTemplate = async (
    applyFn: (loaded: string[]) => void,
  ) => {
    if (!isTeacherAdmin) return;
    setDbError(null);
    setIsLoadingDefaultPreset(true);
    try {
      const loaded =
        defaultRosterPreset.length > 0
          ? defaultRosterPreset
          : await getDefaultTeacherRosterPreset(meetingScope);
      setDefaultRosterPreset(loaded);
      if (loaded.length === 0) {
        setStatusBanner(
          '尚未儲存「常用教師名單範本」。請先輸入教師名單後點擊「存為常用名單」，日後即可一鍵帶入。',
        );
      } else {
        applyFn(loaded);
        setStatusBanner(`已從常用名單範本載入 ${loaded.length} 位教師。`);
      }
    } catch (err: any) {
      setDbError(err?.message || '載入常用教師名單範本失敗。');
    } finally {
      setIsLoadingDefaultPreset(false);
    }
  };

  const handleSaveAsDefaultRosterTemplate = async (teachers: string[]) => {
    if (!isTeacherAdmin) return;
    const clean = normalizePresetTeachersList(teachers);
    if (clean.length === 0) {
      setDbError('請先加入至少一位教師姓名，再儲存為常用名單範本。');
      return;
    }
    setDbError(null);
    setIsSavingDefaultPreset(true);
    try {
      const saved = await saveDefaultTeacherRosterPreset(clean, meetingScope);
      setDefaultRosterPreset(saved);
      setStatusBanner(
        `已將目前 ${saved.length} 位教師存為「常用教師名單範本」，下次建立會議可一鍵帶入！`,
      );
    } catch (err: any) {
      setDbError(err?.message || '儲存常用教師名單範本失敗。');
    } finally {
      setIsSavingDefaultPreset(false);
    }
  };

  const handleSaveMeetingRosterEdit = async (meeting: MeetingSession) => {
    if (!isTeacherAdmin) return;
    setDbError(null);
    setIsSavingMeetingRoster(true);
    try {
      const pendingQuickEntry =
        quickRosterName.trim() || quickRosterEmail.trim()
          ? formatPresetTeacherEntry(
              quickRosterName,
              quickRosterEmail,
              quickRosterRole,
            )
          : '';
      const mergedDraft = normalizePresetTeachersList([
        ...editRosterDraft,
        ...(pendingQuickEntry ? [pendingQuickEntry] : []),
        ...parseTeacherRosterTextInput(editRosterInput),
      ]);
      const saved = await saveMeetingRoster(
        meeting.id,
        mergedDraft,
        meetingScope,
      );
      setMeetingRostersById((prev) => ({
        ...prev,
        [meeting.id]: saved,
      }));
      setEditingRosterMeetingId(null);
      setEditRosterInput('');
      setQuickRosterName('');
      setQuickRosterEmail('');
      setQuickRosterRole('');
      setStatusBanner(
        saved.length > 0
          ? `已更新「${meeting.title}」的授權與會教師名單（共 ${saved.length} 項，僅名單內教師登入後可見本會議）。`
          : `已清空「${meeting.title}」的參與教師名單（目前僅管理教師可見）。`,
      );
    } catch (err: any) {
      setDbError(err?.message || '儲存與會教師名單失敗。');
    } finally {
      setIsSavingMeetingRoster(false);
    }
  };

  const handleSaveStudentRosterEdit = async (meeting: MeetingSession) => {
    if (!isTeacherAdmin) return;
    setDbError(null);
    setIsSavingStudentRoster(true);
    try {
      const merged = normalizeStudentRosterList([
        ...editStudentRosterDraft,
        ...parseStudentRosterTextInput(editStudentRosterInput, {
          autoNumber: editStudentAutoNumber,
        }),
      ]);
      await updateMeetingSession(
        meeting.id,
        {studentRoster: merged},
        'parent',
        meetingScope,
      );
      setEditingStudentRosterMeetingId(null);
      setEditStudentRosterInput('');
      setStatusBanner(
        merged.length > 0
          ? `已儲存「${meeting.title}」的班級學生名單（共 ${merged.length} 位，家長開啟簽到頁即可直接點選姓名）。`
          : `已清空「${meeting.title}」的學生名單（改回自由點選年級班級座號）。`,
      );
    } catch (err: any) {
      setDbError(err?.message || '儲存班級學生名單失敗。');
    } finally {
      setIsSavingStudentRoster(false);
    }
  };

  const handleSaveMeetingDetails = async (meeting: MeetingSession) => {
    if (!isTeacherAdmin) return;
    const cleanTitle = editTitle.trim();
    const cleanDate = editMeetingDate.trim();
    const cleanMeetUrl = editMeetUrl.trim();
    if (!cleanTitle) {
      setDbError('請填寫會議／場次名稱。');
      return;
    }
    if (cleanDate.length < 4) {
      setDbError('請填寫有效的會議日期與時間（例如 2026-12-23 13:30）。');
      return;
    }
    if (cleanMeetUrl && !cleanMeetUrl.startsWith('https://')) {
      setDbError('線上會議或資料連結僅接受 https:// 開頭之安全網址。');
      return;
    }
    const startMs = parseDateTimeLocalValue(editStartLocal);
    const endMs = parseDateTimeLocalValue(editEndLocal);
    if (startMs !== null && endMs !== null && endMs <= startMs) {
      setDbError('簽名截止時間必須晚於開放開始時間。');
      return;
    }

    setIsSavingMeetingDetails(true);
    setDbError(null);
    try {
      await updateMeetingSession(
        meeting.id,
        {
          title: cleanTitle,
          meetingDate: cleanDate,
          academicYear: editAcademicYear.trim() || '114 學年度',
          location: editLocation.trim(),
          agendaSummary: editAgendaSummary.trim(),
          meetUrl: cleanMeetUrl,
          linkedPostSlug:
            meeting.audience === 'parent' ? '' : editLinkedPostSlug.trim(),
          isOpen: editIsOpen,
          allowLeaveReport:
            meeting.audience === 'parent' ? false : editAllowLeaveReport,
          announceBeforeDays:
            meeting.audience === 'parent'
              ? 0
              : normalizeAnnounceBeforeDays(editAnnounceBeforeDays),
          checkinStartAtMs: startMs,
          checkinEndAtMs: endMs,
        },
        meeting.audience,
        meetingScope,
      );
      setEditingDetailsMeetingId(null);
      setEditLinkedPostSearch('');
      setShowEditAdvanced(false);
      setStatusBanner(`已儲存「${cleanTitle}」的會議設定。`);
    } catch (err: any) {
      setDbError(err?.message || '更新會議設定失敗。');
    } finally {
      setIsSavingMeetingDetails(false);
    }
  };

  const handleToggleMeetingOpen = async (meeting: MeetingSession) => {
    if (!isTeacherAdmin) return;
    setDbError(null);
    try {
      await updateMeetingSession(
        meeting.id,
        {isOpen: !meeting.isOpen},
        meeting.audience,
        meetingScope,
      );
      setStatusBanner(
        !meeting.isOpen
          ? `已重新開放「${meeting.title}」簽到。`
          : `已截止「${meeting.title}」簽到。`,
      );
    } catch (err: any) {
      setDbError(err?.message || '變更場次簽到狀態失敗。');
    }
  };

  const handleDeleteMeeting = async (meeting: MeetingSession) => {
    if (!isTeacherAdmin) return;
    setDeletingMeetingId(meeting.id);
    setDbError(null);
    try {
      await deleteMeetingSession(meeting.id, meeting.audience, meetingScope);
      setConfirmDeleteMeetingId(null);
      setStatusBanner(
        `已刪除場次「${meeting.title}」並同步清除所有相關簽到與簽名紀錄。`,
      );
    } catch (err: any) {
      setDbError(err?.message || '刪除場次失敗。');
    } finally {
      setDeletingMeetingId(null);
    }
  };

  const handleCopyDirectLink = async (
    audience: 'parent' | 'teacher' | 'teacher-proxy',
    meetingId: string,
  ) => {
    const directUrl = buildDirectCheckinUrl(
      audience,
      meetingId,
      activeSiteSlug,
    );
    const copiedStateKey =
      audience === 'teacher-proxy' ? `${meetingId}:proxy` : meetingId;
    try {
      await navigator.clipboard.writeText(directUrl);
      setCopiedLinkMeetingId(copiedStateKey);
      setStatusBanner(
        audience === 'parent'
          ? '已複製「家長免登入簽到直達網址」，可直接貼到班級通知或 LINE 群組！'
          : audience === 'teacher-proxy'
            ? '已複製「教師現場代簽獨立頁網址」，可在報到處平板或電腦開啟並登入管理員帳號現場代簽！'
            : '已複製「教師會議簽到直達網址」，可貼給與會教師或搭配 QR Code 投影！',
      );
      window.setTimeout(() => {
        setCopiedLinkMeetingId((curr) =>
          curr === copiedStateKey ? null : curr,
        );
      }, 2500);
    } catch {
      setStatusBanner(`簽到直達網址：${directUrl}`);
    }
  };

  const handleDownloadQrPng = (meeting: MeetingSession) => {
    const cacheKey = `${activeSiteSlug || 'root'}:${meeting.audience}:${meeting.id}`;
    const dataUrl = qrDataUrlByMeeting[cacheKey];
    if (!dataUrl) return;
    const safeFile = meeting.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
    const prefix =
      meeting.audience === 'parent' ? '家長簽到QRCode' : '教師會議簽到QRCode';
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${prefix}_${safeFile}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleExportCsv = (
    meeting: MeetingSession,
    teacherCheckins: MeetingCheckin[],
    parentCheckins: ParentCheckin[],
  ) => {
    const csv = buildMeetingCheckinsCsv(meeting, teacherCheckins, parentCheckins);
    const count =
      meeting.audience === 'parent'
        ? parentCheckins.length
        : teacherCheckins.length;
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const safeFile = meeting.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 40);
    const prefix =
      meeting.audience === 'parent' ? '學校日家長簽到名冊' : '會議簽到名冊';
    triggerSafeBlobDownload(blob, `${prefix}_${safeFile}.csv`);
    setStatusBanner(`已匯出「${meeting.title}」簽到名冊 CSV (${count} 筆)。`);
  };

  const handleOpenPrintablePreview = (
    meeting: MeetingSession,
    teacherCheckins: MeetingCheckin[],
    parentCheckins: ParentCheckin[],
  ) => {
    if (readyPdfDownload?.url) {
      URL.revokeObjectURL(readyPdfDownload.url);
    }
    setReadyPdfDownload(null);
    setPdfNotice(null);
    setPreviewRoster({meeting, teacherCheckins, parentCheckins});
  };

  const handleDownloadRealPdf = async () => {
    if (!previewRoster) return;
    setIsGeneratingPdf(true);
    setPdfNotice(null);
    try {
      const pdfBlob = await generateMeetingAttendancePdfBlob(
        previewRoster.meeting,
        previewRoster.teacherCheckins,
        previewRoster.parentCheckins,
      );
      const safeFile = previewRoster.meeting.title
        .replace(/[\\/:*?"<>|]/g, '_')
        .slice(0, 40);
      const prefix =
        previewRoster.meeting.audience === 'parent'
          ? '家長簽到表_含親筆簽名'
          : '會議簽到表_含親筆簽名';
      const filename = `${prefix}_${safeFile}.pdf`;
      const downloadUrl = URL.createObjectURL(pdfBlob);
      if (readyPdfDownload?.url) {
        URL.revokeObjectURL(readyPdfDownload.url);
      }
      setReadyPdfDownload({url: downloadUrl, filename});

      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = filename;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      const count =
        previewRoster.meeting.audience === 'parent'
          ? previewRoster.parentCheckins.length
          : previewRoster.teacherCheckins.length;
      setPdfNotice(
        `已產生 PDF 檔案（${count} 筆簽名）；若未自動儲存，可點擊右側「手動下載 PDF」。`,
      );
    } catch (err: any) {
      setPdfNotice(
        err?.message ||
          '產生 PDF 失敗，請改用「系統列印 / 另存 PDF」或「下載 HTML」。',
      );
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleNativePrintSheet = () => {
    if (!previewRoster) return;
    document.body.classList.add('printing-attendance-sheet');
    const cleanup = () => {
      document.body.classList.remove('printing-attendance-sheet');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    try {
      window.print();
      setPdfNotice(
        '已送出系統列印請求；若預覽視窗受瀏覽器限制未彈出，請點左側「直接下載 PDF 檔」。',
      );
    } catch {
      cleanup();
      setPdfNotice(
        '此瀏覽環境不支援直接呼叫系統列印，請點左側「直接下載 PDF 檔」。',
      );
    }
    window.setTimeout(cleanup, 3000);
  };

  const handleDownloadOfflineHtml = async () => {
    if (!previewRoster) return;
    setPdfNotice('正在解析簽名圖檔並產生離線 HTML...');
    const sheetRefs = [
      ...previewRoster.teacherCheckins.map((c) => c.signatureDataUrl),
      ...previewRoster.parentCheckins.map((p) => p.signatureDataUrl),
    ].filter((s) => Boolean(s && s.startsWith('sheet://')));
    const resolvedSignatures =
      sheetRefs.length > 0
        ? await resolveSheetSignaturesMap(sheetRefs, getAccessToken())
        : undefined;
    const html = buildPrintableMeetingSheetHtml(
      previewRoster.meeting,
      previewRoster.teacherCheckins,
      previewRoster.parentCheckins,
      resolvedSignatures,
    );
    const blob = new Blob([html], {type: 'text/html;charset=utf-8;'});
    const safeFile = previewRoster.meeting.title
      .replace(/[\\/:*?"<>|]/g, '_')
      .slice(0, 40);
    triggerSafeBlobDownload(blob, `簽到表_含親筆簽名_${safeFile}.html`);
    setPdfNotice('已送出離線可列印 HTML 檔案下載。');
  };

  const handleSaveSignatureStorageSettings = async () => {
    if (!isTeacherAdmin || !onSaveSignatureStorageConfig) return;
    if (
      effectiveStorageConfig.target === 'sheet' &&
      !effectiveStorageConfig.sheetId
    ) {
      setDbError('選擇「Google Sheet 分頁」時，請先填入目標試算表網址或 ID。');
      return;
    }
    setIsSavingSigStorageCfg(true);
    setDbError(null);
    setStatusBanner(null);
    try {
      const res = await onSaveSignatureStorageConfig(effectiveStorageConfig);
      if (res.success) {
        setStatusBanner(res.message);
      } else {
        setDbError(res.message);
      }
    } catch (err: any) {
      setDbError(err?.message || '儲存簽名儲存設定失敗。');
    } finally {
      setIsSavingSigStorageCfg(false);
    }
  };

  const handleRequestBatchArchive = (
    scopeLabel: string,
    teacherRows: MeetingCheckin[],
    parentRows: ParentCheckin[],
  ) => {
    if (!isTeacherAdmin) return;
    setDbError(null);
    const items = toBatchArchiveItems(teacherRows, parentRows);
    if (items.length === 0) {
      setStatusBanner('目前沒有暫存於 Firestore 的待轉存 Base64 簽名圖檔。');
      return;
    }
    if (
      effectiveStorageConfig.target === 'sheet' &&
      !effectiveStorageConfig.sheetId
    ) {
      setShowSignatureStoragePanel(true);
      setDbError('請先於上方「簽名圖檔外部儲存設定」指定目標 Google Sheet 試算表 ID。');
      return;
    }
    if (!workspaceAccessToken) {
      setShowSignatureStoragePanel(true);
      setDbError('尚未取得 Google Workspace 寫入憑證，請點擊「重新登入 Google Workspace 授權」後再執行轉存。');
      return;
    }
    const estimatedBytes = items.reduce(
      (sum, item) => sum + estimateSignatureSizeBytes(item.signatureDataUrl),
      0,
    );
    setConfirmBatchArchiveState({
      scopeLabel,
      items,
      estimatedBytes,
    });
  };

  const handleExecuteBatchArchive = async () => {
    if (!confirmBatchArchiveState) return;
    const token = getAccessToken();
    if (!token) {
      setDbError('Google Workspace 授權憑證已過期，請重新登入教師帳號授權後再試。');
      setConfirmBatchArchiveState(null);
      return;
    }

    setIsBatchArchiving(true);
    setBatchArchiveProgress({
      processed: 0,
      total: confirmBatchArchiveState.items.length,
    });
    setDbError(null);
    setStatusBanner(null);

    try {
      const result = await batchArchiveSignaturesToWorkspace({
        items: confirmBatchArchiveState.items,
        target: effectiveStorageConfig.target,
        spreadsheetId: effectiveStorageConfig.sheetId,
        sheetTabName: effectiveStorageConfig.sheetTabName,
        driveFolderName: effectiveStorageConfig.driveFolderName,
        accessToken: token,
        scope: meetingScope,
        onProgress: (processed, total) => {
          setBatchArchiveProgress({processed, total});
        },
      });
      const savedKb = Math.max(1, Math.round(result.savedBytes / 1024));
      const destLabel =
        effectiveStorageConfig.target === 'sheet'
          ? `Google Sheet 分頁「${effectiveStorageConfig.sheetTabName}」`
          : `個人 Google 雲端硬碟（PesMath_Journal_Assets/${effectiveStorageConfig.driveFolderName}）`;

      if (result.archivedCount > 0) {
        setStatusBanner(
          `已完成「${confirmBatchArchiveState.scopeLabel}」共 ${result.archivedCount} 筆簽名轉存至${destLabel}，已從 Firestore 清除原始圖檔（釋放約 ${savedKb} KB 資料庫空間）。`,
        );
      }
      if (result.failedCount > 0) {
        setDbError(
          `共有 ${result.failedCount} 筆簽名轉存失敗（${result.errors.slice(0, 2).join('；')}），其餘仍保留於 Firestore。`,
        );
      }
      setConfirmBatchArchiveState(null);
    } catch (err: any) {
      setDbError(err?.message || '批次轉存簽名圖檔失敗，請稍後再試。');
    } finally {
      setIsBatchArchiving(false);
      setBatchArchiveProgress(null);
    }
  };

  const formatDateTime = (ms: number) =>
    new Date(ms).toLocaleString('zh-TW', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

  const renderParentCheckinForm = (
    meeting: MeetingSession,
    allowInlineClose = true,
  ) => {
    const windowState = getMeetingCheckinWindowState(meeting, nowMs);
    const isCurrentlySignable = windowState.status === 'open';
    const lastSubmittedAt = lastParentSubmittedAtByMeeting[meeting.id];
    const isExpanded =
      expandedParentMeetingId === meeting.id ||
      !allowInlineClose ||
      orderedParentMeetings.length === 1;
    const currentSig = parentSigByMeeting[meeting.id] || null;
    const isSigReady = isValidSignatureDataUrl(currentSig);
    const studentVal = parentStudentByMeeting[meeting.id] || '';
    const parentVal = parentNameByMeeting[meeting.id] || '';
    const relationVal = parentRelationByMeeting[meeting.id] || '';

    return (
      <article
        key={meeting.id}
        className={`bg-white border rounded-2xl p-4 sm:p-5 space-y-4 transition-all ${
          initialMeetingId === meeting.id
            ? 'border-emerald-700 ring-2 ring-emerald-700/15 shadow-sm'
            : 'border-stone-200'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2 py-0.5 rounded-md font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                學校日 / 家長免登入
              </span>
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
            </div>

            <h3 className="font-editorial text-lg sm:text-xl font-bold text-stone-950 break-words">
              {meeting.title}
            </h3>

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
                      : '結束前皆可'}
                  </span>
                </span>
              )}
            </div>
          </div>

          {allowInlineClose && orderedParentMeetings.length > 1 && (
            <button
              type="button"
              onClick={() =>
                setExpandedParentMeetingId(isExpanded ? null : meeting.id)
              }
              className="px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 shrink-0 self-start"
            >
              {isExpanded ? '收合簽到表' : '點此填寫簽到'}
            </button>
          )}
        </div>

        {meeting.agendaSummary && (
          <p className="text-xs sm:text-sm text-stone-700 leading-relaxed whitespace-pre-line bg-[#FBF9F5] border border-stone-200/80 rounded-xl p-3.5">
            {meeting.agendaSummary}
          </p>
        )}

        {/* Privacy-safe completion notice (zero PII or signature retained on screen) */}
        {lastSubmittedAt && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-950">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                已完成報到並傳送給導師（為保護個資，畫面不保留學生與家長簽名紀錄）。
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                setLastParentSubmittedAtByMeeting((prev) => {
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

        {/* Login-free tap-friendly Parent Form */}
        {isExpanded &&
          (isCurrentlySignable ? (
            (() => {
              const detectedClass = detectClassFromMeetingText(
                meeting.title,
                meeting.location,
                siteTitle,
              );
              const selectedGrade =
                parentGradeByMeeting[meeting.id] !== undefined
                  ? parentGradeByMeeting[meeting.id]
                  : detectedClass?.grade ?? null;
              const selectedClass =
                parentClassByMeeting[meeting.id] !== undefined
                  ? parentClassByMeeting[meeting.id]
                  : detectedClass?.classNum ?? null;
              const selectedSeat = parentSeatByMeeting[meeting.id] ?? null;
              const extraStudentName =
                parentExtraStudentByMeeting[meeting.id] || '';
              const isManualStudentMode = Boolean(
                parentManualStudentModeByMeeting[meeting.id],
              );
              const studentRoster = meeting.studentRoster || [];
              const hasStudentRoster = studentRoster.length > 0;
              const useRosterPicker = hasStudentRoster && !isManualStudentMode;
              const selectedRosterStudent =
                parentSelectedRosterStudentByMeeting[meeting.id] || '';
              const rosterSearch = (
                parentRosterSearchByMeeting[meeting.id] || ''
              ).trim();
              const filteredRosterStudents = rosterSearch
                ? studentRoster.filter((entry) =>
                    entry.toLowerCase().includes(rosterSearch.toLowerCase()),
                  )
                : studentRoster;

              const showExtendedSeats = Boolean(
                parentShowExtendedSeatsByMeeting[meeting.id],
              );
              const showExtraStudentInput = Boolean(
                parentShowExtraStudentByMeeting[meeting.id],
              );
              const showNoteInput = Boolean(
                parentShowNoteInputByMeeting[meeting.id] || relationVal.trim(),
              );
              const isChangingDetectedClass = Boolean(
                parentForceClassEditByMeeting[meeting.id],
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
                setParentGradeByMeeting((prev) => ({
                  ...prev,
                  [meeting.id]: next.grade,
                }));
                setParentClassByMeeting((prev) => ({
                  ...prev,
                  [meeting.id]: next.classNum,
                }));
                setParentSeatByMeeting((prev) => ({
                  ...prev,
                  [meeting.id]: next.seatNum,
                }));
                setParentExtraStudentByMeeting((prev) => ({
                  ...prev,
                  [meeting.id]: next.extraName,
                }));
                const formatted = formatParentStudentClassSeat(next);
                setParentStudentByMeeting((prev) => ({
                  ...prev,
                  [meeting.id]: formatted,
                }));
              };

              const seatNumbers = showExtendedSeats
                ? PARENT_SEATS_EXTENDED
                : PARENT_SEATS_DEFAULT;

              return (
                <div className="bg-[#FBF9F5] border border-emerald-700/25 rounded-xl p-3.5 sm:p-5 space-y-4">
                  {/* Step 1: 1-tap Student Roster Picker OR Grade / Class / Seat Selector */}
                  <div id={`parent-step1-${meeting.id}`} className="space-y-2.5">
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
                          setParentManualStudentModeByMeeting((prev) => ({
                            ...prev,
                            [meeting.id]: nextManual,
                          }));
                          if (!nextManual && hasStudentRoster) {
                            setParentStudentByMeeting((prev) => ({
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
                        id={`parent-student-${meeting.id}`}
                        type="text"
                        maxLength={80}
                        value={studentVal}
                        onChange={(e) =>
                          setParentStudentByMeeting((prev) => ({
                            ...prev,
                            [meeting.id]: e.target.value,
                          }))
                        }
                        placeholder="例如：403 班 12 號 王小明"
                        className="w-full h-11 px-3.5 text-sm bg-white border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700"
                      />
                    ) : useRosterPicker ? (
                      <div className="space-y-2.5">
                        {(() => {
                          const hasFlagsForThisMeeting =
                            activeParentFlagMeeting?.id === meeting.id;
                          return (
                            <div className="px-3 py-1.5 bg-white border border-emerald-200 rounded-xl text-xs font-medium text-emerald-900 flex flex-wrap items-center justify-between gap-2">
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
                              {hasFlagsForThisMeeting &&
                                parentFlags.checkedRosterCount > 0 && (
                                  <span className="font-mono-tabular font-semibold text-emerald-800 shrink-0">
                                    已簽到 {parentFlags.checkedRosterCount} /{' '}
                                    {studentRoster.length} 位
                                  </span>
                                )}
                            </div>
                          );
                        })()}

                        {studentRoster.length > 10 && (
                          <div className="relative">
                            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="text"
                              value={parentRosterSearchByMeeting[meeting.id] || ''}
                              onChange={(e) =>
                                setParentRosterSearchByMeeting((prev) => ({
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
                          <div className="p-3 text-xs text-stone-500 bg-white border border-stone-200 rounded-xl text-center">
                            找不到符合「{rosterSearch}」的學生，可清除搜尋或點右上角「改用手動輸入」。
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {filteredRosterStudents.map((entry) => {
                              const parsed = parseStudentRosterEntry(entry);
                              const active = selectedRosterStudent === entry;
                              const alreadySigned =
                                activeParentFlagMeeting?.id === meeting.id &&
                                parentFlags.isRosterEntryCheckedIn(entry);
                              return (
                                <button
                                  key={entry}
                                  type="button"
                                  onClick={() => {
                                    setParentSelectedRosterStudentByMeeting(
                                      (prev) => ({
                                        ...prev,
                                        [meeting.id]: entry,
                                      }),
                                    );
                                    setParentStudentByMeeting((prev) => ({
                                      ...prev,
                                      [meeting.id]:
                                        formatStudentRosterCheckinValue(
                                          entry,
                                          detectedClass,
                                        ),
                                    }));
                                  }}
                                  className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-left transition-colors flex items-center justify-between gap-1.5 ${
                                    active
                                      ? 'bg-emerald-800 text-white border-emerald-800 shadow-2xs'
                                      : alreadySigned
                                        ? 'bg-emerald-50/70 text-emerald-950 border-emerald-300 hover:border-emerald-700'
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
                        {!showClassPicker && selectedGrade !== null && selectedClass !== null ? (
                          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-white border border-emerald-200 rounded-xl text-xs">
                            <span className="font-semibold text-emerald-900 font-mono-tabular">
                              已帶入班級：{selectedGrade}
                              {String(selectedClass).padStart(2, '0')} 班（請點選下方座號）
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setParentForceClassEditByMeeting((prev) => ({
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
                                    className={`min-h-[38px] text-xs font-semibold rounded-lg border transition-colors ${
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
                                    className={`min-h-[38px] text-xs font-semibold rounded-lg border transition-colors ${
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
                            <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900">
                              {selectedGrade === null && selectedClass === null
                                ? '請先點選上方「年級」與「班級」，再選座號'
                                : selectedGrade === null
                                  ? '請補點上方「年級」'
                                  : '請補點上方「班別」'}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
                            <span>
                              點選座號
                              {activeParentFlagMeeting?.id === meeting.id &&
                                Object.keys(parentFlags.summary.bySeatHash)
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
                                  setParentShowExtraStudentByMeeting((prev) => ({
                                    ...prev,
                                    [meeting.id]: !showExtraStudentInput,
                                  }))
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
                                    setParentShowExtendedSeatsByMeeting(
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
                                activeParentFlagMeeting?.id === meeting.id &&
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
                                  className={`min-h-[38px] text-xs font-mono-tabular font-semibold rounded-lg border transition-colors ${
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

                    {activeParentFlagMeeting?.id === meeting.id &&
                      parentFlags.isCurrentStudentCheckedIn && (
                        <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>
                            此學生已有簽到紀錄；若另一位家長需補充簽到，仍可直接於下方簽名送出。
                          </span>
                        </div>
                      )}
                  </div>

                  {/* Step 2: 1-tap Parent Role + Optional Custom Name */}
                  <div id={`parent-step2-${meeting.id}`} className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor={`parent-name-${meeting.id}`}
                        className="block text-xs font-semibold text-stone-800"
                      >
                        2. 出席家長稱謂／姓名 *
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setParentShowNoteInputByMeeting((prev) => ({
                            ...prev,
                            [meeting.id]: !showNoteInput,
                          }))
                        }
                        className="text-[11px] font-medium text-stone-600 hover:text-emerald-800 hover:underline"
                      >
                        {showNoteInput ? '收合備註' : '+ 留話給老師（選填）'}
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
                                setParentRelationByMeeting((prev) => ({
                                  ...prev,
                                  [meeting.id]: '',
                                }));
                              }
                            }}
                            className={`min-h-[38px] px-1 text-xs font-semibold rounded-lg border transition-colors ${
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
                      id={`parent-name-${meeting.id}`}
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
                        id={`parent-relation-${meeting.id}`}
                        type="text"
                        maxLength={120}
                        value={relationVal}
                        onChange={(e) =>
                          setParentRelationByMeeting((prev) => ({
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
                  key={`${meeting.id}-${parentPadResetNonce[meeting.id] || 0}`}
                  signerLabel={parentVal.trim() || '家長親筆簽名'}
                  disabled={submittingParentMeetingId === meeting.id}
                  onChange={(dataUrl) =>
                    setParentSigByMeeting((prev) => ({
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
                    if (selectedSeat === null && !extraStudentName.trim()) {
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
                        (selectedSeat === null && !extraStudentName.trim());

                  return (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                      <span className="text-xs text-stone-600">
                        {isReadyToSubmit ? (
                          <span className="text-emerald-800 font-semibold">
                            ✓ 資料與簽名已完成，點擊右側按鈕即可送出。
                          </span>
                        ) : (
                          <span className="inline-flex flex-wrap items-center gap-1.5 text-amber-800 font-medium">
                            <span>尚缺：{missingSteps.join('、')}</span>
                            {isStudentMissing && (
                              <button
                                type="button"
                                onClick={() =>
                                  document
                                    .getElementById(
                                      `parent-step1-${meeting.id}`,
                                    )
                                    ?.scrollIntoView({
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
                          disabled={submittingParentMeetingId === meeting.id}
                          onClick={() => handleParentCheckinSubmit(meeting)}
                          className={`w-full sm:w-auto min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap disabled:opacity-55 ${
                            isReadyToSubmit
                              ? 'bg-emerald-700 hover:bg-emerald-800 shadow-xs'
                              : 'bg-emerald-700/75 hover:bg-emerald-800'
                          }`}
                        >
                          <ClipboardCheck className="w-4 h-4" />
                          <span>
                            {submittingParentMeetingId === meeting.id
                              ? '簽到送出中...'
                              : '確認簽名並送出家長簽到'}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })()}
                </div>
              );
            })()
          ) : (
            <div
              className={`flex items-center gap-2 text-xs px-3.5 py-2.5 rounded-xl border ${
                windowState.status === 'not-started'
                  ? 'bg-amber-50 border-amber-200 text-amber-900 font-medium'
                  : 'bg-stone-50 border-stone-200 text-stone-600'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{windowState.detailText}</span>
            </div>
          ))}
      </article>
    );
  };

  const renderAdminScheduleAndDeleteControls = (
    meeting: MeetingSession,
    extraMenuContent?: React.ReactNode,
  ) => {
    const isEditing = editingDetailsMeetingId === meeting.id;
    const isToolsExpanded = expandedAdminToolsMeetingId === meeting.id;
    const isConfirmingDelete = confirmDeleteMeetingId === meeting.id;
    const closeToolsMenu = () => {
      setExpandedAdminToolsMeetingId(null);
      setConfirmDeleteMeetingId(null);
    };
    return (
      <div className="flex flex-wrap items-center gap-1.5 ml-auto">
        <button
          type="button"
          onClick={() => {
            closeToolsMenu();
            if (isEditing) {
              setEditingDetailsMeetingId(null);
              setEditLinkedPostSearch('');
              setShowEditAdvanced(false);
            } else {
              setEditingRosterMeetingId(null);
              setEditingDetailsMeetingId(meeting.id);
              setEditTitle(meeting.title);
              setEditMeetingDate(meeting.meetingDate);
              setEditAcademicYear(meeting.academicYear);
              setEditLocation(meeting.location);
              setEditMeetUrl(meeting.meetUrl);
              setEditLinkedPostSlug(meeting.linkedPostSlug || '');
              setEditLinkedPostSearch('');
              setEditAgendaSummary(meeting.agendaSummary);
              setEditIsOpen(meeting.isOpen);
              setEditStartLocal(toDateTimeLocalValue(meeting.checkinStartAtMs));
              setEditEndLocal(toDateTimeLocalValue(meeting.checkinEndAtMs));
              setEditAllowLeaveReport(meeting.allowLeaveReport !== false);
              setEditAnnounceBeforeDays(
                normalizeAnnounceBeforeDays(meeting.announceBeforeDays),
              );
              setEditShowCustomWindow(
                Boolean(meeting.checkinStartAtMs || meeting.checkinEndAtMs),
              );
              setShowEditAdvanced(false);
            }
          }}
          className={`px-2.5 py-1.5 text-xs font-medium border rounded-lg inline-flex items-center gap-1 transition-colors ${
            isEditing
              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] font-semibold'
              : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
          }`}
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>{isEditing ? '收合' : '編輯'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            closeToolsMenu();
            void handleToggleMeetingOpen(meeting);
          }}
          className={`px-2.5 py-1.5 text-xs font-semibold border rounded-lg transition-colors ${
            meeting.isOpen
              ? 'text-amber-900 bg-amber-50 border-amber-200 hover:bg-amber-100'
              : 'text-emerald-900 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
          }`}
        >
          {meeting.isOpen ? '關閉簽到' : '重新開放'}
        </button>

        <button
          type="button"
          aria-expanded={isToolsExpanded}
          aria-haspopup="dialog"
          onClick={() => {
            if (isToolsExpanded) {
              closeToolsMenu();
            } else {
              setConfirmDeleteMeetingId(null);
              setExpandedAdminToolsMeetingId(meeting.id);
            }
          }}
          className={`px-2.5 py-1.5 text-xs font-medium border rounded-lg inline-flex items-center gap-1 transition-colors ${
            isToolsExpanded
              ? 'bg-stone-900 text-white border-stone-900'
              : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
          }`}
        >
          <span>更多</span>
          {isToolsExpanded ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>

        {isToolsExpanded &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="fixed inset-0 z-[65] bg-stone-950/45 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-label={`${meeting.title} 更多操作`}
              onClick={closeToolsMenu}
            >
              <div
                className="w-full sm:max-w-sm bg-white border border-stone-200 rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="px-4 py-3 border-b border-stone-100 flex items-center justify-between gap-2 bg-[#FBF9F5]">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-stone-500">
                      場次操作
                    </div>
                    <div className="text-sm font-bold text-stone-950 truncate">
                      {meeting.title}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={closeToolsMenu}
                    className="w-9 h-9 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 inline-flex items-center justify-center shrink-0"
                    aria-label="關閉選單"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="py-1.5 max-h-[70vh] overflow-y-auto divide-y divide-stone-100/80">
                  <div className="py-0.5">{extraMenuContent}</div>

                  <div className="py-1">
                    {isConfirmingDelete ? (
                      <div className="px-4 py-2.5 space-y-2.5 bg-red-50/50">
                        <div className="text-xs font-semibold text-red-700">
                          確定刪除此場次與所有簽名紀錄？
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={deletingMeetingId === meeting.id}
                            onClick={() => {
                              closeToolsMenu();
                              void handleDeleteMeeting(meeting);
                            }}
                            className="flex-1 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg disabled:opacity-50"
                          >
                            確認刪除
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMeetingId(null)}
                            className="flex-1 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-200 hover:bg-stone-100 rounded-lg"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMeetingId(meeting.id)}
                        className="w-full px-4 py-3 text-left text-xs sm:text-sm font-medium text-red-600 hover:bg-red-50 active:bg-red-100 flex items-center gap-2.5 transition-colors"
                      >
                        <Trash2 className="w-4 h-4 shrink-0" />
                        <span>刪除場次</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )}
      </div>
    );
  };

  const renderAdminDetailsEditor = (meeting: MeetingSession) => {
    if (editingDetailsMeetingId !== meeting.id) return null;
    const isParentTrack = meeting.audience === 'parent';
    const hasCustomWindow = Boolean(
      editStartLocal.trim() || editEndLocal.trim(),
    );
    const parsedMeetingStartMs = parseMeetingDateLabelToMs(editMeetingDate);
    const safeAnnounceDays = normalizeAnnounceBeforeDays(
      editAnnounceBeforeDays,
    );

    const scheduleMode: 'paused' | 'unlimited' | 'custom' = !editIsOpen
      ? 'paused'
      : editShowCustomWindow || hasCustomWindow
        ? 'custom'
        : 'unlimited';

    return (
      <div className="bg-[#FBF9F5] border border-[#1E3A8A]/25 rounded-xl p-4 space-y-4 min-w-0 max-w-full overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-stone-200/80 pb-2.5">
          <span className="text-xs font-bold text-[#1E3A8A] inline-flex items-center gap-1.5">
            <Edit3 className="w-3.5 h-3.5 shrink-0" />
            <span>編輯會議設定</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setEditingDetailsMeetingId(null);
              setEditLinkedPostSearch('');
              setShowEditAdvanced(false);
            }}
            className="text-xs text-stone-500 hover:text-stone-800"
          >
            關閉
          </button>
        </div>

        {/* Essential Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
          <div className="sm:col-span-2 min-w-0 space-y-1">
            <label className="block text-xs font-medium text-stone-700">
              {isParentTrack ? '活動名稱 *' : '會議名稱 *'}
            </label>
            <input
              type="text"
              maxLength={160}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="w-full min-w-0 max-w-full h-9 px-3 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <label className="block text-xs font-medium text-stone-700">
              日期與時間 *
            </label>
            <input
              type="text"
              maxLength={40}
              value={editMeetingDate}
              onChange={(e) => setEditMeetingDate(e.target.value)}
              placeholder="2026-12-23 13:30"
              className="w-full min-w-0 max-w-full h-9 px-3 text-sm font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <label className="block text-xs font-medium text-stone-700">
              地點
            </label>
            <input
              type="text"
              maxLength={160}
              value={editLocation}
              onChange={(e) => setEditLocation(e.target.value)}
              className="w-full min-w-0 max-w-full h-9 px-3 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
          </div>
        </div>

        {/* Intuitive 1-Click Check-in Timing Mode */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-stone-700">
              簽到開放狀態
            </span>
            {scheduleMode === 'custom' && (editStartLocal || editEndLocal) && (
              <span className="text-[11px] font-mono-tabular text-[#1E3A8A]">
                {editStartLocal ? editStartLocal.replace('T', ' ') : '立即'} ～{' '}
                {editEndLocal ? editEndLocal.replace('T', ' ') : '手動關閉'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setEditIsOpen(true);
                setEditStartLocal('');
                setEditEndLocal('');
                setEditShowCustomWindow(false);
              }}
              className={`px-2.5 py-2 rounded-lg border font-medium text-center transition-colors ${
                scheduleMode === 'unlimited'
                  ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                  : 'bg-white text-stone-700 border-stone-300 hover:border-[#1E3A8A]'
              }`}
            >
              立即開放（不限時）
            </button>

            <button
              type="button"
              onClick={() => {
                const startMs = parsedMeetingStartMs ?? Date.now();
                const hours = isParentTrack ? 4 : 2;
                setEditIsOpen(true);
                setEditStartLocal(toDateTimeLocalValue(startMs));
                setEditEndLocal(
                  toDateTimeLocalValue(startMs + hours * 60 * 60 * 1000),
                );
                setEditShowCustomWindow(true);
              }}
              className="px-2.5 py-2 rounded-lg border font-medium text-center bg-white text-stone-700 border-stone-300 hover:border-[#1E3A8A] hover:text-[#1E3A8A] transition-colors"
            >
              {isParentTrack ? '活動日起 4 小時' : '依會議開 2 小時'}
            </button>

            <button
              type="button"
              onClick={() => {
                setEditIsOpen(true);
                setEditShowCustomWindow(true);
              }}
              className={`px-2.5 py-2 rounded-lg border font-medium text-center transition-colors ${
                scheduleMode === 'custom'
                  ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                  : 'bg-white text-stone-700 border-stone-300 hover:border-[#1E3A8A]'
              }`}
            >
              自訂簽名時段
            </button>

            <button
              type="button"
              onClick={() => {
                setEditIsOpen(false);
                setEditShowCustomWindow(false);
              }}
              className={`px-2.5 py-2 rounded-lg border font-medium text-center transition-colors ${
                scheduleMode === 'paused'
                  ? 'bg-amber-700 text-white border-amber-700'
                  : 'bg-white text-stone-700 border-stone-300 hover:border-amber-600'
              }`}
            >
              暫停／關閉簽到
            </button>
          </div>

          {scheduleMode === 'custom' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-stone-600">
                  開始時間（留白＝立即）
                </label>
                <input
                  type="datetime-local"
                  value={editStartLocal}
                  onChange={(e) => setEditStartLocal(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-stone-600">
                  截止時間（留白＝不限）
                </label>
                <input
                  type="datetime-local"
                  value={editEndLocal}
                  onChange={(e) => setEditEndLocal(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Collapsible Secondary Options */}
        <div className="border border-stone-200 rounded-lg bg-white overflow-hidden">
          <button
            type="button"
            onClick={() => setShowEditAdvanced((prev) => !prev)}
            className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-xs font-medium text-stone-700 hover:bg-stone-50"
          >
            <span className="truncate">
              更多設定（議程、線上連結
              {!isParentTrack ? '、關聯文章、首頁公告、請假' : '、學年度'}）
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-stone-500 shrink-0">
              <span>
                {!isParentTrack
                  ? `${editAllowLeaveReport ? '開放請假' : '不開放請假'} · ${safeAnnounceDays === 0 ? '不提前公告' : `前 ${safeAnnounceDays} 天公告`}`
                  : editAcademicYear || '114 學年度'}
              </span>
              {showEditAdvanced ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </span>
          </button>

          {showEditAdvanced && (
            <div className="p-3.5 pt-2 border-t border-stone-100 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-stone-600">
                    所屬學年度
                  </label>
                  <input
                    type="text"
                    list={`edit-year-options-${meeting.id}`}
                    maxLength={40}
                    value={editAcademicYear}
                    onChange={(e) => setEditAcademicYear(e.target.value)}
                    className="w-full h-9 px-3 text-xs sm:text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                  <datalist id={`edit-year-options-${meeting.id}`}>
                    {ACADEMIC_YEAR_OPTIONS.map((yr) => (
                      <option key={yr} value={yr} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-stone-600">
                    {isParentTrack ? '活動簡報／說明連結' : '線上會議室連結'}（選填）
                  </label>
                  <input
                    type="url"
                    maxLength={500}
                    value={editMeetUrl}
                    onChange={(e) => setEditMeetUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full h-9 px-3 text-xs sm:text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </div>
              </div>

              {!isParentTrack && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-medium text-stone-600">
                    關聯知識庫文章（選填）
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="relative flex items-center">
                      <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 pointer-events-none" />
                      <input
                        type="text"
                        value={editLinkedPostSearch}
                        onChange={(e) => setEditLinkedPostSearch(e.target.value)}
                        placeholder="搜尋文章..."
                        className="w-full h-9 pl-8 pr-7 text-xs bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                      {editLinkedPostSearch && (
                        <button
                          type="button"
                          onClick={() => setEditLinkedPostSearch('')}
                          className="absolute right-2 text-stone-400 hover:text-stone-700"
                          aria-label="清除搜尋"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <select
                      value={editLinkedPostSlug}
                      onChange={(e) => setEditLinkedPostSlug(e.target.value)}
                      className="sm:col-span-2 w-full h-9 px-3 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                    >
                      <option value="">（不關聯文章）</option>
                      {editPostsForLinking.map((p) => (
                        <option key={p.slug} value={p.slug}>
                          [{p.academicYear}] {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-stone-600">
                  {isParentTrack ? '給家長的歡迎提醒' : '議程摘要／校內備註'}
                </label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={editAgendaSummary}
                  onChange={(e) => setEditAgendaSummary(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>

              {!isParentTrack && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-stone-100">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-medium text-stone-600 mr-1">
                      首頁提前公告：
                    </span>
                    {ANNOUNCE_DAYS_PRESETS.map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setEditAnnounceBeforeDays(d)}
                        className={`px-2 py-1 rounded-md border transition-colors ${
                          safeAnnounceDays === d
                            ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] font-semibold'
                            : 'bg-[#FBF9F5] text-stone-700 border-stone-300 hover:border-[#1E3A8A]'
                        }`}
                      >
                        {d === 0 ? '不提前' : `前 ${d} 天`}
                      </button>
                    ))}
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={editAllowLeaveReport}
                      onChange={(e) => setEditAllowLeaveReport(e.target.checked)}
                      className="rounded border-stone-300 text-[#1E3A8A]"
                    />
                    <span>開放教師請假欄位</span>
                  </label>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingDetailsMeetingId(null);
              setEditLinkedPostSearch('');
              setShowEditAdvanced(false);
            }}
            className="px-3 py-1.5 text-xs font-medium text-stone-600 bg-white border border-stone-300 rounded-lg hover:bg-stone-100"
          >
            取消
          </button>
          <button
            type="button"
            disabled={isSavingMeetingDetails}
            onClick={() => handleSaveMeetingDetails(meeting)}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] disabled:opacity-60"
          >
            {isSavingMeetingDetails ? '儲存中...' : '儲存修改'}
          </button>
        </div>
      </div>
    );
  };

  const renderParentStudentRosterEditorBody = (params: {
    students: string[];
    onChangeStudents: (next: string[]) => void;
    inputText: string;
    onChangeInputText: (next: string) => void;
    autoNumber: boolean;
    onChangeAutoNumber: (next: boolean) => void;
    excludeMeetingId?: string;
  }) => {
    const {
      students,
      onChangeStudents,
      inputText,
      onChangeInputText,
      autoNumber,
      onChangeAutoNumber,
      excludeMeetingId,
    } = params;

    const commitInputTokens = () => {
      const parsed = parseStudentRosterTextInput(inputText, {autoNumber});
      if (parsed.length === 0) return;
      onChangeStudents(normalizeStudentRosterList([...students, ...parsed]));
      onChangeInputText('');
    };

    const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const buffer = await file.arrayBuffer();
        let text = new TextDecoder('utf-8').decode(buffer);
        if (text.includes('\uFFFD')) {
          try {
            text = new TextDecoder('big5').decode(buffer);
          } catch {
            // keep UTF-8 result if big5 decoder is unsupported
          }
        }
        const parsed = parseStudentRosterTextInput(text, {autoNumber});
        if (parsed.length === 0) {
          setDbError(
            '未從檔案讀取到有效的學生姓名（請確認每行包含學生姓名或座號姓名）。',
          );
          return;
        }
        setDbError(null);
        onChangeStudents(normalizeStudentRosterList([...students, ...parsed]));
        setStatusBanner(
          `已從「${file.name}」匯入 ${parsed.length} 位學生至預選名單。`,
        );
      } catch (err: any) {
        setDbError(err?.message || '讀取名單檔案失敗，請改用直接複製貼上。');
      }
    };

    const copyableParentSessions = parentMeetings.filter(
      (m) =>
        m.id !== excludeMeetingId &&
        m.studentRoster &&
        m.studentRoster.length > 0,
    );

    return (
      <div className="space-y-2.5 min-w-0 max-w-full">
        <textarea
          rows={4}
          value={inputText}
          onChange={(e) => onChangeInputText(e.target.value)}
          placeholder={
            '貼上全班學生名單（支援從 Excel／Google 試算表直接複製兩欄貼上，如：\n01\t王小明\n02\t林小華\n或直接一行一個學生姓名，最多 60 位）'
          }
          className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <label className="inline-flex items-center gap-1.5 text-stone-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoNumber}
              onChange={(e) => onChangeAutoNumber(e.target.checked)}
              className="rounded border-stone-300 text-emerald-700 focus:ring-emerald-700"
            />
            <span>未含座號時自動依序編號（01、02…）</span>
          </label>
          <span className="text-[11px] font-mono-tabular text-stone-500">
            已載入 {students.length} / {MAX_STUDENT_ROSTER_SIZE} 位
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            disabled={!inputText.trim()}
            onClick={commitInputTokens}
            className="px-3 py-1.5 font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-45 rounded-lg inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>加入名單</span>
          </button>

          <label className="px-3 py-1.5 font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-emerald-800" />
            <span>匯入 CSV / TXT</span>
            <input
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={handleCsvUpload}
              className="hidden"
            />
          </label>

          {copyableParentSessions.length === 1 ? (
            <button
              type="button"
              onClick={() => {
                const src = copyableParentSessions[0];
                onChangeStudents(
                  normalizeStudentRosterList([
                    ...students,
                    ...(src.studentRoster || []),
                  ]),
                );
                setStatusBanner(
                  `已從「${src.title}」帶入 ${src.studentRoster?.length || 0} 位學生名單。`,
                );
              }}
              className="px-3 py-1.5 font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg inline-flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>複製「{copyableParentSessions[0].title}」名單</span>
            </button>
          ) : (
            copyableParentSessions.length > 1 && (
              <select
                value=""
                onChange={(e) => {
                  const src = copyableParentSessions.find(
                    (m) => m.id === e.target.value,
                  );
                  if (!src) return;
                  onChangeStudents(
                    normalizeStudentRosterList([
                      ...students,
                      ...(src.studentRoster || []),
                    ]),
                  );
                  setStatusBanner(
                    `已從「${src.title}」帶入 ${src.studentRoster?.length || 0} 位學生名單。`,
                  );
                }}
                className="h-8 px-2.5 text-xs bg-white border border-stone-300 rounded-lg text-stone-700"
              >
                <option value="">複製其他場次學生名單...</option>
                {copyableParentSessions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}（{m.studentRoster?.length || 0} 位）
                  </option>
                ))}
              </select>
            )
          )}

          {students.length > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  onChangeStudents(maskStudentRosterNames(students))
                }
                title="保護學生全名隱私，例如：王小明 → 王○明"
                className="px-2.5 py-1.5 font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg"
              >
                姓名遮罩（王○明）
              </button>
              <button
                type="button"
                onClick={() => onChangeStudents([])}
                className="px-2.5 py-1.5 font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg"
              >
                清空名單
              </button>
            </>
          )}
        </div>

        {students.length > 0 && (
          <div className="bg-white border border-stone-200 rounded-lg p-2.5 max-h-48 overflow-y-auto">
            <div className="flex flex-wrap gap-1.5">
              {students.map((entry) => {
                const parsed = parseStudentRosterEntry(entry);
                return (
                  <span
                    key={entry}
                    className="inline-flex items-center gap-1.5 pl-2 pr-1.5 py-1 text-xs bg-[#FBF9F5] border border-stone-200 rounded-md text-stone-800"
                  >
                    {parsed.seatLabel && (
                      <span className="font-mono-tabular text-[11px] font-semibold text-emerald-800">
                        {parsed.seatLabel}
                      </span>
                    )}
                    <span className="font-medium">{parsed.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeStudents(students.filter((s) => s !== entry))
                      }
                      aria-label={`移除 ${entry}`}
                      className="text-stone-400 hover:text-red-700 p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderPresetRosterEditorBody = (params: {
    teachers: string[];
    setTeachers: React.Dispatch<React.SetStateAction<string[]>>;
    inputText: string;
    setInputText: React.Dispatch<React.SetStateAction<string>>;
    title: string;
    subtitle: string;
  }) => {
    const {teachers, setTeachers, inputText, setInputText, title, subtitle} =
      params;

    const commitQuickEntry = () => {
      const formatted = formatPresetTeacherEntry(
        quickRosterName,
        quickRosterEmail,
        quickRosterRole,
      );
      if (!formatted) return;
      setTeachers((prev) => normalizePresetTeachersList([...prev, formatted]));
      setQuickRosterName('');
      setQuickRosterEmail('');
      setQuickRosterRole('');
    };

    const commitInputTokens = () => {
      const parsed = parseTeacherRosterTextInput(inputText);
      if (parsed.length === 0) return;
      setTeachers((prev) => normalizePresetTeachersList([...prev, ...parsed]));
      setInputText('');
      setShowBulkRosterPaste(false);
    };

    const hasAllXimenWildcard = teachers.some(
      (item) => parsePresetTeacherEntry(item).email === '*@hmes.tp.edu.tw',
    );

    return (
      <div className="bg-[#FBF9F5] border border-stone-200 rounded-xl p-3 sm:p-4 space-y-2.5 min-w-0 max-w-full overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1E3A8A]">
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{title}</span>
              <span className="px-1.5 py-0.5 text-[11px] font-mono-tabular bg-[#1E3A8A]/10 text-[#1E3A8A] rounded shrink-0">
                {teachers.length} 項
              </span>
            </div>
            {subtitle && (
              <p className="text-[11px] text-stone-500 mt-0.5">{subtitle}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {!hasAllXimenWildcard && (
              <button
                type="button"
                onClick={() =>
                  setTeachers((prev) =>
                    normalizePresetTeachersList([
                      ...prev,
                      '全體西門教師｜*@hmes.tp.edu.tw',
                    ]),
                  )
                }
                className="px-2.5 py-1 bg-emerald-50 border border-emerald-300 text-emerald-900 font-medium rounded-md hover:bg-emerald-100 whitespace-nowrap"
              >
                + 全體西門教師
              </button>
            )}
            <button
              type="button"
              disabled={isLoadingDefaultPreset}
              onClick={() =>
                handleLoadDefaultRosterTemplate((loaded) =>
                  setTeachers((prev) =>
                    normalizePresetTeachersList([...prev, ...loaded]),
                  ),
                )
              }
              className="px-2.5 py-1 bg-white border border-[#1E3A8A]/30 text-[#1E3A8A] font-medium rounded-md hover:bg-[#1E3A8A]/5 disabled:opacity-50 whitespace-nowrap"
            >
              {isLoadingDefaultPreset ? '載入中...' : '帶入常用名單'}
            </button>
            <button
              type="button"
              disabled={
                isSavingDefaultPreset ||
                (teachers.length === 0 &&
                  !inputText.trim() &&
                  !quickRosterName.trim() &&
                  !quickRosterEmail.trim())
              }
              onClick={() => {
                const pendingQuick =
                  quickRosterName.trim() || quickRosterEmail.trim()
                    ? [
                        formatPresetTeacherEntry(
                          quickRosterName,
                          quickRosterEmail,
                          quickRosterRole,
                        ),
                      ].filter(Boolean)
                    : [];
                const pending = parseTeacherRosterTextInput(inputText);
                const combined = normalizePresetTeachersList([
                  ...teachers,
                  ...pendingQuick,
                  ...pending,
                ]);
                if (pendingQuick.length > 0 || pending.length > 0) {
                  setTeachers(combined);
                  setInputText('');
                  setQuickRosterName('');
                  setQuickRosterEmail('');
                  setQuickRosterRole('');
                }
                void handleSaveAsDefaultRosterTemplate(combined);
              }}
              className="px-2.5 py-1 bg-white border border-stone-300 text-stone-700 font-medium rounded-md hover:border-[#1E3A8A] hover:text-[#1E3A8A] disabled:opacity-45 whitespace-nowrap"
            >
              {isSavingDefaultPreset ? '儲存中...' : '存為常用'}
            </button>
            <button
              type="button"
              onClick={() => setShowBulkRosterPaste((prev) => !prev)}
              className="px-2 py-1 bg-white border border-stone-300 text-stone-600 rounded-md hover:border-[#1E3A8A] hover:text-[#1E3A8A] whitespace-nowrap"
            >
              {showBulkRosterPaste ? '收合批次貼上' : '批次貼上'}
            </button>
            {teachers.length > 0 && (
              <button
                type="button"
                onClick={() => setTeachers([])}
                className="px-2 py-1 bg-white border border-stone-300 text-stone-500 rounded-md hover:text-red-700 hover:border-red-300 whitespace-nowrap"
              >
                清空
              </button>
            )}
          </div>
        </div>

        {/* Single-teacher structured input */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 min-w-0">
          <input
            type="text"
            maxLength={30}
            value={quickRosterName}
            onChange={(e) => setQuickRosterName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitQuickEntry();
              }
            }}
            placeholder="教師姓名"
            className="w-full min-w-0 max-w-full sm:col-span-3 h-9 px-2.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          />
          <input
            type="text"
            maxLength={60}
            value={quickRosterEmail}
            onChange={(e) => setQuickRosterEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitQuickEntry();
              }
            }}
            placeholder="Google 信箱（選填）"
            className="w-full min-w-0 max-w-full sm:col-span-5 h-9 px-2.5 text-xs font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          />
          <input
            type="text"
            maxLength={30}
            value={quickRosterRole}
            onChange={(e) => setQuickRosterRole(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitQuickEntry();
              }
            }}
            placeholder="職務（選填）"
            className="w-full min-w-0 max-w-full sm:col-span-2 h-9 px-2.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          />
          <button
            type="button"
            disabled={!quickRosterName.trim() && !quickRosterEmail.trim()}
            onClick={commitQuickEntry}
            className="w-full sm:w-auto sm:col-span-2 h-9 px-3 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-45 rounded-lg inline-flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>加入</span>
          </button>
        </div>

        {showBulkRosterPaste && (
          <div className="flex flex-col sm:flex-row gap-2 min-w-0 max-w-full">
            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  commitInputTokens();
                }
              }}
              placeholder="貼上多名教師（換行或逗號分隔；例：王小明｜ming@hmes.tp.edu.tw）"
              className="w-full flex-1 min-w-0 max-w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
            <button
              type="button"
              disabled={!inputText.trim()}
              onClick={commitInputTokens}
              className="w-full sm:w-auto px-3.5 py-2 text-xs font-semibold text-[#1E3A8A] bg-white border border-[#1E3A8A]/35 hover:bg-[#1E3A8A]/5 disabled:opacity-45 rounded-lg inline-flex items-center justify-center gap-1 shrink-0 sm:self-stretch whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>匯入</span>
            </button>
          </div>
        )}

        {teachers.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 pt-0.5 min-w-0 max-w-full">
            {teachers.map((entry) => {
              const parsed = parsePresetTeacherEntry(entry);
              const isWildcard = isWildcardPresetTeacherEntry(parsed);
              return (
                <span
                  key={entry}
                  className={`inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 max-w-full pl-2.5 pr-1.5 py-1 text-xs border rounded-lg ${
                    isWildcard
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                      : 'bg-white border-stone-300 text-stone-800'
                  }`}
                >
                  <span className="font-semibold text-stone-950">
                    {parsed.name}
                  </span>
                  {parsed.roleOrNote && !isWildcard && (
                    <span className="text-[11px] text-stone-500">
                      ({parsed.roleOrNote})
                    </span>
                  )}
                  {parsed.email && (
                    <span className="text-[11px] font-mono-tabular text-[#1E3A8A] break-all min-w-0">
                      {parsed.email}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setTeachers((prev) => prev.filter((item) => item !== entry))
                    }
                    className="p-0.5 text-stone-400 hover:text-red-600 rounded shrink-0"
                    aria-label={`移除 ${parsed.name}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              );
            })}
          </div>
        ) : (
          <div className="text-[11px] text-amber-900 bg-amber-50/70 border border-dashed border-amber-300 rounded-lg px-3 py-2">
            名單目前為空（僅管理員可見）。請加入教師或點選「+ 全體西門教師」。
          </div>
        )}
      </div>
    );
  };

  const renderSignatureStorageManager = () => {
    if (!isTeacherAdmin) return null;
    const pendingKb = Math.max(
      signatureStorageStats.pendingBytes > 0 ? 1 : 0,
      Math.round(signatureStorageStats.pendingBytes / 1024),
    );
    const activeTargetLabel =
      effectiveStorageConfig.target === 'sheet'
        ? effectiveStorageConfig.sheetId
          ? `Google Sheet（${effectiveStorageConfig.sheetTabName}）`
          : 'Google Sheet（未設 ID）'
        : 'Google 雲端硬碟';

    return (
      <section className="bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-600 min-w-0">
            <span className="inline-flex items-center gap-1 font-semibold text-[#1E3A8A]">
              {effectiveStorageConfig.target === 'sheet' ? (
                <Sheet className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <HardDrive className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>簽名儲存：{activeTargetLabel}</span>
            </span>
            <span aria-hidden="true" className="text-stone-300">
              ·
            </span>
            <span>
              已轉存{' '}
              <strong className="text-emerald-800 font-mono-tabular">
                {signatureStorageStats.totalArchivedCount}
              </strong>{' '}
              筆
            </span>
            {signatureStorageStats.totalPendingCount > 0 && (
              <>
                <span aria-hidden="true" className="text-stone-300">
                  ·
                </span>
                <span className="text-amber-800 font-medium font-mono-tabular">
                  待轉存 {signatureStorageStats.totalPendingCount} 筆（
                  {pendingKb} KB）
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {signatureStorageStats.totalPendingCount > 0 && (
              <button
                type="button"
                disabled={isBatchArchiving}
                onClick={() =>
                  handleRequestBatchArchive(
                    '全部待轉存紀錄',
                    signatureStorageStats.pendingTeacher,
                    signatureStorageStats.pendingParent,
                  )
                }
                className="px-2.5 py-1 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg inline-flex items-center gap-1"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>轉存 ({signatureStorageStats.totalPendingCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSignatureStoragePanel((prev) => !prev)}
              className={`px-2.5 py-1 text-xs font-medium border rounded-lg inline-flex items-center gap-1 transition-colors ${
                showSignatureStoragePanel
                  ? 'bg-stone-100 text-stone-900 border-stone-300'
                  : 'bg-[#F7F4EE] text-stone-700 border-stone-200 hover:bg-stone-200/70'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5 text-[#1E3A8A]" />
              <span>{showSignatureStoragePanel ? '收合' : '設定'}</span>
            </button>
          </div>
        </div>

        {confirmBatchArchiveState && (
          <div className="bg-amber-50/90 border border-amber-300 rounded-xl p-3.5 space-y-2.5 text-xs">
            <div className="font-bold text-amber-950">
              確認轉存簽名圖檔至外部空間並清理 Firestore 容量？
            </div>
            <p className="text-amber-900 leading-relaxed">
              即將把「{confirmBatchArchiveState.scopeLabel}」共{' '}
              <strong>{confirmBatchArchiveState.items.length} 筆</strong>
              手寫簽名（約{' '}
              {Math.max(
                1,
                Math.round(confirmBatchArchiveState.estimatedBytes / 1024),
              )}{' '}
              KB）寫入「{activeTargetLabel}」，並自動清除 Firestore 內的原始 Base64
              字串（僅保留輕量索引），不影響簽名預覽與 PDF / HTML 匯出。
            </p>
            {isBatchArchiving && batchArchiveProgress && (
              <div className="text-[#1E3A8A] font-semibold font-mono-tabular">
                正在轉存簽名圖檔中...（{batchArchiveProgress.processed} /{' '}
                {batchArchiveProgress.total} 筆）
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={isBatchArchiving}
                onClick={() => setConfirmBatchArchiveState(null)}
                className="px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 rounded-lg hover:bg-stone-50"
              >
                取消
              </button>
              <button
                type="button"
                disabled={isBatchArchiving}
                onClick={handleExecuteBatchArchive}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>
                  {isBatchArchiving ? '轉存處理中...' : '確認立即轉存並清理空間'}
                </span>
              </button>
            </div>
          </div>
        )}

        {showSignatureStoragePanel && (
          <div className="bg-[#FBF9F5] border border-stone-200 rounded-xl p-3.5 sm:p-4 space-y-3.5 text-xs">
            <div className="space-y-1">
              <div className="font-bold text-stone-900">
                選擇簽名圖檔外部儲存目標（不再長期佔用 Firestore 文件空間）
              </div>
              <p className="text-[11px] text-stone-600 leading-relaxed">
                免登入家長或一般校內教師簽到時，簽名會先輕量暫存於 Firestore；管理教師可設定儲存位置並一鍵轉存，或於授權狀態下即時直接轉存。
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSigStorageTarget('drive')}
                className={`p-3 rounded-xl border-2 text-left transition-all space-y-1 ${
                  sigStorageTarget === 'drive'
                    ? 'border-[#1E3A8A] bg-white shadow-xs'
                    : 'border-stone-200 bg-white/60 hover:border-stone-300'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-stone-900">
                  <HardDrive className="w-4 h-4 text-[#1E3A8A]" />
                  <span>個人 Google 雲端硬碟</span>
                </div>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  自動存放於教師雲端硬碟{' '}
                  <span className="font-mono-tabular">
                    PesMath_Journal_Assets/{sigDriveFolderInput || 'MeetingSignatures'}
                  </span>{' '}
                  依場次建置子資料夾保存原圖。
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSigStorageTarget('sheet')}
                className={`p-3 rounded-xl border-2 text-left transition-all space-y-1 ${
                  sigStorageTarget === 'sheet'
                    ? 'border-[#1E3A8A] bg-white shadow-xs'
                    : 'border-stone-200 bg-white/60 hover:border-stone-300'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-stone-900">
                  <Sheet className="w-4 h-4 text-emerald-700" />
                  <span>指定 Google Sheet 分頁</span>
                </div>
                <p className="text-[11px] text-stone-600 leading-relaxed">
                  將簽名圖檔自動壓縮優化後寫入指定試算表分頁，僅保留輕量{' '}
                  <span className="font-mono-tabular">sheet://</span> 索引於資料庫。
                </p>
              </button>
            </div>

            {sigStorageTarget === 'drive' ? (
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-stone-700">
                  雲端硬碟資料夾名稱（位於 PesMath_Journal_Assets 下）
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={sigDriveFolderInput}
                  onChange={(e) => setSigDriveFolderInput(e.target.value)}
                  placeholder={DEFAULT_SIGNATURE_DRIVE_FOLDER}
                  className="w-full h-9 px-3 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[11px] font-semibold text-stone-700">
                      目標 Google Sheet 網址或試算表 ID *
                    </label>
                    {defaultSpreadsheetId && (
                      <button
                        type="button"
                        onClick={() => setSigSheetIdInput(defaultSpreadsheetId)}
                        className="text-[11px] font-semibold text-[#1E3A8A] hover:underline"
                      >
                        帶入網站目前試算表
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    maxLength={240}
                    value={sigSheetIdInput}
                    onChange={(e) => setSigSheetIdInput(e.target.value)}
                    placeholder="貼上 Google Sheet 網址或試算表 ID"
                    className="w-full h-9 px-3 text-xs font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-stone-700">
                    簽名儲存分頁名稱
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={sigSheetTabInput}
                    onChange={(e) => setSigSheetTabInput(e.target.value)}
                    placeholder={DEFAULT_SIGNATURE_SHEET_TAB}
                    className="w-full h-9 px-3 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </div>
              </div>
            )}

            {!workspaceAccessToken && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-[11px] text-amber-950">
                <span>
                  目前尚未取得 Google Sheets／Drive 寫入憑證（一般登入僅讀取身份）。請點右側重新授權以執行寫入與轉存。
                </span>
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={onAdminSignIn}
                  className="px-2.5 py-1 font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-md shrink-0"
                >
                  {isSigningIn ? '授權中...' : 'Google Workspace 授權登入'}
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {onSaveSignatureStorageConfig && (
                <button
                  type="button"
                  disabled={isSavingSigStorageCfg}
                  onClick={handleSaveSignatureStorageSettings}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg"
                >
                  {isSavingSigStorageCfg ? '儲存設定中...' : '儲存簽名儲存位置設定'}
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-stone-950/60 backdrop-blur-xs flex justify-center p-2.5 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="meeting-checkin-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl min-w-0 my-auto bg-[#FBF9F5] border border-stone-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header strictly scoped to current viewTrack */}
        <header className="px-4 sm:px-6 py-4 bg-white border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                viewTrack === 'parent'
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'bg-[#1E3A8A]/10 text-[#1E3A8A]'
              }`}
            >
              {viewTrack === 'parent' ? (
                <UserCheck className="w-5 h-5" />
              ) : (
                <CalendarCheck className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p
                className={`text-[11px] font-mono-tabular uppercase tracking-wider font-semibold ${
                  viewTrack === 'parent' ? 'text-emerald-800' : 'text-[#1E3A8A]'
                }`}
              >
                {viewTrack === 'parent'
                  ? 'HMES SCHOOL DAY PARENT CHECK-IN'
                  : 'HMES MATH COMMUNITY CHECK-IN'}
              </p>
              <h2
                id="meeting-checkin-modal-title"
                className="font-editorial text-lg sm:text-xl font-bold text-stone-950 truncate"
              >
                {viewTrack === 'parent'
                  ? '學校日／親師活動家長簽到系統'
                  : '教師社群會議簽到與親筆簽名系統'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="關閉簽到視窗"
            className="p-2 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-100 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 space-y-5">
          {/* Feedback Banners */}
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

          {/* ==================== TRACK 1: SCHOOL DAY PARENT CHECK-IN ==================== */}
          {viewTrack === 'parent' ? (
            !isTeacherAdmin ? (
              /* Pure Login-Free Parent View (even if a non-admin teacher opens Parent Check-in, they see ONLY the parent check-in experience) */
              <div className="space-y-4">
                <div className="bg-white border border-emerald-200/80 rounded-xl p-4 text-xs sm:text-sm text-stone-700 leading-relaxed flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <strong className="text-emerald-900">
                      家長免登入快速簽到：
                    </strong>
                    無需註冊或登入帳號，填寫學生班級座號／姓名與家長稱謂並親筆簽名即可完成。
                  </div>
                  <span className="px-2.5 py-1 rounded-md text-xs font-mono-tabular font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0 self-start sm:self-center">
                    {openParentMeetingsCount > 0
                      ? `${openParentMeetingsCount} 場開放中`
                      : `${parentMeetings.length} 場活動`}
                  </span>
                </div>

                {isLoadingMeetings ? (
                  <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-sm text-stone-500">
                    正在載入學校日與家長活動場次...
                  </div>
                ) : orderedParentMeetings.length === 0 ? (
                  <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-3">
                    <UserCheck className="w-8 h-8 text-stone-400 mx-auto" />
                    <h3 className="font-editorial text-lg font-semibold text-stone-900">
                      目前尚未開放學校日／家長簽到場次
                    </h3>
                    <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto">
                      目前無進行中的學校日活動，請稍後再試或向班級導師確認簽到 QR Code。
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {orderedParentMeetings.map((meeting) =>
                      renderParentCheckinForm(meeting, true),
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* Admin-only Parent Session Management View (isolated completely from Teacher Meetings) */
              <div className="space-y-5">
                <section className="bg-white border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-emerald-900">
                        管理教師模式 · 學校日家長場次專區（與教師社群資料完全隔離）
                      </span>
                    </div>
                    <div className="text-sm font-medium text-stone-900 truncate">
                      {user?.displayName || '管理教師'}{' '}
                      <span className="font-mono-tabular text-xs text-stone-500">
                        ({user?.email})
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => switchAdminTrack('teacher')}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-[#1E3A8A]/8 border border-[#1E3A8A]/25 hover:bg-[#1E3A8A] hover:text-white rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <CalendarCheck className="w-3.5 h-3.5" />
                      <span>切換至：教師會議管理</span>
                    </button>
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>登出</span>
                    </button>
                  </div>
                </section>

                {renderSignatureStorageManager()}

                <div className="space-y-2.5">
                  <div
                    role="tablist"
                    aria-label="家長簽到管理頁籤"
                    className="grid grid-cols-2 gap-1.5 p-1 bg-stone-200/70 rounded-xl"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'sessions'}
                      onClick={() => setActiveTab('sessions')}
                      className={`px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 ${
                        activeTab === 'sessions'
                          ? 'bg-emerald-800 text-white shadow-xs'
                          : 'text-stone-700 hover:text-emerald-900'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        家長場次 ({parentMeetings.length})
                      </span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'admin'}
                      onClick={() => setActiveTab('admin')}
                      className={`px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 ${
                        activeTab === 'admin'
                          ? 'bg-emerald-800 text-white shadow-xs'
                          : 'text-stone-700 hover:text-emerald-900'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">建立家長場次</span>
                    </button>
                  </div>

                  {activeTab === 'sessions' && parentMeetings.length > 0 && (
                    <div className="flex items-center justify-end gap-1.5 text-xs">
                      {(
                        [
                          {
                            id: 'all',
                            label: `全部 (${parentMeetings.length})`,
                          },
                          {
                            id: 'open',
                            label: `開放中 (${openParentMeetingsCount})`,
                          },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setSessionFilter(f.id)}
                          className={`px-2.5 py-1 rounded-md border transition-colors ${
                            sessionFilter === f.id
                              ? 'bg-emerald-800 text-white border-emerald-800'
                              : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {activeTab === 'sessions' &&
                  (isLoadingMeetings ? (
                    <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-sm text-stone-500">
                      正在載入學校日家長場次...
                    </div>
                  ) : orderedParentMeetings.length === 0 ? (
                    <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-3">
                      <UserCheck className="w-8 h-8 text-stone-400 mx-auto" />
                      <h3 className="font-editorial text-lg font-semibold text-stone-900">
                        尚未建立學校日家長簽到場次
                      </h3>
                      <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto">
                        點擊上方「建立新學校日家長場次」即可快速發布免登入家長簽到與現場掃碼 QR Code。
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('admin')}
                        className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 rounded-lg hover:bg-emerald-900 inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>立即建立學校日場次</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {orderedParentMeetings.map((meeting) => {
                        const windowState = getMeetingCheckinWindowState(
                          meeting,
                          nowMs,
                        );
                        const parentUrgency = getMeetingNotificationUrgency(
                          meeting,
                          { nowMs },
                        );
                        const parentCountdown = parentUrgency.countdown;
                        const adminParentRoster =
                          parentCheckinsByMeetingIdForAdmin.get(meeting.id) || [];
                        const isRosterExpanded =
                          expandedRosterMeetingId === meeting.id;
                        const isQrExpanded = expandedQrMeetingId === meeting.id;
                        const isParentFormPreviewOpen =
                          expandedParentMeetingId === meeting.id;
                        const isStudentRosterEditing =
                          editingStudentRosterMeetingId === meeting.id;
                        const studentRosterCount =
                          meeting.studentRoster?.length || 0;
                        const parentCardClass =
                          parentUrgency.tier === 'critical'
                            ? 'bg-red-50/40 border-2 border-red-600 shadow-sm'
                            : parentUrgency.tier === 'warning'
                              ? 'bg-amber-50/35 border-2 border-amber-500 shadow-xs'
                              : parentUrgency.tier === 'upcoming-soon'
                                ? 'bg-amber-50/20 border border-amber-300'
                                : 'bg-white border border-stone-200';

                        return (
                          <article
                            key={meeting.id}
                            className={`${parentCardClass} rounded-xl p-4 sm:p-5 space-y-4`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="space-y-1.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                  <span className="font-semibold text-emerald-800">
                                    學校日・家長免登入
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className="text-stone-300"
                                  >
                                    ·
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 font-semibold ${
                                      parentUrgency.tier === 'critical'
                                        ? 'text-red-700'
                                        : parentUrgency.tier === 'warning' ||
                                            parentUrgency.tier === 'upcoming-soon'
                                          ? 'text-amber-800'
                                          : windowState.status === 'open'
                                            ? 'text-emerald-800'
                                            : 'text-stone-500'
                                    }`}
                                  >
                                    {parentUrgency.tier === 'critical' && (
                                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    {parentUrgency.tier === 'warning' && (
                                      <Clock className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <span>{parentUrgency.kickerLabel}</span>
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className="text-stone-300"
                                  >
                                    ·
                                  </span>
                                  <span className="font-mono-tabular font-medium text-emerald-900">
                                    {meeting.academicYear}
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className="text-stone-300"
                                  >
                                    ·
                                  </span>
                                  <span className="font-mono-tabular text-stone-600">
                                    {meeting.meetingDate}
                                  </span>
                                </div>

                                <h3 className="font-editorial text-lg font-bold text-stone-950 break-words">
                                  {meeting.title}
                                </h3>

                                {(meeting.checkinStartAtMs !== null ||
                                  meeting.checkinEndAtMs !== null) && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <div className="inline-flex flex-wrap items-center gap-1.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1">
                                      <Clock className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        開放簽名時段：
                                        {meeting.checkinStartAtMs !== null
                                          ? formatDateTime(
                                              meeting.checkinStartAtMs,
                                            )
                                          : '立即開放'}
                                        {' ～ '}
                                        {meeting.checkinEndAtMs !== null
                                          ? formatDateTime(meeting.checkinEndAtMs)
                                          : '不限截止'}
                                      </span>
                                    </div>
                                    {parentCountdown && (
                                      <div
                                        className={`inline-flex items-center gap-1.5 text-xs font-mono-tabular rounded-md px-2.5 py-1 border ${
                                          parentCountdown.urgencyLevel === 'critical'
                                            ? 'bg-red-100/90 border-red-300 text-red-800 font-bold'
                                            : parentCountdown.urgencyLevel === 'warning'
                                              ? 'bg-amber-50 border-amber-300 text-amber-900 font-semibold'
                                              : 'bg-stone-50 border-stone-200 text-emerald-900 font-semibold'
                                        }`}
                                      >
                                        {parentCountdown.urgencyLevel === 'critical' ? (
                                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-red-700" />
                                        ) : (
                                          <Clock className="w-3.5 h-3.5 shrink-0" />
                                        )}
                                        <span>倒數：{parentCountdown.formattedText}</span>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {meeting.location && (
                                  <div className="flex items-center gap-1.5 text-xs text-stone-600">
                                    <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                                    <span>{meeting.location}</span>
                                  </div>
                                )}
                              </div>

                              {meeting.meetUrl && (
                                <a
                                  href={meeting.meetUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 text-xs font-medium text-stone-800 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5 shrink-0 self-start"
                                >
                                  <Video className="w-3.5 h-3.5 text-emerald-800" />
                                  <span>活動簡報 / 連結</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>

                            {meeting.agendaSummary && (
                              <p className="text-xs sm:text-sm text-stone-700 leading-relaxed whitespace-pre-line bg-[#FBF9F5] border border-stone-200/80 rounded-lg p-3.5">
                                {meeting.agendaSummary}
                              </p>
                            )}

                            {/* Admin Controls for Parent Session */}
                            {(() => {
                              const pendingParentCount =
                                adminParentRoster.filter((r) =>
                                  isSignaturePendingOffload(r.signatureDataUrl),
                                ).length;
                              const closeMenu = () => {
                                setExpandedAdminToolsMeetingId(null);
                                setConfirmDeleteMeetingId(null);
                              };
                              return (
                                <div className="pt-3 border-t border-stone-200/80 space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedRosterMeetingId(
                                            isRosterExpanded ? null : meeting.id,
                                          )
                                        }
                                        className="px-2.5 py-1.5 text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1.5"
                                      >
                                        <Users className="w-3.5 h-3.5 text-emerald-800" />
                                        <span>
                                          {isRosterExpanded ? '收合' : '名冊'} (
                                          {adminParentRoster.length})
                                        </span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedQrMeetingId(
                                            isQrExpanded ? null : meeting.id,
                                          )
                                        }
                                        className={`px-2.5 py-1.5 text-xs font-semibold border rounded-lg inline-flex items-center gap-1.5 ${
                                          isQrExpanded
                                            ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                            : 'bg-[#1E3A8A]/8 text-[#1E3A8A] border-[#1E3A8A]/25 hover:bg-[#1E3A8A]/15'
                                        }`}
                                      >
                                        <QrCode className="w-3.5 h-3.5" />
                                        <span>QR / 網址</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (isStudentRosterEditing) {
                                            setEditingStudentRosterMeetingId(
                                              null,
                                            );
                                          } else {
                                            setEditingDetailsMeetingId(null);
                                            setEditingStudentRosterMeetingId(
                                              meeting.id,
                                            );
                                            setEditStudentRosterDraft(
                                              meeting.studentRoster || [],
                                            );
                                            setEditStudentRosterInput('');
                                            setEditStudentAutoNumber(true);
                                          }
                                        }}
                                        className={`px-2.5 py-1.5 text-xs font-semibold border rounded-lg inline-flex items-center gap-1.5 ${
                                          isStudentRosterEditing
                                            ? 'bg-emerald-800 text-white border-emerald-800'
                                            : studentRosterCount > 0
                                              ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                                              : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                                        }`}
                                      >
                                        <Users className="w-3.5 h-3.5" />
                                        <span>
                                          學生名單
                                          {studentRosterCount > 0
                                            ? ` (${studentRosterCount})`
                                            : ''}
                                        </span>
                                      </button>
                                    </div>

                                    {renderAdminScheduleAndDeleteControls(
                                      meeting,
                                      <>
                                        <a
                                          href={buildDirectCheckinUrl(
                                            'parent',
                                            meeting.id,
                                            activeSiteSlug,
                                          )}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          role="menuitem"
                                          onClick={closeMenu}
                                          className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-emerald-900 hover:bg-emerald-50 flex items-center gap-2.5 transition-colors"
                                        >
                                          <ExternalLink className="w-4 h-4 text-emerald-700 shrink-0" />
                                          <span>另開家長簽到分頁</span>
                                        </a>

                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            closeMenu();
                                            if (isStudentRosterEditing) {
                                              setEditingStudentRosterMeetingId(
                                                null,
                                              );
                                            } else {
                                              setEditingDetailsMeetingId(null);
                                              setEditingStudentRosterMeetingId(
                                                meeting.id,
                                              );
                                              setEditStudentRosterDraft(
                                                meeting.studentRoster || [],
                                              );
                                              setEditStudentRosterInput('');
                                              setEditStudentAutoNumber(true);
                                            }
                                          }}
                                          className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 flex items-center justify-between gap-2 transition-colors"
                                        >
                                          <span className="inline-flex items-center gap-2.5">
                                            <Users className="w-4 h-4 text-emerald-700 shrink-0" />
                                            <span>
                                              載入 / 編輯班級學生名單
                                            </span>
                                          </span>
                                          {studentRosterCount > 0 && (
                                            <span className="font-mono-tabular text-[11px] font-semibold text-emerald-800">
                                              {studentRosterCount} 位
                                            </span>
                                          )}
                                        </button>

                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            closeMenu();
                                            setExpandedParentMeetingId(
                                              isParentFormPreviewOpen
                                                ? null
                                                : meeting.id,
                                            );
                                          }}
                                          className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 flex items-center justify-between gap-2 transition-colors"
                                        >
                                          <span className="inline-flex items-center gap-2.5">
                                            <PenTool className="w-4 h-4 text-emerald-700 shrink-0" />
                                            <span>
                                              {isParentFormPreviewOpen
                                                ? '收合現場代填'
                                                : '現場代填簽到'}
                                            </span>
                                          </span>
                                          {isParentFormPreviewOpen && (
                                            <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                          )}
                                        </button>

                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            closeMenu();
                                            setActiveNoticeMeeting(meeting);
                                          }}
                                          className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 flex items-center gap-2.5 transition-colors"
                                        >
                                          <FileText className="w-4 h-4 text-stone-500 shrink-0" />
                                          <span>活動通知單</span>
                                        </button>

                                        <div className="my-1 border-t border-stone-100" />

                                        <button
                                          type="button"
                                          role="menuitem"
                                          disabled={adminParentRoster.length === 0}
                                          onClick={() => {
                                            closeMenu();
                                            handleOpenPrintablePreview(
                                              meeting,
                                              [],
                                              adminParentRoster,
                                            );
                                          }}
                                          className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-2.5 transition-colors"
                                        >
                                          <Printer className="w-4 h-4 text-stone-500 shrink-0" />
                                          <span>匯出 PDF 簽到表</span>
                                        </button>

                                        <button
                                          type="button"
                                          role="menuitem"
                                          disabled={adminParentRoster.length === 0}
                                          onClick={() => {
                                            closeMenu();
                                            handleExportCsv(
                                              meeting,
                                              [],
                                              adminParentRoster,
                                            );
                                          }}
                                          className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-2.5 transition-colors"
                                        >
                                          <Download className="w-4 h-4 text-stone-500 shrink-0" />
                                          <span>下載 CSV 名冊</span>
                                        </button>

                                        {pendingParentCount > 0 && (
                                          <button
                                            type="button"
                                            role="menuitem"
                                            disabled={isBatchArchiving}
                                            onClick={() => {
                                              closeMenu();
                                              void handleRequestBatchArchive(
                                                meeting.title,
                                                [],
                                                adminParentRoster,
                                              );
                                            }}
                                            className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-amber-900 hover:bg-amber-50 disabled:opacity-40 flex items-center justify-between gap-2 transition-colors"
                                          >
                                            <span className="inline-flex items-center gap-2.5">
                                              <CloudUpload className="w-4 h-4 text-amber-700 shrink-0" />
                                              <span>轉存手寫簽名</span>
                                            </span>
                                            <span className="font-mono-tabular text-[11px] font-semibold">
                                              {pendingParentCount}
                                            </span>
                                          </button>
                                        )}
                                      </>,
                                    )}
                                  </div>

                                  {isParentFormPreviewOpen &&
                                    renderParentCheckinForm(meeting, false)}

                              {isQrExpanded && (
                                <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
                                  <div className="w-36 h-36 bg-white border border-emerald-200 rounded-xl p-2 flex items-center justify-center shrink-0">
                                    {qrDataUrlByMeeting[
                                      `${activeSiteSlug || 'root'}:parent:${meeting.id}`
                                    ] ? (
                                      <img
                                        src={
                                          qrDataUrlByMeeting[
                                            `${activeSiteSlug || 'root'}:parent:${meeting.id}`
                                          ]
                                        }
                                        alt={`${meeting.title} 家長免登入簽到 QR Code`}
                                        className="w-full h-full object-contain"
                                      />
                                    ) : (
                                      <span className="text-[11px] text-stone-400">
                                        產生 QR Code 中...
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0 space-y-2.5 text-xs">
                                    <div className="font-bold text-emerald-950 text-sm">
                                      家長掃碼簽到專頁（免登入）
                                    </div>
                                    <p className="text-stone-700 leading-relaxed">
                                      掃描 QR Code 或開啟連結即可簽到，無需登入。
                                    </p>
                                    <div className="font-mono-tabular text-[11px] bg-white border border-stone-200 rounded-lg px-2.5 py-1.5 text-stone-600 break-all">
                                      {buildDirectCheckinUrl(
                                        'parent',
                                        meeting.id,
                                        activeSiteSlug,
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleCopyDirectLink(
                                            'parent',
                                            meeting.id,
                                          )
                                        }
                                        className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-800 rounded-lg hover:bg-emerald-900 inline-flex items-center gap-1.5"
                                      >
                                        {copiedLinkMeetingId === meeting.id ? (
                                          <Check className="w-3.5 h-3.5" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                        <span>
                                          {copiedLinkMeetingId === meeting.id
                                            ? '已複製直達連結'
                                            : '複製家長簽到網址'}
                                        </span>
                                      </button>
                                      <a
                                        href={buildDirectCheckinUrl(
                                          'parent',
                                          meeting.id,
                                          activeSiteSlug,
                                        )}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-3 py-1.5 text-xs font-medium text-emerald-950 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100/70 inline-flex items-center gap-1.5"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" />
                                        <span>另開新分頁</span>
                                      </a>
                                      {qrDataUrlByMeeting[
                                        `${activeSiteSlug || 'root'}:parent:${meeting.id}`
                                      ] && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleDownloadQrPng(meeting)
                                          }
                                          className="px-3 py-1.5 text-xs font-medium text-emerald-950 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-100/70 inline-flex items-center gap-1.5"
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                          <span>下載 QR Code 圖檔</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}

                              {renderAdminDetailsEditor(meeting)}

                              {isStudentRosterEditing && (
                                <div className="bg-[#FBF9F5] border border-emerald-700/25 rounded-xl p-4 space-y-3 min-w-0 max-w-full overflow-hidden">
                                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200/80 pb-2">
                                    <div>
                                      <div className="text-xs font-bold text-emerald-950 inline-flex items-center gap-1.5">
                                        <Users className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                                        <span>班級學生名單（家長免記座號直接點選）</span>
                                      </div>
                                      <p className="text-[11px] text-stone-600 mt-0.5">
                                        載入學生名單後，家長掃碼進入簽到頁即可直接點選自己小孩的名字完成報到；未載入時則顯示年級／班級／座號點選。
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingStudentRosterMeetingId(null)
                                      }
                                      className="text-xs text-stone-500 hover:text-stone-800"
                                    >
                                      關閉
                                    </button>
                                  </div>

                                  {renderParentStudentRosterEditorBody({
                                    students: editStudentRosterDraft,
                                    onChangeStudents: setEditStudentRosterDraft,
                                    inputText: editStudentRosterInput,
                                    onChangeInputText:
                                      setEditStudentRosterInput,
                                    autoNumber: editStudentAutoNumber,
                                    onChangeAutoNumber: setEditStudentAutoNumber,
                                    excludeMeetingId: meeting.id,
                                  })}

                                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-stone-200/80">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingStudentRosterMeetingId(null)
                                      }
                                      className="px-3.5 py-1.5 text-xs font-medium text-stone-600 bg-white border border-stone-300 rounded-lg hover:bg-stone-50"
                                    >
                                      取消
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isSavingStudentRoster}
                                      onClick={() =>
                                        void handleSaveStudentRosterEdit(
                                          meeting,
                                        )
                                      }
                                      className="px-4 py-1.5 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg"
                                    >
                                      {isSavingStudentRoster
                                        ? '儲存中...'
                                        : '儲存學生名單'}
                                    </button>
                                  </div>
                                </div>
                              )}

                              {isRosterExpanded && (
                                <div className="bg-[#F7F4EE] border border-stone-200 rounded-xl overflow-hidden">
                                  {adminParentRoster.length === 0 ? (
                                    <div className="p-4 text-xs text-stone-500 text-center">
                                      目前尚無家長簽到此場次。
                                    </div>
                                  ) : (
                                    <div className="overflow-x-auto">
                                      <table className="w-full text-left border-collapse text-xs">
                                        <thead>
                                          <tr className="border-b border-stone-200 text-stone-600 bg-white/60">
                                            <th className="py-2.5 px-3 font-semibold">#</th>
                                            <th className="py-2.5 px-3 font-semibold">
                                              學生班級 / 姓名
                                            </th>
                                            <th className="py-2.5 px-3 font-semibold">
                                              家長姓名
                                            </th>
                                            <th className="py-2.5 px-3 font-semibold">
                                              關係 / 備註
                                            </th>
                                            <th className="py-2.5 px-3 font-semibold">
                                              親自手寫簽名
                                            </th>
                                            <th className="py-2.5 px-3 font-semibold">
                                              簽到時間
                                            </th>
                                            <th className="py-2.5 px-3 font-semibold text-right">
                                              管理
                                            </th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-stone-200/70">
                                          {adminParentRoster.map((rec, idx) => (
                                            <tr key={rec.id} className="bg-white/50">
                                              <td className="py-2 px-3 font-mono-tabular text-stone-500">
                                                {idx + 1}
                                              </td>
                                              <td className="py-2 px-3 font-semibold text-stone-900">
                                                {rec.studentClassAndSeat}
                                              </td>
                                              <td className="py-2 px-3 font-medium text-stone-900">
                                                {rec.parentName}
                                              </td>
                                              <td className="py-2 px-3 text-stone-700">
                                                {rec.relationshipOrNote || '—'}
                                              </td>
                                              <td className="py-2 px-3">
                                                {isValidSignatureDataUrl(
                                                  rec.signatureDataUrl,
                                                ) ? (
                                                  <div className="inline-flex bg-white border border-stone-200 rounded px-2 py-1">
                                                    <SignatureImage
                                                      src={rec.signatureDataUrl}
                                                      alt={`${rec.parentName}親筆簽名`}
                                                      className="h-9 w-24 object-contain"
                                                    />
                                                  </div>
                                                ) : (
                                                  <span className="text-[11px] text-stone-400">
                                                    未附簽名
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-2 px-3 font-mono-tabular text-stone-600 whitespace-nowrap">
                                                {formatDateTime(rec.checkedInAtMs)}
                                              </td>
                                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                                {confirmDeleteParentCheckinId ===
                                                rec.id ? (
                                                  <span className="inline-flex items-center gap-1.5">
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        handleDeleteParentCheckin(
                                                          rec,
                                                        )
                                                      }
                                                      className="text-red-700 font-semibold hover:underline"
                                                    >
                                                      確認移除
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setConfirmDeleteParentCheckinId(
                                                          null,
                                                        )
                                                      }
                                                      className="text-stone-500 hover:underline"
                                                    >
                                                      取消
                                                    </button>
                                                  </span>
                                                ) : (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setConfirmDeleteParentCheckinId(
                                                        rec.id,
                                                      )
                                                    }
                                                    className="text-stone-400 hover:text-red-700"
                                                    aria-label={`移除 ${rec.parentName} 簽到紀錄`}
                                                  >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                  </button>
                                                )}
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                          </article>
                        );
                      })}
                    </div>
                  ))}

                {activeTab === 'admin' && (() => {
                  const hasCustomParentWindow = Boolean(
                    newCheckinStartLocal.trim() || newCheckinEndLocal.trim(),
                  );
                  const parentTimingMode: 'paused' | 'unlimited' | 'custom' =
                    !newIsOpen
                      ? 'paused'
                      : showCreateCustomWindow || hasCustomParentWindow
                        ? 'custom'
                        : 'unlimited';
                  return (
                    <form
                      onSubmit={handleCreateSession}
                      className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4 min-w-0 max-w-full overflow-hidden"
                    >
                      <div className="border-b border-stone-100 pb-3 flex flex-wrap items-center justify-between gap-2 min-w-0">
                        <h3 className="font-editorial text-base font-bold text-stone-950">
                          建立學校日／家長免登入簽到
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setNewTitle('學校日家長簽到');
                            setNewLocation(
                              isPersonalSite
                                ? `${displaySiteOrg} 教室 / 活動空間`
                                : '西門國小各班教室 / 視聽教室',
                            );
                            setNewAgenda(
                              isPersonalSite
                                ? `歡迎各位家長蒞臨 ${displaySiteOrg} 學校日！請填寫學生班級座號／姓名與家長稱謂並親筆簽名，無需登入帳號。`
                                : '歡迎各位家長蒞臨西門國小學校日！請填寫學生班級座號／姓名與家長稱謂並親筆簽名，無需登入帳號。',
                            );
                          }}
                          className="px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 shrink-0"
                        >
                          帶入學校日範本
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
                        <div className="sm:col-span-2 min-w-0 space-y-1">
                          <label className="block text-xs font-semibold text-stone-800">
                            活動名稱 *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={160}
                            value={newTitle}
                            onChange={(e) => setNewTitle(e.target.value)}
                            placeholder="例如：學校日家長簽到（403 班）"
                            className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-stone-800">
                            日期與時間 *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={40}
                            value={newDate}
                            onChange={(e) => setNewDate(e.target.value)}
                            placeholder="2026-09-10 09:00"
                            className="w-full px-3.5 py-2 text-sm font-mono-tabular border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="block text-xs font-semibold text-stone-800">
                            地點
                          </label>
                          <input
                            type="text"
                            maxLength={160}
                            value={newLocation}
                            onChange={(e) => setNewLocation(e.target.value)}
                            placeholder="例如：各班教室 / 視聽教室"
                            className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <span className="block text-xs font-semibold text-stone-800">
                          簽到開放方式
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setNewIsOpen(true);
                              setNewCheckinStartLocal('');
                              setNewCheckinEndLocal('');
                              setShowCreateCustomWindow(false);
                            }}
                            className={`px-3 py-2.5 rounded-lg border font-medium text-center transition-colors ${
                              parentTimingMode === 'unlimited'
                                ? 'bg-emerald-800 text-white border-emerald-800'
                                : 'bg-white text-stone-700 border-stone-300 hover:border-emerald-700'
                            }`}
                          >
                            立即開放
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const start =
                                parseMeetingDateLabelToMs(newDate) ?? Date.now();
                              setNewIsOpen(true);
                              setNewCheckinStartLocal(
                                toDateTimeLocalValue(start),
                              );
                              setNewCheckinEndLocal(
                                toDateTimeLocalValue(
                                  start + 4 * 60 * 60 * 1000,
                                ),
                              );
                              setShowCreateCustomWindow(true);
                            }}
                            className={`px-3 py-2.5 rounded-lg border font-medium text-center transition-colors ${
                              parentTimingMode === 'custom'
                                ? 'bg-emerald-800 text-white border-emerald-800'
                                : 'bg-white text-stone-700 border-stone-300 hover:border-emerald-700'
                            }`}
                          >
                            限時開放（4 小時）
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setNewIsOpen(false);
                              setShowCreateCustomWindow(false);
                            }}
                            className={`px-3 py-2.5 rounded-lg border font-medium text-center transition-colors ${
                              parentTimingMode === 'paused'
                                ? 'bg-amber-700 text-white border-amber-700'
                                : 'bg-white text-stone-700 border-stone-300 hover:border-amber-600'
                            }`}
                          >
                            稍後再開
                          </button>
                        </div>

                        {parentTimingMode === 'custom' && (
                          <div className="bg-[#FBF9F5] border border-stone-200 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <label className="block text-[11px] font-medium text-stone-600">
                                開放開始時間
                              </label>
                              <input
                                type="datetime-local"
                                value={newCheckinStartLocal}
                                onChange={(e) =>
                                  setNewCheckinStartLocal(e.target.value)
                                }
                                className="w-full h-9 px-3 text-xs font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] font-medium text-stone-600">
                                截止時間
                              </label>
                              <input
                                type="datetime-local"
                                value={newCheckinEndLocal}
                                onChange={(e) =>
                                  setNewCheckinEndLocal(e.target.value)
                                }
                                className="w-full h-9 px-3 text-xs font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="border border-stone-200 rounded-xl bg-[#FBF9F5] overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            setShowNewParentStudentRoster((prev) => !prev)
                          }
                          className="w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 hover:bg-stone-100/70 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs font-semibold text-stone-800">
                              <Users className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                              <span>載入班級學生名單（選填，免記座號）</span>
                              {newParentStudents.length > 0 && (
                                <span className="px-1.5 py-0.5 text-[11px] font-mono-tabular bg-emerald-100 text-emerald-900 rounded">
                                  已載入 {newParentStudents.length} 位
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-stone-500 mt-0.5">
                              若為特定班級學校日，可貼上或匯入學生名單，家長掃碼後直接點小孩名字即可簽到
                            </p>
                          </div>
                          {showNewParentStudentRoster ? (
                            <ChevronUp className="w-4 h-4 text-stone-500 shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-stone-500 shrink-0" />
                          )}
                        </button>

                        {showNewParentStudentRoster && (
                          <div className="p-3.5 pt-2 border-t border-stone-200/80">
                            {renderParentStudentRosterEditorBody({
                              students: newParentStudents,
                              onChangeStudents: setNewParentStudents,
                              inputText: newParentStudentInput,
                              onChangeInputText: setNewParentStudentInput,
                              autoNumber: newParentAutoNumber,
                              onChangeAutoNumber: setNewParentAutoNumber,
                            })}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-stone-800">
                          家長提醒（選填）
                        </label>
                        <textarea
                          rows={2}
                          maxLength={1000}
                          value={newAgenda}
                          onChange={(e) => setNewAgenda(e.target.value)}
                          placeholder="例如：歡迎家長蒞臨！請填入學生班級座號與姓名後親筆簽名..."
                          className="w-full px-3 py-2 text-xs sm:text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-700"
                        />
                      </div>

                      <div className="flex justify-end pt-1">
                        <button
                          type="submit"
                          disabled={isCreatingSession || !newTitle.trim()}
                          className="w-full sm:w-auto px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-xl transition-colors"
                        >
                          {isCreatingSession
                            ? '建立場次中...'
                            : newIsOpen
                              ? '建立並產生 QR Code'
                              : '先建立場次（暫不開放）'}
                        </button>
                      </div>
                    </form>
                  );
                })()}
              </div>
            )
          ) : /* ==================== TRACK 2: TEACHER COMMUNITY MEETINGS ==================== */
          !isSchoolAuthorized ? (
            /* Clean & Simple Teacher Sign-in Gate (Zero parent sessions or clutter shown) */
            <div className="max-w-lg mx-auto bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 space-y-5 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#1E3A8A]/10 text-[#1E3A8A] flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>

              <div className="space-y-1.5">
                <h3 className="font-editorial text-xl font-bold text-stone-950">
                  教師會議與開會通知查詢登入
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  請登入您的 Google 帳號，系統將自動核對您是否於本次「開會通知名單」內；有收到開會通知者會顯示會議與簽到，未收到通知者則顯示沒有。
                </p>
              </div>

              {user && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0 break-all">
                    目前帳號 <span className="font-mono-tabular font-semibold">{user.email || '未識別帳號'}</span> 尚未完成 Google 電子郵件驗證。
                  </div>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="px-2.5 py-1 text-xs font-semibold text-amber-950 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    登出切換
                  </button>
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-start justify-between gap-3 text-left"
                >
                  <span className="leading-relaxed">{authError}</span>
                  <button
                    type="button"
                    onClick={onClearAuthError}
                    className="text-red-700 hover:underline shrink-0"
                  >
                    關閉
                  </button>
                </div>
              )}

              <InAppBrowserBanner showCheckinDeskTip />

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={onSchoolSignIn}
                  disabled={isSigningIn}
                  className="w-full min-h-[46px] px-5 py-3 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-xl transition-colors inline-flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>
                    {isSigningIn
                      ? 'Google 驗證中...'
                      : '使用 Google 帳號登入'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onAdminSignIn}
                  disabled={isSigningIn}
                  className="w-full py-2 text-xs font-medium text-stone-500 hover:text-[#1E3A8A] transition-colors"
                >
                  管理員登入（建立會議與匯出名冊）
                </button>
              </div>
            </div>
          ) : (
            /* Authenticated Teacher Community View (strictly teacher sessions only; NO parent data) */
            <>
              <section className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-[#1E3A8A]">
                      {isTeacherAdmin
                        ? '管理教師模式 · 教師社群會議專區'
                        : '已驗證 · Google 教師登入'}
                    </span>
                    <span aria-hidden="true" className="text-stone-300">
                      ·
                    </span>
                    <span className="font-mono-tabular text-stone-600">
                      我的簽到 {activeMyCheckins.length} 場
                    </span>
                  </div>
                  <div className="text-sm font-medium text-stone-900 truncate">
                    {user?.displayName || '社群教師'}{' '}
                    <span className="font-mono-tabular text-xs text-stone-500">
                      ({user?.email})
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isTeacherAdmin && (
                    <button
                      type="button"
                      onClick={() => switchAdminTrack('parent')}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>切換至：學校日家長場次管理</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>切換帳號 / 登出</span>
                  </button>
                </div>
              </section>

              {isTeacherAdmin && renderSignatureStorageManager()}

              {/* Teacher Check-in Navigation Tabs */}
              <div className="space-y-2.5">
                <div
                  role="tablist"
                  aria-label="教師會議簽到功能頁籤"
                  className={`grid gap-1.5 p-1 bg-stone-200/70 rounded-xl ${
                    isTeacherAdmin ? 'grid-cols-3' : 'grid-cols-2'
                  }`}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'sessions'}
                    onClick={() => setActiveTab('sessions')}
                    className={`px-2.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 ${
                      activeTab === 'sessions'
                        ? 'bg-[#1E3A8A] text-white shadow-xs'
                        : 'text-stone-700 hover:text-[#1E3A8A]'
                    }`}
                  >
                    <PenTool className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      會議 ({eligibleTeacherMeetings.length})
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'my-history'}
                    onClick={() => setActiveTab('my-history')}
                    className={`px-2.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 ${
                      activeTab === 'my-history'
                        ? 'bg-[#1E3A8A] text-white shadow-xs'
                        : 'text-stone-700 hover:text-[#1E3A8A]'
                    }`}
                  >
                    <History className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      我的紀錄 ({activeMyCheckins.length})
                    </span>
                  </button>

                  {isTeacherAdmin && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'admin'}
                      onClick={() => setActiveTab('admin')}
                      className={`px-2.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-1.5 ${
                        activeTab === 'admin'
                          ? 'bg-[#1E3A8A] text-white shadow-xs'
                          : 'text-stone-700 hover:text-[#1E3A8A]'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">建立會議</span>
                    </button>
                  )}
                </div>

                {activeTab === 'sessions' && eligibleTeacherMeetings.length > 0 && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-stone-500">
                      {openTeacherMeetingsCount > 0
                        ? `${openTeacherMeetingsCount} 場開放簽名中`
                        : '目前無開放簽名場次'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          {id: 'all', label: `全部 (${eligibleTeacherMeetings.length})`},
                          {
                            id: 'open',
                            label: `開放中 (${openTeacherMeetingsCount})`,
                          },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setSessionFilter(f.id)}
                          className={`px-2.5 py-1 rounded-md border transition-colors ${
                            sessionFilter === f.id
                              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                              : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Tab 1: Teacher Meeting Sessions */}
              {activeTab === 'sessions' && (
                <div className="space-y-3">
                  {(isTeacherAdmin ||
                    (hasLoadedRosters && eligibleTeacherMeetings.length > 0)) && (() => {
                    const effectiveDisplayName =
                      customNameInput.trim() ||
                      user?.displayName?.trim() ||
                      '尚未設定姓名';
                    const effectiveNote = teacherNoteInput.trim();
                    const isEditorOpen =
                      showIdentityEditor || !customNameInput.trim() && !user?.displayName?.trim();
                    const commitIdentityEditor = () => {
                      const nextName =
                        customNameInput.trim() ||
                        user?.displayName?.trim() ||
                        '';
                      const nextNote = teacherNoteInput.trim();
                      setCustomNameInput(nextName);
                      setTeacherNoteInput(nextNote);
                      saveTeacherIdentity(user?.uid, nextName, nextNote);
                      setShowIdentityEditor(false);
                    };
                    return (
                      <div className="bg-white border border-stone-200 rounded-xl px-3.5 py-2.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs text-stone-700 min-w-0 truncate">
                            <span className="text-stone-500">簽到身分：</span>
                            <span className="font-semibold text-stone-950">
                              {effectiveDisplayName}
                            </span>
                            {effectiveNote && (
                              <>
                                <span aria-hidden="true" className="text-stone-300 mx-1.5">
                                  ·
                                </span>
                                <span className="text-stone-600">
                                  {effectiveNote}
                                </span>
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditorOpen) {
                                commitIdentityEditor();
                              } else {
                                setShowIdentityEditor(true);
                              }
                            }}
                            className="px-2.5 py-1 text-xs font-medium text-[#1E3A8A] bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 shrink-0"
                          >
                            {isEditorOpen ? '完成' : '修改'}
                          </button>
                        </div>

                        {isEditorOpen && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 border-t border-stone-100">
                            <div className="space-y-1">
                              <label
                                htmlFor="checkin-teacher-name"
                                className="block text-[11px] font-medium text-stone-600"
                              >
                                顯示姓名
                              </label>
                              <input
                                id="checkin-teacher-name"
                                type="text"
                                maxLength={100}
                                value={customNameInput}
                                onChange={(e) => {
                                  const nextName = e.target.value;
                                  setCustomNameInput(nextName);
                                  saveTeacherIdentity(
                                    user?.uid,
                                    nextName,
                                    teacherNoteInput,
                                  );
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitIdentityEditor();
                                  }
                                }}
                                placeholder={user?.displayName || '請輸入老師姓名'}
                                className="w-full h-9 px-3 text-xs sm:text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] focus:bg-white"
                              />
                            </div>
                            <div className="space-y-1">
                              <label
                                htmlFor="checkin-teacher-note"
                                className="block text-[11px] font-medium text-stone-600"
                              >
                                職務／年段備註（選填）
                              </label>
                              <input
                                id="checkin-teacher-note"
                                type="text"
                                maxLength={120}
                                value={teacherNoteInput}
                                onChange={(e) => {
                                  const nextNote = e.target.value;
                                  setTeacherNoteInput(nextNote);
                                  saveTeacherIdentity(
                                    user?.uid,
                                    customNameInput,
                                    nextNote,
                                  );
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitIdentityEditor();
                                  }
                                }}
                                placeholder="例如：403 導師"
                                className="w-full h-9 px-3 text-xs sm:text-sm bg-[#FBF9F5] border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] focus:bg-white"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {!isTeacherAdmin &&
                    hasLoadedRosters &&
                    initialMeetingId &&
                    eligibleTeacherMeetings.length > 0 &&
                    !eligibleTeacherMeetings.some(
                      (m) => m.id === initialMeetingId,
                    ) && (
                      <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs leading-relaxed">
                        您目前登入的帳號（{user?.email}
                        ）未收到該公告場次的開會通知，以下僅顯示您有收到開會通知的會議場次。
                      </div>
                    )}

                  {isLoadingMeetings || (!isTeacherAdmin && !hasLoadedRosters) ? (
                    <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-sm text-stone-500">
                      正在核對開會通知與會議名單...
                    </div>
                  ) : displayedTeacherMeetings.length === 0 ? (
                    <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-3">
                      <CalendarCheck className="w-8 h-8 text-stone-400 mx-auto" />
                      <h3 className="font-editorial text-lg font-semibold text-stone-900">
                        {sessionFilter === 'open'
                          ? '目前沒有開放簽名中的教師會議'
                          : isTeacherAdmin
                            ? '尚未建立任何教師社群會議場次'
                            : '目前沒有您收到的開會通知'}
                      </h3>
                      <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                        {isTeacherAdmin
                          ? '您是授權管理教師，可點擊上方「建立新教師會議」新增本次領域共備或研習場次。'
                          : `目前帳號（${user?.email || '未指定信箱'}）沒有收到任何開會通知（未列入目前會議的與會通知名單中）。若您應參與本次會議，請聯繫管理教師補登名單，或切換為對應的教師帳號登入。`}
                      </p>
                      {isTeacherAdmin ? (
                        <button
                          type="button"
                          onClick={() => setActiveTab('admin')}
                          className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>立即建立教師會議場次</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onSignOut}
                          className="px-4 py-2 text-xs font-semibold text-[#1E3A8A] bg-white border border-[#1E3A8A]/30 rounded-lg hover:bg-[#1E3A8A]/5 inline-flex items-center gap-1.5"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>切換其他教師 Google 帳號</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {displayedTeacherMeetings.map((meeting) => {
                        const myRecord = myCheckinByMeetingId.get(meeting.id);
                        const windowState = getMeetingCheckinWindowState(
                          meeting,
                          nowMs,
                        );
                        const urgency = getMeetingNotificationUrgency(meeting, {
                          isCheckedIn: Boolean(myRecord),
                          nowMs,
                        });
                        const countdown = urgency.countdown;
                        const isCurrentlySignable =
                          windowState.status === 'open';
                        const adminTeacherRoster = isTeacherAdmin
                          ? checkinsByMeetingIdForAdmin.get(meeting.id) || []
                          : [];
                        const isRosterExpanded =
                          expandedRosterMeetingId === meeting.id;
                        const isEditingThis =
                          myRecord && editingCheckinId === myRecord.id;

                        const articleStyle =
                          urgency.tier === 'critical'
                            ? 'bg-red-50/45 border-2 border-red-600 shadow-sm'
                            : urgency.tier === 'warning'
                              ? 'bg-amber-50/35 border-2 border-amber-500 shadow-xs'
                              : urgency.tier === 'normal'
                                ? 'bg-white border-2 border-[#1E3A8A]/45 shadow-2xs'
                                : urgency.tier === 'upcoming-soon'
                                  ? 'bg-amber-50/25 border border-amber-300'
                                  : urgency.tier === 'upcoming-far'
                                    ? 'bg-[#FAF9F6] border border-stone-200'
                                    : urgency.tier === 'done'
                                      ? 'bg-white border border-emerald-200'
                                      : 'bg-stone-50/75 border border-stone-200 opacity-90';

                        const statusLabelColor =
                          urgency.tier === 'critical'
                            ? 'text-red-700'
                            : urgency.tier === 'warning' ||
                                urgency.tier === 'upcoming-soon'
                              ? 'text-amber-800'
                              : urgency.tier === 'normal'
                                ? 'text-[#1E3A8A]'
                                : urgency.tier === 'done'
                                  ? 'text-emerald-800'
                                  : urgency.tier === 'upcoming-far'
                                    ? 'text-stone-700'
                                    : 'text-stone-500';

                        return (
                          <article
                            key={meeting.id}
                            className={`${articleStyle} rounded-xl p-3.5 sm:p-5 space-y-4 min-w-0 max-w-full overflow-hidden`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="space-y-1.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                  <span
                                    className={`inline-flex items-center gap-1 font-semibold ${statusLabelColor}`}
                                  >
                                    {urgency.tier === 'critical' ? (
                                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    ) : urgency.tier === 'warning' ||
                                        urgency.tier === 'upcoming-soon' ? (
                                      <Clock className="w-3.5 h-3.5 shrink-0" />
                                    ) : urgency.tier === 'normal' ? (
                                      <BellRing className="w-3.5 h-3.5 shrink-0" />
                                    ) : urgency.tier === 'upcoming-far' ? (
                                      <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                                    ) : urgency.tier === 'done' ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                    ) : (
                                      <Lock className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <span>{urgency.kickerLabel}</span>
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className="text-stone-300"
                                  >
                                    ·
                                  </span>
                                  <span className="font-mono-tabular font-medium text-[#1E3A8A]">
                                    {meeting.academicYear}
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className="text-stone-300"
                                  >
                                    ·
                                  </span>
                                  <span className="font-mono-tabular text-stone-600">
                                    {meeting.meetingDate}
                                  </span>
                                  {isTeacherAdmin && (
                                    <>
                                      <span
                                        aria-hidden="true"
                                        className="text-stone-300"
                                      >
                                        ·
                                      </span>
                                      <span
                                        className={
                                          (meetingRostersById[meeting.id] || [])
                                            .length > 0
                                            ? 'font-medium text-[#1E3A8A]'
                                            : 'font-medium text-amber-800'
                                        }
                                      >
                                        {(meetingRostersById[meeting.id] || [])
                                          .length > 0
                                          ? `受邀 ${(meetingRostersById[meeting.id] || []).length}`
                                          : '未設名單・僅管理員可見'}
                                      </span>
                                    </>
                                  )}
                                </div>

                                <h3 className="font-editorial text-lg font-bold text-stone-950 break-words">
                                  {meeting.title}
                                </h3>

                                {(meeting.checkinStartAtMs !== null ||
                                  meeting.checkinEndAtMs !== null) && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <div className="inline-flex flex-wrap items-center gap-1.5 text-xs text-[#1E3A8A] bg-[#1E3A8A]/6 border border-[#1E3A8A]/15 rounded-md px-2.5 py-1">
                                      <Clock className="w-3.5 h-3.5 shrink-0" />
                                      <span>
                                        開放簽名時段：
                                        {meeting.checkinStartAtMs !== null
                                          ? formatDateTime(
                                              meeting.checkinStartAtMs,
                                            )
                                          : '立即開放'}
                                        {' ～ '}
                                        {meeting.checkinEndAtMs !== null
                                          ? formatDateTime(
                                              meeting.checkinEndAtMs,
                                            )
                                          : '不限截止'}
                                      </span>
                                    </div>

                                    {urgency.startsInText && (
                                      <div
                                        className={`inline-flex items-center gap-1.5 text-xs font-mono-tabular rounded-md px-2.5 py-1 border ${
                                          urgency.tier === 'upcoming-soon'
                                            ? 'bg-amber-50 border-amber-300 text-amber-900 font-semibold'
                                            : 'bg-stone-50 border-stone-200 text-stone-700 font-medium'
                                        }`}
                                      >
                                        <CalendarDays className="w-3.5 h-3.5 shrink-0" />
                                        <span>{urgency.startsInText}</span>
                                      </div>
                                    )}

                                    {countdown && (
                                      <div
                                        className={`inline-flex items-center gap-1.5 text-xs font-mono-tabular rounded-md px-2.5 py-1 border ${
                                          countdown.urgencyLevel === 'critical'
                                            ? 'bg-red-100/90 border-red-300 text-red-800 font-bold'
                                            : countdown.urgencyLevel === 'warning'
                                              ? 'bg-amber-50 border-amber-300 text-amber-900 font-semibold'
                                              : 'bg-stone-50 border-stone-200 text-[#1E3A8A] font-semibold'
                                        }`}
                                      >
                                        {countdown.urgencyLevel === 'critical' ? (
                                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-red-700" />
                                        ) : countdown.urgencyLevel === 'warning' ? (
                                          <Clock className="w-3.5 h-3.5 shrink-0 text-amber-800" />
                                        ) : (
                                          <Clock className="w-3.5 h-3.5 shrink-0 text-[#1E3A8A]" />
                                        )}
                                        <span>
                                          倒數計時：{countdown.formattedText}
                                          {countdown.urgencyLevel === 'critical' && !myRecord
                                            ? '（即將截止，請盡速簽名）'
                                            : countdown.urgencyLevel === 'warning' && !myRecord
                                              ? '（2 小時內截止）'
                                              : ''}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {meeting.location && (
                                  <div className="flex items-center gap-1.5 text-xs text-stone-600">
                                    <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                                    <span>{meeting.location}</span>
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {meeting.linkedPostSlug && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onClose();
                                      onOpenLinkedPost(meeting.linkedPostSlug);
                                    }}
                                    className="px-3 py-1.5 text-xs font-medium text-[#1E3A8A] bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1.5"
                                  >
                                    <BookOpen className="w-3.5 h-3.5" />
                                    <span>閱讀關聯會議紀錄</span>
                                  </button>
                                )}
                                {meeting.meetUrl && (
                                  <a
                                    href={meeting.meetUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-3 py-1.5 text-xs font-medium text-stone-800 bg-white border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5"
                                  >
                                    <Video className="w-3.5 h-3.5 text-[#1E3A8A]" />
                                    <span>會議室</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            </div>

                            {meeting.agendaSummary && (
                              <p className="text-xs sm:text-sm text-stone-700 leading-relaxed whitespace-pre-line bg-[#FBF9F5] border border-stone-200/80 rounded-lg p-3.5">
                                {meeting.agendaSummary}
                              </p>
                            )}

                            {/* Teacher Check-in Action, Leave Status & Handwritten Signature */}
                            {(myRecord ||
                              isCurrentlySignable ||
                              windowState.status === 'not-started') && (
                              <div className="pt-3 border-t border-stone-100 space-y-3">
                                {myRecord ? (
                                (() => {
                                  const myStatus =
                                    normalizeTeacherAttendanceStatus(
                                      myRecord.attendanceStatus,
                                    );
                                  const myIsLeave =
                                    isTeacherOnLeaveStatus(myStatus);
                                  const editIsLeave =
                                    isTeacherOnLeaveStatus(editingStatusDraft);
                                  const canUseLeave =
                                    meeting.allowLeaveReport !== false;
                                  const parsedRoster = (
                                    meetingRostersById[meeting.id] || []
                                  ).map(parsePresetTeacherEntry);
                                  const myEmailLower = (user?.email || '')
                                    .trim()
                                    .toLowerCase();
                                  const recordNameLower = myRecord.userName
                                    .trim()
                                    .toLowerCase();
                                  const matchedByRecordName = parsedRoster.find(
                                    (entry) =>
                                      entry.name.trim().toLowerCase() ===
                                      recordNameLower,
                                  );
                                  const recordBelongsToOtherEmail = Boolean(
                                    matchedByRecordName?.email &&
                                      myEmailLower &&
                                      matchedByRecordName.email
                                        .trim()
                                        .toLowerCase() !== myEmailLower,
                                  );
                                  const myKnownNames = new Set(
                                    [
                                      customNameInput.trim(),
                                      user?.displayName?.trim() || '',
                                      user?.email?.split('@')[0]?.trim() || '',
                                      ...parsedRoster
                                        .filter(
                                          (entry) =>
                                            entry.email &&
                                            myEmailLower &&
                                            entry.email.trim().toLowerCase() ===
                                              myEmailLower,
                                        )
                                        .map((entry) => entry.name.trim()),
                                    ]
                                      .filter(Boolean)
                                      .map((s) => s.toLowerCase()),
                                  );
                                  const isIdentityMismatch = Boolean(
                                    recordBelongsToOtherEmail ||
                                      (myKnownNames.size > 0 &&
                                        recordNameLower &&
                                        !myKnownNames.has(recordNameLower)),
                                  );

                                  return (
                                    <div className="space-y-3">
                                      <div
                                        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl p-3.5 border ${
                                          isIdentityMismatch
                                            ? 'bg-amber-50/70 border-amber-300'
                                            : myIsLeave
                                              ? 'bg-amber-50/50 border-amber-200/80'
                                              : 'bg-emerald-50/60 border-emerald-200/80'
                                        }`}
                                      >
                                        <div className="space-y-1.5 min-w-0">
                                          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold text-stone-900">
                                            {isIdentityMismatch ? (
                                              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
                                            ) : (
                                              <CheckCircle2
                                                className={`w-4 h-4 shrink-0 ${
                                                  myIsLeave
                                                    ? 'text-amber-700'
                                                    : 'text-emerald-700'
                                                }`}
                                              />
                                            )}
                                            <span
                                              className={
                                                isIdentityMismatch
                                                  ? 'text-amber-950'
                                                  : myIsLeave
                                                    ? 'text-amber-950'
                                                    : 'text-emerald-900'
                                              }
                                            >
                                              {isIdentityMismatch
                                                ? `非本人紀錄（曾以本帳號代送「${myRecord.userName}」）`
                                                : myIsLeave
                                                  ? `您已登記此場次請假（${myStatus}）`
                                                  : '您已完成此場次出席簽到'}
                                            </span>
                                            <span
                                              className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${getAttendanceBadgeClasses(myStatus)}`}
                                            >
                                              {myStatus}
                                            </span>
                                            <span className="font-mono-tabular text-xs font-normal text-stone-600">
                                              (
                                              {formatDateTime(
                                                myRecord.checkedInAtMs,
                                              )}
                                              )
                                            </span>
                                          </div>

                                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-700">
                                            <span>
                                              姓名：{myRecord.userName}
                                              {myRecord.roleOrNote
                                                ? ` · 職務：${myRecord.roleOrNote}`
                                                : ''}
                                            </span>
                                            {myRecord.leaveNote && (
                                              <span className="text-stone-800 font-medium">
                                                {myIsLeave
                                                  ? '請假備註：'
                                                  : '出席備註：'}
                                                {myRecord.leaveNote}
                                              </span>
                                            )}
                                          </div>

                                          {isIdentityMismatch && (
                                            <p className="text-[11px] text-amber-900/90">
                                              這筆紀錄與您目前登入的身分不符，可直接轉為「{myRecord.userName}」的獨立現場紀錄，不影響名單與簽名。
                                            </p>
                                          )}

                                          {!isEditingThis && (
                                            <div className="flex flex-wrap items-center gap-3 text-xs pt-0.5">
                                              {isTeacherAdmin &&
                                                (confirmReassignCheckinId ===
                                                myRecord.id ? (
                                                  <span className="inline-flex flex-wrap items-center gap-2">
                                                    <button
                                                      type="button"
                                                      disabled={
                                                        reassigningCheckinId ===
                                                        myRecord.id
                                                      }
                                                      onClick={() =>
                                                        handleReassignMistakenCheckin(
                                                          meeting,
                                                          myRecord,
                                                        )
                                                      }
                                                      className="px-2.5 py-1 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md disabled:opacity-50"
                                                    >
                                                      {reassigningCheckinId ===
                                                      myRecord.id
                                                        ? '轉存中...'
                                                        : `確認轉存「${myRecord.userName}」並解除綁定`}
                                                    </button>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setConfirmReassignCheckinId(
                                                          null,
                                                        )
                                                      }
                                                      className="text-stone-600 hover:underline"
                                                    >
                                                      取消
                                                    </button>
                                                  </span>
                                                ) : (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      isIdentityMismatch
                                                        ? void handleReassignMistakenCheckin(
                                                            meeting,
                                                            myRecord,
                                                          )
                                                        : setConfirmReassignCheckinId(
                                                            myRecord.id,
                                                          )
                                                    }
                                                    disabled={
                                                      reassigningCheckinId ===
                                                      myRecord.id
                                                    }
                                                    className={
                                                      isIdentityMismatch
                                                        ? 'px-2.5 py-1 text-xs font-semibold text-amber-950 bg-white border border-amber-400 hover:bg-amber-100 rounded-lg transition-colors'
                                                        : 'text-stone-500 hover:text-amber-900 hover:underline'
                                                    }
                                                  >
                                                    {reassigningCheckinId ===
                                                    myRecord.id
                                                      ? '轉存中...'
                                                      : isIdentityMismatch
                                                        ? `這不是我・轉存為「${myRecord.userName}」獨立紀錄`
                                                        : '這不是我？'}
                                                  </button>
                                                ))}

                                              {isCurrentlySignable && (
                                                <>
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setEditingCheckinId(
                                                        myRecord.id,
                                                      );
                                                      setEditingStatusDraft(
                                                        myStatus,
                                                      );
                                                      setEditingLeaveNoteDraft(
                                                        myRecord.leaveNote || '',
                                                      );
                                                      setEditingNoteDraft(
                                                        myRecord.roleOrNote,
                                                      );
                                                      setEditingSignatureDraft(
                                                        null,
                                                      );
                                                      setShowEditSignaturePad(
                                                        !myIsLeave &&
                                                          !isValidSignatureDataUrl(
                                                            myRecord.signatureDataUrl,
                                                          ),
                                                      );
                                                    }}
                                                    className="text-[#1E3A8A] hover:underline font-semibold"
                                                  >
                                                    修改出席 / 請假狀態與備註
                                                  </button>
                                                  {confirmCancelId ===
                                                  myRecord.id ? (
                                                    <span className="inline-flex items-center gap-1.5">
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          handleCancelCheckin(
                                                            myRecord,
                                                          )
                                                        }
                                                        className="text-red-700 font-semibold hover:underline"
                                                      >
                                                        確認取消紀錄
                                                      </button>
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          setConfirmCancelId(
                                                            null,
                                                          )
                                                        }
                                                        className="text-stone-500 hover:underline"
                                                      >
                                                        保留
                                                      </button>
                                                    </span>
                                                  ) : (
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setConfirmCancelId(
                                                          myRecord.id,
                                                        )
                                                      }
                                                      className="text-stone-500 hover:text-red-700 hover:underline"
                                                    >
                                                      取消紀錄
                                                    </button>
                                                  )}
                                                </>
                                              )}
                                            </div>
                                          )}
                                        </div>

                                        {isValidSignatureDataUrl(
                                          myRecord.signatureDataUrl,
                                        ) ? (
                                          <div className="shrink-0 bg-white border border-stone-200 rounded-lg px-3 py-1.5 flex flex-col items-center gap-1">
                                            <span className="text-[10px] font-medium text-stone-500">
                                              本人親筆簽名存證
                                            </span>
                                            <SignatureImage
                                              src={myRecord.signatureDataUrl}
                                              alt={`${myRecord.userName}親筆簽名`}
                                              className="h-12 w-32 object-contain"
                                            />
                                          </div>
                                        ) : myIsLeave ? (
                                          <div className="shrink-0 text-[11px] font-semibold text-amber-900 bg-white border border-amber-200 rounded-lg px-3 py-2 text-center">
                                            請假免簽名（{myStatus}）
                                          </div>
                                        ) : (
                                          <div className="shrink-0 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                                            尚未附親筆簽名（點「修改」可補簽）
                                          </div>
                                        )}
                                      </div>

                                      {isEditingThis && (
                                        <div className="bg-[#FBF9F5] border border-stone-200 rounded-xl p-4 space-y-3">
                                          {canUseLeave && (
                                            <div className="space-y-1.5">
                                              <label className="block text-xs font-semibold text-stone-700">
                                                簽到 / 請假狀態
                                              </label>
                                              <div className="flex flex-wrap gap-1.5">
                                                {TEACHER_ATTENDANCE_STATUS_OPTIONS.map(
                                                  (opt) => {
                                                    const selected =
                                                      editingStatusDraft ===
                                                      opt;
                                                    return (
                                                      <button
                                                        key={opt}
                                                        type="button"
                                                        onClick={() => {
                                                          setEditingStatusDraft(
                                                            opt,
                                                          );
                                                          if (
                                                            isTeacherOnLeaveStatus(
                                                              opt,
                                                            )
                                                          ) {
                                                            setShowEditSignaturePad(
                                                              false,
                                                            );
                                                          } else if (
                                                            !isValidSignatureDataUrl(
                                                              myRecord.signatureDataUrl,
                                                            )
                                                          ) {
                                                            setShowEditSignaturePad(
                                                              true,
                                                            );
                                                          }
                                                        }}
                                                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                                                          selected
                                                            ? opt === '出席'
                                                              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                                              : 'bg-amber-700 text-white border-amber-700'
                                                            : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                                                        }`}
                                                      >
                                                        {opt}
                                                      </button>
                                                    );
                                                  },
                                                )}
                                              </div>
                                            </div>
                                          )}

                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                            <div className="space-y-1">
                                              <label className="block text-[11px] font-medium text-stone-600">
                                                職務 / 年段備註（選填）
                                              </label>
                                              <input
                                                type="text"
                                                maxLength={120}
                                                value={editingNoteDraft}
                                                onChange={(e) =>
                                                  setEditingNoteDraft(
                                                    e.target.value,
                                                  )
                                                }
                                                placeholder="例如：四年級導師"
                                                className="w-full h-9 px-3 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                                              />
                                            </div>
                                            <div className="space-y-1">
                                              <label className="block text-[11px] font-medium text-stone-600">
                                                {editIsLeave
                                                  ? '請假備註 / 事由（選填，例如代課教師、公假事由）'
                                                  : '出席補充備註（選填）'}
                                              </label>
                                              <input
                                                type="text"
                                                maxLength={200}
                                                value={editingLeaveNoteDraft}
                                                onChange={(e) =>
                                                  setEditingLeaveNoteDraft(
                                                    e.target.value,
                                                  )
                                                }
                                                placeholder={
                                                  editIsLeave
                                                    ? '例如：參加全市數學研習（課務已調代）'
                                                    : '選填備註'
                                                }
                                                className="w-full h-9 px-3 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                                              />
                                            </div>
                                          </div>

                                          {!editIsLeave &&
                                            isValidSignatureDataUrl(
                                              myRecord.signatureDataUrl,
                                            ) && (
                                              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 cursor-pointer px-1 py-0.5">
                                                <input
                                                  type="checkbox"
                                                  checked={showEditSignaturePad}
                                                  onChange={(e) => {
                                                    setShowEditSignaturePad(
                                                      e.target.checked,
                                                    );
                                                    if (!e.target.checked) {
                                                      setEditingSignatureDraft(
                                                        null,
                                                      );
                                                    }
                                                  }}
                                                  className="rounded border-stone-300 text-[#1E3A8A]"
                                                />
                                                <span>重新手寫簽名</span>
                                              </label>
                                            )}

                                          {!editIsLeave &&
                                            (showEditSignaturePad ||
                                              !isValidSignatureDataUrl(
                                                myRecord.signatureDataUrl,
                                              )) && (
                                              <SignaturePad
                                                signerLabel={
                                                  customNameInput.trim() ||
                                                  myRecord.userName
                                                }
                                                onChange={
                                                  setEditingSignatureDraft
                                                }
                                              />
                                            )}

                                          <div className="flex flex-wrap items-center justify-end gap-2">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setEditingCheckinId(null);
                                                setEditingSignatureDraft(null);
                                                setShowEditSignaturePad(false);
                                              }}
                                              className="px-3 py-1.5 text-xs font-medium text-stone-600 bg-white border border-stone-300 rounded-lg hover:bg-stone-100"
                                            >
                                              取消
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleUpdateNote(myRecord)
                                              }
                                              className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554]"
                                            >
                                              儲存變更
                                            </button>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()
                              ) : isCurrentlySignable ? (
                                (() => {
                                  const isPadExpanded =
                                    activeSigningMeetingId === meeting.id;
                                  const canUseLeave =
                                    meeting.allowLeaveReport !== false;
                                  const selectedStatus: TeacherAttendanceStatus =
                                    canUseLeave
                                      ? attendanceStatusByMeeting[meeting.id] ||
                                        '出席'
                                      : '出席';
                                  const isLeaveSelected =
                                    isTeacherOnLeaveStatus(selectedStatus);
                                  const currentSigDraft =
                                    signatureDraftByMeeting[meeting.id] || null;
                                  const isSigReady =
                                    isValidSignatureDataUrl(currentSigDraft);
                                  const currentLeaveNote =
                                    leaveNoteByMeeting[meeting.id] || '';
                                   const presetTeachers =
                                     meetingRostersById[meeting.id] || [];
                                   const individualPresetTeachers = presetTeachers
                                     .map(parsePresetTeacherEntry)
                                     .filter(
                                       (p) => !isWildcardPresetTeacherEntry(p),
                                     );
                                   const myEmailLower = (user?.email || '')
                                     .trim()
                                     .toLowerCase();
                                   const myOwnNamesSet = new Set(
                                     [
                                       customNameInput.trim(),
                                       user?.displayName?.trim() || '',
                                       user?.email?.split('@')[0]?.trim() || '',
                                     ]
                                       .filter(Boolean)
                                       .map((s) => s.toLowerCase()),
                                   );
                                   const selfSelectablePresetTeachers =
                                     individualPresetTeachers.filter((p) => {
                                       if (p.email && myEmailLower) {
                                         return (
                                           p.email.trim().toLowerCase() ===
                                           myEmailLower
                                         );
                                       }
                                       if (isTeacherAdmin) {
                                         return myOwnNamesSet.has(
                                           p.name.trim().toLowerCase(),
                                         );
                                       }
                                       return true;
                                     });
                                   const selectedSelfName =
                                     selectedSelfPresetByMeeting[meeting.id] ||
                                     '';
                                   const activeSelfSignerLabel =
                                     selectedSelfName.trim() ||
                                     customNameInput.trim() ||
                                     user?.displayName ||
                                     user?.email?.split('@')[0] ||
                                     '';

                                   const handlePickSelfPresetTeacher = (
                                     rawEntry: string,
                                   ) => {
                                     const parsed =
                                       parsePresetTeacherEntry(rawEntry);
                                     if (!parsed.name) return;
                                     setSelectedSelfPresetByMeeting((prev) => ({
                                       ...prev,
                                       [meeting.id]: parsed.name,
                                     }));
                                     setSelectedSelfRoleByMeeting((prev) => ({
                                       ...prev,
                                       [meeting.id]: parsed.roleOrNote || '',
                                     }));
                                     setAttendanceStatusByMeeting((prev) => ({
                                       ...prev,
                                       [meeting.id]: '出席',
                                     }));
                                     setActiveSigningMeetingId(meeting.id);
                                   };

                                   return isPadExpanded ? (
                                     <div className="bg-[#FBF9F5] border border-[#1E3A8A]/25 rounded-xl p-4 space-y-3.5">
                                       {(selfSelectablePresetTeachers.length >
                                         0 ||
                                         (isTeacherAdmin &&
                                           individualPresetTeachers.length >
                                             0)) && (
                                         <div className="bg-white border border-[#1E3A8A]/20 rounded-xl p-3 space-y-2">
                                           <div className="flex flex-wrap items-center justify-between gap-2">
                                             <span className="text-xs font-bold text-[#1E3A8A] inline-flex items-center gap-1.5">
                                               <UserCheck className="w-3.5 h-3.5" />
                                               <span>
                                                 {selfSelectablePresetTeachers.length >
                                                 0
                                                   ? '帶入您的名單身分（本人簽到）'
                                                   : '目前簽到將紀錄於您的帳號'}
                                               </span>
                                             </span>
                                             <div className="flex flex-wrap items-center gap-2">
                                               {activeSelfSignerLabel && (
                                                 <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                                                   本人姓名：{activeSelfSignerLabel}
                                                 </span>
                                               )}
                                               {isTeacherAdmin &&
                                                 individualPresetTeachers.length >
                                                   0 && (
                                                   <button
                                                     type="button"
                                                     onClick={() => {
                                                       setActiveSigningMeetingId(
                                                         null,
                                                       );
                                                       openAdminProxyFormForMeeting(
                                                         meeting.id,
                                                       );
                                                     }}
                                                     className="text-[11px] font-semibold text-[#1E3A8A] hover:underline"
                                                   >
                                                     幫其他老師簽名？改用「現場簽名」
                                                   </button>
                                                 )}
                                             </div>
                                           </div>
                                           {selfSelectablePresetTeachers.length >
                                             0 && (
                                             <div className="flex flex-wrap gap-1.5">
                                               {selfSelectablePresetTeachers.map(
                                                 (parsed) => {
                                                   const isPicked =
                                                     (selectedSelfName ||
                                                       customNameInput.trim()) ===
                                                     parsed.name;
                                                   return (
                                                     <button
                                                       key={parsed.raw}
                                                       type="button"
                                                       onClick={() =>
                                                         handlePickSelfPresetTeacher(
                                                           parsed.raw,
                                                         )
                                                       }
                                                       className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors inline-flex items-center gap-1 ${
                                                         isPicked
                                                           ? 'bg-[#1E3A8A] text-white border-[#1E3A8A] shadow-xs'
                                                           : 'bg-[#FBF9F5] text-stone-800 border-stone-300 hover:border-[#1E3A8A] hover:text-[#1E3A8A]'
                                                       }`}
                                                     >
                                                       {isPicked && (
                                                         <Check className="w-3.5 h-3.5 shrink-0" />
                                                       )}
                                                       <span>{parsed.name}</span>
                                                       {parsed.roleOrNote && (
                                                         <span
                                                           className={`text-[10px] font-normal ${
                                                             isPicked
                                                               ? 'text-white/80'
                                                               : 'text-stone-500'
                                                           }`}
                                                         >
                                                           · {parsed.roleOrNote}
                                                         </span>
                                                       )}
                                                     </button>
                                                   );
                                                 },
                                               )}
                                             </div>
                                           )}
                                         </div>
                                       )}

                                      {canUseLeave && (
                                        <div className="space-y-2 pb-2 border-b border-stone-200/80">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-xs font-semibold text-stone-800">
                                              選擇簽到或請假別
                                            </span>
                                            <span className="text-[11px] text-stone-500">
                                              出席需親筆簽名；請假可直接填寫假別與備註送出
                                            </span>
                                          </div>
                                          <div className="flex flex-wrap gap-1.5">
                                            {TEACHER_ATTENDANCE_STATUS_OPTIONS.map(
                                              (opt) => {
                                                const active =
                                                  selectedStatus === opt;
                                                return (
                                                  <button
                                                    key={opt}
                                                    type="button"
                                                    onClick={() =>
                                                      setAttendanceStatusByMeeting(
                                                        (prev) => ({
                                                          ...prev,
                                                          [meeting.id]: opt,
                                                        }),
                                                      )
                                                    }
                                                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                                                      active
                                                        ? opt === '出席'
                                                          ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                                          : 'bg-amber-700 text-white border-amber-700'
                                                        : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                                                    }`}
                                                  >
                                                    {opt === '出席'
                                                      ? '出席（手寫簽名）'
                                                      : opt}
                                                  </button>
                                                );
                                              },
                                            )}
                                          </div>
                                        </div>
                                      )}

                                      {isLeaveSelected ? (
                                        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-2.5">
                                          <div className="text-xs font-semibold text-amber-950">
                                            已選擇「{selectedStatus}」請假登記（免手寫簽名）
                                          </div>
                                          <div className="space-y-1.5">
                                            <label className="block text-xs font-medium text-stone-700">
                                              請假備註 / 事由（選填，最多 200 字）
                                            </label>
                                            <input
                                              type="text"
                                              maxLength={200}
                                              value={currentLeaveNote}
                                              onChange={(e) =>
                                                setLeaveNoteByMeeting(
                                                  (prev) => ({
                                                    ...prev,
                                                    [meeting.id]:
                                                      e.target.value,
                                                  }),
                                                )
                                              }
                                              placeholder="例如：參加全市數學領域研習（課務由○○老師代課）、身體不適等..."
                                              className="w-full h-9 px-3 text-xs sm:text-sm bg-white border border-amber-300/80 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
                                            />
                                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                              <span className="text-[11px] text-stone-500">
                                                快速帶入：
                                              </span>
                                              {LEAVE_NOTE_PRESETS.map(
                                                (preset) => (
                                                  <button
                                                    key={preset}
                                                    type="button"
                                                    onClick={() =>
                                                      setLeaveNoteByMeeting(
                                                        (prev) => ({
                                                          ...prev,
                                                          [meeting.id]: preset,
                                                        }),
                                                      )
                                                    }
                                                    className="px-2 py-0.5 text-[11px] bg-white border border-stone-300 rounded-md text-stone-700 hover:border-amber-600 hover:text-amber-900"
                                                  >
                                                    {preset}
                                                  </button>
                                                ),
                                              )}
                                            </div>
                                          </div>
                                        </div>
                                      ) : (
                                        <>
                                          <SignaturePad
                                            signerLabel={activeSelfSignerLabel}
                                            disabled={
                                              submittingMeetingId === meeting.id
                                            }
                                            onChange={(dataUrl) =>
                                              setSignatureDraftByMeeting(
                                                (prev) => ({
                                                  ...prev,
                                                  [meeting.id]: dataUrl,
                                                }),
                                              )
                                            }
                                          />
                                          <div className="space-y-1">
                                            <label className="block text-[11px] font-medium text-stone-600">
                                              出席補充備註（選填）
                                            </label>
                                            <input
                                              type="text"
                                              maxLength={200}
                                              value={currentLeaveNote}
                                              onChange={(e) =>
                                                setLeaveNoteByMeeting(
                                                  (prev) => ({
                                                    ...prev,
                                                    [meeting.id]:
                                                      e.target.value,
                                                  }),
                                                )
                                              }
                                              placeholder="選填（例如：遲到先離席、攜帶公開授課教案等）"
                                              className="w-full h-9 px-3 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                                            />
                                          </div>
                                        </>
                                      )}

                                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                                        <span className="text-xs text-stone-600">
                                          {isLeaveSelected ? (
                                            <span className="text-amber-900 font-semibold">
                                              將以「{selectedStatus}」送出請假登記（免手寫簽名）。
                                            </span>
                                          ) : isSigReady ? (
                                            <span className="text-emerald-800 font-semibold">
                                              ✓ 已擷取您的親筆簽名，點擊右側按鈕即可送出簽到。
                                            </span>
                                          ) : (
                                            <span>{windowState.detailText}</span>
                                          )}
                                        </span>

                                        <div className="flex items-center gap-2 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setActiveSigningMeetingId(null)
                                            }
                                            className="px-3 py-2 text-xs font-medium text-stone-600 bg-white border border-stone-300 rounded-lg hover:bg-stone-50"
                                          >
                                            收合
                                          </button>
                                          <button
                                            type="button"
                                            disabled={
                                              submittingMeetingId ===
                                                meeting.id ||
                                              (!isLeaveSelected && !isSigReady)
                                            }
                                            onClick={() =>
                                              handleCheckin(meeting)
                                            }
                                            className={`min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                                              isLeaveSelected
                                                ? 'bg-amber-700 hover:bg-amber-800'
                                                : 'bg-[#1E3A8A] hover:bg-[#172554]'
                                            }`}
                                          >
                                            <ClipboardCheck className="w-4 h-4" />
                                            <span>
                                              {submittingMeetingId === meeting.id
                                                ? '資料送出中...'
                                                : isLeaveSelected
                                                  ? `送出${selectedStatus}請假登記`
                                                  : '確認手寫簽名並完成簽到'}
                                            </span>
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-2.5">
                                      {selfSelectablePresetTeachers.length > 0 && (
                                        <div className="bg-[#FBF9F5] border border-[#1E3A8A]/20 rounded-xl p-3 space-y-2">
                                          <div className="text-xs font-semibold text-[#1E3A8A] inline-flex items-center gap-1.5">
                                            <UserCheck className="w-3.5 h-3.5" />
                                            <span>
                                              快速點選您的姓名展開簽名板：
                                            </span>
                                          </div>
                                          <div className="flex flex-wrap gap-1.5">
                                            {selfSelectablePresetTeachers.map(
                                              (parsed) => (
                                                <button
                                                  key={parsed.raw}
                                                  type="button"
                                                  onClick={() =>
                                                    handlePickSelfPresetTeacher(
                                                      parsed.raw,
                                                    )
                                                  }
                                                  className="min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg border bg-white text-stone-800 border-stone-300 hover:border-[#1E3A8A] hover:text-[#1E3A8A] transition-colors inline-flex items-center gap-1"
                                                >
                                                  <span>{parsed.name}</span>
                                                  {parsed.roleOrNote && (
                                                    <span className="text-[10px] font-normal text-stone-500">
                                                      · {parsed.roleOrNote}
                                                    </span>
                                                  )}
                                                </button>
                                              ),
                                            )}
                                          </div>
                                        </div>
                                      )}
                                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                        <span className="text-xs text-stone-600">
                                          {windowState.detailText}（帳號：
                                          {user?.email}）
                                        </span>
                                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setAttendanceStatusByMeeting(
                                                (prev) => ({
                                                  ...prev,
                                                  [meeting.id]: '出席',
                                                }),
                                              );
                                              setActiveSigningMeetingId(
                                                meeting.id,
                                              );
                                            }}
                                            className="w-full sm:w-auto min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                                          >
                                            <PenTool className="w-4 h-4" />
                                            <span>展開手寫簽名板進行簽到</span>
                                          </button>
                                          {canUseLeave && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setAttendanceStatusByMeeting(
                                                  (prev) => ({
                                                    ...prev,
                                                    [meeting.id]: '公假',
                                                  }),
                                                );
                                                setActiveSigningMeetingId(
                                                  meeting.id,
                                                );
                                              }}
                                              className="w-full sm:w-auto min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-semibold text-amber-900 bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                                            >
                                              <FileText className="w-4 h-4" />
                                              <span>
                                                請假登記（公假 / 事假 / 病假）
                                              </span>
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })()
                              ) : windowState.status === 'not-started' ? (
                                <div className="flex items-center gap-2 text-xs px-3 py-2 rounded-lg border bg-amber-50 border-amber-200 text-amber-900 font-medium">
                                  <Clock className="w-3.5 h-3.5 shrink-0" />
                                  <span>{windowState.detailText}</span>
                                </div>
                              ) : null}
                              </div>
                            )}

                            {/* Admin Controls for Teacher Session */}
                            {isTeacherAdmin &&
                              (() => {
                                const isTeacherQrExpanded =
                                  expandedQrMeetingId === meeting.id;
                                const leaveCount = adminTeacherRoster.filter(
                                  (r) =>
                                    isTeacherOnLeaveStatus(
                                      normalizeTeacherAttendanceStatus(
                                        r.attendanceStatus,
                                      ),
                                    ),
                                ).length;
                                const presentCount =
                                  adminTeacherRoster.length - leaveCount;
                                const presetTeachers =
                                  meetingRostersById[meeting.id] || [];
                                const parsedPresetEntries = presetTeachers
                                  .map(parsePresetTeacherEntry)
                                  .filter(
                                    (entry) =>
                                      !isWildcardPresetTeacherEntry(entry),
                                  );
                                const unsignedEntries =
                                  parsedPresetEntries.filter(
                                    (entry) =>
                                      !matchRosterTeacherWithCheckin(
                                        entry,
                                        adminTeacherRoster,
                                      ),
                                  );
                                const pendingTeacherCount =
                                  adminTeacherRoster.filter((r) =>
                                    isSignaturePendingOffload(
                                      r.signatureDataUrl,
                                    ),
                                  ).length;
                                const isEditingThisRoster =
                                  editingRosterMeetingId === meeting.id;
                                const closeMenu = () => {
                                  setExpandedAdminToolsMeetingId(null);
                                  setConfirmDeleteMeetingId(null);
                                };
                                const toggleAdminProxyForm = () => {
                                  setAdminLeaveFormMeetingId(null);
                                  setProxyLastSuccessBanner(null);
                                  setProxyRosterSearch('');
                                  if (adminProxyFormMeetingId === meeting.id) {
                                    setAdminProxyFormMeetingId(null);
                                  } else {
                                    setAdminProxyFormMeetingId(meeting.id);
                                    setAdminProxyName('');
                                    setAdminProxyEmail('');
                                    setAdminProxyRoleNote('');
                                    setAdminProxyNote('');
                                    setAdminProxySigDataUrl(null);
                                    setAdminProxyPadNonce((n) => n + 1);
                                    setProxyManualModeByMeeting((prev) => ({
                                      ...prev,
                                      [meeting.id]: false,
                                    }));
                                  }
                                };

                                return (
                                  <div className="pt-3 border-t border-stone-200/80 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedRosterMeetingId(
                                              isRosterExpanded
                                                ? null
                                                : meeting.id,
                                            )
                                          }
                                          className="px-2.5 py-1.5 text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-200 rounded-lg hover:bg-stone-200/70 inline-flex items-center gap-1.5"
                                        >
                                          <Users className="w-3.5 h-3.5 text-[#1E3A8A]" />
                                          <span>
                                            {isRosterExpanded ? '收合' : '名單'} (
                                            {adminTeacherRoster.length}
                                            {parsedPresetEntries.length > 0
                                              ? `/${parsedPresetEntries.length}`
                                              : ''}
                                            {leaveCount > 0 ? `・假${leaveCount}` : ''})
                                          </span>
                                        </button>

                                        {(meeting.isOpen ||
                                          adminProxyFormMeetingId === meeting.id) && (
                                          <button
                                            type="button"
                                            onClick={toggleAdminProxyForm}
                                            className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border inline-flex items-center gap-1.5 transition-colors ${
                                              adminProxyFormMeetingId ===
                                              meeting.id
                                                ? 'bg-emerald-700 text-white border-emerald-700'
                                                : 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                                            }`}
                                          >
                                            <PenTool className="w-3.5 h-3.5" />
                                            <span>
                                              {parsedPresetEntries.length > 0
                                                ? `現場簽名 (待${unsignedEntries.length})`
                                                : '現場簽名'}
                                            </span>
                                          </button>
                                        )}
                                      </div>

                                      {renderAdminScheduleAndDeleteControls(
                                        meeting,
                                        <>
                                          {!meeting.isOpen &&
                                            adminProxyFormMeetingId !==
                                              meeting.id && (
                                              <button
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  closeMenu();
                                                  toggleAdminProxyForm();
                                                }}
                                                className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 flex items-center justify-between gap-2 transition-colors"
                                              >
                                                <span className="inline-flex items-center gap-2.5">
                                                  <PenTool className="w-4 h-4 text-emerald-700 shrink-0" />
                                                  <span>現場補簽</span>
                                                </span>
                                                {parsedPresetEntries.length >
                                                  0 && (
                                                  <span className="font-mono-tabular text-[11px] text-stone-500">
                                                    待 {unsignedEntries.length}
                                                  </span>
                                                )}
                                              </button>
                                            )}

                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              closeMenu();
                                              if (isEditingThisRoster) {
                                                setEditingRosterMeetingId(null);
                                                setQuickRosterName('');
                                                setQuickRosterEmail('');
                                                setQuickRosterRole('');
                                              } else {
                                                setEditingDetailsMeetingId(
                                                  null,
                                                );
                                                setEditingRosterMeetingId(
                                                  meeting.id,
                                                );
                                                setEditRosterDraft(
                                                  presetTeachers,
                                                );
                                                setEditRosterInput('');
                                                setQuickRosterName('');
                                                setQuickRosterEmail('');
                                                setQuickRosterRole('');
                                              }
                                            }}
                                            className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 flex items-center justify-between gap-2 transition-colors"
                                          >
                                            <span className="inline-flex items-center gap-2.5">
                                              <UserCheck className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                                              <span>
                                                {isEditingThisRoster
                                                  ? '收合與會名單'
                                                  : '編輯與會名單'}
                                              </span>
                                            </span>
                                            {presetTeachers.length > 0 && (
                                              <span className="font-mono-tabular text-[11px] text-stone-500">
                                                {presetTeachers.length}
                                              </span>
                                            )}
                                          </button>

                                          <div className="my-1 border-t border-stone-100" />

                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              closeMenu();
                                              onClose();
                                              navigateToStandaloneTeacherProxy({
                                                meetingId: meeting.id,
                                                siteSlug: activeSiteSlug,
                                                fromAppPreview: true,
                                              });
                                            }}
                                            className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-emerald-800 hover:bg-emerald-50 flex items-center gap-2.5 transition-colors"
                                          >
                                            <ExternalLink className="w-4 h-4 text-emerald-700 shrink-0" />
                                            <span>開啟現場代簽獨立頁</span>
                                          </button>

                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              closeMenu();
                                              setExpandedQrMeetingId(
                                                isTeacherQrExpanded
                                                  ? null
                                                  : meeting.id,
                                              );
                                            }}
                                            className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 flex items-center justify-between gap-2 transition-colors"
                                          >
                                            <span className="inline-flex items-center gap-2.5">
                                              <QrCode className="w-4 h-4 text-stone-500 shrink-0" />
                                              <span>
                                                {isTeacherQrExpanded
                                                  ? '收合 QR / 網址'
                                                  : 'QR Code / 網址'}
                                              </span>
                                            </span>
                                            {isTeacherQrExpanded && (
                                              <Check className="w-3.5 h-3.5 text-[#1E3A8A] shrink-0" />
                                            )}
                                          </button>

                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              closeMenu();
                                              setActiveNoticeMeeting(meeting);
                                            }}
                                            className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 flex items-center gap-2.5 transition-colors"
                                          >
                                            <FileText className="w-4 h-4 text-stone-500 shrink-0" />
                                            <span>會議通知單</span>
                                          </button>

                                          <button
                                            type="button"
                                            role="menuitem"
                                            disabled={
                                              adminTeacherRoster.length === 0
                                            }
                                            onClick={() => {
                                              closeMenu();
                                              handleOpenPrintablePreview(
                                                meeting,
                                                adminTeacherRoster,
                                                [],
                                              );
                                            }}
                                            className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-2.5 transition-colors"
                                          >
                                            <Printer className="w-4 h-4 text-stone-500 shrink-0" />
                                            <span>匯出 PDF 簽到表</span>
                                          </button>

                                          <button
                                            type="button"
                                            role="menuitem"
                                            disabled={
                                              adminTeacherRoster.length === 0
                                            }
                                            onClick={() => {
                                              closeMenu();
                                              handleExportCsv(
                                                meeting,
                                                adminTeacherRoster,
                                                [],
                                              );
                                            }}
                                            className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-2.5 transition-colors"
                                          >
                                            <Download className="w-4 h-4 text-stone-500 shrink-0" />
                                            <span>下載 CSV 名冊</span>
                                          </button>

                                          {pendingTeacherCount > 0 && (
                                            <button
                                              type="button"
                                              role="menuitem"
                                              disabled={isBatchArchiving}
                                              onClick={() => {
                                                closeMenu();
                                                void handleRequestBatchArchive(
                                                  meeting.title,
                                                  adminTeacherRoster,
                                                  [],
                                                );
                                              }}
                                              className="w-full px-3.5 py-2.5 text-left text-xs font-medium text-amber-900 hover:bg-amber-50 disabled:opacity-40 flex items-center justify-between gap-2 transition-colors"
                                            >
                                              <span className="inline-flex items-center gap-2.5">
                                                <CloudUpload className="w-4 h-4 text-amber-700 shrink-0" />
                                                <span>轉存手寫簽名</span>
                                              </span>
                                              <span className="font-mono-tabular text-[11px] font-semibold">
                                                {pendingTeacherCount}
                                              </span>
                                            </button>
                                          )}
                                        </>,
                                      )}
                                    </div>

                                    {isEditingThisRoster && (
                                      <div className="space-y-2.5 bg-white border border-[#1E3A8A]/25 rounded-xl p-2.5 sm:p-3.5 min-w-0 max-w-full overflow-hidden">
                                        {renderPresetRosterEditorBody({
                                          teachers: editRosterDraft,
                                          setTeachers: setEditRosterDraft,
                                          inputText: editRosterInput,
                                          setInputText: setEditRosterInput,
                                          title: `設定「${meeting.title}」授權參與教師名單`,
                                          subtitle:
                                            '只有列入此名單的教師登入後才能看見本場會議與「會議簽到」入口（可填寫姓名與 Google 信箱精準核對，或開放全體西門教師）。',
                                        })}
                                        <div className="flex flex-wrap items-center justify-end gap-2">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingRosterMeetingId(null);
                                              setEditRosterInput('');
                                              setQuickRosterName('');
                                              setQuickRosterEmail('');
                                              setQuickRosterRole('');
                                            }}
                                            className="px-3 py-1.5 text-xs font-medium text-stone-600 bg-white border border-stone-300 rounded-lg hover:bg-stone-50"
                                          >
                                            取消
                                          </button>
                                          <button
                                            type="button"
                                            disabled={isSavingMeetingRoster}
                                            onClick={() =>
                                              handleSaveMeetingRosterEdit(
                                                meeting,
                                              )
                                            }
                                            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-55 rounded-lg"
                                          >
                                            {isSavingMeetingRoster
                                              ? '儲存名單中...'
                                              : '儲存與會教師名單'}
                                          </button>
                                        </div>
                                      </div>
                                    )}

                                    {isTeacherQrExpanded && (
                                      <div className="bg-[#1E3A8A]/[0.03] border border-[#1E3A8A]/20 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
                                        <div className="w-36 h-36 bg-white border border-stone-200 rounded-xl p-2 flex items-center justify-center shrink-0">
                                          {qrDataUrlByMeeting[
                                            `${activeSiteSlug || 'root'}:teacher:${meeting.id}`
                                          ] ? (
                                            <img
                                              src={
                                                qrDataUrlByMeeting[
                                                  `${activeSiteSlug || 'root'}:teacher:${meeting.id}`
                                                ]
                                              }
                                              alt={`${meeting.title} 教師會議簽到 QR Code`}
                                              className="w-full h-full object-contain"
                                            />
                                          ) : (
                                            <span className="text-[11px] text-stone-400">
                                              產生 QR Code 中...
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex-1 min-w-0 space-y-2.5 text-xs">
                                          <div className="font-bold text-[#1E3A8A] text-sm">
                                            教師社群會議現場掃碼 · 專屬簽到連結
                                          </div>
                                          <p className="text-stone-700 leading-relaxed">
                                            教師掃描此 QR Code 後，系統將導引使用 Google 帳號登入並直接展開本場次手寫簽名板（校外訪客與家長無法檢視此會議）。
                                          </p>
                                          <div className="font-mono-tabular text-[11px] bg-white border border-stone-200 rounded-lg px-2.5 py-1.5 text-stone-600 break-all">
                                            {buildDirectCheckinUrl(
                                              'teacher',
                                              meeting.id,
                                              activeSiteSlug,
                                            )}
                                          </div>
                                          <div className="flex flex-wrap items-center gap-2">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleCopyDirectLink(
                                                  'teacher',
                                                  meeting.id,
                                                )
                                              }
                                              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] rounded-lg hover:bg-[#172554] inline-flex items-center gap-1.5"
                                            >
                                              {copiedLinkMeetingId ===
                                              meeting.id ? (
                                                <Check className="w-3.5 h-3.5" />
                                              ) : (
                                                <Copy className="w-3.5 h-3.5" />
                                              )}
                                              <span>
                                                {copiedLinkMeetingId ===
                                                meeting.id
                                                  ? '已複製直達連結'
                                                  : '複製教師簽到網址'}
                                              </span>
                                            </button>
                                            {qrDataUrlByMeeting[
                                              `${activeSiteSlug || 'root'}:teacher:${meeting.id}`
                                            ] && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleDownloadQrPng(meeting)
                                                }
                                                className="px-3 py-1.5 text-xs font-medium text-[#1E3A8A] bg-white border border-[#1E3A8A]/30 rounded-lg hover:bg-[#1E3A8A]/5 inline-flex items-center gap-1.5"
                                              >
                                                <Download className="w-3.5 h-3.5" />
                                                <span>下載 QR Code 圖檔</span>
                                              </button>
                                            )}
                                          </div>
                                          <div className="pt-2 border-t border-stone-200/80 flex flex-wrap items-center gap-2">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                onClose();
                                                navigateToStandaloneTeacherProxy(
                                                  {
                                                    meetingId: meeting.id,
                                                    siteSlug: activeSiteSlug,
                                                    fromAppPreview: true,
                                                  },
                                                );
                                              }}
                                              className="px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-100 border border-emerald-300 rounded-lg hover:bg-emerald-200/70 inline-flex items-center gap-1.5"
                                            >
                                              <ExternalLink className="w-3.5 h-3.5" />
                                              <span>開啟現場代簽獨立頁</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleCopyDirectLink(
                                                  'teacher-proxy',
                                                  meeting.id,
                                                )
                                              }
                                              className="px-3 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50 inline-flex items-center gap-1.5"
                                            >
                                              {copiedLinkMeetingId ===
                                              `${meeting.id}:proxy` ? (
                                                <Check className="w-3.5 h-3.5" />
                                              ) : (
                                                <Copy className="w-3.5 h-3.5" />
                                              )}
                                              <span>
                                                {copiedLinkMeetingId ===
                                                `${meeting.id}:proxy`
                                                  ? '已複製代簽頁網址'
                                                  : '複製現場代簽網址'}
                                              </span>
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    )}

                                    {renderAdminDetailsEditor(meeting)}

                                    {adminProxyFormMeetingId === meeting.id &&
                                      (() => {
                                        const isManualMode =
                                          parsedPresetEntries.length === 0 ||
                                          Boolean(
                                            proxyManualModeByMeeting[
                                              meeting.id
                                            ],
                                          );
                                        const searchTerm = proxyRosterSearch
                                          .trim()
                                          .toLowerCase();
                                        const filteredUnsigned = searchTerm
                                          ? unsignedEntries.filter(
                                              (e) =>
                                                e.name
                                                  .toLowerCase()
                                                  .includes(searchTerm) ||
                                                e.roleOrNote
                                                  .toLowerCase()
                                                  .includes(searchTerm),
                                            )
                                          : unsignedEntries;

                                        return (
                                          <div className="bg-emerald-50/45 border border-emerald-200 rounded-xl p-3 sm:p-4 space-y-3 text-xs">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                              <div className="font-semibold text-emerald-950 inline-flex items-center gap-1.5">
                                                <PenTool className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                                <span>
                                                  {isManualMode
                                                    ? '手動輸入現場簽到'
                                                    : `點選待簽名教師（${unsignedEntries.length} 位）`}
                                                </span>
                                              </div>
                                              <div className="flex flex-wrap items-center gap-2.5">
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    onClose();
                                                    navigateToStandaloneTeacherProxy(
                                                      {
                                                        meetingId: meeting.id,
                                                        siteSlug: activeSiteSlug,
                                                        fromAppPreview: true,
                                                      },
                                                    );
                                                  }}
                                                  className="text-[11px] font-semibold text-emerald-800 hover:underline inline-flex items-center gap-1"
                                                >
                                                  <ExternalLink className="w-3 h-3" />
                                                  <span>切換至獨立專頁</span>
                                                </button>
                                                {parsedPresetEntries.length >
                                                  0 && (
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      const nextManual =
                                                        !isManualMode;
                                                      setProxyManualModeByMeeting(
                                                        (prev) => ({
                                                          ...prev,
                                                          [meeting.id]:
                                                            nextManual,
                                                        }),
                                                      );
                                                      if (nextManual) {
                                                        setAdminProxyName('');
                                                        setAdminProxyRoleNote(
                                                          '',
                                                        );
                                                      }
                                                    }}
                                                    className="text-[11px] font-medium text-[#1E3A8A] hover:underline"
                                                  >
                                                    {isManualMode
                                                      ? '回名單點選'
                                                      : '手動輸入'}
                                                  </button>
                                                )}
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setAdminProxyFormMeetingId(
                                                      null,
                                                    );
                                                    setProxyLastSuccessBanner(
                                                      null,
                                                    );
                                                  }}
                                                  className="text-[11px] text-stone-500 hover:text-stone-800"
                                                >
                                                  收合
                                                </button>
                                              </div>
                                            </div>

                                            {proxyLastSuccessBanner && (
                                              <div className="px-2.5 py-2 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-950 font-medium flex items-center justify-between gap-2">
                                                <span>
                                                  {proxyLastSuccessBanner}
                                                </span>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setProxyLastSuccessBanner(
                                                      null,
                                                    )
                                                  }
                                                  className="text-emerald-800 hover:underline shrink-0"
                                                >
                                                  關閉
                                                </button>
                                              </div>
                                            )}

                                            {!isManualMode &&
                                              parsedPresetEntries.length > 0 && (
                                                <div className="space-y-2">
                                                  {unsignedEntries.length >
                                                    15 && (
                                                    <div className="relative">
                                                      <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                                      <input
                                                        type="text"
                                                        value={
                                                          proxyRosterSearch
                                                        }
                                                        onChange={(e) =>
                                                          setProxyRosterSearch(
                                                            e.target.value,
                                                          )
                                                        }
                                                        placeholder="搜尋待簽姓名..."
                                                        className="w-full sm:w-56 h-8 pl-8 pr-2.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-600"
                                                      />
                                                    </div>
                                                  )}

                                                  {filteredUnsigned.length >
                                                  0 ? (
                                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                                      {filteredUnsigned.map(
                                                        (entry) => {
                                                          const isSelected =
                                                            adminProxyName.trim() ===
                                                            entry.name;
                                                          return (
                                                            <button
                                                              key={entry.raw}
                                                              type="button"
                                                              onClick={() => {
                                                                setAdminProxyName(
                                                                  entry.name,
                                                                );
                                                                setAdminProxyEmail(
                                                                  entry.email ||
                                                                    '',
                                                                );
                                                                setAdminProxyRoleNote(
                                                                  entry.roleOrNote,
                                                                );
                                                                setAdminProxyNote(
                                                                  '',
                                                                );
                                                                setProxyLastSuccessBanner(
                                                                  null,
                                                                );
                                                              }}
                                                              className={`px-2.5 py-2 rounded-lg border text-left transition-colors flex items-center justify-between gap-1 ${
                                                                isSelected
                                                                  ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                                                                  : 'bg-white text-stone-900 border-stone-200 hover:border-[#1E3A8A]'
                                                              }`}
                                                            >
                                                              <div className="min-w-0 truncate">
                                                                <span className="font-semibold text-xs">
                                                                  {entry.name}
                                                                </span>
                                                                {entry.roleOrNote && (
                                                                  <span
                                                                    className={`block text-[10px] truncate ${
                                                                      isSelected
                                                                        ? 'text-white/80'
                                                                        : 'text-stone-500'
                                                                    }`}
                                                                  >
                                                                    {
                                                                      entry.roleOrNote
                                                                    }
                                                                  </span>
                                                                )}
                                                              </div>
                                                              {isSelected && (
                                                                <Check className="w-3.5 h-3.5 shrink-0" />
                                                              )}
                                                            </button>
                                                          );
                                                        },
                                                      )}
                                                    </div>
                                                  ) : (
                                                    <div className="text-center py-3 text-stone-600 bg-white/70 rounded-lg border border-stone-200">
                                                      {unsignedEntries.length ===
                                                      0
                                                        ? '名單內教師已全數完成簽到！'
                                                        : '找不到符合搜尋的教師'}
                                                    </div>
                                                  )}
                                                </div>
                                              )}

                                            {isManualMode && (
                                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                <input
                                                  type="text"
                                                  maxLength={100}
                                                  value={adminProxyName}
                                                  onChange={(e) =>
                                                    setAdminProxyName(
                                                      e.target.value,
                                                    )
                                                  }
                                                  placeholder="與會教師姓名 *"
                                                  className="h-9 px-2.5 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                                />
                                                <input
                                                  type="text"
                                                  maxLength={120}
                                                  value={adminProxyRoleNote}
                                                  onChange={(e) =>
                                                    setAdminProxyRoleNote(
                                                      e.target.value,
                                                    )
                                                  }
                                                  placeholder="職務 / 年段（選填）"
                                                  className="h-9 px-2.5 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                                                />
                                              </div>
                                            )}

                                            {adminProxyName.trim() && (
                                              <div className="space-y-2.5 pt-1">
                                                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                                  <span className="font-bold text-[#1E3A8A]">
                                                    請「{adminProxyName.trim()}
                                                    」於下方簽名
                                                  </span>
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setAdminProxyFormMeetingId(
                                                        null,
                                                      );
                                                      setExpandedRosterMeetingId(
                                                        meeting.id,
                                                      );
                                                      setAdminLeaveFormMeetingId(
                                                        meeting.id,
                                                      );
                                                      setAdminLeaveName(
                                                        adminProxyName.trim(),
                                                      );
                                                      setAdminLeaveRoleNote(
                                                        adminProxyRoleNote.trim(),
                                                      );
                                                      setAdminLeaveStatus(
                                                        '公假',
                                                      );
                                                      setAdminLeaveNote('');
                                                    }}
                                                    className="text-[11px] font-medium text-amber-800 hover:underline"
                                                  >
                                                    改為登記請假
                                                  </button>
                                                </div>
                                                <SignaturePad
                                                  key={`proxy-pad-${meeting.id}-${adminProxyPadNonce}`}
                                                  onChange={
                                                    setAdminProxySigDataUrl
                                                  }
                                                  signerLabel={adminProxyName.trim()}
                                                />
                                                <div className="flex justify-end gap-2">
                                                  <button
                                                    type="button"
                                                    disabled={
                                                      isSubmittingAdminProxy ||
                                                      !adminProxySigDataUrl
                                                    }
                                                    onClick={() =>
                                                      handleAdminAddProxyAttendanceRecord(
                                                        meeting,
                                                      )
                                                    }
                                                    className="w-full sm:w-auto px-4 py-2 font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg inline-flex items-center justify-center gap-1.5"
                                                  >
                                                    <CheckCircle2 className="w-4 h-4" />
                                                    <span>
                                                      {isSubmittingAdminProxy
                                                        ? '送出中...'
                                                        : `確認「${adminProxyName.trim()}」完成簽到`}
                                                    </span>
                                                  </button>
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })()}

                                    {isRosterExpanded && (
                                      <div className="bg-[#F7F4EE] border border-stone-200 rounded-xl overflow-hidden">
                                        <div className="px-3.5 py-2.5 bg-white/80 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                                          <div className="flex flex-wrap items-center gap-2 font-medium text-stone-700">
                                            <span>出席 {presentCount}</span>
                                            <span className="text-stone-300">
                                              ·
                                            </span>
                                            <span className="text-amber-900">
                                              請假 {leaveCount}
                                            </span>
                                            {parsedPresetEntries.length > 0 && (
                                              <>
                                                <span className="text-stone-300">
                                                  ·
                                                </span>
                                                <span
                                                  className={
                                                    unsignedEntries.length > 0
                                                      ? 'font-semibold text-rose-700'
                                                      : 'font-semibold text-emerald-700'
                                                  }
                                                >
                                                  未簽 {unsignedEntries.length}
                                                </span>
                                              </>
                                            )}
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setAdminProxyFormMeetingId(null);
                                              if (
                                                adminLeaveFormMeetingId ===
                                                meeting.id
                                              ) {
                                                setAdminLeaveFormMeetingId(
                                                  null,
                                                );
                                              } else {
                                                setAdminLeaveFormMeetingId(
                                                  meeting.id,
                                                );
                                                setAdminLeaveStatus('公假');
                                                setAdminLeaveName('');
                                                setAdminLeaveEmail('');
                                                setAdminLeaveRoleNote('');
                                                setAdminLeaveNote('');
                                              }
                                            }}
                                            className="px-2.5 py-1 text-xs font-semibold text-amber-950 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 inline-flex items-center gap-1"
                                          >
                                            <Plus className="w-3.5 h-3.5" />
                                            <span>
                                              {adminLeaveFormMeetingId ===
                                              meeting.id
                                                ? '收合請假'
                                                : '代登請假'}
                                            </span>
                                          </button>
                                        </div>

                                        {adminLeaveFormMeetingId ===
                                          meeting.id && (
                                          <div className="p-3.5 bg-amber-50/50 border-b border-amber-200 space-y-2.5 text-xs">
                                            <div className="font-semibold text-amber-950">
                                              管理員代為登記請假（可點選尚未簽到教師快速帶入）
                                            </div>
                                            {unsignedEntries.length > 0 && (
                                              <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="text-[11px] text-amber-900 font-medium">
                                                  點選教師：
                                                </span>
                                                {unsignedEntries.map((entry) => {
                                                  const picked =
                                                    adminLeaveName.trim() ===
                                                    entry.name;
                                                  return (
                                                    <button
                                                      key={entry.raw}
                                                      type="button"
                                                      onClick={() => {
                                                        setAdminLeaveName(
                                                          entry.name,
                                                        );
                                                        setAdminLeaveEmail(
                                                          entry.email || '',
                                                        );
                                                        setAdminLeaveRoleNote(
                                                          entry.roleOrNote,
                                                        );
                                                      }}
                                                      className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors ${
                                                        picked
                                                          ? 'bg-amber-700 text-white border-amber-700'
                                                          : 'bg-white text-stone-800 border-amber-300 hover:bg-amber-100'
                                                      }`}
                                                    >
                                                      {entry.name}
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            )}
                                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                              <input
                                                type="text"
                                                maxLength={100}
                                                value={adminLeaveName}
                                                onChange={(e) =>
                                                  setAdminLeaveName(
                                                    e.target.value,
                                                  )
                                                }
                                                placeholder="教師姓名 *"
                                                className="h-8 px-2.5 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
                                              />
                                              <select
                                                value={adminLeaveStatus}
                                                onChange={(e) =>
                                                  setAdminLeaveStatus(
                                                    e.target
                                                      .value as Exclude<
                                                      TeacherAttendanceStatus,
                                                      '出席'
                                                    >,
                                                  )
                                                }
                                                className="h-8 px-2.5 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 font-semibold text-amber-950"
                                              >
                                                {TEACHER_LEAVE_STATUS_OPTIONS.map(
                                                  (opt) => (
                                                    <option
                                                      key={opt}
                                                      value={opt}
                                                    >
                                                      {opt}
                                                    </option>
                                                  ),
                                                )}
                                              </select>
                                              <input
                                                type="text"
                                                maxLength={120}
                                                value={adminLeaveRoleNote}
                                                onChange={(e) =>
                                                  setAdminLeaveRoleNote(
                                                    e.target.value,
                                                  )
                                                }
                                                placeholder="職務 / 年段（選填）"
                                                className="h-8 px-2.5 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
                                              />
                                              <input
                                                type="email"
                                                maxLength={200}
                                                value={adminLeaveEmail}
                                                onChange={(e) =>
                                                  setAdminLeaveEmail(
                                                    e.target.value,
                                                  )
                                                }
                                                placeholder="校內信箱（選填）"
                                                className="h-8 px-2.5 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
                                              />
                                              <input
                                                type="text"
                                                maxLength={200}
                                                value={adminLeaveNote}
                                                onChange={(e) =>
                                                  setAdminLeaveNote(
                                                    e.target.value,
                                                  )
                                                }
                                                placeholder="請假備註 / 事由（選填，例如：公派研習、代課教師）"
                                                className="sm:col-span-2 h-8 px-2.5 bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600"
                                              />
                                            </div>
                                            <div className="flex justify-end gap-2">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setAdminLeaveFormMeetingId(
                                                    null,
                                                  )
                                                }
                                                className="px-3 py-1 text-stone-600 bg-white border border-stone-300 rounded-lg hover:bg-stone-50"
                                              >
                                                取消
                                              </button>
                                              <button
                                                type="button"
                                                disabled={
                                                  isSubmittingAdminLeave ||
                                                  !adminLeaveName.trim()
                                                }
                                                onClick={() =>
                                                  handleAdminAddLeaveRecord(
                                                    meeting,
                                                  )
                                                }
                                                className="px-3.5 py-1 font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-50 rounded-lg"
                                              >
                                                {isSubmittingAdminLeave
                                                  ? '登記中...'
                                                  : '確認登記請假'}
                                              </button>
                                            </div>
                                          </div>
                                        )}

                                        {presetTeachers.length > 0 &&
                                          unsignedEntries.length > 0 &&
                                          adminProxyFormMeetingId !==
                                            meeting.id &&
                                          adminLeaveFormMeetingId !==
                                            meeting.id && (
                                            <div className="px-3.5 py-2.5 bg-rose-50/45 border-b border-rose-200/70 space-y-2 text-xs">
                                              <div className="font-semibold text-rose-900">
                                                未簽到（{unsignedEntries.length} 位）
                                              </div>
                                              <div className="flex flex-wrap gap-1.5">
                                                {unsignedEntries.map(
                                                  (entry) => (
                                                    <div
                                                      key={entry.raw}
                                                      className="inline-flex items-center gap-1 bg-white border border-rose-200 rounded-lg pl-2.5 pr-1 py-1 text-xs"
                                                    >
                                                      <span className="font-semibold text-stone-900">
                                                        {entry.name}
                                                      </span>
                                                      <button
                                                        type="button"
                                                        onClick={() => {
                                                          setAdminLeaveFormMeetingId(
                                                            null,
                                                          );
                                                          setAdminProxyFormMeetingId(
                                                            meeting.id,
                                                          );
                                                          setProxyManualModeByMeeting(
                                                            (prev) => ({
                                                              ...prev,
                                                              [meeting.id]:
                                                                false,
                                                            }),
                                                          );
                                                          setAdminProxyName(
                                                            entry.name,
                                                          );
                                                          setAdminProxyEmail(
                                                            entry.email || '',
                                                          );
                                                          setAdminProxyRoleNote(
                                                            entry.roleOrNote,
                                                          );
                                                          setAdminProxyNote('');
                                                          setAdminProxySigDataUrl(
                                                            null,
                                                          );
                                                          setAdminProxyPadNonce(
                                                            (n) => n + 1,
                                                          );
                                                          setProxyLastSuccessBanner(
                                                            null,
                                                          );
                                                        }}
                                                        className="px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded"
                                                      >
                                                        簽名
                                                      </button>
                                                      <button
                                                        type="button"
                                                        onClick={() => {
                                                           setAdminProxyFormMeetingId(
                                                             null,
                                                           );
                                                           setAdminLeaveFormMeetingId(
                                                             meeting.id,
                                                           );
                                                           setAdminLeaveName(
                                                             entry.name,
                                                           );
                                                           setAdminLeaveEmail(
                                                             entry.email || '',
                                                           );
                                                           setAdminLeaveRoleNote(
                                                             entry.roleOrNote,
                                                           );
                                                          setAdminLeaveStatus(
                                                            '公假',
                                                          );
                                                          setAdminLeaveNote('');
                                                        }}
                                                        className="px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded"
                                                      >
                                                        請假
                                                      </button>
                                                    </div>
                                                  ),
                                                )}
                                              </div>
                                            </div>
                                          )}

                                        {adminTeacherRoster.length === 0 ? (
                                          <div className="p-4 text-xs text-stone-500 text-center">
                                            目前尚無教師簽到或請假紀錄。
                                          </div>
                                        ) : (
                                          <div className="overflow-x-auto">
                                            <table className="w-full text-left border-collapse text-xs">
                                              <thead>
                                                <tr className="border-b border-stone-200 text-stone-600 bg-white/60">
                                                  <th className="py-2.5 px-3 font-semibold">
                                                    #
                                                  </th>
                                                  <th className="py-2.5 px-3 font-semibold">
                                                    教師姓名
                                                  </th>
                                                  <th className="py-2.5 px-3 font-semibold">
                                                    信箱
                                                  </th>
                                                  <th className="py-2.5 px-3 font-semibold">
                                                    狀態
                                                  </th>
                                                  <th className="py-2.5 px-3 font-semibold">
                                                    職務與請假備註
                                                  </th>
                                                  <th className="py-2.5 px-3 font-semibold">
                                                    簽名 / 請假別
                                                  </th>
                                                  <th className="py-2.5 px-3 font-semibold">
                                                    簽到 / 登記時間
                                                  </th>
                                                  <th className="py-2.5 px-3 font-semibold text-right">
                                                    管理
                                                  </th>
                                                </tr>
                                              </thead>
                                              <tbody className="divide-y divide-stone-200/70">
                                                {adminTeacherRoster.map(
                                                  (rec, idx) => {
                                                    const recStatus =
                                                      normalizeTeacherAttendanceStatus(
                                                        rec.attendanceStatus,
                                                      );
                                                    const recIsLeave =
                                                      isTeacherOnLeaveStatus(
                                                        recStatus,
                                                      );
                                                    const noteSummary = [
                                                      rec.roleOrNote,
                                                      rec.leaveNote,
                                                    ]
                                                      .filter((v) =>
                                                        Boolean(v && v.trim()),
                                                      )
                                                      .join('｜');

                                                    return (
                                                      <tr
                                                        key={rec.id}
                                                        className="bg-white/50"
                                                      >
                                                        <td className="py-2 px-3 font-mono-tabular text-stone-500">
                                                          {idx + 1}
                                                        </td>
                                                        <td className="py-2 px-3 font-medium text-stone-900">
                                                          {rec.userName}
                                                        </td>
                                                        <td className="py-2 px-3 font-mono-tabular text-stone-600">
                                                          {rec.userEmail || (
                                                            <span className="text-stone-400">
                                                              {recIsLeave
                                                                ? '（管理員代登）'
                                                                : '（現場協助簽到）'}
                                                            </span>
                                                          )}
                                                        </td>
                                                        <td className="py-2 px-3 whitespace-nowrap">
                                                          <span
                                                            className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded-md border ${getAttendanceBadgeClasses(recStatus)}`}
                                                          >
                                                            {recStatus}
                                                          </span>
                                                        </td>
                                                        <td className="py-2 px-3 text-stone-700">
                                                          {noteSummary || '—'}
                                                        </td>
                                                        <td className="py-2 px-3">
                                                          {isValidSignatureDataUrl(
                                                            rec.signatureDataUrl,
                                                          ) ? (
                                                            <div className="inline-flex bg-white border border-stone-200 rounded px-2 py-1">
                                                              <SignatureImage
                                                                src={
                                                                  rec.signatureDataUrl
                                                                }
                                                                alt={`${rec.userName}親筆簽名`}
                                                                className="h-9 w-24 object-contain"
                                                              />
                                                            </div>
                                                          ) : recIsLeave ? (
                                                            <span className="text-[11px] font-medium text-amber-800">
                                                              請假免簽名
                                                            </span>
                                                          ) : (
                                                            <span className="text-[11px] text-stone-400">
                                                              未附簽名
                                                            </span>
                                                          )}
                                                        </td>
                                                        <td className="py-2 px-3 font-mono-tabular text-stone-600 whitespace-nowrap">
                                                          {formatDateTime(
                                                            rec.checkedInAtMs,
                                                          )}
                                                        </td>
                                                        <td className="py-2 px-3 text-right whitespace-nowrap">
                                                          {confirmDeleteTeacherCheckinId ===
                                                          rec.id ? (
                                                            <span className="inline-flex items-center gap-1.5">
                                                              <button
                                                                type="button"
                                                                onClick={() =>
                                                                  handleDeleteTeacherCheckin(
                                                                    rec,
                                                                  )
                                                                }
                                                                className="text-red-700 font-semibold hover:underline"
                                                              >
                                                                確認移除
                                                              </button>
                                                              <button
                                                                type="button"
                                                                onClick={() =>
                                                                  setConfirmDeleteTeacherCheckinId(
                                                                    null,
                                                                  )
                                                                }
                                                                className="text-stone-500 hover:underline"
                                                              >
                                                                取消
                                                              </button>
                                                            </span>
                                                          ) : (
                                                            <button
                                                              type="button"
                                                              onClick={() =>
                                                                setConfirmDeleteTeacherCheckinId(
                                                                  rec.id,
                                                                )
                                                              }
                                                              className="text-stone-400 hover:text-red-700"
                                                              aria-label={`移除 ${rec.userName} 紀錄`}
                                                            >
                                                              <Trash2 className="w-3.5 h-3.5" />
                                                            </button>
                                                          )}
                                                        </td>
                                                      </tr>
                                                    );
                                                  },
                                                )}
                                              </tbody>
                                            </table>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 2: Personal Teacher Check-in History */}
              {activeTab === 'my-history' && (
                <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
                  {activeMyCheckins.length === 0 ? (
                    <div className="p-8 text-center text-sm text-stone-500">
                      您目前尚無任何教師會議簽到或請假紀錄。
                    </div>
                  ) : (
                    <div className="divide-y divide-stone-100">
                      {activeMyCheckins.map((item) => {
                        const itemStatus = normalizeTeacherAttendanceStatus(
                          item.attendanceStatus,
                        );
                        const itemIsLeave = isTeacherOnLeaveStatus(itemStatus);
                        return (
                          <div
                            key={item.id}
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-stone-950 truncate">
                                  {item.meetingTitle}
                                </span>
                                <span
                                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border shrink-0 ${getAttendanceBadgeClasses(itemStatus)}`}
                                >
                                  {itemStatus}
                                </span>
                              </div>
                              <div className="text-xs text-stone-600">
                                姓名：{item.userName}
                                {item.roleOrNote
                                  ? ` · 職務：${item.roleOrNote}`
                                  : ''}
                                {item.leaveNote
                                  ? ` · 備註：${item.leaveNote}`
                                  : ''}
                              </div>
                              <div
                                className={`text-xs font-mono-tabular font-medium ${
                                  itemIsLeave
                                    ? 'text-amber-800'
                                    : 'text-emerald-800'
                                }`}
                              >
                                {itemIsLeave ? `已登記 ${itemStatus}` : '已簽到'}{' '}
                                · {formatDateTime(item.checkedInAtMs)}
                              </div>
                            </div>
                            {isValidSignatureDataUrl(item.signatureDataUrl) ? (
                              <div className="shrink-0 bg-[#FBF9F5] border border-stone-200 rounded-lg px-2.5 py-1.5 self-start sm:self-center">
                                <SignatureImage
                                  src={item.signatureDataUrl}
                                  alt={`${item.userName}親筆簽名`}
                                  className="h-10 w-28 object-contain"
                                />
                              </div>
                            ) : itemIsLeave ? (
                              <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1 shrink-0 self-start sm:self-center">
                                請假免簽名（{itemStatus}）
                              </span>
                            ) : (
                              <span className="text-[11px] text-stone-400 shrink-0">
                                早期無簽名檔紀錄
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 3: Admin Create Teacher Meeting Session */}
              {activeTab === 'admin' && isTeacherAdmin && (() => {
                const isAllTeachersActive =
                  !showCreateCustomRoster &&
                  newPresetTeachers.length === 1 &&
                  parsePresetTeacherEntry(newPresetTeachers[0]).email ===
                    '*@hmes.tp.edu.tw';
                const hasCustomTeacherWindow = Boolean(
                  newCheckinStartLocal.trim() || newCheckinEndLocal.trim(),
                );
                const teacherTimingMode: 'paused' | 'unlimited' | 'custom' =
                  !newIsOpen
                    ? 'paused'
                    : showCreateCustomWindow || hasCustomTeacherWindow
                      ? 'custom'
                      : 'unlimited';

                return (
                  <form
                    onSubmit={handleCreateSession}
                    className="bg-white border border-stone-200 rounded-xl p-4 sm:p-6 space-y-4 min-w-0 max-w-full overflow-hidden"
                  >
                    <div className="border-b border-stone-100 pb-3 min-w-0">
                      <h3 className="font-editorial text-base font-bold text-stone-950">
                        建立教師會議簽到
                      </h3>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 min-w-0">
                      <div className="sm:col-span-2 min-w-0 space-y-1">
                        <label className="block text-xs font-semibold text-stone-800">
                          會議名稱 *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={160}
                          value={newTitle}
                          onChange={(e) => setNewTitle(e.target.value)}
                          placeholder="例如：數學領域期初共備會議"
                          className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-stone-800">
                          會議日期與時間 *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={40}
                          value={newDate}
                          onChange={(e) => setNewDate(e.target.value)}
                          placeholder="2026-12-23 13:30"
                          className="w-full px-3.5 py-2 text-sm font-mono-tabular border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-stone-800">
                          地點
                        </label>
                        <input
                          type="text"
                          maxLength={160}
                          value={newLocation}
                          onChange={(e) => setNewLocation(e.target.value)}
                          placeholder="例如：會議室 / Google Meet"
                          className="w-full px-3.5 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className="block text-xs font-semibold text-stone-800">
                        與會教師名單
                      </span>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setNewPresetTeachers([
                              '全體西門教師｜*@hmes.tp.edu.tw',
                            ]);
                            setShowCreateCustomRoster(false);
                          }}
                          className={`px-3 py-2.5 rounded-lg border font-medium text-center transition-colors ${
                            isAllTeachersActive
                              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                              : 'bg-white text-stone-700 border-stone-300 hover:border-[#1E3A8A]'
                          }`}
                        >
                          全體西門教師
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (isAllTeachersActive) {
                              setNewPresetTeachers([]);
                            }
                            setShowCreateCustomRoster((prev) => !prev);
                          }}
                          className={`px-3 py-2.5 rounded-lg border font-medium text-center transition-colors ${
                            showCreateCustomRoster || !isAllTeachersActive
                              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                              : 'bg-white text-stone-700 border-stone-300 hover:border-[#1E3A8A]'
                          }`}
                        >
                          指定教師名單
                          {!isAllTeachersActive && newPresetTeachers.length > 0
                            ? ` (${newPresetTeachers.length})`
                            : ''}
                        </button>
                      </div>

                      {(showCreateCustomRoster || !isAllTeachersActive) &&
                        renderPresetRosterEditorBody({
                          teachers: newPresetTeachers,
                          setTeachers: setNewPresetTeachers,
                          inputText: newPresetTeacherInput,
                          setInputText: setNewPresetTeacherInput,
                          title: '與會教師名單',
                          subtitle: '',
                        })}
                    </div>

                    <div className="space-y-2">
                      <span className="block text-xs font-semibold text-stone-800">
                        簽到開放方式
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setNewIsOpen(true);
                            setNewCheckinStartLocal('');
                            setNewCheckinEndLocal('');
                            setShowCreateCustomWindow(false);
                          }}
                          className={`px-3 py-2.5 rounded-lg border font-medium text-center transition-colors ${
                            teacherTimingMode === 'unlimited'
                              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                              : 'bg-white text-stone-700 border-stone-300 hover:border-[#1E3A8A]'
                          }`}
                        >
                          立即開放
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const startMs =
                              parseMeetingDateLabelToMs(newDate) ?? Date.now();
                            setNewIsOpen(true);
                            setNewCheckinStartLocal(
                              toDateTimeLocalValue(startMs),
                            );
                            setNewCheckinEndLocal(
                              toDateTimeLocalValue(startMs + 2 * 60 * 60 * 1000),
                            );
                            setShowCreateCustomWindow(true);
                          }}
                          className={`px-3 py-2.5 rounded-lg border font-medium text-center transition-colors ${
                            teacherTimingMode === 'custom'
                              ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                              : 'bg-white text-stone-700 border-stone-300 hover:border-[#1E3A8A]'
                          }`}
                        >
                          依會議時間（2 小時）
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setNewIsOpen(false);
                            setShowCreateCustomWindow(false);
                          }}
                          className={`px-3 py-2.5 rounded-lg border font-medium text-center transition-colors ${
                            teacherTimingMode === 'paused'
                              ? 'bg-amber-700 text-white border-amber-700'
                              : 'bg-white text-stone-700 border-stone-300 hover:border-amber-600'
                          }`}
                        >
                          稍後再開
                        </button>
                      </div>

                      {teacherTimingMode === 'custom' && (
                        <div className="bg-[#FBF9F5] border border-stone-200 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="block text-[11px] font-medium text-stone-600">
                              開放開始時間
                            </label>
                            <input
                              type="datetime-local"
                              value={newCheckinStartLocal}
                              onChange={(e) =>
                                setNewCheckinStartLocal(e.target.value)
                              }
                              className="w-full h-9 px-3 text-xs font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[11px] font-medium text-stone-600">
                              截止時間
                            </label>
                            <input
                              type="datetime-local"
                              value={newCheckinEndLocal}
                              onChange={(e) =>
                                setNewCheckinEndLocal(e.target.value)
                              }
                              className="w-full h-9 px-3 text-xs font-mono-tabular bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-stone-800">
                        議程摘要／備註（選填）
                      </label>
                      <textarea
                        rows={2}
                        maxLength={1000}
                        value={newAgenda}
                        onChange={(e) => setNewAgenda(e.target.value)}
                        placeholder="輸入本次會議討論議題或注意事項..."
                        className="w-full px-3 py-2 text-xs sm:text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                    </div>

                    <div className="flex justify-end pt-1">
                      <button
                        type="submit"
                        disabled={isCreatingSession || !newTitle.trim()}
                        className="w-full sm:w-auto px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-xl transition-colors"
                      >
                        {isCreatingSession
                          ? '建立場次中...'
                          : newIsOpen
                            ? '建立並開放教師會議'
                            : '先建立場次（暫不開放）'}
                      </button>
                    </div>
                  </form>
                );
              })()}
            </>
          )}
        </div>
      </div>

      {previewRoster &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="printable-attendance-sheet-portal"
            className="fixed inset-0 z-[70] overflow-y-auto bg-stone-950/75 backdrop-blur-xs p-3 sm:p-6 flex flex-col items-center"
            role="dialog"
            aria-modal="true"
            aria-label="簽名簽到表預覽與列印"
            onClick={() => setPreviewRoster(null)}
          >
            <div
              className="no-print w-full max-w-4xl bg-white border border-stone-200 rounded-xl shadow-lg p-3.5 sm:p-4 mb-4 space-y-2.5 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1E3A8A]">
                    {previewRoster.meeting.audience === 'parent'
                      ? '學校日家長 · 含親自手寫簽名 A4 簽到表預覽'
                      : '教師社群會議 · 含親自手寫簽名 A4 簽到表預覽'}
                  </div>
                  <div className="text-sm font-bold text-stone-950 truncate">
                    {previewRoster.meeting.title}（
                    {previewRoster.meeting.audience === 'parent'
                      ? previewRoster.parentCheckins.length
                      : previewRoster.teacherCheckins.length}{' '}
                    人）
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isGeneratingPdf}
                    onClick={handleDownloadRealPdf}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#172554] disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {isGeneratingPdf ? '正在產生 PDF...' : '直接下載 PDF 檔'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleNativePrintSheet}
                    className="px-3.5 py-2 text-xs font-semibold text-stone-800 bg-[#F7F4EE] border border-stone-300 hover:bg-stone-200/70 rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#1E3A8A]" />
                    <span>系統列印 / 另存 PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadOfflineHtml}
                    className="px-3 py-2 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg inline-flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>下載 HTML</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPreviewRoster(null)}
                    aria-label="關閉預覽"
                    className="p-2 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {(pdfNotice || readyPdfDownload) && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 text-emerald-950 rounded-lg px-3 py-2 text-xs">
                  <span>{pdfNotice}</span>
                  {readyPdfDownload && (
                    <a
                      href={readyPdfDownload.url}
                      download={readyPdfDownload.filename}
                      className="px-2.5 py-1 bg-[#1E3A8A] text-white font-semibold rounded-md hover:bg-[#172554] shrink-0"
                    >
                      手動下載 PDF 檔
                    </a>
                  )}
                </div>
              )}
            </div>

            <div
              id="printable-attendance-sheet-card"
              className="w-full max-w-4xl bg-white border border-stone-200 rounded-xl shadow-xl p-5 sm:p-8 space-y-5 text-stone-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-1.5 border-b border-stone-200 pb-4">
                <div className="text-xs font-bold tracking-wider text-[#1E3A8A]">
                  {previewRoster.meeting.audience === 'parent'
                    ? `${displaySiteOrg} · 學校日／親師活動家長出席簽到表`
                    : `${displaySiteOrg} · 會議出席簽到表`}
                </div>
                <h2 className="font-editorial text-xl sm:text-2xl font-bold text-stone-950">
                  {previewRoster.meeting.title}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-[#FAF8F5] border border-stone-200 rounded-lg p-3.5 text-stone-700">
                <div>
                  <strong className="text-stone-900">學年度：</strong>
                  {previewRoster.meeting.academicYear}
                </div>
                <div>
                  <strong className="text-stone-900">活動時間：</strong>
                  {previewRoster.meeting.meetingDate}
                </div>
                <div>
                  <strong className="text-stone-900">地點：</strong>
                  {previewRoster.meeting.location || displaySiteOrg}
                </div>
                <div>
                  <strong className="text-stone-900">簽到統計：</strong>
                  {previewRoster.meeting.audience === 'parent'
                    ? `${previewRoster.parentCheckins.length} 位家長`
                    : (() => {
                        const leaveCounts: Record<string, number> = {};
                        let leaveTotal = 0;
                        for (const rec of previewRoster.teacherCheckins) {
                          const st = normalizeTeacherAttendanceStatus(
                            rec.attendanceStatus,
                          );
                          if (isTeacherOnLeaveStatus(st)) {
                            leaveTotal += 1;
                            leaveCounts[st] = (leaveCounts[st] ?? 0) + 1;
                          }
                        }
                        const presentTotal =
                          previewRoster.teacherCheckins.length - leaveTotal;
                        const breakdown = Object.entries(leaveCounts)
                          .map(([k, v]) => `${k} ${v}`)
                          .join('、');
                        return leaveTotal > 0
                          ? `${previewRoster.teacherCheckins.length} 位教師（出席 ${presentTotal}・請假 ${leaveTotal}${breakdown ? `：${breakdown}` : ''}）`
                          : `${previewRoster.teacherCheckins.length} 位教師（全數出席）`;
                      })()}
                </div>
              </div>

              <div className="overflow-x-auto">
                {previewRoster.meeting.audience === 'parent' ? (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F5F2EB] text-stone-800">
                        <th className="border border-stone-300 py-2.5 px-2.5 text-center w-10">
                          #
                        </th>
                        <th className="border border-stone-300 py-2.5 px-3">
                          學生班級 / 姓名
                        </th>
                        <th className="border border-stone-300 py-2.5 px-3">
                          家長姓名
                        </th>
                        <th className="border border-stone-300 py-2.5 px-3">
                          關係 / 備註
                        </th>
                        <th className="border border-stone-300 py-2.5 px-3 text-center w-40">
                          親自手寫簽名
                        </th>
                        <th className="border border-stone-300 py-2.5 px-3">
                          簽到時間
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewRoster.parentCheckins.map((rec, idx) => (
                        <tr key={rec.id}>
                          <td className="border border-stone-300 py-2 px-2.5 text-center font-mono-tabular text-stone-600">
                            {idx + 1}
                          </td>
                          <td className="border border-stone-300 py-2 px-3 font-semibold text-stone-950">
                            {rec.studentClassAndSeat}
                          </td>
                          <td className="border border-stone-300 py-2 px-3 font-semibold text-stone-900">
                            {rec.parentName}
                          </td>
                          <td className="border border-stone-300 py-2 px-3 text-stone-700">
                            {rec.relationshipOrNote || '—'}
                          </td>
                          <td className="border border-stone-300 py-1.5 px-2 text-center bg-white">
                            {isValidSignatureDataUrl(rec.signatureDataUrl) ? (
                              <SignatureImage
                                src={rec.signatureDataUrl}
                                resolvedSrc={
                                  resolvedPreviewSheetSigs[rec.signatureDataUrl]
                                }
                                alt={`${rec.parentName}親筆簽名`}
                                className="h-12 w-32 object-contain mx-auto"
                              />
                            ) : (
                              <span className="text-[11px] text-stone-400">
                                （未附簽名）
                              </span>
                            )}
                          </td>
                          <td className="border border-stone-300 py-2 px-3 font-mono-tabular text-stone-600 whitespace-nowrap">
                            {formatDateTime(rec.checkedInAtMs)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F5F2EB] text-stone-800">
                        <th className="border border-stone-300 py-2.5 px-2.5 text-center w-10">
                          #
                        </th>
                        <th className="border border-stone-300 py-2.5 px-3">
                          教師姓名
                        </th>
                        <th className="border border-stone-300 py-2.5 px-3">
                          教師帳號信箱
                        </th>
                        <th className="border border-stone-300 py-2.5 px-3">
                          狀態 / 職務與請假備註
                        </th>
                        <th className="border border-stone-300 py-2.5 px-3 text-center w-40">
                          簽名 / 請假別
                        </th>
                        <th className="border border-stone-300 py-2.5 px-3">
                          簽到時間
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewRoster.teacherCheckins.map((rec, idx) => {
                        const status = normalizeTeacherAttendanceStatus(
                          rec.attendanceStatus,
                        );
                        const isLeave = isTeacherOnLeaveStatus(status);
                        const noteParts = [
                          status,
                          rec.roleOrNote.trim(),
                          rec.leaveNote.trim(),
                        ].filter(Boolean);
                        return (
                          <tr
                            key={rec.id}
                            className={isLeave ? 'bg-amber-50/70' : undefined}
                          >
                            <td className="border border-stone-300 py-2 px-2.5 text-center font-mono-tabular text-stone-600">
                              {idx + 1}
                            </td>
                            <td className="border border-stone-300 py-2 px-3 font-semibold text-stone-950">
                              {rec.userName}
                            </td>
                            <td className="border border-stone-300 py-2 px-3 font-mono-tabular text-stone-600 break-all">
                              {rec.userEmail || '（管理員代登）'}
                            </td>
                            <td className="border border-stone-300 py-2 px-3 text-stone-700">
                              {noteParts.join('｜') || '—'}
                            </td>
                            <td className="border border-stone-300 py-1.5 px-2 text-center bg-white">
                              {isValidSignatureDataUrl(rec.signatureDataUrl) ? (
                                <SignatureImage
                                  src={rec.signatureDataUrl}
                                  resolvedSrc={
                                    resolvedPreviewSheetSigs[rec.signatureDataUrl]
                                  }
                                  alt={`${rec.userName}親筆簽名`}
                                  className="h-12 w-32 object-contain mx-auto"
                                />
                              ) : isLeave ? (
                                <span className="inline-block px-2 py-0.5 text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-md">
                                  請假：{status}
                                </span>
                              ) : (
                                <span className="text-[11px] text-stone-400">
                                  （未附簽名）
                                </span>
                              )}
                            </td>
                            <td className="border border-stone-300 py-2 px-3 font-mono-tabular text-stone-600 whitespace-nowrap">
                              {formatDateTime(rec.checkedInAtMs)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              {previewRoster.meeting.audience !== 'parent' && (
                <div className="pt-2 avoid-break">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F5F2EB] text-stone-900">
                        <th className="w-1/3 border border-stone-300 py-2 px-3 text-center font-bold">
                          教學組長
                        </th>
                        <th className="w-1/3 border border-stone-300 py-2 px-3 text-center font-bold">
                          教務主任
                        </th>
                        <th className="w-1/3 border border-stone-300 py-2 px-3 text-center font-bold">
                          校長
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="h-20 border border-stone-300 bg-white" />
                        <td className="h-20 border border-stone-300 bg-white" />
                        <td className="h-20 border border-stone-300 bg-white" />
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )}

      <MeetingNoticeModal
        meeting={activeNoticeMeeting}
        posts={posts}
        onOpenLinkedPost={onOpenLinkedPost}
        onClose={() => setActiveNoticeMeeting(null)}
      />
    </div>
  );
};
