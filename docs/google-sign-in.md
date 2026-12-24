# Setting up Google sign-in

The code is ready. What is missing is two settings pages: one at Google and one in Supabase. Until both are done, the "Continue with Google" button leads to an error. It takes about 15 minutes and is done once.

How it fits together: the student presses the button → Google asks which account → Google sends them to **Supabase** → Supabase sends them back to **our site**. So Google has to know Supabase's address, and Supabase has to know ours.

> **The client secret is a password.** Copy it straight from Google into Supabase. Never put it in a chat, in the code, in `.env` or in a commit. Our site doesn't need it.

Addresses you will copy:

| What | Value |
|---|---|
| Our site | `https://cheesefork-plus-plus.vercel.app` |
| Supabase callback (goes to Google) | `https://hdlpsibzjvuhreciystt.supabase.co/auth/v1/callback` |
| Our callback (goes to Supabase) | `https://cheesefork-plus-plus.vercel.app/api/auth/callback` |

## Part 1: Google

Open the [Google Auth Platform](https://console.cloud.google.com/auth/overview) with the Google account that should own this. Names of buttons can change a little over time.

### 1. Project

1. At the top of the page, open the project picker and choose **New project**.
2. Name it `Cheesefork++` and create it.
3. Make sure it is the selected project before you go on.

### 2. First setup

If the page shows **Get started**, press it and fill in:

1. **App name**: `Cheesefork++`. **User support email**: yours. Students see both.
2. **Audience**: **External**. "Internal" allows only people in one Google organization.
3. **Contact email**: yours. Google writes there if something is wrong.
4. Accept the policy and press **Create**.

### 3. Branding (optional details)

On [Branding](https://console.cloud.google.com/auth/branding), add:

- Home page: `https://cheesefork-plus-plus.vercel.app`
- Privacy policy: `https://cheesefork-plus-plus.vercel.app/privacy`
- Terms: `https://cheesefork-plus-plus.vercel.app/terms`

**Skip the logo for now.** Showing a name and logo needs Google's brand verification, which can take a few business days. Sign-in works without it.

### 4. Scopes

On [Data Access](https://console.cloud.google.com/auth/scopes), press **Add or remove scopes** and tick only these three:

- `openid`
- `.../auth/userinfo.email`
- `.../auth/userinfo.profile`

Save. Don't add anything else: other scopes can require a long review, and our privacy policy says we ask only for name, email and picture.

### 5. Publish

On [Audience](https://console.cloud.google.com/auth/audience), check the publishing status. If it says **Testing**, press **Publish app** and confirm, so it says **In production**.

### 6. Create the client

On [Clients](https://console.cloud.google.com/auth/clients), press **Create client**:

1. **Application type**: **Web application**.
2. **Name**: `Cheesefork++ website`. Only you see it.
3. **Authorized JavaScript origins**: add `https://cheesefork-plus-plus.vercel.app` and `http://localhost:3000`.
4. **Authorized redirect URIs**: add `https://hdlpsibzjvuhreciystt.supabase.co/auth/v1/callback`. Exactly this, with no `/` at the end. This is Supabase's address, not our site's.
5. Press **Create**.

Google shows a **Client ID** and a **Client secret**. Keep this window open for part 2, because Google may not show the secret again. If you lose it, add a new secret to the same client and use that one.

## Part 2: Supabase

### 7. Turn Google on

1. Open [Google in the project's sign-in providers](https://supabase.com/dashboard/project/hdlpsibzjvuhreciystt/auth/providers?provider=Google). By menu: **Authentication → Providers → Google**.
2. Check that the project is Cheesefork++ (`hdlpsibzjvuhreciystt`) and not another one.
3. Turn Google on.
4. Paste the **Client ID** and the **Client secret**.
5. Compare the callback address on this page with the one you gave Google. They must be identical.
6. Leave the other options as they are, and save.

### 8. Allow our addresses

Open [URL Configuration](https://supabase.com/dashboard/project/hdlpsibzjvuhreciystt/auth/url-configuration) (**Authentication → URL Configuration**):

1. **Site URL**: `https://cheesefork-plus-plus.vercel.app`. If it still says `http://localhost:3000`, change it: links in emails use it too.
2. **Redirect URLs**: make sure these are in the list, and leave what is already there:
   - `https://cheesefork-plus-plus.vercel.app/api/auth/callback`
   - `http://localhost:3000/api/auth/callback`
   - `http://localhost:3100/api/auth/callback` (the test copy)
3. Save.

## Part 3: Check it

Google's changes can take a few minutes to start working. Test in a private window:

- [ ] **New student:** sign in with a Google account that was never used here. You land in onboarding.
- [ ] **Returning student:** sign out and in again with the same account. You land in the app.
- [ ] **Cancel:** press the button, then go back or cancel at Google. You see our sign-in page with a friendly message.
- [ ] **Same email:** if an account with email and password exists for that address, signing in with Google opens that account, with its data, and not a second one.
- [ ] **Local:** the button also works on `http://localhost:3000`.

Google's window says "to continue to hdlpsibzjvuhreciystt.supabase.co". That is expected. Changing it needs a custom domain in Supabase, or Google's brand verification.

## If something goes wrong

| What you see | Why | Fix |
|---|---|---|
| `Unsupported provider: provider is not enabled` | Google is off in Supabase | Step 7. Did you save? |
| Google: `Error 400: redirect_uri_mismatch` | The address in Google isn't exactly Supabase's | Step 6.4: `https`, no `/` at the end, no spaces |
| Google: `Error 401: invalid_client` | Wrong client ID | Copy it again in step 7 |
| You come back to our sign-in page with an error, after choosing an account | Usually a wrong secret | Add a new secret in Google and paste it in step 7 |
| Google: access blocked, or only some accounts can sign in | The app is still in Testing, or the audience is Internal | Steps 2 and 5 |
| You end up on the home page or on `localhost` instead of in the app | Our callback isn't in the list | Step 8 |

To turn it off quickly, switch Google off in Supabase (step 7). Email and password keep working.
