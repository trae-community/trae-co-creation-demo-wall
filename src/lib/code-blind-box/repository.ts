import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { CODE_BLIND_BOX_MAX_DRAWS } from '@/lib/code-blind-box/config';
import { getBlindBoxEdition, type BlindBoxEditionId } from '@/lib/code-blind-box/editions';
import { blindBoxRowToSession } from '@/lib/code-blind-box/session';
import type { BlindBoxSession } from '@/lib/code-blind-box/types';
import { drawWordsFromPools } from '@/lib/code-blind-box/words';

export async function findBlindBoxDraw(userId: bigint, edition: BlindBoxEditionId) {
  return prisma.blindBoxDraw.findUnique({
    where: { userId_edition: { userId, edition } },
  });
}

export async function getBlindBoxSession(
  userId: bigint,
  editionId: BlindBoxEditionId
): Promise<BlindBoxSession> {
  const row = await findBlindBoxDraw(userId, editionId);
  return blindBoxRowToSession(row);
}

/** 抽取下一组词（最多 2 组；已确认则不再抽） */
export async function drawBlindBoxSet(
  userId: bigint,
  editionId: BlindBoxEditionId
): Promise<BlindBoxSession> {
  const edition = getBlindBoxEdition(editionId);
  const existing = await findBlindBoxDraw(userId, editionId);
  const session = blindBoxRowToSession(existing);

  if (session.confirmed || session.options.length >= CODE_BLIND_BOX_MAX_DRAWS) {
    return session;
  }

  const exclude = edition.excludePreviousWords
    ? session.options.flatMap((option) => option.words)
    : [];
  const words = drawWordsFromPools(edition.wordPools, exclude);

  if (!existing) {
    await prisma.blindBoxDraw.create({
      data: {
        userId,
        edition: editionId,
        option1Words: words,
      },
    });
  } else {
    await prisma.blindBoxDraw.updateMany({
      where: {
        userId,
        edition: editionId,
        option2Words: { equals: Prisma.AnyNull },
        chosenSlot: null,
      },
      data: {
        option2Words: words,
        drawnAt2: new Date(),
      },
    });
  }

  const updated = await findBlindBoxDraw(userId, editionId);
  return blindBoxRowToSession(updated);
}

export type ConfirmBlindBoxResult =
  | { ok: true; session: BlindBoxSession }
  | { ok: false; status: 400; error: string };

/** 二选一确认 */
export async function confirmBlindBoxSlot(
  userId: bigint,
  editionId: BlindBoxEditionId,
  slot: 1 | 2
): Promise<ConfirmBlindBoxResult> {
  const existing = await findBlindBoxDraw(userId, editionId);
  if (!existing) {
    return { ok: false, status: 400, error: '请先抽卡' };
  }

  const session = blindBoxRowToSession(existing);
  if (session.confirmed) {
    return { ok: true, session };
  }
  if (!session.options.some((item) => item.slot === slot)) {
    return { ok: false, status: 400, error: '该套命题还不存在' };
  }

  await prisma.blindBoxDraw.updateMany({
    where: { userId, edition: editionId, chosenSlot: null },
    data: { chosenSlot: slot },
  });

  const updated = await findBlindBoxDraw(userId, editionId);
  return { ok: true, session: blindBoxRowToSession(updated) };
}

export async function resetBlindBoxDraw(
  userId: bigint,
  editionId: BlindBoxEditionId
): Promise<BlindBoxSession> {
  await prisma.blindBoxDraw.deleteMany({ where: { userId, edition: editionId } });
  return blindBoxRowToSession(null);
}

const blindBoxAdminInclude = {
  user: { select: { id: true, username: true, email: true } },
  work: { select: { id: true, title: true } },
} as const;

function buildBlindBoxAdminListWhere(
  query?: string,
  editionId?: BlindBoxEditionId
): Prisma.BlindBoxDrawWhereInput | undefined {
  const where: Prisma.BlindBoxDrawWhereInput = {};
  if (editionId) {
    where.edition = editionId;
  }
  const q = query?.trim();
  if (q) {
    const or: Prisma.BlindBoxDrawWhereInput[] = [
      { user: { username: { contains: q, mode: 'insensitive' } } },
      { user: { email: { contains: q, mode: 'insensitive' } } },
    ];
    if (/^\d+$/.test(q)) {
      or.push({ userId: BigInt(q) });
    }
    where.OR = or;
  }
  return Object.keys(where).length > 0 ? where : undefined;
}

/** 控制台：盲盒抽取记录列表（对应 blind_box_draw 表） */
export async function listBlindBoxDrawsForAdmin(params: {
  page: number;
  pageSize: number;
  query?: string;
  edition?: BlindBoxEditionId;
}) {
  const { page, pageSize, query, edition } = params;
  const where = buildBlindBoxAdminListWhere(query, edition);
  const skip = (page - 1) * pageSize;

  const [rows, total] = await Promise.all([
    prisma.blindBoxDraw.findMany({
      where,
      include: blindBoxAdminInclude,
      orderBy: { drawnAt1: 'desc' },
      skip,
      take: pageSize,
    }),
    prisma.blindBoxDraw.count({ where }),
  ]);

  return { rows, total };
}
