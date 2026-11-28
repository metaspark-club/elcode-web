import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '../../api/client';
import { assetDate, acceptFor, uploadError, validateFile } from './assetFiles';

it('accepts TTF, OTF, WOFF and WOFF2 files for Font', () => {
  for (const extension of ['ttf', 'otf', 'woff', 'woff2']) {
    expect(validateFile(new File(['font'], `brand.${extension}`), 'font')).toBeUndefined();
  }
});

it('rejects a font file for Photo and a PNG for Font', () => {
  expect(validateFile(new File(['font'], 'brand.ttf'), 'photo')).toBe(
    'Choose a JPEG or PNG file for Photo.',
  );
  expect(validateFile(new File(['photo'], 'logo.png'), 'font')).toBe(
    'Choose a TTF, OTF, WOFF or WOFF2 file for Font.',
  );
});

it('acceptFor lists only the kind’s extensions', () => {
  expect(acceptFor('font')).toBe('.ttf,.otf,.woff,.woff2');
  expect(acceptFor('photo')).toBe('.jpg,.jpeg,.png');
  expect(acceptFor('document')).toBe('.pdf,.docx,.txt');
  expect(acceptFor()).toBe('.pdf,.docx,.txt,.jpg,.jpeg,.png,.ttf,.otf,.woff,.woff2');
});

describe('uploadError', () => {
  it.each([
    {
      scenario: 'a renamed file with the wrong type',
      status: 422,
      code: 'UNSUPPORTED_FILE_TYPE',
      message: 'The file contents are an unsupported type. Choose a supported original file.',
    },
    {
      scenario: 'a checksum mismatch',
      status: 422,
      code: 'UPLOAD_CHECKSUM_MISMATCH',
      message: 'The uploaded bytes didn’t match the checksum. Try uploading the original again.',
    },
    {
      scenario: 'a size mismatch',
      status: 422,
      code: 'UPLOAD_SIZE_MISMATCH',
      message: 'The uploaded file size differed from the expected size. Try uploading again.',
    },
    {
      scenario: 'an upload that never reached storage',
      status: 409,
      code: 'UPLOAD_MISSING',
      message: 'The file didn’t reach storage. Try uploading again.',
    },
    {
      scenario: 'a pending upload',
      status: 409,
      code: 'UPLOAD_PENDING',
      message: 'This upload is incomplete. Finish uploading the file and try again.',
    },
    {
      scenario: 'a revision conflict',
      status: 409,
      code: 'REVISION_CONFLICT',
      message: 'The file changed while you were working. Check its latest version and try again.',
    },
    {
      scenario: 'a file over the size limit',
      status: 413,
      code: 'FILE_TOO_LARGE',
      message: 'The server rejected the file size. Choose a file up to 20 MiB.',
    },
    {
      scenario: 'an unknown API error code',
      status: 409,
      code: 'UNRECOGNIZED_ERROR',
      message: 'Couldn’t complete the file request. Try again. (Code: UNRECOGNIZED_ERROR)',
    },
  ])('shows the appropriate message for $scenario', ({ status, code, message }) => {
    const error = new ApiRequestError('Internal API details', status, code, 'asset-test');

    expect(uploadError(error)).toBe(message);
  });

  it('keeps the connection message when the API could not be reached', () => {
    const message = "Couldn't reach the API. Check that it's running.";

    expect(uploadError(new ApiRequestError(message, null, null, null))).toBe(message);
  });
});

it('formats asset timestamps in the workspace timezone', () => {
  expect(assetDate('2026-11-24T23:30:00Z', 'Africa/Cairo')).toBe('Nov 25, 2026');
  expect(assetDate('2026-11-24T23:30:00Z', 'Europe/London')).toBe('Nov 24, 2026');
});
