import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { rateLimit } from "@/lib/rateLimit";
import { getRequiredEnvVar } from "@/lib/envValidator";
import { encode } from "next-auth/jwt";
import { serialize } from "cookie";

const SECRET_KEY = getRequiredEnvVar('NEXTAUTH_SECRET');
const originalHandler = NextAuth(authOptions);

function buildLoginResponse(userData: { id: string; name: string; isAdmin: boolean }, token: string) {
  const response = NextResponse.json({
    success: true,
    user: userData,
  });

  // Use cookie serialize for reliable Set-Cookie header
  const cookieStr = serialize('next-auth.session-token', token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: false,
    maxAge: 30 * 24 * 60 * 60, // 30 days
  });

  response.headers.append('Set-Cookie', cookieStr);
  return response;
}

async function handleCustomLogin(req: Request) {
  try {
    const body = await req.json();
    const { username, password, captchaInput, captchaHash, captchaTimestamp } = body;

    if (!username || !password) {
      return NextResponse.json({ error: "Missing username or password" }, { status: 400 });
    }

    // Rate limiting
    const clientKey = req.headers.get('x-forwarded-for') ||
                      req.headers.get('x-real-ip') ||
                      'unknown';
    const rateLimitResult = await rateLimit(`auth:${clientKey}`);
    if (!rateLimitResult.success) {
      return NextResponse.json({ error: "Too many login attempts" }, { status: 429 });
    }

    // Captcha validation
    if (captchaInput && captchaHash && captchaTimestamp) {
      const timeDiff = Date.now() - parseInt(captchaTimestamp);
      if (timeDiff > 5 * 60 * 1000) {
        return NextResponse.json({ error: "验证码已过期 / Captcha expired" }, { status: 400 });
      }
      const expectedHash = crypto
        .createHmac('sha256', SECRET_KEY)
        .update(`${captchaInput.toLowerCase()}:${captchaTimestamp}`)
        .digest('hex');
      if (expectedHash !== captchaHash) {
        return NextResponse.json({ error: "验证码错误 / Invalid captcha" }, { status: 400 });
      }
    } else {
      return NextResponse.json({ error: "验证码缺失 / Missing captcha" }, { status: 400 });
    }

    const normalizedUsername = username.toLowerCase().trim();

    const user = await prisma.user.findUnique({
      where: { username: normalizedUsername }
    });

    if (!user) {
      const allowRegistration = process.env.ALLOW_REGISTRATION !== 'false';
      if (!allowRegistration) {
        return NextResponse.json({ error: "注册已关闭 / Registration closed" }, { status: 403 });
      }
      const hashedPassword = await bcrypt.hash(password, 10);
      const newUser = await prisma.user.create({
        data: {
          id: crypto.randomUUID(),
          username: normalizedUsername,
          password: hashedPassword,
          updatedAt: new Date(),
        }
      });

      const token = await encode({
        token: { sub: newUser.id, name: newUser.username, isAdmin: newUser.isAdmin },
        secret: SECRET_KEY,
      });

      return buildLoginResponse(
        { id: newUser.id, name: newUser.username, isAdmin: newUser.isAdmin },
        token
      );
    }

    if (user.isBanned) {
      return NextResponse.json({
        error: user.banReason ? `账户已被封禁: ${user.banReason}` : "账户已被封禁 / Account banned"
      }, { status: 403 });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return NextResponse.json({ error: "用户名或密码错误 / Invalid credentials" }, { status: 401 });
    }

    const token = await encode({
      token: { sub: user.id, name: user.username, isAdmin: user.isAdmin },
      secret: SECRET_KEY,
    });

    return buildLoginResponse(
      { id: user.id, name: user.username, isAdmin: user.isAdmin },
      token
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function handleCustomLogout() {
  const response = NextResponse.json({ success: true });
  const cookies = ['next-auth.session-token', 'next-auth.csrf-token', 'next-auth.callback-url'];
  for (const name of cookies) {
    response.headers.append('Set-Cookie', serialize(name, '', {
      httpOnly: true, sameSite: 'lax', path: '/', secure: false, maxAge: 0,
    }));
  }
  return response;
}

async function handler(req: Request, ctx: { params: Promise<{ nextauth: string[] }> }) {
  const params = await ctx.params;
  const action = params?.nextauth?.[0];

  // Intercept custom login/logout before NextAuth processes the request
  if (action === 'custom-login' && req.method === 'POST') {
    return handleCustomLogin(req);
  }
  if (action === 'custom-logout' && req.method === 'POST') {
    return handleCustomLogout();
  }

  // Fix URL-encoded cookies: decode %7C back to | for NextAuth CSRF validation
  const cookieHeader = req.headers.get('cookie');
  if (cookieHeader) {
    const fixedCookie = cookieHeader.replace(/%7C/gi, '|');
    if (fixedCookie !== cookieHeader) {
      const newHeaders = new Headers(req.headers);
      newHeaders.set('cookie', fixedCookie);
      req = new Request(req.url, {
        method: req.method,
        headers: newHeaders,
        body: req.body,
      });
    }
  }

  return originalHandler(req, ctx);
}

export { handler as GET, handler as POST };
