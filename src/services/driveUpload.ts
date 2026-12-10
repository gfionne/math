/**
 * Google Drive 圖檔上傳與公開連結管理服務
 *
 * 需配合 OAuth Scope: https://www.googleapis.com/auth/drive.file
 * 遵循最小權限原則：自動在 Google Drive 建立專屬「PesMath_Journal_Assets」資料夾，
 * 並將所有文章圖檔集中存放於該資料夾中，保持雲端硬碟整潔。
 */

export interface DriveUploadResult {
  fileId: string;
  name: string;
  directImageUrl: string;
  downloadUrl: string;
  webViewLink: string;
}

// 記憶體快取已建立的專屬資料夾 ID，避免重複查詢
let cachedFolderId: string | null = null;
const cachedSubfolderIds = new Map<string, string>();

async function getOrCreateFolder(
  folderName: string,
  accessToken: string,
  parentId?: string,
  description?: string,
): Promise<string> {
  const cacheKey = `${parentId || 'root'}::${folderName}`;
  const existing = cachedSubfolderIds.get(cacheKey);
  if (existing) return existing;

  const escapedName = folderName.replace(/'/g, "\\'");
  const parentClause = parentId ? ` and '${parentId}' in parents` : '';

  try {
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
        `name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false${parentClause}`,
      )}&fields=files(id,name)`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );

    if (searchRes.ok) {
      const searchData = await searchRes.json();
      if (searchData.files && searchData.files.length > 0) {
        const foundId = searchData.files[0].id as string;
        cachedSubfolderIds.set(cacheKey, foundId);
        return foundId;
      }
    }

    const createPayload: Record<string, unknown> = {
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      description:
        description || 'PesMath 數學教學社群期刊系統專屬圖檔與附件資料夾',
    };
    if (parentId) {
      createPayload.parents = [parentId];
    }

    const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(createPayload),
    });

    if (createRes.ok) {
      const folderData = await createRes.json();
      const createdId = folderData.id as string;
      cachedSubfolderIds.set(cacheKey, createdId);
      return createdId;
    }
  } catch (err) {
    console.warn(`Could not auto-create Drive folder "${folderName}":`, err);
  }

  return '';
}

async function getOrCreatePesMathFolder(accessToken: string): Promise<string> {
  if (cachedFolderId) return cachedFolderId;
  const folderId = await getOrCreateFolder(
    'PesMath_Journal_Assets',
    accessToken,
  );
  if (folderId) {
    cachedFolderId = folderId;
  }
  return folderId;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function inferUploadMimeType(file: File): string {
  if (file.type && file.type.trim()) return file.type;
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.epub')) return 'application/epub+zip';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    return 'text/markdown; charset=utf-8';
  }
  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    return 'text/html; charset=utf-8';
  }
  if (lower.endsWith('.txt')) return 'text/plain; charset=utf-8';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  return 'application/octet-stream';
}

async function readFileBytesSafely(file: File): Promise<ArrayBuffer | null> {
  // Read files up to 25MB into memory upfront to prevent Chrome's ERR_UPLOAD_FILE_CHANGED ("Failed to fetch")
  if (file.size > 25 * 1024 * 1024) {
    return null;
  }
  try {
    return await file.arrayBuffer();
  } catch {
    throw new Error(
      '無法讀取您選取的本機檔案（可能位於雲端同步資料夾、檔案已移動或權限受限），請將檔案存到本機後重新選取。',
    );
  }
}

function formatDriveNetworkError(err: unknown, stage: string): Error {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (
    msg.toLowerCase().includes('failed to fetch') ||
    msg.toLowerCase().includes('networkerror') ||
    msg.toLowerCase().includes('load failed')
  ) {
    return new Error(
      `${stage}時網路連線失敗（Failed to fetch）。請確認網路連線正常、暫時關閉可能阻擋 Google Drive API 的瀏覽器擴充套件，或改貼 Google Drive 分享連結。`,
    );
  }
  return err instanceof Error ? err : new Error(msg || `${stage}失敗`);
}

async function uploadResumableToFolder(
  file: File,
  accessToken: string,
  metadata: Record<string, unknown>,
  preloadedBytes?: ArrayBuffer | null,
): Promise<{id: string; name?: string; webViewLink?: string}> {
  const mimeType = inferUploadMimeType(file);
  let initRes: Response;
  try {
    initRes = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': mimeType,
          'X-Upload-Content-Length': String(
            preloadedBytes ? preloadedBytes.byteLength : file.size || 0,
          ),
        },
        body: JSON.stringify(metadata),
      },
    );
  } catch (err) {
    throw formatDriveNetworkError(err, '建立 Google Drive 上傳工作階段');
  }

  if (!initRes.ok) {
    const errorJson = await initRes.json().catch(() => ({}));
    throw new Error(
      errorJson?.error?.message ||
        `Google Drive 建立上傳工作階段失敗 (HTTP ${initRes.status})。`,
    );
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive 未回傳 Resumable Upload 上傳位置。');
  }

  let putRes: Response;
  try {
    putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': mimeType,
      },
      body: preloadedBytes ?? file,
    });
  } catch (err) {
    throw formatDriveNetworkError(err, '傳送檔案至 Google Drive');
  }

  if (!putRes.ok) {
    const errorJson = await putRes.json().catch(() => ({}));
    throw new Error(
      errorJson?.error?.message ||
        `Google Drive Resumable 上傳失敗 (HTTP ${putRes.status})。`,
    );
  }

  return putRes.json();
}

async function uploadMultipartToFolder(
  file: File,
  accessToken: string,
  folderId: string,
  filePrefix: string,
  description: string,
): Promise<DriveUploadResult> {
  const safeBaseName = file.name.replace(/[^\w.\-\u4e00-\u9fff]/g, '_');
  const cleanName = `${filePrefix}_${Date.now()}_${safeBaseName}`;
  const mimeType = inferUploadMimeType(file);
  const metadata: Record<string, unknown> = {
    name: cleanName,
    mimeType,
    description,
  };

  if (folderId) {
    metadata.parents = [folderId];
  }

  const preloadedBytes = await readFileBytesSafely(file);

  const attemptUploadOnce = async (): Promise<{
    id: string;
    name?: string;
    webViewLink?: string;
  }> => {
    // Files > 3.5MB use resumable upload (multipart API hard-caps at 5MB)
    if (file.size > 3.5 * 1024 * 1024) {
      return uploadResumableToFolder(file, accessToken, metadata, preloadedBytes);
    }

    // Must be lowercase because Blob.type converts MIME parameters to lowercase per File API spec
    const boundary = `-------pesmathdriveboundary${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const contentTypeHeader = `multipart/related; boundary=${boundary}`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const metadataPart =
      `--${boundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      '\r\n';

    const fileHeader =
      `--${boundary}\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`;

    const multipartBlob = new Blob(
      [metadataPart, fileHeader, preloadedBytes ?? file, closeDelimiter],
      {type: contentTypeHeader},
    );

    let uploadRes: Response;
    try {
      uploadRes = await fetch(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': contentTypeHeader,
          },
          body: multipartBlob,
        },
      );
    } catch (err) {
      // Fallback once to resumable upload in case multipart POST was blocked or aborted
      try {
        return await uploadResumableToFolder(
          file,
          accessToken,
          metadata,
          preloadedBytes,
        );
      } catch {
        throw formatDriveNetworkError(err, '上傳檔案至 Google Drive');
      }
    }

    if (!uploadRes.ok) {
      const errorJson = await uploadRes.json().catch(() => ({}));
      const status = uploadRes.status;
      if (status === 413 || status === 400) {
        return uploadResumableToFolder(
          file,
          accessToken,
          metadata,
          preloadedBytes,
        );
      }
      throw new Error(
        errorJson?.error?.message ||
          `Google Drive 上傳失敗 (HTTP ${status})。請確認已同意 Google Drive 存取權限。`,
      );
    }

    return uploadRes.json();
  };

  let fileData: {id: string; name?: string; webViewLink?: string} | null = null;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      fileData = await attemptUploadOnce();
      break;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : '';
      const isTransient =
        msg.includes('429') ||
        msg.includes('500') ||
        msg.includes('502') ||
        msg.includes('503') ||
        msg.toLowerCase().includes('rate') ||
        msg.toLowerCase().includes('network') ||
        msg.toLowerCase().includes('failed to fetch');
      if (!isTransient || attempt === 2) {
        throw err;
      }
      await sleep(700 * (attempt + 1));
    }
  }

  if (!fileData?.id) {
    throw lastError instanceof Error
      ? lastError
      : new Error('Google Drive 未回傳檔案編號。');
  }

  const fileId = fileData.id;

  try {
    const permRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          role: 'reader',
          type: 'anyone',
        }),
      },
    );
    if (!permRes.ok) {
      console.warn(
        'Could not set public permission on drive file',
        await permRes.text(),
      );
    }
  } catch (err) {
    console.warn('Failed to set public reader permission:', err);
  }

  const directImageUrl = `https://lh3.googleusercontent.com/d/${fileId}`;
  const downloadUrl = `https://drive.google.com/uc?export=download&id=${fileId}`;
  const webViewLink =
    fileData.webViewLink || `https://drive.google.com/file/d/${fileId}/view`;

  return {
    fileId,
    name: fileData.name || cleanName,
    directImageUrl,
    downloadUrl,
    webViewLink,
  };
}

/**
 * 將圖片檔案上傳至登入教師的 Google 雲端硬碟指定資料夾 (PesMath_Journal_Assets)，並設為公開檢視
 */
export async function uploadImageToGoogleDrive(
  file: File,
  accessToken: string,
): Promise<DriveUploadResult> {
  if (!accessToken) {
    throw new Error('未取得 Google 授權憑證，請先登入 Google 帳號。');
  }
  const folderId = await getOrCreatePesMathFolder(accessToken);
  return uploadMultipartToFolder(
    file,
    accessToken,
    folderId,
    'pesmath',
    '由 PesMath 教學期刊發布系統上傳之文章圖檔',
  );
}

/**
 * 將百年西門 Scratch 圖庫中心圖片上傳至 PesMath_Journal_Assets/XimenScratchGallery/{folderName}
 */
export async function uploadGalleryImageToDrive(
  file: File,
  accessToken: string,
  folderName?: string,
): Promise<DriveUploadResult> {
  if (!accessToken) {
    throw new Error('未取得教師 Google Drive 授權憑證，請重新以教師帳號登入。');
  }

  const rootFolderId = await getOrCreatePesMathFolder(accessToken);
  let targetFolderId = rootFolderId;

  if (rootFolderId) {
    const galleryRootId = await getOrCreateFolder(
      'XimenScratchGallery',
      accessToken,
      rootFolderId,
      '百年西門 Scratch 舞台秀互動學習網圖庫中心素材',
    );
    if (galleryRootId) {
      targetFolderId = galleryRootId;
      const cleanedSubfolder = (folderName ?? '')
        .trim()
        .replace(/[<>:"|?*]/g, '_')
        .slice(0, 80);
      if (cleanedSubfolder) {
        const subId = await getOrCreateFolder(
          cleanedSubfolder,
          accessToken,
          galleryRootId,
          `百年西門圖庫資料夾：${cleanedSubfolder}`,
        );
        if (subId) {
          targetFolderId = subId;
        }
      }
    }
  }

  return uploadMultipartToFolder(
    file,
    accessToken,
    targetFolderId,
    'ximen',
    '由百年西門 Scratch 舞台秀互動學習網圖庫中心上傳之教學素材',
  );
}

const CUSTOM_RESOURCES_DRIVE_FOLDER_KEY = 'pesmath_resources_drive_folder_id_v1';

export function extractDriveFolderIdFromInput(rawInput: string): string {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return '';
  const folderPathMatch = trimmed.match(
    /drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/|open\?id=)([a-zA-Z0-9_-]{10,})/i,
  );
  if (folderPathMatch?.[1]) {
    return folderPathMatch[1];
  }
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/i);
  if (idParamMatch?.[1]) {
    return idParamMatch[1];
  }
  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function readCustomResourcesDriveFolderId(): string {
  try {
    return (
      localStorage.getItem(CUSTOM_RESOURCES_DRIVE_FOLDER_KEY)?.trim() || ''
    );
  } catch {
    return '';
  }
}

export function writeCustomResourcesDriveFolderId(rawOrId: string): string {
  const extracted = extractDriveFolderIdFromInput(rawOrId);
  try {
    if (extracted) {
      localStorage.setItem(CUSTOM_RESOURCES_DRIVE_FOLDER_KEY, extracted);
    } else {
      localStorage.removeItem(CUSTOM_RESOURCES_DRIVE_FOLDER_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
  return extracted;
}

export interface ResolvedResourcesDriveFolder {
  folderId: string;
  folderName: string;
  webViewLink: string;
  usedCustomFolder: boolean;
  permissionWarning?: string;
}

async function fetchAccessibleDriveFolderMeta(
  folderId: string,
  accessToken: string,
): Promise<{id: string; name: string; webViewLink: string} | null> {
  if (!folderId) return null;
  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        folderId,
      )}?fields=id,name,mimeType,trashed,webViewLink`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );
    if (!res.ok) return null;
    const data = await res.json();
    if (
      data?.id &&
      data?.mimeType === 'application/vnd.google-apps.folder' &&
      !data?.trashed
    ) {
      return {
        id: data.id,
        name: data.name || '教學資源',
        webViewLink:
          data.webViewLink ||
          `https://drive.google.com/drive/folders/${encodeURIComponent(data.id)}`,
      };
    }
  } catch {
    // Ignore inaccessible folder lookup
  }
  return null;
}

