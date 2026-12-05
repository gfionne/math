# Firestore Security Specification

## 1. Data Invariants
1. **Default-Deny Catch-All**: All paths not explicitly matched deny both read and write.
2. **Email Verification Gate, Student Exclusion & Ximen Domain Gate**: `isAdmin()`, `isSchoolMember()`, and `isXimenTeacher()` strictly require `request.auth != null && request.auth.token.email_verified == true` and a valid non-empty email string (`size() in [5, 200]`). Ximen student accounts matching `^(hmes|s)1[0-9]{5}@hmes\\.tp\\.edu\\.tw$` (`isHmesStudent()`) are explicitly excluded from both `isSchoolMember()` and `isXimenTeacher()` so students cannot check into teacher meetings, apply for teacher sites, or access teacher-only areas (while still permitting read/download on `/ximenGalleryItems` when specifically signed into the Scratch asset gallery). Any non-student verified Google account (e.g. `@gmail.com`, teacher `@hmes.tp.edu.tw`, etc.) can sign in as a general teacher/applicant; admin privileges remain locked to `isOwnerAdmin()` (`g.fionne@gmail.com`) and explicit `/admins/{uid}` docs. Additionally, `isXimenTeacher()` enforces `@hmes.tp.edu.tw` (non-student) for Ximen-exclusive community resources.
3. **Isolated Teacher Meetings (`/meetings/{meetingId}`) & Parent Sessions (`/parentMeetings/{meetingId}`)**:
   - Teacher sessions live in `/meetings`: Readable (`get`, `list`) for live notices and QR codes; check-ins inside `/meetingCheckins` strictly require `isSchoolMember()` (verified Google sign-in) and isolate PII per `userUid`.
   - School Day parent sessions live in `/parentMeetings` with mandatory `audience == 'parent'`: Readable (`get`, `list`) for login-free parent check-in (`resource.data.audience == 'parent'`), never mixed into teacher meeting lists.
   - Both collections are writable (`create`, `update`, `delete`) ONLY by `isAdmin()`.
   - Immutable fields after creation: `createdAt`, `createdByUid`. `updatedAt` must equal `request.time`.
4. **Teacher Meeting Check-Ins (`/meetingCheckins/{checkinId}`)**:
   - Deterministic ID invariant: `checkinId == incoming().meetingId + '_' + request.auth.uid`.
   - Master Gate invariant: Parent `/meetings/{meetingId}` must exist (and not be a `parent` session); non-admin writes require `isOpen == true` AND `request.time` to fall within `[checkinStartAt, checkinEndAt]`. Deleting a meeting cascades to delete all associated check-in records.
   - Identity & Anti-Spoofing invariant: `incoming().userUid == request.auth.uid` and `incoming().userEmail.lower() == request.auth.token.email.lower()`.
   - PII Isolation invariant: Check-in documents contain `userEmail`, so `get` and `list` are strictly restricted to `isAdmin()` or the owning teacher (`resource.data.userUid == request.auth.uid`).
   - Temporal Integrity invariant: `checkedInAt == request.time` on create; `checkedInAt`, `meetingId`, `userUid`, and `userEmail` are immutable on update.
   - Handwritten Signature Integrity & External Archival invariant: `signatureDataUrl` is mandatory when `attendanceStatus` is `'出席'` and must match either an inline Base64 image (`^data:image/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$` within `[22, 200000]` chars) or—ONLY when written/offloaded by an authorized admin or tenant site owner—a bounded external reference (`https://lh3.googleusercontent.com/d/...`, `https://drive.google.com/uc?...`, or `sheet://{spreadsheetId}/{tab}/{checkinId}`, `[16, 500]` chars). Non-admin school members cannot forge external storage pointers or overwrite another user's archived references.
