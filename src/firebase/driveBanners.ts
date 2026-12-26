const DRIVE_FOLDER_NAME = 'PlataBús Banners';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

const EXTENSION_MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg',
};

export interface DriveUploadResult {
  fileId: string;
  imageUrl: string;
  fileName: string;
  sharedPublicly: boolean;
  isVideo?: boolean;
  shareWarning?: string;
}

export function buildDriveImageUrls(fileId: string): string[] {
  const safeId = encodeURIComponent(fileId);
  return [
    `https://lh3.googleusercontent.com/d/${safeId}=w2000`,
    `https://drive.google.com/thumbnail?id=${safeId}&sz=w2000`,
    `https://drive.google.com/uc?export=view&id=${safeId}`,
  ];
}

export function buildPrimaryDriveImageUrl(fileId: string): string {
  return buildDriveImageUrls(fileId)[0];
}

export function inferImageMimeType(file: Pick<File, 'name' | 'type'>): string | null {
  const rawType = (file.type || '').trim().toLowerCase();
  if (rawType.startsWith('image/')) {
    return rawType;
  }
  const match = (file.name || '').toLowerCase().match(/\.[a-z0-9]+$/);
  if (match && EXTENSION_MIME_MAP[match[0]]?.startsWith('image/')) {
    return EXTENSION_MIME_MAP[match[0]];
  }
  return null;
}

export function inferBannerMediaMimeType(
  file: Pick<File, 'name' | 'type'>
): { mimeType: string; isVideo: boolean } | null {
  const rawType = (file.type || '').trim().toLowerCase();
  if (rawType.startsWith('image/')) {
    return { mimeType: rawType, isVideo: false };
  }
  if (rawType.startsWith('video/')) {
    return { mimeType: rawType, isVideo: true };
  }
  const match = (file.name || '').toLowerCase().match(/\.[a-z0-9]+$/);
  if (match && EXTENSION_MIME_MAP[match[0]]) {
    const mapped = EXTENSION_MIME_MAP[match[0]];
    return { mimeType: mapped, isVideo: mapped.startsWith('video/') };
  }
  return null;
}

/**
 * Builds an RFC 2387 `multipart/related` request body required by Google Drive API v3
 * (`uploadType=multipart`). Using `FormData` sends `multipart/form-data`, which Drive rejects
 * or misparses.
 */
export function buildDriveMultipartBody(
  metadata: { name: string; mimeType: string; parents?: string[] },
  fileBlob: Blob,
  mimeType: string,
  boundary = `platabus_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
): { contentType: string; body: Blob } {
  const metaPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`;
  const closingPart = `\r\n--${boundary}--`;
  return {
    contentType: `multipart/related; boundary=${boundary}`,
    body: new Blob([metaPart, fileBlob, closingPart], {
      type: `multipart/related; boundary=${boundary}`,
    }),
  };
}

export class DriveAuthError extends Error {
  constructor(
    message = 'Tu sesión de Google Drive expiró o no tiene permisos. Haz clic en "Conectar Google Drive" y acepta el acceso a archivos.'
  ) {
    super(message);
    this.name = 'DriveAuthError';
  }
}

interface ParsedDriveError {
  message: string;
  reasons: string[];
}

export function parseDriveApiError(rawText: string, status: number): ParsedDriveError {
  let message = '';
  const reasons: string[] = [];
  if (rawText) {
    try {
      const json = JSON.parse(rawText) as {
        error?: {
          message?: string;
          status?: string;
          errors?: Array<{ reason?: string; message?: string }>;
          details?: Array<{ reason?: string }>;
        };
      };
      if (json.error?.message) message = json.error.message;
      if (json.error?.status) reasons.push(json.error.status);
      for (const e of json.error?.errors ?? []) {
        if (e.reason) reasons.push(e.reason);
      }
      for (const d of json.error?.details ?? []) {
        if (d.reason) reasons.push(d.reason);
      }
    } catch {
      message = rawText.slice(0, 180);
    }
  }
  return {
    message: message || `Error HTTP ${status} de Google Drive`,
    reasons,
  };
}

function throwForDriveResponse(status: number, rawText: string, actionLabel: string): never {
  const parsed = parseDriveApiError(rawText, status);
  const reasonsLower = parsed.reasons.map((r) => r.toLowerCase());
  const msgLower = parsed.message.toLowerCase();

  if (status === 401) {
    throw new DriveAuthError();
  }
  if (
    status === 403 &&
    (reasonsLower.includes('access_token_scope_insufficient') ||
      reasonsLower.includes('insufficientpermissions') ||
      msgLower.includes('insufficient authentication scopes') ||
      msgLower.includes('insufficient permission'))
  ) {
    throw new DriveAuthError(
      'Falta el permiso de Google Drive en tu sesión. Haz clic en "Conectar Google Drive" y marca la casilla de permiso para archivos.'
    );
  }
  if (
    status === 403 &&
    (reasonsLower.includes('accessnotconfigured') ||
      reasonsLower.includes('service_disabled') ||
      msgLower.includes('google drive api has not been used') ||
      msgLower.includes('is disabled'))
  ) {
    throw new Error(
      'La API de Google Drive no está habilitada todavía en el proyecto de Google Cloud. Actívala en la consola de Google Cloud y vuelve a intentar.'
    );
  }
  if (
    status === 403 &&
    (reasonsLower.includes('storagequotaexceeded') || msgLower.includes('storage quota'))
  ) {
    throw new Error('Tu cuenta de Google Drive no tiene espacio disponible para subir la imagen.');
  }

  throw new Error(`${actionLabel} (${status}): ${parsed.message}`);
}

