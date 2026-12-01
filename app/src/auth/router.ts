import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { pool } from '../db/pool';
import { newId } from '../lib/ids';
import { asyncHandler, safeNextPath, setFlash } from '../lib/http';
import { isEmail, normalizeEmail } from '../lib/validation';
import { signIn, type Role, type SessionUser } from './session';

// Cadastro público cria SOMENTE participantes; organizadores vêm da seed (PRD › Fora de escopo).
export const authRouter = Router();

const INVALID_LOGIN = 'E-mail ou senha inválidos';

function homeFor(role: Role): string {
  return role === 'organizer' ? '/org/events' : '/';
}

authRouter.get('/signup', (_req, res) => {
  res.render('auth/signup', { title: 'Criar conta', values: {}, errors: [] });
});

authRouter.post(
  '/signup',
  asyncHandler(async (req, res) => {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = normalizeEmail(req.body.email);
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    const errors: string[] = [];
    if (!name) errors.push('Informe o nome');
    else if (name.length > 100) errors.push('Nome deve ter no máximo 100 caracteres');
    if (!isEmail(email)) errors.push('E-mail inválido');
    if (password.length < 6) errors.push('A senha precisa ter pelo menos 6 caracteres');

    if (errors.length === 0) {
      const exists = await pool.query('SELECT 1 FROM users WHERE email = $1', [email]);
      if (exists.rowCount) errors.push('E-mail já cadastrado');
    }

    if (errors.length === 0) {
      const user: SessionUser = { id: newId('usr'), name, email, role: 'participant' };
      const hash = await bcrypt.hash(password, 10);
      try {
        await pool.query(
          `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, 'participant')`,
          [user.id, user.name, user.email, hash],
        );
      } catch (err) {
        if ((err as { code?: string }).code !== '23505') throw err; // corrida no UNIQUE(email)
        errors.push('E-mail já cadastrado');
      }
      if (errors.length === 0) {
        await signIn(req, user);
        setFlash(req, 'success', `Conta criada. Bem-vindo(a), ${user.name}!`);
        await new Promise<void>((resolve, reject) => req.session.save((e) => (e ? reject(e) : resolve())));
        return res.redirect('/');
      }
    }

    res.status(422).render('auth/signup', { title: 'Criar conta', values: { name, email }, errors });
  }),
);

authRouter.get('/login', (req, res) => {
  res.render('auth/login', { title: 'Entrar', values: {}, errors: [], next: safeNextPath(req.query.next) });
});

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const email = normalizeEmail(req.body.email);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const next = safeNextPath(req.body.next) ?? safeNextPath(req.query.next);

    const { rows } = await pool.query<{ id: string; name: string; email: string; role: Role; password_hash: string }>(
      'SELECT id, name, email, role, password_hash FROM users WHERE email = $1',
      [email],
    );
    const row = rows[0];
    const ok = row ? await bcrypt.compare(password, row.password_hash) : false;
    if (!row || !ok) {
      return res
        .status(401)
        .render('auth/login', { title: 'Entrar', values: { email }, errors: [INVALID_LOGIN], next });
    }

    await signIn(req, { id: row.id, name: row.name, email: row.email, role: row.role });
    res.redirect(next ?? homeFor(row.role));
  }),
);

authRouter.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('catraca.sid');
    res.redirect('/');
  });
});
