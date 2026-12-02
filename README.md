# Ram & Sita wedding invitation

The public invitation is in `public/`. The private editor is at `/admin`. Saving from the editor creates a commit to `SanjayGunda30/invitationsite` on `main`; a connected Netlify site then deploys the change.

## Deploy on Netlify

1. Import this GitHub repository into Netlify and deploy the `main` branch. `netlify.toml` sets the publish directory and functions directory.
2. Create a GitHub fine-grained personal access token limited to `SanjayGunda30/invitationsite`, with **Contents: read and write** permission. Do not commit or share the token.
3. Generate an admin password hash locally with Node.js 20 or later:

   ```sh
   node scripts/hash-password.mjs
   ```

   Enter and confirm a unique password of at least 20 characters. Input is masked. Copy only the resulting hash.
4. In Netlify’s site environment variables, set:

   - `ADMIN_USERNAME` — the one username you want to use.
   - `ADMIN_PASSWORD_HASH` — the hash generated above.
   - `SESSION_SECRET` — a random secret of at least 32 bytes (for example, generate one locally with `openssl rand -hex 32`).
   - `GITHUB_TOKEN` — the fine-grained token from step 2.
5. Trigger a new Netlify deploy after setting the variables. Open `https://<your-netlify-site>/admin` to sign in.

The password and GitHub token are never placed in the website or repository. The server stores an eight-hour, signed, HttpOnly, Secure, SameSite cookie. The GitHub token is restricted in code to the invitation JSON file in this repository. Use a unique, high-entropy password and keep all four environment variables private.

## Local development

Use Netlify Dev so the login and GitHub functions run locally; a basic static HTTP server cannot run the editor API. Install/use the Netlify CLI and run `netlify dev` from the repository root. Add the environment variables above to your local ignored environment file before testing authenticated changes.

## Invitation details

The current public details are in `public/data/invitation.json`. They are also editable through the admin page. The listed baraat, varmala, pheras, and sangeet are example traditions; adapt them to your family's customs.

The visual design takes general inspiration from modern personalized wedding websites; it is original styling:

- [WithJoy wedding websites](https://withjoy.com/wedding-website/)
- [Zola wedding websites](https://www.zola.com/wedding-planning/website)
