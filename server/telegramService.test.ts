import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTelegramTxTracker,
  detectSafeImageFormat,
  redactTelegramSecrets,
  sendTelegramPhotoPost,
  TELEGRAM_MAX_CAPTION_CHARS,
  testTelegramConnection,
  validateTelegramButtonUrl,
  type FetchLike,
} from './telegramService';

// Minimal valid PNG header (16 bytes)
const SAMPLE_PNG_BUF = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

// Minimal valid JPEG header (16 bytes)
const SAMPLE_JPEG_BUF = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46,
  0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
]);

test('testTelegramConnection reports missing TELEGRAM_BOT_TOKEN / TELEGRAM_CHANNEL_ID cleanly', async () => {
  const missingBoth = await testTelegramConnection({ botToken: '', channelId: '' });
  assert.equal(missingBoth.ok, false);
  assert.equal(missingBoth.code, 'CONFIG_MISSING');
  assert.match(missingBoth.message, /TELEGRAM_BOT_TOKEN/);
  assert.match(missingBoth.message, /TELEGRAM_CHANNEL_ID/);
  assert.equal(missingBoth.steps.getMe, 'skipped');

  const missingChannel = await testTelegramConnection({ botToken: '123:abc', channelId: '' });
  assert.equal(missingChannel.ok, false);
  assert.equal(missingChannel.code, 'CONFIG_MISSING');
  assert.match(missingChannel.message, /TELEGRAM_CHANNEL_ID/);
});

test('testTelegramConnection verifies getMe, getChat, getChatMember, and can_post_messages without sending any message', async () => {
  const calledMethods: string[] = [];

  const mockFetch: FetchLike = async (input) => {
    const urlStr = String(input);
    if (urlStr.includes('/getMe')) {
      calledMethods.push('getMe');
      return new Response(
        JSON.stringify({
          ok: true,
          result: { id: 9001, is_bot: true, first_name: 'Öğretmen Büşra Bot', username: 'ogretmenbusra_bot' },
        }),
        { status: 200 },
      );
    }
    if (urlStr.includes('/getChat?')) {
      calledMethods.push('getChat');
      return new Response(
        JSON.stringify({
          ok: true,
          result: { id: -100123456, type: 'channel', title: 'Öğretmen Büşra Kanalı', username: 'ogretmenbusra' },
        }),
        { status: 200 },
      );
    }
    if (urlStr.includes('/getChatMember')) {
      calledMethods.push('getChatMember');
      return new Response(
        JSON.stringify({
          ok: true,
          result: { status: 'administrator', can_post_messages: true },
        }),
        { status: 200 },
      );
    }
    throw new Error(`Unexpected Telegram call: ${urlStr}`);
  };

  const res = await testTelegramConnection(
    { botToken: '99999:SUPER_SECRET_TOKEN', channelId: '@ogretmenbusra' },
    mockFetch,
  );

  assert.equal(res.ok, true);
  assert.deepEqual(calledMethods, ['getMe', 'getChat', 'getChatMember']);
  assert.equal(res.bot?.username, 'ogretmenbusra_bot');
  assert.equal(res.channel?.title, 'Öğretmen Büşra Kanalı');
  assert.equal(res.permissions?.isAdmin, true);
  assert.equal(res.permissions?.canPostMessages, true);
  assert.equal(res.steps.canPostMessages, 'passed');
  assert.equal(JSON.stringify(res).includes('SUPER_SECRET_TOKEN'), false);
});

test('testTelegramConnection fails clearly when bot lacks can_post_messages or token is invalid (never leaks token)', async () => {
  const noPostRightFetch: FetchLike = async (input) => {
    const urlStr = String(input);
    if (urlStr.includes('/getMe')) {
      return new Response(JSON.stringify({ ok: true, result: { id: 7, username: 'busra_bot', first_name: 'Bot' } }), { status: 200 });
    }
    if (urlStr.includes('/getChat?')) {
      return new Response(JSON.stringify({ ok: true, result: { id: -1001, type: 'channel', title: 'Test Kanalı' } }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true, result: { status: 'administrator', can_post_messages: false } }), { status: 200 });
  };

  const noRightRes = await testTelegramConnection(
    { botToken: '111:SECRET_XYZ', channelId: '-1001' },
    noPostRightFetch,
  );
  assert.equal(noRightRes.ok, false);
  assert.equal(noRightRes.permissions?.isAdmin, true);
  assert.equal(noRightRes.permissions?.canPostMessages, false);
  assert.match(noRightRes.message, /can_post_messages/);

  const badTokenFetch: FetchLike = async () =>
    new Response(
      JSON.stringify({ ok: false, error_code: 401, description: 'Unauthorized for 111:SECRET_XYZ' }),
      { status: 401 },
    );

  const badRes = await testTelegramConnection(
    { botToken: '111:SECRET_XYZ', channelId: '-1001' },
    badTokenFetch,
  );
  assert.equal(badRes.ok, false);
  assert.equal(badRes.code, 'UNAUTHORIZED');
  assert.equal(JSON.stringify(badRes).includes('SECRET_XYZ'), false);
});

