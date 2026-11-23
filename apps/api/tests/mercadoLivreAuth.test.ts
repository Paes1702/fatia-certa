import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { SourceCredentialsModel } from '../src/models/SourceCredentials';
import { ensureFreshAccessToken } from '../src/integrations/modelDiscovery/mercadoLivreAuth';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb(mongod);
});

afterEach(async () => {
  await mongoose.connection.db?.dropDatabase();
  jest.restoreAllMocks();
});

describe('GET /api/auth/mercado-livre/start', () => {
  it('retorna 400 quando clientId não está configurado', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/auth/mercado-livre/start');
    expect(res.status).toBe(400);
  });

  it('redireciona para a URL de autorização do Mercado Livre quando configurado', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: { clientId: 'client-123', clientSecret: 'secret-456' },
    });
    const app = getTestApp();
    const res = await request(app).get('/api/auth/mercado-livre/start');
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('client_id=client-123');
    expect(res.headers.location).toContain('auth.mercadolivre.com.br');
  });
});

describe('GET /api/auth/mercado-livre/callback', () => {
  it('retorna 400 para state inválido/expirado', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/auth/mercado-livre/callback?code=abc&state=invalido');
    expect(res.status).toBe(400);
  });

  it('troca o código por tokens e salva em sourceCredentials', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: { clientId: 'client-123', clientSecret: 'secret-456' },
    });
    const app = getTestApp();
    const startRes = await request(app).get('/api/auth/mercado-livre/start');
    const state = new URL(startRes.headers.location).searchParams.get('state');

    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'access-abc', refresh_token: 'refresh-xyz', expires_in: 21600 }),
    } as Response);

    const callbackRes = await request(app).get(`/api/auth/mercado-livre/callback?code=abc123&state=${state}`);
    expect(callbackRes.status).toBe(302);

    const saved = await SourceCredentialsModel.findById('singleton');
    expect(saved?.mercadoLivre?.accessToken).toBe('access-abc');
    expect(saved?.mercadoLivre?.refreshToken).toBe('refresh-xyz');
  });

  it('retorna 400 quando fetch falha com erro de rede', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: { clientId: 'client-123', clientSecret: 'secret-456' },
    });
    const app = getTestApp();
    const startRes = await request(app).get('/api/auth/mercado-livre/start');
    const state = new URL(startRes.headers.location).searchParams.get('state');

    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('network failure'));

    const callbackRes = await request(app).get(`/api/auth/mercado-livre/callback?code=abc123&state=${state}`);
    expect(callbackRes.status).toBe(400);
  });
});

describe('ensureFreshAccessToken', () => {
  it('retorna null quando não há credenciais do Mercado Livre configuradas', async () => {
    const token = await ensureFreshAccessToken();
    expect(token).toBeNull();
  });

  it('retorna o accessToken atual quando ainda não está perto de vencer', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: {
        clientId: 'c', clientSecret: 's', accessToken: 'still-valid', refreshToken: 'r',
        tokenExpiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });
    const token = await ensureFreshAccessToken();
    expect(token).toBe('still-valid');
  });

  it('renova via refresh_token quando o token está vencido ou perto de vencer', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: {
        clientId: 'c', clientSecret: 's', accessToken: 'old', refreshToken: 'refresh-1',
        tokenExpiresAt: new Date(Date.now() - 1000),
      },
    });
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'renewed', refresh_token: 'refresh-2', expires_in: 21600 }),
    } as Response);

    const token = await ensureFreshAccessToken();
    expect(token).toBe('renewed');
    const saved = await SourceCredentialsModel.findById('singleton');
    expect(saved?.mercadoLivre?.accessToken).toBe('renewed');
  });

  it('retorna null quando a renovação falha', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: {
        clientId: 'c', clientSecret: 's', accessToken: 'old', refreshToken: 'refresh-1',
        tokenExpiresAt: new Date(Date.now() - 1000),
      },
    });
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false } as Response);

    const token = await ensureFreshAccessToken();
    expect(token).toBeNull();
  });

  it('retorna null quando fetch falha com erro de rede', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: {
        clientId: 'c', clientSecret: 's', accessToken: 'old', refreshToken: 'refresh-1',
        tokenExpiresAt: new Date(Date.now() - 1000),
      },
    });
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('network failure'));

    const token = await ensureFreshAccessToken();
    expect(token).toBeNull();
  });
});
