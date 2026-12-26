import {useCallback, useEffect, useMemo, useState} from 'react';
import {
  MeetingSession,
  MeetingTenantScope,
  ParentCheckinFlagSummary,
  subscribeParentCheckinFlagsForMeeting,
} from '../services/meetingCheckinDb';
import {
  detectClassFromMeetingText,
  extractCanonicalClassSeatLabel,
  formatParentStudentClassSeat,
  formatStudentRosterCheckinValue,
  hashStudentCheckinKey,
  PARENT_SEATS_EXTENDED,
} from '../utils/parentCheckinHelpers';

interface RosterHashPair {
  studentHash: string;
  seatHash: string;
}

export interface ParentCheckinFlagStatus {
  summary: ParentCheckinFlagSummary;
  checkedRosterCount: number;
  isRosterEntryCheckedIn: (entry: string) => boolean;
  isSeatCheckedIn: (seatNum: number) => boolean;
  isCurrentStudentCheckedIn: boolean;
}

const EMPTY_SUMMARY: ParentCheckinFlagSummary = {
  byStudentHash: {},
  bySeatHash: {},
};

export function useParentCheckinFlags(params: {
  meeting: MeetingSession | null;
  siteTitle?: string;
  selectedGrade: number | null;
  selectedClass: number | null;
  studentVal: string;
  meetingScope?: MeetingTenantScope;
  enabled?: boolean;
}): ParentCheckinFlagStatus {
  const {
    meeting,
    siteTitle,
    selectedGrade,
    selectedClass,
    studentVal,
    meetingScope,
    enabled = true,
  } = params;

  const meetingId = enabled && meeting ? meeting.id : '';
  const [summary, setSummary] =
    useState<ParentCheckinFlagSummary>(EMPTY_SUMMARY);
  const [rosterHashes, setRosterHashes] = useState<
    Record<string, RosterHashPair>
  >({});
  const [seatHashes, setSeatHashes] = useState<Record<number, string>>({});
  const [currentHashes, setCurrentHashes] = useState<RosterHashPair>({
    studentHash: '',
    seatHash: '',
  });

  useEffect(() => {
    if (!meetingId) {
      setSummary(EMPTY_SUMMARY);
      return;
    }
    const unsub = subscribeParentCheckinFlagsForMeeting(
      meetingId,
      (next) => {
        setSummary(next);
      },
      () => {
        // Non-blocking fallback: status badges stay hidden on read error
      },
      meetingScope,
    );
    return () => unsub();
  }, [meetingId, meetingScope?.siteSlug, meetingScope?.siteOwnerUid]);

  const detectedClass = useMemo(() => {
    if (!meeting) return null;
    return detectClassFromMeetingText(
      meeting.title,
      meeting.location,
      siteTitle,
    );
  }, [meeting?.title, meeting?.location, siteTitle]);

  const studentRoster = meeting?.studentRoster || [];
  const rosterKey = studentRoster.join('\n');

  useEffect(() => {
    let active = true;
    if (!meetingId || studentRoster.length === 0) {
      setRosterHashes({});
      return;
    }
    void (async () => {
      const next: Record<string, RosterHashPair> = {};
      await Promise.all(
        studentRoster.map(async (entry) => {
          const formatted = formatStudentRosterCheckinValue(
            entry,
            detectedClass,
          );
          const studentHash = await hashStudentCheckinKey(meetingId, formatted);
          const canonicalSeat = extractCanonicalClassSeatLabel(formatted);
          const seatHash = canonicalSeat
            ? await hashStudentCheckinKey(meetingId, canonicalSeat)
            : '';
          next[entry] = {studentHash, seatHash};
        }),
      );
      if (active) {
        setRosterHashes(next);
      }
    })();
    return () => {
      active = false;
    };
  }, [
    meetingId,
    rosterKey,
    detectedClass?.grade,
    detectedClass?.classNum,
  ]);

  useEffect(() => {
    let active = true;
    if (!meetingId || selectedGrade === null || selectedClass === null) {
      setSeatHashes({});
      return;
    }
    void (async () => {
      const next: Record<number, string> = {};
      await Promise.all(
        PARENT_SEATS_EXTENDED.map(async (s) => {
          const label = formatParentStudentClassSeat({
            grade: selectedGrade,
            classNum: selectedClass,
            seatNum: s,
          });
          next[s] = await hashStudentCheckinKey(meetingId, label);
        }),
      );
      if (active) {
        setSeatHashes(next);
      }
    })();
    return () => {
      active = false;
    };
  }, [meetingId, selectedGrade, selectedClass]);

  useEffect(() => {
    let active = true;
    const clean = studentVal.trim();
    if (!meetingId || !clean) {
      setCurrentHashes({studentHash: '', seatHash: ''});
      return;
    }
    void (async () => {
      const studentHash = await hashStudentCheckinKey(meetingId, clean);
      const canonicalSeat = extractCanonicalClassSeatLabel(clean);
      const seatHash = canonicalSeat
        ? await hashStudentCheckinKey(meetingId, canonicalSeat)
        : '';
      if (active) {
        setCurrentHashes({studentHash, seatHash});
      }
    })();
    return () => {
      active = false;
    };
  }, [meetingId, studentVal]);

  const isRosterEntryCheckedIn = useCallback(
    (entry: string) => {
      const pair = rosterHashes[entry];
      if (!pair) return false;
      if (pair.studentHash && (summary.byStudentHash[pair.studentHash] || 0) > 0) {
        return true;
      }
      if (pair.seatHash && (summary.bySeatHash[pair.seatHash] || 0) > 0) {
        return true;
      }
      return false;
    },
    [rosterHashes, summary],
  );

  const isSeatCheckedIn = useCallback(
    (seatNum: number) => {
      const hash = seatHashes[seatNum];
      if (!hash) return false;
      return (
        (summary.bySeatHash[hash] || 0) > 0 ||
        (summary.byStudentHash[hash] || 0) > 0
      );
    },
    [seatHashes, summary],
  );

  const checkedRosterCount = useMemo(() => {
    if (studentRoster.length === 0) return 0;
    let count = 0;
    for (const entry of studentRoster) {
      if (isRosterEntryCheckedIn(entry)) {
        count += 1;
      }
    }
    return count;
  }, [rosterKey, isRosterEntryCheckedIn]);

  const isCurrentStudentCheckedIn = useMemo(() => {
    if (!studentVal.trim()) return false;
    if (
      currentHashes.studentHash &&
      (summary.byStudentHash[currentHashes.studentHash] || 0) > 0
    ) {
      return true;
    }
    if (
      currentHashes.seatHash &&
      (summary.bySeatHash[currentHashes.seatHash] || 0) > 0
    ) {
      return true;
    }
    return false;
  }, [studentVal, currentHashes, summary]);

  return {
    summary,
    checkedRosterCount,
    isRosterEntryCheckedIn,
    isSeatCheckedIn,
    isCurrentStudentCheckedIn,
  };
}
