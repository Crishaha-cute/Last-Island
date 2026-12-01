import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { matchMaker, Server } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { z } from 'zod';
import { IslandRoom } from './server/rooms/IslandRoom.ts';
import {
  getOrCreateUser,
  listSavedWorlds,
  updateUserProfile,
} from './src/db/repository.ts';
import { type AuthRequest, requireAuth } from './src/middleware/auth.ts';
import { MAX_PLAYERS_PER_ROOM, OUTFIT_COLORS } from './src/shared/gameData.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const validColorIds = new Set(OUTFIT_COLORS.map((c) => c.id));

const ProfileUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(24).optional(),
  outfitColor: z
    .string()
    .refine((v) => validColorIds.has(v), 'Invalid outfit color')
    .optional(),
  hatStyle: z.enum(['bandana', 'straw_hat', 'explorer', 'none']).optional(),
  preferences: z.record(z.string(), z.unknown()).optional(),
});

async function bootstrap() {
  const transport = new WebSocketTransport({
    maxPayload: 64 * 1024,
  });

  const gameServer = new Server({
    transport,
    express: async (app) => {
      const allowedOrigins = (process.env.CORS_ORIGIN || '')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);

      app.use((req, res, next) => {
        const origin = req.headers.origin;
        if (origin) {
          const isAllowed =
            allowedOrigins.length === 0 || allowedOrigins.includes(origin);
          if (isAllowed) {
            res.setHeader('Access-Control-Allow-Origin', origin);
            res.setHeader('Vary', 'Origin');
            res.setHeader(
              'Access-Control-Allow-Methods',
              'GET,POST,PUT,DELETE,OPTIONS',
            );
            res.setHeader(
              'Access-Control-Allow-Headers',
              'Content-Type,Authorization',
            );
          }
        }
        if (req.method === 'OPTIONS') {
          res.sendStatus(204);
          return;
        }
        next();
      });

      app.use(express.json({ limit: '256kb' }));

      app.get('/api/health', (_req, res) => {
        res.json({ ok: true, game: 'LAST ISLAND' });
      });

      // List active multiplayer island rooms
      app.get('/api/rooms', async (_req, res) => {
        try {
          const rooms = await matchMaker.query({ name: 'island' });
          const formatted = rooms.map((r) => {
            const meta = (r.metadata ?? {}) as Record<string, unknown>;
            return {
              roomId: r.roomId,
              roomCode: String(meta.roomCode ?? r.roomId.slice(0, 6).toUpperCase()),
              roomName: String(meta.roomName ?? 'Tropical Island'),
              clients: r.clients,
              maxClients: r.maxClients || MAX_PLAYERS_PER_ROOM,
              phase: meta.phase === 'playing' ? 'playing' : 'lobby',
              dayCount: Number(meta.dayCount ?? 1),
            };
          });
          res.json({ rooms: formatted });
        } catch (error) {
          console.error('Failed to query active rooms:', error);
          res.status(500).json({ error: 'Unable to fetch active island rooms.' });
        }
      });

      // Lookup an active multiplayer room by its 6-char room code
      app.get('/api/rooms/lookup/:code', async (req, res) => {
        try {
          const code = String(req.params.code || '')
            .trim()
            .toUpperCase();
          if (!/^[A-Z0-9]{4,8}$/.test(code)) {
            res.status(400).json({ error: 'Invalid room code format.' });
            return;
          }
          const rooms = await matchMaker.query({ name: 'island' });
          const match = rooms.find((r) => {
            const meta = (r.metadata ?? {}) as Record<string, unknown>;
            return String(meta.roomCode ?? '').toUpperCase() === code;
          });
          if (!match) {
            res.status(404).json({
              error: `No active island found for code ${code}.`,
            });
            return;
          }
          if (match.clients >= (match.maxClients || MAX_PLAYERS_PER_ROOM)) {
            res.status(409).json({
              error: 'That island room is currently full.',
            });
            return;
          }
          res.json({
            roomId: match.roomId,
            roomCode: code,
            clients: match.clients,
            maxClients: match.maxClients || MAX_PLAYERS_PER_ROOM,
          });
        } catch (error) {
          console.error('Failed to look up room code:', error);
          res.status(500).json({ error: 'Unable to look up room code.' });
        }
      });

      // Authenticated survivor profile endpoints (Cloud SQL PostgreSQL)
      app.get('/api/profile', requireAuth, async (req: AuthRequest, res) => {
        try {
          const user = req.user!;
          const record = await getOrCreateUser(
            user.uid,
            user.email || `${user.uid}@survivor.local`,
            user.name,
          );
          if (!record) {
            res.json({
              uid: user.uid,
              email: user.email ?? '',
              displayName: user.name ?? 'Survivor',
              outfitColor: '#d97706',
              hatStyle: 'bandana',
              preferences: {},
            });
            return;
          }
          let preferences = {};
          try {
            preferences = JSON.parse(record.preferencesJson || '{}');
          } catch {
            preferences = {};
          }
          res.json({
            uid: record.uid,
            email: record.email,
            displayName: record.displayName,
            outfitColor: record.outfitColor,
            hatStyle: record.hatStyle,
            preferences,
          });
        } catch (error: unknown) {
          console.error('GET /api/profile failed:', error);
          res.status(500).json({
            error:
              error instanceof Error
                ? error.message
                : 'Unable to load survivor profile.',
          });
        }
      });

      app.put('/api/profile', requireAuth, async (req: AuthRequest, res) => {
        try {
          const parsed = ProfileUpdateSchema.safeParse(req.body);
          if (!parsed.success) {
            res.status(400).json({ error: 'Invalid profile update payload.' });
            return;
          }
          const user = req.user!;
          await getOrCreateUser(
            user.uid,
            user.email || `${user.uid}@survivor.local`,
            user.name,
          );
          const updated = await updateUserProfile(user.uid, {
            displayName: parsed.data.displayName,
            outfitColor: parsed.data.outfitColor,
            hatStyle: parsed.data.hatStyle,
            preferencesJson: parsed.data.preferences
              ? JSON.stringify(parsed.data.preferences)
              : undefined,
          });
          res.json({ ok: true, profile: updated });
        } catch (error: unknown) {
          console.error('PUT /api/profile failed:', error);
          res.status(500).json({
            error:
              error instanceof Error
                ? error.message
                : 'Unable to save survivor profile.',
          });
        }
      });

      // Saved worlds for signed-in player
      app.get('/api/worlds', requireAuth, async (req: AuthRequest, res) => {
        try {
          const rows = await listSavedWorlds(req.user!.uid);
          res.json({
            worlds: rows.map((w) => ({
              roomCode: w.roomCode,
              roomName: w.roomName,
              dayCount: w.dayCount,
              escaped: w.escaped,
              updatedAt: w.updatedAt,
            })),
          });
        } catch (error: unknown) {
          console.error('GET /api/worlds failed:', error);
          res.status(500).json({
            error:
              error instanceof Error
                ? error.message
                : 'Unable to load saved worlds.',
          });
        }
      });

      // Frontend serving: Vite middleware in dev, dist/ static files in production
      if (!isProd) {
        const { createServer: createViteServer } = await import('vite');
        const vite = await createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        });
        app.use(vite.middlewares);
      } else {
        const distPath = path.resolve(__dirname, 'dist');
        app.use(express.static(distPath));
        app.get('*', (_req, res) => {
          res.sendFile(path.join(distPath, 'index.html'));
        });
      }
    },
  });

  gameServer.define('island', IslandRoom);
  await gameServer.listen(PORT, '0.0.0.0');
  console.log(`LAST ISLAND multiplayer server listening on http://0.0.0.0:${PORT}`);
}

bootstrap().catch((err) => {
  console.error('Failed to start LAST ISLAND server:', err);
  process.exit(1);
});