/**
 * 解析教師個人 Google 雲端硬碟「教學資源」資料夾：
 * 1. 若教師有手動指定資料夾連結且在 drive.file 權限內可存取，直接寫入該資料夾
 * 2. 自動搜尋雲端硬碟內已存在且可存取之「教學資源」資料夾（含曾重新命名者）
 * 3. 若無，追蹤曾上傳之 resource_* 檔案所屬父資料夾（如教學資源／TeachingResources）
 * 4. 最後於 PesMath_Journal_Assets 下建立「教學資源」資料夾，不再分多層子資料夾
 */
export async function resolveTeachingResourcesDriveFolder(
  accessToken: string,
  customFolderIdOverride?: string,
): Promise<ResolvedResourcesDriveFolder> {
  if (!accessToken) {
    throw new Error('未取得 Google Drive 授權憑證，請先完成 Google 帳號授權。');
  }

  const customFolderId = extractDriveFolderIdFromInput(
    customFolderIdOverride ?? readCustomResourcesDriveFolderId(),
  );
  let permissionWarning: string | undefined;

  if (customFolderId) {
    const customMeta = await fetchAccessibleDriveFolderMeta(
      customFolderId,
      accessToken,
    );
    if (customMeta) {
      return {
        folderId: customMeta.id,
        folderName: customMeta.name,
        webViewLink: customMeta.webViewLink,
        usedCustomFolder: true,
      };
    }
    permissionWarning =
      '因 Google 最小權限（drive.file）限制，無法直接寫入非本系統建立的手動資料夾，已自動改存於本系統管理之「教學資源」資料夾。';
  }

  // Search Drive for any app-accessible folder already named "教學資源"
  try {
    const namedSearchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
        "name = '教學資源' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
      )}&fields=files(id,name,webViewLink)&pageSize=5`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );
    if (namedSearchRes.ok) {
      const namedData = await namedSearchRes.json();
      const firstMatch = namedData?.files?.[0];
      if (firstMatch?.id) {
        return {
          folderId: firstMatch.id,
          folderName: firstMatch.name || '教學資源',
          webViewLink:
            firstMatch.webViewLink ||
            `https://drive.google.com/drive/folders/${encodeURIComponent(firstMatch.id)}`,
          usedCustomFolder: false,
          permissionWarning,
        };
      }
    }
  } catch {
    // Continue to next discovery step
  }

  // Trace parent folder of previous resource_* uploads if accessible under drive.file
  try {
    const fileSearchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
        "name contains 'resource_' and trashed = false",
      )}&orderBy=modifiedTime desc&pageSize=10&fields=files(id,name,parents)`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );
    if (fileSearchRes.ok) {
      const fileData = await fileSearchRes.json();
      const files: Array<{parents?: string[]}> = fileData?.files || [];
      for (const f of files) {
        const parentId = f.parents?.[0];
        if (!parentId) continue;
        const parentMeta = await fetchAccessibleDriveFolderMeta(
          parentId,
          accessToken,
        );
        if (
          parentMeta &&
          (parentMeta.name.includes('教學資源') ||
            parentMeta.name.toLowerCase().includes('teachingresources'))
        ) {
          return {
            folderId: parentMeta.id,
            folderName: parentMeta.name,
            webViewLink: parentMeta.webViewLink,
            usedCustomFolder: false,
            permissionWarning,
          };
        }
      }
    }
  } catch {
    // Continue to fallback folder creation
  }

  const rootFolderId = await getOrCreatePesMathFolder(accessToken);
  let targetFolderId = rootFolderId;

  if (rootFolderId) {
    const resourcesRootId = await getOrCreateFolder(
      '教學資源',
      accessToken,
      rootFolderId,
      'PesMath 國小數學教學資源平台 PDF / 電子書 / 封面檔案庫',
    );
    if (resourcesRootId) {
      targetFolderId = resourcesRootId;
    }
  }

  return {
    folderId: targetFolderId,
    folderName: targetFolderId === rootFolderId ? 'PesMath_Journal_Assets' : '教學資源',
    webViewLink: targetFolderId
      ? `https://drive.google.com/drive/folders/${encodeURIComponent(targetFolderId)}`
      : 'https://drive.google.com/drive/my-drive',
    usedCustomFolder: false,
    permissionWarning,
  };
}

