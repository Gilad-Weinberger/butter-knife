# Moving to the Butterknife name: your tasks

These are the parts only you can do, because they need your accounts. Do them in order: each part says when it is its turn. The code and the Vercel, database and PostHog settings are handled separately.

**Never write a password or a secret in this file, in a chat or in a commit.**

Values you will copy:

| What | Value |
|---|---|
| Name | `ButterKnife` |
| New address | `https://butterknife.vercel.app` |
| Old address | `https://cheesefork-plus-plus.vercel.app` |
| New callback | `https://butterknife.vercel.app/api/auth/callback` |
| Claude address | `https://butterknife.vercel.app/api/mcp` |
| Supabase callback (does not change) | `https://hdlpsibzjvuhreciystt.supabase.co/auth/v1/callback` |

CheeseFork (cheesefork.cf) is a separate site that we connect to. If you see its name in a list of connected sites, leave it.

---

## Part A: before the site moves

### 1. Write down today's settings

Why: so that everything can be put back. Open `docs/undo-rename.local.md` (only on your computer) and fill in the blank lines, by looking at:

- [ ] Google: [Branding](https://console.cloud.google.com/auth/branding) and [Clients](https://console.cloud.google.com/auth/clients)
- [ ] Supabase: [General settings](https://supabase.com/dashboard/project/hdlpsibzjvuhreciystt/settings/general) and [URL Configuration](https://supabase.com/dashboard/project/hdlpsibzjvuhreciystt/auth/url-configuration)
- [ ] Chrome store: the store link and the item ID, from the [dashboard](https://chrome.google.com/webstore/devconsole)

### 2. Create the Gmail

Why: the privacy page must show an address people can write to.

1. Open [accounts.google.com/signup](https://accounts.google.com/signup) in a private window.
2. Choose an address with the new name.
3. Turn on 2-step verification at [myaccount.google.com/security](https://myaccount.google.com/security).
4. Give the address to Claude: it goes on the legal pages. The password stays with you.

- [ ] Check: send it an email from your own account and see it arrive.

### 3. Publish the new extension version

Why: the published extension only talks to the old address. The new version talks to both, so nobody is cut off when the site moves.

1. Open the [developer dashboard](https://chrome.google.com/webstore/devconsole) and choose the extension.
2. **Package → Upload new package**, and choose `extension/.output/butterknife-extension-0.11.1-chrome-store.zip`.
3. **Store listing:** replace the descriptions with the texts in [extension-publishing.md](extension-publishing.md), section 4. Replace the icon (`extension/public/icon/128.png`), the 5 screenshots of each language (`extension/store-assets/en` and `he`) and the promo tile (`extension/store-assets/promo-440x280.png`).
4. **Leave these on the old address for now:** homepage and the address in the test instructions. Signing in doesn't work on the new one yet. You change them in task 9.
5. **Privacy tab:** replace the texts and the privacy policy address with the ones in the same guide.
6. Click **Submit for review**.

- [ ] Check: the store page says ButterKnife, version 0.11.1. Then wait a few days, so that Chrome updates students' copies.
- If it is rejected: the email names the reason. Send its text to Claude.

### 4. Google sign-in: allow the new address

Why: Google refuses addresses it doesn't know. The old address stays in the list for now.

1. Open [Clients](https://console.cloud.google.com/auth/clients), check that the right project is chosen at the top, and open the website client.
2. **Authorized JavaScript origins → Add URI:** `https://butterknife.vercel.app`
3. **Authorized redirect URIs:** check that the Supabase callback from the table above is there. Don't change it.
4. Save.

- [ ] Check: the list has the old address, the new one and `http://localhost:3000`.

### 5. Supabase: allow the new address

1. Open [URL Configuration](https://supabase.com/dashboard/project/hdlpsibzjvuhreciystt/auth/url-configuration).
2. **Redirect URLs → Add URL:** `https://butterknife.vercel.app/api/auth/callback`
3. Leave everything that is already there. Don't touch **Site URL** yet.

- [ ] Check: the old and the new callback are both in the list.

### 6. Supabase: the secret for scheduled jobs

Why: the jobs that refresh everyone's assignments prove who they are with this secret. It didn't exist until now, so they did nothing. Claude shouldn't see it, so you copy it.

Vercel doesn't show the current value, so make a new one:

1. In PowerShell, run the line below. It puts a new random secret on the clipboard and shows nothing.

   ```powershell
   node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" | Set-Clipboard
   ```

2. In [Vercel](https://vercel.com/gilads-projects-781262e4) → the project → **Settings → Environment Variables**, edit `CRON_SECRET`, paste and save. Keep the same environments.
3. In Supabase → [Vault](https://supabase.com/dashboard/project/hdlpsibzjvuhreciystt/integrations/vault/secrets) → **Add new secret**. Name: `butterknife_cron_secret`. Secret: paste the same value. Save.
4. Copy any other word, so the secret leaves the clipboard.

- [ ] Check: Vault lists `butterknife_cron_secret`. The new value in Vercel starts working with the next deployment, in task 7.

---

## Part B: the move

Do task 7 only when Claude says that the new address and the settings are ready, and do task 8 straight after it.

### 7. Merge the pull request

1. Open [the pull requests](https://github.com/Gilad-Weinberger/cheesefork_plus_plus/pulls) and choose "Rename to Butterknife".
2. Wait until the checks are green.
3. Open the arrow next to the merge button, choose **Squash and merge**, and confirm. This keeps it one commit.
4. Tell Claude that it's merged, so that it forwards the old address to the new one.

- [ ] Check: after a few minutes, `https://butterknife.vercel.app` opens with the new name and logo.
- If the site shows an error: in Vercel → **Deployments**, open the previous one and choose **Instant Rollback**, then tell Claude.

### 8. Supabase: make the new address the main one

1. Open [URL Configuration](https://supabase.com/dashboard/project/hdlpsibzjvuhreciystt/auth/url-configuration) and set **Site URL** to `https://butterknife.vercel.app`. Save.
2. Open [Email Templates](https://supabase.com/dashboard/project/hdlpsibzjvuhreciystt/auth/templates). Wherever a subject or a text says Cheesefork++, write ButterKnife.
3. In [General settings](https://supabase.com/dashboard/project/hdlpsibzjvuhreciystt/settings/general), change the project name to `Butterknife`. The id `hdlpsibzjvuhreciystt` always stays.

- [ ] Check: in a private window, sign in at `https://butterknife.vercel.app` with Google, and then with email.

---

## Part C: after the move

### 9. Chrome store: the new links

- [ ] In the store listing, set the homepage to `https://butterknife.vercel.app`.
- [ ] In the test instructions, set the sign-in address to `https://butterknife.vercel.app/en/login`. Save and submit.

### 10. Google: the name students see

1. In [IAM](https://console.cloud.google.com/iam-admin/iam), press **Grant access**, enter the new Gmail and give it the role **Owner**. Accept the invitation from that Gmail. Google only offers a support email that belongs to someone in the project.
2. Signed in as the new Gmail, open [Branding](https://console.cloud.google.com/auth/branding) in the same project and set:
   - App name: `ButterKnife`
   - User support email and developer contact: the new Gmail
   - Home page: `https://butterknife.vercel.app`
   - Privacy policy: `https://butterknife.vercel.app/privacy`
   - Terms: `https://butterknife.vercel.app/terms`
   - Logo: remove the old one if there is one. A new logo needs Google's brand verification, which can take a few business days. Sign-in works without it.
3. In [Clients](https://console.cloud.google.com/auth/clients), rename the client to `Butterknife website`.

- [ ] Check: "Continue with Google" still works. It can take a while until Google shows the new name.

### 11. GitHub: rename the repo

1. Open [the repo's settings](https://github.com/Gilad-Weinberger/cheesefork_plus_plus/settings).
2. **Repository name:** `butterknife`, then **Rename**. GitHub forwards the old links by itself.
3. On the repo's main page, press the gear next to **About**. Update the description, and set the website to `https://butterknife.vercel.app`.
4. Tell Claude, so that it updates the link on this computer. Tal should run this in their copy:

   ```bash
   git remote set-url origin https://github.com/Gilad-Weinberger/butterknife.git
   ```

- [ ] Check in Vercel → the project → **Settings → Git**: it shows `butterknife`.

### 12. Claude connector

Why: a connection belongs to one exact address, so the old one stops working. Students who connected Claude do the same.

1. In Claude → **Settings → Connectors**, remove Cheesefork++.
2. **Add custom connector**, paste `https://butterknife.vercel.app/api/mcp`, press **Connect**, sign in and press **Allow**.

- [ ] Check: ask Claude "What's due this week in Butterknife?"

### 13. Claude Code: nothing to do

The connections in this project keep their old short names (`supabase-cfpp`, `vercel-cfpp` and `posthog-cfpp`). Only we see them.

### 14. Clean up, about two weeks later

Only when everything works:

- [ ] Google → Clients: remove the old address from the JavaScript origins.
- [ ] Supabase → URL Configuration: remove the old callback.
- [ ] Decide when to stop forwarding the old address, and tell Claude. Keep the address in the Vercel project without using it, so that nobody else can take it.
- [ ] Publish an extension version with only the new address ([extension-publishing.md](extension-publishing.md), section 7).

### 15. Optional: rename the folder on this computer

1. Ask Claude to copy its saved notes for the new folder name first. They are tied to the folder's path.
2. Close VS Code, Claude Code and the local site.
3. Rename `cheesefork_plus_plus` to `butterknife` in File Explorer, and wait for OneDrive to finish.
4. Open the new folder in VS Code. If the local site doesn't start, delete the `.next` folder and try again.

---

To return to the old name, use `docs/undo-rename.local.md`.
