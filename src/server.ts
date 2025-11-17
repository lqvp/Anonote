import 'reflect-metadata';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import compression from 'compression';
import connectSqlite3 from 'connect-sqlite3';
import cookieParser from 'cookie-parser';
import csrf from 'csurf';
import dotenv from 'dotenv';
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import morgan from 'morgan';
import multer from 'multer';
import nunjucks from 'nunjucks';
import { In } from 'typeorm';

import { AppDataSource } from './data-source';
import { BlockedIP } from './entities/BlockedIP';
import { Emoji } from './entities/Emoji';
import { Note } from './entities/Note';
import { Reaction } from './entities/Reaction';
import { User } from './entities/User';
import { asyncHandler } from './middleware/asyncHandler';
import { requireAdmin } from './middleware/auth';
import { ensureAdminAccount } from './utils/bootstrap';
import { getRequestIp } from './utils/ip';
import { formatToJst } from './utils/time';

dotenv.config();

const app = express();
const SQLiteStore = connectSqlite3(session);
const port = Number(process.env.PORT) || 5000;

const trustForwarded =
  (process.env.TRUST_X_FORWARDED_FOR || '').toLowerCase() === 'true' ||
  (process.env.TRUST_X_FORWARDED_FOR || '').trim() === '1' ||
  (process.env.TRUST_X_FORWARDED_FOR || '').toLowerCase() === 'yes';
if (trustForwarded) {
  app.set('trust proxy', 1);
}

const ensureDir = (target: string) => {
  fs.mkdirSync(target, { recursive: true });
};

const rootDir = process.cwd();
const instanceDir = path.resolve(rootDir, 'instance');
const staticDir = path.resolve(rootDir, 'static');
const emojiDir = path.resolve(staticDir, 'emojis');
ensureDir(instanceDir);
ensureDir(emojiDir);

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, emojiDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const name = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
      cb(null, name);
    },
  }),
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      return cb(new Error('Only image uploads are allowed'));
    }
    return cb(null, true);
  },
  limits: { fileSize: 1024 * 200 },
});

const sessionSecret =
  process.env.SESSION_SECRET || process.env.SECRET_KEY || crypto.randomBytes(32).toString('hex');

const sessionStore = new SQLiteStore({
  db: 'sessions.sqlite',
  dir: instanceDir,
}) as session.Store;

const sessionMiddleware = session({
  store: sessionStore,
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  },
});

app.use(helmet());
app.use(compression());
app.use(morgan('combined'));
app.use(express.urlencoded({ extended: false }));
app.use(express.json());
app.use(cookieParser());
app.use(sessionMiddleware);
const csrfProtection = csrf({
  value: (req) => {
    const headerToken =
      req.headers['x-csrf-token'] || req.headers['x-xsrf-token'] || req.headers['x-csrftoken'];
    if (Array.isArray(headerToken)) {
      return headerToken[0];
    }
    if (typeof headerToken === 'string') {
      return headerToken;
    }
    const body: Record<string, unknown> | undefined = req.body;
    if (body && typeof body.csrf_token === 'string') {
      return body.csrf_token as string;
    }
    const query = req.query as Record<string, unknown> | undefined;
    if (query && typeof query.csrf_token === 'string') {
      return query.csrf_token as string;
    }
    return '';
  },
});
app.use(csrfProtection as unknown as express.RequestHandler);
app.use('/static', express.static(staticDir));

const nunjucksEnv = nunjucks.configure(path.resolve(rootDir, 'templates'), {
  autoescape: true,
  express: app,
});
app.set('view engine', 'html');

nunjucksEnv.addFilter('to_jst', (value: Date | string | null | undefined) =>
  formatToJst(value ?? null),
);
nunjucksEnv.addGlobal('static_url', (relativePath: string) => `/static/${relativePath}`);

app.use(
  asyncHandler(async (req, res, next) => {
    const userRepo = AppDataSource.getRepository(User);
    if (req.session.userId) {
      req.currentUser = await userRepo.findOne({ where: { id: req.session.userId } });
    } else {
      req.currentUser = null;
    }
    res.locals.currentUser = req.currentUser
      ? {
          isAuthenticated: true,
          isAdmin: req.currentUser.isAdmin,
          username: req.currentUser.username,
        }
      : { isAuthenticated: false, isAdmin: false };
    next();
  }),
);

function renderTemplate(
  req: express.Request,
  res: express.Response,
  template: string,
  params?: Record<string, unknown>,
) {
  const csrfToken = req.csrfToken();
  res.locals.csrfToken = csrfToken;
  return res.render(template, { csrfToken, ...(params || {}) });
}

async function pruneOldNotes(): Promise<void> {
  const noteRepo = AppDataSource.getRepository(Note);
  const maxNotes = 1000;
  const count = await noteRepo.count();
  if (count <= maxNotes) {
    return;
  }
  const overflow = count - maxNotes;
  const oldNotes = await noteRepo.find({ order: { id: 'ASC' }, take: overflow });
  await noteRepo.remove(oldNotes);
}

