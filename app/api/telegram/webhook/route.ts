/**
 * POST /api/telegram/webhook
 *
 * Receive callback_query updates from Telegram when you click the Approve/Reject button.
 *
 * Security: Verify with a secret token in the URL query param (registered at setWebhook).
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { jellyseerr } from '@/lib/jellyseerr';
import {
  answerCallbackQuery,
  updateRequestMessage,
  isConfigured,
} from '@/lib/telegram';
import { sendAvailableNotification } from '@/lib/email';
import { notifyRequestStatus } from '@/lib/notifications';
import { adminRequestsPath } from '@/lib/server-links';

export const dynamic = 'force-dynamic';

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || '';
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || '';
const TELEGRAM_ADMIN_CHAT_ID = process.env.TELEGRAM_ADMIN_CHAT_ID || '';

export async function POST(req: NextRequest) {
  if (!isConfigured()) {
    return NextResponse.json({ ok: false, error: 'Telegram not configured' }, { status: 503 });
  }

  // Verify secret in the URL query param (?secret=XXX)
  const { searchParams } = new URL(req.url);
  const secret = searchParams.get('secret');
  if (WEBHOOK_SECRET && secret !== WEBHOOK_SECRET) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const update = await req.json();

  // Handle callback queries (button clicks)
  const callbackQuery = update.callback_query;
  if (callbackQuery) {
    return handleCallbackQuery(callbackQuery);
  }

  // Handle text messages (if you send /start or another command)
  const message = update.message;
  if (message) {
    return handleMessage(message);
  }

  return NextResponse.json({ ok: true });
}

async function handleCallbackQuery(callbackQuery: any) {
  const callbackData = callbackQuery.data; // e.g. "approve:abc123"
  const messageId = callbackQuery.message?.message_id;
  const chatId = callbackQuery.message?.chat?.id;
  const fromUserId = callbackQuery.from?.id?.toString();

  // Security: only configured admin chat ID can interact
  if (fromUserId !== TELEGRAM_ADMIN_CHAT_ID) {
    await answerCallbackQuery(callbackQuery.id, 'Unauthorized');
    return NextResponse.json({ ok: false });
  }

  const [action, entityId] = callbackData.split(':');

  if (!entityId) {
    await answerCallbackQuery(callbackQuery.id, 'Invalid action');
    return NextResponse.json({ ok: false });
  }

  // === REMARK actions (improvement requests from guests for available/processing films) ===
  if (action === 'remark-review' || action === 'remark-resolve') {
    return handleRemarkAction(action, entityId, callbackQuery, chatId, messageId);
  }

  const requestId = entityId;
  // Lookup request
  const request = await prisma.request.findUnique({
    where: { id: requestId },
    include: { guest: true },
  });

  if (!request) {
    await answerCallbackQuery(callbackQuery.id, 'Request not found');
    return NextResponse.json({ ok: false });
  }

  // Already processed?
  if (request.status !== 'PENDING_ADMIN') {
    await answerCallbackQuery(
      callbackQuery.id,
      `Already ${request.status === 'REJECTED' ? 'rejected' : 'approved'}`
    );
    return NextResponse.json({ ok: true });
  }

  const year = request.releaseDate?.split('-')[0];

  // === ACTION: APPROVE ===
  if (action === 'approve') {
    await answerCallbackQuery(callbackQuery.id, 'Approving...');

    try {
      // Forward to Jellyseerr
      const jellyseerrResponse = await jellyseerr.createRequest({
        mediaType: request.mediaType as 'movie' | 'tv',
        mediaId: request.tmdbId,
      });

      // Update DB
      await prisma.request.update({
        where: { id: requestId },
        data: {
          status: 'ON_SCHEDULE',
          approvedAt: new Date(),
          jellyseerrRequestId: jellyseerrResponse.id,
          jellyseerrMediaId: jellyseerrResponse.media?.id,
        },
      });

      await prisma.eventLog.create({
        data: {
          type: 'request.approved',
          payload: JSON.stringify({
            requestId,
            via: 'telegram',
            title: request.title,
          }),
        },
      });

      // Update the Telegram message
      await updateRequestMessage({
        chatId,
        messageId,
        status: 'approved',
        title: request.title,
        year,
        mediaType: request.mediaType as 'movie' | 'tv',
        guestName: request.guest.name,
        guestNote: request.guestNote,
      });

      // Inbox + push to guest
      await notifyRequestStatus(request, 'ON_SCHEDULE');
    } catch (err: any) {
      console.error('[Telegram Approve] Error:', err.message);
      await updateRequestMessage({
        chatId,
        messageId,
        status: 'error',
        title: request.title,
        year,
        mediaType: request.mediaType as 'movie' | 'tv',
        guestName: request.guest.name,
        guestNote: request.guestNote,
        errorMessage: err.message,
      });
    }
  }

  // === ACTION: REJECT ===
  else if (action === 'reject') {
    await answerCallbackQuery(callbackQuery.id, 'Rejected');

    await prisma.request.update({
      where: { id: requestId },
      data: {
        status: 'REJECTED',
        rejectedAt: new Date(),
        adminNote: 'Rejected via Telegram',
      },
    });

    await prisma.eventLog.create({
      data: {
        type: 'request.rejected',
        payload: JSON.stringify({
          requestId,
          via: 'telegram',
          title: request.title,
        }),
      },
    });

    await updateRequestMessage({
      chatId,
      messageId,
      status: 'rejected',
      title: request.title,
      year,
      mediaType: request.mediaType as 'movie' | 'tv',
      guestName: request.guest.name,
      guestNote: request.guestNote,
    });

    await notifyRequestStatus(request, 'REJECTED', null);
  }

  // === ACTION: OPEN IN SURFLIX ===
  else if (action === 'open') {
    await answerCallbackQuery(
      callbackQuery.id,
      `Open: ${APP_URL}${adminRequestsPath()}`
    );
  }

  else {
    await answerCallbackQuery(callbackQuery.id, 'Unknown action');
  }

  return NextResponse.json({ ok: true });
}

async function handleRemarkAction(
  action: string,
  remarkId: string,
  callbackQuery: any,
  chatId: number | string,
  messageId: number
) {
  const remark = await prisma.remark.findUnique({
    where: { id: remarkId },
    include: { guest: true },
  });

  if (!remark) {
    await answerCallbackQuery(callbackQuery.id, 'Remark not found');
    return NextResponse.json({ ok: false });
  }

  const newStatus = action === 'remark-resolve' ? 'RESOLVED' : 'REVIEWED';

  // Idempotent: if already resolved, it can't be "downgraded" to reviewed
  if (remark.status === 'RESOLVED' && newStatus === 'REVIEWED') {
    await answerCallbackQuery(callbackQuery.id, 'Already resolved');
    return NextResponse.json({ ok: true });
  }
  if (remark.status === newStatus) {
    await answerCallbackQuery(callbackQuery.id, `Marked ${newStatus.toLowerCase()}`);
    return NextResponse.json({ ok: true });
  }

  await prisma.remark.update({
    where: { id: remarkId },
    data: {
      status: newStatus,
      reviewedAt: remark.reviewedAt ?? new Date(),
      resolvedAt: newStatus === 'RESOLVED' ? new Date() : undefined,
      adminNote: `${newStatus} via Telegram`,
    },
  });

  await prisma.eventLog.create({
    data: {
      type: newStatus === 'RESOLVED' ? 'remark.resolved' : 'remark.reviewed',
      payload: JSON.stringify({ remarkId, via: 'telegram', title: remark.title }),
    },
  });

  // Edit message — strip buttons, append status footer
  const typeIcon = remark.mediaType === 'movie' ? '🎬' : '📺';
  const typeLabel = remark.mediaType === 'movie' ? 'Movie' : 'TV Series';
  const statusBadge =
    newStatus === 'RESOLVED' ? '✅ <b>RESOLVED</b>' : '👁 <b>REVIEWED</b>';

  const newCaption = [
    `💬 <b>Improvement Request</b>`,
    '',
    `<b>${escapeHtmlSafe(remark.title)}</b>`,
    `${typeIcon} ${typeLabel} · ${remark.mediaStatus}`,
    `By <b>${escapeHtmlSafe(remark.guest.name)}</b>`,
    '',
    `📝 <i>${escapeHtmlSafe(remark.note)}</i>`,
    '',
    statusBadge,
  ].join('\n');

  try {
    await fetch(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/editMessageCaption`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: String(chatId),
          message_id: messageId,
          caption: newCaption,
          parse_mode: 'HTML',
          reply_markup:
            newStatus === 'REVIEWED'
              ? { inline_keyboard: [[{ text: '✅ Mark Resolved', callback_data: `remark-resolve:${remarkId}` }]] }
              : { inline_keyboard: [] },
        }),
      }
    );
  } catch (err) {
    console.error('[Remark Telegram] edit failed:', err);
  }

  await answerCallbackQuery(callbackQuery.id, newStatus === 'RESOLVED' ? 'Resolved' : 'Reviewed');
  return NextResponse.json({ ok: true });
}

function escapeHtmlSafe(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function handleMessage(message: any) {
  const text = message.text?.toLowerCase() || '';
  const fromUserId = message.from?.id?.toString();

  // Only admin can interact
  if (fromUserId !== TELEGRAM_ADMIN_CHAT_ID) {
    return NextResponse.json({ ok: false });
  }

  // Handle commands
  if (text === '/start' || text === '/help') {
    // Could send help message via Telegram API
  } else if (text === '/pending') {
    // Could list pending requests
  } else if (text === '/stats') {
    // Could show quick stats
  }

  return NextResponse.json({ ok: true });
}
