import { completeAssetRevision, type SourceFile, type SourceUpload } from '../../api/assets';
import { ApiRequestError, type ApiClient } from '../../api/client';

export const materialTypes = {
  document: 'Document',
  photo: 'Photo',
  font: 'Font',
  note: 'Pasted note',
} satisfies Record<SourceFile['kind'], string>;

export type UploadKind = Exclude<SourceFile['kind'], 'note'>;

const extensions = {
  document: ['.pdf', '.docx', '.txt'],
  photo: ['.jpg', '.jpeg', '.png'],
  font: ['.ttf', '.otf', '.woff', '.woff2'],
} satisfies Record<UploadKind, string[]>;

export function acceptFor(kind?: UploadKind): string {
  return (kind ? extensions[kind] : Object.values(extensions).flat()).join(',');
}
export const acceptedFiles = acceptFor();
export function isUploadKind(value: string): value is UploadKind {
  return Object.hasOwn(extensions, value);
}
const kindMessages: Record<UploadKind, string> = {
  document: 'Choose a PDF, DOCX or TXT file for Document.',
  photo: 'Choose a JPEG or PNG file for Photo.',
  font: 'Choose a TTF, OTF, WOFF or WOFF2 file for Font.',
};
export const maxNoteLength = 100_000;
export const maxNameLength = 255;
const maxFileSize = 20 * 1024 * 1024;
const unsupportedNameCharacters = /[\uD800-\uDFFF]/;

export function fileExtension(name: string) {
  const index = name.lastIndexOf('.');
  return index > 0 ? name.slice(index).toLowerCase() : '';
}

export function validateFile(file: File, kind: UploadKind): string | undefined {
  if (file.size > maxFileSize) return 'This file exceeds the 20 MiB limit.';
  if (!file.size) return 'This file is empty. Choose a file with content.';
  if (
    !file.name.trim() ||
    file.name.length > maxNameLength ||
    unsupportedNameCharacters.test(file.name)
  ) {
    return 'Use a filename up to 255 characters without emoji.';
  }
  const extension = fileExtension(file.name);
  if (!Object.values(extensions).some((allowed) => allowed.includes(extension))) {
    return 'Unsupported file type. Choose PDF, DOCX, TXT, JPEG, PNG, TTF, OTF, WOFF or WOFF2.';
  }
  if (!extensions[kind].includes(extension)) {
    return kindMessages[kind];
  }
}

export function validateNote(name: string, text: string): string | undefined {
  if (!name.trim() || !text.trim()) return 'Enter a note title and text.';
  if (name.trim().length > maxNameLength || text.length > maxNoteLength) {
    return 'Use up to 255 characters for the title and 100,000 for the note.';
  }
  if (unsupportedNameCharacters.test(name) || unsupportedNameCharacters.test(text)) {
    return 'Remove emoji or other unsupported characters from the note.';
  }
}

export const uploadSteps = {
  preparing: 'Preparing checksum…',
  uploading: 'Uploading original…',
  verifying: 'Verifying uploaded bytes…',
};

export type UploadStep = keyof typeof uploadSteps;

export function storageUrl(value: string) {
  const url = URL.parse(value);
  if (url?.protocol !== 'https:' && url?.protocol !== 'http:') {
    throw new Error('The API returned an invalid file storage link.');
  }
  return value;
}

export async function uploadAsset(
  client: ApiClient,
  brandId: string,
  file: File,
  create: (sha256: string) => Promise<SourceUpload>,
  onStep: (step: UploadStep) => void,
) {
  onStep('preparing');
  if (!globalThis.isSecureContext) {
    throw new Error('Open the app over HTTPS or localhost to upload files.');
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  const upload = await create(sha256);
  onStep('uploading');
  const url = storageUrl(upload.upload_url);
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'PUT',
      body: file,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    throw new Error('Couldn’t reach file storage. Try uploading again.');
  }
  if (!response.ok) throw new Error('File storage rejected the upload. Try uploading again.');
  onStep('verifying');
  return completeAssetRevision(client, brandId, upload.file.id, upload.revision.revision);
}

export function uploadError(error: unknown) {
  if (error instanceof ApiRequestError && error.code !== null) {
    switch (error.code) {
      case 'UNSUPPORTED_FILE_TYPE':
        return 'The file contents are an unsupported type. Choose a supported original file.';
      case 'UPLOAD_CHECKSUM_MISMATCH':
        return 'The uploaded bytes didn’t match the checksum. Try uploading the original again.';
      case 'UPLOAD_SIZE_MISMATCH':
        return 'The uploaded file size differed from the expected size. Try uploading again.';
      case 'UPLOAD_MISSING':
        return 'The file didn’t reach storage. Try uploading again.';
      case 'UPLOAD_PENDING':
        return 'This upload is incomplete. Finish uploading the file and try again.';
      case 'REVISION_CONFLICT':
        return 'The file changed while you were working. Check its latest version and try again.';
      case 'FILE_TOO_LARGE':
        return 'The server rejected the file size. Choose a file up to 20 MiB.';
      default:
        return `Couldn’t complete the file request. Try again. (Code: ${error.code})`;
    }
  }
  return error instanceof Error ? error.message : 'Couldn’t save the file. Try again.';
}

export function downloadStorageFile(url: string, fileName: string) {
  const link = document.createElement('a');
  link.href = storageUrl(url);
  link.download = fileName;
  link.referrerPolicy = 'no-referrer';
  link.click();
}

export function assetDate(date: string, timeZone: string) {
  return new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone }).format(new Date(date));
}
