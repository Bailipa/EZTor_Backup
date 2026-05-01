import { PrismaClient } from '@prisma/client'

const prismaClientSingleton = () => {
  return new PrismaClient()
}

declare global {
  var prisma: undefined | ReturnType<typeof prismaClientSingleton>
}

// 使用 globalThis 防止 HMR 重复创建 PrismaClient
const prisma = globalThis.prisma ?? prismaClientSingleton()

export default prisma

if (process.env.NODE_ENV !== 'production') globalThis.prisma = prisma

// Graceful shutdown: disconnect Prisma and clean up resources
async function gracefulShutdown(signal: string) {
  console.log(`[Shutdown] Received ${signal}, cleaning up...`);
  try {
    await prisma.$disconnect();
    console.log('[Shutdown] Prisma disconnected');
  } catch (e) {
    console.error('[Shutdown] Error disconnecting Prisma:', e);
  }
  process.exit(0);
}

// Only register shutdown handlers in Node.js (not Edge)
if (typeof process !== 'undefined' && process.on) {
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}
