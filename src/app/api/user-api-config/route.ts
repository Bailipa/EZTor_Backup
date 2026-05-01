import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { encrypt, decrypt } from '@/lib/encryption';

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { apiKey, baseUrl, model } = body;

    if (apiKey !== undefined && apiKey !== null && typeof apiKey !== 'string') {
      return NextResponse.json({ success: false, error: 'Invalid apiKey' }, { status: 400 });
    }
    if (baseUrl !== undefined && baseUrl !== null && typeof baseUrl !== 'string') {
      return NextResponse.json({ success: false, error: 'Invalid baseUrl' }, { status: 400 });
    }
    if (model !== undefined && model !== null && typeof model !== 'string') {
      return NextResponse.json({ success: false, error: 'Invalid model' }, { status: 400 });
    }

    const trimmedApiKey = (apiKey || '').trim();
    const trimmedBaseUrl = (baseUrl || '').trim();
    const trimmedModel = (model || '').trim();

    const updateData: Record<string, any> = {
      updatedAt: new Date(),
    };

    if (!trimmedApiKey) {
      updateData.userApiKey = null;
      updateData.userApiBaseUrl = null;
      updateData.userApiModel = null;
    } else {
      // Encrypt the API key before storing
      updateData.userApiKey = encrypt(trimmedApiKey);
      updateData.userApiBaseUrl = trimmedBaseUrl || 'https://api.openai.com/v1';
      updateData.userApiModel = trimmedModel || 'gpt-4o-mini';
    }

    await prisma.userPreference.upsert({
      where: { userId: session.user.id },
      update: updateData,
      create: {
        id: crypto.randomUUID(),
        userId: session.user.id,
        updatedAt: new Date(),
        ...updateData,
      }
    });

    return NextResponse.json({
      success: true,
      data: {
        hasApiKey: !!trimmedApiKey,
        baseUrl: trimmedApiKey ? (trimmedBaseUrl || 'https://api.openai.com/v1') : null,
        model: trimmedApiKey ? (trimmedModel || 'gpt-4o-mini') : null,
      }
    });
  } catch (error) {
    console.error('Failed to save user API config:', error);
    return NextResponse.json({ success: false, error: 'Failed to save config' }, { status: 500 });
  }
}
