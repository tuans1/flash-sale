import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PasswordService } from '../src/auth/services/password.service.js';
import { PrismaService } from '../src/database/prisma.service.js';

// Runs against a real, migrated PostgreSQL database (DATABASE_URL).
describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const email = `${randomUUID()}@test.local`;
  const password = 'correct horse battery';
  const invalidCredentials = {
    statusCode: 401,
    message: 'Invalid email or password',
    error: 'Unauthorized',
  };

  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PasswordService)
      .useValue(new PasswordService(4))
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await app.close();
  });

  describe('POST /auth/register', () => {
    it('creates the user with a bcrypt hash and returns a working token', async () => {
      const res = await api()
        .post('/auth/register')
        .send({ email: `  ${email.toUpperCase()} `, password })
        .expect(201);

      expect(res.body).toEqual({
        accessToken: expect.any(String),
        tokenType: 'Bearer',
        expiresIn: 900,
        user: {
          id: expect.any(String),
          email,
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        },
      });
      const stored = await prisma.user.findUniqueOrThrow({ where: { email } });
      expect(stored.passwordHash).toMatch(/^\$2b\$/);

      await api()
        .get(`/users/${res.body.user.id}`)
        .auth(res.body.accessToken, { type: 'bearer' })
        .expect(200);
    });

    it('answers 409 for an email that differs only in case', async () => {
      const res = await api()
        .post('/auth/register')
        .send({ email: email.toUpperCase(), password })
        .expect(409);

      expect(res.body.message).toBe('Email is already registered');
    });

    it('answers 400 for an invalid body', async () => {
      const res = await api()
        .post('/auth/register')
        .send({ email: 'nope', password: 'é'.repeat(37), role: 'admin' })
        .expect(400);

      expect(res.body.message).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^email:/),
          expect.stringMatching(/^password:/),
          expect.stringMatching(/role/),
        ]),
      );
    });
  });

  describe('POST /auth/login', () => {
    it('answers 200 with a working token', async () => {
      const res = await api()
        .post('/auth/login')
        .send({ email: email.toUpperCase(), password })
        .expect(200);

      expect(res.body).toMatchObject({ tokenType: 'Bearer', user: { email } });
      await api()
        .get('/users')
        .query({ email })
        .auth(res.body.accessToken, { type: 'bearer' })
        .expect(200);
    });

    it('answers a wrong password and an unknown email identically', async () => {
      const wrongPassword = await api()
        .post('/auth/login')
        .send({ email, password: 'wrong password' })
        .expect(401);
      const unknownEmail = await api()
        .post('/auth/login')
        .send({ email: `${randomUUID()}@test.local`, password })
        .expect(401);

      expect(wrongPassword.body).toEqual(invalidCredentials);
      expect(unknownEmail.body).toEqual(invalidCredentials);
    });

    it('answers 400 for a missing password', () =>
      api().post('/auth/login').send({ email }).expect(400));
  });

  describe('protected routes', () => {
    it('reject a malformed or forged token', async () => {
      await api()
        .get(`/users/${randomUUID()}`)
        .auth('not-a-jwt', { type: 'bearer' })
        .expect(401);

      const { body } = await api()
        .post('/auth/login')
        .send({ email, password })
        .expect(200);
      const [header, payload] = body.accessToken.split('.');
      await api()
        .get(`/users/${body.user.id}`)
        .auth(`${header}.${payload}.forged-signature`, { type: 'bearer' })
        .expect(401);
    });

    it("reject a deleted user's token", async () => {
      const throwaway = `${randomUUID()}@test.local`;
      const { body } = await api()
        .post('/auth/register')
        .send({ email: throwaway, password })
        .expect(201);
      await prisma.user.delete({ where: { id: body.user.id } });

      await api()
        .get(`/users/${body.user.id}`)
        .auth(body.accessToken, { type: 'bearer' })
        .expect(401);
    });

    it('leave public routes open', () => api().get('/').expect(200));
  });
});