async function ensureDriveFolder(accessToken: string): Promise<string | null> {
  const escapedName = DRIVE_FOLDER_NAME.replace(/'/g, "\\'");
  const query = encodeURIComponent(
    `name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await fetch(
    `${DRIVE_FILES_API}?q=${query}&fields=files(id,name)&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!searchRes.ok) {
    const errText = await searchRes.text().catch(() => '');
    if (searchRes.status === 401 || searchRes.status === 403) {
      throwForDriveResponse(searchRes.status, errText, 'No se pudo acceder a Google Drive');
    }
    return null;
  }

  const data = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (data.files && data.files.length > 0) {
    return data.files[0].id;
  }

  const createRes = await fetch(DRIVE_FILES_API, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    if (createRes.status === 401 || createRes.status === 403) {
      throwForDriveResponse(
        createRes.status,
        errText,
        'No se pudo crear la carpeta en Google Drive'
      );
    }
    return null;
  }
  const folder = (await createRes.json()) as { id?: string };
  return folder.id ?? null;
}

export async function uploadBannerToDrive(
  file: File,
  accessToken: string,
  bannerTitle?: string
): Promise<DriveUploadResult> {
  const media = inferBannerMediaMimeType(file);
  if (!media) {
    throw new Error(
      'Selecciona una imagen (PNG, JPG, WebP, GIF, AVIF) o un video (MP4, WebM, MOV).'
    );
  }
  const { mimeType, isVideo } = media;
  const MAX_BYTES = isVideo ? 50 * 1024 * 1024 : 15 * 1024 * 1024;
  if (file.size > MAX_BYTES) {
    throw new Error(
      isVideo
        ? 'El video supera el límite de 50 MB.'
        : 'La imagen supera el límite de 15 MB.'
    );
  }
  if (file.size === 0) {
    throw new Error('El archivo seleccionado está vacío.');
  }

  const folderId = await ensureDriveFolder(accessToken);
  const cleanTitle = (bannerTitle || file.name || 'banner')
    .replace(/[^\w\sáéíóúÁÉÍÓÚñÑ.-]/g, '')
    .trim()
    .slice(0, 80);
  const extMatch = file.name.match(/\.[a-zA-Z0-9]+$/);
  const safeName = `${cleanTitle || 'banner'}-${Date.now()}${extMatch ? extMatch[0].toLowerCase() : ''}`;

  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: safeName,
    mimeType,
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const { contentType, body } = buildDriveMultipartBody(metadata, file, mimeType);
  const uploadRes = await fetch(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,mimeType`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': contentType,
      },
      body,
    }
  );
  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '');
    throwForDriveResponse(uploadRes.status, errText, 'Error al subir la imagen a Google Drive');
  }
  const uploaded = (await uploadRes.json()) as { id?: string; name?: string };
  if (!uploaded.id) {
    throw new Error('Google Drive no devolvió el identificador del archivo subido.');
  }

  // Try making the banner readable by anyone with the link so public visitors can view it
  let sharedPublicly = false;
  let shareWarning: string | undefined;
  const permRes = await fetch(
    `${DRIVE_FILES_API}/${encodeURIComponent(uploaded.id)}/permissions`,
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
    }
  );

  if (permRes.ok) {
    sharedPublicly = true;
  } else if (permRes.status === 401) {
    throw new DriveAuthError();
  } else {
    const permErrText = await permRes.text().catch(() => '');
    const parsed = parseDriveApiError(permErrText, permRes.status);
    shareWarning =
      `Tu cuenta de Google Drive restringió compartir el archivo públicamente (${parsed.message}). ` +
      'Ábrelo en Drive con el ícono de enlace y cambia el acceso a "Cualquier persona con el enlace" (Lector) si deseas que todos los visitantes lo vean.';
  }

  return {
    fileId: uploaded.id,
    imageUrl: isVideo
      ? `https://drive.google.com/file/d/${encodeURIComponent(uploaded.id)}/preview`
      : buildPrimaryDriveImageUrl(uploaded.id),
    fileName: uploaded.name || safeName,
    sharedPublicly,
    isVideo,
    shareWarning,
  };
}

export async function deleteBannerFromDrive(
  fileId: string,
  accessToken: string
): Promise<boolean> {
  const res = await fetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) return true;
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 401 || res.status === 403) {
      throwForDriveResponse(res.status, errText, 'No se pudo eliminar el archivo de Google Drive');
    }
    return false;
  }
  return true;
}