app.get(
  '/',
  asyncHandler(async (req, res) => {
    await pruneOldNotes();
    const noteRepo = AppDataSource.getRepository(Note);
    const notes = await noteRepo.find({
      relations: { user: true },
      order: { id: 'DESC' },
    });

    const parentMap: Record<number, Note> = {};
    const ids = notes.map((note) => note.id);
    notes.forEach((note) => {
      parentMap[note.id] = note;
    });

    const emojiRepo = AppDataSource.getRepository(Emoji);
    const emojis = await emojiRepo.find({ order: { id: 'ASC' } });

    const reactionRepo = AppDataSource.getRepository(Reaction);
    const reactionMap: Record<number, Reaction[]> = {};
    if (ids.length > 0) {
      const reactions = await reactionRepo.find({
        where: { noteId: In(ids) },
        relations: { emoji: true },
        order: { id: 'ASC' },
      });
      reactions.forEach((reaction) => {
        if (!reactionMap[reaction.noteId]) {
          reactionMap[reaction.noteId] = [];
        }
        reactionMap[reaction.noteId].push(reaction);
      });
    }

    return renderTemplate(req, res, 'index.html', {
      notes,
      parentMap,
      reactions: reactionMap,
      emojis,
    });
  }),
);

app.post(
  '/',
  asyncHandler(async (req, res) => {
    const noteRepo = AppDataSource.getRepository(Note);
    const blockedRepo = AppDataSource.getRepository(BlockedIP);
    const noteText = (req.body.note || '').trim();
    if (!noteText) {
      return res.status(400).send('note is required');
    }

    let replyTo: Note | null = null;
    const replyToRaw = req.body.reply_to;
    if (replyToRaw) {
      const replyToId = Number(replyToRaw);
      if (!Number.isInteger(replyToId)) {
        return res.status(400).send('invalid reply target');
      }
      replyTo = await noteRepo.findOne({ where: { id: replyToId } });
    }

    const ip = getRequestIp(req);
    if (ip) {
      const blocked = await blockedRepo.findOne({ where: { ip } });
      if (blocked) {
        return res.status(403).send('ipblock');
      }
    }

    const note = noteRepo.create({
      post: noteText,
      ip,
      user: req.currentUser ?? null,
      replyTo: replyTo ?? null,
      replyToId: replyTo?.id ?? null,
      renoteFrom: null,
      renoteFromId: null,
    });
    await noteRepo.save(note);
    return res.redirect('/');
  }),
);

app.post(
  '/renote/:id',
  asyncHandler(async (req, res) => {
    const noteRepo = AppDataSource.getRepository(Note);
    const noteId = Number(req.params.id);
    const original = await noteRepo.findOne({ where: { id: noteId } });
    if (!original) {
      return res.status(404).send('not found');
    }
    if (!original.post || original.renoteFromId) {
      return res.status(400).send('この投稿はリノートできません');
    }

    const ip = getRequestIp(req);
    const renote = noteRepo.create({
      post: '',
      ip,
      user: req.currentUser ?? null,
      renoteFrom: original,
      renoteFromId: original.id,
    });
    await noteRepo.save(renote);
    return res.redirect('/');
  }),
);

app.get('/login', (req, res) => {
  return renderTemplate(req, res, 'login.html', {
    error: null,
  });
});

app.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { username = '', password = '' } = req.body;
    const userRepo = AppDataSource.getRepository(User);
    const user = await userRepo.findOne({ where: { username } });
    if (!user) {
      res.status(401);
      return renderTemplate(req, res, 'login.html', {
        error: 'ログインに失敗しました。',
      });
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      res.status(401);
      return renderTemplate(req, res, 'login.html', {
        error: 'ログインに失敗しました。',
      });
    }

    await new Promise<void>((resolve, reject) => {
      req.session.regenerate((err) => {
        if (err) {
          reject(err);
          return;
        }
        req.session.userId = user.id;
        req.session.save((saveErr) => {
          if (saveErr) {
            reject(saveErr);
            return;
          }
          resolve();
        });
      });
    });
    return res.redirect('/admin');
  }),
);

app.get(
  '/admin',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const noteRepo = AppDataSource.getRepository(Note);
    const blockedRepo = AppDataSource.getRepository(BlockedIP);
    const emojiRepo = AppDataSource.getRepository(Emoji);
    const notes = await noteRepo.find({ order: { id: 'DESC' }, take: 100 });
    const ips = await blockedRepo.find({ order: { id: 'DESC' } });
    const emojis = await emojiRepo.find({ order: { id: 'ASC' } });
    return renderTemplate(req, res, 'admin.html', {
      notes,
      ips,
      emojis,
    });
  }),
);

