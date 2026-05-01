import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

export const dynamic = 'force-dynamic'; // 禁止缓存，每次获取最新的随机数据

export async function GET(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    // 默认取 20 条，最多 50 条
    const limitParam = searchParams.get('limit');
    const limit = limitParam ? Math.min(parseInt(limitParam, 10), 50) : 20;

    // 获取数据库中所有单词的总数
    const count = await prisma.word.count({
      where: { userId: session.user.id }
    });
    
    if (count === 0) {
      return NextResponse.json({ success: true, data: [] });
    }

    // Use RAND() for MySQL random ordering
    const randomWords = await prisma.$queryRaw`
      SELECT word, translation, phonetic, example FROM Word 
      WHERE userId = ${session.user.id}
      ORDER BY RAND() 
      LIMIT ${limit}
    `;

    return NextResponse.json({ success: true, data: randomWords });

  } catch (error: any) {
    console.error("Failed to fetch danmaku words:", error);
    return NextResponse.json({ success: false, error: 'Failed to fetch danmaku data' }, { status: 500 });
  }
}
