import { Router } from 'express';
import { getOrCreateSourceCredentials } from '../services/sourceCredentialsService';
import { SourceCredentialsModel } from '../models/SourceCredentials';
import { AppError } from '../errors/AppError';
import {
  buildAuthorizationUrl,
  consumeState,
  createState,
  exchangeCodeForTokens,
  getWebPublicUrl,
} from '../integrations/modelDiscovery/mercadoLivreAuth';

export const mercadoLivreAuthRouter = Router();

mercadoLivreAuthRouter.get('/start', async (_req, res) => {
  const credentials = await getOrCreateSourceCredentials();
  const clientId = credentials.mercadoLivre?.clientId;
  if (!clientId) throw new AppError(400, 'Configure o clientId do Mercado Livre antes de conectar');
  const state = createState();
  res.redirect(buildAuthorizationUrl(clientId, state));
});

mercadoLivreAuthRouter.get('/callback', async (req, res) => {
  const { code, state } = req.query;
  if (typeof state !== 'string' || !consumeState(state)) {
    throw new AppError(400, 'Autorização inválida ou expirada — tente conectar novamente');
  }
  if (typeof code !== 'string') throw new AppError(400, 'Código de autorização ausente');

  const credentials = await getOrCreateSourceCredentials();
  const clientId = credentials.mercadoLivre?.clientId;
  const clientSecret = credentials.mercadoLivre?.clientSecret;
  if (!clientId || !clientSecret) throw new AppError(400, 'Credenciais do Mercado Livre não configuradas');

  const tokens = await exchangeCodeForTokens(code, clientId, clientSecret);
  if (!tokens) throw new AppError(400, 'Falha ao trocar o código por tokens do Mercado Livre');

  await SourceCredentialsModel.findByIdAndUpdate('singleton', {
    $set: {
      'mercadoLivre.accessToken': tokens.accessToken,
      'mercadoLivre.refreshToken': tokens.refreshToken,
      'mercadoLivre.tokenExpiresAt': new Date(Date.now() + tokens.expiresIn * 1000),
    },
  });

  // Relative redirects resolve against the API's own origin, not the frontend's — the Express
  // API has no /configuracoes route, so this must be an absolute URL pointing at the web app.
  res.redirect(`${getWebPublicUrl()}/configuracoes?mercadoLivreConectado=1`);
});
