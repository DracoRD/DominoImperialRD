import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifyUserSessionToken } from '../lib/sessionToken.ts';
import { getUserByUid } from '../db/users.ts';

export interface AuthUserIdentity {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
  username?: string;
  role?: string;
}

export interface AuthRequest extends Request {
  user?: AuthUserIdentity | DecodedIdToken;
}

async function resolveBearerUser(token: string): Promise<AuthUserIdentity | DecodedIdToken | null> {
  if (token.startsWith('usr.')) {
    const verified = verifyUserSessionToken(token);
    if (!verified) return null;
    return {
      uid: verified.uid,
      username: verified.username,
      role: verified.role,
    };
  }
  return await adminAuth.verifyIdToken(token);
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No autorizado: inicia sesión primero' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await resolveBearerUser(token);
    if (!decodedToken) {
      return res.status(401).json({ error: 'Sesión expirada o inválida' });
    }
    const dbUser = await getUserByUid(decodedToken.uid);
    if (dbUser?.isBanned) {
      return res.status(403).json({
        error: dbUser.banReason
          ? `Tu cuenta ha sido baneada: ${dbUser.banReason}`
          : 'Tu cuenta ha sido baneada por un administrador.',
      });
    }
    req.user = decodedToken;
    next();
  } catch (error) {
    console.error('Error verificando token de sesión:', error);
    return res.status(401).json({ error: 'No autorizado: token inválido' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1];
    try {
      const decoded = await resolveBearerUser(token);
      if (decoded) req.user = decoded;
    } catch {
      // Allow anonymous fallback on optional endpoints
    }
  }
  next();
};
