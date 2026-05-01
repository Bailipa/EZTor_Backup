import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from "@/lib/auth";
import { 
  syncAllUserWordsWithPublic, 
  deduplicateUserWords, 
  getSyncStats,
  syncUserWordWithPublic 
} from '@/lib/wordSync';
import { createErrorResponse } from '@/lib/apiErrorHandler';

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return createErrorResponse('未授权访问', 401);
    }

    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action') || 'stats';

    switch (action) {
      case 'stats':
        const stats = await getSyncStats(session.user.id);
        return NextResponse.json({ success: true, data: stats });

      default:
        return createErrorResponse('Invalid action', 400);
    }
  } catch (error) {
    console.error('[WordSyncAPI] Error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return createErrorResponse('未授权访问', 401);
    }

    const body = await req.json();
    const { action, word } = body;

    switch (action) {
      case 'sync-all':
        const syncResult = await syncAllUserWordsWithPublic(session.user.id);
        return NextResponse.json({ 
          success: true, 
          data: syncResult,
          message: `同步完成：${syncResult.synced} 个单词已更新，${syncResult.skipped} 个单词无需更新`
        });

      case 'sync-word':
        if (!word) {
          return createErrorResponse('Word is required', 400);
        }
        const wordResult = await syncUserWordWithPublic(session.user.id, word);
        return NextResponse.json({ 
          success: true, 
          data: wordResult,
          message: wordResult.updated 
            ? `单词 "${word}" 已从公共词库同步更新` 
            : `单词 "${word}" 无需更新`
        });

      case 'deduplicate':
        const dedupeResult = await deduplicateUserWords(session.user.id);
        return NextResponse.json({ 
          success: true, 
          data: dedupeResult,
          message: `去重完成：发现 ${dedupeResult.duplicates} 个重复，已保留最新版本`
        });

      default:
        return createErrorResponse('Invalid action', 400);
    }
  } catch (error) {
    console.error('[WordSyncAPI] Error:', error);
    return createErrorResponse('Internal server error', 500);
  }
}
