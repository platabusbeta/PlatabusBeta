const DRIVE_FOLDER_NAME = 'PlataBús Banners';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

export interface DriveUploadResult {
  fileId: string;
  imageUrl: string;
  fileName: string;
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

export class DriveAuthError extends Error {
  constructor(message = 'Tu sesión de Google Drive expiró. Vuelve a conectar Google Drive para continuar.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

async function ensureDriveFolder(accessToken: string): Promise<string | null> {
  const query = encodeURIComponent(
    `name = '${DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await fetch(
    `${DRIVE_FILES_API}?q=${query}&fields=files(id,name)&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (searchRes.status === 401) throw new DriveAuthError();
  if (searchRes.ok) {
    const data = (await searchRes.json()) as { files?: Array<{ id: string }> };
    if (data.files && data.files.length > 0) {
      return data.files[0].id;
    }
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
  if (createRes.status === 401) throw new DriveAuthError();
  if (!createRes.ok) return null;
  const folder = (await createRes.json()) as { id?: string };
  return folder.id ?? null;
}

export async function uploadBannerToDrive(
  file: File,
  accessToken: string,
  bannerTitle?: string
): Promise<DriveUploadResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecciona un archivo de imagen válido (PNG, JPG, WebP, GIF, etc.).');
  }
  const MAX_BYTES = 15 * 1024 * 1024;
  if (file.size > MAX_BYTES) {
    throw new Error('La imagen supera el límite de 15 MB.');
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
    mimeType: file.type,
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', file);

  const uploadRes = await fetch(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,mimeType`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    }
  );
  if (uploadRes.status === 401) throw new DriveAuthError();
  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '');
    throw new Error(`Error al subir la imagen a Google Drive (${uploadRes.status}): ${errText.slice(0, 140)}`);
  }
  const uploaded = (await uploadRes.json()) as { id: string; name: string };

  // Make the banner readable by anyone with the link so public visitors can see it
  const permRes = await fetch(`${DRIVE_FILES_API}/${encodeURIComponent(uploaded.id)}/permissions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      role: 'reader',
      type: 'anyone',
    }),
  });
  if (permRes.status === 401) throw new DriveAuthError();

  return {
    fileId: uploaded.id,
    imageUrl: buildPrimaryDriveImageUrl(uploaded.id),
    fileName: uploaded.name,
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
  if (res.status === 401) throw new DriveAuthError();
  if (res.status === 404) return true;
  return res.ok;
}
