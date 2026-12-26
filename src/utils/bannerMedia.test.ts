import assert from 'node:assert/strict';
import test from 'node:test';
import { BannerRecord } from '../types/transit.ts';
import {
  isExternalPseudoDriveId,
  parseBannerMedia,
  parseVideoLinkInput,
} from './bannerMedia.ts';

function makeBanner(overrides: Partial<BannerRecord>): BannerRecord {
  return {
    id: 'b1',
    title: 'Demo',
    driveFileId: 'abcde12345',
    imageUrl: 'https://lh3.googleusercontent.com/d/abcde12345=w2000',
    altText: 'Demo',
    linkUrl: '',
    active: true,
    displayOrder: 0,
    createdByUid: 'admin',
    createdAt: '2026-12-26T00:00:00.000Z',
    updatedAt: '2026-12-26T00:00:00.000Z',
    ...overrides,
  };
}

test('parses YouTube Shorts links into valid Firestore banner fields and embed media', () => {
  const parsed = parseVideoLinkInput('https://www.youtube.com/shorts/dQw4w9WgXcQ');
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.kind, 'youtube');
  assert.equal(parsed.driveFileId, 'yt_dQw4w9WgXcQ');
  assert.equal(isExternalPseudoDriveId(parsed.driveFileId), true);

  const media = parseBannerMedia(
    makeBanner({
      driveFileId: parsed.driveFileId,
      imageUrl: parsed.imageUrl,
      linkUrl: parsed.linkUrl,
      altText: `${parsed.altPrefix}Video informativo`,
    })
  );
  assert.equal(media.kind, 'youtube');
  assert.equal(media.isVideo, true);
  assert.ok(media.embedUrl?.includes('dQw4w9WgXcQ'));
});

test('parses Google Drive video links and direct MP4 links accurately', () => {
  const drive = parseVideoLinkInput('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing');
  assert.equal(drive.ok, true);
  if (drive.ok) {
    assert.equal(drive.kind, 'drive_video');
    assert.equal(drive.driveFileId, '1AbCdEfGhIjKlMnOp');
    assert.equal(isExternalPseudoDriveId(drive.driveFileId), false);
    const media = parseBannerMedia(
      makeBanner({
        driveFileId: drive.driveFileId,
        imageUrl: drive.imageUrl,
        altText: '[VIDEO] Clip',
      })
    );
    assert.equal(media.kind, 'drive_video');
    assert.equal(media.isVideo, true);
    assert.ok(media.embedUrl?.endsWith('/preview'));
  }

  const mp4 = parseVideoLinkInput('https://example.com/media/aviso.mp4');
  assert.equal(mp4.ok, true);
  if (mp4.ok) {
    assert.equal(mp4.kind, 'direct_video');
    assert.ok(mp4.driveFileId.startsWith('vid_'));
    const media = parseBannerMedia(
      makeBanner({
        driveFileId: mp4.driveFileId,
        imageUrl: mp4.imageUrl,
      })
    );
    assert.equal(media.kind, 'direct_video');
    assert.equal(media.isVideo, true);
    assert.equal(media.videoUrl, 'https://example.com/media/aviso.mp4');
  }
});

test('keeps existing Google Drive image posters as image media', () => {
  const media = parseBannerMedia(makeBanner({}));
  assert.equal(media.kind, 'image');
  assert.equal(media.isVideo, false);
  assert.ok(media.posterCandidates.length >= 1);
});
