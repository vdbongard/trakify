import { AuthConfig } from 'angular-oauth2-oidc';
import { TRAKT_CLIENT_ID } from '@constants';

export const authCodeFlowConfig: AuthConfig = {
  loginUrl: 'https://api.trakt.tv/oauth/authorize',
  tokenEndpoint: 'https://api.trakt.tv/oauth/token',
  redirectUri: document.baseURI + 'redirect',
  clientId: TRAKT_CLIENT_ID,
  responseType: 'code',
  scope: '',
  oidc: false,
};
