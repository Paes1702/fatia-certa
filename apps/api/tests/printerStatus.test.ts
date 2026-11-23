import request from 'supertest';
import { getTestApp } from './helpers/testApp';
import { setStatus } from '../src/integrations/bambuMqtt/statusStore';

describe('GET /api/printer/status', () => {
  it('retorna connected:false quando nunca conectou', async () => {
    setStatus({ connected: false });
    const app = getTestApp();
    const res = await request(app).get('/api/printer/status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ connected: false });
  });

  it('retorna o último status conhecido', async () => {
    setStatus({ connected: true, gcodeState: 'RUNNING', percent: 50, remainingMinutes: 12, currentFileName: 'peca.gcode' });
    const app = getTestApp();
    const res = await request(app).get('/api/printer/status');
    expect(res.body).toEqual({
      connected: true,
      gcodeState: 'RUNNING',
      percent: 50,
      remainingMinutes: 12,
      currentFileName: 'peca.gcode',
    });
  });
});