5. **School Day Parent Check-Ins (`/parentCheckins/{checkinId}`)**:
   - Login-free Create + Strict Master Gate: Unauthenticated parents may `create` ONLY when static validation passes (`isValidId`, `isValidParentCheckin`), `checkedInAt == request.time`, `updatedAt == request.time`, target `/parentMeetings/{meetingId}` (or legacy `/meetings/{meetingId}` with `audience == 'parent'`) exists, `audience == 'parent'`, `isMeetingWithinWindow(...)` holds (`isOpen == true` and within `[checkinStartAt, checkinEndAt]`), AND `signatureDataUrl` is strictly an inline Base64 image (unauthenticated parents CANNOT submit external Drive/Sheet pointers or `signatureStorageType != 'firestore'`). Authorized admins / tenant site owners may archive signatures directly on creation or offload staged Base64 blobs via bounded `update`.
   - Zero Public / Non-Admin Read, Scrape, or Overwrite Invariant: `get`, `list`, `update`, and `delete` on `/parentCheckins` are strictly restricted to `isAdmin()` (or `isTenantSiteOwner(siteSlug)` under `/teacherSites/{siteSlug}/parentCheckins`). Neither other parents nor non-admin teachers can inspect student/parent names or signatures.
6. **Site Configuration (`/siteConfig/main`) & Gallery (`/ximenGalleryItems/{itemId}`)**:
   - Strict `keys().hasAll(...) && keys().hasOnly(...)` + type & `.size()` bounds on every string and array (`lockedCategories <= 20`, `lockedNavOptions <= 10`, `hiddenOfficialAssetIds <= 50`, and bounded external signature storage config fields `signatureStorageTarget`, `signatureSheetId`, `signatureSheetTabName`, `signatureDriveFolderName`).

## 2. Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated create on teacher check-ins or site requests**: Missing verified auth -> denied.
2. **Unauthenticated read/list of `/ximenGalleryItems` or `/meetingCheckins`**: Missing `isSchoolMember()` -> denied.
3. **Unverified email spoof (`email: "someone@gmail.com", email_verified: false`)**: Fails `isVerifiedUser()` -> denied.
4. **Non-admin attempting to create/close a meeting (`/meetings/mtg_2`)**: Fails `isAdmin()` -> denied.
5. **Parent check-in targeting a `teacher` meeting or closed `parent` meeting**: Fails Master Gate `audience == 'parent' && isMeetingWithinWindow(...)` -> denied.
6. **Unauthenticated read or list of `/parentCheckins`**: Fails `isAdmin()` -> denied (zero student/parent PII leakage).
7. **Unauthenticated overwrite/update or delete on `/parentCheckins/{id}`**: Fails `isAdmin()` -> denied.
8. **Teacher check-in impersonating another teacher (`userUid: "other_uid"` or forged ID)**: Fails identity integrity -> denied.
9. **School member reading another teacher's check-in (`get /meetingCheckins/mtg_1_otherUid`)**: Fails PII isolation -> denied.
10. **Shadow update on `/parentCheckins/{id}` or `/meetingCheckins/{id}` adding ghost field `isVerified: true`**: Fails `hasOnly(...)` schema check -> denied.
11. **Timestamp spoofing (`checkedInAt` backdated client timestamp)**: Fails `incoming().checkedInAt == request.time` -> denied.
12. **Resource exhaustion / SVG XSS / ID poisoning (`studentClassAndSeat` > 80 chars, `parentName` > 80 chars, or `signatureDataUrl: "data:image/svg+xml;base64,..."` / > 200KB)**: Fails `isValidId()` / `.size()` / regex guards -> denied.

## 3. Multi-Tenant Teacher Websites & Isolated Meetings Invariants
1. **One Teacher = One Request / One Site (`/teacherSiteRequests/{userId}`)**:
   - Document ID `{userId}` MUST equal `request.auth.uid` (deterministic per-teacher singleton), preventing a teacher from submitting multiple concurrent applications.
   - `create` requires `isSchoolMember() || isAdmin()`, `incoming().ownerUid == request.auth.uid`, `incoming().status == 'pending'`, valid lowercase slug `^[a-z0-9][a-z0-9\-]{2,29}$` not in reserved slugs, and `!exists(/databases/$(database)/documents/teacherSites/$(incoming().requestedSlug))`.
   - Teacher `update` is permitted ONLY when `existing().status == 'rejected'` (to revise and resubmit `status == 'pending'`); once `approved`, the teacher CANNOT mutate the request to apply for a second site.
   - Only `isAdmin()` may transition `pending` to `approved` or `rejected`.
