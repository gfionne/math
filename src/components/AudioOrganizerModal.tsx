import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  Download,
  FileAudio,
  FileText,
  ListChecks,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {auth} from '../services/googleAuth';

export type AudioOrganizeScenario =
  | 'meeting'
  | 'observation'
  | 'workshop'
  | 'classroom';

export interface AudioOrganizedPayload {
  title: string;
  category: string;
  summary: string;
  contentMarkdown: string;
  transcript: string;
  keyHighlights: string[];
  actionItems: string[];
  scenario: AudioOrganizeScenario;
}

interface AudioOrganizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeSiteSlug?: string | null;
  targetKind?: 'post' | 'resource';
  applyButtonLabel?: string;
  initialScenario?: AudioOrganizeScenario;
  initialContextHint?: string;
  onApplyToPost: (payload: AudioOrganizedPayload) => void;
  onApplyToResource?: (payload: AudioOrganizedPayload) => void;
  disableEscapeClose?: boolean;
}

interface ServerOrganizedResult {
  suggestedTitle: string;
  suggestedCategory: string;
  summary: string;
  keyHighlights: string[];
  actionItems: string[];
  organizedMarkdown: string;
}

type InputTab = 'record' | 'upload' | 'text';
type OutputTab = 'organized' | 'transcript';
type RecordingState = 'idle' | 'recording' | 'paused' | 'recorded';

interface UploadedAudioItem {
  id: string;
  file: File;
  mimeType: string;
  objectUrl: string;
}

const UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024;
const WAVEFORM_BAR_COUNT = 28;

const SCENARIO_OPTIONS: Array<{
  id: AudioOrganizeScenario;
  label: string;
  desc: string;
}> = [
  {
    id: 'meeting',
    label: '領域共備會議',
    desc: '聚焦議題討論、教材共識與後續分工',
  },
  {
    id: 'observation',
    label: '公開觀議課',
    desc: '整理說課脈絡、學生表現與議課建議',
  },
  {
    id: 'workshop',
    label: '研習講座筆記',
    desc: '提煉講師案例、核心理念與教室實作',
  },
  {
    id: 'classroom',
    label: '課堂教學實錄',
    desc: '記錄師生對話亮點、迷思釐清與省思',
  },
];

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function resolveFileAudioMime(file: File): string | null {
  const rawType = (file.type || '').split(';')[0].trim().toLowerCase();
  if (
    rawType &&
    (rawType.startsWith('audio/') ||
      rawType === 'video/webm' ||
      rawType === 'video/mp4')
  ) {
    return rawType === 'video/mp4' ? 'audio/mp4' : rawType;
  }
  const ext = (file.name.split('.').pop() || '').trim().toLowerCase();
  const extMap: Record<string, string> = {
    mp3: 'audio/mp3',
    mpeg: 'audio/mp3',
    mpga: 'audio/mp3',
    m4a: 'audio/mp4',
    mp4: 'audio/mp4',
    wav: 'audio/wav',
    webm: 'audio/webm',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    aac: 'audio/aac',
    flac: 'audio/flac',
  };
  return extMap[ext] ?? null;
}

async function parseJsonApiResponse<T extends {error?: string}>(
  res: Response,
  fallbackError: string,
): Promise<T> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        `後端 AI 整理回應逾時或暫時無法連線（HTTP ${res.status}），請再點一次「轉錄並 AI 整理重點」重試。`,
      );
    }
    if (res.status >= 500) {
      throw new Error(
        `後端 AI 整理服務發生錯誤（HTTP ${res.status}），請稍後再試或重新整理頁面。`,
      );
    }
    throw new Error(
      '目前網頁環境未連接後端 AI 整理服務（靜態網頁僅提供瀏覽；請於 AI Studio 預覽或全端伺服器環境中使用「錄音整理工作室」）。',
    );
  }
  const data = (await res.json().catch(() => null)) as T | null;
  if (!data || typeof data !== 'object') {
    throw new Error(fallbackError);
  }
  if (!res.ok) {
    throw new Error(data.error || fallbackError);
  }
  return data;
}

function pickSupportedRecorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // ignore unsupported check errors
    }
  }
  return undefined;
}

function renderInlineEmphasis(line: string): React.ReactNode {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-stone-950">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const SafeMarkdownPreview: React.FC<{markdown: string}> = ({markdown}) => {
  const blocks = useMemo(() => {
    const lines = (markdown || '').replace(/\r\n/g, '\n').split('\n');
    const nodes: React.ReactNode[] = [];
    let listItems: {ordered: boolean; items: string[]} | null = null;
    let keyIdx = 0;

    const flushList = () => {
      if (!listItems) return;
      const current = listItems;
      listItems = null;
      if (current.ordered) {
        nodes.push(
          <ol
            key={`ol-${keyIdx++}`}
            className="list-decimal pl-5 space-y-1.5 text-sm text-stone-800 leading-relaxed"
          >
            {current.items.map((item, i) => (
              <li key={i}>{renderInlineEmphasis(item)}</li>
            ))}
          </ol>,
        );
      } else {
        nodes.push(
          <ul
            key={`ul-${keyIdx++}`}
            className="list-disc pl-5 space-y-1.5 text-sm text-stone-800 leading-relaxed"
          >
            {current.items.map((item, i) => (
              <li key={i}>{renderInlineEmphasis(item)}</li>
            ))}
          </ul>,
        );
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        flushList();
        continue;
      }
      if (line.startsWith('### ')) {
        flushList();
        nodes.push(
          <h4
            key={`h4-${keyIdx++}`}
            className="font-editorial text-sm sm:text-base font-bold text-stone-950 pt-2"
          >
            {renderInlineEmphasis(line.slice(4).trim())}
          </h4>,
        );
        continue;
      }
      if (line.startsWith('## ')) {
        flushList();
        nodes.push(
          <h3
            key={`h3-${keyIdx++}`}
            className="font-editorial text-base sm:text-lg font-bold text-stone-950 pt-3 pb-1 border-b border-stone-200"
          >
            {renderInlineEmphasis(line.slice(3).trim())}
          </h3>,
        );
        continue;
      }
      if (line.startsWith('# ')) {
        flushList();
        nodes.push(
          <h2
            key={`h2-${keyIdx++}`}
            className="font-editorial text-lg sm:text-xl font-bold text-stone-950 pt-2"
          >
            {renderInlineEmphasis(line.slice(2).trim())}
          </h2>,
        );
        continue;
      }
      if (line.startsWith('> ')) {
        flushList();
        nodes.push(
          <blockquote
            key={`bq-${keyIdx++}`}
            className="pl-3.5 py-1 border-l-2 border-[var(--site-primary)] text-sm text-stone-700 bg-[#F7F4EE] rounded-r-lg pr-3"
          >
            {renderInlineEmphasis(line.slice(2).trim())}
          </blockquote>,
        );
        continue;
      }
      const ulMatch = line.match(/^[-*]\s+(.+)$/);
      if (ulMatch) {
        if (listItems && listItems.ordered) flushList();
        if (!listItems) listItems = {ordered: false, items: []};
        listItems.items.push(ulMatch[1]);
        continue;
      }
      const olMatch = line.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (listItems && !listItems.ordered) flushList();
        if (!listItems) listItems = {ordered: true, items: []};
        listItems.items.push(olMatch[1]);
        continue;
      }
      flushList();
      nodes.push(
        <p
          key={`p-${keyIdx++}`}
          className="text-sm text-stone-800 leading-relaxed"
        >
          {renderInlineEmphasis(line)}
        </p>,
      );
    }

    flushList();
    return nodes;
  }, [markdown]);

  if (!markdown.trim()) {
    return (
      <p className="text-sm text-stone-400">尚未產生整理後的正文內容。</p>
    );
  }

  return <div className="space-y-3">{blocks}</div>;
};

