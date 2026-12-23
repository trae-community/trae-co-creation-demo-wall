import { NextRequest, NextResponse } from 'next/server';

import { writeOperationLog } from '@/lib/audit-log';
import { getAuthUser, isRoot } from '@/lib/auth';
import { isAuthResponse, requireRoot } from '@/lib/api-auth';
import { CRUD_QUERY_PARAMS } from '@/lib/crud';
import {
  getBlindBoxEdition,
  isBlindBoxEditionId,
} from '@/lib/code-blind-box/editions';
import {
  listBlindBoxDrawsForAdmin,
  resetBlindBoxDraw,
} from '@/lib/code-blind-box/repository';

function mapBlindBoxDrawRow(row: Awaited<
  ReturnType<typeof listBlindBoxDrawsForAdmin>
>['rows'][number]) {
  const set2 =
    Array.isArray(row.option2Words) && row.option2Words.length > 0 && row.drawnAt2
      ? {
          words: row.option2Words as string[],
          drawnAt: row.drawnAt2.toISOString(),
        }
      : null;

  return {
    id: row.id.toString(),
    userId: row.userId.toString(),
    username: row.user.username,
    email: row.user.email,
    edition: row.edition,
    set1: {
      words: Array.isArray(row.option1Words) ? (row.option1Words as string[]) : [],
      drawnAt: row.drawnAt1.toISOString(),
    },
    set2,
    chosenSlot: row.chosenSlot,
    confirmed: row.chosenSlot != null,
    workId: row.workId?.toString() ?? null,
    workTitle: row.work?.title ?? null,
  };
}

export async function GET(req: NextRequest) {
  const user = await getAuthUser();
  if (!isRoot(user)) {
    return NextResponse.json({ error: 'Forbidden: Root access required' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, parseInt(searchParams.get(CRUD_QUERY_PARAMS.page) || '1', 10));
  const pageSize = Math.min(
    100,
    Math.max(1, parseInt(searchParams.get(CRUD_QUERY_PARAMS.pageSize) || '20', 10))
  );
  const query = searchParams.get(CRUD_QUERY_PARAMS.query) || '';
  const filter = searchParams.get(CRUD_QUERY_PARAMS.filter);
  const edition = isBlindBoxEditionId(filter) ? filter : undefined;

  const { rows, total } = await listBlindBoxDrawsForAdmin({ page, pageSize, query, edition });

  return NextResponse.json({
    items: rows.map(mapBlindBoxDrawRow),
    total,
  });
}

export async function DELETE(req: NextRequest) {
  const operator = await requireRoot();
  if (isAuthResponse(operator)) {
    return operator;
  }

  const { searchParams } = new URL(req.url);
  const userIdRaw = searchParams.get('userId')?.trim();
  if (!userIdRaw || !/^\d+$/.test(userIdRaw)) {
    return NextResponse.json({ error: '缺少有效的 userId' }, { status: 400 });
  }
  const editionRaw = searchParams.get('edition')?.trim();
  if (!isBlindBoxEditionId(editionRaw)) {
    return NextResponse.json({ error: '缺少有效的活动版本' }, { status: 400 });
  }
  const edition = getBlindBoxEdition(editionRaw);

  const userId = BigInt(userIdRaw);

  try {
    await resetBlindBoxDraw(userId, edition.id);
    await writeOperationLog({
      operatorId: operator?.userId,
      module: 'code_blind_box',
      action: 'reset_draw',
      targetType: 'user',
      targetId: userIdRaw,
      request: req,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('[Console] code blind box reset failed:', error);
    await writeOperationLog({
      operatorId: operator?.userId,
      module: 'code_blind_box',
      action: 'reset_draw',
      targetType: 'user',
      targetId: userIdRaw,
      success: false,
      errorMessage: error instanceof Error ? error.message : 'unknown',
      request: req,
    });
    return NextResponse.json({ error: '重置失败' }, { status: 500 });
  }
}