app.post(
  '/admin/emojis',
  requireAdmin,
  upload.single('image'),
  asyncHandler(async (req, res) => {
    const name = (req.body.name || '').trim();
    if (!name || !req.file) {
      return res.status(400).send('name and image are required');
    }
    const emojiRepo = AppDataSource.getRepository(Emoji);
    const relativePath = path.posix.join('emojis', req.file.filename);
    const emoji = emojiRepo.create({ name, imageUrl: relativePath });
    await emojiRepo.save(emoji);
    return res.redirect('/admin');
  }),
);

app.post(
  '/admin/emojis/delete/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const emojiRepo = AppDataSource.getRepository(Emoji);
    const emojiId = Number(req.params.id);
    const emoji = await emojiRepo.findOne({ where: { id: emojiId } });
    if (!emoji) {
      return res.status(404).send('emoji not found');
    }
    await emojiRepo.remove(emoji);
    const filePath = path.resolve(staticDir, emoji.imageUrl);
    if (fs.existsSync(filePath)) {
      fs.unlink(filePath, () => undefined);
    }
    return res.redirect('/admin');
  }),
);

app.post(
  '/delete/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const noteRepo = AppDataSource.getRepository(Note);
    const noteId = Number(req.params.id);
    const note = await noteRepo.findOne({ where: { id: noteId } });
    if (!note) {
      return res.status(404).send('note not found');
    }
    await noteRepo.remove(note);
    return res.redirect('/admin');
  }),
);

app.post(
  '/block',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const ip = (req.body.ip || '').trim();
    if (!ip) {
      return res.status(400).send('ip required');
    }
    const blockedRepo = AppDataSource.getRepository(BlockedIP);
    const existing = await blockedRepo.findOne({ where: { ip } });
    if (!existing) {
      const blocked = blockedRepo.create({ ip });
      await blockedRepo.save(blocked);
    }
    return res.redirect('/admin');
  }),
);

app.post(
  '/unblock',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const ip = (req.body.ip || '').trim();
    if (!ip) {
      return res.status(400).send('ip required');
    }
    const blockedRepo = AppDataSource.getRepository(BlockedIP);
    const existing = await blockedRepo.findOne({ where: { ip } });
    if (existing) {
      await blockedRepo.remove(existing);
    }
    return res.redirect('/admin');
  }),
);

app.post(
  '/react',
  asyncHandler(async (req, res) => {
    const postId = Number(req.body.post_id);
    const emojiId = Number(req.body.emoji_id);
    if (!Number.isInteger(postId) || !Number.isInteger(emojiId)) {
      return res.status(400).json({ success: false });
    }
    const noteRepo = AppDataSource.getRepository(Note);
    const emojiRepo = AppDataSource.getRepository(Emoji);
    const reactionRepo = AppDataSource.getRepository(Reaction);
    const noteExists = await noteRepo.exist({ where: { id: postId } });
    const emojiExists = await emojiRepo.exist({ where: { id: emojiId } });
    if (!noteExists || !emojiExists) {
      return res.status(404).json({ success: false });
    }

    const cookieKey = `reaction_${postId}`;
    const previousEmojiId = req.cookies[cookieKey];

    if (previousEmojiId && Number(previousEmojiId) === emojiId) {
      return res.json({ success: false });
    }

    if (previousEmojiId && Number.isInteger(Number(previousEmojiId))) {
      const prev = await reactionRepo.findOne({
        where: { noteId: postId, emojiId: Number(previousEmojiId) },
      });
      if (prev) {
        prev.count -= 1;
        if (prev.count <= 0) {
          await reactionRepo.remove(prev);
        } else {
          await reactionRepo.save(prev);
        }
      }
    }

    let reaction = await reactionRepo.findOne({ where: { noteId: postId, emojiId } });
    if (reaction) {
      reaction.count += 1;
    } else {
      reaction = reactionRepo.create({ noteId: postId, emojiId, count: 1 });
    }
    await reactionRepo.save(reaction);

    res.cookie(cookieKey, String(emojiId), {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
    });

    return res.json({ success: true });
  }),
);

app.post(
  '/logout',
  asyncHandler(async (req, res) => {
    await new Promise<void>((resolve, reject) => {
      req.session.destroy((err) => {
        if (err) {
          reject(err);
          return;
        }
        res.clearCookie('connect.sid');
        resolve();
      });
    });
    return res.redirect('/');
  }),
);

app.use(
  (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).send(err.message);
    }
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'EBADCSRFTOKEN'
    ) {
      return res.status(403).send('Invalid CSRF token');
    }
    console.error(err);
    return res.status(500).send('Internal Server Error');
  },
);

async function startServer() {
  try {
    await AppDataSource.initialize();
    await ensureAdminAccount();
    app.listen(port, () => {
      console.log(`Anonote TypeScript backend listening on http://localhost:${port}`);
    });
  } catch (error) {
    console.error('Failed to start server', error);
    process.exit(1);
  }
}

startServer();
