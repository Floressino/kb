# PDF Converter V2

## Features

- Asynchronous PDF-to-HTML article conversion.
- Text, tables, images and original PDF attachments.
- English and Russian OCR.
- Explicit scanned-image exclusion.
- Protected PDF and image delivery.
- Article revision binding and history preservation.
- Automatic cleanup of expired unbound imports.

## Acceptance

- Backend: 1478 tests, 1311 passed, 167 skipped.
- Frontend: 185 passed, no failures.
- Main and extended browser scenarios passed.
- English and Russian OCR API scenarios passed.
- Damaged PDF handling passed.
- Automatic cleanup removed four imports and seven files.
- Saved materials and all article revisions preserved.

Real business PDF acceptance was deferred by the owner.
Some manual OCR dialog and error/close UI checks remain open.

## Deployment

Existing installations require verification and application
of migrations 11, 12 and 13 before starting the new app.

Do not initialize an existing database from the fresh schema.

Application and PDF worker must share the same release image.

PDF and PDF-image directories must be writable by UID/GID
10001. Nginx requires read-only access to both directories.

The PDF worker requires Tesseract with eng and rus languages.

Preserve existing database volumes, session configuration,
TLS certificates, published ports and upload directories.

Verify existing video and HLS access after changing the
Nginx worker identity.

Back up database and files before deployment. Retain previous
images and Compose configuration for rollback.