/**
 * 將 PDF、電子書（EPUB/MD）或封面圖檔直接上傳至教師 Google Drive 的「教學資源」資料夾，並設為任何知道連結者皆可檢視
 */
export async function uploadTeachingResourceFileToDrive(
  file: File,
  accessToken: string,
  _categoryFolder?: string,
  customFolderIdOverride?: string,
): Promise<DriveUploadResult> {
  if (!accessToken) {
    throw new Error('未取得 Google Drive 授權憑證，請先完成 Google 帳號授權。');
  }

  const resolved = await resolveTeachingResourcesDriveFolder(
    accessToken,
    customFolderIdOverride,
  );

  return uploadMultipartToFolder(
    file,
    accessToken,
    resolved.folderId,
    'resource',
    '由 PesMath 國小數學教學資源平台上傳之教學資源 PDF／電子書／封面檔案',
  );
}

/**
 * 刪除教師先前透過本系統上傳至 Google Drive 的圖檔（最佳化清理，若權限不足或已刪除不阻斷 Firestore 移除）
 */
export async function deleteDriveFile(
  fileId: string,
  accessToken: string | null,
): Promise<boolean> {
  if (!fileId || !accessToken) return false;
  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

/**
 * 將 Base64 Data URL 轉成瀏覽器 File 物件，供直接上傳至個人 Google 雲端硬碟
 */
export function dataUrlToFile(dataUrl: string, fileName: string): File {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('無效的簽名圖檔資料格式。');
  }
  const mimeType = match[1];
  const base64 = match[2];
  const binaryStr = atob(base64);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return new File([bytes], fileName, {type: mimeType});
}

