import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '../../api/client';
import { uploadError } from './assetFiles';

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