export const AudioOrganizerModal: React.FC<AudioOrganizerModalProps> = ({
  isOpen,
  onClose,
  activeSiteSlug = null,
  targetKind = 'post',
  applyButtonLabel,
  initialScenario = 'meeting',
  initialContextHint = '',
  onApplyToPost,
  onApplyToResource,
  disableEscapeClose = false,
}) => {
  const [inputTab, setInputTab] = useState<InputTab>('record');
  const [outputTab, setOutputTab] = useState<OutputTab>('organized');
  const [scenario, setScenario] =
    useState<AudioOrganizeScenario>(initialScenario);
  const [contextHint, setContextHint] = useState(initialContextHint);

  // Live microphone recording state
  const [recordingState, setRecordingState] = useState<RecordingState>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [waveformBars, setWaveformBars] = useState<number[]>(() =>
    Array.from({length: WAVEFORM_BAR_COUNT}, () => 8),
  );
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedMime, setRecordedMime] = useState<string>('audio/webm');
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);

  // Uploaded audio files queue (supports 2+ files with no file size limit)
  const [uploadedItems, setUploadedItems] = useState<UploadedAudioItem[]>([]);
  const uploadedItemsRef = useRef<UploadedAudioItem[]>([]);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Direct text input & AI outputs
  const [transcript, setTranscript] = useState('');
  const [organized, setOrganized] = useState<ServerOrganizedResult | null>(null);
  const [isEditingMarkdown, setIsEditingMarkdown] = useState(false);
  const [includeTranscriptAppendix, setIncludeTranscriptAppendix] =
    useState(false);

  // Processing & feedback state
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingMessage, setProcessingMessage] = useState<string | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null);

  // Hardware & timer refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const transcriptTextAreaRef = useRef<HTMLTextAreaElement>(null);
  const outputSectionRef = useRef<HTMLElement>(null);
  const inlineErrorRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);

  const releaseRecordingResources = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current) {
      try {
        if (mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore recorder stop errors
      }
      mediaRecorderRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    analyserRef.current = null;
  }, []);

  useEffect(() => {
    if (!isOpen) {
      releaseRecordingResources();
      return;
    }
    setScenario(initialScenario);
    if (initialContextHint) {
      setContextHint(initialContextHint);
    }
    setErrorMessage(null);
    setSuccessMessage(null);
  }, [
    isOpen,
    initialScenario,
    initialContextHint,
    releaseRecordingResources,
  ]);

  useEffect(() => {
    return () => {
      releaseRecordingResources();
    };
  }, [releaseRecordingResources]);

  useEffect(() => {
    return () => {
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl]);

  useEffect(() => {
    uploadedItemsRef.current = uploadedItems;
  }, [uploadedItems]);

  useEffect(() => {
    return () => {
      for (const item of uploadedItemsRef.current) {
        URL.revokeObjectURL(item.objectUrl);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen || disableEscapeClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (recordingState === 'recording' || recordingState === 'paused') {
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, disableEscapeClose, recordingState, onClose]);

  const startWaveformLoop = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const dataArray = new Uint8Array(analyser.frequencyBinCount);

    const tick = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getByteFrequencyData(dataArray);
      const step = Math.max(
        1,
        Math.floor(dataArray.length / WAVEFORM_BAR_COUNT),
      );
      const nextBars: number[] = [];
      for (let i = 0; i < WAVEFORM_BAR_COUNT; i++) {
        const val = dataArray[i * step] ?? 0;
        nextBars.push(Math.max(10, Math.min(100, Math.round((val / 255) * 100))));
      }
      setWaveformBars(nextBars);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const handleStartRecording = async () => {
    setErrorMessage(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMessage(
        '目前瀏覽器環境不支援即時麥克風錄音，請切換至「上傳音訊檔」分頁選擇手機或電腦的錄音檔案。',
      );
      return;
    }

    try {
      releaseRecordingResources();
      if (recordedUrl) {
        URL.revokeObjectURL(recordedUrl);
        setRecordedUrl(null);
      }
      setRecordedBlob(null);
      setElapsedSeconds(0);
      recordedChunksRef.current = [];

      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      mediaStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext?: typeof AudioContext})
          .webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        audioContextRef.current = ctx;
        analyserRef.current = analyser;
        startWaveformLoop();
      }

      const preferredMime = pickSupportedRecorderMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, {mimeType: preferredMime})
        : new MediaRecorder(stream);
      const activeMime =
        recorder.mimeType || preferredMime || 'audio/webm';
      setRecordedMime(activeMime);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const chunks = recordedChunksRef.current;
        const blob = new Blob(chunks, {type: activeMime});
        if (blob.size > 0) {
          setRecordedBlob(blob);
          setRecordedUrl(URL.createObjectURL(blob));
          setRecordingState('recorded');
        } else {
          setRecordingState('idle');
        }
        setWaveformBars(Array.from({length: WAVEFORM_BAR_COUNT}, () => 8));
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
        }
        if (audioContextRef.current) {
          void audioContextRef.current.close().catch(() => {});
          audioContextRef.current = null;
        }
        analyserRef.current = null;
      };

      recorder.start(500);
      mediaRecorderRef.current = recorder;
      setRecordingState('recording');

      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: unknown) {
      releaseRecordingResources();
      setRecordingState('idle');
      const msg = err instanceof Error ? err.message : '';
      if (
        msg.toLowerCase().includes('denied') ||
        msg.toLowerCase().includes('notallowed')
      ) {
        setErrorMessage(
          '瀏覽器未取得麥克風使用權限。請在網址列允許麥克風權限，或改用「上傳音訊檔」進行整理。',
        );
      } else {
        setErrorMessage(
          '無法啟動麥克風錄音，請確認裝置連接狀態，或改用「上傳音訊檔」。',
        );
      }
    }
  };

  const handlePauseOrResumeRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (recordingState === 'recording' && recorder.state === 'recording') {
      recorder.pause();
      setRecordingState('paused');
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      setWaveformBars(Array.from({length: WAVEFORM_BAR_COUNT}, () => 10));
    } else if (recordingState === 'paused' && recorder.state === 'paused') {
      recorder.resume();
      setRecordingState('recording');
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
      startWaveformLoop();
    }
  };

  const handleStopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    try {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    } catch {
      releaseRecordingResources();
      setRecordingState('idle');
    }
  };

  const handleClearRecording = () => {
    releaseRecordingResources();
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    setRecordedUrl(null);
    setRecordedBlob(null);
    setElapsedSeconds(0);
    setRecordingState('idle');
    setWaveformBars(Array.from({length: WAVEFORM_BAR_COUNT}, () => 8));
  };

  const handleAddAudioFiles = (fileList: FileList | File[]) => {
    setErrorMessage(null);
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const accepted: UploadedAudioItem[] = [];
    const rejectedNames: string[] = [];

    for (const file of incoming) {
      const resolvedMime = resolveFileAudioMime(file);
      if (!resolvedMime || file.size === 0) {
        rejectedNames.push(file.name || '未命名檔案');
        continue;
      }
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        mimeType: resolvedMime,
        objectUrl: URL.createObjectURL(file),
      });
    }

    if (accepted.length > 0) {
      setUploadedItems((prev) => [...prev, ...accepted]);
    }

    if (rejectedNames.length > 0) {
      setErrorMessage(
        `以下檔案格式不支援或內容為空，已略過：${rejectedNames.join('、')}（請使用 MP3、M4A、WAV、WEBM、OGG、AAC 或 FLAC）。`,
      );
    }
  };

  const handleRemoveUploadedItem = (id: string) => {
    setUploadedItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.objectUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleMoveUploadedItem = (index: number, direction: -1 | 1) => {
    setUploadedItems((prev) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, moved);
      return copy;
    });
  };

  const handleClearUploadedItems = () => {
    setUploadedItems((prev) => {
      for (const item of prev) {
        URL.revokeObjectURL(item.objectUrl);
      }
      return [];
    });
  };

  const totalUploadedBytes = useMemo(
    () => uploadedItems.reduce((sum, item) => sum + item.file.size, 0),
    [uploadedItems],
  );

  const activeAudioSources = useMemo(() => {
    if (inputTab === 'record' && recordedBlob) {
      return [
        {
          blob: recordedBlob as Blob,
          mimeType: recordedMime,
          fileName: `現場錄音-${formatDuration(elapsedSeconds).replace(/:/g, '-')}.webm`,
          size: recordedBlob.size,
        },
      ];
    }
    if (inputTab === 'upload' && uploadedItems.length > 0) {
      return uploadedItems.map((item) => ({
        blob: item.file as Blob,
        mimeType: item.mimeType,
        fileName: item.file.name,
        size: item.file.size,
      }));
    }
    return [];
  }, [inputTab, recordedBlob, recordedMime, elapsedSeconds, uploadedItems]);

  const uploadAndTranscribeBlob = async (params: {
    blob: Blob;
    mimeType: string;
    fileName: string;
    fileIndex: number;
    totalFiles: number;
    idToken: string;
  }): Promise<string> => {
    const {blob, mimeType, fileName, fileIndex, totalFiles, idToken} = params;
    const batchTag =
      totalFiles > 1
        ? `第 ${fileIndex + 1} / ${totalFiles} 檔「${fileName}」`
        : `「${fileName}」`;

    setProcessingMessage(`正在準備上傳 ${batchTag}...`);
    const initRes = await fetch('/api/ai/organize-audio/upload-init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        siteSlug: activeSiteSlug || undefined,
        mimeType,
        fileName,
      }),
    });
    const initData = await parseJsonApiResponse<{
      uploadId?: string;
      error?: string;
    }>(initRes, '無法建立音訊上傳作業，請稍後再試。');
    if (!initData.uploadId) {
      throw new Error('無法建立音訊上傳作業，請稍後再試。');
    }

    const uploadId = initData.uploadId;
    try {
      const totalSize = Math.max(1, blob.size);
      let offset = 0;
      while (offset < blob.size) {
        const end = Math.min(blob.size, offset + UPLOAD_CHUNK_BYTES);
        const chunk = blob.slice(offset, end);
        const pct = Math.min(99, Math.round((offset / totalSize) * 100));
        setProcessingMessage(
          `正在上傳 ${batchTag}（${pct}% · ${formatByteSize(end)} / ${formatByteSize(blob.size)}）...`,
        );

        const chunkParams = new URLSearchParams({uploadId});
        if (activeSiteSlug) chunkParams.set('siteSlug', activeSiteSlug);

        const chunkRes = await fetch(
          `/api/ai/organize-audio/upload-chunk?${chunkParams.toString()}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              Authorization: `Bearer ${idToken}`,
            },
            body: chunk,
          },
        );
        await parseJsonApiResponse<{error?: string}>(
          chunkRes,
          `上傳 ${batchTag} 失敗，請重試。`,
        );
        offset = end;
      }

      setProcessingMessage(
        `正在進行語音轉錄 ${batchTag}（較長音檔可能需要 20 至 90 秒）...`,
      );
      const transcribeRes = await fetch(
        '/api/ai/organize-audio/transcribe-upload',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            uploadId,
            siteSlug: activeSiteSlug || undefined,
            scenario,
            contextHint: contextHint.trim(),
            fileIndex,
            totalFiles,
            fileName,
          }),
        },
      );
      const transcribeData = await parseJsonApiResponse<{
        transcript?: string;
        error?: string;
      }>(transcribeRes, `轉錄 ${batchTag} 時發生錯誤，請稍後再試。`);
      if (typeof transcribeData.transcript !== 'string') {
        throw new Error(`轉錄 ${batchTag} 時發生錯誤，請稍後再試。`);
      }
      return transcribeData.transcript;
    } catch (err) {
      void fetch('/api/ai/organize-audio/upload-abort', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          uploadId,
          siteSlug: activeSiteSlug || undefined,
        }),
      }).catch(() => {});
      throw err;
    }
  };

  const showValidationError = (message: string) => {
    setErrorMessage(message);
    setSuccessMessage(null);
    window.requestAnimationFrame(() => {
      inlineErrorRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
  };

  const runOrganizerApi = async (
    mode: 'transcribe-and-organize' | 'transcribe-only' | 'organize-text',
  ) => {
    setErrorMessage(null);
    setSuccessMessage(null);
    const currentUser = auth.currentUser;
    if (!currentUser) {
      showValidationError(
        '請先登入管理者或網站擁有者帳號，再使用錄音整理功能。',
      );
      return;
    }

    if (mode !== 'organize-text' && isCurrentlyRecording) {
      showValidationError(
        '錄音仍在進行中，請先點擊上方的「結束錄音」，再進行轉錄與 AI 重點整理。',
      );
      return;
    }

    if (mode !== 'organize-text' && activeAudioSources.length === 0) {
      showValidationError(
        inputTab === 'record'
          ? '請先完成一段麥克風錄音並按「結束錄音」（若已有逐字稿，也可切換至「貼上文字」分頁整理）。'
          : '請先選擇或拖曳至少一個要整理的音訊檔案。',
      );
      return;
    }

    if (mode === 'organize-text' && !transcript.trim()) {
      showValidationError('請先輸入或貼上逐字稿內容，再進行 AI 重點整理。');
      transcriptTextAreaRef.current?.focus();
      return;
    }

    setIsProcessing(true);
    setProcessingMessage(
      mode === 'organize-text'
        ? '正在整理逐字稿與歸納重點架構...'
        : '正在準備進行語音轉錄...',
    );

    try {
      const idToken = await currentUser.getIdToken();
      let workingTranscript = transcript.trim();
      let audioCount = 1;

      if (mode !== 'organize-text') {
        audioCount = activeAudioSources.length;
        const perFileTranscripts: string[] = [];

        for (let i = 0; i < activeAudioSources.length; i++) {
          const source = activeAudioSources[i];
          const text = await uploadAndTranscribeBlob({
            blob: source.blob,
            mimeType: source.mimeType,
            fileName: source.fileName,
            fileIndex: i,
            totalFiles: activeAudioSources.length,
            idToken,
          });
          perFileTranscripts.push(
            activeAudioSources.length > 1
              ? `【音訊 ${i + 1}：${source.fileName}】\n${text}`
              : text,
          );
        }

        workingTranscript = perFileTranscripts.join('\n\n');
        setTranscript(workingTranscript);

        if (mode === 'transcribe-only') {
          setOutputTab('transcript');
          setSuccessMessage(
            audioCount > 1
              ? `已完成 ${audioCount} 個音檔合併轉錄，請查看「完整逐字稿」分頁。`
              : '已完成語音轉錄，請查看「完整逐字稿」分頁。',
          );
          if (window.innerWidth < 1024) {
            window.requestAnimationFrame(() => {
              outputSectionRef.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'start',
              });
            });
          }
          return;
        }
      }

      setProcessingMessage(
        audioCount > 1
          ? `已完成 ${audioCount} 個音檔轉錄，正在整合生成結構化重點與文章...`
          : '正在整理逐字稿與歸納重點架構...',
      );

      const response = await fetch('/api/ai/organize-audio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          mode: 'organize-text',
          scenario,
          contextHint: contextHint.trim(),
          siteSlug: activeSiteSlug || undefined,
          transcript: workingTranscript,
          audioCount,
        }),
      });

      const data = await parseJsonApiResponse<{
        error?: string;
        transcript?: string;
        organized?: ServerOrganizedResult;
      }>(response, '錄音整理服務暫時無法回應，請稍後再試。');

      if (!data.organized || !data.organized.organizedMarkdown?.trim()) {
        throw new Error('AI 未回傳結構化整理內容，請點擊按鈕再試一次。');
      }

      setOrganized(data.organized);
      setOutputTab('organized');
      setIsEditingMarkdown(false);
      setSuccessMessage('已完成 AI 結構化重點整理！請檢視右側／下方整理結果。');
      if (window.innerWidth < 1024) {
        window.requestAnimationFrame(() => {
          outputSectionRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        });
      }
    } catch (err: unknown) {
      showValidationError(
        err instanceof Error ? err.message : '錄音整理過程發生錯誤。',
      );
    } finally {
      setIsProcessing(false);
      setProcessingMessage(null);
    }
  };

  const buildFinalMarkdown = (): string => {
    const baseBody = (organized?.organizedMarkdown || '').trim();
    const cleanTranscript = transcript.trim();
    if (!includeTranscriptAppendix || !cleanTranscript) {
      return baseBody || cleanTranscript;
    }
    return [
      baseBody,
      '---',
      '## 完整語音逐字稿紀錄',
      cleanTranscript,
    ]
      .filter(Boolean)
      .join('\n\n');
  };

  const handleCopy = async (text: string, label: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(label);
      window.setTimeout(() => setCopiedTarget(null), 1800);
    } catch {
      setErrorMessage('無法自動寫入剪貼簿，請手動全選複製。');
    }
  };

  const handleDownloadText = (
    content: string,
    filename: string,
    mime = 'text/markdown;charset=utf-8',
  ) => {
    if (!content.trim()) return;
    const blob = new Blob([content], {type: mime});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const buildOrganizedPayload = (): AudioOrganizedPayload => {
    const finalMd = buildFinalMarkdown();
    return {
      title:
        organized?.suggestedTitle?.trim() ||
        contextHint.trim() ||
        '錄音整理筆記',
      category: organized?.suggestedCategory?.trim() || '領域會議',
      summary:
        organized?.summary?.trim() || transcript.trim().slice(0, 85),
      contentMarkdown: finalMd,
      transcript: transcript.trim(),
      keyHighlights: organized?.keyHighlights ?? [],
      actionItems: organized?.actionItems ?? [],
      scenario,
    };
  };

  const handleApplyResult = () => {
    if (!organized && !transcript.trim()) return;
    const payload = buildOrganizedPayload();
    if (targetKind === 'resource' && onApplyToResource) {
      onApplyToResource(payload);
      return;
    }
    onApplyToPost(payload);
  };

  const resolvedApplyLabel =
    applyButtonLabel ||
    (targetKind === 'resource' ? '匯入教學資源' : '匯入文章編輯器');

  if (!isOpen) return null;

  const isCurrentlyRecording =
    recordingState === 'recording' || recordingState === 'paused';

  return (
    <div
      className="fixed inset-0 z-[68] bg-stone-950/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="audio-organizer-modal-title"
      onClick={() => {
        if (!isCurrentlyRecording) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[94dvh] bg-[#FBF9F5] border border-stone-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Editorial Studio Header */}
        <header className="px-4 sm:px-6 py-3.5 bg-white border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              disabled={isCurrentlyRecording}
              onClick={onClose}
              className="px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:text-stone-950 hover:bg-stone-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>返回</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2
                  id="audio-organizer-modal-title"
                  className="font-editorial text-base sm:text-lg font-bold text-stone-950 truncate"
                >
                  錄音整理工作室
                </h2>
                {recordingState === 'recording' && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 shrink-0">
                    <span className="w-2 h-2 rounded-full bg-rose-600" />
                    <span>錄音中</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-stone-500 truncate">
                現場錄音或上傳音訊，自動轉為繁體中文逐字稿與教學結構化紀錄
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isCurrentlyRecording}
            onClick={onClose}
            aria-label="關閉錄音整理工作室"
            className="p-2 text-stone-400 hover:text-stone-800 hover:bg-stone-100 rounded-lg disabled:opacity-40 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Main Scrollable Two-Column Workspace */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
          {errorMessage && (
            <div className="mb-4 p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: Audio Capture / Upload + Scenario Configuration (5 cols) */}
            <section className="lg:col-span-5 space-y-4 min-w-0">
              <div className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-4">
                {/* Input Source Tabs */}
                <div
                  role="tablist"
                  aria-label="音訊來源方式"
                  className="grid grid-cols-3 gap-1.5 p-1 bg-[#F7F4EE] border border-stone-200 rounded-xl"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inputTab === 'record'}
                    disabled={isCurrentlyRecording || isProcessing}
                    onClick={() => setInputTab('record')}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      inputTab === 'record'
                        ? 'bg-white text-stone-950 shadow-2xs border border-stone-200'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <Mic className="w-3.5 h-3.5 shrink-0" />
                    <span>現場錄音</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inputTab === 'upload'}
                    disabled={isCurrentlyRecording || isProcessing}
                    onClick={() => setInputTab('upload')}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      inputTab === 'upload'
                        ? 'bg-white text-stone-950 shadow-2xs border border-stone-200'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span>上傳音訊</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inputTab === 'text'}
                    disabled={isCurrentlyRecording || isProcessing}
                    onClick={() => setInputTab('text')}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      inputTab === 'text'
                        ? 'bg-white text-stone-950 shadow-2xs border border-stone-200'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>貼上文字</span>
                  </button>
                </div>

                {/* Input Tab 1: Live Mic Recording */}
                {inputTab === 'record' && (
                  <div className="p-4 rounded-xl bg-[#FBF9F5] border border-stone-200 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-stone-600">
                        {recordingState === 'idle' && '準備就緒，點擊下方開始錄音'}
                        {recordingState === 'recording' && '正在擷取現場語音'}
                        {recordingState === 'paused' && '錄音已暫停'}
                        {recordingState === 'recorded' && '錄音完成，可試聽確認'}
                      </span>
                      <span className="font-mono-tabular text-lg font-bold text-stone-950">
                        {formatDuration(elapsedSeconds)}
                      </span>
                    </div>

                    {/* Real-time Audio Analyser Waveform */}
                    <div
                      aria-hidden="true"
                      className="h-14 px-3 rounded-lg bg-white border border-stone-200 flex items-center justify-between gap-1"
                    >
                      {waveformBars.map((heightPct, idx) => (
                        <span
                          key={idx}
                          style={{height: `${heightPct}%`}}
                          className={`flex-1 rounded-xs transition-[height] duration-75 ${
                            recordingState === 'recording'
                              ? 'bg-[var(--site-primary)]'
                              : recordingState === 'paused'
                                ? 'bg-amber-500/70'
                                : 'bg-stone-200'
                          }`}
                        />
                      ))}
                    </div>

                    {/* Recording Controls */}
                    <div className="flex flex-wrap items-center gap-2">
                      {recordingState === 'idle' && (
                        <button
                          type="button"
                          onClick={handleStartRecording}
                          className="flex-1 min-h-[40px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                        >
                          <Mic className="w-4 h-4 shrink-0" />
                          <span>開始現場錄音</span>
                        </button>
                      )}

                      {isCurrentlyRecording && (
                        <>
                          <button
                            type="button"
                            onClick={handlePauseOrResumeRecording}
                            className="flex-1 min-h-[40px] px-3 py-2 text-xs font-semibold text-stone-800 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                          >
                            {recordingState === 'recording' ? (
                              <>
                                <Pause className="w-3.5 h-3.5 shrink-0" />
                                <span>暫停錄音</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5 shrink-0" />
                                <span>繼續錄音</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={handleStopRecording}
                            className="flex-1 min-h-[40px] px-3 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-stone-800 rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                          >
                            <Square className="w-3.5 h-3.5 shrink-0" />
                            <span>結束錄音</span>
                          </button>
                        </>
                      )}

                      {recordingState === 'recorded' && recordedUrl && (
                        <div className="w-full space-y-2.5">
                          <audio
                            controls
                            src={recordedUrl}
                            className="w-full h-10"
                          />
                          <div className="flex items-center justify-between gap-2 text-xs text-stone-600">
                            <span className="font-mono-tabular">
                              {recordedBlob
                                ? `音訊大小 ${formatByteSize(recordedBlob.size)}`
                                : ''}
                            </span>
                            <button
                              type="button"
                              disabled={isProcessing}
                              onClick={handleClearRecording}
                              className="px-2.5 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-md inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>重新錄製</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Input Tab 2: Multi-File Audio Upload (No Size Limit) */}
                {inputTab === 'upload' && (
                  <div className="space-y-3">
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(true);
                      }}
                      onDragLeave={() => setIsDraggingFile(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(false);
                        if (e.dataTransfer.files?.length) {
                          handleAddAudioFiles(e.dataTransfer.files);
                        }
                      }}
                      className={`p-5 rounded-xl border-2 border-dashed text-center space-y-2.5 transition-colors ${
                        isDraggingFile
                          ? 'bg-[#EDF2FA] border-[var(--site-primary)]'
                          : uploadedItems.length > 0
                            ? 'bg-emerald-50/40 border-emerald-300'
                            : 'bg-[#FBF9F5] border-stone-300'
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept="audio/*,.mp3,.m4a,.wav,.webm,.ogg,.aac,.flac"
                        onChange={(e) => {
                          if (e.target.files?.length) {
                            handleAddAudioFiles(e.target.files);
                          }
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                      <FileAudio className="w-7 h-7 text-[var(--site-primary)] mx-auto" />
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-stone-800">
                          {uploadedItems.length > 0
                            ? `已加入 ${uploadedItems.length} 個音訊檔（總計 ${formatByteSize(totalUploadedBytes)}）`
                            : '拖曳一或多個錄音檔至此處，或點擊選擇音訊'}
                        </p>
                        <p className="text-[11px] text-stone-500">
                          支援 MP3 · M4A · WAV · WEBM · OGG · AAC · FLAC（不限檔案大小，可上傳 2 個以上音檔合併整理）
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={() => fileInputRef.current?.click()}
                          className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] hover:bg-[var(--site-primary-soft)] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          {uploadedItems.length > 0 ? (
                            <Plus className="w-3.5 h-3.5" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {uploadedItems.length > 0
                              ? '繼續新增音訊檔'
                              : '選擇音訊檔（可複選）'}
                          </span>
                        </button>
                        {uploadedItems.length > 0 && (
                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={handleClearUploadedItems}
                            className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-stone-600 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>清空全部</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {uploadedItems.length > 0 && (
                      <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                        {uploadedItems.map((item, idx) => (
                          <div
                            key={item.id}
                            className="p-3 rounded-xl bg-[#F7F4EE] border border-stone-200 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs text-stone-700">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="px-1.5 py-0.5 rounded bg-white border border-stone-300 font-mono-tabular text-[11px] font-bold text-stone-800 shrink-0">
                                  #{idx + 1}
                                </span>
                                <span className="truncate font-medium">
                                  {item.file.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <span className="font-mono-tabular text-stone-500 mr-1">
                                  {formatByteSize(item.file.size)}
                                </span>
                                {uploadedItems.length > 1 && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isProcessing || idx === 0}
                                      onClick={() =>
                                        handleMoveUploadedItem(idx, -1)
                                      }
                                      title="上移順序"
                                      aria-label={`將 ${item.file.name} 上移`}
                                      className="p-1 text-stone-500 hover:text-stone-900 hover:bg-white rounded disabled:opacity-35"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        isProcessing ||
                                        idx === uploadedItems.length - 1
                                      }
                                      onClick={() =>
                                        handleMoveUploadedItem(idx, 1)
                                      }
                                      title="下移順序"
                                      aria-label={`將 ${item.file.name} 下移`}
                                      className="p-1 text-stone-500 hover:text-stone-900 hover:bg-white rounded disabled:opacity-35"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  disabled={isProcessing}
                                  onClick={() =>
                                    handleRemoveUploadedItem(item.id)
                                  }
                                  title="移除此音訊"
                                  aria-label={`移除 ${item.file.name}`}
                                  className="p-1 text-stone-500 hover:text-red-700 hover:bg-white rounded disabled:opacity-35"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <audio
                              controls
                              src={item.objectUrl}
                              className="w-full h-9"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Input Tab 3: Direct Transcript / Raw Notes */}
                {inputTab === 'text' && (
                  <div className="space-y-2">
                    <label
                      htmlFor="audio-organizer-raw-text"
                      className="block text-xs font-medium text-stone-700"
                    >
                      貼上既有逐字稿、會議速記或課堂觀察紀錄
                    </label>
                    <textarea
                      ref={transcriptTextAreaRef}
                      id="audio-organizer-raw-text"
                      rows={7}
                      value={transcript}
                      onChange={(e) => setTranscript(e.target.value)}
                      placeholder="貼上錄音逐字稿或雜亂速記，AI 將依左側選擇的教學情境為您彙整成結構化文章..."
                      className="w-full p-3 text-xs sm:text-sm text-stone-800 bg-[#FBF9F5] border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] resize-y leading-relaxed"
                    />
                  </div>
                )}

                {/* Organization Scenario Selector */}
                <div className="space-y-2 pt-1 border-t border-stone-100">
                  <label className="block text-xs font-semibold text-stone-800">
                    整理情境模板
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {SCENARIO_OPTIONS.map((opt) => {
                      const active = scenario === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isProcessing}
                          onClick={() => setScenario(opt.id)}
                          className={`p-2.5 rounded-xl border text-left transition-colors ${
                            active
                              ? 'bg-[#EDF2FA] border-[var(--site-primary)] text-stone-950'
                              : 'bg-white border-stone-200 text-stone-700 hover:border-stone-300'
                          }`}
                        >
                          <div className="text-xs font-bold">{opt.label}</div>
                          <div className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Optional Context Hint */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="audio-organizer-context-hint"
                    className="block text-xs font-medium text-stone-700"
                  >
                    主題／單元／參與者提示（選填，有助提升專有名詞準確度）
                  </label>
                  <input
                    id="audio-organizer-context-hint"
                    type="text"
                    value={contextHint}
                    onChange={(e) => setContextHint(e.target.value)}
                    placeholder="例如：五年級異分母分數加減、西門數學領域第 3 次共備"
                    className="w-full px-3 py-2 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                  />
                </div>

                {/* Primary AI Run Buttons */}
                <div className="space-y-2 pt-1">
                  {inputTab === 'text' ? (
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => runOrganizerApi('organize-text')}
                      className={`w-full min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] disabled:opacity-50 rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-xs transition-colors ${
                        !transcript.trim() && !isProcessing ? 'opacity-75' : ''
                      }`}
                    >
                      {isProcessing ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <Sparkles className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {isProcessing ? '整理中...' : 'AI 整理為結構化重點與文章'}
                      </span>
                    </button>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => runOrganizerApi('transcribe-and-organize')}
                        className={`flex-1 min-h-[42px] px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] disabled:opacity-50 rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-xs transition-colors ${
                          (isCurrentlyRecording ||
                            activeAudioSources.length === 0) &&
                          !isProcessing
                            ? 'opacity-75'
                            : ''
                        }`}
                      >
                        {isProcessing ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : (
                          <Sparkles className="w-4 h-4 shrink-0" />
                        )}
                        <span>
                          {isProcessing
                            ? '處理中...'
                            : activeAudioSources.length > 1
                              ? `合併轉錄並 AI 整理（${activeAudioSources.length} 檔）`
                              : '轉錄並 AI 整理重點'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => runOrganizerApi('transcribe-only')}
                        className={`min-h-[42px] px-3.5 py-2 text-xs font-semibold text-stone-800 bg-white border border-stone-300 hover:bg-stone-50 disabled:opacity-50 rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                          (isCurrentlyRecording ||
                            activeAudioSources.length === 0) &&
                          !isProcessing
                            ? 'opacity-75'
                            : ''
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {activeAudioSources.length > 1
                            ? '僅合併轉逐字稿'
                            : '僅轉逐字稿'}
                        </span>
                      </button>
                    </div>
                  )}

                  {processingMessage && (
                    <div className="p-2.5 rounded-lg bg-[#EDF2FA] border border-[var(--site-primary-border)] text-xs text-stone-800 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--site-primary)] shrink-0" />
                      <span>{processingMessage}</span>
                    </div>
                  )}

                  {errorMessage && (
                    <div
                      ref={inlineErrorRef}
                      className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{errorMessage}</span>
                    </div>
                  )}

                  {successMessage && !errorMessage && !isProcessing && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>{successMessage}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          outputSectionRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'start',
                          })
                        }
                        className="lg:hidden text-[11px] font-semibold text-emerald-800 underline whitespace-nowrap"
                      >
                        查看結果
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Right Column: Structured Summary + Transcript Workspace (7 cols) */}
            <section
              ref={outputSectionRef}
              className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-4 sm:p-6 space-y-4 min-w-0"
            >
              {/* Output Mode Tabs + Export Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-200">
                <div className="inline-flex items-center gap-1 p-1 bg-[#F7F4EE] border border-stone-200 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setOutputTab('organized')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                      outputTab === 'organized'
                        ? 'bg-white text-stone-950 shadow-2xs border border-stone-200'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    結構化整理
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutputTab('transcript')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                      outputTab === 'transcript'
                        ? 'bg-white text-stone-950 shadow-2xs border border-stone-200'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    完整逐字稿
                    {transcript.trim() ? `（${transcript.trim().length} 字）` : ''}
                  </button>
                </div>

                {(organized || transcript.trim()) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          outputTab === 'transcript'
                            ? transcript
                            : buildFinalMarkdown(),
                          outputTab,
                        )
                      }
                      className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {copiedTarget === outputTab ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedTarget === outputTab ? '已複製' : '複製內容'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const baseName = (
                          organized?.suggestedTitle ||
                          contextHint ||
                          '錄音整理'
                        )
                          .replace(/[\\/:*?"<>|]/g, '')
                          .slice(0, 32);
                        if (outputTab === 'transcript') {
                          handleDownloadText(
                            transcript,
                            `${baseName}-逐字稿.txt`,
                            'text/plain;charset=utf-8',
                          );
                        } else {
                          handleDownloadText(
                            buildFinalMarkdown(),
                            `${baseName}-重點整理.md`,
                          );
                        }
                      }}
                      className="min-h-[34px] px-2.5 py-1 text-xs font-medium text-stone-700 bg-white border border-stone-300 hover:bg-stone-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {outputTab === 'transcript' ? '下載 .txt' : '下載 .md'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleApplyResult}
                      className="min-h-[34px] px-3 py-1 text-xs font-semibold text-white bg-[var(--site-primary)] hover:bg-[var(--site-primary-hover)] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shadow-2xs"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{resolvedApplyLabel}</span>
                    </button>

                    {targetKind === 'post' && onApplyToResource && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!organized && !transcript.trim()) return;
                          onApplyToResource(buildOrganizedPayload());
                        }}
                        className="min-h-[34px] px-2.5 py-1 text-xs font-semibold text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] hover:bg-[var(--site-primary-soft)] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <span>匯入教學資源</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Output Tab 1: Structured Result */}
              {outputTab === 'organized' && !organized && (
                <div className="py-12 px-4 text-center space-y-2.5 bg-[#FBF9F5] border border-dashed border-stone-300 rounded-xl">
                  <Sparkles className="w-7 h-7 text-[var(--site-primary)] mx-auto" />
                  <h3 className="font-editorial text-base font-bold text-stone-900">
                    完成錄音或上傳音訊後，重點整理將顯示於此
                  </h3>
                  <p className="text-xs text-stone-600 max-w-md mx-auto leading-relaxed">
                    系統會自動產出建議標題、核心摘要、教學亮點、後續追蹤清單與完整 Markdown 文章正文，可直接一鍵匯入文章編輯器發布。
                  </p>
                </div>
              )}

              {outputTab === 'organized' && organized && (
                <div className="space-y-4">
                  {/* Editable Title, Category & Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-stone-500 mb-1">
                        建議文章標題
                      </label>
                      <input
                        type="text"
                        value={organized.suggestedTitle}
                        onChange={(e) =>
                          setOrganized((prev) =>
                            prev
                              ? {...prev, suggestedTitle: e.target.value}
                              : prev,
                          )
                        }
                        className="w-full px-3 py-2 font-editorial text-sm sm:text-base font-bold text-stone-950 bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-stone-500 mb-1">
                        建議分類
                      </label>
                      <input
                        type="text"
                        value={organized.suggestedCategory}
                        onChange={(e) =>
                          setOrganized((prev) =>
                            prev
                              ? {...prev, suggestedCategory: e.target.value}
                              : prev,
                          )
                        }
                        className="w-full px-3 py-2 text-xs sm:text-sm text-stone-800 bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-stone-500 mb-1">
                      核心摘要
                    </label>
                    <textarea
                      rows={2}
                      value={organized.summary}
                      onChange={(e) =>
                        setOrganized((prev) =>
                          prev ? {...prev, summary: e.target.value} : prev,
                        )
                      }
                      className="w-full px-3 py-2 text-xs sm:text-sm text-stone-800 bg-[#FBF9F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] resize-y leading-relaxed"
                    />
                  </div>

                  {/* Key Highlights & Action Items */}
                  {(organized.keyHighlights.length > 0 ||
                    organized.actionItems.length > 0) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {organized.keyHighlights.length > 0 && (
                        <div className="p-3.5 rounded-xl bg-[#F7F4EE] border border-stone-200 space-y-2">
                          <h4 className="text-xs font-bold text-stone-900 flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                            <span>關鍵亮點與共識</span>
                          </h4>
                          <ul className="space-y-1.5 text-xs text-stone-700 leading-relaxed list-disc pl-4">
                            {organized.keyHighlights.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {organized.actionItems.length > 0 && (
                        <div className="p-3.5 rounded-xl bg-[#F7F4EE] border border-stone-200 space-y-2">
                          <h4 className="text-xs font-bold text-stone-900 flex items-center gap-1.5">
                            <ListChecks className="w-3.5 h-3.5 text-[var(--site-primary)]" />
                            <span>後續待辦與調整方向</span>
                          </h4>
                          <ul className="space-y-1.5 text-xs text-stone-700 leading-relaxed list-disc pl-4">
                            {organized.actionItems.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Organized Markdown Body Preview / Edit */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-stone-800">
                        結構化正文預覽
                      </span>
                      <div className="flex items-center gap-3">
                        {transcript.trim() && (
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={includeTranscriptAppendix}
                              onChange={(e) =>
                                setIncludeTranscriptAppendix(e.target.checked)
                              }
                              className="w-3.5 h-3.5 rounded border-stone-300 accent-[var(--site-primary)]"
                            />
                            <span>匯入時於文末附帶完整逐字稿</span>
                          </label>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsEditingMarkdown((v) => !v)}
                          className="text-xs font-medium text-[var(--site-primary)] hover:underline whitespace-nowrap"
                        >
                          {isEditingMarkdown ? '切換閱讀預覽' : '微調 Markdown 內容'}
                        </button>
                      </div>
                    </div>

                    {isEditingMarkdown ? (
                      <textarea
                        rows={12}
                        value={organized.organizedMarkdown}
                        onChange={(e) =>
                          setOrganized((prev) =>
                            prev
                              ? {...prev, organizedMarkdown: e.target.value}
                              : prev,
                          )
                        }
                        className="w-full p-3.5 text-xs sm:text-sm font-mono-tabular text-stone-800 bg-[#FBF9F5] border border-stone-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] leading-relaxed resize-y"
                      />
                    ) : (
                      <div className="p-4 sm:p-5 rounded-xl bg-[#FBF9F5] border border-stone-200 max-h-[420px] overflow-y-auto">
                        <SafeMarkdownPreview
                          markdown={organized.organizedMarkdown}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Output Tab 2: Editable Transcript */}
              {outputTab === 'transcript' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-stone-600">
                      可直接在下方校對專有名詞或補述對話，再點擊重新整理重點
                    </span>
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => runOrganizerApi('organize-text')}
                      className={`min-h-[34px] px-3 py-1 text-xs font-semibold text-[var(--site-primary)] bg-white border border-[var(--site-primary-border)] hover:bg-[var(--site-primary-soft)] disabled:opacity-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap ${
                        !transcript.trim() && !isProcessing ? 'opacity-70' : ''
                      }`}
                    >
                      {isProcessing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isProcessing ? '整理中...' : '依目前逐字稿重新整理'}
                      </span>
                    </button>
                  </div>

                  {processingMessage && (
                    <div className="p-2.5 rounded-lg bg-[#EDF2FA] border border-[var(--site-primary-border)] text-xs text-stone-800 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--site-primary)] shrink-0" />
                      <span>{processingMessage}</span>
                    </div>
                  )}

                  {errorMessage && (
                    <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{errorMessage}</span>
                    </div>
                  )}

                  <textarea
                    rows={15}
                    value={transcript}
                    onChange={(e) => setTranscript(e.target.value)}
                    placeholder="語音轉錄完成後，完整繁體中文逐字稿會顯示於此處..."
                    className="w-full p-3.5 text-xs sm:text-sm text-stone-800 bg-[#FBF9F5] border border-stone-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--site-primary)] leading-relaxed resize-y"
                  />
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