/**
 * 將會議簽到親筆簽名圖檔上傳至教師個人 Google 雲端硬碟：
 * 路徑為 PesMath_Journal_Assets/{folderName || 'MeetingSignatures'}/{meetingFolder}
 */
export async function uploadSignatureImageToDrive(
  dataUrl: string,
  accessToken: string,
  options: {
    meetingTitle: string;
    meetingId: string;
    signerLabel: string;
    folderName?: string;
  },
): Promise<DriveUploadResult> {
  if (!accessToken) {
    throw new Error('未取得 Google Drive 授權憑證，請先以教師管理帳號登入授權。');
  }

  const rootFolderId = await getOrCreatePesMathFolder(accessToken);
  let targetFolderId = rootFolderId;

  const baseSigFolder =
    (options.folderName || 'MeetingSignatures')
      .trim()
      .replace(/[<>:"/\\|?*]/g, '_')
      .slice(0, 60) || 'MeetingSignatures';

  if (rootFolderId) {
    const sigRootId = await getOrCreateFolder(
      baseSigFolder,
      accessToken,
      rootFolderId,
      'PesMath 會議與學校日親筆簽名圖檔存放資料夾（降低資料庫容量佔用）',
    );
    if (sigRootId) {
      targetFolderId = sigRootId;
      const cleanedMeetingFolder = (
        options.meetingTitle ||
        options.meetingId ||
        'Meeting'
      )
        .trim()
        .replace(/[<>:"/\\|?*]/g, '_')
        .slice(0, 60);
      if (cleanedMeetingFolder) {
        const subId = await getOrCreateFolder(
          cleanedMeetingFolder,
          accessToken,
          sigRootId,
          `會議場次簽名圖檔：${cleanedMeetingFolder}`,
        );
        if (subId) {
          targetFolderId = subId;
        }
      }
    }
  }

  const ext = dataUrl.startsWith('data:image/webp')
    ? 'webp'
    : dataUrl.startsWith('data:image/jpeg')
      ? 'jpg'
      : 'png';
  const safeSigner =
    (options.signerLabel || 'signer')
      .trim()
      .replace(/[^\w\-\u4e00-\u9fff]/g, '_')
      .slice(0, 32) || 'signer';
  const file = dataUrlToFile(dataUrl, `${safeSigner}.${ext}`);

  return uploadMultipartToFolder(
    file,
    accessToken,
    targetFolderId,
    'sig',
    `PesMath 簽到親筆簽名（${options.meetingTitle} - ${options.signerLabel}）`,
  );
}

/**
 * 透過 Google Drive API（或公開縮圖/CDN）讀取雲端硬碟圖片並轉為 Base64 Data URL，
 * 確保繪製 A4 PDF Canvas 時不會觸發瀏覽器跨域畫布汙染 (CORS Tainted Canvas)。
 */
export async function fetchDriveFileAsDataUrl(
  fileId: string,
  accessToken?: string | null,
): Promise<string | null> {
  if (!fileId) return null;

  const blobToDataUrl = (blob: Blob): Promise<string | null> =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });

  if (accessToken) {
    try {
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      );
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 0) {
          return await blobToDataUrl(blob);
        }
      }
    } catch {
      // Fallback to public CDN below
    }
  }

  const publicUrls = [
    `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`,
    `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w800`,
  ];
  for (const url of publicUrls) {
    try {
      const res = await fetch(url, {mode: 'cors'});
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 0 && blob.type.startsWith('image/')) {
          return await blobToDataUrl(blob);
        }
      }
    } catch {
      // Try next fallback
    }
  }

  return null;
}
