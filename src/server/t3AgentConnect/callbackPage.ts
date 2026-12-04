import http from 'node:http';

const escapeHtml = (value: string): string =>
  value.replace(
    /[&<>"']/gu,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!
  );

export function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]';
}

/**
 * Validated return URL filter adapted from T3 Code's providerAuthReturnUrl.
 */
export function sanitizeAuthReturnUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.username || url.password) return undefined;
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

/**
 * Styled HTML OAuth callback page adapted from T3 Code's CodexAuthCallbackPage,
 * rendered in framecraft's Warm Porcelain & Espresso palette.
 */
export function renderAuthCallbackPage(
  success: boolean,
  returnUrl: string | undefined,
  nonce: string,
  providerLabel = 'Agent'
): string {
  const destination = sanitizeAuthReturnUrl(returnUrl);
  const title = success ? "You're signed in" : "Sign-in couldn't finish";
  const description = success
    ? destination
      ? `Connected ${providerLabel} to framecraft. Returning to Studio...`
      : `Connected ${providerLabel} to framecraft. You can close this tab and return to Studio.`
    : `Return to framecraft and try signing in to ${providerLabel} again.`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} · framecraft</title>
  ${success && destination ? `<meta http-equiv="refresh" content="1;url=${escapeHtml(destination)}">` : ''}
  <style>
    :root {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      color: #1F1C18;
      background: #FAF7F2;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100svh;
      display: grid;
      place-items: center;
      padding: 24px;
      background-image: radial-gradient(rgba(31, 28, 24, 0.1) 1px, transparent 1px);
      background-size: 24px 24px;
    }
    main {
      width: 100%;
      max-width: 440px;
      background: #F3EFE6;
      border: 1px solid #DFD7C7;
      border-radius: 20px;
      padding: 32px;
      box-shadow: 0 14px 40px rgba(31, 28, 24, 0.08);
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 17px;
      font-weight: 800;
      letter-spacing: -0.03em;
      margin-bottom: 28px;
      color: #1F1C18;
    }
    .mark {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: #D95D39;
      color: #FAF7F2;
      display: grid;
      place-items: center;
      font-size: 14px;
    }
    .status {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: ${success ? 'rgba(61,122,110,0.14)' : 'rgba(217,93,57,0.14)'};
      color: ${success ? '#3D7A6E' : '#D95D39'};
      margin-bottom: 18px;
    }
    h1 {
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1.2;
      margin: 0 0 10px;
    }
    p {
      font-size: 14px;
      line-height: 1.6;
      color: #5F574C;
      margin: 0;
    }
    a {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      margin-top: 24px;
      padding: 10px 18px;
      border-radius: 10px;
      background: #D95D39;
      color: #FAF7F2;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <main>
    <div class="brand"><span class="mark">F</span> framecraft</div>
    <div class="status" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        ${success ? '<path d="m5 12 4 4L19 6"/>' : '<path d="m6 6 12 12M6 18 18 6"/>'}
      </svg>
    </div>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(description)}</p>
    ${destination ? `<a href="${escapeHtml(destination)}">Return to framecraft</a>` : ''}
  </main>
  <script nonce="${escapeHtml(nonce)}">history.replaceState(null, "", "/auth/callback");</script>
</body>
</html>`;
}

/**
 * Validates an OAuth loopback callback URL against the expected redirectUri and state.
 * Adapted directly from T3 Code's codexCallbackUrl & validateAntigravityCallbackUrl.
 */
export function validateOAuthCallbackUrl(
  rawUrl: string,
  expectedRedirectUri: string,
  expectedState?: string
): URL {
  if (rawUrl.length > 16_384) {
    throw new Error('The sign-in callback URL is too long.');
  }
  let callback: URL;
  try {
    callback = new URL(rawUrl.trim());
  } catch {
    throw new Error('Paste the complete http://127.0.0.1 redirect URL from your browser.');
  }
  const expected = new URL(expectedRedirectUri);
  if (
    callback.protocol !== 'http:' ||
    !isLoopbackHost(callback.hostname) ||
    callback.port !== expected.port ||
    callback.pathname !== expected.pathname ||
    callback.username !== '' ||
    callback.password !== ''
  ) {
    throw new Error('This redirect URL must match the active loopback sign-in.');
  }
  callback.hostname = expected.hostname;
  if (expectedState) {
    const states = callback.searchParams.getAll('state');
    if (states.length !== 1 || states[0] !== expectedState) {
      throw new Error('The sign-in state parameter does not match this session.');
    }
  }
  const codes = callback.searchParams.getAll('code');
  const errors = callback.searchParams.getAll('error');
  if (
    !(
      (codes.length === 1 && Boolean(codes[0]) && errors.length === 0) ||
      (errors.length === 1 && Boolean(errors[0]) && codes.length === 0)
    )
  ) {
    throw new Error('The redirect URL is missing the authorization code or OAuth error.');
  }
  return callback;
}

/**
 * One-shot loopback callback forwarder adapted from T3 Code's forwardAntigravityCallback.
 * Allows completing a CLI's local OAuth listener when the user signed in from a remote browser.
 */
export function forwardLoopbackCallback(callback: URL, timeoutMs = 10_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        protocol: 'http:',
        hostname: callback.hostname,
        port: callback.port,
        path: `${callback.pathname}${callback.search}`,
        method: 'GET',
        agent: false
      },
      (res) => {
        res.on('error', () => reject(new Error('Could not deliver the sign-in callback.')));
        res.on('end', () => {
          const status = res.statusCode ?? 0;
          if (status >= 200 && status < 400) resolve();
          else reject(new Error(`Local callback listener returned HTTP ${status}.`));
        });
        res.resume();
      }
    );
    const timer = setTimeout(() => {
      req.destroy();
      reject(new Error('Timed out delivering the sign-in callback.'));
    }, timeoutMs);
    req.on('error', () => {
      clearTimeout(timer);
      reject(new Error('Could not reach the local CLI sign-in callback port.'));
    });
    req.on('close', () => clearTimeout(timer));
    req.end();
  });
}