2. **Teacher Site Configuration (`/teacherSites/{siteSlug}`)**:
   - `allow get` allows public reading ONLY when `existing().status == 'active'`, or for `isAdmin()` / `existing().ownerUid == request.auth.uid`.
   - `allow list` restricts non-admin queries to `resource.data.ownerUid == request.auth.uid` (no `get()` inside `allow list`).
   - `allow create / delete` strictly restricted to `isAdmin()` (via approval workflow).
   - `allow update`: Tier 1 (`isAdmin()`) may update `status` (`active` / `suspended`) and config; Tier 2 (`isSiteOwner(siteSlug) && existing().status == 'active'`) may update ONLY personal branding, `spreadsheetId`, `tabName`, `classBoardTabName`, `enabledChannels`, `lockedCategories`, `lockedNavOptions`, `updatedAt`, `updatedByUid` — immutable `siteSlug`, `ownerUid`, `ownerEmail`, `createdAt`, `status` are strictly locked.
3. **Tenant-Isolated Meetings & Check-Ins (`/teacherSites/{siteSlug}/meetings`, `parentMeetings`, `meetingCheckins`, `parentCheckins`)**:
   - Master Gate enforces `exists(/databases/$(database)/documents/teacherSites/$(siteSlug))` and active site status for tenant writes.
   - Only `isTenantSiteOwner(siteSlug)` or `isAdmin()` may create/update/delete meetings inside that tenant site; other teachers cannot mutate or view PII of another teacher's site.
   - Check-in records inside `/teacherSites/{siteSlug}/meetingCheckins` and `parentCheckins` bind `siteOwnerUid` to `get(/databases/$(database)/documents/teacherSites/$(siteSlug)).data.ownerUid` on `create` so `allow list` enforces strict owner/self filtering without `get()` lookups.

## 4. Teacher Site Review Notifications Invariants (`/teacherNotifications/{notificationId}`)
1. **Atomic Transition Binding (Pillar 7)**:
   - `create` is strictly restricted to `isAdmin()` AND MUST verify via `get()` and `getAfter()` that `/teacherSiteRequests/{recipientUid}` was `'pending'` before the batch and transitions to `incoming().newStatus` (`'approved'` or `'rejected'`) in the same atomic commit.
   - `isRead` MUST start as `false`, `readAt` MUST be absent or `null`, `createdAt == request.time`, and `reviewedByUid == request.auth.uid`.
2. **PII Isolation (`get` / `list`)**:
   - Contains `recipientEmail` and admin `reviewNote`. `get` and `list` are strictly restricted to `isAdmin()` or the verified recipient (`resource.data.recipientUid == request.auth.uid`).
3. **Read-Receipt Only Update**:
   - Only the verified recipient may `update`, and ONLY to set `isRead: true` and `readAt: request.time` (`affectedKeys().hasOnly(['isRead', 'readAt'])`); all notification content and statuses remain immutable.
4. **Adversarial Payloads Tested**:
   - Teacher forging an `approved` notification for themselves -> denied (`!isAdmin()`).
   - Admin creating a notification without an accompanying `pending -> approved/rejected` request transition -> denied (`get/getAfter` mismatch).
   - Another teacher reading/listing `/teacherNotifications` without matching `recipientUid` -> denied.
   - Recipient mutating `newStatus` or `reviewNote` while marking notification read -> denied (`affectedKeys` & immutability).

## 5. Preset Participating Teacher Rosters (`/meetingRosters/{meetingId}`, `/teacherRosterPresets/default`)
1. **Verified Teacher Isolation**:
   - `/meetingRosters/{meetingId}` (and tenant `/teacherSites/{siteSlug}/meetingRosters/{meetingId}`) are readable (`get`, `list`) ONLY by `isAdmin() || isSchoolMember()` (students and unauthenticated visitors are blocked).
   - Writes (`create`, `update`, `delete`) are restricted strictly to `isAdmin()` (or `isTenantSiteOwner(siteSlug)` when the tenant site is active), and `create` requires Master Gate existence of the parent meeting document.
2. **Bounded Non-PII List**:
   - `teachers` array is bounded to at most 100 entries (`<= 80` chars each), storing display labels only without email PII.
3. **Reusable Default Roster Template (`/teacherRosterPresets/default`)**:
   - Restricted strictly to `presetId == 'default'`, `allow list: if false`, and admin / tenant-site-owner read/write only.

