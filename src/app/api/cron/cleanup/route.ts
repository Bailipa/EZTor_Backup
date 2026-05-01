import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';

// Cleanup old TranslateOnlyUsage records (older than 30 days)
// This can be called by a cron job or scheduled task
export async function POST(req: Request) {
  try {
    // Verify cron secret if provided
    const authHeader = req.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const cutoffDate = `${thirtyDaysAgo.getFullYear()}-${String(thirtyDaysAgo.getMonth() + 1).padStart(2, '0')}-${String(thirtyDaysAgo.getDate()).padStart(2, '0')}`;

    const result = await prisma.translateOnlyUsage.deleteMany({
      where: {
        date: { lt: cutoffDate }
      }
    });

    console.log(`[Cleanup] Deleted ${result.count} old TranslateOnlyUsage records (before ${cutoffDate})`);

    return NextResponse.json({
      success: true,
      data: {
        deletedCount: result.count,
        cutoffDate,
      }
    });
  } catch (error) {
    console.error('[Cleanup] Failed:', error);
    return NextResponse.json({ success: false, error: 'Cleanup failed' }, { status: 500 });
  }
}
