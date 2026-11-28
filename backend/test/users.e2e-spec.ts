import { INestApplication } from '@nestjs/common';
import { TokenService } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/database/prisma.service.js';

// Runs against a real, migrated PostgreSQL database (DATABASE_URL).
describe('Users (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let token: string;
  let userId: string;
  const email = `${randomUUID()}@test.local`;

  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    // Sign the user in without the login route; auth.e2e-spec covers that.
    ({ id: userId } = await prisma.user.create({
      data: { email, passwordHash: 'not-used' },
    }));
    ({ accessToken: token } = await app.get(TokenService).issue(userId));
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await app.close();
  });

  it('no longer creates users (sign-up is POST /auth/register)', () =>
    api()
      .post('/users')
      .auth(token, { type: 'bearer' })
      .send({ email: `${randomUUID()}@test.local`, password: 'password123' })
      .expect(404));

  describe('GET /users/:id', () => {
    it('returns the user without passwordHash', async () => {
      const res = await api()
        .get(`/users/${userId}`)
        .auth(token, { type: 'bearer' })
        .expect(200);

      expect(res.body).toEqual({
        id: userId,
        email,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });

    it('answers 401 without a token', () =>
      api().get(`/users/${userId}`).expect(401));

    it('answers 404 for an unknown id', () =>
      api()
        .get(`/users/${randomUUID()}`)
        .auth(token, { type: 'bearer' })
        .expect(404));

    it('answers 400 for a malformed id', () =>
      api()
        .get('/users/not-a-uuid')
        .auth(token, { type: 'bearer' })
        .expect(400));
  });

  describe('GET /users?email=', () => {
    it('finds the user regardless of case', async () => {
      const res = await api()
        .get('/users')
        .query({ email: email.toUpperCase() })
        .auth(token, { type: 'bearer' })
        .expect(200);

      expect(res.body.email).toBe(email);
      expect(res.body).not.toHaveProperty('passwordHash');
    });

    it('answers 401 without a token', () =>
      api().get('/users').query({ email }).expect(401));

    it('answers 404 for an unknown email', () =>
      api()
        .get('/users')
        .query({ email: `${randomUUID()}@test.local` })
        .auth(token, { type: 'bearer' })
        .expect(404));

    it('answers 400 without a valid email', () =>
      api().get('/users').auth(token, { type: 'bearer' }).expect(400));
  });
});
