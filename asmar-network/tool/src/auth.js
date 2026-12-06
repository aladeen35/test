'use strict';
const { google } = require('googleapis');
const { CHANNELS } = require('./channels');

// Desktop-app OAuth client: Google accepts any loopback redirect. On a phone the
// browser shows "can't connect" after consent; the owner copies the address,
// which carries ?code=... (see OWNER-STEPS-AR.md).
const REDIRECT_URI = 'http://127.0.0.1:8080/';

const SCOPES = [
  'https://www.googleapis.com/auth/youtube',
  'https://www.googleapis.com/auth/youtube.upload',
];

function oauthClient() {
  const id = process.env.YT_CLIENT_ID;
  const secret = process.env.YT_CLIENT_SECRET;
  if (!id || !secret) throw new Error('YT_CLIENT_ID / YT_CLIENT_SECRET are not set');
  return new google.auth.OAuth2(id, secret, REDIRECT_URI);
}

function hasToken(key) {
  return Boolean(process.env[CHANNELS[key].tokenEnv]);
}

function youtubeFor(key) {
  const rt = process.env[CHANNELS[key].tokenEnv];
  if (!rt) return null;
  const auth = oauthClient();
  auth.setCredentials({ refresh_token: rt });
  return google.youtube({ version: 'v3', auth });
}

module.exports = { REDIRECT_URI, SCOPES, oauthClient, youtubeFor, hasToken };
