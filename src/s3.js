'use strict';
const {
  S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadBucketCommand,
} = require('@aws-sdk/client-s3');
const { createPresignedPost } = require('@aws-sdk/s3-presigned-post');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const config = require('./config');

let client;
function s3() {
  if (!client) {
    client = new S3Client({
      region: config.region,
      ...(config.s3Endpoint ? { endpoint: config.s3Endpoint, forcePathStyle: true } : {}),
    });
  }
  return client;
}

// Origin the browser talks to for uploads and file views (used by the CSP).
function publicOrigin() {
  if (config.s3Endpoint) return new URL(config.s3Endpoint).origin;
  return `https://${config.bucket}.s3.${config.region}.amazonaws.com`;
}

// Presigned POST: S3 itself refuses the upload if the key, type or size differ.
async function presignUpload({ key, contentType, maxBytes }) {
  return createPresignedPost(s3(), {
    Bucket: config.bucket,
    Key: key,
    Conditions: [
      ['content-length-range', 1, maxBytes],
      ['eq', '$Content-Type', contentType],
    ],
    Fields: { 'Content-Type': contentType },
    Expires: 300,
  });
}

async function presignDownload(key, { expiresIn = 300, filename } = {}) {
  const cmd = new GetObjectCommand({
    Bucket: config.bucket,
    Key: key,
    ...(filename ? { ResponseContentDisposition: `attachment; filename="${filename}"` } : {}),
  });
  return getSignedUrl(s3(), cmd, { expiresIn });
}

// Returns { size, contentType } or null if the object does not exist.
async function head(key) {
  try {
    const out = await s3().send(new HeadObjectCommand({ Bucket: config.bucket, Key: key }));
    return { size: out.ContentLength, contentType: out.ContentType };
  } catch (err) {
    if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) return null;
    throw err;
  }
}

// First bytes of an object, used to check the file really is the type it claims.
async function firstBytes(key, n = 16) {
  const out = await s3().send(new GetObjectCommand({ Bucket: config.bucket, Key: key, Range: `bytes=0-${n - 1}` }));
  return Buffer.from(await out.Body.transformToByteArray());
}

async function getBytes(key) {
  const out = await s3().send(new GetObjectCommand({ Bucket: config.bucket, Key: key }));
  return Buffer.from(await out.Body.transformToByteArray());
}

async function put(key, body, contentType) {
  await s3().send(new PutObjectCommand({ Bucket: config.bucket, Key: key, Body: body, ContentType: contentType }));
}

async function remove(key) {
  await s3().send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
}

async function headBucket() {
  await s3().send(new HeadBucketCommand({ Bucket: config.bucket }));
}

module.exports = { s3, publicOrigin, presignUpload, presignDownload, head, firstBytes, getBytes, put, remove, headBucket };