test('sendTelegramPhotoPost sends multipart PNG with Turkish caption, inline URL button, zero allow_paid_broadcast, and blocks duplicates', async () => {
  let capturedFormData: FormData | null = null;
  let callCount = 0;

  const mockFetch: FetchLike = async (_input, init) => {
    callCount += 1;
    capturedFormData = init?.body as FormData;
    return new Response(
      JSON.stringify({
        ok: true,
        result: {
          message_id: 4521,
          chat: { id: -100123, type: 'channel', title: 'Öğretmen Büşra', username: 'ogretmenbusra' },
        },
      }),
      { status: 200 },
    );
  };

  const tracker = createTelegramTxTracker();
  const env = { botToken: '12345:TOP_SECRET', channelId: '@ogretmenbusra' };
  const input = {
    photoBuffer: SAMPLE_PNG_BUF,
    photoMimeType: 'image/png',
    photoFileName: 'a-sesi-telegram-1080x1080.png',
    caption: '📚 1. Sınıf Türkçe Çalışma Kağıdı (ğüşiöçİĞÜŞÖÇ)\nhttps://ogretmenbusra.com/materyal/a-sesi?utm_source=telegram',
    buttonText: 'Ücretsiz İndir — ogretmenbusra.com',
    buttonUrl: 'https://ogretmenbusra.com/materyal/a-sesi?utm_source=telegram&utm_medium=social',
    transactionId: 'telegram::material_1::2026-12-25T10:00:00Z::r1',
  };

  const first = await sendTelegramPhotoPost(input, env, mockFetch, tracker);
  assert.equal(first.ok, true);
  assert.equal(first.outcome, 'sent');
  assert.equal(first.messageId, '4521');
  assert.equal(callCount, 1);
  const formData = capturedFormData as FormData | null;
  assert.ok(formData !== null);
  assert.equal(formData.get('chat_id'), '@ogretmenbusra');
  assert.equal(formData.get('caption'), input.caption);
  // CRITICAL: never enable paid Telegram Stars broadcast
  assert.equal(formData.has('allow_paid_broadcast'), false);

  const markupRaw = String(formData.get('reply_markup'));
  const markup = JSON.parse(markupRaw) as { inline_keyboard: Array<Array<{ text: string; url: string }>> };
  assert.equal(markup.inline_keyboard[0][0].url, input.buttonUrl);
  assert.equal(markup.inline_keyboard[0][0].text, input.buttonText);

  // Second call with identical transactionId MUST be blocked
  const duplicate = await sendTelegramPhotoPost(input, env, mockFetch, tracker);
  assert.equal(duplicate.ok, false);
  assert.equal(duplicate.outcome, 'duplicate');
  assert.equal(duplicate.code, 'DUPLICATE_POST');
  assert.equal(callCount, 1);

  // Updated revision or explicit forceResend succeeds
  const updatedRev = await sendTelegramPhotoPost(
    { ...input, transactionId: 'telegram::material_1::2026-12-25T12:00:00Z::r2' },
    env,
    mockFetch,
    tracker,
  );
  assert.equal(updatedRev.ok, true);
  assert.equal(callCount, 2);
});

test('sendTelegramPhotoPost handles timeout as unverified without auto-retry and validates caption/photo/button security', async () => {
  const tracker = createTelegramTxTracker();
  const env = { botToken: '123:SECRET_999', channelId: '@ogretmenbusra' };

  // Caption > 1024 rejected before network call
  const tooLong = await sendTelegramPhotoPost(
    {
      photoBuffer: SAMPLE_JPEG_BUF,
      photoMimeType: 'image/jpeg',
      photoFileName: 'test.jpg',
      caption: 'a'.repeat(TELEGRAM_MAX_CAPTION_CHARS + 1),
      transactionId: 'telegram::m2::t1::r1',
    },
    env,
    async () => {
      throw new Error('Should not call network');
    },
    tracker,
  );
  assert.equal(tooLong.ok, false);
  assert.equal(tooLong.code, 'BAD_REQUEST');

  // Timeout -> outcome: unverified, ZERO automatic retries
  let attempts = 0;
  const abortFetch: FetchLike = async () => {
    attempts += 1;
    const err = new Error('The operation was aborted');
    err.name = 'AbortError';
    throw err;
  };
  const unverified = await sendTelegramPhotoPost(
    {
      photoBuffer: SAMPLE_JPEG_BUF,
      photoMimeType: 'image/jpeg',
      photoFileName: 'test.jpg',
      caption: 'Test gönderi',
      transactionId: 'telegram::m3::t1::r1',
    },
    env,
    abortFetch,
    tracker,
  );
  assert.equal(unverified.ok, false);
  assert.equal(unverified.outcome, 'unverified');
  assert.equal(unverified.code, 'OUTCOME_UNVERIFIED');
  assert.equal(attempts, 1);

  // ok=false never treated as success
  const failFetch: FetchLike = async () =>
    new Response(JSON.stringify({ ok: false, error_code: 400, description: 'Bad Request' }), { status: 400 });
  const notOk = await sendTelegramPhotoPost(
    {
      photoBuffer: SAMPLE_PNG_BUF,
      photoMimeType: 'image/png',
      photoFileName: 'test.png',
      caption: 'Test gönderi',
      transactionId: 'telegram::m4::t1::r1',
    },
    env,
    failFetch,
    tracker,
  );
  assert.equal(notOk.ok, false);
  assert.equal(notOk.outcome, 'error');

  // Security helpers
  assert.equal(detectSafeImageFormat(Buffer.from('<svg></svg>'), 'image/png').valid, false);
  assert.equal(validateTelegramButtonUrl('https://evil.example/phish'), null);
  assert.equal(validateTelegramButtonUrl('javascript:alert(1)'), null);
  assert.equal(
    validateTelegramButtonUrl('https://ogretmenbusra.com/materyal/a-sesi'),
    'https://ogretmenbusra.com/materyal/a-sesi',
  );
  assert.equal(
    redactTelegramSecrets('https://api.telegram.org/bot123:SECRET_999/getMe', env).includes('SECRET_999'),
    false,
  );
});
