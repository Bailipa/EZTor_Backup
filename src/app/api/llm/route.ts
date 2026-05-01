import { NextRequest, NextResponse } from 'next/server';
import { getProviderCandidates, withLlmFailover } from '@/lib/llmPool';
import { createErrorResponse, createSuccessResponse } from '@/lib/apiErrorHandler';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { model, messages, temperature, max_tokens } = body;
    
    const candidates = await getProviderCandidates();
    if (candidates.length === 0) {
      return createErrorResponse('No available providers', 503);
    }

    const result = await withLlmFailover(
      candidates,
      async (client, model, sel) => {
        const completion = await client.chat.completions.create({
          model,
          messages,
          temperature,
          max_tokens,
        });
        return completion;
      },
      1 // Quota consumption
    );

    return createSuccessResponse({ data: result });
  } catch (error: any) {
    return createErrorResponse(String(error?.message || error), 500);
  }
}
